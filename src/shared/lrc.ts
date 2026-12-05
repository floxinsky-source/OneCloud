// Чистая логика LRC/таймингов (без Electron-импортов — тестируется через vitest).
// Вынесено из main/lyrics.ts: парсер LRC, распределение времени между словами,
// доводка таймингов (polishTimings) и примерная синхронизация обычного текста.
import type { LyricsLine, LyricsWord } from "./types";

// ---------- распределение времени внутри строки ----------

const RU_VOWELS = /[аеёиоуыэюя]/gi;
const EN_VOWEL_GROUP = /[aeiouy]+/gi;

/** Число слогов: для русского считаем гласные, для английского — группы гласных. */
export function syllables(word: string): number {
  const ru = word.match(RU_VOWELS);
  if (ru && ru.length > 0) return ru.length;
  const en = word.match(EN_VOWEL_GROUP);
  return en && en.length > 0 ? en.length : 1;
}

/** Короткие служебные слова поются заметно быстрее остальных. */
const SHORT_WORDS = new Set([
  "и", "а", "в", "во", "с", "со", "к", "ко", "у", "о", "об", "от", "на", "не", "ни", "но", "по", "за", "из", "до", "для", "мы", "вы", "ты", "он", "она", "они", "как", "это", "что",
  "the", "a", "an", "in", "on", "at", "of", "to", "is", "it", "as", "my", "me", "we", "no", "so", "be", "do", "i", "im", "don", "oh", "yeah", "yo",
]);

const CORE_STRIP = /^\p{P}+|\p{P}+$/gu;

/** паузы на знаках препинания (в секундах, добавляются к весу слова) */
const COMMA_PAUSE = 0.1;
const DASH_PAUSE = 0.16;
const ELLIPSIS_PAUSE = 0.26;
/** темп пения: секунд на слог (реалистичный диапазон 0.25–0.45) */
const SPEED_PER_SYLLABLE = 0.36;
/** строка не может быть короче этого (иначе слова мелькают) */
const MIN_LINE_SPAN = 0.45;
/** небольшой запас перед первым словом строки */
const LEAD_IN = 0.1;

/** Вес слова: слоги + доля на длину + пауза на пунктуации, служебные слова легче. */
export function wordWeight(word: string): number {
  const core = word.replace(CORE_STRIP, "");
  const syl = syllables(core || word);
  let w = syl;
  if (core.length <= 2 || SHORT_WORDS.has(core.toLowerCase())) w *= 0.62;
  w += 0.08 * Math.min(core.length / 8, 1);
  if (/(\.{2,}|…)$/.test(word)) w += ELLIPSIS_PAUSE / SPEED_PER_SYLLABLE;
  else if (/[-–—]$/.test(word)) w += DASH_PAUSE / SPEED_PER_SYLLABLE;
  else if (/[,;:]$/.test(word)) w += COMMA_PAUSE / SPEED_PER_SYLLABLE;
  return Math.max(0.18, w);
}

function splitWords(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}

/** Раскладывает время внутри строк: слова получают тайминги по «весу» (слоги, длина,
 *  пунктуация), а не по буквам; конец строки ограничен темпом пения — остаток до
 *  следующей строки остаётся паузой. Экспорт — переиспользуется авто-таймкодами. */
export function allocateLineTimings(raw: { time: number; text: string }[]): LyricsLine[] {
  raw.sort((a, b) => a.time - b.time);

  const lines: LyricsLine[] = raw.map((r) => ({ time: r.time, text: r.text, words: [] }));
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let nextTime = line.time + 6;
    for (let j = i + 1; j < lines.length; j++) {
      if (lines[j].text) {
        nextTime = lines[j].time;
        break;
      }
    }
    if (nextTime <= line.time) nextTime = line.time + 1;

    const words = splitWords(line.text);
    if (!words.length) continue;

    const syllTotal = words.reduce((s, w) => s + syllables(w.replace(CORE_STRIP, "") || w), 0);
    const weights = words.map(wordWeight);
    const totalWeight = weights.reduce((a, b) => a + b, 0);

    const gap = nextTime - line.time;
    const allowed = Math.max(MIN_LINE_SPAN, syllTotal * SPEED_PER_SYLLABLE + LEAD_IN);
    const span = Math.min(gap, allowed);

    let cursor = line.time;
    line.words = words.map((w, k) => {
      const start = cursor;
      cursor = Math.min(cursor + (span * weights[k]) / totalWeight, line.time + span);
      return { word: w, start, end: cursor };
    });
  }
  return lines.filter((l) => l.text.length > 0);
}

// ---------- LRC ----------

const TIME_TAG = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;

export function parseLrc(text: string): LyricsLine[] {
  const raw: { time: number; text: string }[] = [];
  for (const line of text.split(/\r?\n/)) {
    const tags = [...line.matchAll(TIME_TAG)];
    if (!tags.length) continue;
    const content = line.replace(/\[[^\]]*\]/g, "").trim();
    for (const m of tags) {
      const min = Number(m[1]);
      const sec = Number(m[2]);
      const fracRaw = m[3] ?? "0";
      const frac = Number(fracRaw.padEnd(3, "0").slice(0, 3)) / 1000;
      raw.push({ time: min * 60 + sec + frac, text: content });
    }
  }
  return allocateLineTimings(raw);
}

/**
 * Доводка таймингов до «секунда в секунду»:
 * 1) монотонность — дропаем скачки назад и соседние дубли (кривые LRC);
 * 2) убираем строки «за кадром» трека;
 * 3) масштаб по длительности трека: если текст кончается заметно раньше/позже
 *    правдоподобного конца — равномерно сжимаем/растягиваем время (частая беда
 *    версий sped up / slowed / ремастиров). Асимметричные пороги: сжатие срабатывает
 *    от -3с (текст «залезает» в аутро — почти всегда плохие тайминги), растяжение —
 *    только от +6с: текст, кончающийся рано, чаще просто оставляет место
 *    инструментальному аутро, и растяжение на ровном месте двигало строки вперёд.
 * 4) первая строка не должна срабатывать в первые мгновения трека.
 */
export function polishTimings(lines: LyricsLine[], durationSec: number): LyricsLine[] {
  if (!lines.length) return lines;
  const dur = Math.max(15, durationSec);

  const out: LyricsLine[] = [];
  for (const l of lines) {
    const prev = out[out.length - 1];
    if (prev && l.time < prev.time - 0.01) continue; // скачок назад
    if (prev && Math.abs(l.time - prev.time) < 0.35 && prev.text === l.text) continue; // дубликат
    if (l.time > dur + 2) continue; // за пределами трека
    out.push(l);
  }
  if (out.length < 2) return out;

  const first = out[0].time;
  const last = out[out.length - 1].time;
  // правдоподобный конец текста: до конца трека остаётся 3–12с (аутро/тишина)
  const idealEnd = dur - Math.min(Math.max(3, dur * 0.04), 12);
  const drift = idealEnd - last;
  const stretch = drift >= 6; // текст кончается подозрительно рано
  const compress = drift <= -3; // текст «залезает» в аутро (sped up / лишние теги)
  if ((stretch || compress) && Math.abs(drift) < dur * 0.35 && last > 10 && last > first) {
    const rawK = (idealEnd - first) / (last - first);
    const k = Math.max(0.85, Math.min(1.15, rawK));
    for (const l of out) {
      l.time = first + (l.time - first) * k;
      for (const w of l.words) {
        w.start = first + (w.start - first) * k;
        w.end = first + (w.end - first) * k;
      }
    }
    console.log(`[lyrics] тайминги отмасштабированы k=${k.toFixed(3)} (дрейф ${drift.toFixed(1)}с)`);
  }
  if (out[0].time < 1.2 && dur > 40) out[0].time = 1.2;
  return out;
}

export function plainToLines(plain: string): LyricsLine[] {
  return plain
    .split(/\r?\n/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0 && !/^\[.*\]$/.test(t))
    .map((text) => ({ time: 0, text, words: [] as LyricsWord[] }));
}

// ---------- чистка LRC из внешних баз (QQ Music / NetEase) ----------

/** Служебные строки кредитов, которыми базы помечают начало LRC («Lyrics by：…», «作词 : …»). */
const CREDIT_LINE =
  /^(?:lyrics\s*by|lyric\s*by|composed\s*by|music\s*by|lyricist|composer|arranger|producer|written\s*by|作词|作曲|编曲|填词|监制|制作|录音|混音|母带|和声|翻译|校对|歌词|音乐)/i;

/**
 * Убирает кредитные строки из LRC, сохраняя сами тайм-теги и текст песни.
 * Пустые (только теги) строки не трогает — их молча отфильтрует parseLrc.
 */
export function stripCreditLines(lrc: string): string {
  return lrc
    .split(/\r?\n/)
    .filter((l) => {
      const text = l.replace(/\[[^\]]*\]/g, "").trim();
      if (!text) return true;
      return !CREDIT_LINE.test(text);
    })
    .join("\n");
}

/**
 * Убирает первую строку-подпись «Название - Артист» на нулевом времени —
 * стандартная метка LRC из QQ Music / NetEase. Сравнение мягкое (регистр,
 * пробелы), а точное совпадение с известными songName/artist — чтобы не
 * зацепить настоящую первую строку песни, случайно похожую на «X - Y».
 */
export function stripTitleCreditLine(lrc: string, songName: string, artist: string): string {
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
  const name = norm(songName ?? "");
  const art = norm(artist ?? "");
  if (!name) return lrc;
  return lrc
    .split(/\r?\n/)
    .filter((line) => {
      const m = line.match(/\[(\d{1,3}):(\d{1,2})(?:[.:]\d{1,3})?\]\s*(.*)$/);
      if (!m) return true;
      // только нулевое время (подпись всегда стоит первой строкой LRC)
      if (Number(m[1]) !== 0 || Number(m[2]) !== 0) return true;
      const text = norm(m[3]);
      if (!text) return true;
      if (art && text === `${name} - ${art}`) return false;
      if (art && text === `${art} - ${name}`) return false;
      if (!art && text === name) return false;
      return true;
    })
    .join("\n");
}

/** Подсказки от анализа звука (renderer/lib/autoTiming): где поют и где паузы. */
export interface TimingHints {
  /** секунда, где начинается вокал (конец инструментального вступления) */
  vocalStart?: number;
  /** секунда, где вокал заканчивается (начало аутро/тишины) */
  vocalEnd?: number;
  /** центры пауз внутри вокальной области — стыки куплетов/частей */
  boundaries?: number[];
}

/** пауза между строфами (пустая строка в тексте), добавляется к весу первой строки строфы */
const STANZA_GAP = 2.2;
/** минимальный шаг между соседними строками при привязке к границам */
const SNAP_MIN_STEP = 0.4;

/**
 * Примерная синхронизация обычного текста, когда LRC не нашёлся. Три уровня:
 *  1) текстовый анализ: вес строки = слоги + длина + пунктуация (wordWeight);
 *  2) строфы: пустая строка даёт паузу между куплетами (STANZA_GAP);
 *  3) подсказки анализа звука: вокал не раньше vocalStart и не позже vocalEnd,
 *     а если число пауз совпало с числом строф (или строк) — строки привязываются
 *     к реальным границам звука.
 * Внутри строк время делится между словами тем же алгоритмом, что и в LRC.
 */
export function estimateSynced(plain: string, durationMs: number, hints?: TimingHints): LyricsLine[] {
  // строфы: пустые строки и строки-теги разделяют куплеты
  const stanzas: string[][] = [];
  let cur: string[] = [];
  for (const rawLine of plain.split(/\r?\n/)) {
    const t = rawLine.trim();
    if (!t || /^\[.*\]$/.test(t)) {
      if (cur.length) {
        stanzas.push(cur);
        cur = [];
      }
      continue;
    }
    cur.push(t);
  }
  if (cur.length) stanzas.push(cur);
  if (!stanzas.length) return [];

  const texts = stanzas.flat();
  const lineWeight = (t: string): number =>
    t.split(/\s+/).filter(Boolean).reduce((s, w) => s + wordWeight(w), 0) + 1.4;

  const dur = Math.max(15, durationMs / 1000);
  const hs = hints ?? {};
  let start = dur * 0.03;
  let end = dur * 0.96;
  if (typeof hs.vocalStart === "number" && hs.vocalStart > 0.5 && hs.vocalStart < dur * 0.6) start = hs.vocalStart;
  if (typeof hs.vocalEnd === "number" && hs.vocalEnd > start + 8 && hs.vocalEnd <= dur - 0.5) end = hs.vocalEnd;
  const usable = Math.max(10, end - start);

  const bnds = (hs.boundaries ?? [])
    .filter((b) => b > start + 1.5 && b < end - 1.5)
    .sort((a, b) => a - b);
  const gapCount = stanzas.length - 1;

  const raw: { time: number; text: string }[] = [];

  // граница пауз совпала с числом строф — каждая строфа живёт в своём отрезке
  if (gapCount >= 1 && bnds.length === gapCount) {
    let prev = start;
    for (let s = 0; s < stanzas.length; s++) {
      const next = s < gapCount ? bnds[s] : end;
      const span = Math.max(2, next - prev);
      const ws = stanzas[s].map(lineWeight);
      const total = ws.reduce((a, b) => a + b, 0);
      let acc = 0;
      for (let i = 0; i < stanzas[s].length; i++) {
        raw.push({ time: prev + span * (acc / total) * 0.94, text: stanzas[s][i] });
        acc += ws[i];
      }
      prev = next;
    }
  } else if (stopsOf(start, bnds, end).length === texts.length + 1) {
    // точное совпадение «строк = пауз + 1»: строка i начинается в границе i,
    // следующая граница — её конец (все паузы из звука реально используются)
    const stops = stopsOf(start, bnds, end);
    for (let i = 0; i < texts.length; i++) raw.push({ time: stops[i], text: texts[i] });
  } else if (bnds.length >= 2 && Math.abs(bnds.length + 1 - texts.length) <= Math.max(2, Math.floor(texts.length * 0.3))) {
    // число пауз близко к числу строк: привязываем строки к ближайшим границам (монотонно)
    const stops = stopsOf(start, bnds, end);
    const w = texts.map(lineWeight);
    const total = w.reduce((a, b) => a + b, 0);
    let acc = 0;
    let prevT = 0;
    for (let i = 0; i < texts.length; i++) {
      const ideal = start + usable * (acc / total);
      let t = stops[0];
      for (const s of stops) if (Math.abs(s - ideal) < Math.abs(t - ideal)) t = s;
      t = Math.max(t, prevT + SNAP_MIN_STEP);
      raw.push({ time: t, text: texts[i] });
      prevT = t;
      acc += w[i];
    }
  } else {
    // обычное распределение по весам; перед первой строкой строфы (кроме первой) — пауза строфы
    const stanzaStarts = new Set<number>();
    for (let s = 1, idx = 0; s < stanzas.length; s++) {
      idx += stanzas[s - 1].length;
      stanzaStarts.add(idx);
    }
    const w = texts.map(lineWeight);
    const gaps: number[] = texts.map((_, i) => (stanzaStarts.has(i) ? STANZA_GAP : 0));
    const total = w.reduce((a, b) => a + b, 0) + gaps.reduce((a, b) => a + b, 0);
    let acc = 0;
    for (let i = 0; i < texts.length; i++) {
      acc += gaps[i];
      raw.push({ time: start + usable * (acc / total), text: texts[i] });
      acc += w[i];
    }
  }

  return allocateLineTimings(raw);
}

/** Полный набор остановок: начало вокала, границы пауз, конец вокала. */
function stopsOf(start: number, bnds: number[], end: number): number[] {
  return [start, ...bnds, end];
}

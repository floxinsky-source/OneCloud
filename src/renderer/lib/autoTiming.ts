// Авто-таймкоды: если синхронного текста не нашлось (kind estimated/plain),
// приложение само расставляет время строкам. Два слоя анализа:
//  1) звук: качаем progressive mp3 (CORS-заголовки добавляет main), декодируем,
//     в речевом диапазоне 220–3800 Гц ищем вокальную область (вступление/аутро
//     отсеиваются) и паузы между куплетами;
//  2) текст: веса строк (слоги/пунктуация), паузы на строфах, привязка к границам
//     звука — shared/lrc.estimateSynced(..., hints).
// Результат кэшируется в localStorage (последние 60 треков), чтобы не анализировать
// трек дважды; синхронные тексты не трогаются никогда.
import { allocateLineTimings, estimateSynced, type TimingHints } from "../../shared/lrc";
import type { ScTrack } from "../../shared/types";
import { engine } from "../audio/engine";
import { vocalHintsFromBuffer } from "./vocalHints";
import { useApp } from "../store";

const CACHE_KEY = "oc-autoTimings";
const CACHE_VERSION = 2;
const CACHE_MAX = 60;
const CACHE_TTL_MS = 1000 * 60 * 60 * 24 * 60; // 60 дней
/** таймаут скачивания mp3 для анализа */
const FETCH_TIMEOUT_MS = 25000;
/** не анализируем треки длиннее 15 минут */
const MAX_DURATION_MS = 15 * 60 * 1000;

interface StoredLine {
  time: number;
  text: string;
}

interface CacheEntry {
  v: number;
  at: number;
  lines: StoredLine[];
}

type CacheMap = Record<string, CacheEntry>;

// ---------- кэш в localStorage ----------

function loadCache(): CacheMap {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as CacheMap;
    const out: CacheMap = {};
    const now = Date.now();
    for (const [k, e] of Object.entries(parsed)) {
      if (e && e.v === CACHE_VERSION && Array.isArray(e.lines) && now - e.at < CACHE_TTL_MS) out[k] = e;
    }
    return out;
  } catch {
    return {};
  }
}

function saveCache(trackId: number, lines: StoredLine[]): void {
  try {
    const cache = loadCache();
    const entries = Object.entries(cache)
      .sort((a, b) => b[1].at - a[1].at)
      .slice(0, CACHE_MAX - 1);
    entries.push([String(trackId), { v: CACHE_VERSION, at: Date.now(), lines }]);
    localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // переполнение localStorage — не критично
  }
}

/** Ручной сброс (например, из модалки тап-синка) — трек будет проанализирован заново. */
export function clearAutoTimingCache(trackId?: number): void {
  try {
    if (trackId == null) localStorage.removeItem(CACHE_KEY);
    else {
      const cache = loadCache();
      delete cache[String(trackId)];
      localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
    }
  } catch {
    // не критично
  }
}

// ---------- анализ аудио ----------

/** Скачивает поток и декодирует; ошибки/отмена — null (останется текстовая оценка). */
async function analyzeAudio(url: string, durationMs: number): Promise<TimingHints | null> {
  if (durationMs > MAX_DURATION_MS) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal, credentials: "omit" });
    if (!res.ok) return null;
    const ab = await res.arrayBuffer();
    const Ctor = window.AudioContext;
    if (!Ctor) return null;
    const ctx = new Ctor();
    let buf: AudioBuffer;
    try {
      buf = await ctx.decodeAudioData(ab);
    } finally {
      void ctx.close().catch(() => undefined);
    }
    return vocalHintsFromBuffer(buf, durationMs / 1000);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ---------- применение к текущему тексту ----------

let runningFor = 0; // trackId, который сейчас анализируется

function applyLines(trackId: number, stored: StoredLine[]): void {
  const st = useApp.getState();
  if (st.current?.id !== trackId || !st.lyrics) return;
  // синхронные тексты не трогаем никогда
  if (st.lyrics.kind === "synced") return;
  const lines = allocateLineTimings(stored.map((l) => ({ time: l.time, text: l.text })));
  if (!lines.length) return;
  useApp.setState({ lyrics: { ...st.lyrics, kind: "estimated", lines } });
}

/**
 * Запускает авто-таймкоды для трека: из кэша мгновенно, иначе анализ аудио.
 * Вызывается из lyrics-слайса после загрузки estimated/plain результата.
 */
export function maybeAutoTiming(track: ScTrack): void {
  const st = useApp.getState();
  if (!st.ui.autoTimings) return;
  if (track.duration <= 0) return;

  const cached = loadCache()[String(track.id)];
  if (cached?.lines?.length) {
    applyLines(track.id, cached.lines);
    return;
  }
  if (runningFor === track.id) return;
  runningFor = track.id;

  void (async () => {
    try {
      const info = engine.currentStream;
      if (!info || info.track.id !== track.id || info.protocol !== "progressive") return;
      const hints = await analyzeAudio(info.url, track.duration);
      const cur = useApp.getState();
      if (runningFor !== track.id || cur.current?.id !== track.id) return;
      if (!cur.ui.autoTimings) return;
      const lyrics = cur.lyrics;
      if (!lyrics || !lyrics.plain || (lyrics.kind !== "estimated" && lyrics.kind !== "plain")) return;
      const lines = estimateSynced(lyrics.plain, track.duration, hints ?? undefined);
      if (lines.length) {
        saveCache(
          track.id,
          lines.map((l) => ({ time: Math.round(l.time * 100) / 100, text: l.text })),
        );
        applyLines(track.id, lines.map((l) => ({ time: l.time, text: l.text })));
        console.log(
          `[auto-timing] «${track.title}»: вокал ${hints ? `${hints.vocalStart?.toFixed(1)}–${hints.vocalEnd?.toFixed(1)}с, пауз ${hints.boundaries?.length ?? 0}` : "не найден"} — строк ${lines.length}`,
        );
      }
    } catch {
      // тихо: остаётся обычная текстовая оценка
    } finally {
      if (runningFor === track.id) runningFor = 0;
    }
  })();
}

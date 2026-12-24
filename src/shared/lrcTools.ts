// Чистые инструменты LRC: масштабирование таймстампов под speed-up/slowed/nightcore
// версии и разбор глав/таймкодов из описания трека. Покрыты тестами.

export interface Chapter {
  /** миллисекунды от начала трека */
  time: number;
  label: string;
}

/**
 * Масштабирует все таймстампы [mm:ss.xx] в LRC-тексте на ratio (например, 1.25 для
 * speed-up-загрузок оригинала 1.0x). Текст строк не трогается, порядок сохраняется.
 * Поддерживает несколько тегов в начале строки и тег [offset:...].
 */
export function scaleLrcTimestamps(lrc: string, ratio: number): string {
  if (!Number.isFinite(ratio) || ratio <= 0 || Math.abs(ratio - 1) < 1e-9) return lrc;
  return lrc
    .split(/\r?\n/)
    .map((line) => {
      if (!line) return line;
      return line.replace(/\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g, (full, mmRaw: string, ssRaw: string) => {
        // защита от служебных тегов вида [offset:500] — mm может быть "offset" только
        // если цифры не совпали, поэтому сюда попадают только числовые теги
        const mm = parseInt(mmRaw, 10);
        const secPart = ssRaw.replace(":", ".");
        const sec = parseFloat(secPart);
        if (!Number.isFinite(mm) || !Number.isFinite(sec)) return full;
        const total = (mm * 60 + sec) * ratio;
        const m = Math.floor(total / 60);
        const s = total - m * 60;
        const fracDigits = secPart.includes(".") ? secPart.split(".")[1].length : 2;
        return `[${String(m).padStart(2, "0")}:${s.toFixed(fracDigits).padStart(fracDigits > 0 ? fracDigits + 3 : 5, "0")}]`;
      });
    })
    .join("\n");
}

/** Маркеры speed-up / slowed / nightcore загрузок в названиях SoundCloud. */
const SPEED_MARKERS = /(speed\s*up|slowed?\s*(?:\+|\band\b|\&)?\s*(?:reverb)?|nightcore|sped\s*up|accelerat|замедлен|ускорен)/i;

/** Похоже ли название на speed-up/slowed/nightcore-версию. */
export function isSpeedVariantTitle(title: string): boolean {
  return SPEED_MARKERS.test(title ?? "");
}

/**
 * Коэффициент масштабирования таймингов: если кандидат текста явно длиннее/короче
 * трека больше чем на 7% и название выглядит как speed-up/slowed версия — считаем,
 * что текст нашёлся от оригинала, и тайминги надо домножить (trackMs / origMs).
 * Возвращает 1, если масштабирование не нужно.
 */
export function detectSpeedRatio(trackMs: number, candidateSec: number | undefined, title: string): number {
  if (!candidateSec || candidateSec < 15 || !trackMs || trackMs < 15000) return 1;
  if (!isSpeedVariantTitle(title)) return 1;
  const ratio = trackMs / 1000 / candidateSec;
  if (ratio < 0.7 || ratio > 1.4) return 1; // слишком большая разница — не скорость, а другой трек
  if (Math.abs(ratio - 1) < 0.07) return 1;
  return ratio;
}

/**
 * Разбор глав из описания трека: строки вида «00:00 Intro», «12:34 — Drop»,
 * «[1:02:10] Вторая часть». Возвращает главы, отсортированные по времени, без дублей.
 */
export function parseChapters(description: string | null | undefined): Chapter[] {
  if (!description) return [];
  const out: Chapter[] = [];
  const seen = new Set<number>();
  for (const raw of description.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    // [01:23:45] Название | 01:23 Название | 1:23 - Название
    const m = /^\[?((?:\d{1,2}:)?\d{1,2}:\d{1,2})\]?\s*(?:[-–—:.)]|\s)\s*(.+)$/i.exec(line);
    if (!m) continue;
    const parts = m[1].split(":").map((p) => parseInt(p, 10));
    if (parts.some((p) => !Number.isFinite(p))) continue;
    let ms: number;
    if (parts.length === 3) ms = (parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000;
    else ms = (parts[0] * 60 + parts[1]) * 1000;
    const label = m[2].trim().replace(/\s{2,}/g, " ");
    if (!label || label.length > 90) continue;
    if (seen.has(ms)) continue;
    seen.add(ms);
    out.push({ time: ms, label });
  }
  return out.sort((a, b) => a.time - b.time);
}

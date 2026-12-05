// Форматирование чисел/времени и апгрейд обложек SoundCloud.

export function formatCount(n: number | undefined): string {
  if (!n || n <= 0) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}K`;
  return String(n);
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function formatMs(ms: number | undefined): string {
  if (!ms || ms <= 0) return "—";
  return formatTime(ms / 1000);
}

/** «1 трек / 2 трека / 5 треков» для счётчиков. */
export function pluralTracks(n: number): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return "трек";
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return "трека";
  return "треков";
}

/** -large.jpg -> -t500x500.jpg (крупнее обложка того же трека). */
export function bigArtwork(url: string | null | undefined, size = "t500x500"): string | null {
  if (!url) return null;
  if (url.includes("-original.")) return url.replace("-original.", `-${size}.`);
  if (url.includes("-large.")) return url.replace("-large.", `-${size}.`);
  const m = url.match(/-t\d+x\d+\./);
  if (m) return url.replace(/-t\d+x\d+\./, `-${size}.`);
  return url;
}

// Связь с айлендом: состояние плеера (включая текущую строку караоке), настройки
// и статистика прослушивания. Заодно отсюда уходит состояние для Discord Rich Presence.
import { api } from "./api";
import { useApp } from "./store";

export type Stat = { title: string; artist: string; sec: number };
const read = <T>(k: string, d: T): T => {
  try { return { ...d, ...JSON.parse(localStorage.getItem(k) ?? "{}") }; } catch { return d; }
};
export const islandPrefs = () => read("oc-island", { on: true, scale: 1 });
export const stats = () => read<Record<string, Stat>>("oc-stats", {});

/** Текущая строка текста (караоке в айленде): последняя строка с time <= позиция+сдвиг. */
function currentLyricLine(): string {
  const st = useApp.getState();
  if (!st.ui.islandLyric || st.ui.profile === "ultra") return "";
  const lyrics = st.lyrics;
  if (!lyrics || (lyrics.kind !== "synced" && lyrics.kind !== "estimated")) return "";
  const pos = st.position + st.lyricsOffset;
  let line = "";
  for (const l of lyrics.lines) {
    if (l.time <= pos && l.text) line = l.text;
    else if (l.time > pos) break;
  }
  return line.length > 140 ? `${line.slice(0, 139)}…` : line;
}

export function startIslandBridge(): () => void {
  let last = Date.now();
  const id = window.setInterval(() => {
    const now = Date.now();
    const dt = Math.min(2, (now - last) / 1000); // после сна ПК не накручиваем часы
    last = now;
    const { current: c, playing, position, duration, likedIds } = useApp.getState();
    if (c && playing) {
      const all = stats();
      const s = all[c.id] ?? { title: c.title, artist: c.user?.username ?? "", sec: 0 };
      s.sec += dt;
      all[c.id] = s;
      localStorage.setItem("oc-stats", JSON.stringify(all));
    }
    api().islandState(
      c && islandPrefs().on
        ? { title: c.title, artist: c.user?.username ?? "", cover: c.artwork_url ?? "", playing, position, duration,
            liked: Boolean(likedIds[c.id]), scale: islandPrefs().scale, lyric: currentLyricLine() }
        : null,
    );
    // Discord Rich Presence: троттлинг и дедупликация в main-процессе
    api().discordState({ track: c ?? null, playing, positionSec: position });
  }, 500);
  return () => window.clearInterval(id);
}

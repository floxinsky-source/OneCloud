// Связь с айлендом: состояние плеера, настройки и статистика прослушивания.
import { api } from "./api";
import { useApp } from "./store";

export type Stat = { title: string; artist: string; sec: number };
const read = <T>(k: string, d: T): T => {
  try { return { ...d, ...JSON.parse(localStorage.getItem(k) ?? "{}") }; } catch { return d; }
};
export const islandPrefs = () => read("oc-island", { on: true, scale: 1 });
export const stats = () => read<Record<string, Stat>>("oc-stats", {});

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
            liked: Boolean(likedIds[c.id]), scale: islandPrefs().scale }
        : null,
    );
  }, 500);
  return () => window.clearInterval(id);
}

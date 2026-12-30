import { api } from "./api";
import { useApp } from "./store";
import { atPosition } from "./lib/lineAt";

export type Stat = { title:string; artist:string; sec:number };
function read<T>(key:string, defaults:T):T {
  try { return { ...defaults, ...JSON.parse(localStorage.getItem(key) ?? "{}") }; } catch { return defaults; }
}
export const islandPrefs = () => read("oc-island", { on:true, scale:1 });
let totals: Record<string,Stat> | null = null;
export const stats = () => totals ??= read<Record<string,Stat>>("oc-stats", {});

export function startIslandBridge(): () => void {
  let prefs = islandPrefs();
  let active = false;
  let lastDiscord = 0;
  let lastSaved = 0;
  let lastTime = performance.now();
  let dirty = false;
  const flush = () => {
    if (!dirty) return;
    try { localStorage.setItem("oc-stats", JSON.stringify(stats())); } catch { /* disk full */ }
    dirty = false;
    lastSaved = performance.now();
  };
  const send = (force=false) => {
    const st = useApp.getState();
    const { current, position, playing, duration, likedIds, ui, lyrics } = st;
    if (current && prefs.on) {
      const lyric = ui.islandLyric && lyrics && ["synced","estimated"].includes(lyrics.kind)
        ? atPosition(lyrics.lines, position+st.lyricsOffset).slice(0,140) : "";
      api().islandState({
        title:current.title, artist:current.user?.username ?? "", cover:current.artwork_url ?? "",
        playing, position, duration, liked:Boolean(likedIds[current.id]), scale:prefs.scale,
        lyric, showLyrics:ui.islandLyric, reduceMotion:ui.reduceMotion || ui.profile==="ultra",
      });
      active = true;
    } else if (active) {
      api().islandState(null);
      active = false;
    }
    // Discord has its own clock. Send immediately on state changes, otherwise every 15s.
    const now = performance.now();
    if (ui.discordOn && (force || now-lastDiscord>=15000)) {
      lastDiscord = now;
      api().discordState({ track:current, playing, positionSec:position });
    }
  };
  let previousSecond = -1;
  const unsubscribe = useApp.subscribe((s,prev) => {
    const changed = s.current !== prev.current || s.playing !== prev.playing || s.ui.islandLyric !== prev.ui.islandLyric ||
      s.ui.discordOn !== prev.ui.discordOn || s.ui.reduceMotion !== prev.ui.reduceMotion || s.ui.profile !== prev.ui.profile ||
      s.likedIds !== prev.likedIds || s.duration !== prev.duration || s.lyrics !== prev.lyrics || s.lyricsOffset !== prev.lyricsOffset;
    if (!changed && s.position===prev.position) return;
    const now = performance.now();
    if (prev.playing && prev.current && !prev.buffering) {
      const t = prev.current;
      const all = stats();
      const item = all[t.id] ??= { title:t.title, artist:t.user?.username ?? "", sec:0 };
      item.sec += Math.min(2, (now-lastTime)/1000);
      dirty = true;
      if (now-lastSaved>15000 || !s.playing || s.current!==prev.current) flush();
    }
    lastTime = now;
    // Quarter-second updates for synced lyrics, one per second otherwise, no idle polling.
    const second = Math.floor(s.position);
    if (changed || second!==previousSecond || (s.ui.islandLyric && s.lyrics?.lines.length) || !s.playing) send(changed);
    previousSecond = second;
  });
  const reload = () => { prefs=islandPrefs(); send(true); };
  window.addEventListener("oc-island-change",reload);
  window.addEventListener("pagehide",flush);
  return () => {
    flush(); unsubscribe();
    window.removeEventListener("oc-island-change",reload);
    window.removeEventListener("pagehide",flush);
  };
}

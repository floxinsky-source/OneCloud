import { useState } from "react";
import { islandPrefs, stats } from "../islandBridge";

function top() {
  const list = Object.values(stats());
  const artists = new Map<string, number>();
  for (const s of list) artists.set(s.artist, (artists.get(s.artist) ?? 0) + s.sec);
  const fmt = (name: string, sec: number) => `${name} — ${Math.round(sec / 60)} мин`;
  return {
    total: Math.round(list.reduce((a, s) => a + s.sec, 0) / 60),
    tracks: list.sort((a, b) => b.sec - a.sec).slice(0, 5).map((s) => fmt(s.title, s.sec)),
    artists: [...artists].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([n, s]) => fmt(n, s)),
  };
}

function saveCard() {
  const t = top();
  const c = document.createElement("canvas");
  c.width = 1080;
  c.height = 1350;
  const g = c.getContext("2d")!;
  const bg = g.createLinearGradient(0, 0, 0, 1350);
  bg.addColorStop(0, "#8a000b");
  bg.addColorStop(0.55, "#120002");
  g.fillStyle = bg;
  g.fillRect(0, 0, 1080, 1350);
  g.fillStyle = "#fff";
  const line = (text: string, y: number, size: number) => {
    g.font = `800 ${size}px Inter, "Segoe UI", sans-serif`;
    g.fillText(text, 80, y, 920);
  };
  line("Мой OneCloud", 140, 72);
  line(`${t.total} минут музыки`, 220, 44);
  line("Треки", 340, 52);
  t.tracks.forEach((s, i) => line(`${i + 1}. ${s}`, 420 + i * 70, 36));
  line("Артисты", 840, 52);
  t.artists.forEach((s, i) => line(`${i + 1}. ${s}`, 920 + i * 70, 36));
  const a = document.createElement("a");
  a.href = c.toDataURL("image/png");
  a.download = "onecloud-stats.png";
  a.click();
}

export function IslandStats() {
  const [p, setP] = useState(islandPrefs);
  const save = (next: typeof p) => {
    localStorage.setItem("oc-island", JSON.stringify(next));
    setP(next);
  };
  const t = top();
  return (
    <div className="glass p-5 flex flex-col gap-3 text-[13px]">
      <b>Динамик айленд</b>
      <label className="flex gap-2"><input type="checkbox" checked={p.on} onChange={(e) => save({ ...p, on: e.target.checked })} />Показывать (Ctrl+Alt+I — быстро спрятать, например в игре)</label>
      <label className="flex gap-2 items-center">Размер<input type="range" className="range" min={0.8} max={1.2} step={0.1} value={p.scale} onChange={(e) => save({ ...p, scale: Number(e.target.value) })} /></label>
      <b className="mt-2">Статистика за всё время: {t.total} мин</b>
      {t.tracks.map((s) => <div key={s} className="truncate text-white/60">{s}</div>)}
      <button className="self-start glass px-4 py-2 font-bold no-drag" onClick={saveCard}>Сохранить карточку</button>
    </div>
  );
}

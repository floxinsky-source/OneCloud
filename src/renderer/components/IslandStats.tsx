import { useMemo } from "react";
import { stats } from "../islandBridge";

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
  const t = useMemo(top,[]);
  return <div className="oc-stats">
    <div><strong>{t.total} мин</strong><span>Время прослушивания на этом устройстве</span></div>
    <button className="oc-secondary" onClick={saveCard}>Сохранить карточку</button>
    {t.tracks.length>0 && <ol>{t.tracks.map((s,i)=><li key={i}>{s}</li>)}</ol>}
  </div>;
}

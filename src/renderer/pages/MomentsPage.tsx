import { Bookmark, Play, X } from "lucide-react";
import { useApp } from "../store";
import { Cover } from "../components/Cover";
import { formatTime } from "../lib/format";

export function MomentsPage() {
  const moments = useApp(s=>s.moments);
  return <div className="oc-page">
    <h1>Моменты</h1>
    <p className="oc-note">Нажмите B или значок закладки в плеере, чтобы запомнить любимое место в треке.</p>
    {!moments.length && <div className="oc-empty"><Bookmark size={38}/><strong>Здесь будут ваши моменты</strong></div>}
    {moments.map(m=><div key={m.track.id+"-"+m.time} className="oc-moment">
      <button onClick={()=>useApp.getState().playMoment(m)} aria-label={"Включить с "+formatTime(m.time)}>
        <Cover url={m.track.artwork_url} id={m.track.id} className="oc-thumbnail" size="t120x120"/>
        <time>{formatTime(m.time)}</time>
        <div className="min-w-0 flex-1"><strong>{m.line || m.track.title}</strong>
          <small>{m.track.user.username}{m.line && " · " + m.track.title}</small></div>
        <Play size={16} fill="currentColor"/>
      </button>
      <button className="oc-icon" aria-label="Убрать момент" onClick={()=>useApp.getState().removeMoment(m)}><X size={16}/></button>
    </div>)}
  </div>;
}

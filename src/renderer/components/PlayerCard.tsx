import { ArrowUpRight, Ellipsis } from "lucide-react";
import { useApp } from "../store";
import { api } from "../api";
import { Cover } from "./Cover";

export function PlayerCard() {
  const track = useApp(s=>s.current);
  const palette = useApp(s=>s.palette);
  const brand = useApp(s=>s.ui.colorMode==="off");
  if (!track) return null;
  return <article className="oc-art">
    <button className="oc-art-button" onClick={()=>useApp.getState().setFullscreen(true)} aria-label="Открыть полноэкранный режим"
      style={{"--sleeve":brand?"var(--ruby)":palette.accent} as React.CSSProperties}>
      <Cover url={track.artwork_url} id={track.id} className="oc-sleeve" animated/>
    </button>
    <div className="oc-art-title">
      <h1>{track.title}</h1>
      <button className="oc-icon" aria-label="Меню трека" onClick={e=>{
        const rect=e.currentTarget.getBoundingClientRect();
        useApp.getState().openMenu(rect.left,rect.bottom,track,useApp.getState().queue);
      }}><Ellipsis size={21}/></button>
    </div>
    <div className="oc-artist">
      <button onClick={()=>void useApp.getState().openArtistPage(track.user.id)}>{track.user.username}</button>
      <button onClick={()=>api().openExternal(track.permalink_url)}>SoundCloud <ArrowUpRight size={13}/></button>
    </div>
  </article>;
}

import { memo } from "react";
import { CirclePlus, Ellipsis, Pause, Play } from "lucide-react";
import { useApp } from "../store";
import { formatMs } from "../lib/format";
import { Cover } from "./Cover";
import { LikeButton } from "./LikeButton";
import type { ScTrack } from "../../shared/types";

interface Props { track:ScTrack; index?:number; list?:ScTrack[]; listIndex?:number; }
const app=useApp.getState;
export const TrackCard=memo(function TrackCard({track,list,listIndex}:Props) {
  const active=useApp(s=>s.current?.id===track.id);
  const playing=useApp(s=>s.current?.id===track.id && s.playing);
  const menu=(x:number,y:number)=>app().openMenu(x,y,track,list??[track]);
  const Icon=playing?Pause:Play;
  return <article className="oc-list-card oc-song" data-active={active} onContextMenu={e=>{e.preventDefault();menu(e.clientX,e.clientY)}}>
    <button className="oc-card-info" aria-label={(playing?"Пауза · ":"Играть · ")+track.title}
      onClick={()=>active?app().togglePlay():list?.length?app().playTracks(list,listIndex??Math.max(0,list.indexOf(track))):app().playTrack(track)}>
      <div className="relative shrink-0">
        <Cover id={track.id} url={track.artwork_url} className="oc-list-cover" size="t120x120"/>
        <span className="oc-song-toggle"><Icon fill="currentColor" size={17}/></span>
      </div>
      <span><strong>{track.title}</strong><small>{track.user?.username}</small></span>
    </button>
    <time>{formatMs(track.duration)}</time>
    <LikeButton track={track} size={17}/>
    <button className="oc-icon" aria-label="Добавить в плейлист" onClick={()=>app().openPicker(track)}><CirclePlus size={17}/></button>
    <button className="oc-icon" aria-label="Действия с треком" onClick={e=>{const r=e.currentTarget.getBoundingClientRect();menu(r.x,r.bottom)}}><Ellipsis size={18}/></button>
  </article>;
});

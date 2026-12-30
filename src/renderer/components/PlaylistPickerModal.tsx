import { AnimatePresence, motion } from "framer-motion";
import { Check, Cloud, HardDrive, LoaderCircle, Plus, X } from "lucide-react";
import { useState } from "react";
import { useApp } from "../store";
import { pluralTracks } from "../lib/format";
import { Cover } from "./Cover";
import type { ScTrack } from "../../shared/types";

const app = useApp.getState;

function Picker({track}: {track:ScTrack}) {
  const profile=useApp(s=>s.profile);
  const playlists=useApp(s=>s.playlists);
  const loading=useApp(s=>s.playlistsLoading);
  const local=useApp(s=>s.localPlaylists);
  const [cloud,setCloud]=useState(!!profile);
  const [title,setTitle]=useState("");
  const [busy,setBusy]=useState<number|"new"|null>(null);
  const [error,setError]=useState("");
  const choices=cloud?playlists.filter(p=>p.user?.id===profile?.id && !p.is_album):local;
  const close=()=>{if(!busy)app().closePicker()};
  const pick=async(id?:string|number)=>{
    const name=title.trim();
    if(busy!==null || (id===undefined && !name))return;
    setError("");
    if(!cloud){
      const target = typeof id==="string"?id:app().lpCreate(name).id;
      app().lpAddTrack(target,track);
      const list=app().localPlaylists.find(p=>p.id===target);
      app().toast("Трек добавлен в «"+list?.title+"»","success");
      close();
      return;
    }
    if(!profile)return;
    setBusy(typeof id==="number"?id:"new");
    try {
      const target=typeof id==="number"?id:(await app().createPlaylist(name))?.id;
      if(target===undefined || app().profile?.id!==profile.id)return;
      if(id===undefined)setTitle("");
      await app().addTrackToPlaylist(target,track.id,track);
      if(app().pickerFor===track)setError("Не удалось сохранить трек. Попробуй ещё раз.");
    } finally {setBusy(null);}
  };
  return <motion.div className="oc-overlay" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} transition={{duration:.16}}
    onClick={e=>{if(e.target===e.currentTarget)close()}}>
    <motion.section className="oc-dialog oc-picker" role="dialog" aria-modal="true" aria-label="Добавить в плейлист"
      initial={{y:20,scale:.96}} animate={{y:0,scale:1}} exit={{scale:.975,y:10}} transition={{type:"spring",stiffness:420,damping:33}}>
      <button className="oc-icon oc-close" aria-label="Закрыть" disabled={busy!==null} onClick={close}><X size={18}/></button>
      <h2>Добавить в плейлист</h2>
      <p>{track.user?.username} · {track.title}</p>
      <div className="oc-segments">
        <button disabled={busy!==null} aria-pressed={!cloud} onClick={()=>{setCloud(false);setError("")}}><HardDrive size={16}/>На устройстве</button>
        <button disabled={busy!==null} aria-pressed={cloud} onClick={()=>{setCloud(true);setError("")}}><Cloud size={16}/>SoundCloud</button>
      </div>
      {cloud && !profile ? <>
        <p className="oc-hint">Для синхронизации плейлистов подключи свой аккаунт.</p>
        <button className="oc-primary mt-4" onClick={()=>{close();app().openAccounts()}}>Войти в SoundCloud</button>
      </> : <>
        <form onSubmit={e=>{e.preventDefault();void pick()}}>
          <input className="oc-input" aria-label="Название нового плейлиста" value={title} onChange={e=>setTitle(e.target.value)}
            placeholder="Новый плейлист" maxLength={100} disabled={busy!==null}/>
          <button className="oc-primary" disabled={!title.trim()||busy!==null}>
            {busy==="new"?<LoaderCircle size={16} className="animate-spin"/>:<Plus size={16}/>}Создать</button>
        </form>
        <p className="oc-hint">{cloud?"Новый плейлист будет приватным. ":""}При создании трек добавится сразу.</p>
        {error && <p role="alert" className="oc-hint text-red-300">{error}</p>}
        <div className="oc-picker-items">
          {cloud && loading && !choices.length && <LoaderCircle size={18} className="animate-spin m-auto"/>}
          {choices.map(p=>{
            const added=p.tracks.some(t=>t.id===track.id);
            const n="track_count" in p?p.track_count:p.tracks.length;
            return <button key={p.id} disabled={added||busy!==null} onClick={()=>void pick(p.id)}>
              <Cover id={typeof p.id==="number"?p.id:null} url={("artwork_url" in p && p.artwork_url)||p.tracks[0]?.artwork_url}
                size="t120x120" className="oc-list-cover"/>
              <strong>{p.title}</strong><small>{added?"Добавлен":n+" "+pluralTracks(n)}</small>
              {busy===p.id?<LoaderCircle size={16} className="animate-spin"/>:added?<Check size={17}/>:<Plus size={17}/>}
            </button>;
          })}
        </div>
      </>}
    </motion.section>
  </motion.div>;
}

export function PlaylistPickerModal() {
  const track=useApp(s=>s.pickerFor);
  return <AnimatePresence>{track && <Picker key={track.id} track={track}/>}</AnimatePresence>;
}

import { memo, useEffect, useRef, useState } from "react";
import { ArrowUpRight, AudioLines, ChevronLeft, ChevronRight, LoaderCircle, Play, Radio, Search, SlidersHorizontal } from "lucide-react";
import { useApp } from "../store";
import { Cover } from "../components/Cover";
import { GlassLens } from "../components/GlassLens";
import { api } from "../api";
import { freshTracks } from "../lib/queue";
import type { ScTrack } from "../../shared/types";
import { formatTime } from "../lib/format";

const app=useApp.getState;
const genres = [
  ["Hip-Hop", "#a01d31", "hiphoprap"], ["Techno", "#433982", "techno"], ["House", "#bb4828", "house"],
  ["Ambient", "#16625e", "ambient"], ["Rock", "#743358", "rock"], ["Drum & Bass", "#314d7c", "drumbass"],
];
const openSearch=()=>{
  app().setPage("search");
  document.getElementById("oc-search")?.focus();
};

function Genres() {
  return <section className="oc-shelf">
    <div className="oc-heading"><h2>По жанрам</h2><button className="oc-link" onClick={()=>app().setPage("charts")}>Все жанры <ChevronRight size={15}/></button></div>
    <div className="oc-genres">
      {genres.map(([name,color,id],i)=><button key={name}
        onClick={()=>{app().setPage("charts");void app().loadCharts("soundcloud:genres:"+id);}}
        style={{background:"linear-gradient(120deg,"+ color +",color-mix(in srgb,"+color+" 30%,#0a0609))"}}>
        <svg aria-hidden="true" viewBox="0 0 160 96" preserveAspectRatio="xMidYMid slice">
          {Array.from({length:21},(_,j)=><ellipse key={j} cx={140-j*1.6} cy={69+Math.sin(i+j/8)*16}
            rx={17+j*(1.3+i*.14)} ry={56-j*1.4} fill="none" stroke="currentColor" strokeWidth=".85"
            transform={"rotate("+(i*38+j*2.7)+" 123 67)"}/>)}
        </svg><span>{name}</span><ArrowUpRight size={16}/>
      </button>)}
    </div>
  </section>;
}

const Shelf = memo(function Shelf({name,tracks}:{name:string;tracks:ScTrack[]}) {
  const ref=useRef<HTMLDivElement>(null);
  const slide=(n:number)=>ref.current?.scrollBy({left:n*ref.current.clientWidth*.84,behavior:app().ui.reduceMotion?"instant":"smooth"});
  if(!tracks.length) return null;
  return <section className="oc-shelf">
    <div className="oc-heading"><h2>{name}</h2>
      {tracks.length>5 && <div><button className="oc-icon" aria-label="Прокрутить влево" onClick={()=>slide(-1)}><ChevronLeft size={17}/></button>
        <button className="oc-icon" aria-label="Прокрутить вправо" onClick={()=>slide(1)}><ChevronRight size={17}/></button></div>}
    </div>
    <div className="oc-scroll" ref={ref}>
      {tracks.slice(0,18).map((track,i)=><button className="oc-tile" key={track.id+"-"+i}
        onClick={()=>app().playTracks(tracks,i)}
        onContextMenu={e=>{ e.preventDefault();app().openMenu(e.clientX,e.clientY,track,tracks); }}>
        <Cover url={track.artwork_url} className="oc-tile-cover" size="t200x200" id={track.id}/>
        <span><Play size={16} fill="currentColor"/></span>
        <strong>{track.title}</strong><small>{track.user?.username}</small>
      </button>)}
    </div>
  </section>;
});

function Mix() {
  const seed = useApp(s=>s.current ?? s.history[0] ?? s.likes[0]);
  const [loading,setLoading]=useState(false);
  const [mixMode,setMixMode]=useState<"new"|"mix"|"known">("mix");
  const [menu,setMenu]=useState(false);
  const play = async () => {
    const {queue,history,likes,related,relatedFor} = app();
    const known = [...new Map([...likes,...history].map(t=>[t.id,t])).values()];
    setMenu(false);setLoading(true);
    try {
      let tracks: ScTrack[] = [];
      if(mixMode!=="known") {
        const list = seed ? (relatedFor===seed.id && related.length ? related : await api().getRelated(seed.id)) :
          await api().getCharts("soundcloud:genres:all-music");
        tracks = freshTracks(mixMode==="new" ? known : seed?[seed]:[],list);
      }
      if (mixMode!=="new") {
        for (const track of freshTracks(tracks,known)) {
          const pos=Math.min(tracks.length, 2 + Math.floor(Math.random()*Math.max(1,tracks.length)));
          tracks.splice(pos,0,track);
        }
      }
      if (app().queue!==queue || app().page!=="home") return;
      if (tracks.length) app().playTracks(tracks,0);
      else app().toast("Для микса мало треков. Выберите музыку в поиске или чартах");
    } catch { app().toast("Не удалось собрать микс. Проверьте подключение к SoundCloud","error"); }
    finally { setLoading(false); }
  };
  return <section className="oc-hero">
    <div className="oc-eyebrow"><AudioLines size={17}/> ONECLOUD MIX</div>
    <h1>Твоя волна</h1>
    <p>{mixMode==="known"?"Лайки и недавние треки":seed?"На основе «"+seed.title+"»":"Начните с популярных треков SoundCloud"}</p>
    <div className="oc-hero-buttons">
      <button className="oc-primary" disabled={loading} onClick={()=>void play()}>
        {loading?<LoaderCircle className="animate-spin" size={16}/>:<Play size={15} fill="currentColor"/>}
        {loading?"Собираем…":"Слушать микс"}
      </button>
      <button className="oc-secondary oc-gloss" aria-expanded={menu} aria-label="Настроить микс" onClick={()=>setMenu(v=>!v)}>
        <GlassLens radius={20}/><SlidersHorizontal size={17}/>
      </button>
    </div>
    {menu && <div className="oc-mix-menu glass glass-blur">
      {(["mix","new","known"] as const).map((id,i)=><button key={id} aria-pressed={mixMode===id}
        disabled={id==="known" && !seed} onClick={()=>{setMixMode(id);setMenu(false);}}>{["Всё вместе","Только новое","Знакомые треки"][i]}</button>)}
    </div>}
  </section>;
}

export function HomePage() {
  const history=useApp(s=>s.history);
  const likes=useApp(s=>s.likes);
  const current=useApp(s=>s.current);
  const related=useApp(s=>s.related);
  const moments=useApp(s=>s.moments);
  const seed=current ?? history[0] ?? likes[0];
  useEffect(()=>{
    if (seed) void app().loadRelated(seed);
  },[seed]);
  return <div className="oc-home">
    <Mix/>
    <Shelf name="Недавно слушали" tracks={history}/>
    <Shelf name="Ваши лайки" tracks={likes}/>
    <Shelf name="Вам может понравиться" tracks={related}/>
    <Genres/>
    {!history.length && !likes.length && <section className="oc-shelf">
      <div className="oc-heading"><h2>Быстрый старт</h2></div>
      <div className="oc-quick">
        <button onClick={openSearch}><Search size={19}/><div><strong>Найти музыку</strong><small>По названию, строчке или ссылке</small></div><ChevronRight size={16}/></button>
        <button onClick={()=>app().setPage("mine")}><Radio size={19}/><div><strong>Перенести плейлисты</strong><small>Spotify, Яндекс Музыка, YouTube</small></div><ChevronRight size={16}/></button>
      </div>
    </section>}
    {moments.length>0 && <section className="oc-shelf">
      <div className="oc-heading"><h2>Моменты</h2><button className="oc-link" onClick={()=>app().setPage("moments")}>Все <ChevronRight size={15}/></button></div>
      <div className="oc-quick">{moments.slice(0,2).map(m=><button key={m.track.id+"-"+m.time} onClick={()=>app().playMoment(m)}>
        <Play size={17}/><div><strong>{m.line || m.track.title}</strong><small>{formatTime(m.time)} · {m.track.title}</small></div>
      </button>)}</div>
    </section>}
  </div>;
}

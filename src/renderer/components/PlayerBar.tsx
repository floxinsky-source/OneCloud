import { useMemo } from "react";
import { useApp } from "../store";
import { Bookmark, CirclePlus, Disc3, ListMusic, Maximize, Mic2, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Volume1, Volume2, VolumeX, LoaderCircle } from "lucide-react";
import { formatTime } from "../lib/format";
import { Cover } from "./Cover";
import { LikeButton } from "./LikeButton";
import { ProgressBar } from "./ProgressBar";
import { GlassLens } from "./GlassLens";

const app = useApp.getState;

function useTrackMoments(){
  const id=useApp(s=>s.current?.id);
  const all=useApp(s=>s.moments);
  return useMemo(()=>all.filter(m=>m.track.id===id),[all,id]);
}

function Timeline() {
  const duration = useApp(s=>s.duration);
  const position = useApp(s=>s.position);
  const moments = useTrackMoments();
  return <div className="oc-timeline">
    <time>{formatTime(position)}</time>
    <div className="oc-track-line">
      <ProgressBar position={position} duration={duration} onSeek={s=>app().seek(s)}/>
      {duration>0 && moments.map(m=>
        <button key={m.time} className="oc-tick" style={{left:Math.min(100,m.time*100/duration)+"%"}}
          aria-label={"Момент " + formatTime(m.time)} onClick={()=>app().seek(m.time)}/>)}
    </div>
    <time>{formatTime(duration)}</time>
  </div>;
}

export function MomentButton() {
  const moments=useTrackMoments();
  const marked=useApp(s=>moments.some(m=>Math.abs(m.time-Math.floor(s.position))<=2));
  const enabled = useApp(s=>Boolean(s.current));
  return <button className="oc-icon" disabled={!enabled} aria-label={marked?"Убрать момент":"Сохранить момент"} aria-pressed={marked}
    onClick={()=>app().toggleMoment()}><Bookmark size={17} fill={marked?"currentColor":"none"}/></button>;
}

function Transport() {
  const playing = useApp(s=>s.playing);
  const buffering = useApp(s=>s.buffering);
  const enabled = useApp(s=>Boolean(s.current));
  const shuffle = useApp(s=>s.shuffle);
  const repeat = useApp(s=>s.repeat);
  const RepeatIcon = repeat==="one" ? Repeat1 : Repeat;
  return <div className="oc-controls">
    <button className="oc-icon" aria-pressed={shuffle} aria-label="Перемешать" onClick={()=>app().toggleShuffle()}><Shuffle size={17}/></button>
    <button className="oc-icon" disabled={!enabled} aria-label="Предыдущий трек" onClick={()=>app().prev()}><SkipBack size={19} fill="currentColor"/></button>
    <button className="oc-play" aria-label={enabled ? playing || buffering ? "Пауза" : "Играть" : "Найти музыку"}
      onClick={()=>enabled ? app().togglePlay() : document.getElementById("oc-search")?.focus()}>
      {buffering ? <LoaderCircle className="animate-spin" size={20}/> : playing ? <Pause size={18} fill="currentColor"/> : <Play size={18} fill="currentColor" style={{marginLeft:2}}/>}
    </button>
    <button className="oc-icon" disabled={!enabled} aria-label="Следующий трек" onClick={()=>app().next()}><SkipForward size={19} fill="currentColor"/></button>
    <button className="oc-icon" aria-pressed={repeat!=="off"} aria-label={repeat==="all"?"Повтор списка":repeat==="one"?"Повтор трека":"Включить повтор списка"}
      onClick={()=>app().cycleRepeat()}><RepeatIcon size={17}/></button>
  </div>;
}

function Volume() {
  const volume = useApp(s=>s.volume);
  const muted = useApp(s=>s.muted);
  const silent = muted || !volume;
  const Icon = silent ? VolumeX : volume<.5 ? Volume1 : Volume2;
  return <div className="oc-volume">
    <button className="oc-icon" aria-label={silent?"Включить звук":"Выключить звук"}
      onClick={()=>volume===0 ? app().setVolume(.5) : app().toggleMute()}><Icon size={18}/></button>
    <input className="range" aria-label="Громкость" type="range" min={0} max={1} step={.01}
      value={muted?0:volume} onChange={e=>app().setVolume(Number(e.target.value))}
      style={{background:"linear-gradient(to right,#e9e6e7 "+(muted?0:volume*100)+"%,#ffffff2b 0)"}}/>
  </div>;
}

export function PlayerBar() {
  const track = useApp(s=>s.current);
  const queue = useApp(s=>s.queueOpen);
  const now = useApp(s=>s.page==="now");
  const open = () => {
    if (!track) { document.getElementById("oc-search")?.focus(); return; }
    if (now) app().backStack.length ? app().goBack() : app().setPage("home");
    else app().setPage("now");
  };
  return <footer className="oc-player" aria-label="Плеер">
    <GlassLens/>
    <div className="oc-current">
      <button className="oc-current-info" onClick={open} aria-label={track?"Открыть текущий трек":"Найти музыку"}>
        {track ? <Cover url={track.artwork_url} id={track.id} className="oc-thumbnail" size="t120x120"/> :
          <span className="oc-thumbnail oc-empty-thumb"><Disc3 size={25} strokeWidth={1.5}/></span>}
        <span><strong>{track?.title ?? "Выбрать музыку"}</strong><small>{track?.full_track===false?"Фрагмент · ":""}{track?.user?.username ?? "Поиск в SoundCloud"}</small></span>
      </button>
      {track && <>
        <LikeButton track={track} size={18}/>
        <button className="oc-icon" aria-label="Добавить в плейлист" onClick={()=>app().openPicker(track)}><CirclePlus size={18}/></button>
      </>}
    </div>
    <div className="oc-center"><Transport/><Timeline/></div>
    <div className="oc-actions">
      <MomentButton/>
      <button className="oc-icon" disabled={!track} aria-label="Текст песни" aria-pressed={now} onClick={open}><Mic2 size={18}/></button>
      <button className="oc-icon" aria-label="Очередь" aria-pressed={queue} onClick={()=>app().toggleQueue()}><ListMusic size={19}/></button>
      <Volume/>
      <button className="oc-icon" disabled={!track} aria-label="На весь экран" onClick={()=>app().setFullscreen(true)}><Maximize size={17}/></button>
    </div>
  </footer>;
}

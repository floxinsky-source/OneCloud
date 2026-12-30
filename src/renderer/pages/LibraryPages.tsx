import { LibrarySource } from "../components/LibrarySource";
import { SC_LINK } from "../../shared/soundcloudLink";
import { Link2, LoaderCircle, Plus, Search } from "lucide-react";
import { api } from "../api";
import { motion } from "framer-motion";
import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "../store";
import { pluralTracks } from "../lib/format";
import { PlaylistCard, PlaylistTabs } from "../components/PlaylistCard";
import { SkeletonGrid } from "../components/Skeleton";
import { TrackCard } from "../components/TrackCard";
import {
  ClockIcon,
  HeartIcon,
  PauseIcon,
  PlayIcon,
  RefreshIcon,
  ShuffleIcon,
  Spinner,
} from "../components/Icons";
import type { ScPlaylist, ScTrack } from "../../shared/types";

/** интервал автообновления открытой страницы библиотеки */
const REFRESH_MS = 45_000;

/**
 * Периодически (и при монтировании) вызывает load(), пока shouldLoad() говорит, что
 * данные устарели. shouldLoad обязан читать стор через getState() — тогда эффект не
 * перезапускается на каждый рендер и не зацикливается при пустом ответе сервера.
 */
function useAutoRefresh(shouldLoad: () => boolean, load: () => void): void {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), REFRESH_MS);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (shouldLoad()) load();
  }, [tick, shouldLoad, load]);
}

// ---------- общие куски ----------

function Empty({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <div className="h-full flex flex-col items-center justify-center gap-4 text-center">
      <motion.div
        className="w-16 h-16 rounded-2xl glass flex items-center justify-center text-white/60"
        animate={{ y: [0, -9, 0] }}
        transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
      >
        {icon}
      </motion.div>
      <p className="text-[13.5px] text-white/50 max-w-[340px] leading-relaxed">{text}</p>
    </div>
  );
}

/** Шапка страницы списка: заголовок, счётчик и кнопки Играть/Перемешать/Обновить. */
function ListHeader({
  title,
  count,
  unit,
  tracks,
  onRefresh,
  refreshing,
}: {
  title: string;
  count: number;
  unit: string;
  tracks: ScTrack[];
  onRefresh?: () => void;
  refreshing?: boolean;
}) {
  const playTracks = useApp((s) => s.playTracks);
  const toggleShuffle = useApp((s) => s.toggleShuffle);
  const shuffle = useApp((s) => s.shuffle);
  const current = useApp((s) => s.current);
  const playing = useApp((s) => s.playing);
  const inList = current != null && tracks.some((t) => t.id === current.id);

  const playShuffled = () => {
    if (!tracks.length) return;
    if (!shuffle) toggleShuffle();
    playTracks(tracks, Math.floor(Math.random() * tracks.length));
  };

  return (
    <div className="flex items-end justify-between gap-4 shrink-0">
      <div className="flex items-baseline gap-3 min-w-0">
        <h1 className="text-[22px] font-extrabold tracking-tight truncate">{title}</h1>
        <span className="text-[12.5px] text-white/45 tabular-nums whitespace-nowrap">
          {count} {unit === "треков" ? pluralTracks(count) : unit}
        </span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {onRefresh && (
          <motion.button
            className="px-3 py-2 rounded-xl text-[12.5px] font-bold text-white/70 hover:text-white bg-white/[0.06] border border-white/[0.12] hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.22)] hover:border-[rgba(var(--oc-accent-rgb,225,6,19),0.45)] transition flex items-center gap-2"
            whileTap={{ scale: 0.96 }}
            aria-label="Обновить с SoundCloud"
            onClick={onRefresh}
            disabled={refreshing}
          >
            <span className={refreshing ? "animate-spin" : ""}>
              <RefreshIcon size={14} />
            </span>
            Обновить
          </motion.button>
        )}
        <motion.button
          className="px-5 py-2 rounded-xl text-[12.5px] font-bold text-white flex items-center gap-2 transition disabled:opacity-45"
          style={{ background: "linear-gradient(135deg, rgb(var(--oc-accent-rgb, 225, 6, 19)), color-mix(in srgb, rgb(var(--oc-accent-rgb, 225, 6, 19)) 70%, #000))", boxShadow: "0 6px 22px rgba(var(--oc-accent-rgb, 225, 6, 19),0.4)" }}
          whileTap={{ scale: 0.96 }}
          disabled={!tracks.length}
          onClick={() => {
            if (inList && playing) useApp.getState().togglePlay();
            else playTracks(tracks, 0);
          }}
        >
          {inList && playing ? <PauseIcon size={14} /> : <PlayIcon size={14} />}
          {inList && playing ? "Пауза" : "Играть"}
        </motion.button>
        <motion.button
          className="px-4 py-2 rounded-xl text-[12.5px] font-bold text-white/85 bg-white/[0.06] border border-white/[0.12] hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.22)] hover:border-[rgba(var(--oc-accent-rgb,225,6,19),0.45)] transition flex items-center gap-2 disabled:opacity-45"
          whileTap={{ scale: 0.96 }}
          disabled={!tracks.length}
          onClick={playShuffled}
        >
          <ShuffleIcon size={14} /> Перемешать
        </motion.button>
      </div>
    </div>
  );
}

// ---------- лайки ----------

function LikesContent() {
  const likes = useApp((s) => s.likes);
  const error=useApp(s=>s.likesError);
  const likesNext = useApp((s) => s.likesNext);
  const likesLoading = useApp((s) => s.likesLoading);
  const loadMoreLikes = useApp((s) => s.loadMoreLikes);
  const sentinelRef = useRef<HTMLDivElement>(null);

  // авто-подгрузка при появлении sentinel во вьюпорте
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !likesNext || error || likesLoading) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) void loadMoreLikes();
      },
      { rootMargin: "300px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [likesNext, loadMoreLikes, error, likesLoading]);

  if (!likes.length && likesLoading) return <SkeletonGrid />;
  if(!likes.length && (likesNext||error))return <button className="oc-secondary" onClick={()=>void (likesNext?loadMoreLikes():useApp.getState().loadLikes())}>Повторить</button>;
  if (!likes.length) {
    return <Empty icon={<HeartIcon size={26} />} text="Пока нет лайков. Нажми на сердце рядом с треком, чтобы сохранить его здесь." />;
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        {likes.map((t: ScTrack, i) => (
          <TrackCard key={`${t.id}-${i}`} track={t} index={i} list={likes} listIndex={i} />
        ))}
      </div>
      <div ref={sentinelRef} className="h-1" />
      {(likesNext || likesLoading) && (
        <div className="flex justify-center py-5">
          <button
            className="px-6 py-2.5 rounded-xl text-[13px] font-bold text-white/85 bg-white/[0.06] border border-white/[0.1] hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.25)] hover:border-[rgba(var(--oc-accent-rgb,225,6,19),0.5)] transition flex items-center gap-2"
            onClick={() => void loadMoreLikes()}
            disabled={likesLoading}
          >
            {likesLoading ? <Spinner size={14} /> : null}
            Показать ещё
          </button>
        </div>
      )}
    </>
  );
}

export function LikesPage() {
  const source=useApp(s=>s.librarySource);
  const err=useApp(s=>s.likesError);
  const profile = useApp((s) => s.profile);
  const likes = useApp((s) => s.likes);
  const loadLikes = useApp((s) => s.loadLikes);
  const likesLoading = useApp((s) => s.likesLoading);

  // автозаполнение пустого списка (дальше — вручную «Обновить», чтобы не схлопывать подгруженное)
  const shouldLoad = useCallback(() => {
    const st = useApp.getState();
    if ((!st.profile && !st.librarySource) || st.likesLoading) return false;
    return (st.librarySource?st.sourceLikes.length<=100:st.likes.length===0) && Date.now()-st.likesAt>REFRESH_MS;
  }, []);
  useAutoRefresh(shouldLoad, loadLikes);

  return (
    <div className="h-full flex flex-col px-6 py-5 gap-4 min-h-0">
      <ListHeader title="Лайки" count={likes.length} unit="треков" tracks={likes} onRefresh={profile||source ? () => void loadLikes() : undefined} refreshing={likesLoading} />
      {!profile&&<LibrarySource/>}
      {err&&<p role="alert" className="oc-note">{err}</p>}
      <div className="flex-1 min-h-0 overflow-y-auto pr-1 pb-2">
        <LikesContent />
      </div>
    </div>
  );
}

// ---------- плейлисты ----------

export function PlaylistsPage() {
  const source=useApp(s=>s.librarySource);
  const favorites=useApp(s=>s.sourceFavorites);
  const err=useApp(s=>s.listsError);
  const profile = useApp((s) => s.profile);
  const playlists = useApp((s) => s.playlists);
  const playlistsLoading = useApp((s) => s.playlistsLoading);
  const loadPlaylists = useApp((s) => s.loadPlaylists);

  const saved = useApp(s=>s.savedPlaylists);
  const [link,setLink] = useState("");
  const [busy,setBusy] = useState(false);
  const shouldLoad = useCallback(() => {
    const s = useApp.getState();
    return Boolean((s.profile||s.librarySource) && !s.playlistsLoading && Date.now()-s.playlistsAt>REFRESH_MS);
  },[]);
  useAutoRefresh(shouldLoad,loadPlaylists);
  const save = async () => {
    if (busy || !link.trim()) return;
    const app=useApp.getState();
    if(!SC_LINK.test(link.trim())){
      app.toast("Нужна ссылка на плейлист SoundCloud","error");return;
    }
    setBusy(true);
    try {
      const result=await api().resolve(link.trim());
      if(result.type!=="playlist"){app.toast("Это трек. Вставь ссылку на плейлист");return;}
      const s=useApp.getState();
      if(s.savedPlaylists.some(p=>p.id===result.playlist.id) || s.playlists.some(p=>p.id===result.playlist.id)){
        s.toast("Плейлист уже в коллекции");
      } else s.toggleSavedPlaylist(result.playlist);
      setLink("");
    } catch(e) { app.toast((e as Error).message,"error"); }
    finally {setBusy(false);}
  };
  function findPlaylists(){
    const s=useApp.getState();
    s.setQuery("");s.setSearchTab("playlists");s.setPage("search");
    document.getElementById("oc-search")?.focus();
  }
  const cards = (items:ScPlaylist[]) => <div className="oc-playlist-cards">{items.map(p=>
    <PlaylistCard playlist={p} key={p.id}/>)}</div>;
  return <div className="oc-page oc-library">
    <div className="oc-library-head"><h1>Плейлисты</h1><PlaylistTabs/></div>
    {!profile&&<LibrarySource/>}
    {(profile||source)&&<>
      <h2>{source?"Плейлисты профиля":"Мои в SoundCloud"} <span>{playlists.length}</span>
        <button className="oc-icon" aria-label="Обновить плейлисты" disabled={playlistsLoading} onClick={()=>void loadPlaylists()}>
          <RefreshIcon size={16} className={playlistsLoading?"animate-spin":""}/></button>
      </h2>
      {err&&<p role="alert" className="oc-note">{err}</p>}
      {playlists.length?cards(playlists):playlistsLoading?<SkeletonGrid/>:!err&&
        <p className="oc-note">{source?"У профиля нет открытых плейлистов.":"Пока нет плейлистов. Нажми на плюс рядом с треком, чтобы создать первый."}</p>}
      {favorites.length>0&&<><h2>Понравившиеся плейлисты <span>{favorites.length}</span></h2>{cards(favorites)}</>}
    </>}
    <form className="oc-add-link" onSubmit={e=>{e.preventDefault();void save()}}>
      <label><Link2 size={17}/><input className="oc-input" aria-label="Ссылка на плейлист" type="text" inputMode="url"
        value={link} onChange={e=>setLink(e.target.value)} placeholder="Вставь ссылку на плейлист SoundCloud" disabled={busy}/></label>
      <button className="oc-primary" disabled={busy||!link.trim()}>
        {busy?<LoaderCircle size={16} className="animate-spin"/>:<Plus size={16}/>}Сохранить</button>
      <button type="button" onClick={findPlaylists} className="oc-secondary"><Search size={16}/>Найти</button>
    </form>
    {(saved.length>0||(!source&&!profile))&&<h2>Сохранённые <span>{saved.length}</span></h2>}
    {saved.length?cards(saved):!source&&!profile&&<div className="oc-collection-empty">
      <div><strong>Сохрани подборки других авторов</strong>
      <p>Вставь ссылку выше или нажми на закладку в поиске. При открытии список треков обновится.</p></div>
      <button className="oc-secondary" onClick={findPlaylists}><Search size={16}/>Поиск плейлистов</button>
    </div>}
  </div>;
}

// ---------- история ----------

function HistoryContent() {
  const history = useApp((s) => s.history);
  const historyLoading = useApp((s) => s.historyLoading);

  if (!history.length && historyLoading) return <SkeletonGrid />;
  if (!history.length) {
    return <Empty icon={<ClockIcon size={26} />} text="Включи первый трек, и он появится здесь." />;
  }
  return (
    <div className="grid grid-cols-2 gap-3">
      {history.map((t: ScTrack, i) => (
        <TrackCard key={`${t.id}-${i}`} track={t} index={i} list={history} listIndex={i} />
      ))}
    </div>
  );
}

export function HistoryPage() {
  const profile = useApp((s) => s.profile);
  const history = useApp((s) => s.history);
  const loadHistory = useApp((s) => s.loadHistory);
  const historyLoading = useApp((s) => s.historyLoading);

  const shouldLoad = useCallback(() => {
    const st = useApp.getState();
    if (!st.profile || st.historyLoading) return false;
    return st.history.length === 0 || Date.now() - st.historyAt > REFRESH_MS;
  }, []);
  useAutoRefresh(shouldLoad, loadHistory);

  return (
    <div className="h-full flex flex-col px-6 py-5 gap-4 min-h-0">
      <ListHeader title="История" count={history.length} unit="треков" tracks={history} onRefresh={profile ? () => void loadHistory() : undefined} refreshing={historyLoading} />
      <div className="flex-1 min-h-0 overflow-y-auto pr-1 pb-2">
        <HistoryContent />
      </div>
    </div>
  );
}

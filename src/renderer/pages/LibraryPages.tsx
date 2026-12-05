// Три отдельных страницы библиотеки: Лайки, Плейлисты, История.
// У каждой — заголовок, счётчик, кнопки «Играть»/«Перемешать»/«Обновить».
// Без входа — карточка «Войти через SoundCloud». Лайки подгружаются при скролле.
// Данные синхронизируются: пустой список добирается, устаревший (старше 45с)
// плейлисты/история обновляются при открытии страницы и по таймеру — без циклов запросов.
import { motion } from "framer-motion";
import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "../store";
import { pluralTracks } from "../lib/format";
import { PlaylistCard } from "../components/PlaylistCard";
import { SkeletonGrid } from "../components/Skeleton";
import { TrackCard } from "../components/TrackCard";
import {
  ClockIcon,
  HeartIcon,
  LogoutIcon,
  MusicNoteIcon,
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

function LoginCard() {
  const doLogin = useApp((s) => s.doLogin);
  const [busy, setBusy] = useState(false);

  return (
    <div className="h-full flex items-center justify-center p-6">
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: "spring", stiffness: 260, damping: 26 }}
        className="glass glow-ring px-10 py-10 flex flex-col items-center gap-6 text-center max-w-[440px]"
      >
        <motion.div
          className="w-20 h-20 rounded-3xl flex items-center justify-center text-[rgb(var(--oc-accent-rgb,225,6,19))]"
          style={{ background: "rgba(var(--oc-accent-rgb, 225, 6, 19),0.1)", border: "1px solid rgba(var(--oc-accent-rgb, 225, 6, 19),0.35)" }}
          animate={{ scale: [1, 1.06, 1] }}
          transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
        >
          <HeartIcon size={36} />
        </motion.div>
        <div>
          <h2 className="text-[21px] font-extrabold">Слушать своё</h2>
          <p className="text-[13.5px] text-white/55 leading-relaxed mt-2">
            Войдите в аккаунт SoundCloud — появятся ваши лайки, плейлисты и история прослушиваний, а кнопка сердечка
            начнёт работать.
          </p>
        </div>
        <button
          className="px-6 py-3 rounded-xl text-[13.5px] font-bold text-white flex items-center gap-2.5 transition disabled:opacity-60"
          style={{ background: "linear-gradient(135deg, rgb(var(--oc-accent-rgb, 225, 6, 19)), color-mix(in srgb, rgb(var(--oc-accent-rgb, 225, 6, 19)) 70%, #000))", boxShadow: "0 8px 28px rgba(var(--oc-accent-rgb, 225, 6, 19),0.45)" }}
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void doLogin().finally(() => setBusy(false));
          }}
        >
          {busy ? <Spinner size={15} /> : <LogoutIcon size={16} className="rotate-180" />}
          Войти через SoundCloud
        </button>
      </motion.div>
    </div>
  );
}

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
            title="Обновить с SoundCloud"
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
          Играть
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

function pluralPlaylists(count: number): string {
  if (count % 10 === 1 && count % 100 !== 11) return "плейлист";
  if (count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 12 || count % 100 > 14)) return "плейлиста";
  return "плейлистов";
}

// ---------- лайки ----------

function LikesContent() {
  const likes = useApp((s) => s.likes);
  const likesNext = useApp((s) => s.likesNext);
  const likesLoading = useApp((s) => s.likesLoading);
  const loadMoreLikes = useApp((s) => s.loadMoreLikes);
  const sentinelRef = useRef<HTMLDivElement>(null);

  // авто-подгрузка при появлении sentinel во вьюпорте
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) void loadMoreLikes();
      },
      { rootMargin: "300px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [likesNext, loadMoreLikes]);

  if (!likes.length && likesLoading) return <SkeletonGrid />;
  if (!likes.length) {
    return <Empty icon={<HeartIcon size={26} />} text="Пока нет лайков. Ищи треки и жми сердечко — они появятся здесь." />;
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
  const profile = useApp((s) => s.profile);
  const likes = useApp((s) => s.likes);
  const loadLikes = useApp((s) => s.loadLikes);
  const likesLoading = useApp((s) => s.likesLoading);

  // автозаполнение пустого списка (дальше — вручную «Обновить», чтобы не схлопывать подгруженное)
  const shouldLoad = useCallback(() => {
    const st = useApp.getState();
    if (!st.profile || st.likesLoading) return false;
    return st.likes.length === 0 && Date.now() - st.likesAt > REFRESH_MS;
  }, []);
  useAutoRefresh(shouldLoad, loadLikes);

  if (!profile) return <LoginCard />;

  return (
    <div className="h-full flex flex-col px-6 py-5 gap-4 min-h-0">
      <ListHeader title="Лайки" count={likes.length} unit="треков" tracks={likes} onRefresh={() => void loadLikes()} refreshing={likesLoading} />
      <div className="flex-1 min-h-0 overflow-y-auto pr-1 pb-2">
        <LikesContent />
      </div>
    </div>
  );
}

// ---------- плейлисты ----------

export function PlaylistsPage() {
  const profile = useApp((s) => s.profile);
  const playlists = useApp((s) => s.playlists);
  const playlistsLoading = useApp((s) => s.playlistsLoading);
  const loadPlaylists = useApp((s) => s.loadPlaylists);

  // синхронизация: при открытии и раз в 45с подтягиваем плейлисты с SoundCloud
  const shouldLoad = useCallback(() => {
    const st = useApp.getState();
    if (!st.profile || st.playlistsLoading) return false;
    return st.playlists.length === 0 || Date.now() - st.playlistsAt > REFRESH_MS;
  }, []);
  useAutoRefresh(shouldLoad, loadPlaylists);

  if (!profile) return <LoginCard />;

  return (
    <div className="h-full flex flex-col px-6 py-5 gap-4 min-h-0">
      <div className="flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-baseline gap-3 min-w-0">
          <h1 className="text-[22px] font-extrabold tracking-tight truncate">Плейлисты</h1>
          <span className="text-[12.5px] text-white/45 tabular-nums">
            {playlists.length} {pluralPlaylists(playlists.length)}
          </span>
        </div>
        <motion.button
          className="px-3 py-2 rounded-xl text-[12.5px] font-bold text-white/70 hover:text-white bg-white/[0.06] border border-white/[0.12] hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.22)] hover:border-[rgba(var(--oc-accent-rgb,225,6,19),0.45)] transition flex items-center gap-2"
          whileTap={{ scale: 0.96 }}
          title="Обновить с SoundCloud"
          onClick={() => void loadPlaylists()}
          disabled={playlistsLoading}
        >
          <span className={playlistsLoading ? "animate-spin" : ""}>
            <RefreshIcon size={14} />
          </span>
          Обновить
        </motion.button>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto pr-1 pb-2">
        {!playlists.length && playlistsLoading ? (
          <SkeletonGrid />
        ) : !playlists.length ? (
          <Empty
            icon={<MusicNoteIcon size={26} />}
            text="Плейлистов пока нет — создайте их на SoundCloud, и они появятся здесь."
          />
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {playlists.map((p: ScPlaylist, i) => (
              <PlaylistCard key={p.id} playlist={p} index={i} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------- история ----------

function HistoryContent() {
  const history = useApp((s) => s.history);
  const historyLoading = useApp((s) => s.historyLoading);

  if (!history.length && historyLoading) return <SkeletonGrid />;
  if (!history.length) {
    return <Empty icon={<ClockIcon size={26} />} text="История пуста: включите трек — и он появится здесь." />;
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

  if (!profile) return <LoginCard />;

  return (
    <div className="h-full flex flex-col px-6 py-5 gap-4 min-h-0">
      <ListHeader title="История" count={history.length} unit="треков" tracks={history} onRefresh={() => void loadHistory()} refreshing={historyLoading} />
      <div className="flex-1 min-h-0 overflow-y-auto pr-1 pb-2">
        <HistoryContent />
      </div>
    </div>
  );
}

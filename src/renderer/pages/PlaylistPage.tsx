// Страница плейлиста: большая обложка, название, автор, количество, «Играть»/«Перемешать»,
// список треков с номерами и эквалайзером у играющего.
// Строки — memo с дешевой анимацией появления (только fade): в плейлистах бывают
// сотни треков, spring-анимации на каждую строку заметно тормозили первый рендер.
import { memo, useCallback, useState } from "react";
import { motion } from "framer-motion";
import { useApp } from "../store";
import { formatMs, pluralTracks } from "../lib/format";
import { Cover } from "../components/Cover";
import { DuplicatesModal } from "../components/DuplicatesModal";
import { Equalizer } from "../components/Equalizer";
import { LikeButton } from "../components/LikeButton";
import { CloseIcon, MusicNoteIcon, PauseIcon, PlayIcon, ShuffleIcon } from "../components/Icons";
import type { ScTrack } from "../../shared/types";

interface TrackRowProps {
  track: ScTrack;
  position: number;
  listIndex: number;
  tracks: ScTrack[];
  /** можно ли убрать трек из этого плейлиста (свой плейлист, не альбом) */
  canRemove?: boolean;
  onRemove?: (track: ScTrack) => void;
}

const TrackRow = memo(function TrackRow({ track, position, listIndex, tracks, canRemove, onRemove }: TrackRowProps) {
  const queue = useApp((s) => s.queue);
  const index = useApp((s) => s.index);
  const playing = useApp((s) => s.playing);
  const playNow = useApp((s) => s.playNow);
  const isCurrent = queue[index]?.id === track.id;

  return (
    <motion.button
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.22, delay: Math.min(listIndex * 0.012, 0.2) }}
      className={`group w-full text-left flex items-center gap-3.5 px-3 py-2.5 rounded-2xl transition-colors ${
        isCurrent ? "bg-[rgba(var(--oc-accent-rgb,225,6,19),0.12)] border border-[rgba(var(--oc-accent-rgb,225,6,19),0.35)]" : "border border-transparent hover:bg-white/[0.05]"
      }`}
      onClick={() => (isCurrent ? useApp.getState().setPage("now") : playNow(tracks, position))}
      onContextMenu={(e) => {
        e.preventDefault();
        useApp.getState().openMenu(e.clientX, e.clientY, track, tracks);
      }}
    >
      <span className="w-7 flex justify-center shrink-0">
        {isCurrent ? (
          <Equalizer playing={playing} bars={3} />
        ) : (
          <span className="text-[12.5px] tabular-nums text-white/40 group-hover:text-white/75">{position + 1}</span>
        )}
      </span>

      <Cover url={track.artwork_url} id={track.id} className="w-11 h-11 rounded-lg shrink-0" size="t120x120" />

      <span className="min-w-0 flex-1">
        <span className={`block text-[13.5px] font-semibold truncate ${isCurrent ? "text-[rgb(var(--oc-accent-rgb,225,6,19))]" : "text-white/90"}`}>
          {track.title}
        </span>
        <span className="block text-[12px] text-white/50 truncate">{track.user?.username ?? "—"}</span>
      </span>

      <span className="shrink-0 opacity-80 group-hover:opacity-100">
        <LikeButton track={track} size={16} />
      </span>

      {canRemove && onRemove && (
        <button
          className="p-1.5 rounded-lg text-white/35 hover:text-[rgb(var(--oc-accent-rgb,225,6,19))] hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.12)] transition opacity-0 group-hover:opacity-100 shrink-0"
          title="Убрать из плейлиста"
          onClick={(e) => {
            e.stopPropagation();
            onRemove(track);
          }}
        >
          <CloseIcon size={14} />
        </button>
      )}

      <span className="w-12 text-right text-[12px] text-white/45 tabular-nums shrink-0">{formatMs(track.duration)}</span>

      <span className="w-8 flex justify-center shrink-0">
        {isCurrent && playing ? (
          <PauseIcon size={16} className="text-[rgb(var(--oc-accent-rgb,225,6,19))]" />
        ) : (
          <PlayIcon size={16} className="text-white/45 group-hover:text-white" />
        )}
      </span>
    </motion.button>
  );
});

export function PlaylistPage() {
  const playlist = useApp((s) => s.openPlaylist);
  const playTracks = useApp((s) => s.playTracks);
  const toggleShuffle = useApp((s) => s.toggleShuffle);
  const shuffle = useApp((s) => s.shuffle);
  const profile = useApp((s) => s.profile);
  const removeTrackFromPlaylist = useApp((s) => s.removeTrackFromPlaylist);
  const [dupOpen, setDupOpen] = useState(false);

  // хук обязан стоять до раннего return, иначе React #300
  const handleRemove = useCallback(
    (track: ScTrack) => {
      if (playlist) void removeTrackFromPlaylist(playlist.id, track.id);
    },
    [playlist?.id, removeTrackFromPlaylist],
  );

  if (!playlist) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-4 text-center">
        <motion.div
          className="w-16 h-16 rounded-2xl glass flex items-center justify-center text-white/60"
          animate={{ y: [0, -9, 0] }}
          transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
        >
          <MusicNoteIcon size={26} />
        </motion.div>
        <p className="text-[13.5px] text-white/50">Плейлист не выбран — откройте его из библиотеки или поиска.</p>
      </div>
    );
  }

  const tracks = playlist.tracks ?? [];

  // убирать треки можно только из своих плейлистов SoundCloud (не альбомы)
  const canRemove = Boolean(
    profile?.id && playlist.user?.id && playlist.user.id === profile.id && !playlist.is_album,
  );

  const playShuffled = () => {
    if (!tracks.length) return;
    if (!shuffle) toggleShuffle();
    playTracks(tracks, Math.floor(Math.random() * tracks.length));
  };

  return (
    <div className="h-full flex flex-col px-6 py-5 gap-5 min-h-0">
      {/* шапка плейлиста */}
      <div className="flex items-end gap-5 shrink-0">
        <motion.div
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ type: "spring", stiffness: 280, damping: 26 }}
          className="w-[150px] h-[150px] rounded-2xl overflow-hidden glass shrink-0"
        >
          <Cover url={playlist.artwork_url} id={playlist.id} className="w-full h-full" size="t200x200" />
        </motion.div>

        <div className="min-w-0 flex-1 pb-1">
          <div className="text-[11px] uppercase tracking-[0.14em] text-white/45 font-semibold">
            {playlist.is_album ? "Альбом" : "Плейлист"}
          </div>
          <h1 className="text-[24px] font-extrabold leading-tight mt-1 truncate">{playlist.title}</h1>
          <div className="text-[13px] text-white/55 mt-1.5">
            {playlist.user?.username ?? "—"} · {playlist.track_count} {pluralTracks(playlist.track_count)}
            {playlist.duration > 0 && <> · {formatMs(playlist.duration)}</>}
          </div>
          {playlist.description && (
            <p className="text-[12.5px] text-white/45 mt-1.5 line-clamp-2 max-w-[560px] leading-relaxed">
              {playlist.description}
            </p>
          )}
          <div className="flex items-center gap-2.5 mt-3.5">
            <motion.button
              className="px-6 py-2.5 rounded-xl text-[13px] font-bold text-white flex items-center gap-2 disabled:opacity-50"
              style={{ background: "linear-gradient(135deg, rgb(var(--oc-accent-rgb, 225, 6, 19)), color-mix(in srgb, rgb(var(--oc-accent-rgb, 225, 6, 19)) 70%, #000))", boxShadow: "0 8px 26px rgba(var(--oc-accent-rgb, 225, 6, 19),0.42)" }}
              whileTap={{ scale: 0.96 }}
              disabled={!tracks.length}
              onClick={() => playTracks(tracks, 0)}
            >
              <PlayIcon size={15} /> Играть
            </motion.button>
            <motion.button
              className="px-5 py-2.5 rounded-xl text-[13px] font-bold text-white/85 bg-white/[0.06] border border-white/[0.12] hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.22)] hover:border-[rgba(var(--oc-accent-rgb,225,6,19),0.45)] transition flex items-center gap-2 disabled:opacity-50"
              whileTap={{ scale: 0.96 }}
              disabled={!tracks.length}
              onClick={playShuffled}
            >
              <ShuffleIcon size={15} /> Перемешать
            </motion.button>
            <button
              className="px-4 py-2.5 rounded-xl text-[12.5px] font-bold text-white/60 hover:text-white bg-white/[0.05] border border-white/[0.1] hover:bg-white/[0.1] transition disabled:opacity-40"
              disabled={!tracks.length}
              onClick={() => setDupOpen(true)}
              title="Найти и убрать повторяющиеся треки"
            >
              Дубликаты
            </button>
          </div>
        </div>
      </div>

      {/* треки */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-1 pb-2">
        {tracks.length === 0 ? (
          <p className="text-[13px] text-white/45 py-8 text-center">
            Список треков ещё загружается или плейлист пуст.
          </p>
        ) : (
          <div className="flex flex-col gap-1">
            {tracks.map((t: ScTrack, i) => (
              <TrackRow
                key={`${t.id}-${i}`}
                track={t}
                position={i}
                listIndex={i}
                tracks={tracks}
                canRemove={canRemove}
                onRemove={handleRemove}
              />
            ))}
          </div>
        )}
      </div>

      {dupOpen && playlist && (
        <DuplicatesModal
          tracks={tracks}
          onClose={() => setDupOpen(false)}
          onApply={(next) => {
            useApp.setState({ openPlaylist: { ...playlist, tracks: next, track_count: next.length } });
          }}
        />
      )}
    </div>
  );
}

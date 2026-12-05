// Карточка трека: обложка, название, автор, длительность, прослушивания, play, «+ в очередь»
// и контекстное меню (правый клик или кнопка «...»). У играющего — красная обводка и эквалайзер.
// memo + без layout-анимации: в списках на десятки карточек FLIP-замеры и перерисовки
// при каждом обновлении стора были заметны, теперь карточка перерисовывается только
// когда меняется её трек или состояние плеера.
import { memo } from "react";
import { motion } from "framer-motion";
import { useApp } from "../store";
import { formatCount, formatMs } from "../lib/format";
import { Cover } from "./Cover";
import { Equalizer } from "./Equalizer";
import { LikeButton } from "./LikeButton";
import { DotsIcon, PauseIcon, PlayIcon, PlusIcon } from "./Icons";
import type { ScTrack } from "../../shared/types";
interface TrackCardProps {
  track: ScTrack;
  /** замедление каскадной анимации в списках */
  index?: number;
  /** список, из которого кликнули трек: в очередь встаёт весь список,
   * иначе «следующий/предыдущий» не работает (в очереди один трек) */
  list?: ScTrack[];
  /** позиция трека в этом списке */
  listIndex?: number;
}

export const TrackCard = memo(function TrackCard({ track, index = 0, list, listIndex }: TrackCardProps) {
  const current = useApp((s) => s.current);
  const playing = useApp((s) => s.playing);
  const playNow = useApp((s) => s.playNow);
  const addToQueue = useApp((s) => s.addToQueue);
  const isCurrent = current?.id === track.id;
  const isPlaying = isCurrent && playing;
  // очередь: весь список (поиск/лайки/история) или только этот трек
  const playList = list ?? [track];
  const playAt = listIndex ?? 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 18, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 300, damping: 26, delay: Math.min(index * 0.045, 0.5) }}
      className={`glass glass-hover p-3 flex items-center gap-3 cursor-pointer group relative ${
        isCurrent ? "border-[rgba(var(--oc-accent-rgb,225,6,19),0.45)]" : ""
      }`}
      style={isCurrent ? { boxShadow: "0 0 0 1px rgba(var(--oc-accent-rgb, 225, 6, 19),0.5), 0 10px 44px rgba(var(--oc-accent-rgb, 225, 6, 19),0.18)" } : undefined}
      // клик по карточке: играем и открываем экран «Сейчас играет»;
      // повторный клик по играющему треку просто открывает его экран
      onClick={() => (isCurrent ? useApp.getState().setPage("now") : playNow(playList, playAt))}
      onContextMenu={(e) => {
        e.preventDefault();
        useApp.getState().openMenu(e.clientX, e.clientY, track, playList);
      }}
      title={track.title}
    >
      <div className="relative shrink-0">
        <Cover url={track.artwork_url} id={track.id} className="w-16 h-16 rounded-xl" size="t120x120" />
        {isPlaying && (
          <span className="absolute -top-1.5 -right-1.5 bg-[#050505] rounded-full p-0.5 border border-[rgba(var(--oc-accent-rgb,225,6,19),0.5)]">
            <Equalizer playing bars={3} />
          </span>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className={`text-[14px] font-bold truncate ${isCurrent ? "text-[rgb(var(--oc-accent-rgb,225,6,19))]" : "text-white"}`}>
          {track.title}
        </div>
        <div className="text-[12.5px] text-white/55 truncate mt-0.5">{track.user?.username ?? "—"}</div>
        <div className="text-[11px] text-white/40 mt-1 flex items-center gap-2.5 tabular-nums">
          <span>{formatMs(track.duration)}</span>
          <span className="w-1 h-1 rounded-full bg-white/25" />
          <span>{formatCount(track.playback_count)} прослушиваний</span>
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <LikeButton track={track} size={17} />
        <motion.button
          title="В очередь"
          className="p-2 rounded-lg text-white/55 hover:text-white hover:bg-white/[0.09] transition opacity-0 group-hover:opacity-100"
          whileTap={{ scale: 0.85 }}
          onClick={(e) => {
            e.stopPropagation();
            addToQueue(track);
          }}
        >
          <PlusIcon size={16} />
        </motion.button>
        <motion.button
          title="Ещё (правый клик)"
          className="p-2 rounded-lg text-white/45 hover:text-white hover:bg-white/[0.09] transition opacity-0 group-hover:opacity-100"
          whileTap={{ scale: 0.85 }}
          onClick={(e) => {
            e.stopPropagation();
            const r = (e.target as HTMLElement).getBoundingClientRect();
            // передаём список: «Играть» из меню встанет очередью из него,
            // а не одним треком (иначе «следующий» не работает)
            useApp.getState().openMenu(r.left, r.bottom + 4, track, playList);
          }}
        >
          <DotsIcon size={16} />
        </motion.button>
        <motion.button
          title={isPlaying ? "Пауза" : "Играть"}
          className="w-10 h-10 rounded-full flex items-center justify-center text-white shrink-0"
          style={{ background: "linear-gradient(135deg, rgb(var(--oc-accent-rgb, 225, 6, 19)), color-mix(in srgb, rgb(var(--oc-accent-rgb, 225, 6, 19)) 70%, #000))", boxShadow: "0 4px 18px rgba(var(--oc-accent-rgb, 225, 6, 19),0.45)" }}
          whileTap={{ scale: 0.88 }}
          whileHover={{ scale: 1.08 }}
          transition={{ type: "spring", stiffness: 500, damping: 22 }}
          onClick={(e) => {
            e.stopPropagation();
            if (isCurrent) useApp.getState().togglePlay();
            else playNow(playList, playAt);
          }}
        >
          {isPlaying ? <PauseIcon size={17} /> : <PlayIcon size={17} className="translate-x-[1px]" />}
        </motion.button>
      </div>
    </motion.div>
  );
});

// Плеер экрана «Сейчас играет» (левая колонка): большая обложка, название, артист,
// статистика, прогресс, управление и громкость. Текст песни — справа (NowPlayingPage).
import { motion } from "framer-motion";
import { useApp } from "../store";
import { api } from "../api";
import { formatCount, formatTime } from "../lib/format";
import { Cover } from "./Cover";
import { Equalizer } from "./Equalizer";
import { LikeButton } from "./LikeButton";
import { ProgressBar } from "./ProgressBar";
import {
  CollapseIcon,
  ExpandIcon,
  LyricsIcon,
  MutedIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PrevIcon,
  QueueIcon,
  RepeatIcon,
  RepeatOneIcon,
  ShuffleIcon,
  VolumeIcon,
} from "./Icons";

function CtrlButton({
  children,
  onClick,
  title,
  active,
  size = "md",
}: {
  children: React.ReactNode;
  onClick: () => void;
  title: string;
  active?: boolean;
  size?: "md" | "lg";
}) {
  const dim = size === "lg" ? "p-4" : "p-3";
  return (
    <motion.button
      title={title}
      onClick={onClick}
      whileTap={{ scale: 0.88 }}
      whileHover={{ scale: 1.08 }}
      transition={{ type: "spring", stiffness: 500, damping: 22 }}
      className={`no-drag rounded-full ${dim} transition-colors ${
        active
          ? "text-[rgb(var(--oc-accent-rgb,225,6,19))] bg-[rgba(var(--oc-accent-rgb,225,6,19),0.18)]"
          : "text-white/80 hover:text-white hover:bg-white/[0.1]"
      }`}
    >
      {children}
    </motion.button>
  );
}

/**
 * Листовой блок прогресса: единственный подписчик на позицию воспроизведения
 * (обновляется ~4 раза/с через timeupdate). Сама PlayerCard больше не
 * перерисовывается на каждый тик — экономим CPU/GPU и батарею.
 */
function ProgressRow() {
  const position = useApp((s) => s.position);
  const duration = useApp((s) => s.duration);
  const current = useApp((s) => s.current);
  const dur = duration || (current ? current.duration / 1000 : 0);
  return (
    <div className="flex items-center gap-3">
      <span className="text-[11px] text-white/50 w-10 text-right tabular-nums">{formatTime(position)}</span>
      <ProgressBar position={position} duration={dur} onSeek={(t) => useApp.getState().seek(t)} className="flex-1" />
      <span className="text-[11px] text-white/50 w-10 tabular-nums">{formatTime(dur)}</span>
    </div>
  );
}

export function PlayerCard() {
  const current = useApp((s) => s.current);
  const playing = useApp((s) => s.playing);
  const buffering = useApp((s) => s.buffering);
  const volume = useApp((s) => s.volume);
  const muted = useApp((s) => s.muted);
  const shuffle = useApp((s) => s.shuffle);
  const repeat = useApp((s) => s.repeat);
  const fullscreen = useApp((s) => s.fullscreen);
  const queueOpen = useApp((s) => s.queueOpen);
  // реактивное кровавое кольцо вокруг обложки (только Classic/Lite и включённый пульс)
  const ringOn = useApp((s) => s.ui.accentPulse && s.ui.profile !== "ultra");
  const store = useApp.getState;

  if (!current) return null;

  return (
    <div className="w-[360px] xl:w-[420px] shrink-0 h-full min-h-0 flex flex-col gap-4">
      {/* обложка — строго квадратная, масштабируется от окна (квадрат = min(ширина колонки, высота)) */}
      <div className="relative flex-1 min-h-[180px] rounded-3xl overflow-hidden glass liquid glow-ring flex items-center justify-center p-2 [container-type:size]">
        <Cover
          url={current.artwork_url}
          id={current.id}
          className={`beat beat-cover aspect-square rounded-2xl ${ringOn ? "beat-ring" : ""}`}
          style={{ width: "min(100%, 100cqh, 460px)" }}
          shrinkOnPause
        />
        {/* мягкая тень снизу — глубина и читаемость */}
        <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/50 via-black/15 to-transparent pointer-events-none" />
        {playing && (
          <div className="absolute left-4 bottom-4"><div className="flex items-center gap-2.5 whitespace-nowrap glass glass-blur liquid px-3.5 py-1.5 rounded-full text-[12px] font-bold">
            <Equalizer playing bars={3} />
            Сейчас играет
          </div></div>
        )}
      </div>

      {/* название, статистика, прогресс, управление, громкость */}
      <div className="glass liquid p-5 flex flex-col gap-3.5 shrink-0">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="font-extrabold text-[17px] leading-snug truncate" title={current.title}>
              {current.title}
            </div>
            <button
              className="text-[13px] text-white/55 hover:text-white/90 transition truncate block max-w-full no-drag"
              title="Открыть на SoundCloud"
              onClick={() => current.user?.permalink_url && api().openExternal(current.user.permalink_url)}
            >
              {current.user?.username ?? "—"}
            </button>
          </div>
          <div className="flex items-center gap-2 pt-1 shrink-0">
            {playing && <Equalizer playing bars={4} />}
            <LikeButton track={current} size={22} />
          </div>
        </div>

        {/* статистика одной строкой */}
        <div className="flex items-center gap-2 text-[11.5px] text-white/45 tabular-nums whitespace-nowrap">
          <span title="Прослушивания">{formatCount(current.playback_count)} воспроизведений</span>
          <span className="w-1 h-1 rounded-full bg-white/25" />
          <span className="text-[rgba(var(--oc-accent-rgb,225,6,19),0.9)]"><svg width="1em" height="1em" viewBox="0 0 24 24" fill="currentColor" style={{ display: "inline", verticalAlign: "-0.12em" }}><path d="M12 21 3.5 12.7a5.4 5.4 0 0 1 8.5-6.6 5.4 5.4 0 0 1 8.5 6.6Z" /></svg> {formatCount(current.favoritings_count)}</span>
          <span className="w-1 h-1 rounded-full bg-white/25" />
          <span title="Репосты">↻ {formatCount(current.reposts_count)}</span>
        </div>

        {/* прогресс: утолщается при hover, подсказка времени, drag-перемотка */}
        <ProgressRow />

        {/* управление */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1">
            <CtrlButton title="Перемешать" active={shuffle} onClick={() => store().toggleShuffle()}>
              <ShuffleIcon size={17} />
            </CtrlButton>
            <CtrlButton title="Предыдущий" onClick={() => store().prev()}>
              <PrevIcon size={18} />
            </CtrlButton>
          </div>

          <motion.button
            title={playing ? "Пауза" : "Играть"}
            onClick={() => store().togglePlay()}
            whileTap={{ scale: 0.9 }}
            whileHover={{ scale: 1.06 }}
            transition={{ type: "spring", stiffness: 460, damping: 20 }}
            className="no-drag w-14 h-14 rounded-full flex items-center justify-center text-white"
            style={{
              background: "linear-gradient(135deg, rgb(var(--oc-accent-rgb, 225, 6, 19)), color-mix(in srgb, rgb(var(--oc-accent-rgb, 225, 6, 19)) 70%, #000))",
              boxShadow: "0 6px 26px rgba(var(--oc-accent-rgb, 225, 6, 19),0.5)",
            }}
          >
            {buffering && !playing ? (
              <span className="w-5 h-5 rounded-full border-2 border-white/30 border-t-white animate-spin" />
            ) : (
              <motion.span
                key={playing ? "pause" : "play"}
                initial={{ scale: 0.55, rotate: -35, opacity: 0 }}
                animate={{ scale: 1, rotate: 0, opacity: 1 }}
                transition={{ type: "spring", stiffness: 550, damping: 24 }}
                className="block"
              >
                {playing ? <PauseIcon size={24} /> : <PlayIcon size={24} className="translate-x-[2px]" />}
              </motion.span>
            )}
          </motion.button>

          <div className="flex items-center gap-1">
            <CtrlButton title="Следующий" onClick={() => store().next()}>
              <NextIcon size={18} />
            </CtrlButton>
            <CtrlButton
              title={repeat === "one" ? "Повтор трека" : repeat === "all" ? "Повтор очереди" : "Повтор выключен"}
              active={repeat !== "off"}
              onClick={() => store().cycleRepeat()}
            >
              {repeat === "one" ? <RepeatOneIcon size={17} /> : <RepeatIcon size={17} />}
            </CtrlButton>
          </div>
        </div>

        {/* громкость + очередь + полноэкранный текст */}
        <div className="flex items-center gap-2">
          <button
            className="p-2 rounded-xl text-white/75 hover:text-white hover:bg-white/[0.08] transition no-drag"
            title={muted ? "Включить звук" : "Выключить звук"}
            onClick={() => store().toggleMute()}
          >
            {muted || volume === 0 ? <MutedIcon size={18} /> : <VolumeIcon size={18} />}
          </button>
          <input
            type="range"
            className="range flex-1 max-w-[150px]"
            min={0}
            max={1}
            step={0.01}
            value={muted ? 0 : volume}
            style={{ ["--fill" as string]: `${(muted ? 0 : volume) * 100}%` }}
            onChange={(e) => store().setVolume(Number(e.target.value))}
          />
          <div className="flex-1" />
          <CtrlButton title="Очередь" active={queueOpen} onClick={() => store().toggleQueue()}>
            <QueueIcon size={18} />
          </CtrlButton>
          <CtrlButton title="Полноэкранный текст" onClick={() => store().setFullscreen(true)}>
            <LyricsIcon size={18} />
          </CtrlButton>
          <CtrlButton title={fullscreen ? "Свернуть" : "Развернуть"} onClick={() => store().setFullscreen(!fullscreen)}>
            {fullscreen ? <CollapseIcon size={17} /> : <ExpandIcon size={17} />}
          </CtrlButton>
        </div>
      </div>
    </div>
  );
}

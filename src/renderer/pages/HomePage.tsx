// Главная — минималистично: компактная карточка играющего трека (клик открывает
// экран «Сейчас играет» с обложкой и текстом), ниже — секции «Недавно слушал»,
// «Твои лайки», «Похожее на играющее» (только для вошедших; иначе приглашение войти).
import { motion } from "framer-motion";
import { memo, useEffect } from "react";
import { useApp } from "../store";
import { Cover } from "../components/Cover";
import { Skeleton } from "../components/Skeleton";
import {
  ChevronRightIcon,
  ClockIcon,
  HeartIcon,
  LogoutIcon,
  MusicNoteIcon,
  PauseIcon,
  PlayIcon,
  SearchIcon,
  Spinner,
  StarLogo,
} from "../components/Icons";
import type { ScTrack } from "../../shared/types";

function EmptyHome() {
  return (
    <div className="h-full flex items-center justify-center">
      <div className="flex flex-col items-center gap-7 text-center max-w-[460px]">
        <motion.div
          className="relative w-[120px] h-[120px]"
          animate={{ y: [0, -12, 0] }}
          transition={{ duration: 3.4, repeat: Infinity, ease: "easeInOut" }}
        >
          <motion.div
            className="absolute inset-0 rounded-3xl border border-[rgba(var(--oc-accent-rgb,225,6,19),0.35)] flex items-center justify-center"
            style={{ background: "rgba(var(--oc-accent-rgb, 225, 6, 19),0.07)", boxShadow: "0 0 60px rgba(var(--oc-accent-rgb, 225, 6, 19),0.22)" }}
            animate={{ rotate: [0, 4, 0, -4, 0] }}
            transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}
          >
            <StarLogo size={58} />
          </motion.div>
          <motion.div
            className="absolute -right-4 -bottom-3 w-12 h-12 rounded-2xl glass flex items-center justify-center text-white/80"
            animate={{ y: [0, -8, 0] }}
            transition={{ duration: 2.6, repeat: Infinity, ease: "easeInOut", delay: 0.5 }}
          >
            <SearchIcon size={20} />
          </motion.div>
        </motion.div>

        <div>
          <h1 className="text-[26px] font-extrabold tracking-tight">Найди трек и включи</h1>
          <p className="text-[13.5px] text-white/55 leading-relaxed mt-2.5">
            Ищи треки, плейлисты и исполнителей в поиске сверху или вставь ссылку SoundCloud. Нажми на трек — откроется
            экран с обложкой слева и текстом песни справа, синхронно по словам.
          </p>
        </div>
      </div>
    </div>
  );
}

// ---------- компактная карточка играющего трека ----------

function NowHero() {
  const current = useApp((s) => s.current);
  const playing = useApp((s) => s.playing);
  const buffering = useApp((s) => s.buffering);
  if (!current) return null;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 320, damping: 28 }}
      className="glass glass-hover shrink-0 p-3 pr-4 flex items-center gap-4 cursor-pointer group relative overflow-hidden"
      onClick={() => useApp.getState().setPage("now")}
      title="Открыть экран «Сейчас играет»"
    >
      <Cover url={current.artwork_url} id={current.id} className="w-16 h-16 rounded-2xl shrink-0" size="t120x120" />

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 mb-0.5">
          <span
            className={`w-1.5 h-1.5 rounded-full ${playing ? "bg-[rgb(var(--oc-accent-rgb,225,6,19))] animate-pulse" : "bg-white/30"}`}
            style={playing ? { boxShadow: "0 0 8px rgba(var(--oc-accent-rgb, 225, 6, 19),0.9)" } : undefined}
          />
          <span className="text-[10px] uppercase tracking-[0.16em] font-bold text-white/45">
            {playing ? "Сейчас играет" : "Пауза"}
          </span>
        </div>
        <div className="text-[16px] font-extrabold leading-tight truncate" title={current.title}>
          {current.title}
        </div>
        <div className="text-[12.5px] text-white/50 truncate mt-0.5">{current.user?.username ?? "—"}</div>
      </div>

      {playing && (
        <div className="shrink-0 hidden sm:block">
          <HeroEqualizer />
        </div>
      )}

      <motion.button
        title={playing ? "Пауза" : buffering ? "Загрузка…" : "Играть"}
        className="no-drag w-11 h-11 rounded-full flex items-center justify-center text-white shrink-0"
        style={{ background: "linear-gradient(135deg, rgb(var(--oc-accent-rgb, 225, 6, 19)), color-mix(in srgb, rgb(var(--oc-accent-rgb, 225, 6, 19)) 70%, #000))", boxShadow: "0 4px 18px rgba(var(--oc-accent-rgb, 225, 6, 19),0.45)" }}
        whileTap={{ scale: 0.9 }}
        whileHover={{ scale: 1.07 }}
        transition={{ type: "spring", stiffness: 500, damping: 22 }}
        onClick={(e) => {
          e.stopPropagation();
          useApp.getState().togglePlay();
        }}
      >
        {buffering && !playing ? (
          <span className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
        ) : playing ? (
          <PauseIcon size={18} />
        ) : (
          <PlayIcon size={18} className="translate-x-[1px]" />
        )}
      </motion.button>

      <ChevronRightIcon size={18} className="text-white/35 group-hover:text-white/80 transition shrink-0" />

      {/* тонкая линия прогресса по нижней грани карточки (листовой компонент:
          обновляется сам, карточка целиком не перерисовывается 4 раза/с) */}
      <HeroProgressLine />
    </motion.div>
  );
}

/** Листовая линия прогресса — единственный в карточке подписчик на позицию. */
function HeroProgressLine() {
  const position = useApp((s) => s.position);
  const duration = useApp((s) => s.duration);
  const current = useApp((s) => s.current);
  const dur = duration || (current ? current.duration / 1000 : 0);
  const pct = dur > 0 ? Math.min(100, (Math.min(position, dur) / dur) * 100) : 0;
  return (
    <span
      className="absolute left-0 bottom-0 h-[2.5px] rounded-r-full bg-[rgb(var(--oc-accent-rgb,225,6,19))] transition-[width] duration-300 ease-linear"
      style={{ width: `${pct}%`, boxShadow: "0 0 8px rgba(var(--oc-accent-rgb, 225, 6, 19),0.6)" }}
    />
  );
}

function HeroEqualizer() {
  const playing = useApp((s) => s.playing);
  return (
    <span className="inline-flex items-end gap-[3px] h-6">
      {[0, 1, 2, 3].map((i) => (
        <span
          key={i}
          className={`w-[4px] rounded-full bg-[rgb(var(--oc-accent-rgb,225,6,19))] ${playing ? "eq-bar" : ""}`}
          style={{ height: "100%", animationDelay: `${i * 0.15}s`, transform: playing ? undefined : "scaleY(0.3)" }}
        />
      ))}
    </span>
  );
}

// ---------- секции-карусели ----------

const MiniTrackCard = memo(function MiniTrackCard({
  track,
  index,
  list,
}: {
  track: ScTrack;
  index: number;
  /** весь список секции — очередь из него, чтобы «следующий» работал */
  list: ScTrack[];
}) {
  const current = useApp((s) => s.current);
  const playing = useApp((s) => s.playing);
  const playNow = useApp((s) => s.playNow);
  const isCurrent = current?.id === track.id;
  const isPlaying = isCurrent && playing;

  return (
    <motion.button
      initial={{ opacity: 0, x: 22 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ type: "spring", stiffness: 320, damping: 28, delay: Math.min(index * 0.04, 0.4) }}
      className={`w-[160px] shrink-0 glass glass-hover p-2.5 flex flex-col gap-2 text-left ${isCurrent ? "border-[rgba(var(--oc-accent-rgb,225,6,19),0.45)]" : ""}`}
      onClick={() => (isCurrent ? useApp.getState().setPage("now") : playNow(list, index))}
      onContextMenu={(e) => {
        e.preventDefault();
        useApp.getState().openMenu(e.clientX, e.clientY, track, list);
      }}
      title={track.title}
    >
      <div className="relative">
        <Cover url={track.artwork_url} id={track.id} className="w-full aspect-square rounded-lg" size="t200x200" />
        {isPlaying && (
          <span className="absolute bottom-1.5 right-1.5 bg-[#050505]/85 rounded-md px-1 py-0.5 border border-[rgba(var(--oc-accent-rgb,225,6,19),0.5)]">
            <span className="inline-block scale-75 origin-bottom">
              <EqualizerInline />
            </span>
          </span>
        )}
      </div>
      <div className={`text-[12px] font-bold truncate ${isCurrent ? "text-[rgb(var(--oc-accent-rgb,225,6,19))]" : "text-white/90"}`}>
        {track.title}
      </div>
      <div className="text-[10.5px] text-white/45 truncate -mt-1.5">{track.user?.username ?? "—"}</div>
    </motion.button>
  );
});

function EqualizerInline() {
  const playing = useApp((s) => s.playing);
  return (
    <span className="inline-flex items-end gap-[2px] h-[10px]">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className={`w-[2.5px] rounded-full bg-[rgb(var(--oc-accent-rgb,225,6,19))] ${playing ? "eq-bar" : ""}`}
          style={{ height: "100%", animationDelay: `${i * 0.15}s`, transform: playing ? undefined : "scaleY(0.3)" }}
        />
      ))}
    </span>
  );
}

function SectionRow({
  title,
  icon,
  tracks,
  loading,
  emptyText,
}: {
  title: string;
  icon: React.ReactNode;
  tracks: ScTrack[];
  loading?: boolean;
  emptyText?: string;
}) {
  if (loading) {
    return (
      <section className="shrink-0">
        <div className="flex items-center gap-2 mb-2.5">
          <span className="text-[rgb(var(--oc-accent-rgb,225,6,19))]">{icon}</span>
          <h2 className="text-[13.5px] font-extrabold tracking-tight">{title}</h2>
          <Spinner size={13} />
        </div>
        <div className="flex gap-2.5">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="w-[160px] h-[188px] rounded-2xl" />
          ))}
        </div>
      </section>
    );
  }
  if (!tracks.length) {
    if (!emptyText) return null;
    return (
      <section className="shrink-0">
        <div className="flex items-center gap-2 mb-2.5">
          <span className="text-[rgb(var(--oc-accent-rgb,225,6,19))]">{icon}</span>
          <h2 className="text-[13.5px] font-extrabold tracking-tight">{title}</h2>
        </div>
        <p className="text-[12px] text-white/40 px-1">{emptyText}</p>
      </section>
    );
  }
  return (
    <section className="shrink-0">
      <div className="flex items-center gap-2 mb-2.5">
        <span className="text-[rgb(var(--oc-accent-rgb,225,6,19))]">{icon}</span>
        <h2 className="text-[13.5px] font-extrabold tracking-tight">{title}</h2>
        <span className="text-[11px] text-white/35 tabular-nums">{tracks.length}</span>
      </div>
      <div className="flex gap-2.5 overflow-x-auto thin-scroll pb-1.5">
        {tracks.map((t, i) => (
          <MiniTrackCard key={`${t.id}-${i}`} track={t} index={i} list={tracks} />
        ))}
      </div>
    </section>
  );
}

function GuestInvite() {
  const doLogin = useApp((s) => s.doLogin);
  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 260, damping: 26, delay: 0.15 }}
      className="shrink-0 glass glass-hover px-5 py-3.5 flex items-center gap-4"
    >
      <span className="w-9 h-9 rounded-xl bg-[rgba(var(--oc-accent-rgb,225,6,19),0.15)] border border-[rgba(var(--oc-accent-rgb,225,6,19),0.35)] flex items-center justify-center text-[rgb(var(--oc-accent-rgb,225,6,19))] shrink-0">
        <HeartIcon size={17} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-bold">Здесь появится твоя музыка</div>
        <div className="text-[11.5px] text-white/50 mt-0.5 leading-relaxed">
          Войдите через SoundCloud, Spotify или Яндекс Музыку — и здесь будут «Недавно слушал», «Твои лайки» и «Похожее на играющее».
        </div>
      </div>
      <button
        className="shrink-0 px-4 py-2 rounded-xl text-[12.5px] font-bold text-white flex items-center gap-2 transition no-drag"
        style={{ background: "linear-gradient(135deg, rgb(var(--oc-accent-rgb, 225, 6, 19)), color-mix(in srgb, rgb(var(--oc-accent-rgb, 225, 6, 19)) 70%, #000))", boxShadow: "0 6px 20px rgba(var(--oc-accent-rgb, 225, 6, 19),0.4)" }}
        onClick={() => void doLogin()}
      >
        <LogoutIcon size={14} className="rotate-180" />
        Войти
      </button>
    </motion.div>
  );
}

/** Жанры в один клик: заполняют поиск и сразу открывают его. */
const GENRES = ["Hip-Hop", "Electronic", "Rock", "Pop", "Lo-Fi", "Jazz", "Indie", "House"];

function GenreChips() {
  const setQuery = useApp((s) => s.setQuery);
  return (
    <motion.section
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 300, damping: 28, delay: 0.1 }}
      className="shrink-0"
    >
      <div className="flex items-center gap-2 mb-2.5">
        <span className="text-[rgb(var(--oc-accent-rgb,225,6,19))]">
          <SearchIcon size={15} />
        </span>
        <h2 className="text-[13.5px] font-extrabold tracking-tight">Слушать по жанрам</h2>
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        {GENRES.map((g, i) => (
          <motion.button
            key={g}
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.12 + i * 0.03, type: "spring", stiffness: 380, damping: 26 }}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.94 }}
            className="px-4 py-2 rounded-full text-[12.5px] font-semibold text-white/75 bg-white/[0.05] border border-white/[0.1] hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.18)] hover:border-[rgba(var(--oc-accent-rgb,225,6,19),0.5)] hover:text-white transition"
            onClick={() => setQuery(g)}
          >
            {g}
          </motion.button>
        ))}
      </div>
    </motion.section>
  );
}

// ---------- страница ----------

export function HomePage() {
  const current = useApp((s) => s.current);
  const profile = useApp((s) => s.profile);
  const history = useApp((s) => s.history);
  const historyLoading = useApp((s) => s.historyLoading);
  const likes = useApp((s) => s.likes);
  const likesLoading = useApp((s) => s.likesLoading);
  const related = useApp((s) => s.related);
  const relatedLoading = useApp((s) => s.relatedLoading);
  const loadRelated = useApp((s) => s.loadRelated);

  // похожие на играющий трек (если API не вернул — секция просто не показывается)
  useEffect(() => {
    if (current && profile) void loadRelated(current);
  }, [current, profile, loadRelated]);

  // исключаем играющий трек из «похожего»
  const relatedTracks = related.filter((t) => t.id !== current?.id);

  return (
    <div className="h-full flex flex-col gap-4 p-5 min-h-0">
      {current ? (
        <NowHero />
      ) : (
        <div className="flex-1 min-h-0">
          <EmptyHome />
        </div>
      )}

      {current && profile && (
        <div className="flex-1 min-h-0 overflow-y-auto thin-scroll flex flex-col gap-5 pr-1 pb-1">
          <SectionRow
            title="Недавно слушал"
            icon={<ClockIcon size={15} />}
            tracks={history.filter((t) => t.id !== current.id).slice(0, 14)}
            loading={historyLoading && !history.length}
          />
          <SectionRow
            title="Твои лайки"
            icon={<HeartIcon size={15} />}
            tracks={likes.slice(0, 14)}
            loading={likesLoading && !likes.length}
            emptyText="Пока пусто — нажми сердечко на любом треке."
          />
          {(relatedTracks.length > 0 || relatedLoading) && (
            <SectionRow
              title="Похожее на играющее"
              icon={<MusicNoteIcon size={15} />}
              tracks={relatedTracks.slice(0, 14)}
              loading={relatedLoading && !relatedTracks.length}
            />
          )}
        </div>
      )}

      {/* без вошедшего профиля (или без играющего трека) показываем жанры —
          чтобы главная не выглядела пустой */}
      {(!profile || !current) && <GenreChips />}
      {!profile && current && <div className="flex-1" />}
      {!profile && <GuestInvite />}
    </div>
  );
}

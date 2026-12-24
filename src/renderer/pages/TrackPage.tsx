// Страница трека: обложка, описание, теги, статистика, комментарии
// (клик по таймкоду — перемотка), похожие треки, «Поделиться в Telegram».
import { motion } from "framer-motion";
import { api } from "../api";
import { useApp } from "../store";
import { Cover } from "../components/Cover";
import { Skeleton } from "../components/Skeleton";
import { TrackCard } from "../components/TrackCard";
import { LikeButton } from "../components/LikeButton";
import {
  ChevronLeftIcon,
  ExternalIcon,
  PlayIcon,
  Spinner,
} from "../components/Icons";
import { formatCount, formatMs } from "../lib/format";
import { parseChapters } from "../../shared/lrcTools";
import { useEffect, useMemo } from "react";

export function TrackPage() {
  const track = useApp((s) => s.trackPage);
  const comments = useApp((s) => s.trackComments);
  const commentsLoading = useApp((s) => s.commentsLoading);
  const profile = useApp((s) => s.profile);
  const related = useApp((s) => s.related);
  const relatedLoading = useApp((s) => s.relatedLoading);
  const relatedFor = useApp((s) => s.relatedFor);
  const loadRelated = useApp((s) => s.loadRelated);
  const playNow = useApp((s) => s.playNow);
  const openArtistPage = useApp((s) => s.openArtistPage);
  const seek = useApp((s) => s.seek);
  const goBack = useApp((s) => s.goBack);
  const toast = useApp((s) => s.toast);

  useEffect(() => {
    if (track && relatedFor !== track.id && !relatedLoading) void loadRelated(track);
  }, [track, relatedFor, relatedLoading, loadRelated]);

  if (!track) return null;
  const art = track.artwork_url?.replace("-large.", "-t500x500.") ?? null;
  const tags = track.tag_list?.split(/["\s]+/).filter(Boolean).slice(0, 10) ?? [];

  const shareTelegram = () => {
    const text = `${track.user.username} — ${track.title}`;
    const url = `https://t.me/share/url?url=${encodeURIComponent(track.permalink_url)}&text=${encodeURIComponent(text)}`;
    api().openExternal(url);
  };

  const seekToComment = (ts: number) => {
    seek(Math.max(0, ts / 1000));
    if (useApp.getState().current?.id !== track.id) {
      void useApp.getState().playTracks([track, ...related.slice(0, 10)], 0);
    }
    toast("Перематываем к комментарию", "info");
  };

  // главы/таймкоды из описания («00:00 Intro», «[12:34] Drop») — клик перематывает
  const chapters = useMemo(() => parseChapters(track.description), [track.description]);
  const seekToChapter = (ms: number) => {
    seek(Math.max(0, ms / 1000));
    if (useApp.getState().current?.id !== track.id) {
      void useApp.getState().playTracks([track, ...related.slice(0, 10)], 0);
      window.setTimeout(() => {
        const st = useApp.getState();
        if (st.current?.id === track.id) seek(Math.max(0, ms / 1000));
      }, 1200);
    }
    toast("Перематываем по главе", "info");
  };

  return (
    <div className="h-full overflow-y-auto thin-scroll">
      <div className="relative">
        <div
          className="absolute inset-0 h-80"
          style={{ background: `linear-gradient(180deg, rgba(var(--oc-accent-rgb,225,6,19),0.3), transparent)` }}
        />
        <div className="relative px-8 pt-6 flex items-start gap-6">
          <button
            className="mt-1 p-2 rounded-xl text-white/50 hover:text-white hover:bg-white/[0.09] transition shrink-0"
            title="Назад"
            onClick={goBack}
          >
            <ChevronLeftIcon size={20} />
          </button>
          <div className="w-[200px] h-[200px] shrink-0 relative">
            <Cover
              url={art}
              id={track.id}
              className="w-full aspect-square rounded-3xl"
              style={{ boxShadow: "0 26px 80px -18px rgba(var(--oc-accent-rgb,225,6,19),0.6)" }}
            />
          </div>
          <div className="min-w-0 flex-1 flex flex-col gap-2.5 pt-2">
            <span className="text-[11px] font-extrabold tracking-[0.18em] text-white/45">ТРЕК</span>
            <h1 className="text-[28px] leading-tight font-black line-clamp-2">{track.title}</h1>
            <button
              className="text-[14px] font-bold text-white/70 hover:text-white transition w-fit"
              onClick={() => track.user?.id && void openArtistPage(track.user.id)}
            >
              {track.user.username}
            </button>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-white/55">
              <span>{formatCount(track.playback_count ?? 0)} прослушиваний</span>
              <span>{formatCount(track.favoritings_count ?? 0)} лайков</span>
              <span>{formatCount(track.reposts_count ?? 0)} репостов</span>
              <span>{formatCount(track.comment_count ?? 0)} комментариев</span>
              <span>{formatMs(track.duration)}</span>
            </div>
            {tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {tags.map((t) => (
                  <span key={t} className="px-2 py-0.5 rounded-md text-[11px] bg-white/[0.08] border border-white/[0.1] text-white/60">#{t}</span>
                ))}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2.5 mt-1.5">
              <motion.button
                whileTap={{ scale: 0.95 }}
                className="px-5 py-2.5 rounded-xl text-[13px] font-extrabold text-white flex items-center gap-2"
                style={{ background: "linear-gradient(135deg, var(--oc-accent, rgb(var(--oc-accent-rgb, 225, 6, 19))), rgba(var(--oc-accent-rgb,225,6,19),0.7))" }}
                onClick={() => playNow(related.length ? related : [track], 0)}
              >
                <PlayIcon size={15} />
                Играть
              </motion.button>
              <LikeButton track={track} />
              <button
                className="px-4 py-2.5 rounded-xl text-[13px] font-bold text-white/85 bg-white/[0.08] border border-white/[0.14] hover:bg-white/[0.14] transition flex items-center gap-2"
                title="Поделиться в Telegram"
                onClick={shareTelegram}
              >
                <ExternalIcon size={14} />
                Telegram
              </button>
              <button
                className="p-2.5 rounded-xl text-white/45 hover:text-white hover:bg-white/[0.09] transition"
                title="Открыть на SoundCloud"
                onClick={() => track.permalink_url && api().openExternal(track.permalink_url)}
              >
                <ExternalIcon size={15} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {chapters.length > 1 && (
        <div className="px-8 pt-6">
          <div className="text-[13px] font-extrabold text-white/75 mb-2">Главы / таймкоды из описания</div>
          <div className="flex flex-wrap gap-2 max-w-[760px]">
            {chapters.map((ch) => (
              <button
                key={`${ch.time}-${ch.label}`}
                className="px-2.5 py-1.5 rounded-xl text-[12px] font-semibold text-white/75 bg-white/[0.06] border border-white/[0.1] hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.2)] hover:border-[rgba(var(--oc-accent-rgb,225,6,19),0.5)] hover:text-white transition flex items-center gap-1.5"
                onClick={() => seekToChapter(ch.time)}
                title={`Перейти к ${ch.label}`}
              >
                <span className="tabular-nums text-[rgb(var(--oc-accent-rgb,225,6,19))]">{formatMs(ch.time)}</span>
                <span className="truncate max-w-[220px]">{ch.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {track.description && (
        <div className="px-8 pt-6">
          <div className="text-[13px] font-extrabold text-white/75 mb-1.5">Описание</div>
          <p className="text-[13px] text-white/60 leading-relaxed max-w-[760px] whitespace-pre-line">{track.description}</p>
        </div>
      )}

      {/* комментарии */}
      <div className="px-8 pt-6">
        <div className="text-[13px] font-extrabold text-white/75 mb-3">Комментарии {comments.length ? `(${comments.length})` : ""}</div>
        {commentsLoading ? (
          <div className="flex items-center gap-3 text-white/50 py-6"><Spinner /><span className="text-sm">Загружаем комментарии…</span></div>
        ) : comments.length ? (
          <div className="flex flex-col gap-2 max-w-[760px]">
            {comments.slice(0, 40).map((c) => (
              <div key={c.id} className="glass p-3 rounded-2xl flex gap-3 items-start">
                <img src={c.user.avatar_url ?? ""} alt="" className="w-8 h-8 rounded-full shrink-0 object-cover bg-white/10" loading="lazy" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[12.5px] font-bold truncate">{c.user.username}</span>
                    <button
                      className="px-1.5 py-0.5 rounded-md text-[10.5px] font-extrabold tabular-nums text-white/70 bg-white/[0.09] hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.4)] transition"
                      title="Перейти к таймкоду"
                      onClick={() => seekToComment(c.timestamp)}
                    >
                      {formatMs(c.timestamp)}
                    </button>
                  </div>
                  <div className="text-[12.5px] text-white/65 mt-0.5 break-words">{c.body}</div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-white/45 text-sm py-4">
            {profile ? "Комментариев нет." : "Комментарии доступны после входа в аккаунт SoundCloud."}
          </div>
        )}
      </div>

      {/* похожие */}
      <div className="px-8 py-6">
        <div className="text-[13px] font-extrabold text-white/75 mb-3">Похожее</div>
        {relatedLoading ? (
          <SkeletonGrid />
        ) : related.length ? (
          <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))" }}>
            {related.slice(0, 12).map((t, i) => (
              <TrackCard key={t.id} track={t} index={i} list={related} listIndex={i} />
            ))}
          </div>
        ) : (
          <div className="text-white/45 text-sm">Похожих треков не нашлось.</div>
        )}
      </div>
    </div>
  );
}

function SkeletonGrid() {
  return (
    <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))" }}>
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className="h-[72px] rounded-2xl" />
      ))}
    </div>
  );
}

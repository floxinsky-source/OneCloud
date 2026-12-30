// Модалка «Не тот текст?» — выбор правильного текста среди кандидатов LRCLIB,
// ручной поиск по названию/артисту (например для каверов — вписать оригинал),
// пометка «нет текста у этого трека». Выбор запоминается (приоритет выше кэша).
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { useApp } from "../store";
import { formatTime } from "../lib/format";
import { CheckIcon, CloseIcon, RefreshIcon, SearchIcon, Spinner } from "./Icons";
import type { LyricsCandidate, LyricsRequest } from "../../shared/types";

export function LyricsPickerModal() {
  const open = useApp((s) => s.lyricsPickerOpen);
  const close = useApp((s) => s.closeLyricsPicker);
  const current = useApp((s) => s.current);
  const applyPick = useApp((s) => s.applyLyricsPick);
  const markNo = useApp((s) => s.markNoLyrics);
  const toast = useApp((s) => s.toast);

  const [candidates, setCandidates] = useState<LyricsCandidate[]>([]);
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [manual, setManual] = useState(false);

  useEffect(() => {
    if (!open || !current) return;
    setTitle(current.title);
    setArtist(current.user?.username ?? "");
    setManual(false);
    const req: LyricsRequest = {
      trackId: current.id,
      username: current.user?.username ?? "",
      title: current.title,
      durationMs: current.duration,
    };
    setLoading(true);
    setCandidates([]);
    window.onecloud
      .lyricsCandidates(req)
      .then((list) => setCandidates(list))
      .catch((err: Error) => toast(`Не удалось получить кандидатов: ${err.message}`, "error"))
      .finally(() => setLoading(false));
  }, [open, current, toast]);

  const runManual = () => {
    if (!current || !title.trim()) return;
    setLoading(true);
    setCandidates([]);
    const req: LyricsRequest = {
      trackId: current.id,
      username: current.user?.username ?? "",
      title: current.title,
      durationMs: current.duration,
      queryTitle: title.trim(),
      queryArtist: artist.trim(),
      force: true,
    };
    window.onecloud
      .lyricsCandidates(req)
      .then((list) => {
        setCandidates(list);
        if (!list.length) toast("Ничего не нашлось — попробуйте уточнить название", "error");
      })
      .catch((err: Error) => toast(`Ошибка поиска: ${err.message}`, "error"))
      .finally(() => setLoading(false));
  };

  const apply = async (key: string) => {
    setApplying(key);
    try {
      await applyPick(key);
    } finally {
      setApplying(null);
    }
  };

  return (
    <AnimatePresence>
      {open && current && (
        <motion.div
          role="dialog" aria-modal="true" aria-label="Выбор текста" className="fixed inset-0 z-[70] flex items-center justify-center p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={close}
          style={{ background: "rgba(0,0,0,0.6)", backdropFilter: "blur(8px)" }}
        >
          <motion.div
            className="w-full max-w-[640px] max-h-[80vh] flex flex-col rounded-3xl border border-white/[0.1] overflow-hidden no-drag"
            initial={{ opacity: 0, scale: 0.94, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ type: "spring", stiffness: 300, damping: 30 }}
            onClick={(e) => e.stopPropagation()}
            style={{ background: "linear-gradient(180deg, #17171a, #101012)" }}
          >
            {/* шапка */}
            <div className="flex items-center justify-between gap-3 px-6 pt-5 pb-3">
              <div className="min-w-0">
                <div className="text-[17px] font-extrabold">Выбрать текст</div>
                <div className="text-[12px] text-white/45 truncate max-w-[420px]">
                  {current.title} — {current.user?.username}
                </div>
              </div>
              <button
                className="p-2 rounded-xl text-white/55 hover:text-white hover:bg-white/[0.09] transition"
                onClick={close}
                aria-label="Закрыть (Esc)"
              >
                <CloseIcon size={16} />
              </button>
            </div>

            {/* ручной поиск */}
            <div className="px-6 pb-3">
              {manual ? (
                <div className="flex flex-col gap-2">
                  <div className="flex gap-2">
                    <input
                      className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-white/[0.06] border border-white/[0.12] text-[13px] outline-none focus:border-[rgba(var(--oc-accent-rgb,225,6,19),0.6)] transition"
                      placeholder="Название песни (или оригинала для кавера)"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && runManual()}
                      autoFocus
                    />
                    <input
                      className="w-[180px] px-3 py-2 rounded-xl bg-white/[0.06] border border-white/[0.12] text-[13px] outline-none focus:border-[rgba(var(--oc-accent-rgb,225,6,19),0.6)] transition"
                      placeholder="Артист (необязательно)"
                      value={artist}
                      onChange={(e) => setArtist(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && runManual()}
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      className="px-4 py-2 rounded-xl bg-[rgba(var(--oc-accent-rgb,225,6,19),0.85)] hover:bg-[rgb(var(--oc-accent-rgb,225,6,19))] text-[12px] font-bold transition flex items-center gap-2 disabled:opacity-50"
                      onClick={runManual}
                      disabled={loading}
                    >
                      {loading ? <Spinner /> : <SearchIcon size={14} />}
                      Искать
                    </button>
                    <button
                      className="px-3 py-2 rounded-xl text-[12px] font-bold text-white/60 hover:text-white bg-white/[0.06] hover:bg-white/[0.12] transition"
                      onClick={() => setManual(false)}
                    >
                      Назад к списку
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] text-white/45">
                    Клик по варианту применит текст и запомнит выбор для этого трека.
                  </span>
                  <button
                    className="px-3 py-1.5 rounded-xl text-[12px] font-bold text-white/70 bg-white/[0.06] border border-white/[0.12] hover:bg-white/[0.12] transition flex items-center gap-1.5 shrink-0"
                    onClick={() => setManual(true)}
                  >
                    <SearchIcon size={13} />
                    Свой запрос
                  </button>
                </div>
              )}
            </div>

            {/* список кандидатов */}
            <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-4">
              {loading ? (
                <div className="h-32 flex items-center justify-center gap-3 text-white/50">
                  <Spinner />
                  <span className="text-sm">Ищем варианты…</span>
                </div>
              ) : candidates.length === 0 ? (
                <div className="h-32 flex flex-col items-center justify-center gap-2 text-white/45 text-center px-8">
                  <span className="text-[13px] leading-relaxed">
                    Ничего не нашлось ни в LRCLIB, ни в Genius.
                    <br />
                    Можно задать свой запрос, вставить текст/LRC вручную
                    <br />
                    или добавить бесплатный токен Genius в настройках — он заметно расширяет поиск.
                  </span>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {candidates.map((c, i) => (
                    <motion.button
                      key={c.key}
                      className="text-left px-4 py-3 rounded-2xl bg-white/[0.04] border border-white/[0.09] hover:bg-white/[0.09] hover:border-[rgba(var(--oc-accent-rgb,225,6,19),0.4)] transition group"
                      onClick={() => void apply(c.key)}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: Math.min(i * 0.03, 0.3), duration: 0.25 }}
                      disabled={applying !== null}
                    >
                      <div className="flex items-center gap-2.5">
                        {applying === c.key ? (
                          <Spinner />
                        ) : (
                          <span className="w-5 h-5 rounded-full bg-white/[0.07] flex items-center justify-center text-[10px] text-white/40 shrink-0 group-hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.25)] group-hover:text-[rgb(var(--oc-accent-rgb,225,6,19))] transition">
                            {i + 1}
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[13.5px] font-bold truncate">{c.title}</span>
                            {c.synced && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[rgba(var(--oc-accent-rgb,225,6,19),0.18)] border border-[rgba(var(--oc-accent-rgb,225,6,19),0.4)] text-[rgb(var(--oc-accent-rgb,225,6,19))] shrink-0">
                                синхр.
                              </span>
                            )}
                            {!c.synced && c.plain && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/[0.08] border border-white/[0.14] text-white/55 shrink-0">
                                без тайминга
                              </span>
                            )}
                            {c.genius && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-yellow-400/15 border border-yellow-300/35 text-yellow-200 shrink-0">
                                Genius
                              </span>
                            )}
                            {c.provider === "qq" && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-400/15 border border-sky-300/35 text-sky-200 shrink-0">
                                QQ Music
                              </span>
                            )}
                            {c.provider === "netease" && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-400/15 border border-rose-300/35 text-rose-200 shrink-0">
                                NetEase
                              </span>
                            )}
                            {c.cover && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-400/15 border border-violet-300/35 text-violet-200 shrink-0">
                                оригинал
                              </span>
                            )}
                          </div>
                          <div className="text-[11.5px] text-white/45 truncate">
                            {c.artist}
                            {c.duration > 0 && ` · ${formatTime(c.duration)}`}
                            {` · совпадение ${Math.round(c.score * 100)}%`}
                          </div>
                          {c.preview.length > 0 && (
                            <div className="mt-1.5 text-[11.5px] text-white/35 leading-snug line-clamp-2">
                              {c.preview.join(" / ")}
                            </div>
                          )}
                        </div>
                      </div>
                    </motion.button>
                  ))}
                </div>
              )}
            </div>

            {/* низ: пометка «нет текста» */}
            <div className="flex items-center justify-between gap-3 px-6 py-4 border-t border-white/[0.07]">
              <button
                className="px-4 py-2 rounded-xl text-[12px] font-bold text-white/60 hover:text-white bg-white/[0.05] border border-white/[0.1] hover:bg-white/[0.1] transition flex items-center gap-2"
                onClick={() => void markNo()}
                aria-label="Больше не искать текст для этого трека автоматически"
              >
                <CheckIcon size={14} />
                Нет текста у этого трека
              </button>
              <span className="text-[11px] text-white/35 flex items-center gap-1.5">
                <RefreshIcon size={12} />
                выбор запоминается автоматически
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

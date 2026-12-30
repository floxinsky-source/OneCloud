// Модалка метаданных трека: оценка звёздами, свои теги, заметка.
// Всё хранится локально (track-meta.json в userData) и работает без входа.
// Оценка и теги сохраняются мгновенно, заметка — при закрытии/по кнопке.
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../store";
import { Cover } from "./Cover";
import { CheckIcon, CloseIcon } from "./Icons";
import type { TrackMeta } from "../../shared/types";

const EMPTY: TrackMeta = { tags: [], rating: 0, note: "", at: 0 };

export function TrackMetaModal() {
  const track = useApp((s) => s.metaFor);
  const metaStore = useApp((s) => s.metaStore);
  const saveTrackMeta = useApp((s) => s.saveTrackMeta);
  const closeMetaModal = useApp((s) => s.closeMetaModal);
  const toast = useApp((s) => s.toast);

  const meta = track ? (metaStore[String(track.id)] ?? EMPTY) : EMPTY;
  const [note, setNote] = useState(meta.note);
  const [tagInput, setTagInput] = useState("");
  const noteDirty = useRef(false);

  useEffect(() => {
    setNote(meta.note);
    setTagInput("");
    noteDirty.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track?.id]);

  const close = () => {
    if (track && noteDirty.current && note !== meta.note) {
      void saveTrackMeta(track.id, { note });
    }
    closeMetaModal();
  };

  const setRating = (r: number) => {
    if (!track) return;
    const next = meta.rating === r ? 0 : r;
    void saveTrackMeta(track.id, { rating: next });
  };

  const addTag = (raw: string) => {
    const tag = raw.trim().replace(/^#/, "").toLowerCase();
    if (!track || !tag || meta.tags.includes(tag)) return;
    if (meta.tags.length >= 12) {
      toast("Максимум 12 тегов", "info");
      return;
    }
    void saveTrackMeta(track.id, { tags: [...meta.tags, tag] });
  };

  const removeTag = (tag: string) => {
    if (!track) return;
    void saveTrackMeta(track.id, { tags: meta.tags.filter((t) => t !== tag) });
  };

  const suggestions = useMemo(() => {
    const words = (track?.title ?? "").toLowerCase().match(/[a-zа-яё0-9]{3,}/g) ?? [];
    return [...new Set(words)].slice(0, 4).filter((w) => !meta.tags.includes(w));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track?.id, meta.tags]);

  return (
    <AnimatePresence>
      {track && (
        <motion.div
          role="dialog" aria-modal="true" aria-label="Сведения о треке" className="fixed inset-0 z-[70] flex items-center justify-center p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={close}
          style={{ background: "rgba(0,0,0,0.6)", backdropFilter: "blur(8px)" }}
        >
          <motion.div
            className="w-full max-w-[460px] rounded-3xl border border-white/[0.1] p-6 no-drag"
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ type: "spring", stiffness: 300, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            style={{ background: "linear-gradient(180deg, #17171a, #101012)" }}
          >
            <div className="flex items-start gap-3 mb-4">
              <Cover url={track.artwork_url} id={track.id} className="w-14 h-14 rounded-xl shrink-0" size="t120x120" />
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-extrabold truncate" aria-label={track.title}>{track.title}</div>
                <div className="text-[12px] text-white/50 truncate">{track.user.username}</div>
              </div>
              <button className="p-2 rounded-xl text-white/45 hover:text-white hover:bg-white/[0.09] transition" onClick={close} aria-label="Закрыть (Esc)">
                <CloseIcon size={16} />
              </button>
            </div>

            {/* оценка */}
            <div className="text-[12px] font-bold text-white/60 mb-1.5">Оценка</div>
            <div className="flex items-center gap-1 mb-4">
              {[1, 2, 3, 4, 5].map((r) => (
                <motion.button
                  key={r}
                  whileTap={{ scale: 0.85 }}
                  whileHover={{ scale: 1.15 }}
                  className="text-[22px] leading-none transition"
                  style={{ color: meta.rating >= r ? "rgb(var(--oc-accent-rgb, 225, 6, 19))" : "rgba(255,255,255,0.18)" }}
                  onClick={() => setRating(r)}
                  aria-label={`Оценка ${r}`}
                >
                  <svg width="1em" height="1em" viewBox="0 0 24 24" fill="currentColor" style={{ display: "inline", verticalAlign: "-0.12em" }}><path d="m12 2 3 6.6 7 .8-5.2 4.8 1.5 7L12 17.6 5.7 21.2l1.5-7L2 9.4l7-.8Z" /></svg>
                </motion.button>
              ))}
              {meta.rating > 0 && <span className="text-[12px] text-white/45 ml-2">{meta.rating}/5</span>}
            </div>

            {/* теги */}
            <div className="text-[12px] font-bold text-white/60 mb-1.5">Теги</div>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {meta.tags.map((t) => (
                <span key={t} className="px-2 py-1 rounded-lg text-[11.5px] font-bold bg-[rgba(var(--oc-accent-rgb,225,6,19),0.22)] border border-[rgba(var(--oc-accent-rgb,225,6,19),0.5)] flex items-center gap-1.5">
                  #{t}
                  <button className="text-white/60 hover:text-white transition" onClick={() => removeTag(t)} aria-label="Убрать тег">×</button>
                </span>
              ))}
              {!meta.tags.length && <span className="text-[12px] text-white/35">Тегов пока нет</span>}
            </div>
            <div className="flex gap-2 mb-1">
              <input
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addTag(tagInput);
                    setTagInput("");
                  }
                }}
                placeholder="Добавить тег и Enter…"
                className="flex-1 px-3 py-2 rounded-xl text-[12.5px] bg-white/[0.06] border border-white/[0.12] outline-none focus:border-[rgba(var(--oc-accent-rgb,225,6,19),0.6)] transition"
              />
              <button
                className="px-3 py-2 rounded-xl text-[12px] font-bold text-white bg-white/[0.08] border border-white/[0.14] hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.3)] transition"
                onClick={() => {
                  addTag(tagInput);
                  setTagInput("");
                }}
              >
                +
              </button>
            </div>
            {suggestions.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-4">
                <span className="text-[11px] text-white/35 self-center">подсказки:</span>
                {suggestions.map((w) => (
                  <button
                    key={w}
                    className="px-2 py-0.5 rounded-lg text-[11px] text-white/55 bg-white/[0.06] border border-white/[0.12] hover:text-white transition"
                    onClick={() => addTag(w)}
                  >
                    #{w}
                  </button>
                ))}
              </div>
            )}

            {/* заметка */}
            <div className="text-[12px] font-bold text-white/60 mb-1.5">Заметка</div>
            <textarea
              value={note}
              onChange={(e) => {
                setNote(e.target.value);
                noteDirty.current = true;
              }}
              rows={4}
              placeholder="Личные пометки к треку — что вспомнилось, где нашёл, чем понравился…"
              className="w-full px-3 py-2 rounded-xl text-[12.5px] bg-white/[0.06] border border-white/[0.12] outline-none focus:border-[rgba(var(--oc-accent-rgb,225,6,19),0.6)] transition resize-none thin-scroll"
            />

            <div className="flex justify-end gap-2 mt-4">
              <button
                className="px-4 py-2.5 rounded-xl text-[12.5px] font-bold text-white flex items-center gap-1.5"
                style={{ background: "linear-gradient(135deg, var(--oc-accent, rgb(var(--oc-accent-rgb, 225, 6, 19))), rgba(var(--oc-accent-rgb,225,6,19),0.7))" }}
                onClick={close}
              >
                <CheckIcon size={14} />
                Готово
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

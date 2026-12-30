// Модалка «Вставить свой текст / LRC»: сохраняется в main через IPC lyricsCustom
// и становится приоритетным источником текста. Пустой текст удаляет свой вариант.
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { useApp } from "../store";
import { CloseIcon, EditIcon, Spinner } from "./Icons";
import { OffsetControls } from "./LyricsPanel";

export function CustomLyricsModal() {
  const customModal = useApp((s) => s.customModal);
  const current = useApp((s) => s.current);
  const lyrics = useApp((s) => s.lyrics);
  const closeCustomModal = useApp((s) => s.closeCustomModal);
  const saveCustom = useApp((s) => s.saveCustom);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  // предзаполняем только собственный текст, чтобы не «замораживать» LRCLIB
  useEffect(() => {
    if (customModal != null) {
      setText(lyrics?.source === "custom" ? (lyrics.plain ?? "") : "");
      setBusy(false);
    }
  }, [customModal, lyrics]);

  return (
    <AnimatePresence>
      {customModal != null && (
        <motion.div
          key="custom-lyrics"
          role="dialog" aria-modal="true" aria-label="Свой текст" className="fixed inset-0 z-[60] flex items-center justify-center p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          <div className="absolute inset-0 bg-black/72" onClick={closeCustomModal} />

          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 24 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 16 }}
            transition={{ type: "spring", stiffness: 320, damping: 28 }}
            className="glass glass-blur relative w-[min(680px,94vw)] h-[min(620px,88vh)] p-6 flex flex-col glow-ring"
          >
            <div className="flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-[rgba(var(--oc-accent-rgb,225,6,19),0.15)] border border-[rgba(var(--oc-accent-rgb,225,6,19),0.35)] flex items-center justify-center text-[rgb(var(--oc-accent-rgb,225,6,19))] shrink-0">
                  <EditIcon size={17} />
                </span>
                <div className="min-w-0">
                  <div className="font-bold text-[15px]">Свой текст / LRC</div>
                  {current && <div className="text-[12px] text-white/50 truncate">{current.title}</div>}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {lyrics?.kind === "synced" && <OffsetControls compact />}
                <button
                  className="p-2 rounded-xl text-white/60 hover:text-white hover:bg-white/[0.08] transition"
                  aria-label="Закрыть"
                  onClick={closeCustomModal}
                >
                  <CloseIcon size={16} />
                </button>
              </div>
            </div>

            <p className="text-[11.5px] text-white/45 leading-relaxed mt-3 mb-2 shrink-0">
              Вставьте обычный текст или LRC с таймингами <span className="text-white/70">[мм:сс.хх]</span> — строки
              распарсятся автоматически. Сохранённый текст приоритетнее LRCLIB; сохранение пустого поля удаляет ваш
              вариант.
            </p>

            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              spellCheck={false}
              placeholder={"[00:12.50] Первая строка...\n[00:16.10] Вторая строка..."}
              className="flex-1 min-h-0 w-full resize-none rounded-2xl bg-white/[0.05] border border-white/[0.09] p-4 text-[13px] leading-relaxed text-white/90 placeholder-white/30 outline-none focus:border-[rgba(var(--oc-accent-rgb,225,6,19),0.6)] transition font-mono"
            />

            <div className="flex items-center justify-end gap-2.5 mt-4 shrink-0">
              <button
                className="px-4 py-2.5 rounded-xl text-[13px] font-semibold text-white/70 hover:text-white hover:bg-white/[0.08] transition"
                onClick={closeCustomModal}
              >
                Отмена
              </button>
              <button
                className="px-5 py-2.5 rounded-xl text-[13px] font-bold text-white flex items-center gap-2 transition disabled:opacity-60"
                style={{ background: "linear-gradient(135deg, rgb(var(--oc-accent-rgb, 225, 6, 19)), color-mix(in srgb, rgb(var(--oc-accent-rgb, 225, 6, 19)) 70%, #000))", boxShadow: "0 6px 22px rgba(var(--oc-accent-rgb, 225, 6, 19),0.4)" }}
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  void saveCustom(text).finally(() => setBusy(false));
                }}
              >
                {busy ? <Spinner size={14} /> : null}
                Сохранить
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

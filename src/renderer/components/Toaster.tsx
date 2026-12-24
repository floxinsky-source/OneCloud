// Всплывающие уведомления из стора (toasts): info / success / error.
// У тоста может быть кнопка действия (undo «Отменить» и т.п.).
import { AnimatePresence, motion } from "framer-motion";
import { useApp } from "../store";

const KIND_STYLES: Record<string, string> = {
  info: "bg-[#0e0e10]/95 border-white/[0.12] text-white/90",
  success: "bg-[#0e0e10]/95 border-[rgba(var(--oc-accent-rgb,225,6,19),0.55)] text-white",
  error: "bg-[#B1060F]/90 border-[#E10613] text-white",
};

const KIND_DOT: Record<string, string> = {
  info: "bg-white/45",
  success: "bg-[rgb(var(--oc-accent-rgb,225,6,19))]",
  error: "bg-white",
};

export function Toaster() {
  const toasts = useApp((s) => s.toasts);

  return (
    <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[70] flex flex-col items-center gap-2 pointer-events-none">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: 18, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.94 }}
            transition={{ type: "spring", stiffness: 380, damping: 26 }}
            className={`pointer-events-auto max-w-[520px] px-4 py-2.5 rounded-2xl text-[13px] font-semibold border backdrop-blur-xl flex items-center gap-2.5 shadow-[0_10px_36px_rgba(0,0,0,0.55)] ${
              KIND_STYLES[t.kind] ?? KIND_STYLES.info
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${KIND_DOT[t.kind] ?? KIND_DOT.info}`} />
            <span className="leading-snug">{t.text}</span>
            {t.action && (
              <button
                className="shrink-0 px-2.5 py-1 rounded-lg text-[12px] font-extrabold text-[rgb(var(--oc-accent-rgb,225,6,19))] bg-[rgba(var(--oc-accent-rgb,225,6,19),0.14)] border border-[rgba(var(--oc-accent-rgb,225,6,19),0.5)] hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.3)] transition"
                onClick={() => {
                  t.action!.run();
                  useApp.getState().dropToast(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

// Окно «Что нового»: показывается один раз после обновления (localStorage-флаг),
// повторно открывается кнопкой в настройках.
import { AnimatePresence, motion } from "framer-motion";
import { useApp } from "../store";
import { WHATS_NEW } from "../lib/whatsNew";
import { CheckIcon, CloseIcon } from "./Icons";

export function WhatsNewModal() {
  const open = useApp((s) => s.whatsNewOpen);
  const close = useApp((s) => s.closeWhatsNew);
  const latest = WHATS_NEW[0];

  return (
    <AnimatePresence>
      {open && latest && (
        <motion.div
          key="whats-new"
          className="oc-overlay oc-release-notes" role="dialog" aria-modal="true" aria-label="Что нового"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={close}
          style={{ background: "rgba(0,0,0,0.6)", backdropFilter: "blur(8px)" }}
        >
          <motion.div
            className="oc-dialog no-drag"
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ type: "spring", stiffness: 300, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            style={{ background: "linear-gradient(180deg, #17171a, #101012)" }}
          >
            <div className="flex items-center justify-between mb-1">
              <h2>Что нового в OneCloud</h2>
              <button
                className="p-2 rounded-xl text-white/60 hover:text-white hover:bg-white/[0.08] transition"
                onClick={close}
                aria-label="Закрыть"
              >
                <CloseIcon size={15} />
              </button>
            </div>
            <div className="text-[12px] text-[var(--hot)] font-bold mb-4">версия {latest.version}</div>
            <div className="flex flex-col gap-2 max-h-[46vh] overflow-y-auto thin-scroll pr-1">
              {latest.items.map((item) => (
                <div key={item} className="flex items-start gap-2.5 text-[13px] leading-snug">
                  <span className="mt-0.5 text-[rgb(var(--oc-accent-rgb,225,6,19))] shrink-0">
                    <CheckIcon size={14} />
                  </span>
                  <span className="text-white/75">{item}</span>
                </div>
              ))}
            </div>
            <button
              className="oc-primary mt-5 w-full" autoFocus onClick={close}>
              К музыке
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

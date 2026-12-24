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
          className="fixed inset-0 z-[80] flex items-center justify-center p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={close}
          style={{ background: "rgba(0,0,0,0.6)", backdropFilter: "blur(8px)" }}
        >
          <motion.div
            className="w-full max-w-[480px] rounded-3xl border border-white/[0.1] p-6 no-drag"
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ type: "spring", stiffness: 300, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            style={{ background: "linear-gradient(180deg, #17171a, #101012)" }}
          >
            <div className="flex items-center justify-between mb-1">
              <div className="text-[16px] font-extrabold">Что нового в OneCloud</div>
              <button
                className="p-2 rounded-xl text-white/60 hover:text-white hover:bg-white/[0.08] transition"
                onClick={close}
                title="Закрыть"
              >
                <CloseIcon size={15} />
              </button>
            </div>
            <div className="text-[12px] text-[rgb(var(--oc-accent-rgb,225,6,19))] font-bold mb-4">версия {latest.version}</div>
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
              className="mt-5 w-full py-2.5 rounded-xl text-[13px] font-bold text-white transition"
              style={{ background: "linear-gradient(135deg, rgb(var(--oc-accent-rgb, 225, 6, 19)), color-mix(in srgb, rgb(var(--oc-accent-rgb, 225, 6, 19)) 70%, #000))" }}
              onClick={close}
            >
              Круто, поехали
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

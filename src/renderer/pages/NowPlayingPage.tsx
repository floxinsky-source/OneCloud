// Экран «Сейчас играет»: слева — обложка, название, статистика и управление,
// справа — текст песни (синхронный, по центру). Открывается кликом по треку
// (playNow) или по компактной карточке плеера на главной; Esc возвращает назад.
import { motion } from "framer-motion";
import { useApp } from "../store";
import { LyricsPanel } from "../components/LyricsPanel";
import { PlayerCard } from "../components/PlayerCard";
import { SearchIcon, StarLogo } from "../components/Icons";

function EmptyNow() {
  const setPage = useApp((s) => s.setPage);
  return (
    <div className="h-full flex items-center justify-center">
      <div className="flex flex-col items-center gap-6 text-center max-w-[420px]">
        <motion.div
          className="w-[96px] h-[96px] rounded-3xl border border-[rgba(var(--oc-accent-rgb,225,6,19),0.35)] flex items-center justify-center"
          style={{ background: "rgba(var(--oc-accent-rgb, 225, 6, 19),0.07)" }}
          animate={{ scale: [1, 1.04, 1] }}
          transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
        >
          <StarLogo size={44} />
        </motion.div>
        <div>
          <h1 className="text-[22px] font-extrabold tracking-tight">Здесь появится трек</h1>
          <p className="text-[13.5px] text-white/55 leading-relaxed mt-2">
            Нажми на любой трек — и он откроется на этом экране: слева обложка и управление, справа текст песни.
          </p>
        </div>
        <button
          className="px-5 py-2.5 rounded-xl text-[13px] font-bold text-white flex items-center gap-2 transition no-drag"
          style={{ background: "linear-gradient(135deg, rgb(var(--oc-accent-rgb, 225, 6, 19)), color-mix(in srgb, rgb(var(--oc-accent-rgb, 225, 6, 19)) 70%, #000))", boxShadow: "0 6px 20px rgba(var(--oc-accent-rgb, 225, 6, 19),0.4)" }}
          onClick={() => setPage("search")}
        >
          <SearchIcon size={15} />
          Найти музыку
        </button>
      </div>
    </div>
  );
}

export function NowPlayingPage() {
  const current = useApp((s) => s.current);
  if (!current) return <EmptyNow />;

  return (
    <div className="h-full flex gap-5 p-5 min-h-0">
      <PlayerCard />
      <div className="flex-1 min-w-0">
        <LyricsPanel centered />
      </div>
    </div>
  );
}

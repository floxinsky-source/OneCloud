// Обложка с кроссфейдом (scale + fade) при смене трека; при воспроизведении
// очень мягко «дышит» в такт, на паузе плавно уменьшается.
// Апгрейд до крупной обложки может дать 404 (бывает у -original и старых аплоадов),
// поэтому пробуем цепочку размеров, а если ни одна не открылась — аккуратный плейсхолдер.
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { bigArtwork } from "../lib/format";
import { useApp } from "../store";
import { StarLogo } from "./Icons";

interface CoverProps {
  url: string | null | undefined;
  id: number | null;
  className?: string;
  style?: React.CSSProperties;
  /** слегка уменьшать, когда пауза */
  shrinkOnPause?: boolean;
  /** «дыхание» в такт воспроизведению — только для крупных обложек плеера,
   * в списках не нужно: экономит подписки на playing и лишние перерисовки */
  animated?: boolean;
  /** размер запрашиваемой обложки SoundCloud: мелким карточкам не нужна t500x500 */
  size?: string;
}

export function Cover({ url, id, className = "", style, shrinkOnPause = false, animated = false, size = "t500x500" }: CoverProps) {
  // обложки в списках не подписываются на playing — React пропускает их при смене состояния плеера
  const live = animated || shrinkOnPause;
  const playing = useApp((s) => live && !s.ui.reduceMotion && s.ui.profile === 'classic' && s.playing);
  const big = bigArtwork(url, size) ?? url ?? null;

  // цепочка источников: сначала крупная версия, затем исходная (она точно существует)
  const sources: string[] = [];
  if (big) sources.push(big);
  if (url && url !== big) sources.push(url);

  const [tried, setTried] = useState(0);
  // новый трек — заново с первого источника
  useEffect(() => {
    setTried(0);
  }, [url, id]);

  const src = sources[Math.min(tried, sources.length - 1)] ?? null;
  const failed = sources.length > 0 && tried >= sources.length;

  if (!live) {
    return <div className={`oc-static-cover ${className}`} style={style}>
      {src && !failed ? <img src={src} alt="" className="oc-cover-img" loading="lazy" decoding="async" draggable={false}
        onError={()=>setTried(i=>i+1)}/> : <StarLogo size={24}/>}
    </div>;
  }
  return (
    <div className={`relative overflow-hidden bg-[#0c0c0d] ${className}`} style={style}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={id ?? "empty"}
          className="absolute inset-0"
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 1.03 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        >
          {/* «дыхание» и пауза — отдельный слой поверх кроссфейда, чтобы не мешать друг другу */}
          <motion.div
            className="absolute inset-0 flex items-center justify-center"
            animate={live ? (playing ? { scale: [1, 1.015, 1] } : { scale: shrinkOnPause ? 0.975 : 1 }) : undefined}
            transition={
              playing
                ? { duration: 3.2, repeat: Infinity, ease: "easeInOut" }
                : { type: "spring", stiffness: 180, damping: 26 }
            }
          >
            {src && !failed ? (
              <img
                src={src}
                alt=""
                className="oc-cover-img w-full h-full object-cover"
                draggable={false}
                loading="lazy"
                decoding="async"
                onError={() => setTried((t) => t + 1)}
              />
            ) : (
              <div
                className="w-full h-full flex flex-col items-center justify-center gap-2 text-white/30"
                style={{ background: "radial-gradient(120% 90% at 50% 0%, rgba(var(--oc-accent-rgb, 225, 6, 19),0.14), rgba(12,12,13,1) 70%)" }}
              >
                <StarLogo size={44} />

              </div>
            )}
          </motion.div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

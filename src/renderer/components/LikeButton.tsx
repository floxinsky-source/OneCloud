// Кнопка лайка со взрывом красных частиц.
// Принимает полный объект трека: раньше при лайке из списка подставлялся
// играющий трек (current) — и лайк уходил не той песне.
import { AnimatePresence, motion } from "framer-motion";
import { useMemo, useState } from "react";
import { useApp } from "../store";
import { HeartIcon } from "./Icons";
import type { ScTrack } from "../../shared/types";

interface LikeButtonProps {
  track: ScTrack;
  size?: number;
}

export function LikeButton({ track, size = 20 }: LikeButtonProps) {
  const liked = useApp((s) => Boolean(s.likedIds[track.id]));
  const toggleLike = useApp((s) => s.toggleLike);
  const reduced = useApp(s=>s.ui.reduceMotion || s.ui.profile !== "classic");
  const [burstKey, setBurstKey] = useState(0);

  const particles = useMemo(
    () => !burstKey ? [] :
      Array.from({ length: 12 }, (_, i) => ({
        angle: (i / 12) * Math.PI * 2 + Math.random() * 0.4,
        dist: 16 + Math.random() * 18,
        size: 3 + Math.random() * 3.5,
        delay: i * 0.012,
      })),
    [burstKey],
  );

  return (
    <motion.button
      className="relative no-drag"
      aria-pressed={liked}
      aria-label={liked ? "Убрать лайк" : "Лайк"}
      whileTap={{ scale: 0.82 }}
      onClick={(e) => {
        e.stopPropagation();
        if (!liked && !reduced) setBurstKey((k) => k + 1);
        void toggleLike(track);
      }}
    >
      <motion.span
        key={liked ? "on" : "off"}
        initial={{ scale: 0.6 }}
        animate={{ scale: 1 }}
        transition={{ type: "spring", stiffness: 500, damping: 16 }}
        className="block"
        style={{ color: liked ? "#E10613" : "rgba(255,255,255,0.75)" }}
      >
        <HeartIcon size={size} filled={liked} />
      </motion.span>
      {liked && burstKey > 0 && (
        <AnimatePresence>
          <motion.span key={burstKey} className="pointer-events-none absolute left-1/2 top-1/2">
            {particles.map((p, i) => (
              <motion.span
                key={i}
                className="absolute rounded-full"
                style={{ width: p.size, height: p.size, background: i % 3 === 0 ? "#ffffff" : "#E10613" }}
                initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
                animate={{
                  x: Math.cos(p.angle) * p.dist,
                  y: Math.sin(p.angle) * p.dist,
                  opacity: 0,
                  scale: 0.4,
                }}
                transition={{ duration: 0.6, delay: p.delay, ease: "easeOut" }}
                onAnimationComplete={i===particles.length-1 ? ()=>setBurstKey(0) : undefined}
              />
            ))}
          </motion.span>
        </AnimatePresence>
      )}
    </motion.button>
  );
}

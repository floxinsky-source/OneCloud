// Кастомный прогресс-бар: утолщается при наведении, ползунок появляется с анимацией,
// подсказка с временем следует за курсором, клик и перетаскивание перематывают.
// Во время перетаскивания тянется только визуальная полоса — запрос перемотки уходит
// один раз при отпускании кнопки: непрерывные seek на каждый пиксель движения
// заставляли HLS-поток заново качать сегменты (ощущалось как «лагает»).
import { useRef, useState } from "react";
import { formatTime } from "../lib/format";
import { useApp } from "../store";

interface ProgressBarProps {
  position: number;
  duration: number;
  onSeek: (t: number) => void;
  className?: string;
}

export function ProgressBar({ position, duration, onSeek, className = "" }: ProgressBarProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [hoverPct, setHoverPct] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [dragPos, setDragPos] = useState(0);
  // реактивный акцент: заливка дышит в такт басу (класс .beat; CSS глушит в Ultra-Lite)
  const pulse = useApp((s) => s.ui.accentPulse && s.ui.profile !== "ultra");

  const dur = Math.max(duration, 0.1);
  const shownPos = dragging ? dragPos : Math.min(position, dur);
  const pct = Math.max(0, Math.min(100, (shownPos / dur) * 100));

  const posFromEvent = (clientX: number): number => {
    const el = ref.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return ratio * dur;
  };

  return (
    <div
      ref={ref}
      role="slider" aria-label="Позиция воспроизведения" aria-valuenow={Math.round(shownPos)}
      aria-valuemin={0} aria-valuemax={Math.round(dur)} aria-valuetext={formatTime(shownPos)}
      tabIndex={duration>0?0:-1}
      onKeyDown={e=>{
        if (e.key==="ArrowLeft" || e.key==="ArrowRight") {
          e.preventDefault();
          onSeek(Math.max(0, Math.min(dur, position + (e.key==="ArrowLeft" ? -5 : 5))));
        }
      }}
      className={`pbar ${pulse ? "beat" : ""} ${dragging ? "dragging" : ""} ${className}`}
      onPointerDown={(e) => {
        if (duration<=0 || e.button!==0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        setDragging(true);
        setDragPos(posFromEvent(e.clientX));
      }}
      onPointerMove={(e) => {
        const rect = ref.current?.getBoundingClientRect();
        if (rect) setHoverPct(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)));
        if (dragging) setDragPos(posFromEvent(e.clientX));
      }}
      // перемотка один раз: при отпускании кнопки (или отпускании за пределами)
      onPointerUp={(e) => {
        if (!dragging) return;
        setDragging(false);
        onSeek(posFromEvent(e.clientX));
      }}
      onPointerCancel={() => setDragging(false)}
      onPointerLeave={() => setHoverPct(null)}
    >
      <div className="pbar-track">
        <div className="pbar-fill" style={{ width: `${pct}%` }} />
        <div className="pbar-thumb" style={{ left: `${pct}%` }} />
      </div>
      {hoverPct != null && (
        <div className="pbar-time" style={{ left: `${hoverPct}%` }}>
          {formatTime((hoverPct / 100) * dur)}
        </div>
      )}
    </div>
  );
}

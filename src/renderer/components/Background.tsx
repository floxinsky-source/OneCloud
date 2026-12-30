// Фоновое красное свечение, подмешанное из доминантного цвета обложки.
// Интенсивность и включение/выключение — из настроек (ui.blurIntensity / ui.bgAnimations).
// Раньше здесь были большие элементы с filter: blur(140–160px) — на слабых GPU
// (типичная Windows-машина с встройкой) это постоянная нагрузка на композитор.
// Многослойные radial-gradient выглядят так же, но рисуются почти бесплатно.
import { useEffect, useRef } from "react";
import { engine } from "../audio/engine";
import { useApp } from "../store";

/** Мягкий круг: плотное ядро, длинный хвост — визуальный аналог blur(). */
function softCircle(size: number, color: string, opacityInner: number, opacityOuter = 0): string {
  return `radial-gradient(circle ${size}px at center, ${color} ${Math.round(opacityInner * 100)}%, transparent ${Math.round(opacityOuter * 100) || 100}%)`;
}

/** Бит трека -> CSS-переменная --oc-beat (0–1) на элементе фона; свечения подпрыгивают в такт. */
function useBeat(ref: React.RefObject<HTMLDivElement | null>, active: boolean): void {
  const playing = useApp((s) => s.playing);
  const fullscreen = useApp((s) => s.fullscreen);
  const reduced = useApp(s=>s.ui.reduceMotion);
  const on = active && playing && !fullscreen && !reduced; // в полноэкранном режиме пульсом занят Visualizer
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!on) {
      el.style.setProperty("--oc-beat", "0");
      return;
    }
    let raf = 0;
    let pulse = 0;
    let bass = 0;
    let lastBass = 0;
    let cool = 0;
    let last = performance.now();
    const targets=document.getElementsByClassName("beat");
    const step = () => {
      raf = requestAnimationFrame(step);
      const now = performance.now();
      if (document.hidden || now-last<33)return;
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      const a = engine.getAnalysis();
      bass += (a.bass - bass) * (1 - Math.exp(-dt * (a.bass > bass ? 20 : 5)));
      cool = Math.max(0, cool - dt);
      if (a.bass > lastBass + 0.05 && cool <= 0) {
        cool = 0.2;
        pulse = Math.min(1, pulse + (a.bass - lastBass) * 2.6 + 0.15);
      }
      lastBass = a.bass;
      pulse = Math.max(0, pulse - dt * 2);
      const v = (pulse * 0.75 + bass * 0.35).toFixed(3);
      el.style.setProperty("--oc-beat", v);
      // только помеченные элементы: переменная на :root пересчитывала бы весь документ
      for(const target of targets) (target as HTMLElement).style.setProperty("--oc-beat", v);
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      el.style.setProperty("--oc-beat", "0");
      document.querySelectorAll<HTMLElement>(".beat").forEach((n) => n.style.removeProperty("--oc-beat"));
    };
  }, [on, ref]);
}

export function Background() {
  const rootRef = useRef<HTMLDivElement>(null);
  const blurIntensity = useApp((s) => s.ui.blurIntensity);
  const bgAnimations = useApp((s) => s.ui.bgAnimations);
  const appProfile = useApp((s) => s.ui.profile);
  const accentPulse = useApp((s) => s.ui.accentPulse);
  // пульс баса: выключается настройкой «Реактивный акцент» и профилем Ultra-Lite
  useBeat(rootRef, bgAnimations && accentPulse && appProfile !== "ultra");

  if (!bgAnimations || appProfile === "ultra") {
    // выключено / Ultra-Lite — спокойный фон из пресета темы без слоёв
    return <div className="fixed inset-0 -z-10 pointer-events-none" style={{ background: "var(--oc-bg, #050505)" }} />;
  }

  // масштаб радиусов под интенсивность (раньше крутил blur-радиус);
  // пресет темы дополнительно приглушает свечения (AMOLED/Carbon/Mono)
  const k = Math.max(0.55, Math.min(1.6, blurIntensity));

  return (
    <div ref={rootRef} className="fixed inset-0 -z-10 pointer-events-none" style={{ background: "var(--oc-bg, #050505)" }}>
      {/* единственный большой слой свечения из цвета обложки */}
      <div
        className="absolute w-[720px] h-[720px] rounded-full"
        style={{ left: "calc(8% - 120px)", top: "calc(4% - 140px)", background: softCircle(300 * k, "var(--oc-accent, #c4000f)", 0.3), transition: "background 1.2s ease", opacity: `calc((0.25 + var(--oc-beat, 0) * 0.19) * var(--oc-glow-scale, 1))`, transform: "scale(calc(1 + var(--oc-beat, 0) * 0.14))" }}
      />
      <div
        className="absolute w-[560px] h-[560px] rounded-full"
        style={{ right: "calc(2% - 100px)", bottom: "calc(2% - 110px)", background: softCircle(230 * k, "var(--oc-accent, #c4000f)", 0.13), transition: "background 1.4s ease", opacity: `calc((0.19 + var(--oc-beat, 0) * 0.25) * var(--oc-glow-scale, 1))`, transform: "scale(calc(1 + var(--oc-beat, 0) * 0.18))" }}
      />
      {/* кровавая вспышка по краям на удар */}
      <div className="absolute inset-0 beat-edge" />
      <div
        className="absolute inset-0"
        style={{ background: "radial-gradient(120% 120% at 50% 0%, transparent 55%, rgba(0,0,0,0.75) 100%)" }}
      />
    </div>
  );
}

// Синхронный текст: rAF-синхронизация. Заливка идёт плавной волной слева направо по
// всей строке: спетые слова остаются залитыми цветом обложки (--oc-accent-rgb), а не
// гаснут по одному; на кромке заливки — мягкий градиент и свечение. Стиль анимации
// (плавная / волна / неон / пульс / фокус) выбирается в окошке настроек текста.
// Строки вокруг плавно меняют размер/прозрачность/размытие. Опережение подсветки (lookahead) и посдвиг — из
// стора; клик по строке — перемотка. Скролл — spring-анимация к активной строке;
// при ручной прокрутке колесом автоскролл замирает на 3 секунды, затем возвращается.
// Паузы между строками длиннее 4.5с показываются индикатором «● ● ●».
// kind estimated (примерные тайминги) движется тем же механизмом.
// KinoLyrics — режимы «Кино» (одна огромная строка) и «Минимал» (3 строки).
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { lineIndex } from "../lib/lineAt";
import { engine } from "../audio/engine";
import { useTranslations } from "../lib/translation";
import { useApp } from "../store";
import type { LyricsLine, UiSettings } from "../../shared/types";

// В паузе достаточно одного кадра при изменении позиции или настроек.
// Скрытая вкладка ничего не рисует. Частоту кадров ограничиваем по профилю.
function lyricClock(paint:()=>void){
  let raf=0;
  let last=-Infinity;
  function tick(now:number){
    raf=0;
    if(document.hidden)return;
    const s=useApp.getState();
    if(s.playing)raf=requestAnimationFrame(tick);
    const fps=s.ui.profile==="classic" && !s.ui.reduceMotion?60:30;
    if(s.playing && now-last < 1000/fps-1)return;
    last=now;paint();
  }
  function wake(){ if(!raf && !document.hidden)raf=requestAnimationFrame(tick); }
  const unsubscribe=useApp.subscribe((s,prev)=>{
    if(s.playing!==prev.playing || (!s.playing && s.position!==prev.position) || s.ui!==prev.ui || s.lyricsOffset!==prev.lyricsOffset)wake();
  });
  window.addEventListener("resize",wake);
  document.addEventListener("visibilitychange",wake);
  wake();
  return ()=>{unsubscribe();cancelAnimationFrame(raf);window.removeEventListener("resize",wake);document.removeEventListener("visibilitychange",wake)};
}
function lyricTime() {
  const st=useApp.getState();
  const sec=st.playing && st.current?.id===engine.id?engine.heardTime:st.position;
  return sec+st.lyricsOffset+st.ui.lookaheadMs/1000;
}

type Variant = "panel" | "fullscreen";

const GAP_DOTS = 4.5; // паузы длиннее этого показываются точками

type Anim = UiSettings["lyricsAnim"];
type PaintMode = "future" | "done" | "past" | "active";

const ACC = "var(--oc-accent-rgb, 225, 6, 19)";
/** цвет спетой части: акцент обложки, чуть осветлённый, чтобы читался на тёмном фоне */
const SUNG = `color-mix(in srgb, rgb(${ACC}) 38%, #fff)`;
/** уже ушедшие строки: тот же цвет, но спокойнее */
const SUNG_PAST = `color-mix(in srgb, rgb(${ACC}) 40%, #fff)`;
const DIM = "rgba(255,255,255,0.78)";
/** ширина мягкой кромки заливки, % ширины слова */
const EDGE = 9;

const GLOW: Record<Anim, string> = {
  smooth: `drop-shadow(0 0 9px rgba(${ACC}, 0.8))`,
  wave: `drop-shadow(0 0 11px rgba(${ACC}, 0.85))`,
  neon: `drop-shadow(0 0 3px rgba(${ACC}, 1)) drop-shadow(0 0 13px rgba(${ACC}, 0.95)) drop-shadow(0 0 30px rgba(${ACC}, 0.7))`,
  pulse: `drop-shadow(0 0 13px rgba(${ACC}, 0.8))`,
  focus: `drop-shadow(0 0 7px rgba(${ACC}, 0.7))`,
};
/** остаточное свечение спетых слов активной строки */
const GLOW_DONE: Record<Anim, string> = {
  smooth: `drop-shadow(0 0 5px rgba(${ACC}, 0.32))`,
  wave: `drop-shadow(0 0 6px rgba(${ACC}, 0.4))`,
  neon: `drop-shadow(0 0 5px rgba(${ACC}, 0.8)) drop-shadow(0 0 18px rgba(${ACC}, 0.45))`,
  pulse: `drop-shadow(0 0 7px rgba(${ACC}, 0.4))`,
  focus: `drop-shadow(0 0 4px rgba(${ACC}, 0.28))`,
};
const LIFT: Record<Anim, string> = {
  smooth: "translateY(-0.055em)",
  wave: "translateY(-0.17em) scale(1.07)",
  neon: "translateY(-0.04em)",
  pulse: "translateY(-0.055em)",
  focus: "translateY(-0.035em)",
};

function solid(span: HTMLSpanElement, color: string): void {
  span.style.backgroundImage = `linear-gradient(90deg, ${color}, ${color})`;
  span.style.setProperty("-webkit-text-fill-color", "transparent");
}

/**
 * Покраска слова. future — тусклое, active — идёт заливка p (0–1), done — спето
 * (остаётся цветным, с лёгким свечением, пока строка активна), past — спето в ушедшей строке.
 * Ключ в dataset.m не даёт переписывать style, если ничего не изменилось.
 */
function paintWord(span: HTMLSpanElement | null, mode: PaintMode, p = 0, anim: Anim = "smooth"): void {
  if (!span) return;
  if (mode === "future") {
    if (span.dataset.m !== "f") {
      span.dataset.m = "f";
      span.style.backgroundImage = "none";
      span.style.setProperty("-webkit-text-fill-color", "");
      span.style.filter = "";
      span.style.transform = "";
    }
  } else if (mode === "past") {
    if (span.dataset.m !== "p") {
      span.dataset.m = "p";
      solid(span, SUNG_PAST);
      span.style.filter = "";
      span.style.transform = "";
    }
  } else if (mode === "done") {
    const key = `d${anim}`;
    if (span.dataset.m !== key) {
      span.dataset.m = key;
      solid(span, SUNG);
      span.style.filter = GLOW_DONE[anim];
      span.style.transform = "";
    }
  } else {
    // плавная заливка с мягкой кромкой: центр кромки идёт от -EDGE-1 до 100+EDGE+1 %,
    // поэтому в начале слова заливки нет, а в конце слово залито полностью
    const q = Math.round(Math.max(0, Math.min(1, p)) * 400) / 4;
    const key = `a${q}${anim}`;
    if (span.dataset.m !== key) {
      span.dataset.m = key;
      const c = -(EDGE + 1) + (q / 100) * (100 + 2 * (EDGE + 1));
      const a = (c - EDGE).toFixed(2);
      const b = (c + EDGE).toFixed(2);
      span.style.backgroundImage = `linear-gradient(90deg, ${SUNG} 0%, ${SUNG} ${a}%, ${DIM} ${b}%, ${DIM} 100%)`;
      span.style.setProperty("-webkit-text-fill-color", "transparent");
      span.style.filter = GLOW[anim];
      span.style.transform = LIFT[anim];
    }
  }
}

function styleLine(el: HTMLElement, dist: number, anim: Anim = "smooth"): void {
  const abs = Math.min(Math.abs(dist), 6);
  const focus = anim === "focus";
  el.dataset.active = dist === 0 ? "1" : "0";
  el.style.opacity = dist === 0 ? "1" : String(Math.max(focus ? 0.15 : 0.28, 0.72 - abs * (focus ? 0.22 : 0.14)));
  el.style.filter = dist === 0 ? "none" : `blur(${Math.min(abs * (focus ? 1.2 : 0.5), focus ? 5 : 2)}px)`;
  const activeScale = focus ? 1.09 : anim === "neon" ? 1.04 : 1.055;
  el.style.transform =
    dist === 0 ? `scale(${activeScale})` : dist === Math.sign(dist) ? "scale(0.985)" : "scale(1)";
}

export function SyncedLyrics({ variant, centered = false }: { variant: Variant; centered?: boolean }) {
  const lyrics = useApp((s) => s.lyrics);
  const seek = useApp((s) => s.seek);
  // панельный вариант скрыт под полноэкранным текстом — останавливаем его rAF-цикл,
  // чтобы не гонять два цикла и двойную покраску одновременно
  const panelHidden = useApp((s) => (variant === "panel" ? s.fullscreen : false));
  const anim = useApp((s) => s.ui.lyricsAnim);
  const prevAnim = useRef<Anim>(anim);
  const containerRef = useRef<HTMLDivElement>(null);
  const lineEls = useRef<(HTMLDivElement | null)[]>([]);
  const wordEls = useRef<(HTMLSpanElement | null)[][]>([]);
  const dotsEls = useRef<((HTMLSpanElement | null)[] | null)[]>([]);
  const prevIdx = useRef(-2);
  const scrollAnim = useRef<{ raf: number; pos: number; vel: number; target: number; last: number } | null>(null);
  const userScrollUntil = useRef(0);
  const lastTarget = useRef(0);
  const lines = useMemo(
    () => (lyrics && (lyrics.kind === "synced" || lyrics.kind === "estimated") ? lyrics.lines : []),
    [lyrics],
  );

  // хвост строки (конец последнего слова) для расчёта пауз и точек
  const lineEnds = useMemo(
    () => lines.map((l: LyricsLine) => (l.words.length ? l.words[l.words.length - 1].end : l.time + 1)),
    [lines],
  );
  const hasDots = useMemo(
    () =>
      lines.map((l: LyricsLine, i: number) => {
        const next = lines[i + 1];
        if (!next) return false;
        return next.time - (lineEnds[i] ?? l.time) > GAP_DOTS;
      }),
    [lines, lineEnds],
  );
  // построчный перевод (второй строкой мелким шрифтом)
  const translateOn = useApp((s) => s.ui.translateOn);
  const translations = useTranslations(lines, translateOn);

  useEffect(() => {
    prevIdx.current = -2;
    // новый текст: мгновенно наверх и сброс пружины.
    // ВАЖНО: ref-массивы (lineEls/wordEls/dotsEls) НЕ обнуляем — React уже заполнил их
    // при коммите этого рендера, и перерисовки до смены текста не будет: обнуление
    // здесь «убивало» синхронизацию (текст переставал двигаться/подсвечиваться).
    cancelScroll();
    lastTarget.current = 0;
    const container = containerRef.current;
    if (container) container.scrollTop = 0;
  }, [lines]);

  function cancelScroll(): void {
    const anim = scrollAnim.current;
    if (anim) {
      cancelAnimationFrame(anim.raf);
      scrollAnim.current = null;
    }
  }

  function springScrollTo(target: number): void {
    const container = containerRef.current;
    if (!container) return;
    cancelScroll();
    lastTarget.current = target;
    if(useApp.getState().ui.reduceMotion || useApp.getState().ui.profile==="ultra"){container.scrollTop=target;return;}
    const anim = { raf: 0, pos: container.scrollTop, vel: 0, target, last: performance.now() };
    scrollAnim.current = anim;
    const step = () => {
      if (scrollAnim.current !== anim) return;
      const now = performance.now();
      const dt = Math.min(0.032, Math.max(0.001, (now - anim.last) / 1000));
      anim.last = now;
      // spring: сила = -k*(x) - c*v
      const k = 120;
      const c = 24;
      const F = -k * (anim.pos - anim.target) - c * anim.vel;
      anim.vel += F * dt;
      anim.pos += anim.vel * dt;
      container.scrollTop = anim.pos;
      if (Math.abs(anim.pos - anim.target) < 0.6 && Math.abs(anim.vel) < 6) {
        container.scrollTop = anim.target;
        scrollAnim.current = null;
        return;
      }
      anim.raf = requestAnimationFrame(step);
    };
    anim.raf = requestAnimationFrame(step);
  }

  // ручная прокрутка: пауза автоскролла на 3 секунды
  const onWheel = () => {
    userScrollUntil.current = performance.now() + 3000;
    cancelScroll();
  };

  useEffect(() => {
    // панель скрыта полноэкранным текстом — не тратим кадры (эффект перезапустится при возврате)
    if (panelHidden) return;
    if(!lines.length)return;
    let recenter=true;
    const stop=lyricClock(()=>{
      const t=lyricTime();
      const an=useApp.getState().ui.lyricsAnim;
      const idx=Math.max(0,lineIndex(lines,t));

      // смена стиля анимации «на лету» — перекрасить все строки
      if (an !== prevAnim.current) {
        prevAnim.current = an;
        prevIdx.current = -2;
      }

      if (idx !== prevIdx.current) {
        cancelScroll();
        // перекраска всех строк: прошлые — пропеты, будущие — тусклые (работает и при перемотке назад)
        lineEls.current.forEach((el, i) => {
          if (el) styleLine(el, i - idx, an);
        });
        for (let i = 0; i < lines.length; i++) {
          const words = wordEls.current[i];
          if (!words) continue;
          const mode = i < idx ? "past" : i > idx ? "future" : null;
          if (mode) {
            for (const w of words) paintWord(w, mode, 0, an);
          }
        }
        prevIdx.current = idx;
      }

      // покраска слов активной строки
      const words = wordEls.current[idx];
      const line = lines[idx];
      if (words && line) {
        for (let wi = 0; wi < words.length; wi++) {
          const w = line.words[wi];
          const span = words[wi];
          if (!w) continue;
          if (t >= w.end) paintWord(span, "done", 0, an);
          else if (t >= w.start) paintWord(span, "active", (t - w.start) / Math.max(0.001, w.end - w.start), an);
          else paintWord(span, "future", 0, an);
        }
      }

      // индикатор паузы «● ● ●» после активной строки
      const spans = dotsEls.current[idx];
      if (spans && hasDots[idx]) {
        const start = lineEnds[idx] ?? line?.time ?? t;
        const end = lines[idx + 1]?.time ?? start;
        const progress = end > start ? (t - start) / (end - start) : 0;
        for (let d = 0; d < 3; d++) {
          const on = progress > (d + 0.55) / 3;
          const span = spans[d];
          if (span) span.classList.toggle("on", on);
        }
      }

      // автоскролл: spring к активной строке (или возврат после паузы).
      // Таргет зажимается в достижимый диапазон — иначе у последних строк
      // недостижимый таргет вызывал бесконечный перезапуск пружины.
      const container = containerRef.current;
      if (container && !scrollAnim.current && performance.now() > userScrollUntil.current) {
        const el = lineEls.current[idx];
        const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
        const raw = el ? el.offsetTop - container.clientHeight * 0.4 : 0;
        const target = Math.max(0, Math.min(raw, maxScroll));
        if (recenter) {
          container.scrollTop=target;lastTarget.current=target;recenter=false;
        } else if (Math.abs(container.scrollTop - target) > 6 && target !== lastTarget.current) {
          springScrollTo(target);
        } else if (Math.abs(container.scrollTop - lastTarget.current) > 8 && Math.abs(target - lastTarget.current) <= 1) {
          // пользователь отскроллил во время паузы — плавно возвращаемся
          springScrollTo(lastTarget.current);
        }
      }
    });
    return () => {
      stop();
      cancelScroll();
    };
  }, [lines, hasDots, lineEnds, panelHidden]);

  const onLineClick = (line: LyricsLine) => {
    const st = useApp.getState();
    const back = st.lyricsOffset + st.ui.lookaheadMs / 1000;
    seek(Math.max(0, line.time - back));
  };

  return (
    <div ref={containerRef} className="lyr-scroll flex-1 min-h-0" data-lyr-anim={anim} onWheel={onWheel}>
      {/* асимметричные паддинги (как в Apple Music): сверху небольшое поле, снизу большой
          «хвост», чтобы последние строки могли подняться к середине панели;
          safe center: при коротком тексте строки по центру, при длинном — обычный старт + автоскролл */}
      <div
        className={`flex flex-col [justify-content:safe_center] ${
          centered ? "lyr-center items-center px-[3%]" : "pr-[7%]"
        } ${
          variant === "fullscreen" ? "gap-5 pt-[22vh] pb-[42vh]" : "gap-3.5 pt-10 pb-[30vh]"
        }`}
      >
        {lines.map((line, i) => (
          <div key={`${i}-${line.time}`}>
            <div
              ref={(el) => {
                lineEls.current[i] = el;
              }}
              className={`lyr-line ${variant === "fullscreen" ? "lyr-xl" : "lyr-panel"} text-white font-extrabold leading-tight`}
              data-active={i === 0 ? "1" : "0"}
              role="button" tabIndex={0} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();onLineClick(line)}}}
              onClick={() => onLineClick(line)}
            >
              {line.words.length > 0
                ? line.words.map((w, wi) => (
                    <span
                      key={wi}
                      ref={(el) => {
                        if (!wordEls.current[i]) wordEls.current[i] = [];
                        wordEls.current[i]![wi] = el;
                      }}
                      className="lyr-word mr-[0.28em]"
                    >
                      {w.word}
                    </span>
                  ))
                : line.text || "\u00A0"}
            </div>
            {translations.get(i) && (
              <div className="lyr-translate" onClick={() => onLineClick(line)}>
                {translations.get(i)}
              </div>
            )}
            {hasDots[i] && (
              <div className="lyr-dots" style={{ marginTop: variant === "fullscreen" ? 6 : 2 }}>
                {[0, 1, 2].map((d) => (
                  <span
                    key={d}
                    ref={(el) => {
                      if (!el) return;
                      if (!dotsEls.current[i]) dotsEls.current[i] = [null, null, null];
                      dotsEls.current[i]![d] = el;
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------- режимы «Кино» и «Минимал» ----------

/**
 * Кино: одна огромная активная строка по центру с анимацией смены.
 * Минимал: 3 строки (прошлая / активная / следующая). Перерисовка только при
 * смене строки, покраска слов активной строки — каждый кадр через refs.
 */
export function KinoLyrics({ mode }: { mode: "kino" | "minimal" }) {
  const lyrics = useApp((s) => s.lyrics);
  const seek = useApp((s) => s.seek);
  const translateOn = useApp((s) => s.ui.translateOn);
  const lines = useMemo(
    () => (lyrics && (lyrics.kind === "synced" || lyrics.kind === "estimated") ? lyrics.lines : []),
    [lyrics],
  );
  const [idx, setIdx] = useState(0);
  const wordEls = useRef<(HTMLSpanElement | null)[]>([]);
  const idxRef = useRef(0);
  const anim = useApp((s) => s.ui.lyricsAnim);
  const translations = useTranslations(lines, translateOn);

  useEffect(() => {
    idxRef.current = 0;
    setIdx(0);
  }, [lines]);

  useEffect(() => {
    if (!lines.length) return;
    return lyricClock(()=>{
      const st=useApp.getState();
      const t=lyricTime();
      const cur=Math.max(0,lineIndex(lines,t));
      if (cur !== idxRef.current) {
        idxRef.current = cur;
        setIdx(cur);
        return;
      }
      // покраска слов активной строки
      const line = lines[cur];
      const words = wordEls.current;
      if (line && words.length) {
        for (let wi = 0; wi < line.words.length; wi++) {
          const w = line.words[wi];
          const span = words[wi];
          if (!w) continue;
          const an = st.ui.lyricsAnim;
          if (t >= w.end) paintWord(span, "done", 0, an);
          else if (t >= w.start) paintWord(span, "active", (t - w.start) / Math.max(0.001, w.end - w.start), an);
          else paintWord(span, "future", 0, an);
        }
      }
    });
  }, [lines, idx]);

  if (!lines.length) return null;

  const onSeek = (line: LyricsLine) => {
    const st = useApp.getState();
    seek(Math.max(0, line.time - st.lyricsOffset - st.ui.lookaheadMs / 1000));
  };

  const active = lines[idx];
  const prev = idx > 0 ? lines[idx - 1] : null;
  const next = idx + 1 < lines.length ? lines[idx + 1] : null;
  const fontSize = mode === "kino" ? "clamp(30px, 6.4vh, 76px)" : "clamp(20px, 3.6vh, 42px)";

  const renderWords = (line: LyricsLine, dim = false) =>
    line.words.length > 0 ? (
      line.words.map((w, wi) => (
        <span
          key={wi}
          ref={
            dim
              ? undefined
              : (el) => {
                  wordEls.current[wi] = el;
                }
          }
          className={`lyr-word mr-[0.28em] ${dim ? "text-white/35" : ""}`}
          style={dim ? { WebkitTextFillColor: "unset", backgroundImage: "none" } : undefined}
        >
          {w.word}
        </span>
      ))
    ) : (
      line.text || "\u00A0"
    );

  if (mode === "kino") {
    return (
      <div className="flex-1 min-h-0 flex flex-col items-center justify-center px-[8vw]" data-lyr-anim={anim}>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={`${idx}-${active?.time ?? 0}`}
            className="lyr-line text-white font-extrabold leading-tight text-center cursor-pointer select-none"
            style={{ fontSize, textShadow: "0 6px 40px rgba(0,0,0,0.55)" }}
            initial={{ opacity: 0, y: 44, filter: "blur(16px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: -34, filter: "blur(14px)" }}
            transition={{ type: "spring", stiffness: 210, damping: 26 }}
            onClick={() => active && onSeek(active)}
          >
            {active ? renderWords(active) : "\u00A0"}
          </motion.div>
        </AnimatePresence>
        {translations.get(idx) && (
          <motion.div
            key={`tr-${idx}`}
            className="text-white/45 font-bold text-center select-none"
            style={{ fontSize: "clamp(13px, 2.1vh, 24px)" }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.12 }}
          >
            {translations.get(idx)}
          </motion.div>
        )}
      </div>
    );
  }

  return (
    <div
      className="flex-1 min-h-0 flex flex-col items-center justify-center gap-[2.2vh] px-[8vw] text-center"
      data-lyr-anim={anim}
    >
      <motion.div
        className="text-white/35 font-bold leading-snug cursor-pointer select-none line-clamp-2"
        style={{ fontSize: "clamp(15px, 2.6vh, 30px)" }}
        key={`p-${idx}`}
        onClick={() => prev && onSeek(prev)}
      >
        {prev ? prev.text || "\u00A0" : "\u00A0"}
      </motion.div>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={`${idx}-${active?.time ?? 0}`}
          className="lyr-line text-white font-extrabold leading-snug select-none"
          style={{ fontSize }}
          initial={{ opacity: 0, scale: 0.96, filter: "blur(10px)" }}
          animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
          exit={{ opacity: 0, scale: 0.98, filter: "blur(10px)" }}
          transition={{ type: "spring", stiffness: 240, damping: 28 }}
          onClick={() => active && onSeek(active)}
        >
          {active ? renderWords(active) : "\u00A0"}
        </motion.div>
      </AnimatePresence>
      <motion.div
        className="text-white/30 font-bold leading-snug select-none line-clamp-2"
        style={{ fontSize: "clamp(15px, 2.6vh, 30px)" }}
        key={`n-${idx}`}
        onClick={() => next && onSeek(next)}
      >
        {next ? next.text || "\u00A0" : "\u00A0"}
      </motion.div>
    </div>
  );
}

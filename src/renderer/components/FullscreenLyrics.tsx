// Полноэкранный режим: фон настраивается (ui.fsBg) — «Кровавый» (по умолчанию, фирменный
// красный независимо от обложки), «Под обложку» (цвета из палитры обложки) и «Чёрный»
// (чистый фон без пятен). Пятна-меш и зерно/виньетка отключаются по ui.fsBlobs / ui.fsGrain.
// Слева крупная квадратная обложка со свечением цвета палитры и отражением, справа текст.
// Фон — анимированный градиент-меш из 2-3 пятен (только transform-анимации — без нагрузки
// на композитор). Режимы текста: Караоке / Кино / Минимал (запоминаются).
// Управление прячется через 3с без движения мыши с fade; курсор тоже.
import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../store";
import { formatTime } from "../lib/format";
import { BRAND_RED } from "../lib/paletteColor";
import { Cover } from "./Cover";
import { Captions, ChevronRight, Sparkles } from "lucide-react";
import { SCENES } from "../lib/scenes";
import { MomentButton } from "./PlayerBar";
import { LikeButton } from "./LikeButton";
import { GlassLens } from "./GlassLens";
import { KinoLyrics, SyncedLyrics } from "./SyncedLyrics";
import { LyricsTools } from "./LyricsTools";
import { ProgressBar } from "./ProgressBar";
import { Visualizer } from "./Visualizer";
import { CollapseIcon, EditIcon, NextIcon, PauseIcon, PlayIcon, PrevIcon, Spinner } from "./Icons";

const spring = { type: "spring" as const, stiffness: 260, damping: 30 };
const HIDE_AFTER_MS = 3000;

export function FullscreenLyrics() {
  const current = useApp((s) => s.current);
  const lyrics = useApp((s) => s.lyrics);
  const loading = useApp((s) => s.lyricsLoading);
  const palette = useApp((s) => s.palette);
  const playing = useApp((s) => s.playing);
  const buffering = useApp((s) => s.buffering);
  const mode = useApp((s) => s.ui.lyricsMode);
  const openCustom = useApp((s) => s.openCustomModal);
  const openTapSync = useApp((s) => s.openTapSync);
  const openPicker = useApp((s) => s.openLyricsPicker);
  const store = useApp.getState;

  const [controlsVisible, setControlsVisible] = useState(true);
  const [focusOn, setFocusOn] = useState(false);
  /** окошко настроек открыто — управление не прячется, пока с ним работают */
  const menuOpenRef = useRef(false);
  const bumpRef = useRef<() => void>(() => undefined);
  const onMenuOpen = useCallback((open: boolean) => {
    const was = menuOpenRef.current;
    menuOpenRef.current = open;
    // после закрытия окошка отсчёт 3 секунд начинается заново (но не при размонтировании шапки)
    if (was && !open) bumpRef.current();
  }, []);
  /** обложка и название — только по кнопке, сами больше не исчезают */
  const [mediaOn, setMediaOn] = useState(true);
  const [showText,setShowText]=useState(true);
  const ultra=useApp(s=>s.ui.profile==="ultra");
  const reduced=useApp(s=>s.ui.reduceMotion||s.ui.profile==="ultra");
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  // автоскрытие управления: 3с без движения мыши; при паузе не скрываем
  useEffect(() => {
    const bump = () => {
      setControlsVisible(true);
      if (hideTimer.current) clearTimeout(hideTimer.current);
      hideTimer.current = setTimeout(() => {
        if (useApp.getState().playing && !menuOpenRef.current) setControlsVisible(false);
      }, HIDE_AFTER_MS);
    };
    bumpRef.current = bump;
    bump();
    const el = rootRef.current;
    el?.addEventListener("mousemove", bump);
    el?.addEventListener("focusin",bump);
    window.addEventListener("keydown",bump);
    el?.addEventListener("mousedown", bump);
    return () => {
      el?.removeEventListener("mousemove", bump);
      el?.removeEventListener("focusin",bump);
      window.removeEventListener("keydown",bump);
      el?.removeEventListener("mousedown", bump);
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, []);

  // при паузе управление всегда видно
  useEffect(() => {
    if (!playing) setControlsVisible(true);
    else bumpRef.current();
  }, [playing]);

  const hasTimings = lyrics?.kind === "synced" || lyrics?.kind === "estimated";
  const visualizerOn = useApp((s) => s.ui.visualizer);
  const vizScene = useApp((s) => s.ui.vizScene);
  const vizIntensity = useApp((s) => s.ui.vizIntensity);
  const fsBg = useApp((s) => s.ui.fsBg);
  const fsBlobs = useApp((s) => s.ui.fsBlobs);
  const fsGrain = useApp((s) => s.ui.fsGrain);

  /**
   * Эффективная палитра полноэкранного режима: «blood» — фирменный кроваво-красный
   * независимо от обложки (как на скрине), «cover» — цвета обложки, «black» — фон
   * чисто чёрный (акцент для кнопок/визуализатора остаётся от обложки/темы).
   */
  const eff = useMemo(() => {
    if (fsBg === "blood") return { ...BRAND_RED, dark: "rgb(12, 2, 5)" };
    if (fsBg === "black") return { ...palette, dark: "rgb(0, 0, 0)" };
    return palette;
  }, [fsBg, palette]);
  // пятна рисуются по настройке; в «Чёрном» их нет вообще (чистый фон)
  const blobsOn = fsBlobs && fsBg !== "black" && !ultra;
  const currentScene=SCENES.findIndex(s=>s.key===vizScene);
  const lyricsVisible=showText||!visualizerOn||ultra;
  const coverVisible=mediaOn&&!focusOn&&lyricsVisible;
  const cycleScene=()=>store().setUi({visualizer:true,vizScene:SCENES[visualizerOn?(currentScene+1)%SCENES.length:Math.max(0,currentScene)].key});

  return (
    <motion.div
      ref={rootRef}
      data-fs-root data-art-only={!lyricsVisible} data-scene={vizScene} data-playing={playing}
      className="fixed inset-0 z-50 overflow-hidden flex flex-col"
      style={{ cursor: controlsVisible ? "default" : "none" }}
      initial={{ opacity: 0, scale: reduced?1:.987 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: reduced?1:.99 }}
      transition={spring}
    >
      {/* фон: чёрный + анимированный меш из цветов (пятна плывут transform-ом);
          цвет фона и пятна зависят от ui.fsBg («Кровавый» / «Под обложку» / «Чёрный») */}
      <div className="absolute inset-0" style={{ background: eff.dark }} />
      {blobsOn && (
        <>
          <div
            className="fs-blob absolute rounded-full"
            style={{
              width: 760,
              height: 640,
              left: "-6%",
              top: "-10%",
              background: `radial-gradient(circle 360px at center, ${eff.accent} 0%, transparent 100%)`,
              opacity: "calc(0.3 + var(--oc-beat, 0) * 0.35)",
              animation: "fsBlobA 26s ease-in-out infinite alternate",
              transition: "background 1.2s ease",
            }}
          />
          <div
            className="fs-blob absolute rounded-full"
            style={{
              width: 640,
              height: 560,
              right: "-8%",
              bottom: "-14%",
              background: `radial-gradient(circle 300px at center, ${eff.accent2} 0%, transparent 100%)`,
              opacity: "calc(0.22 + var(--oc-beat, 0) * 0.35)",
              animation: "fsBlobB 32s ease-in-out infinite alternate",
              transition: "background 1.2s ease",
            }}
          />
          <div
            className="fs-blob absolute rounded-full"
            style={{
              width: 520,
              height: 520,
              left: "38%",
              bottom: "-24%",
              background: `radial-gradient(circle 260px at center, ${eff.mid} 0%, transparent 100%)`,
              opacity: "calc(0.36 + var(--oc-beat, 0) * 0.4)",
              animation: "fsBlobC 38s ease-in-out infinite alternate",
              transition: "background 1.2s ease",
            }}
          />
        </>
      )}
      {/* визуализатор в цветах фона/обложки (пульс и частицы в такт музыке) */}
      {visualizerOn && !ultra && (
        <div className="absolute inset-0 z-[5]">
          <Visualizer
            colors={[eff.accent, eff.accent2, eff.light]}
            scene={vizScene}
            intensity={vizIntensity}
            anchor={coverVisible ? "cover" : "center"}
          />
        </div>
      )}
      {/* зерно и виньетка — отключаются в настройках полноэкранного режима */}
      {fsGrain && <div className="fs-grain absolute inset-0 pointer-events-none" />}
      {fsGrain && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{ background: "radial-gradient(125% 125% at 50% 42%, transparent 52%, rgba(0,0,0,0.78) 100%)" }}
        />
      )}

      {/* верхняя строка: трек, бейджи, режим текста, сдвиг синхронизации, выход */}
      <AnimatePresence>
        {controlsVisible && (
          <motion.div
            key="fs-top"
            initial={{ opacity: 0, y: -14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -14 }}
            transition={{ duration: 0.25 }}
            className="oc-fs-head absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-4 px-7 pt-5"
          >
            <div className="flex items-center gap-3 min-w-0">
              {!ultra && <button className="oc-secondary oc-fs-scene" onClick={cycleScene} aria-label="Следующая сцена">
                <Sparkles size={16}/>{visualizerOn?SCENES[currentScene]?.label??"Сцена":"Эффекты"}<ChevronRight size={15}/>
              </button>}
              {visualizerOn && !ultra && <button className="oc-secondary" onClick={()=>setShowText(v=>!v)}
                aria-label="Только визуализатор" aria-pressed={!lyricsVisible}>
                <Captions size={17}/>{lyricsVisible?"Только сцена":"Вернуть текст"}
              </button>}
              {!coverVisible && <div className="min-w-0 max-w-[34vw]">
                <div className="font-semibold text-[14px] truncate">{current?.title}</div>
                <div className="text-[12px] text-white/60 truncate">{current?.user.username}</div>
              </div>}
            </div>
            <div className="flex items-center justify-end gap-2">
              <LyricsTools fs={{focusOn,setFocusOn,mediaOn,setMediaOn}} onOpenChange={onMenuOpen}/>
              <motion.button
                type="button"
                className="btn-icon"
                aria-label="Выйти из полноэкранного текста (Esc)"
                whileTap={{ scale: 0.9 }}
                onClick={() => store().setFullscreen(false)}
              >
                <CollapseIcon size={17} />
              </motion.button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* тело: слева обложка с отражением, справа текст */}
      {lyricsVisible && <div className="oc-fs-body absolute top-[9vh] bottom-[11vh] inset-x-0 z-10 min-h-0 flex gap-7 px-7 py-4">
        {/* левая колонка (в режиме «Фокус» скрыта; прячется только по кнопке — сама больше не исчезает) */}
        <AnimatePresence>
          {coverVisible && (
            <motion.div
              key="fs-left"
              initial={{ opacity: 0, x: -30 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -30 }}
              transition={{ duration: 0.35 }}
              className="w-[min(34vw,380px)] shrink-0 flex flex-col items-center justify-center gap-5"
            >
              <div
                className="relative w-full max-w-full flex items-center justify-center"
                style={{ transform: "scale(calc(1 + var(--oc-beat, 0) * 0.04))", willChange: "transform" }}
              >
                {/* свечение цвета фона позади */}
                <div
                  className="absolute w-[110%] h-[110%] rounded-full pointer-events-none"
                  style={{
                    background: `radial-gradient(circle 55% at center, ${eff.accent} 0%, transparent 100%)`,
                    opacity: "calc(0.34 + var(--oc-beat, 0) * 0.5)",
                    filter: "blur(38px)",
                    transition: "background 1.2s ease",
                  }}
                />
                <Cover
                  url={current?.artwork_url}
                  id={current?.id ?? null}
                  className="aspect-square rounded-3xl"
                  style={{
                    width: "min(100%, 340px, 38vh)",
                    boxShadow: "0 30px 90px -18px rgba(var(--oc-accent-rgb, 225, 6, 19), 0.55)",
                  }}
                  shrinkOnPause
                />
                {/* «отражение» — мягкий градиент вниз */}
                <div
                  className="absolute -bottom-8 left-1/2 -translate-x-1/2 w-[86%] h-8 rounded-full pointer-events-none"
                  style={{
                    background: `radial-gradient(ellipse at center, rgba(var(--oc-accent-rgb, 225, 6, 19), 0.5) 0%, transparent 75%)`,
                    filter: "blur(14px)",
                  }}
                />
              </div>
              <div className="text-center px-2 max-w-full">
                <div className="text-[15px] font-extrabold truncate max-w-full" aria-label={current?.title}>
                  {current?.title}
                </div>
                <div className="text-[12.5px] text-white/50 truncate max-w-full mt-0.5">{current?.user.username}</div>
                {lyrics?.matchedTitle && lyrics.cover && (
                  <div className="text-[11px] text-white/35 mt-1.5">текст оригинала: {lyrics.matchedTitle}</div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* текст */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col">
          {lyrics && hasTimings ? (
            mode === "karaoke" ? (
              <SyncedLyrics variant="fullscreen" />
            ) : (
              <KinoLyrics mode={mode} />
            )
          ) : loading ? (
            <div className="flex-1 flex items-center justify-center gap-3 text-white/50">
              <Spinner />
              <span className="text-sm">Ищем текст…</span>
            </div>
          ) : lyrics?.kind === "plain" ? (
            <div className="flex-1 min-h-0 overflow-y-auto px-[4vw] py-[6vh] thin-scroll">
              <div className="flex flex-col gap-4">
                {lyrics.lines.map((line, i) => (
                  <p
                    key={i}
                    className="text-white/80 font-bold leading-snug"
                    style={{ fontSize: "clamp(22px, 3.8vh, 42px)" }}
                  >
                    {line.text || "\u00A0"}
                  </p>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center gap-4 text-center px-8">
              <div className="text-[15px] text-white/50 max-w-[420px] leading-relaxed">
                Текста для этого трека не нашлось. Можно выбрать похожий вариант, вставить свой текст или LRC — он
                сохранится и будет приоритетным.
              </div>
              <div className="flex flex-wrap justify-center items-center gap-2.5">
                <button
                  className="px-5 py-2.5 rounded-xl text-[13px] font-bold text-white transition flex items-center gap-2"
                  style={{ background: "linear-gradient(135deg, rgb(var(--oc-accent-rgb, 225, 6, 19)), color-mix(in srgb, rgb(var(--oc-accent-rgb, 225, 6, 19)) 70%, #000))" }}
                  onClick={openPicker}
                >
                  Выбрать текст
                </button>
                <button
                  className="px-4 py-2.5 rounded-xl text-[13px] font-bold text-white/80 bg-white/[0.06] border border-white/[0.12] hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.22)] hover:border-[rgba(var(--oc-accent-rgb,225,6,19),0.45)] transition flex items-center gap-2"
                  onClick={openCustom}
                >
                  <EditIcon size={15} />
                  Свой текст/LRC
                </button>
                <button
                  className="px-4 py-2.5 rounded-xl text-[13px] font-bold text-white/80 bg-white/[0.06] border border-white/[0.12] hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.22)] hover:border-[rgba(var(--oc-accent-rgb,225,6,19),0.45)] transition"
                  onClick={openTapSync}
                >
                  Создать тайминги вручную
                </button>
              </div>
            </div>
          )}
        </div>
      </div>}

      {/* мини-управление внизу */}
      <AnimatePresence>
        {controlsVisible && (
          <motion.div
            key="fs-bottom"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.25 }}
            className="oc-fs-controls absolute z-20 flex items-center gap-4"
          >
            <GlassLens radius={34}/>
            <div className="flex items-center gap-1.5 shrink-0">
              <motion.button
                type="button"
                className="btn-ctl"
                aria-label="Предыдущий"
                whileTap={{ scale: 0.9 }}
                onClick={() => store().prev()}
              >
                <PrevIcon size={21} />
              </motion.button>
              <motion.button
                type="button"
                className="w-11 h-11 rounded-full flex items-center justify-center text-white"
                style={{
                  background: `linear-gradient(135deg, ${eff.accent}, ${eff.mid})`,
                  boxShadow: `0 6px 24px rgba(var(--oc-accent-rgb, 225, 6, 19), 0.5)`,
                  transition: "background 1.2s ease",
                }}
                aria-label={playing||buffering ? "Пауза" : "Играть"}
                whileTap={{ scale: 0.9 }}
                whileHover={{ scale: 1.06 }}
                transition={{ type: "spring", stiffness: 480, damping: 20 }}
                onClick={() => store().togglePlay()}
              >
                {buffering && !playing ? (
                  <span className="w-5 h-5 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                ) : playing ? (
                  <PauseIcon size={20} />
                ) : (
                  <PlayIcon size={20} className="translate-x-[2px]" />
                )}
              </motion.button>
              <motion.button
                type="button"
                className="btn-ctl"
                aria-label="Следующий"
                whileTap={{ scale: 0.9 }}
                onClick={() => store().next()}
              >
                <NextIcon size={21} />
              </motion.button>
            </div>

            <div className="flex-1 flex items-center gap-3">
              <FsProgressRow />
            </div>
            <MomentButton/>
            {current&&<LikeButton track={current} size={19}/>}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

/**
 * Листовой блок прогресса полноэкранного режима: единственный подписчик на позицию
 * (обновляется ~4 раза/с). Весь полноэкранный слой (обложка, пятна фона, текст)
 * больше не перерисовывается на каждый тик timeupdate — меньше CPU/GPU.
 */
function FsProgressRow() {
  const position = useApp((s) => s.position);
  const duration = useApp((s) => s.duration);
  const current = useApp((s) => s.current);
  const dur = duration || (current ? current.duration / 1000 : 0);
  return (
    <>
      <span className="text-[11px] text-white/50 w-10 text-right tabular-nums">{formatTime(position)}</span>
      <ProgressBar position={position} duration={dur} onSeek={(t) => useApp.getState().seek(t)} className="flex-1" />
      <span className="text-[11px] text-white/50 w-10 tabular-nums">{formatTime(dur)}</span>
    </>
  );
}

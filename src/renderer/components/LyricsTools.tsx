// Кнопка «Настройки текста» слева в шапке: открывает маленькое окошко, в котором собраны
// сдвиг синхронизации (±0.1/±0.5 + сброс), стиль анимации текста и действия
// («Не тот текст?», тайминги вручную, свой текст/LRC). Окошко рисуется через портал
// с fixed-позицией, чтобы его не обрезали overflow-hidden панелей и полноэкранный режим.
import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useApp } from "../store";
import { FxPanel } from "./FxPanel";
import { DownloadIcon, EditIcon, EyeIcon, EyeOffIcon, LangIcon, ListPlusIcon, LyricsToolsIcon, SlidersIcon, TimerIcon, UndoIcon } from "./Icons";
import type { UiSettings } from "../../shared/types";

const POP_W = 318;
const POP_W_FS = 344;
const GAP = 10;

const ANIMS: { key: UiSettings["lyricsAnim"]; label: string; hint: string }[] = [
  { key: "smooth", label: "Плавная", hint: "Мягкая заливка волной по строке" },
  { key: "wave", label: "Волна", hint: "Слова пружинят, пока по ним идёт заливка" },
  { key: "neon", label: "Неон", hint: "Яркое многослойное свечение" },
  { key: "pulse", label: "Пульс", hint: "Активная строка мягко дышит" },
  { key: "focus", label: "Фокус", hint: "Сильное размытие вокруг, строка выезжает из фокуса" },
];

const MODES: { key: UiSettings["lyricsMode"]; label: string }[] = [
  { key: "karaoke", label: "Караоке" },
  { key: "kino", label: "Кино" },
  { key: "minimal", label: "Минимал" },
];

const SCENES: { key: UiSettings["vizScene"]; label: string; hint: string }[] = [
  { key: "aurora", label: "Аврора", hint: "Северное сияние плывёт и дышит от баса" },
  { key: "bokeh", label: "Боке", hint: "Мягкие огни ночного города" },
  { key: "stars", label: "Космос", hint: "Полёт сквозь звёзды, рывок на каждый удар" },
  { key: "rings", label: "Кольцо", hint: "Спектр вокруг обложки и волны от баса" },
  { key: "embers", label: "Искры", hint: "Светлячки поднимаются в такт музыке" },
  { key: "rays", label: "Лучи", hint: "Световые лучи и пылинки в них" },
];

/** Фон полноэкранного режима. */
const FS_BGS: { key: UiSettings["fsBg"]; label: string; hint: string }[] = [
  { key: "blood", label: "Кровавый", hint: "Фирменный кроваво-красный, как по умолчанию" },
  { key: "cover", label: "Обложка", hint: "Цвета фона берутся из обложки трека" },
  { key: "black", label: "Чёрный", hint: "Чистый чёрный фон, без пятен" },
];

/** Что добавляется в окошко в полноэкранном режиме (всё, что раньше было кнопками сверху). */
export interface FsControls {
  focusOn: boolean;
  setFocusOn: (v: boolean) => void;
  mediaOn: boolean;
  setMediaOn: (v: boolean) => void;
}

/** Подписи внешних источников текстов (для строки-инфо и списка кандидатов). */
const SOURCE_LABEL: Record<string, string> = {
  lrclib: "LRCLIB",
  qq: "QQ Music",
  netease: "NetEase",
  genius: "Genius",
};

/** Короткая строка о тексте: откуда он и какой точности (раньше это были плашки в шапке). */
function useInfoLine(): string {
  const lyrics = useApp((s) => s.lyrics);
  if (!lyrics) return "";
  const parts: string[] = [];
  const src = lyrics.source;
  if (src === "custom") parts.push("свой текст");
  else if (src === "pick") parts.push("выбран вручную");
  else if (src === "cache")
    parts.push(`из кэша${lyrics.origin ? ` · ${SOURCE_LABEL[lyrics.origin] ?? lyrics.origin}` : ""}`);
  else if (src && SOURCE_LABEL[src]) parts.push(SOURCE_LABEL[src]);
  if (lyrics.kind === "synced") parts.push("синхронно");
  else if (lyrics.kind === "estimated") parts.push("примерные тайминги");
  else if (lyrics.kind === "plain") parts.push("без тайминга");
  if (lyrics.cover) parts.push("оригинал (кавер)");
  return parts.join(" · ");
}

export function LyricsTools({
  fs,
  onOpenChange,
}: {
  fs?: FsControls;
  /** сообщает, открыто ли окошко (полноэкранный режим не прячет управление, пока оно открыто) */
  onOpenChange?: (open: boolean) => void;
} = {}) {
  const [open, setOpen] = useState(false);
  const [fxOpen, setFxOpen] = useState(false);
  const popW = fs ? POP_W_FS : POP_W;
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 12, top: 60 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  const lyrics = useApp((s) => s.lyrics);
  const offset = useApp((s) => s.lyricsOffset);
  const shift = useApp((s) => s.shiftLyrics);
  const reset = useApp((s) => s.resetLyricsShift);
  const anim = useApp((s) => s.ui.lyricsAnim);
  const setUi = useApp((s) => s.setUi);
  const mode = useApp((s) => s.ui.lyricsMode);
  const visualizerOn = useApp((s) => s.ui.visualizer);
  const scene = useApp((s) => s.ui.vizScene);
  const intensity = useApp((s) => s.ui.vizIntensity);
  const translateOn = useApp((s) => s.ui.translateOn);
  const fsBg = useApp((s) => s.ui.fsBg);
  const fsBlobs = useApp((s) => s.ui.fsBlobs);
  const fsGrain = useApp((s) => s.ui.fsGrain);
  const fx = useApp((s) => s.ui.fx);
  const openPicker = useApp((s) => s.openLyricsPicker);
  const openTapSync = useApp((s) => s.openTapSync);
  const openCustom = useApp((s) => s.openCustomModal);
  const openLrcEditor = useApp((s) => s.openLrcEditor);
  const info = useInfoLine();
  const hasTimings = lyrics?.kind === "synced" || lyrics?.kind === "estimated";

  const place = useCallback(() => {
    const r = btnRef.current?.getBoundingClientRect();
    if (!r) return;
    const left = Math.max(12, Math.min(r.left, window.innerWidth - popW - 12));
    setPos({ left, top: r.bottom + GAP });
  }, [popW]);

  useEffect(() => {
    onOpenChange?.(open);
    return () => onOpenChange?.(false);
  }, [open, onOpenChange]);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (popRef.current?.contains(t) || btnRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", place);
    };
  }, [open, place]);

  const act = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };

  const stepBtn = "lyr-chip flex-1 min-w-0 tabular-nums";

  return (
    <div className="relative no-drag">
      <button
        ref={btnRef}
        type="button"
        className={`btn-icon ${open ? "is-on" : ""}`}
        title="Настройки текста: сдвиг, анимация, другой текст"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <LyricsToolsIcon size={19} />
      </button>

      {createPortal(
        <AnimatePresence>
          {open && (
            <motion.div
              key="lyr-pop"
              ref={popRef}
              role="dialog"
              aria-label="Настройки текста"
              className={`lyr-pop no-drag ${fs ? "thin-scroll" : ""}`}
              style={{
                position: "fixed",
                left: pos.left,
                top: pos.top,
                zIndex: 90,
                transformOrigin: "top left",
                ...(fs ? { width: popW, maxHeight: `calc(100vh - ${pos.top + 16}px)`, overflowY: "auto" as const } : null),
              }}
              initial={{ opacity: 0, y: -8, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.96 }}
              transition={{ type: "spring", stiffness: 520, damping: 34 }}
            >
              {info && <div className="text-[11.5px] text-white/40 font-semibold mb-3 px-0.5 truncate">{info}</div>}

              {fs && (
                <>
                  <div className="lyr-pop-title">Режим текста</div>
                  <div className="grid grid-cols-3 gap-1.5 mb-3.5">
                    {MODES.map((m) => (
                      <button
                        key={m.key}
                        type="button"
                        className={`lyr-chip ${mode === m.key ? "is-on" : ""}`}
                        onClick={() => setUi({ lyricsMode: m.key })}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center justify-between mb-2">
                    <div className="lyr-pop-title !mb-0">Атмосфера</div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={visualizerOn}
                      className={`lyr-switch ${visualizerOn ? "is-on" : ""}`}
                      title="Включить или выключить визуальные эффекты"
                      onClick={() => setUi({ visualizer: !visualizerOn })}
                    >
                      <span />
                    </button>
                  </div>
                  <div className={`grid grid-cols-3 gap-1.5 mb-1.5 transition-opacity ${visualizerOn ? "" : "opacity-45"}`}>
                    {SCENES.map((sc) => (
                      <button
                        key={sc.key}
                        type="button"
                        title={sc.hint}
                        className={`lyr-chip ${visualizerOn && scene === sc.key ? "is-on" : ""}`}
                        onClick={() => setUi({ vizScene: sc.key, visualizer: true })}
                      >
                        {sc.label}
                      </button>
                    ))}
                  </div>
                  <div className="text-[11px] text-white/35 px-0.5 mb-2.5 min-h-[14px]">
                    {SCENES.find((x) => x.key === scene)?.hint}
                  </div>
                  <div className={`flex items-center gap-3 px-0.5 mb-3.5 ${visualizerOn ? "" : "opacity-45 pointer-events-none"}`}>
                    <span className="text-[11.5px] text-white/55 font-bold shrink-0">Сила</span>
                    <input
                      type="range"
                      className="range flex-1"
                      style={{ ["--fill" as string]: `${((intensity - 0.4) / 1.2) * 100}%` }}
                      min={0.4}
                      max={1.6}
                      step={0.05}
                      value={intensity}
                      onChange={(e) => setUi({ vizIntensity: Number(e.target.value) })}
                    />
                    <span className="text-[11.5px] text-white/80 tabular-nums w-9 text-right">{Math.round(intensity * 100)}%</span>
                  </div>

                  <div className="lyr-pop-title">Фон</div>
                  <div className="grid grid-cols-3 gap-1.5 mb-1.5">
                    {FS_BGS.map((b) => (
                      <button
                        key={b.key}
                        type="button"
                        title={b.hint}
                        className={`lyr-chip ${fsBg === b.key ? "is-on" : ""}`}
                        onClick={() => setUi({ fsBg: b.key })}
                      >
                        {b.label}
                      </button>
                    ))}
                  </div>
                  <div className="text-[11px] text-white/35 px-0.5 mb-1.5 min-h-[14px]">{FS_BGS.find((b) => b.key === fsBg)?.hint}</div>
                  <div className="grid grid-cols-2 gap-1.5 mb-3.5">
                    <button
                      type="button"
                      title="Анимированные пятна цвета фона (в «Чёрном» не показываются)"
                      className={`lyr-chip ${fsBlobs && fsBg !== "black" ? "is-on" : ""}`}
                      onClick={() => setUi({ fsBlobs: !fsBlobs })}
                    >
                      Пятна
                    </button>
                    <button
                      type="button"
                      title="Зерно и виньетка поверх фона"
                      className={`lyr-chip ${fsGrain ? "is-on" : ""}`}
                      onClick={() => setUi({ fsGrain: !fsGrain })}
                    >
                      Зерно
                    </button>
                  </div>

                  <div className="lyr-pop-title">Показ</div>
                  <div className="grid grid-cols-3 gap-1.5 mb-3.5">
                    <button
                      type="button"
                      title="Показывать перевод строк (второй строкой мелким шрифтом)"
                      className={`lyr-chip flex items-center justify-center gap-1.5 ${translateOn ? "is-on" : ""}`}
                      onClick={() => setUi({ translateOn: !translateOn })}
                    >
                      <LangIcon size={14} />
                      Перевод
                    </button>
                    <button
                      type="button"
                      title="Режим «Фокус»: скрыть всё, кроме текста и мини-управления"
                      className={`lyr-chip ${fs.focusOn ? "is-on" : ""}`}
                      onClick={() => fs.setFocusOn(!fs.focusOn)}
                    >
                      Фокус
                    </button>
                    <button
                      type="button"
                      title={fs.mediaOn ? "Скрыть обложку и название" : "Показать обложку и название"}
                      className={`lyr-chip flex items-center justify-center gap-1.5 ${fs.mediaOn ? "" : "is-on"}`}
                      onClick={() => fs.setMediaOn(!fs.mediaOn)}
                    >
                      {fs.mediaOn ? <EyeIcon size={14} /> : <EyeOffIcon size={14} />}
                      Обложка
                    </button>
                  </div>

                  <button
                    type="button"
                    className="lyr-row !px-2 mb-1"
                    aria-expanded={fxOpen}
                    onClick={() => setFxOpen((v) => !v)}
                  >
                    <span className="lyr-row-ic">
                      <SlidersIcon size={16} />
                    </span>
                    <span className="flex-1">Эффекты звука</span>
                    <span className={`text-[11px] font-bold ${fx.on ? "text-[rgb(var(--oc-accent-rgb,225,6,19))]" : "text-white/35"}`}>
                      {fx.on ? "вкл" : "выкл"}
                    </span>
                  </button>
                  <AnimatePresence initial={false}>
                    {fxOpen && (
                      <motion.div
                        key="fx-acc"
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.22 }}
                        className="overflow-hidden"
                      >
                        <div className="px-1 pt-2 pb-1">
                          <FxPanel embedded />
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                  <div className="h-px bg-white/[0.08] my-3" />
                </>
              )}

              {hasTimings && (
                <>
                  <div className="lyr-pop-title">Синхронизация</div>
                  <div className="flex items-center gap-1.5 mb-1">
                    <button type="button" className={stepBtn} title="Текст спешит — подвинуть назад" onClick={() => shift(-0.5)}>
                      −0.5с
                    </button>
                    <button type="button" className={stepBtn} title="Текст спешит — подвинуть назад" onClick={() => shift(-0.1)}>
                      −0.1с
                    </button>
                    <button type="button" className={stepBtn} title="Текст отстаёт — подвинуть вперёд" onClick={() => shift(0.1)}>
                      +0.1с
                    </button>
                    <button type="button" className={stepBtn} title="Текст отстаёт — подвинуть вперёд" onClick={() => shift(0.5)}>
                      +0.5с
                    </button>
                  </div>
                  <div className="flex items-center justify-between px-1 mb-1 text-[12px]">
                    <span
                      className={`tabular-nums font-bold ${offset !== 0 ? "oc-offset-chip" : ""}`}
                      style={{
                        color: offset !== 0 ? "rgb(var(--oc-accent-rgb, 225, 6, 19))" : "rgba(255,255,255,0.45)",
                      }}
                    >
                      Сдвиг: {offset > 0 ? "+" : ""}
                      {offset.toFixed(1)} с
                    </span>
                    <button
                      type="button"
                      className="flex items-center gap-1 text-white/50 hover:text-white transition disabled:opacity-30"
                      disabled={offset === 0}
                      onClick={reset}
                    >
                      <UndoIcon size={13} />
                      Сбросить
                    </button>
                  </div>
                  <div className="text-[11px] text-white/35 px-0.5 mb-3.5">Отстаёт от голоса — жмите «+», спешит — «−». Горячие клавиши: [ и ].</div>
                </>
              )}

              <div className="lyr-pop-title">Анимация текста</div>
              <div className="grid grid-cols-3 gap-1.5 mb-1.5">
                {ANIMS.map((a) => (
                  <button
                    key={a.key}
                    type="button"
                    title={a.hint}
                    className={`lyr-chip ${anim === a.key ? "is-on" : ""}`}
                    onClick={() => setUi({ lyricsAnim: a.key })}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
              <div className="text-[11px] text-white/35 px-0.5 mb-3.5 min-h-[14px]">
                {ANIMS.find((a) => a.key === anim)?.hint}
              </div>

              <div className="lyr-pop-title">Текст</div>
              <div className="flex flex-col gap-0.5">
                <button type="button" className="lyr-row" onClick={act(openPicker)}>
                  <span className="lyr-row-ic">
                    <ListPlusIcon size={16} />
                  </span>
                  Не тот текст?
                </button>
                <button type="button" className="lyr-row" onClick={act(openTapSync)}>
                  <span className="lyr-row-ic">
                    <TimerIcon size={16} />
                  </span>
                  Создать тайминги вручную
                </button>
                <button type="button" className="lyr-row" onClick={act(openLrcEditor)}>
                  <span className="lyr-row-ic">
                    <DownloadIcon size={16} />
                  </span>
                  LRC-редактор (подгонка + экспорт)
                </button>
                <button type="button" className="lyr-row" onClick={act(openCustom)}>
                  <span className="lyr-row-ic">
                    <EditIcon size={16} />
                  </span>
                  Вставить свой текст / LRC
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  );
}

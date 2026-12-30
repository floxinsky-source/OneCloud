// Тап-синк редактор: создаёт LRC-тайминги вручную — нажимайте ПРОБЕЛ на начале
// каждой строки во время воспроизведения. Результат сохраняется как «свой текст»
// и становится приоритетным источником для этого трека.
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { engine } from "../audio/engine";
import { useApp } from "../store";
import { formatTime } from "../lib/format";
import { CheckIcon, CloseIcon, PauseIcon, PlayIcon, Spinner, TimerIcon, UndoIcon } from "./Icons";

function lrcStamp(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const rest = s - m * 60;
  return `[${String(m).padStart(2, "0")}:${rest.toFixed(2).padStart(5, "0")}]`;
}

type Phase = "text" | "tap";

export function TapSyncModal() {
  const open = useApp((s) => s.tapSyncOpen);
  const current = useApp((s) => s.current);
  const lyrics = useApp((s) => s.lyrics);
  const closeTapSync = useApp((s) => s.closeTapSync);
  const saveCustom = useApp((s) => s.saveCustom);
  // селекторы с гейтом: пока модалка закрыта, компонент не перерисовывается 4 раза в секунду
  const playing = useApp((s) => (s.tapSyncOpen ? s.playing : false));
  const position = useApp((s) => (s.tapSyncOpen ? s.position : 0));

  const [phase, setPhase] = useState<Phase>("text");
  const [text, setText] = useState("");
  const [times, setTimes] = useState<(number | null)[]>([]);
  const [cursor, setCursor] = useState(0);
  const [busy, setBusy] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const lastPositionRef = useRef(0);

  // при открытии: берём обычный текст (или строки синхронного как исходник) и сбрасываем тапы
  useEffect(() => {
    if (!open) return;
    const src =
      lyrics?.plain && lyrics.kind !== "synced"
        ? lyrics.plain
        : lyrics?.lines.length
          ? lyrics.lines.map((l) => l.text).join("\n")
          : "";
    const lines = src
      .split(/\r?\n/)
      .map((t) => t.trim())
      .filter((t) => t.length > 0 && !/^\[.*\]$/.test(t));
    setText(lines.join("\n"));
    setTimes(lines.map(() => null));
    setCursor(0);
    setPhase("text");
    setBusy(false);
    lastPositionRef.current = 0;
  }, [open, lyrics]);

  const lines = useMemo(() => text.split(/\r?\n/).filter((t) => t.trim().length > 0), [text]);

  // если текст отредактировали в фазе тапа — подстраиваем массив времён
  useEffect(() => {
    setTimes((prev) => {
      if (prev.length === lines.length) return prev;
      const next = lines.map((_, i) => prev[i] ?? null);
      return next;
    });
  }, [lines]);

  // ПРОБЕЛ в фазе тапа: ставим время текущей позиции на строку под курсором.
  // Backspace — отменяет последний тап (как обещает подсказка интерфейса).
  useEffect(() => {
    if (!open || phase !== "tap") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        e.preventDefault();
        e.stopPropagation();
        const idx = cursorRef.current;
        setTimes((prev) => {
          const next = [...prev];
          // heardTime: записываем позицию с поправкой на задержку аудио-графа —
          // иначе при включённых эффектах/визуализаторе все тайминги уезжают на десятки мс назад
          next[idx] = engine.heardTime;
          return next;
        });
        setCursor((c) => Math.min(c + 1, Math.max(lines.length - 1, 0)));
        return;
      }
      if (e.code === "Backspace" && !(e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        e.stopPropagation();
        setCursor((c) => Math.max(0, c - 1));
        setTimes((prev) => {
          const next = [...prev];
          const idx = Math.max(0, cursorRef.current - 1);
          next[idx] = null;
          return next;
        });
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, phase, lines.length]);

  // курсор в ref, чтобы обработчик пробела не пересоздавался на каждый тап
  const cursorRef = useRef(0);
  useEffect(() => {
    cursorRef.current = cursor;
  }, [cursor]);

  // автоскролл списка к текущей строке
  useEffect(() => {
    const el = listRef.current?.children[cursor] as HTMLElement | undefined;
    el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [cursor]);

  if (!current) return null;

  const undo = () => {
    setCursor((c) => Math.max(0, c - 1));
    setTimes((prev) => {
      const next = [...prev];
      const idx = Math.max(0, cursor - 1);
      next[idx] = null;
      return next;
    });
  };

  const clearAll = () => {
    setTimes(lines.map(() => null));
    setCursor(0);
  };

  const save = () => {
    const stamped = lines
      .map((text_, i) => (times[i] != null ? `${lrcStamp(times[i] as number)}${text_}` : null))
      .filter((x): x is string => x != null);
    if (!stamped.length) return;
    setBusy(true);
    void saveCustom(stamped.join("\n"))
      .then(() => closeTapSync())
      .finally(() => setBusy(false));
  };

  const done = times.filter((t) => t != null).length;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="tap-sync"
          role="dialog" aria-modal="true" aria-label="Тайминг текста" className="fixed inset-0 z-[60] flex items-center justify-center p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          <div className="absolute inset-0 bg-black/74" onClick={closeTapSync} />

          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 24 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 16 }}
            transition={{ type: "spring", stiffness: 320, damping: 28 }}
            className="glass glass-blur relative w-[min(720px,94vw)] h-[min(640px,88vh)] p-6 flex flex-col glow-ring"
          >
            {/* шапка */}
            <div className="flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-[rgba(var(--oc-accent-rgb,225,6,19),0.15)] border border-[rgba(var(--oc-accent-rgb,225,6,19),0.35)] flex items-center justify-center text-[rgb(var(--oc-accent-rgb,225,6,19))] shrink-0">
                  <TimerIcon size={17} />
                </span>
                <div className="min-w-0">
                  <div className="font-bold text-[15px]">Тайминги вручную (тап-синк)</div>
                  <div className="text-[12px] text-white/50 truncate">{current.title}</div>
                </div>
              </div>
              <button
                className="p-2 rounded-xl text-white/60 hover:text-white hover:bg-white/[0.08] transition"
                aria-label="Закрыть"
                onClick={closeTapSync}
              >
                <CloseIcon size={16} />
              </button>
            </div>

            {/* шаги */}
            <div className="flex items-center gap-2 mt-4 shrink-0">
              {(["text", "tap"] as Phase[]).map((p) => (
                <button
                  key={p}
                  className={`relative px-4 py-1.5 rounded-xl text-[12.5px] font-semibold transition ${
                    phase === p ? "text-white" : "text-white/50 hover:text-white/85"
                  }`}
                  onClick={() => setPhase(p)}
                >
                  {phase === p && (
                    <motion.span
                      layoutId="tap-phase"
                      className="absolute inset-0 rounded-xl bg-[rgba(var(--oc-accent-rgb,225,6,19),0.18)] border border-[rgba(var(--oc-accent-rgb,225,6,19),0.45)]"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    />
                  )}
                  <span className="relative z-10">{p === "text" ? "1. Текст" : "2. Тапы"}</span>
                </button>
              ))}
              <span className="ml-auto text-[12px] text-white/45 tabular-nums">
                {done} / {lines.length} строк · {formatTime(position)}
              </span>
            </div>

            {phase === "text" ? (
              <>
                <p className="text-[11.5px] text-white/45 leading-relaxed mt-3 mb-2 shrink-0">
                  Вставьте или отредактируйте текст построчно (пустые строки пропускаются), затем перейдите к шагу
                  «Тапы».
                </p>
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  spellCheck={false}
                  placeholder={"Первая строка...\nВторая строка..."}
                  className="flex-1 min-h-0 w-full resize-none rounded-2xl bg-white/[0.05] border border-white/[0.09] p-4 text-[13px] leading-relaxed text-white/90 placeholder-white/30 outline-none focus:border-[rgba(var(--oc-accent-rgb,225,6,19),0.6)] transition font-mono"
                />
              </>
            ) : (
              <>
                <p className="text-[11.5px] text-white/45 leading-relaxed mt-3 mb-2 shrink-0">
                  Включите трек и нажимайте <b className="text-white/75">ПРОБЕЛ</b> в начале каждой строки. Клик по
                  строке выбирает её; Backspace — отменить последний тап.
                </p>
                <div
                  ref={listRef}
                  className="flex-1 min-h-0 overflow-y-auto rounded-2xl bg-white/[0.03] border border-white/[0.07] p-2 flex flex-col gap-1"
                >
                  {lines.map((line, i) => {
                    const tapped = times[i] != null;
                    const isCursor = i === cursor;
                    return (
                      <button
                        key={i}
                        className={`flex items-center gap-3 px-3 py-2 rounded-xl text-left transition ${
                          isCursor
                            ? "bg-[rgba(var(--oc-accent-rgb,225,6,19),0.14)] border border-[rgba(var(--oc-accent-rgb,225,6,19),0.45)]"
                            : "border border-transparent hover:bg-white/[0.05]"
                        }`}
                        onClick={() => setCursor(i)}
                      >
                        <span
                          className={`w-16 shrink-0 tabular-nums text-[12px] font-bold ${
                            tapped ? "text-[rgb(var(--oc-accent-rgb,225,6,19))]" : "text-white/30"
                          }`}
                        >
                          {tapped ? formatTime(times[i] as number) : "—:——"}
                        </span>
                        <span
                          className={`flex-1 min-w-0 text-[13px] truncate ${
                            tapped ? "text-white/85" : "text-white/55"
                          }`}
                        >
                          {line}
                        </span>
                        {isCursor && !playing && (
                          <button
                            className="p-1 rounded-lg text-white/60 hover:text-white hover:bg-white/[0.1] transition shrink-0"
                            aria-label={playing ? "Пауза" : "Играть"}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (playing) engine.pause();
                              else engine.resume();
                            }}
                          >
                            {playing ? <PauseIcon size={13} /> : <PlayIcon size={13} />}
                          </button>
                        )}
                      </button>
                    );
                  })}
                  {!lines.length && (
                    <div className="flex-1 flex items-center justify-center text-white/40 text-[13px]">
                      Сначала добавьте текст на шаге «1. Текст»
                    </div>
                  )}
                </div>
              </>
            )}

            {/* нижняя панель */}
            <div className="flex items-center gap-2 mt-4 shrink-0">
              {phase === "tap" && (
                <>
                  <button
                    className="px-3.5 py-2.5 rounded-xl text-[12.5px] font-semibold text-white/70 hover:text-white bg-white/[0.06] hover:bg-white/[0.12] transition flex items-center gap-1.5"
                    onClick={undo}
                  >
                    <UndoIcon size={14} /> Отменить тап
                  </button>
                  <button
                    className="px-3.5 py-2.5 rounded-xl text-[12.5px] font-semibold text-white/70 hover:text-white bg-white/[0.06] hover:bg-white/[0.12] transition"
                    onClick={clearAll}
                  >
                    Очистить
                  </button>
                  <button
                    className="px-3.5 py-2.5 rounded-xl text-[12.5px] font-semibold text-white/70 hover:text-white bg-white/[0.06] hover:bg-white/[0.12] transition"
                    onClick={() => {
                      if (playing) engine.pause();
                      else engine.resume();
                    }}
                  >
                    {playing ? "Пауза" : "Продолжить"}
                  </button>
                  <button
                    className="px-3.5 py-2.5 rounded-xl text-[12.5px] font-semibold text-white/70 hover:text-white bg-white/[0.06] hover:bg-white/[0.12] transition"
                    onClick={() => {
                      engine.seek(0);
                      setCursor(0);
                      clearAll();
                    }}
                  >
                    С начала
                  </button>
                </>
              )}
              <div className="flex-1" />
              <button
                className="px-4 py-2.5 rounded-xl text-[13px] font-semibold text-white/70 hover:text-white hover:bg-white/[0.08] transition"
                onClick={closeTapSync}
              >
                Отмена
              </button>
              <button
                className="px-5 py-2.5 rounded-xl text-[13px] font-bold text-white flex items-center gap-2 transition disabled:opacity-50"
                style={{ background: "linear-gradient(135deg, rgb(var(--oc-accent-rgb, 225, 6, 19)), color-mix(in srgb, rgb(var(--oc-accent-rgb, 225, 6, 19)) 70%, #000))", boxShadow: "0 6px 22px rgba(var(--oc-accent-rgb, 225, 6, 19),0.4)" }}
                disabled={busy || done === 0}
                onClick={save}
                aria-label="Сохранить как LRC (свой текст)"
              >
                {busy ? <Spinner size={14} /> : <CheckIcon size={15} />}
                Сохранить LRC
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

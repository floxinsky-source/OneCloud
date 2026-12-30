// Полный LRC-редактор: текст → тапы по пробелу на началах строк → точная подгонка
// каждой строки (±0.1с), сдвиг всего текста, клик по таймингу перематывает трек,
// предпросмотр подсветки текущей строки. Результат сохраняется как «свой текст»
// (приоритетный источник) и экспортируется в файл .lrc.
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { engine } from "../audio/engine";
import { useApp } from "../store";
import { formatTime } from "../lib/format";
import { CheckIcon, CloseIcon, DownloadIcon, PauseIcon, PlayIcon, Spinner, TimerIcon, UndoIcon } from "./Icons";

function lrcStamp(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const rest = s - m * 60;
  return `[${String(m).padStart(2, "0")}:${rest.toFixed(2).padStart(5, "0")}]`;
}

type Phase = "text" | "sync";

export function LrcEditorModal() {
  const open = useApp((s) => s.lrcEditorOpen);
  const current = useApp((s) => s.current);
  const lyrics = useApp((s) => s.lyrics);
  const closeLrcEditor = useApp((s) => s.closeLrcEditor);
  const saveCustom = useApp((s) => s.saveCustom);
  // селекторы с гейтом: пока модалка закрыта — не перерисовываемся 4 раза в секунду
  const playing = useApp((s) => (s.lrcEditorOpen ? s.playing : false));
  const position = useApp((s) => (s.lrcEditorOpen ? s.position : 0));

  const [phase, setPhase] = useState<Phase>("text");
  const [text, setText] = useState("");
  const [times, setTimes] = useState<(number | null)[]>([]);
  const [cursor, setCursor] = useState(0);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef(0);

  useEffect(() => {
    cursorRef.current = cursor;
  }, [cursor]);

  // при открытии: берём текст трека (обычный или из синхронного) и существующие тайминги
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
    // если текст был синхронным — подтягиваем его тайминги, чтобы редактировать, а не набивать заново
    if (lyrics?.kind === "synced" && lyrics.lines.length) {
      const byIndex = new Map<number, number>();
      let k = 0;
      for (const l of lyrics.lines) {
        if (!l.text) continue;
        byIndex.set(k, l.time);
        k++;
      }
      setTimes(lines.map((_, i) => byIndex.get(i) ?? null));
    } else {
      setTimes(lines.map(() => null));
    }
    setCursor(0);
    setPhase("text");
    setBusy(false);
    setSaved(false);
  }, [open, lyrics]);

  const lines = useMemo(() => text.split(/\r?\n/).filter((t) => t.trim().length > 0), [text]);

  // текст правили — подстраиваем массив времён
  useEffect(() => {
    setTimes((prev) => {
      if (prev.length === lines.length) return prev;
      return lines.map((_, i) => prev[i] ?? null);
    });
  }, [lines]);

  // ПРОБЕЛ в фазе синхронизации: время текущей позиции на строку под курсором
  useEffect(() => {
    if (!open || phase !== "sync") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        e.preventDefault();
        e.stopPropagation();
        const idx = cursorRef.current;
        setTimes((prev) => {
          const next = [...prev];
          // heardTime: с поправкой на задержку аудио-графа (эффекты/визуализатор)
          next[idx] = engine.heardTime;
          return next;
        });
        setCursor((c) => Math.min(c + 1, Math.max(lines.length - 1, 0)));
        return;
      }
      if (e.code === "Backspace" && !(e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        e.stopPropagation();
        const idx = Math.max(0, cursorRef.current - 1);
        setCursor(idx);
        setTimes((prev) => {
          const next = [...prev];
          next[idx] = null;
          return next;
        });
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, phase, lines.length]);

  // автоскролл к строке под курсором
  useEffect(() => {
    const el = listRef.current?.children[cursor] as HTMLElement | undefined;
    el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [cursor]);

  if (!current) return null;

  const nudge = (i: number, delta: number): void => {
    setTimes((prev) => {
      const next = [...prev];
      const t = next[i];
      next[i] = t == null ? null : Math.max(0, Math.round((t + delta) * 100) / 100);
      return next;
    });
  };

  const shiftAll = (delta: number): void => {
    setTimes((prev) => prev.map((t) => (t == null ? null : Math.max(0, Math.round((t + delta) * 100) / 100))));
  };

  const done = times.filter((t) => t != null).length;

  const buildLrc = (): string | null => {
    const stamped = lines
      .map((line, i) => (times[i] != null ? `${lrcStamp(times[i] as number)}${line}` : null))
      .filter((x): x is string => x != null);
    return stamped.length ? stamped.join("\n") : null;
  };

  const save = (): void => {
    const lrc = buildLrc();
    if (!lrc) return;
    setBusy(true);
    void saveCustom(lrc)
      .then(() => setSaved(true))
      .finally(() => setBusy(false));
  };

  const exportLrc = (): void => {
    const lrc = buildLrc();
    if (!lrc) return;
    const safeName = `${current.user?.username ?? "artist"} - ${current.title}`.replace(/[\\/:*?"<>|]+/g, "_").slice(0, 80);
    const blob = new Blob([`\ufeff${lrc}\n`], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${safeName}.lrc`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    useApp.getState().toast("Файл .lrc сохранён в загрузки", "success");
  };

  // строка, звучащая сейчас — для подсветки предпросмотра
  const activeIdx = (() => {
    let idx = -1;
    for (let i = 0; i < times.length; i++) {
      const t = times[i];
      if (t != null && t <= position) idx = i;
    }
    return idx;
  })();

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="lrc-editor"
          role="dialog" aria-modal="true" aria-label="Редактор текста" className="fixed inset-0 z-[60] flex items-center justify-center p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          <div className="absolute inset-0 bg-black/74" onClick={closeLrcEditor} />

          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 24 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 16 }}
            transition={{ type: "spring", stiffness: 320, damping: 28 }}
            className="glass glass-blur relative w-[min(780px,94vw)] h-[min(680px,90vh)] p-6 flex flex-col glow-ring"
          >
            {/* шапка */}
            <div className="flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-[rgba(var(--oc-accent-rgb,225,6,19),0.15)] border border-[rgba(var(--oc-accent-rgb,225,6,19),0.35)] flex items-center justify-center text-[rgb(var(--oc-accent-rgb,225,6,19))] shrink-0">
                  <TimerIcon size={17} />
                </span>
                <div className="min-w-0">
                  <div className="font-bold text-[15px]">LRC-редактор</div>
                  <div className="text-[12px] text-white/50 truncate">{current.title}</div>
                </div>
              </div>
              <button
                className="p-2 rounded-xl text-white/60 hover:text-white hover:bg-white/[0.08] transition"
                aria-label="Закрыть"
                onClick={closeLrcEditor}
              >
                <CloseIcon size={16} />
              </button>
            </div>

            {/* шаги */}
            <div className="flex items-center gap-2 mt-4 shrink-0">
              {(["text", "sync"] as Phase[]).map((p) => (
                <button
                  key={p}
                  className={`relative px-4 py-1.5 rounded-xl text-[12.5px] font-semibold transition ${
                    phase === p ? "text-white" : "text-white/50 hover:text-white/85"
                  }`}
                  onClick={() => setPhase(p)}
                >
                  {phase === p && (
                    <motion.span
                      layoutId="lrc-phase"
                      className="absolute inset-0 rounded-xl bg-[rgba(var(--oc-accent-rgb,225,6,19),0.18)] border border-[rgba(var(--oc-accent-rgb,225,6,19),0.45)]"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    />
                  )}
                  <span className="relative z-10">{p === "text" ? "1. Текст" : "2. Тайминги"}</span>
                </button>
              ))}
              <span className="ml-auto text-[12px] text-white/45 tabular-nums">
                {done} / {lines.length} строк · {formatTime(position)}
              </span>
            </div>

            {phase === "text" ? (
              <>
                <p className="text-[11.5px] text-white/45 leading-relaxed mt-3 mb-2 shrink-0">
                  Вставьте или отредактируйте текст построчно (пустые строки пропускаются). Если у трека уже был
                  синхронный текст — его тайминги подставятся автоматически.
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
                  Включите трек и жмите <b className="text-white/75">ПРОБЕЛ</b> в начале каждой строки. Клик по строке —
                  выбрать; кнопки ±0.1с — точная подгонка; клик по времени — перемотать. Backspace — отменить последний тап.
                </p>
                <div className="flex items-center gap-1.5 mb-2 shrink-0">
                  <button className="lyr-chip flex-1" onClick={() => shiftAll(-0.5)}>Сдвинуть всё −0.5с</button>
                  <button className="lyr-chip flex-1" onClick={() => shiftAll(-0.1)}>−0.1с</button>
                  <button className="lyr-chip flex-1" onClick={() => shiftAll(0.1)}>+0.1с</button>
                  <button className="lyr-chip flex-1" onClick={() => shiftAll(0.5)}>+0.5с</button>
                </div>
                <div
                  ref={listRef}
                  className="flex-1 min-h-0 overflow-y-auto rounded-2xl bg-white/[0.03] border border-white/[0.07] p-2 flex flex-col gap-1"
                >
                  {lines.map((line, i) => {
                    const tapped = times[i] != null;
                    const isCursor = i === cursor;
                    const isActive = i === activeIdx && playing;
                    return (
                      <div
                        key={i}
                        className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl transition ${
                          isCursor
                            ? "bg-[rgba(var(--oc-accent-rgb,225,6,19),0.14)] border border-[rgba(var(--oc-accent-rgb,225,6,19),0.45)]"
                            : isActive
                              ? "bg-white/[0.07] border border-white/[0.15]"
                              : "border border-transparent hover:bg-white/[0.05]"
                        }`}
                      >
                        <button
                          className={`w-14 shrink-0 tabular-nums text-[12px] font-bold text-left ${
                            tapped ? "text-[rgb(var(--oc-accent-rgb,225,6,19))] hover:underline" : "text-white/30"
                          }`}
                          aria-label={tapped ? "Перемотать к этой строке" : "Нет тайминга"}
                          onClick={() => {
                            if (times[i] != null) engine.seek(times[i] as number);
                            setCursor(i);
                          }}
                        >
                          {tapped ? formatTime(times[i] as number) : "—:—"}
                        </button>
                        <button
                          className={`flex-1 min-w-0 text-[13px] truncate text-left ${tapped ? "text-white/85" : "text-white/55"}`}
                          onClick={() => setCursor(i)}
                        >
                          {line}
                        </button>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            className="px-1.5 py-0.5 rounded-md text-[11px] font-bold text-white/55 hover:text-white hover:bg-white/[0.12] transition disabled:opacity-25"
                            disabled={!tapped}
                            aria-label="Раньше на 0.1с"
                            onClick={() => nudge(i, -0.1)}
                          >
                            −
                          </button>
                          <button
                            className="px-1.5 py-0.5 rounded-md text-[11px] font-bold text-white/55 hover:text-white hover:bg-white/[0.12] transition disabled:opacity-25"
                            disabled={!tapped}
                            aria-label="Позже на 0.1с"
                            onClick={() => nudge(i, 0.1)}
                          >
                            +
                          </button>
                          <button
                            className="p-1 rounded-md text-white/45 hover:text-white hover:bg-white/[0.12] transition disabled:opacity-25"
                            disabled={!tapped}
                            aria-label="Убрать тайминг"
                            onClick={() =>
                              setTimes((prev) => {
                                const next = [...prev];
                                next[i] = null;
                                return next;
                              })
                            }
                          >
                            <UndoIcon size={12} />
                          </button>
                        </div>
                        {isCursor && (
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
                      </div>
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
              <button
                className="px-3.5 py-2.5 rounded-xl text-[12.5px] font-semibold text-white/70 hover:text-white bg-white/[0.06] hover:bg-white/[0.12] transition flex items-center gap-1.5 disabled:opacity-40"
                disabled={done === 0}
                onClick={exportLrc}
                aria-label="Сохранить .lrc файлом в загрузки"
              >
                <DownloadIcon size={14} /> Экспорт .lrc
              </button>
              {phase === "sync" && (
                <button
                  className="px-3.5 py-2.5 rounded-xl text-[12.5px] font-semibold text-white/70 hover:text-white bg-white/[0.06] hover:bg-white/[0.12] transition"
                  onClick={() => {
                    if (playing) engine.pause();
                    else engine.resume();
                  }}
                >
                  {playing ? "Пауза" : "Продолжить"}
                </button>
              )}
              {saved && <span className="text-[12px] text-[rgb(var(--oc-accent-rgb,225,6,19))] font-bold">Сохранено</span>}
              <div className="flex-1" />
              <button
                className="px-4 py-2.5 rounded-xl text-[13px] font-semibold text-white/70 hover:text-white hover:bg-white/[0.08] transition"
                onClick={closeLrcEditor}
              >
                Закрыть
              </button>
              <button
                className="px-5 py-2.5 rounded-xl text-[13px] font-bold text-white flex items-center gap-2 transition disabled:opacity-50"
                style={{ background: "linear-gradient(135deg, rgb(var(--oc-accent-rgb, 225, 6, 19)), color-mix(in srgb, rgb(var(--oc-accent-rgb, 225, 6, 19)) 70%, #000))", boxShadow: "0 6px 22px rgba(var(--oc-accent-rgb, 225, 6, 19),0.4)" }}
                disabled={busy || done === 0}
                onClick={save}
                aria-label="Сохранить как свой текст (приоритетный источник для этого трека)"
              >
                {busy ? <Spinner size={14} /> : <CheckIcon size={15} />}
                Сохранить
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

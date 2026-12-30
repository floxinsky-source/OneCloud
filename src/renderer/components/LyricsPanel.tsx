// Панель текста на главной: слева одна кнопка настроек (LyricsTools — сдвиг, анимация,
// «Не тот текст?», тайминги, свой текст), ниже — обычный/синхронный/свой текст.
// Страховка: если текст для трека ещё ни разу не искали (восстановление при старте,
// гонки) — запрашиваем автоматически, один раз на трек.
import { motion } from "framer-motion";
import { useEffect, useRef } from "react";
import { useApp } from "../store";
import { EditIcon, RefreshIcon, Spinner, TimerIcon, UndoIcon } from "./Icons";
import { LyricsTools } from "./LyricsTools";
import { SyncedLyrics } from "./SyncedLyrics";
import type { LyricsResult } from "../../shared/types";

/** Текст с таймингами (настоящими или примерными) — рендерится синхронным плеером. */
function hasTimings(lyrics: LyricsResult | null): boolean {
  return lyrics?.kind === "synced" || lyrics?.kind === "estimated";
}

/** Кнопки сдвига текста: мелкие ±0.1с и обычные ±0.5с + сброс (запоминается для трека). */
export function OffsetControls({ compact = false }: { compact?: boolean }) {
  const offset = useApp((s) => s.lyricsOffset);
  const shift = useApp((s) => s.shiftLyrics);
  const reset = useApp((s) => s.resetLyricsShift);
  const btn =
    "px-2 py-1 rounded-lg text-[11px] font-bold text-white/60 hover:text-white bg-white/[0.06] hover:bg-white/[0.12] transition";
  return (
    <div className={`flex items-center gap-1 ${compact ? "" : "no-drag"}`} aria-label="Сдвиг синхронизации текста (запоминается для трека)">
      <button className={btn} onClick={() => shift(-0.5)}>
        −0.5с
      </button>
      <button className={btn} onClick={() => shift(-0.1)}>
        −0.1с
      </button>
      <button
        className="p-1 rounded-lg text-white/50 hover:text-white hover:bg-white/[0.12] transition"
        aria-label="Сбросить сдвиг"
        onClick={reset}
      >
        <UndoIcon size={13} />
      </button>
      <button className={btn} onClick={() => shift(0.1)}>
        +0.1с
      </button>
      <button className={btn} onClick={() => shift(0.5)}>
        +0.5с
      </button>
      <span
        className={`tabular-nums text-white/45 ${compact ? "text-[10px]" : "text-[11px]"} w-10 text-center ${
          offset !== 0 ? "text-[rgb(var(--oc-accent-rgb,225,6,19))]" : ""
        }`}
      >
        {offset > 0 ? "+" : ""}
        {offset.toFixed(1)}
      </span>
    </div>
  );
}

export function LyricsPanel({ centered = false }: { centered?: boolean }) {
  const current = useApp((s) => s.current);
  const lyrics = useApp((s) => s.lyrics);
  const loading = useApp((s) => s.lyricsLoading);
  const openCustom = useApp((s) => s.openCustomModal);
  const openTapSync = useApp((s) => s.openTapSync);
  const openPicker = useApp((s) => s.openLyricsPicker);
  const clearPick = useApp((s) => s.clearLyricsPick);
  const loadLyrics = useApp((s) => s.loadLyrics);
  const lyricsSource = lyrics?.source;
  const markedNoLyrics = lyrics?.kind === "none" && lyricsSource === "pick";

  // авто-загрузка, если текст ещё не искали (одна попытка на трек, без циклов при ошибке)
  const triedRef = useRef<number | null>(null);
  useEffect(() => {
    const id = current?.id ?? null;
    if (triedRef.current === id) return;
    triedRef.current = id;
    if (current && !lyrics && !loading) void loadLyrics(current);
  }, [current, lyrics, loading, loadLyrics]);

  if (!current) return null;

  return (
    // overflow-hidden: масштабированные/размытые строки не должны выходить за границы
    // панели и пропадать под соседними блоками (именно так «текст уходил за песни»)
    <div className="glass h-full min-h-0 flex flex-col p-6 overflow-hidden">
      <div className="flex items-center gap-3 mb-3 shrink-0">
        <h2 className="flex-1 text-[14px] font-semibold text-white/70">Текст песни</h2>
        <LyricsTools />
      </div>

      {/* flex: SyncedLyrics внутри — flex-item (flex-1 + min-h-0), иначе контейнер
          текста растягивается на высоту всего текста и скролл не работает вовсе */}
      <div className="flex-1 min-h-0 relative flex">
        {loading ? (
          <div className="absolute inset-0 flex items-center justify-center gap-3 text-white/50">
            <Spinner />
            <span className="text-sm">Ищем текст…</span>
          </div>
        ) : hasTimings(lyrics) ? (
          <SyncedLyrics variant="panel" centered={centered} />
        ) : lyrics?.kind === "plain" ? (
          <div className="h-full overflow-y-auto pr-2">
            <div
              className={`flex flex-col gap-2.5 pb-6 ${
                centered ? "items-center text-center" : ""
              }`}
            >
              {lyrics.lines.map((line, i) => (
                <motion.p
                  key={i}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(i * 0.015, 0.4), duration: 0.3 }}
                  className={`text-white/85 leading-relaxed ${line.text.trim() ? "" : "h-3"}`}
                >
                  {line.text || "\u00A0"}
                </motion.p>
              ))}
            </div>
          </div>
        ) : (
          <div className="h-full flex flex-col items-center justify-center gap-4 text-center px-6">
            <div className="text-[15px] text-white/50 max-w-[380px] leading-relaxed whitespace-pre-line">
              {markedNoLyrics
                ? "Вы пометили: у этого трека нет текста.\nЕсли передумали — можно найти заново."
                : !lyricsSource
                  ? "Синхронный текст пока не найден.\nМожно выбрать из похожих вариантов, вставить свой текст/LRC или создать тайминги вручную."
                  : "Текст отсутствует."}
            </div>
            <div className="flex items-center gap-2.5 flex-wrap justify-center">
              {markedNoLyrics ? (
                <button
                  className="px-5 py-2.5 rounded-xl bg-[rgba(var(--oc-accent-rgb,225,6,19),0.85)] hover:bg-[rgb(var(--oc-accent-rgb,225,6,19))] text-[13px] font-bold transition flex items-center gap-2"
                  onClick={clearPick}
                >
                  <RefreshIcon size={15} />
                  Искать снова
                </button>
              ) : (
                <button
                  className="px-5 py-2.5 rounded-xl bg-[rgba(var(--oc-accent-rgb,225,6,19),0.85)] hover:bg-[rgb(var(--oc-accent-rgb,225,6,19))] text-[13px] font-bold transition flex items-center gap-2"
                  onClick={openCustom}
                >
                  <EditIcon size={16} />
                  Вставить свой текст/LRC
                </button>
              )}
              <button
                className="px-4 py-2.5 rounded-xl text-[13px] font-bold text-white/80 bg-white/[0.06] border border-white/[0.12] hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.22)] hover:border-[rgba(var(--oc-accent-rgb,225,6,19),0.45)] transition"
                onClick={openPicker}
              >
                Выбрать текст
              </button>
              <button
                className="px-4 py-2.5 rounded-xl text-[13px] font-bold text-white/80 bg-white/[0.06] border border-white/[0.12] hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.22)] hover:border-[rgba(var(--oc-accent-rgb,225,6,19),0.45)] transition flex items-center gap-2"
                onClick={openTapSync}
              >
                <TimerIcon size={15} />
                Создать тайминги вручную
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

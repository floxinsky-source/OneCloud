// Модалка «Найти дубликаты»: группы одинаковых треков (по id или по совпадению
// названия+артиста после нормализации), чекбоксы у повторов, удаление выбранных.
import { AnimatePresence, motion } from "framer-motion";
import { useMemo, useState } from "react";
import { useApp } from "../store";
import { Cover } from "./Cover";
import { CheckIcon, CloseIcon } from "./Icons";
import { formatMs } from "../lib/format";
import type { ScTrack } from "../../shared/types";

function norm(s: string): string {
  return (s || "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[\p{P}\p{S}]+/gu, " ")
    .replace(/\b(prod|feat|official|audio|video|lyrics|remaster(ed)?|slowed|reverb|sped up|remix|cover|extended|edit|version|hq|hd|4k)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

interface Props {
  tracks: ScTrack[];
  /** вернуть список без выбранных повторов */
  onApply: (next: ScTrack[]) => void;
  onClose: () => void;
}

export function DuplicatesModal({ tracks, onApply, onClose }: Props) {
  const metaStore = useApp((s) => s.metaStore);
  const toast = useApp((s) => s.toast);
  // выбранные к удалению: [индекс в исходном списке]
  const [selected, setSelected] = useState<Set<number>>(new Set());

  const groups = useMemo(() => {
    const map = new Map<string, number[]>();
    tracks.forEach((t, i) => {
      const key = `${t.id}|${norm(t.title)}|${norm(t.user?.username ?? "")}`;
      const arr = map.get(key) ?? [];
      arr.push(i);
      map.set(key, arr);
    });
    return [...map.values()].filter((arr) => arr.length > 1);
  }, [tracks]);

  const dupCount = groups.reduce((n, g) => n + g.length - 1, 0);

  const toggle = (i: number) => {
    const next = new Set(selected);
    if (next.has(i)) next.delete(i);
    else next.add(i);
    setSelected(next);
  };

  const removeSelected = () => {
    const next = tracks.filter((_, i) => !selected.has(i));
    onApply(next);
    toast(selected.size ? `Удалено повторов: ${selected.size}` : "Дубликатов не было", selected.size ? "success" : "info");
    onClose();
  };

  // по умолчанию выделяем все, кроме первого вхождения каждой группы
  const selectAuto = () => {
    const next = new Set<number>();
    for (const g of groups) for (const i of g.slice(1)) next.add(i);
    setSelected(next);
  };

  return (
    <AnimatePresence>
      <motion.div
        role="dialog" aria-modal="true" aria-label="Повторы" data-local-dialog="" className="fixed inset-0 z-[72] flex items-center justify-center p-6"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        style={{ background: "rgba(0,0,0,0.6)", backdropFilter: "blur(8px)" }}
      >
        <motion.div
          className="w-full max-w-[560px] max-h-[80vh] rounded-3xl border border-white/[0.1] p-6 no-drag flex flex-col"
          initial={{ opacity: 0, scale: 0.94, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 12 }}
          transition={{ type: "spring", stiffness: 300, damping: 28 }}
          onClick={(e) => e.stopPropagation()}
          style={{ background: "linear-gradient(180deg, #17171a, #101012)" }}
        >
          <div className="flex items-center justify-between mb-1">
            <div className="text-[16px] font-extrabold">Дубликаты</div>
            <button className="p-2 rounded-xl text-white/45 hover:text-white hover:bg-white/[0.09] transition" onClick={onClose} aria-label="Закрыть (Esc)">
              <CloseIcon size={16} />
            </button>
          </div>
          <div className="text-[12px] text-white/50 mb-3">
            {groups.length ? `Найдено групп: ${groups.length}, повторов: ${dupCount}. Отмечены лишние копии — уберите их из плейлиста.` : "Одинаковых треков не нашлось."}
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto thin-scroll flex flex-col gap-2 pr-1">
            {groups.map((g, gi) => (
              <div key={gi} className="rounded-2xl border border-white/[0.1] overflow-hidden">
                {g.map((idx, pos) => {
                  const t = tracks[idx];
                  const checked = selected.has(idx);
                  const m = metaStore[String(t.id)];
                  return (
                    <button
                      key={`${idx}`}
                      className={`w-full flex items-center gap-3 px-3 py-2 text-left transition ${
                        pos === 0 ? "bg-white/[0.03]" : checked ? "bg-[rgba(var(--oc-accent-rgb,225,6,19),0.14)]" : "hover:bg-white/[0.06]"
                      }`}
                      onClick={() => pos > 0 && toggle(idx)}
                    >
                      <Cover url={t.artwork_url} id={t.id} className="w-9 h-9 rounded-lg shrink-0" size="t120x120" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[12.5px] font-semibold truncate">{t.title}</span>
                        <span className="block text-[11px] text-white/45 truncate">
                          {t.user?.username} · {formatMs(t.duration)}
                          {m?.note ? ` · заметка: ${m.note.slice(0, 24)}` : ""}
                        </span>
                      </span>
                      {pos === 0 ? (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-white/[0.08] text-white/55 shrink-0">первый</span>
                      ) : (
                        <span
                          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition ${
                            checked ? "bg-[rgba(var(--oc-accent-rgb,225,6,19),0.5)] border-transparent" : "border-white/25"
                          }`}
                        >
                          {checked && <CheckIcon size={12} />}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          <div className="flex justify-between items-center gap-2 mt-4">
            <button
              className="px-3 py-2 rounded-xl text-[12px] font-bold text-white/60 hover:text-white bg-white/[0.05] transition disabled:opacity-40"
              onClick={selectAuto}
              disabled={!groups.length}
            >
              Отметить повторы
            </button>
            <div className="flex gap-2">
              <button className="px-4 py-2.5 rounded-xl text-[12.5px] font-bold text-white/80 bg-white/[0.06] border border-white/[0.12] hover:bg-white/[0.12] transition" onClick={onClose}>
                Отмена
              </button>
              <button
                className="px-4 py-2.5 rounded-xl text-[12.5px] font-bold text-white disabled:opacity-40"
                style={{ background: "linear-gradient(135deg, var(--oc-accent, rgb(var(--oc-accent-rgb, 225, 6, 19))), rgba(var(--oc-accent-rgb,225,6,19),0.7))" }}
                onClick={removeSelected}
                disabled={!selected.size}
              >
                Удалить ({selected.size})
              </button>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

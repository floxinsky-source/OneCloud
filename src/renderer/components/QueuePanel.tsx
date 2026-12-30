// Панель очереди: выезжает справа, текущий трек выделен, клик играет, крестик удаляет.
import { Check } from "lucide-react";
import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useApp } from "../store";
import { formatMs } from "../lib/format";
import { GlassLens } from "./GlassLens";
import { Cover } from "./Cover";
import { CloseIcon, MusicNoteIcon } from "./Icons";
import { Equalizer } from "./Equalizer";
import type { ScTrack } from "../../shared/types";

export function QueuePanel() {
  const list=useRef<HTMLDivElement>(null);
  const repeat=useApp(s=>s.repeat);
  const autoplay=useApp(s=>s.ui.autoplayRelated);
  const queueOpen = useApp((s) => s.queueOpen);
  const queue = useApp((s) => s.queue);
  const index = useApp((s) => s.index);
  const playing = useApp((s) => s.playing);
  const playTracks = useApp((s) => s.playTracks);
  const removeFromQueue = useApp((s) => s.removeFromQueue);
  const toggleQueue = useApp((s) => s.toggleQueue);

  useEffect(()=>{
    if(queueOpen)list.current?.querySelector('[aria-current=true]')?.scrollIntoView({block:"nearest"});
  },[queueOpen,index]);
  return (
    <AnimatePresence>
      {queueOpen && (
        <motion.aside
          key="queue" aria-label="Очередь воспроизведения"
          initial={{ x: 380, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: 380, opacity: 0 }}
          transition={{ type: "spring", stiffness: 320, damping: 34 }}
          className="oc-queue fixed top-[68px] right-4 bottom-[110px] w-[350px] z-30 flex flex-col border-l border-white/[0.08]"
        >
          <GlassLens radius={21} blur={7}/>
          <div className="oc-queue-header flex items-center justify-between px-5 py-4 border-b border-white/[0.06] shrink-0">
            <div className="flex items-center gap-2.5">
              <Equalizer playing={playing} bars={3} />
              <span className="font-extrabold text-[15px]">Очередь</span>
              <span className="text-[12px] text-white/45 tabular-nums">{queue.length}</span>
            </div>
            <button
              className="p-2 rounded-xl text-white/60 hover:text-white hover:bg-white/[0.08] transition"
              aria-label="Закрыть"
              onClick={toggleQueue}
            >
              <CloseIcon size={15} />
            </button>
          </div>

          <div ref={list} className="flex-1 min-h-0 overflow-y-auto px-3 py-3 flex flex-col gap-1.5">
            {queue.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center gap-3 text-white/40 text-[13px]">
                <MusicNoteIcon size={34} />
                Очередь пуста
              </div>
            ) : (
              queue.map((t: ScTrack, i) => {
                const isCurrent = i === index;
                return (
                  <div key={t.id+"-"+i} aria-current={isCurrent} style={{contentVisibility:"auto",containIntrinsicSize:"auto 58px"}}
                    className={`group flex shrink-0 items-center gap-3 rounded-2xl p-2 pr-2.5 cursor-pointer transition-colors ${
                      isCurrent ? "bg-[rgba(var(--oc-accent-rgb,225,6,19),0.14)] border border-[rgba(var(--oc-accent-rgb,225,6,19),0.4)]" : "hover:bg-white/[0.05] border border-transparent"
                    }`}
                  >
                    <button className="flex-1 flex items-center gap-3 min-w-0 text-left" onClick={()=>isCurrent?useApp.getState().togglePlay():playTracks(queue,i)}>
                    <span className="w-6 flex justify-center text-[12px] tabular-nums text-white/40 shrink-0">
                      {isCurrent ? <Equalizer playing={playing} bars={3} /> : i + 1}
                    </span>
                    <Cover url={t.artwork_url} id={t.id} className="w-10 h-10 rounded-lg shrink-0" size="t120x120" />
                    <div className="min-w-0 flex-1">
                      <div className={`text-[12.5px] font-semibold truncate ${isCurrent ? "text-[rgb(var(--oc-accent-rgb,225,6,19))]" : "text-white/90"}`}>
                        {t.title}
                      </div>
                      <div className="text-[11px] text-white/45 truncate">{t.user?.username ?? "—"}</div>
                    </div>
                    <span className="text-[11px] text-white/40 tabular-nums shrink-0">{formatMs(t.duration)}</span>
                    </button>
                    <button
                      className="p-1.5 rounded-lg text-white/35 hover:text-[rgb(var(--oc-accent-rgb,225,6,19))] hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.1)] transition shrink-0"
                      aria-label="Удалить из очереди"
                      onClick={(e) => {
                        e.stopPropagation();
                        // позиция важнее id: в очереди бывают повторы
                        removeFromQueue(t.id, i);
                      }}
                    >
                      <CloseIcon size={13} />
                    </button>
                  </div>
                );
              })
            )}
          </div>
          <div className="oc-queue-prefs">
            <button role="checkbox" aria-checked={repeat==="all"} onClick={()=>useApp.getState().setRepeat(repeat==="all"?"off":"all")}>
              <span>{repeat==="all"&&<Check size={13}/>}</span>Повторять плейлист</button>
            <button role="checkbox" aria-checked={autoplay} onClick={()=>useApp.getState().setUi({autoplayRelated:!autoplay})}>
              <span>{autoplay&&<Check size={13}/>}</span>Продолжать рекомендациями</button>
            {repeat!=="off"&&autoplay&&<small>Рекомендации начнут играть после отключения повтора.</small>}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}

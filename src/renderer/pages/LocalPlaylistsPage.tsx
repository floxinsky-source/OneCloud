// «Мои плейлисты» — локальные плейлисты в JSON в userData, работают без входа:
// создать, переименовать, удалить, обложка-мозаика из 4 обложек, перетасовка треков
// drag&drop (Framer Motion Reorder), поиск-фильтр, экспорт/импорт файла.
import { AnimatePresence, motion, Reorder } from "framer-motion";
import { useMemo, useState } from "react";
import { useApp } from "../store";
import { formatMs, pluralTracks } from "../lib/format";
import { Cover } from "../components/Cover";
import { DuplicatesModal } from "../components/DuplicatesModal";
import { ImportModal } from "../components/ImportPlaylistModal";
import {
  ChevronLeftIcon,
  EditIcon,
  ExternalIcon,
  HeartIcon,
  ImportIcon,
  MusicNoteIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  SearchIcon,
  ShuffleIcon,
  CloseIcon,
} from "../components/Icons";
import type { LocalPlaylist, ScTrack } from "../../shared/types";

/** Мозаика 2x2 из обложек первых четырёх треков. */
function Mosaic({ tracks }: { tracks: ScTrack[] }) {
  const four = tracks.slice(0, 4);
  if (!four.length) {
    return (
      <div className="w-16 h-16 rounded-xl shrink-0 bg-white/[0.05] border border-white/[0.09] flex items-center justify-center text-white/35">
        <MusicNoteIcon size={22} />
      </div>
    );
  }
  return (
    <div className="w-16 h-16 rounded-xl overflow-hidden shrink-0 grid grid-cols-2 grid-rows-2 gap-px bg-black/60 border border-white/[0.09]">
      {four.map((t) => (
        <Cover key={t.id} url={t.artwork_url} id={t.id} className="w-full h-full" size="t120x120" />
      ))}
    </div>
  );
}

export function LocalPlaylistsPage() {
  const localPlaylists = useApp((s) => s.localPlaylists);
  const lpCreate = useApp((s) => s.lpCreate);
  const lpDelete = useApp((s) => s.lpDelete);
  const lpRename = useApp((s) => s.lpRename);
  const toast = useApp((s) => s.toast);

  const [newTitle, setNewTitle] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  const open = localPlaylists.find((p) => p.id === openId) ?? null;

  const create = () => {
    const title = newTitle.trim();
    if (!title) return;
    const pl = lpCreate(title);
    setNewTitle("");
    setOpenId(pl.id);
    toast(`Плейлист «${title}» создан`, "success");
  };

  const exportPl = (pl: LocalPlaylist) => {
    const blob = new Blob([JSON.stringify({ title: pl.title, tracks: pl.tracks.map((t) => ({ artist: t.user?.username, title: t.title, durationMs: t.duration })) }, null, 2)], {
      type: "application/json",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${pl.title.replace(/[\\/:*?"<>|]/g, "_")}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="h-full flex flex-col px-6 py-5 gap-4 min-h-0">
      <AnimatePresence mode="wait" initial={false}>
        {open ? (
          <motion.div key={`detail-${open.id}`} className="h-full min-h-0 flex flex-col" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 24 }} transition={{ type: "spring", stiffness: 300, damping: 30 }}>
            <LocalDetail playlist={open} onBack={() => setOpenId(null)} onExport={() => exportPl(open)} onImport={() => setImportOpen(true)} />
          </motion.div>
        ) : (
          <motion.div key="list" className="h-full min-h-0 flex flex-col gap-4" initial={{ opacity: 0, x: -24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ type: "spring", stiffness: 300, damping: 30 }}>
            <div className="flex items-end justify-between gap-4 shrink-0">
              <div className="flex items-baseline gap-3 min-w-0">
                <h1 className="text-[22px] font-extrabold tracking-tight">Мои плейлисты</h1>
                <span className="text-[12.5px] text-white/45 tabular-nums">
                  {localPlaylists.length} {localPlaylists.length ? pluralPlaylists(localPlaylists.length) : "— хранятся в приложении"}
                </span>
              </div>
              <button
                className="px-4 py-2 rounded-xl text-[12.5px] font-bold text-white/85 bg-white/[0.06] border border-white/[0.12] hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.22)] hover:border-[rgba(var(--oc-accent-rgb,225,6,19),0.45)] transition flex items-center gap-2"
                onClick={() => setImportOpen(true)}
              >
                <ImportIcon size={14} />
                Импорт плейлиста
              </button>
            </div>

            {/* создание */}
            <div className="flex items-center gap-2 shrink-0">
              <input
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && create()}
                placeholder="Название нового плейлиста…"
                maxLength={100}
                className="flex-1 h-10 rounded-xl bg-white/[0.06] border border-white/[0.09] px-3.5 text-[13px] text-white placeholder-white/35 outline-none focus:border-[rgba(var(--oc-accent-rgb,225,6,19),0.6)] transition"
              />
              <button
                className="h-10 px-4 rounded-xl text-[12.5px] font-bold text-white flex items-center gap-1.5 transition disabled:opacity-50"
                style={{ background: "linear-gradient(135deg, rgb(var(--oc-accent-rgb, 225, 6, 19)), color-mix(in srgb, rgb(var(--oc-accent-rgb, 225, 6, 19)) 70%, #000))" }}
                disabled={!newTitle.trim()}
                onClick={create}
              >
                <PlusIcon size={14} />
                Создать
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto thin-scroll pr-1 pb-2 flex flex-col gap-2.5">
              {!localPlaylists.length ? (
                <div className="flex-1 flex flex-col items-center justify-center gap-3 text-white/45 text-center">
                  <motion.div className="w-16 h-16 rounded-2xl glass flex items-center justify-center" animate={{ y: [0, -9, 0] }} transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}>
                    <MusicNoteIcon size={26} />
                  </motion.div>
                  <p className="text-[13px] max-w-[380px] leading-relaxed">
                    Локальные плейлисты живут прямо в приложении и работают без входа. Создайте первый выше или импортируйте
                    из Spotify / Яндекс Музыки / файла.
                  </p>
                </div>
              ) : (
                localPlaylists.map((p, i) => (
                  <motion.div
                    key={p.id}
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ type: "spring", stiffness: 300, damping: 26, delay: Math.min(i * 0.04, 0.4) }}
                    className="glass glass-hover p-3 flex items-center gap-3 group"
                  >
                    <button className="contents" onClick={() => setOpenId(p.id)} title="Открыть плейлист">
                      <Mosaic tracks={p.tracks} />
                    </button>
                    <div className="min-w-0 flex-1 cursor-pointer" onClick={() => setOpenId(p.id)}>
                      {editingId === p.id ? (
                        <input
                          autoFocus
                          defaultValue={p.title}
                          className="w-full bg-white/[0.08] border border-[rgba(var(--oc-accent-rgb,225,6,19),0.5)] rounded-lg px-2 py-1 text-[14px] font-bold outline-none"
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              lpRename(p.id, (e.target as HTMLInputElement).value.trim() || p.title);
                              setEditingId(null);
                            }
                            if (e.key === "Escape") setEditingId(null);
                          }}
                          onBlur={(e) => {
                            lpRename(p.id, e.target.value.trim() || p.title);
                            setEditingId(null);
                          }}
                        />
                      ) : (
                        <>
                          <div className="text-[14px] font-bold truncate">{p.title}</div>
                          <div className="text-[11.5px] text-white/45 mt-0.5 tabular-nums">
                            {p.tracks.length} {pluralTracks(p.tracks.length)}
                            {p.tracks.length > 0 && (
                              <>
                                <span className="mx-2 inline-block w-1 h-1 rounded-full bg-white/25 align-middle" />
                                {formatMs(p.tracks.reduce((s, t) => s + t.duration, 0))}
                              </>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                    <button
                      className="p-2 rounded-lg text-white/40 hover:text-white hover:bg-white/[0.08] transition shrink-0"
                      title="Переименовать"
                      onClick={() => setEditingId(p.id)}
                    >
                      <EditIcon size={15} />
                    </button>
                    <button
                      className="p-2 rounded-lg text-white/40 hover:text-white hover:bg-white/[0.08] transition shrink-0"
                      title="Экспорт в файл"
                      onClick={() => exportPl(p)}
                    >
                      <ExternalIcon size={15} />
                    </button>
                    <button
                      className="p-2 rounded-lg text-white/40 hover:text-[rgb(var(--oc-accent-rgb,225,6,19))] hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.1)] transition shrink-0"
                      title="Удалить плейлист"
                      onClick={() => {
                        lpDelete(p.id);
                        toast(`Плейлист «${p.title}» удалён`);
                      }}
                    >
                      <CloseIcon size={15} />
                    </button>
                  </motion.div>
                ))
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <ImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onCreate={async (title, tracks) => {
          const pl = lpCreate(title || "Импортированный плейлист");
          useApp.getState().lpSetTracks(pl.id, tracks);
          setOpenId(pl.id);
          setImportOpen(false);
        }}
      />
    </div>
  );
}

function pluralPlaylists(count: number): string {
  if (count % 10 === 1 && count % 100 !== 11) return "плейлист";
  if (count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 12 || count % 100 > 14)) return "плейлиста";
  return "плейлистов";
}

// ---------- страница одного локального плейлиста ----------

function LocalDetail({
  playlist,
  onBack,
  onExport,
  onImport,
}: {
  playlist: LocalPlaylist;
  onBack: () => void;
  onExport: () => void;
  onImport: () => void;
}) {
  const lpSetTracks = useApp((s) => s.lpSetTracks);
  const lpDelete = useApp((s) => s.lpDelete);
  const playTracks = useApp((s) => s.playTracks);
  const toggleShuffle = useApp((s) => s.toggleShuffle);
  const shuffle = useApp((s) => s.shuffle);
  const current = useApp((s) => s.current);
  const playing = useApp((s) => s.playing);
  const openMenu = useApp((s) => s.openMenu);
  const toast = useApp((s) => s.toast);
  const [filter, setFilter] = useState("");
  const [dupOpen, setDupOpen] = useState(false);

  const filtered = useMemo(
    () =>
      playlist.tracks.filter(
        (t) => !filter.trim() || `${t.title} ${t.user?.username ?? ""}`.toLowerCase().includes(filter.toLowerCase()),
      ),
    [playlist.tracks, filter],
  );
  const totalMs = playlist.tracks.reduce((s, t) => s + t.duration, 0);
  const inList = current != null && playlist.tracks.some((t) => t.id === current.id);

  const playShuffled = () => {
    if (!playlist.tracks.length) return;
    if (!shuffle) toggleShuffle();
    playTracks(playlist.tracks, Math.floor(Math.random() * playlist.tracks.length));
  };

  return (
    <>
      {/* шапка */}
      <div className="flex items-center gap-4 shrink-0">
        <button className="p-2 rounded-xl text-white/60 hover:text-white hover:bg-white/[0.08] transition" onClick={onBack} title="Назад">
          <ChevronLeftIcon size={17} />
        </button>
        <Mosaic tracks={playlist.tracks} />
        <div className="min-w-0 flex-1">
          <div className="text-[19px] font-extrabold tracking-tight truncate" style={{ color: "var(--oc-accent, rgb(var(--oc-accent-rgb, 225, 6, 19)))" }}>
            {playlist.title}
          </div>
          <div className="text-[12px] text-white/45 mt-0.5 tabular-nums">
            {playlist.tracks.length} {pluralTracks(playlist.tracks.length)}
            {playlist.tracks.length > 0 && <> · {formatMs(totalMs)}</>}
          </div>
        </div>
        <button
          className="px-4 py-2 rounded-xl text-[12.5px] font-bold text-white/85 bg-white/[0.06] border border-white/[0.12] hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.22)] hover:border-[rgba(var(--oc-accent-rgb,225,6,19),0.45)] transition flex items-center gap-2"
          onClick={onImport}
        >
          <ImportIcon size={14} />
          Импорт
        </button>
        <button className="px-3 py-2 rounded-xl text-[12.5px] font-bold text-white/70 bg-white/[0.06] border border-white/[0.12] hover:bg-white/[0.12] transition" onClick={onExport} title="Экспорт JSON">
          Экспорт
        </button>
        <button
          className="px-3 py-2 rounded-xl text-[12.5px] font-bold text-white/70 bg-white/[0.06] border border-white/[0.12] hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.22)] hover:border-[rgba(var(--oc-accent-rgb,225,6,19),0.45)] transition"
          onClick={() => {
            lpDelete(playlist.id);
            onBack();
            toast(`Плейлист «${playlist.title}» удалён`);
          }}
        >
          Удалить
        </button>
        <button
          className="px-3 py-2 rounded-xl text-[12.5px] font-bold text-white/85 bg-white/[0.06] border border-white/[0.12] hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.22)] hover:border-[rgba(var(--oc-accent-rgb,225,6,19),0.45)] transition flex items-center gap-2 disabled:opacity-45"
          disabled={!playlist.tracks.length}
          onClick={playShuffled}
        >
          <ShuffleIcon size={14} /> Перемешать
        </button>
        <button
          className="px-3 py-2 rounded-xl text-[12.5px] font-bold text-white/60 hover:text-white bg-white/[0.05] border border-white/[0.1] hover:bg-white/[0.1] transition disabled:opacity-45"
          disabled={!playlist.tracks.length}
          onClick={() => setDupOpen(true)}
          title="Найти и убрать повторяющиеся треки"
        >
          Дубликаты
        </button>
        <button
          className="px-5 py-2 rounded-xl text-[12.5px] font-bold text-white flex items-center gap-2 transition disabled:opacity-45"
          style={{ background: "linear-gradient(135deg, var(--oc-accent, rgb(var(--oc-accent-rgb, 225, 6, 19))), color-mix(in srgb, var(--oc-accent, rgb(var(--oc-accent-rgb, 225, 6, 19))) 74%, black))" }}
          disabled={!playlist.tracks.length}
          onClick={() => {
            if (inList && playing) useApp.getState().togglePlay();
            else playTracks(playlist.tracks, 0);
          }}
        >
          {inList && playing ? <PauseIcon size={14} /> : <PlayIcon size={14} />}
          Играть
        </button>
      </div>

      {/* фильтр */}
      {playlist.tracks.length > 6 && (
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-white/40">
            <SearchIcon size={14} />
          </span>
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Фильтр по названию или исполнителю…"
            className="flex-1 h-9 rounded-xl bg-white/[0.06] border border-white/[0.09] px-3 text-[12.5px] outline-none focus:border-[rgba(var(--oc-accent-rgb,225,6,19),0.6)] transition"
          />
        </div>
      )}

      {/* список с drag&drop */}
      <div className="flex-1 min-h-0 overflow-y-auto thin-scroll pr-1 pb-2">
        {!playlist.tracks.length ? (
          <div className="h-full flex flex-col items-center justify-center gap-3 text-white/45 text-center">
            <MusicNoteIcon size={34} />
            <p className="text-[13px] max-w-[400px] leading-relaxed">
              Пусто. Добавьте треки через правую кнопку мыши на любом треке («В плейлист») или импортируйте список из
              Spotify / Яндекс Музыки / файла.
            </p>
            <button className="px-4 py-2 rounded-xl text-[12.5px] font-bold text-white/85 bg-white/[0.06] border border-white/[0.12] hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.22)] transition flex items-center gap-2" onClick={onImport}>
              <HeartIcon size={14} className="text-[rgb(var(--oc-accent-rgb,225,6,19))]" />
              Импортировать плейлист
            </button>
          </div>
        ) : (
          <Reorder.Group axis="y" values={playlist.tracks} onReorder={(next) => lpSetTracks(playlist.id, next as ScTrack[])} className="flex flex-col gap-1.5">
            {filtered.map((t, i) => (
              <Reorder.Item
                key={`${t.id}-${i}`}
                value={t}
                className={`cv-auto group flex items-center gap-3 rounded-2xl p-2 pr-3 cursor-pointer border transition-colors select-none ${
                  current?.id === t.id ? "bg-[rgba(var(--oc-accent-rgb,225,6,19),0.14)] border-[rgba(var(--oc-accent-rgb,225,6,19),0.4)]" : "hover:bg-white/[0.05] border-transparent"
                }`}
                onClick={() => playTracks(playlist.tracks, playlist.tracks.indexOf(t))}
                onContextMenu={(e) => {
                  e.preventDefault();
                  openMenu(e.clientX, e.clientY, t, playlist.tracks);
                }}
                whileDrag={{ scale: 1.02, boxShadow: "0 10px 30px rgba(0,0,0,0.45)" }}
              >
                <span className="w-6 flex justify-center text-[12px] tabular-nums text-white/40 shrink-0">{i + 1}</span>
                <Cover url={t.artwork_url} id={t.id} className="w-10 h-10 rounded-lg shrink-0" size="t120x120" />
                <div className="min-w-0 flex-1">
                  <div className={`text-[13px] font-semibold truncate ${current?.id === t.id ? "text-[rgb(var(--oc-accent-rgb,225,6,19))]" : "text-white/90"}`}>{t.title}</div>
                  <div className="text-[11px] text-white/45 truncate">{t.user?.username ?? "—"}</div>
                </div>
                <span className="text-[11px] text-white/40 tabular-nums shrink-0">{formatMs(t.duration)}</span>
                <button
                  className="p-1.5 rounded-lg text-white/35 hover:text-[rgb(var(--oc-accent-rgb,225,6,19))] hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.1)] transition shrink-0"
                  title="Убрать из плейлиста"
                  onClick={(e) => {
                    e.stopPropagation();
                    lpSetTracks(playlist.id, playlist.tracks.filter((x) => x.id !== t.id));
                  }}
                >
                  <CloseIcon size={13} />
                </button>
              </Reorder.Item>
            ))}
          </Reorder.Group>
        )}
      </div>

      {dupOpen && (
        <DuplicatesModal
          tracks={playlist.tracks}
          onClose={() => setDupOpen(false)}
          onApply={(next) => lpSetTracks(playlist.id, next)}
        />
      )}
    </>
  );
}

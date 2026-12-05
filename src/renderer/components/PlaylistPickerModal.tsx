// Модалка «Добавить в плейлист»: список плейлистов пользователя + создание нового.
// Если SoundCloud не разрешил запись — кнопка в меню уже скрыта; здесь дополнительная защита.
// После добавления трек локально дописывается в плейлист (счётчик и список обновляются сразу).
import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";
import { useApp } from "../store";
import { pluralTracks } from "../lib/format";
import { CheckIcon, CloseIcon, ListPlusIcon, MusicNoteIcon, PlusIcon, Spinner } from "./Icons";

export function PlaylistPickerModal() {
  const pickerFor = useApp((s) => s.pickerFor);
  const playlists = useApp((s) => s.playlists);
  const playlistsLoading = useApp((s) => s.playlistsLoading);
  const closePicker = useApp((s) => s.closePicker);
  const addTrackToPlaylist = useApp((s) => s.addTrackToPlaylist);
  const removeTrackFromPlaylist = useApp((s) => s.removeTrackFromPlaylist);
  const createPlaylist = useApp((s) => s.createPlaylist);
  // локальные плейлисты (без входа)
  const localPlaylists = useApp((s) => s.localPlaylists);
  const lpAddTrack = useApp((s) => s.lpAddTrack);
  const lpSetTracks = useApp((s) => s.lpSetTracks);
  const lpCreate = useApp((s) => s.lpCreate);
  const [newTitle, setNewTitle] = useState("");
  const [newLocalTitle, setNewLocalTitle] = useState("");
  const [busyId, setBusyId] = useState<number | "new" | null>(null);

  const track = pickerFor;
  const trackId = track?.id ?? null;

  const pick = (playlistId: number) => {
    if (busyId != null || trackId == null) return;
    setBusyId(playlistId);
    void addTrackToPlaylist(playlistId, trackId).finally(() => setBusyId(null));
  };

  const createNew = () => {
    const title = newTitle.trim();
    if (!title || busyId != null || trackId == null) return;
    setBusyId("new");
    void createPlaylist(title)
      .then((created) => {
        if (created) return addTrackToPlaylist(created.id, trackId);
      })
      .finally(() => {
        setBusyId(null);
        setNewTitle("");
      });
  };

  return (
    <AnimatePresence>
      {trackId != null && (
        <motion.div
          key="playlist-picker"
          className="fixed inset-0 z-[60] flex items-center justify-center p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          <div className="absolute inset-0 bg-black/72" onClick={closePicker} />

          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 24 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 16 }}
            transition={{ type: "spring", stiffness: 320, damping: 28 }}
            className="glass glass-blur relative w-[min(460px,92vw)] max-h-[70vh] p-5 flex flex-col glow-ring"
          >
            <div className="flex items-center justify-between gap-3 shrink-0 mb-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-[rgba(var(--oc-accent-rgb,225,6,19),0.15)] border border-[rgba(var(--oc-accent-rgb,225,6,19),0.35)] flex items-center justify-center text-[rgb(var(--oc-accent-rgb,225,6,19))] shrink-0">
                  <ListPlusIcon size={17} />
                </span>
                <div className="min-w-0">
                  <div className="font-bold text-[15px]">Добавить в плейлист</div>
                  {track && <div className="text-[12px] text-white/50 truncate">{track.title}</div>}
                </div>
              </div>
              <button
                className="p-2 rounded-xl text-white/60 hover:text-white hover:bg-white/[0.08] transition"
                title="Закрыть"
                onClick={closePicker}
              >
                <CloseIcon size={16} />
              </button>
            </div>

            {/* создание нового плейлиста */}
            <div className="flex items-center gap-2 mb-3 shrink-0">
              <input
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") createNew();
                }}
                placeholder="Новый плейлист…"
                maxLength={100}
                className="flex-1 h-10 rounded-xl bg-white/[0.06] border border-white/[0.09] px-3.5 text-[13px] text-white placeholder-white/35 outline-none focus:border-[rgba(var(--oc-accent-rgb,225,6,19),0.6)] transition"
              />
              <button
                className="h-10 px-4 rounded-xl text-[12.5px] font-bold text-white flex items-center gap-1.5 transition disabled:opacity-50"
                style={{ background: "linear-gradient(135deg, rgb(var(--oc-accent-rgb, 225, 6, 19)), color-mix(in srgb, rgb(var(--oc-accent-rgb, 225, 6, 19)) 70%, #000))" }}
                disabled={!newTitle.trim() || busyId != null}
                onClick={createNew}
              >
                {busyId === "new" ? <Spinner size={13} /> : <PlusIcon size={14} />}
                Создать
              </button>
            </div>

            {/* локальные плейлисты — без входа */}
            {track && (
              <div className="shrink-0 mb-1">
                <div className="text-[10px] uppercase tracking-[0.14em] text-white/40 font-semibold mb-1.5 px-1">Мои плейлисты (локальные)</div>
                <div className="flex items-center gap-2 mb-2">
                  <input
                    value={newLocalTitle}
                    onChange={(e) => setNewLocalTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && newLocalTitle.trim()) {
                        const pl = lpCreate(newLocalTitle.trim());
                        lpAddTrack(pl.id, track);
                        setNewLocalTitle("");
                        closePicker();
                        useApp.getState().toast(`Добавлено в «${pl.title}»`, "success");
                      }
                    }}
                    placeholder="Новый локальный плейлист…"
                    maxLength={100}
                    className="flex-1 h-9 rounded-xl bg-white/[0.06] border border-white/[0.09] px-3 text-[12.5px] text-white placeholder-white/35 outline-none focus:border-[rgba(var(--oc-accent-rgb,225,6,19),0.6)] transition"
                  />
                  <button
                    className="h-9 px-3 rounded-xl text-[12px] font-bold text-white bg-[rgba(var(--oc-accent-rgb,225,6,19),0.8)] hover:bg-[rgb(var(--oc-accent-rgb,225,6,19))] transition disabled:opacity-50 flex items-center gap-1"
                    disabled={!newLocalTitle.trim()}
                    onClick={() => {
                      if (!newLocalTitle.trim()) return;
                      const pl = lpCreate(newLocalTitle.trim());
                      lpAddTrack(pl.id, track);
                      setNewLocalTitle("");
                      closePicker();
                      useApp.getState().toast(`Добавлено в «${pl.title}»`, "success");
                    }}
                  >
                    <PlusIcon size={13} />
                    Создать
                  </button>
                </div>
                {localPlaylists.length > 0 && (
                  <div className="max-h-[150px] overflow-y-auto thin-scroll pr-1 flex flex-col gap-1">
                    {localPlaylists.map((p) => {
                      const hasTrack = p.tracks.some((t) => t.id === trackId);
                      return (
                        <button
                          key={p.id}
                          className={`flex items-center gap-2.5 p-1.5 rounded-xl border text-left transition ${
                            hasTrack
                              ? "border-white/[0.06] opacity-70 hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.12)] hover:opacity-100"
                              : "border-transparent hover:bg-white/[0.06] hover:border-[rgba(var(--oc-accent-rgb,225,6,19),0.35)]"
                          }`}
                          title={hasTrack ? "Убрать из плейлиста" : undefined}
                          onClick={() => {
                            if (!track) return;
                            if (hasTrack) {
                              // повторный клик по плейлисту с этим треком — убираем трек
                              lpSetTracks(
                                p.id,
                                p.tracks.filter((x) => x.id !== track.id),
                              );
                              useApp.getState().toast(`Убрано из «${p.title}»`, "success");
                              return;
                            }
                            lpAddTrack(p.id, track);
                            closePicker();
                            useApp.getState().toast(`Добавлено в «${p.title}»`, "success");
                          }}
                        >
                          <MusicNoteIcon size={16} className="text-white/45 shrink-0" />
                          <span className="flex-1 min-w-0 text-[12.5px] font-semibold truncate">{p.title}</span>
                          <span className="text-[10.5px] text-white/40 shrink-0 tabular-nums">{p.tracks.length}</span>
                          {hasTrack && <CheckIcon size={14} className="text-[rgb(var(--oc-accent-rgb,225,6,19))] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* список плейлистов SoundCloud */}
            <div className="flex-1 min-h-0 overflow-y-auto pr-1 flex flex-col gap-1.5">
              {playlistsLoading && !playlists.length ? (
                <div className="flex justify-center py-8">
                  <Spinner />
                </div>
              ) : !playlists.length ? (
                <div className="flex flex-col items-center gap-2 py-8 text-white/45 text-[13px]">
                  <MusicNoteIcon size={30} />
                  Плейлистов пока нет — создайте первый выше
                </div>
              ) : (
                playlists.map((p) => {
                  const hasTrack = p.tracks?.some((t) => t.id === trackId) ?? false;
                  return (
                    <button
                      key={p.id}
                      className={`flex items-center gap-3 p-2 rounded-xl border transition text-left ${
                        hasTrack
                          ? "border-white/[0.06] opacity-70 hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.12)] hover:opacity-100"
                          : "border-transparent hover:bg-white/[0.06] hover:border-[rgba(var(--oc-accent-rgb,225,6,19),0.35)]"
                      }`}
                      title={hasTrack ? "Убрать из плейлиста" : undefined}
                      onClick={() => {
                        if (busyId != null || trackId == null) return;
                        if (hasTrack) {
                          // повторный клик по плейлисту с этим треком — убираем трек
                          setBusyId(p.id);
                          void removeTrackFromPlaylist(p.id, trackId).finally(() => {
                            setBusyId(null);
                            closePicker();
                          });
                          return;
                        }
                        pick(p.id);
                      }}
                    >
                      <MusicNoteIcon size={18} className="text-white/50 shrink-0" />
                      <span className="flex-1 min-w-0">
                        <span className="block text-[13px] font-semibold truncate">{p.title}</span>
                        <span className="block text-[11px] text-white/45">
                          {p.track_count} {pluralTracks(p.track_count)}
                        </span>
                      </span>
                      {hasTrack ? (
                        <CheckIcon size={15} className="text-[rgb(var(--oc-accent-rgb,225,6,19))] shrink-0" />
                      ) : busyId === p.id ? (
                        <Spinner size={14} />
                      ) : null}
                    </button>
                  );
                })
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

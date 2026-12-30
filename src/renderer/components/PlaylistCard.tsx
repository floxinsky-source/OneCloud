import { Bookmark, BookmarkCheck, HardDrive, Play } from "lucide-react";
import { useApp } from "../store";
import { formatMs, pluralTracks } from "../lib/format";
import { Cover } from "./Cover";
import type { ScPlaylist } from "../../shared/types";

const app = useApp.getState;

export function PlaylistTabs({local = false}: {local?: boolean}) {
  return <div className="oc-segments" role="group" aria-label="Виды плейлистов">
    <button aria-pressed={!local} onClick={()=>app().setPage("playlists")}><Bookmark size={15}/>Коллекция</button>
    <button aria-pressed={local} onClick={()=>app().setPage("mine")}><HardDrive size={15}/>На устройстве</button>
  </div>;
}

export function SavePlaylistButton({playlist, label}: {playlist: ScPlaylist; label?: boolean}) {
  const saved = useApp(s=>s.savedPlaylists.some(p=>p.id===playlist.id));
  const owner = useApp(s=>s.profile?.id === playlist.user?.id && Boolean(s.profile));
  if (owner && !saved) return null;
  const Icon = saved ? BookmarkCheck : Bookmark;
  return <button className={label?"oc-secondary":"oc-icon"} aria-pressed={saved}
    aria-label={saved ? "Убрать из сохранённых" : "Сохранить плейлист"}
    onClick={e=>{ e.stopPropagation(); app().toggleSavedPlaylist(playlist); }}>
    <Icon size={18}/>{label && (saved ? "Сохранено" : "Сохранить")}
  </button>;
}

export function PlaylistCard({playlist}: {playlist: ScPlaylist; index?: number}) {
  const count = playlist.track_count || playlist.tracks?.length || 0;
  return <article className="oc-list-card">
    <button className="oc-card-info" onClick={()=>void app().openPlaylistPage(playlist)}>
      <Cover url={playlist.artwork_url || playlist.tracks?.[0]?.artwork_url} id={playlist.id} className="oc-list-cover" size="t120x120"/>
      <span>
        <strong>{playlist.title}</strong>
        <small>{playlist.user?.username || "SoundCloud"}</small>
        <small>{count} {pluralTracks(count)}{playlist.duration>0 && " · " + formatMs(playlist.duration)}</small>
      </span>
    </button>
    <SavePlaylistButton playlist={playlist}/>
    {count>0 && <button className="oc-icon oc-quick-play" aria-label="Играть плейлист"
      onClick={()=>void app().playPlaylist(playlist)}><Play size={16} fill="currentColor"/></button>}
  </article>;
}

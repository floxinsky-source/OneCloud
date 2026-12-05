// Карточка плейлиста: обложка, название, автор, количество треков, клик открывает страницу.
import { motion } from "framer-motion";
import { useApp } from "../store";
import { formatMs, pluralTracks } from "../lib/format";
import { Cover } from "./Cover";
import { PlayIcon } from "./Icons";
import type { ScPlaylist } from "../../shared/types";

interface PlaylistCardProps {
  playlist: ScPlaylist;
  index?: number;
}

export function PlaylistCard({ playlist, index = 0 }: PlaylistCardProps) {
  const openPlaylistPage = useApp((s) => s.openPlaylistPage);
  const playPlaylist = useApp((s) => s.playPlaylist);
  const tracks = playlist.tracks ?? [];

  return (
    <motion.div
      initial={{ opacity: 0, y: 18, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 300, damping: 26, delay: Math.min(index * 0.045, 0.5) }}
      className="glass glass-hover p-3 flex items-center gap-3 cursor-pointer group"
      onClick={() => void openPlaylistPage(playlist)}
      title={playlist.title}
    >
      <Cover url={playlist.artwork_url} id={playlist.id} className="w-16 h-16 rounded-xl shrink-0" size="t120x120" />

      <div className="min-w-0 flex-1">
        <div className="text-[14px] font-bold truncate">{playlist.title}</div>
        <div className="text-[12.5px] text-white/55 truncate mt-0.5">{playlist.user?.username ?? "—"}</div>
        <div className="text-[11px] text-white/40 mt-1 flex items-center gap-2.5 tabular-nums">
          <span>
            {playlist.track_count} {pluralTracks(playlist.track_count)}
          </span>
          <span className="w-1 h-1 rounded-full bg-white/25" />
          <span>{formatMs(playlist.duration)}</span>
        </div>
      </div>

      {tracks.length > 0 && (
        <motion.button
          title="Играть плейлист"
          className="w-10 h-10 rounded-full flex items-center justify-center text-white shrink-0"
          style={{ background: "linear-gradient(135deg, rgb(var(--oc-accent-rgb, 225, 6, 19)), color-mix(in srgb, rgb(var(--oc-accent-rgb, 225, 6, 19)) 70%, #000))", boxShadow: "0 4px 18px rgba(var(--oc-accent-rgb, 225, 6, 19),0.45)" }}
          whileTap={{ scale: 0.88 }}
          whileHover={{ scale: 1.08 }}
          transition={{ type: "spring", stiffness: 500, damping: 22 }}
          onClick={(e) => {
            e.stopPropagation();
            // playPlaylist сам докачивает полный плейлист, если треки — заглушки
            void playPlaylist(playlist);
          }}
        >
          <PlayIcon size={17} className="translate-x-[1px]" />
        </motion.button>
      )}
    </motion.div>
  );
}

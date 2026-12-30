// Страница артиста: аватар, описание, город/теги/соцсети, подписка,
// кнопки Играть/Перемешать, вкладки «Треки» (по популярности) и «Альбомы и плейлисты».
import { motion } from "framer-motion";
import { useMemo, useState } from "react";
import { api } from "../api";
import { useApp } from "../store";
import { Cover } from "../components/Cover";
import { PlaylistCard } from "../components/PlaylistCard";
import { Skeleton } from "../components/Skeleton";
import { TrackCard } from "../components/TrackCard";
import {
  ChevronLeftIcon,
  CheckIcon,
  ExternalIcon,
  PlayIcon,
  ShuffleIcon,
  Spinner,
} from "../components/Icons";
import { formatCount, pluralTracks } from "../lib/format";
import type { ScPlaylist, ScTrack } from "../../shared/types";

type Tab = "tracks" | "playlists";

export function ArtistPage() {
  const artist = useApp((s) => s.artist);
  const loading = useApp((s) => s.artistLoading);
  const tracks = useApp((s) => s.artistTracks);
  const tracksLoading = useApp((s) => s.artistTracksLoading);
  const playlists = useApp((s) => s.artistPlaylists);
  const playlistsLoading = useApp((s) => s.artistPlaylistsLoading);
  const following = useApp((s) => s.following);
  const profile = useApp((s) => s.profile);
  const playTracks = useApp((s) => s.playTracks);
  const toggleFollow = useApp((s) => s.toggleFollow);
  const loadArtistPlaylists = useApp((s) => s.loadArtistPlaylists);
  const goBack = useApp((s) => s.goBack);
  const [tab, setTab] = useState<Tab>("tracks");

  // популярные треки: сортируем по прослушиваниям
  const popular = useMemo(
    () => [...tracks].sort((a, b) => (b.playback_count ?? 0) - (a.playback_count ?? 0)),
    [tracks],
  );
  const avatar = artist?.avatar_url?.replace("-large.", "-t500x500.") ?? null;
  const profiles = Object.entries(artist?.web_profiles ?? {});

  const pickTab = (t: Tab) => {
    setTab(t);
    if (t === "playlists") void loadArtistPlaylists();
  };

  const openExternalUrl = (url: string) => api().openExternal(url);

  if (loading && !artist) {
    return (
      <div className="h-full overflow-y-auto thin-scroll px-8 py-6">
        <div className="flex gap-6 items-center">
          <Skeleton className="w-[180px] h-[180px] rounded-3xl" />
          <div className="flex flex-col gap-3">
            <Skeleton className="w-64 h-8 rounded-xl" />
            <Skeleton className="w-40 h-5 rounded-lg" />
          </div>
        </div>
      </div>
    );
  }
  if (!artist) return null;

  const play = (list: ScTrack[], start: number) => playTracks(list, start);

  return (
    <div className="h-full overflow-y-auto thin-scroll">
      {/* шапка */}
      <div className="relative">
        <div
          className="absolute inset-0 h-72"
          style={{
            background: `linear-gradient(180deg, rgba(var(--oc-accent-rgb,225,6,19),0.28), transparent)`,
          }}
        />
        <div className="relative px-8 pt-6 pb-2 flex items-start gap-6">
          <button
            className="mt-1 p-2 rounded-xl text-white/50 hover:text-white hover:bg-white/[0.09] transition shrink-0"
            aria-label="Назад"
            onClick={goBack}
          >
            <ChevronLeftIcon size={20} />
          </button>
          <div className="relative w-[168px] h-[168px] shrink-0">
            <Cover url={avatar} id={null} className="w-full aspect-square rounded-3xl"
              style={{ boxShadow: "0 22px 70px -16px rgba(var(--oc-accent-rgb,225,6,19),0.55)" }} />
          </div>
          <div className="min-w-0 flex-1 flex flex-col gap-2.5 pt-2">
            <div className="flex items-center gap-2">
              {artist.verified && <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-[rgba(var(--oc-accent-rgb,225,6,19),0.35)]">ПОДТВЕРЖДЁН</span>}
              <span className="text-[11px] font-extrabold tracking-[0.18em] text-white/45">АРТИСТ</span>
            </div>
            <h1 className="text-[30px] leading-tight font-black truncate">{artist.username}</h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-white/55">
              <span>{formatCount(artist.followers_count ?? 0)} подписчиков</span>
              <span>{formatCount(artist.track_count ?? 0)} {pluralTracks(artist.track_count ?? 0)}</span>
              {artist.playlist_count ? <span>{formatCount(artist.playlist_count)} плейлистов</span> : null}
              {(artist.city || artist.country) && <span>{[artist.city, artist.country].filter(Boolean).join(", ")}</span>}
            </div>
            {artist.description ? (
              <p className="text-[12.5px] text-white/60 leading-relaxed max-w-[640px] line-clamp-3">{artist.description}</p>
            ) : null}
            {artist.tags?.length ? (
              <div className="flex flex-wrap gap-1.5">
                {artist.tags.slice(0, 8).map((t) => (
                  <span key={t} className="px-2 py-0.5 rounded-md text-[11px] bg-white/[0.08] border border-white/[0.1] text-white/60">#{t}</span>
                ))}
              </div>
            ) : null}
            <div className="flex flex-wrap items-center gap-2.5 mt-1.5">
              <motion.button
                whileTap={{ scale: 0.95 }}
                className="px-5 py-2.5 rounded-xl text-[13px] font-extrabold text-white flex items-center gap-2 disabled:opacity-50"
                style={{ background: "linear-gradient(135deg, var(--oc-accent, rgb(var(--oc-accent-rgb, 225, 6, 19))), rgba(var(--oc-accent-rgb,225,6,19),0.7))" }}
                disabled={!popular.length}
                onClick={() => play(popular, 0)}
              >
                <PlayIcon size={15} />
                Играть
              </motion.button>
              <motion.button
                whileTap={{ scale: 0.95 }}
                className="px-4 py-2.5 rounded-xl text-[13px] font-bold text-white/85 bg-white/[0.08] border border-white/[0.14] hover:bg-white/[0.14] transition flex items-center gap-2 disabled:opacity-50"
                disabled={!popular.length}
                onClick={() => play([...popular].sort(() => Math.random() - 0.5), 0)}
              >
                <ShuffleIcon size={15} />
                Перемешать
              </motion.button>
              {profile && following != null && (
                <motion.button
                  whileTap={{ scale: 0.95 }}
                  className={`px-4 py-2.5 rounded-xl text-[13px] font-bold transition flex items-center gap-2 ${
                    following ? "text-white bg-[rgba(var(--oc-accent-rgb,225,6,19),0.28)] border border-[rgba(var(--oc-accent-rgb,225,6,19),0.55)]" : "text-white/85 bg-white/[0.08] border border-white/[0.14] hover:bg-white/[0.14]"
                  }`}
                  onClick={() => void toggleFollow()}
                >
                  {following && <CheckIcon size={14} />}
                  {following ? "Вы подписаны" : "Подписаться"}
                </motion.button>
              )}
              {artist.permalink_url && (
                <button
                  className="p-2.5 rounded-xl text-white/45 hover:text-white hover:bg-white/[0.09] transition"
                  aria-label="Открыть на SoundCloud"
                  onClick={() => artist.permalink_url && api().openExternal(artist.permalink_url)}
                >
                  <ExternalIcon size={15} />
                </button>
              )}
            </div>
            {profiles.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-1">
                {profiles.map(([net, url]) => (
                  <button
                    key={net}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-white/60 bg-white/[0.06] border border-white/[0.12] hover:text-white hover:bg-white/[0.12] transition"
                    onClick={() => openExternalUrl(url)}
                  >
                    {net}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* вкладки */}
      <div className="px-8 pt-4">
        <div className="flex items-center gap-1 p-1 w-fit rounded-2xl bg-white/[0.06] border border-white/[0.1]">
          {(["tracks", "playlists"] as Tab[]).map((t) => (
            <button
              key={t}
              className={`px-4 py-1.5 rounded-xl text-[12.5px] font-bold transition ${
                tab === t ? "text-white bg-[rgba(var(--oc-accent-rgb,225,6,19),0.3)]" : "text-white/50 hover:text-white/85"
              }`}
              onClick={() => pickTab(t)}
            >
              {t === "tracks" ? "Треки" : "Альбомы и плейлисты"}
            </button>
          ))}
        </div>
      </div>

      <div className="px-8 py-5">
        {tab === "tracks" ? (
          tracksLoading ? (
            <div className="flex items-center gap-3 text-white/50 py-10"><Spinner /><span className="text-sm">Загружаем треки…</span></div>
          ) : popular.length ? (
            <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))" }}>
              {popular.slice(0, 40).map((t, i) => (
                <TrackCard key={t.id} track={t} index={i} list={popular} listIndex={i} />
              ))}
            </div>
          ) : (
            <div className="text-white/45 text-sm py-10">У артиста пока нет доступных треков.</div>
          )
        ) : playlistsLoading ? (
          <div className="flex items-center gap-3 text-white/50 py-10"><Spinner /><span className="text-sm">Загружаем альбомы…</span></div>
        ) : playlists.length ? (
          <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))" }}>
            {playlists.map((p: ScPlaylist) => (
              <PlaylistCard key={p.id} playlist={p} />
            ))}
          </div>
        ) : (
          <div className="text-white/45 text-sm py-10">Альбомов и плейлистов нет.</div>
        )}
      </div>
    </div>
  );
}

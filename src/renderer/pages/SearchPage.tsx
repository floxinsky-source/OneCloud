// Поиск: вкладки Треки/Плейлисты/Исполнители/Часть текста (поиск песни по строчке
// через LRCLIB), карточки результатов, распознавание вставленной ссылки SoundCloud,
// «Показать ещё» при наличии next. Поле поиска — в шапке.
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { api } from "../api";
import { useApp } from "../store";
import { Cover } from "../components/Cover";
import { SC_LINK } from "../store/slices/search";
import { readableMessage } from "../lib/message";
import { formatCount, formatTime } from "../lib/format";
import { PlaylistCard } from "../components/PlaylistCard";
import { SkeletonGrid } from "../components/Skeleton";
import { TrackCard } from "../components/TrackCard";
import { LinkIcon, LyricsIcon, SearchIcon, Spinner } from "../components/Icons";
import type { LineSearchResult, ScPlaylist, ScTrack, ScUser, SearchType } from "../../shared/types";

const TABS: { key: SearchType; label: string }[] = [
  { key: "tracks", label: "Треки" },
  { key: "playlists", label: "Плейлисты" },
  { key: "users", label: "Исполнители" },
];


function UserCard({ user, index }: { user: ScUser; index: number }) {
  return (
    <motion.button type="button"
      onClick={()=>void useApp.getState().openArtistPage(user.id)}
      initial={{ opacity: 0, y: 18, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 300, damping: 26, delay: Math.min(index * 0.045, 0.5) }}
      className="glass glass-hover text-left p-3 flex items-center gap-3 cursor-pointer"
      aria-label={user.username}
    >
      <Cover url={user.avatar_url} id={user.id} size="t120x120" className="w-16 h-16 rounded-full shrink-0"/>
      <div className="min-w-0 flex-1">
        <div className="text-[14px] font-bold truncate flex items-center gap-1.5">
          {user.username}
          {user.verified && <span className="text-[rgb(var(--oc-accent-rgb,225,6,19))] text-[11px] font-extrabold"><svg width="1em" height="1em" viewBox="0 0 24 24" fill="currentColor" style={{ display: "inline", verticalAlign: "-0.12em" }}><path d="M9 17.6 3.8 12.4l2-2L9 13.6l9.2-9.2 2 2Z" /></svg></span>}
        </div>
        <div className="text-[12.5px] text-white/55 mt-0.5">{formatCount(user.followers_count)} подписчиков</div>
        {typeof user.track_count === "number" && (
          <div className="text-[11px] text-white/40 mt-1">{user.track_count} треков</div>
        )}
      </div>
    </motion.button>
  );
}

function SearchEmpty({ isLink }: { isLink: boolean }) {
  return (
    <div className="h-full flex flex-col items-center justify-center gap-5 text-center">
      <motion.div
        className="w-16 h-16 rounded-2xl glass flex items-center justify-center text-white/70"
        animate={{ y: [0, -10, 0] }}
        transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
      >
        {isLink ? <LinkIcon size={26} /> : <SearchIcon size={26} />}
      </motion.div>
      <div>
        <div className="text-[17px] font-bold">{isLink ? "Ссылка SoundCloud" : "Что ищем?"}</div>
        <p className="text-[13px] text-white/50 mt-1.5 max-w-[380px] leading-relaxed">
          {isLink
            ? "Нажми Enter, чтобы включить трек или открыть плейлист."
            : "Введи запрос в поиске сверху — треки, плейлисты или исполнителей. Можно вставить ссылку SoundCloud."}
        </p>
      </div>
    </div>
  );
}

/** Запрос есть, результатов нет: отдельное состояние с подсказками. */
function SearchNoResults({ query, tab }: { query: string; tab: SearchType }) {
  const setQuery = useApp((s) => s.setQuery);
  const suggestions = ["lofi", "hip hop", "rock", "electronic", "jazz"];
  return (
    <div className="h-full flex flex-col items-center justify-center gap-5 text-center">
      <motion.div
        className="w-16 h-16 rounded-2xl glass flex items-center justify-center text-white/45"
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 320, damping: 26 }}
      >
        <SearchIcon size={26} />
      </motion.div>
      <div>
        <div className="text-[17px] font-bold">Ничего не нашлось</div>
        <p className="text-[13px] text-white/50 mt-1.5 max-w-[380px] leading-relaxed">
          По запросу «{query}» в разделе «{tab === "tracks" ? "Треки" : tab === "playlists" ? "Плейлисты" : "Исполнители"}» пусто.
          Проверь опечатки или попробуй популярное:
        </p>
      </div>
      <div className="flex items-center gap-2 flex-wrap justify-center max-w-[420px]">
        {suggestions.map((s) => (
          <button
            key={s}
            className="px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold text-white/70 bg-white/[0.06] border border-white/[0.1] hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.18)] hover:border-[rgba(var(--oc-accent-rgb,225,6,19),0.45)] hover:text-white transition"
            onClick={() => setQuery(s)}
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}

export function SearchPage() {
  const query = useApp((s) => s.query);
  const searchTab = useApp((s) => s.searchTab);
  const setSearchTab = useApp((s) => s.setSearchTab);
  const results = useApp((s) => s.results);
  const searching = useApp((s) => s.searching);
  const loadMoreSearch = useApp((s) => s.loadMoreSearch);
  const setQuery = useApp((s) => s.setQuery);
  const runSearch = useApp((s) => s.runSearch);

  // локальная вкладка «Часть текста»: поиск песни по строчке из текста (LRCLIB)
  const lyricMode=useApp(s=>s.lineSearch);
  const setLyricMode=useApp(s=>s.setLineSearch);
  const error=useApp(s=>s.searchError);
  const [lineResults, setLineResults] = useState<LineSearchResult[]>([]);
  const [lineLoading, setLineLoading] = useState(false);
  const [lineError, setLineError] = useState("");

  useEffect(() => {
    if (!lyricMode) return;
    const q = query.trim().replace(/["«»]+/g, "").trim();
    let cancelled=false;
    if (q.length < 8) {
      setLineLoading(false);
      setLineResults([]);
      setLineError(q ? "Вставь строку подлиннее (от ~8 символов, минимум два слова)" : "");
      return;
    }
    // дебаунс 500мс: LRCLIB не любит частые запросы, а текст печатается посимвольно
    setLineLoading(true);
    setLineError("");
    const timer = window.setTimeout(() => {
      void api()
        .findLyricsByLine(q)
        .then((r) => {
          if(cancelled)return;
          setLineResults(r);
          if (!r.length) setLineError("Ни одна песня не подошла. Попробуй другую строчку или проверь слова");
        })
        .catch((err: Error) => {if(!cancelled)setLineError(readableMessage(err.message))})
        .finally(()=>{if(!cancelled)setLineLoading(false)});
    }, 500);
    return ()=>{cancelled=true;window.clearTimeout(timer)};
  }, [lyricMode, query]);

  const entry = results[searchTab];
  const items = (entry?.items ?? []) as ScTrack[] | ScPlaylist[] | ScUser[];
  const isLink = SC_LINK.test(query.trim());
  const empty = !query.trim() && !searching;

  return (
    <div className="h-full flex flex-col px-6 py-5 gap-4 min-h-0">
      {/* вкладки */}
      <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
        {TABS.map((t) => {
          const active = !lyricMode && t.key === searchTab;
          return (
            <button
              key={t.key}
              className={`relative px-4 py-2 rounded-xl text-[13px] font-semibold transition ${
                active ? "text-white" : "text-white/50 hover:text-white/85"
              }`}
              onClick={() => {
                setSearchTab(t.key);
              }}
            >
              {active && (
                <motion.span
                  layoutId="search-tab"
                  className="absolute inset-0 rounded-xl bg-[rgba(var(--oc-accent-rgb,225,6,19),0.18)] border border-[rgba(var(--oc-accent-rgb,225,6,19),0.45)]"
                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                />
              )}
              <span className="relative z-10">{t.label}</span>
            </button>
          );
        })}
        <button
          className={`relative px-4 py-2 rounded-xl text-[13px] font-semibold flex items-center gap-1.5 transition ${
            lyricMode ? "text-white" : "text-white/50 hover:text-white/85"
          }`}
          aria-label="Вставь строчку из песни — найдём трек по тексту"
          aria-pressed={lyricMode} onClick={()=>setLyricMode(!lyricMode)}
        >
          {lyricMode && (
            <motion.span
              layoutId="search-tab"
              className="absolute inset-0 rounded-xl bg-[rgba(var(--oc-accent-rgb,225,6,19),0.18)] border border-[rgba(var(--oc-accent-rgb,225,6,19),0.45)]"
              transition={{ type: "spring", stiffness: 420, damping: 32 }}
            />
          )}
          <LyricsIcon size={14} className="relative z-10" />
          <span className="relative z-10">Часть текста</span>
        </button>
        {searching && !lyricMode && (
          <span className="ml-2 flex items-center gap-2 text-[12px] text-white/45">
            <Spinner size={14} /> ищем…
          </span>
        )}
      </div>

      {/* результаты */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-1">
        {lyricMode ? (
          <div className="flex flex-col gap-3">
            <p className="text-[12.5px] text-white/45 leading-relaxed max-w-[620px]">
              Песня застряла в голове, но название неизвестно? Вставь строчку из текста — найдём кандидатов
              по базе LRCLIB, дальше одним кликом ищем их на SoundCloud.
            </p>
            {lineLoading && (
              <div className="flex items-center gap-2 text-[13px] text-white/50 py-6 justify-center">
                <Spinner size={16} /> ищем по тексту…
              </div>
            )}
            {!lineLoading && lineError && (
              <div className="text-[13px] text-white/55 py-4 text-center">{lineError}</div>
            )}
            {!lineLoading &&
              lineResults.map((r, i) => (
                <motion.button
                  key={`${r.title}-${r.artist}-${i}`}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(i * 0.04, 0.4) }}
                  className="glass glass-hover p-3.5 text-left"
                  onClick={() => {
                    setQuery(`${r.artist} ${r.title}`);
                    setSearchTab("tracks");
                  }}
                >
                  <div className="flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-[14px] font-bold truncate">
                        {r.title}
                        <span className="text-white/45 font-semibold"> · {r.artist}</span>
                        {r.synced && (
                          <span className="ml-2 px-1.5 py-0.5 rounded-md text-[10px] font-extrabold text-[rgb(var(--oc-accent-rgb,225,6,19))] bg-[rgba(var(--oc-accent-rgb,225,6,19),0.14)] border border-[rgba(var(--oc-accent-rgb,225,6,19),0.4)]">
                            синхронный LRC
                          </span>
                        )}
                      </div>
                      <div className="text-[11.5px] text-white/40 mt-0.5">
                        {r.duration ? formatTime(r.duration) : null}
                        {r.album ? ` · ${r.album}` : ""}
                      </div>
                    </div>
                    <span className="text-[12px] font-semibold text-[rgb(var(--oc-accent-rgb,225,6,19))] shrink-0">
                      Найти на SoundCloud →
                    </span>
                  </div>
                  {r.preview.length > 0 && (
                    <div className="text-[12px] text-white/50 mt-2 leading-relaxed line-clamp-2">
                      {r.preview.join(" · ")}
                    </div>
                  )}
                </motion.button>
              ))}
          </div>
        ) : empty ? (
          <SearchEmpty isLink={false} />
        ) : isLink && !error && !searching ? (
          <SearchEmpty isLink />
        ) : error ? (
          <div className="flex flex-col items-center justify-center gap-4 h-full text-white/70" role="alert">
            {error}<button className="oc-secondary" onClick={()=>void runSearch()}>Повторить поиск</button>
          </div>
        ) : items.length === 0 && searching ? (
          <SkeletonGrid rows={6} />
        ) : items.length === 0 && !searching ? (
          <SearchNoResults query={query.trim()} tab={searchTab} />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              {searchTab === "tracks" &&
                (items as ScTrack[]).map((t, i) => (
                  // ключ с индексом: один и тот же трек может прийти на разных страницах
                  <TrackCard key={`${t.id}-${i}`} track={t} index={i} list={items as ScTrack[]} listIndex={i} />
                ))}
              {searchTab === "playlists" &&
                (items as ScPlaylist[]).map((p, i) => (
                  <PlaylistCard key={`${p.id}-${i}`} playlist={p} index={i} />
                ))}
              {searchTab === "users" &&
                (items as ScUser[]).map((u, i) => <UserCard key={`${u.id}-${i}`} user={u} index={i} />)}
            </div>

            {entry?.next && (
              <div className="flex justify-center py-5">
                <button
                  className="px-6 py-2.5 rounded-xl text-[13px] font-bold text-white/85 bg-white/[0.06] border border-white/[0.1] hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.25)] hover:border-[rgba(var(--oc-accent-rgb,225,6,19),0.5)] transition flex items-center gap-2"
                  onClick={() => void loadMoreSearch()}
                  disabled={searching}
                >
                  {searching ? <Spinner size={14} /> : null}
                  Показать ещё
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

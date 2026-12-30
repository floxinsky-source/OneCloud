// Лента подписок (новые треки тех, на кого подписан) и чарты SoundCloud
// по жанрам. Обе страницы — списки треков в общем стиле библиотеки.
import { useEffect } from "react";
import { useApp } from "../store";
import { Skeleton } from "../components/Skeleton";
import { TrackCard } from "../components/TrackCard";
import { ChevronLeftIcon, RefreshIcon } from "../components/Icons";
import { formatCount } from "../lib/format";
import type { ScTrack } from "../../shared/types";

/** Название в шапке + кнопка назад + кнопка «Обновить». */
function PageHead({ title, onBack, onRefresh, refreshing }: { title: string; onBack?: () => void; onRefresh?: () => void; refreshing?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      {onBack && (
        <button className="p-2 rounded-xl text-white/50 hover:text-white hover:bg-white/[0.09] transition" aria-label="Назад" onClick={onBack}>
          <ChevronLeftIcon size={20} />
        </button>
      )}
      <h1 className="text-[26px] font-black leading-tight">{title}</h1>
      {onRefresh && (
        <button
          className="p-2 rounded-xl text-white/50 hover:text-white hover:bg-white/[0.09] transition"
          aria-label="Обновить"
          onClick={onRefresh}
          disabled={refreshing}
        >
          <RefreshIcon size={16} className={refreshing ? "animate-spin" : ""} />
        </button>
      )}
    </div>
  );
}

function TrackGrid({ items, loading, empty }: { items: ScTrack[]; loading: boolean; empty: string }) {
  if (loading) {
    return (
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))" }}>
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-[72px] rounded-2xl" />
        ))}
      </div>
    );
  }
  if (!items.length) return <div className="text-white/45 text-sm py-8">{empty}</div>;
  return (
    <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))" }}>
      {items.map((t, i) => (
        <TrackCard key={`${t.id}-${i}`} track={t} index={i} list={items} listIndex={i} />
      ))}
    </div>
  );
}

export function FeedPage() {
  const feed = useApp((s) => s.feed);
  const feedLoading = useApp((s) => s.feedLoading);
  const profile = useApp((s) => s.profile);
  const loadFeed = useApp((s) => s.loadFeed);
  const goBack = useApp((s) => s.goBack);
  const toast = useApp((s) => s.toast);

  useEffect(() => {
    if (!profile) {
      toast("Лента подписок доступна после входа в аккаунт SoundCloud", "info");
      return;
    }
    void loadFeed();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

  return (
    <div className="h-full overflow-y-auto thin-scroll px-8 py-6">
      <PageHead
        title="Лента подписок"
        onBack={goBack}
        onRefresh={() => void loadFeed(true)}
        refreshing={feedLoading}
      />
      <p className="text-[12.5px] text-white/50 mt-1 mb-5">Свежие треки артистов, на которых вы подписаны.</p>
      {!profile ? (
        <div className="text-white/45 text-sm py-8">Войдите в аккаунт — и здесь появятся новые треки ваших подписок.</div>
      ) : (
        <TrackGrid items={feed} loading={feedLoading} empty="Пока тишина: у ваших подписок нет новых треков." />
      )}
    </div>
  );
}

// ---------- чарты ----------

const GENRES: { uri: string; label: string }[] = [
  { uri: "soundcloud:genres:all-music", label: "Вся музыка" },
  { uri: "soundcloud:genres:hiphoprap", label: "Хип-хоп / Рэп" },
  { uri: "soundcloud:genres:danceedm", label: "Танцевальная / EDM" },
  { uri: "soundcloud:genres:electronic", label: "Электроника" },
  { uri: "soundcloud:genres:house", label: "House" },
  { uri: "soundcloud:genres:techno", label: "Techno" },
  { uri: "soundcloud:genres:trap", label: "Trap" },
  { uri: "soundcloud:genres:dubstep", label: "Dubstep" },
  { uri: "soundcloud:genres:drumbass", label: "Drum & Bass" },
  { uri: "soundcloud:genres:pop", label: "Поп" },
  { uri: "soundcloud:genres:rock", label: "Рок" },
  { uri: "soundcloud:genres:alternativerock", label: "Альтернатива" },
  { uri: "soundcloud:genres:indie", label: "Инди" },
  { uri: "soundcloud:genres:metal", label: "Метал" },
  { uri: "soundcloud:genres:punk", label: "Панк" },
  { uri: "soundcloud:genres:jazz", label: "Джаз" },
  { uri: "soundcloud:genres:classical", label: "Классика" },
  { uri: "soundcloud:genres:rbsoul", label: "R&B / Соул" },
  { uri: "soundcloud:genres:reggae", label: "Регги" },
  { uri: "soundcloud:genres:folk", label: "Фолк" },
  { uri: "soundcloud:genres:ambient", label: "Эмбиент" },
  { uri: "soundcloud:genres:trance", label: "Trance" },
  { uri: "soundcloud:genres:latin", label: "Латина" },
  { uri: "soundcloud:genres:world", label: "Мир" },
];

export function ChartsPage() {
  const charts = useApp((s) => s.charts);
  const chartsLoading = useApp((s) => s.chartsLoading);
  const chartsGenre = useApp((s) => s.chartsGenre);
  const loadCharts = useApp((s) => s.loadCharts);
  const goBack = useApp((s) => s.goBack);

  useEffect(() => {
    if (!charts.length && !chartsLoading) void loadCharts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="h-full overflow-y-auto thin-scroll px-8 py-6">
      <PageHead title="Чарты и жанры" onBack={goBack} />
      <p className="text-[12.5px] text-white/50 mt-1 mb-4">Тренды SoundCloud: топ треков выбранного жанра.</p>
      <div className="flex flex-wrap gap-1.5 mb-5">
        {GENRES.map((g) => (
          <button
            key={g.uri}
            className={`px-3 py-1.5 rounded-xl text-[12px] font-bold transition ${
              chartsGenre === g.uri
                ? "text-white bg-[rgba(var(--oc-accent-rgb,225,6,19),0.32)] border border-[rgba(var(--oc-accent-rgb,225,6,19),0.6)]"
                : "text-white/55 hover:text-white bg-white/[0.06] border border-white/[0.12]"
            }`}
            onClick={() => void loadCharts(g.uri)}
          >
            {g.label}
          </button>
        ))}
      </div>
      {chartsLoading ? (
        <TrackGrid items={[]} loading empty="" />
      ) : charts.length ? (
        <div className="flex flex-col gap-2">
          {charts.map((t, i) => (
            <div key={t.id} className="flex items-center gap-2">
              <span className="w-8 text-right text-[16px] font-black text-white/35 tabular-nums shrink-0">{i + 1}</span>
              <div className="flex-1 min-w-0">
                <TrackCard track={t} index={i} list={charts} listIndex={i} />
              </div>
              <span className="hidden sm:block text-[11px] text-white/35 w-16 text-right shrink-0 tabular-nums">
                {formatCount(t.playback_count ?? 0)}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className="text-white/45 text-sm py-8">Для этого жанра чарт недоступен — попробуйте другой.</div>
      )}
    </div>
  );
}

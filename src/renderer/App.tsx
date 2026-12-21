// Корневой компонент: шапка, навигация, фон, страницы с spring-анимацией
// (fade + slide + blur, направление зависит от порядка пунктов), полноэкранный
// текст, панель очереди, модалки и тосты.
// Горячие клавиши: пробел — плей/пауза, ←/→ — ±5с, Ctrl+←/→ — пред/след,
// L — лайк, F — полноэкранный текст, Esc — выход.
import { AnimatePresence, motion } from "framer-motion";
import { lazy, Suspense, useEffect, useRef } from "react";
import { api } from "./api";
import { AccountsModal } from "./components/AccountsModal";
import { Background } from "./components/Background";
import { CustomLyricsModal } from "./components/CustomLyricsModal";
import { LyricsPickerModal } from "./components/LyricsPickerModal";
import { NavBar } from "./components/NavBar";
import { QueuePanel } from "./components/QueuePanel";
import { TapSyncModal } from "./components/TapSyncModal";
import { PlaylistPickerModal } from "./components/PlaylistPickerModal";
import { TrackContextMenu } from "./components/TrackContextMenu";
import { TrackMetaModal } from "./components/TrackMetaModal";
import { TitleBar } from "./components/TitleBar";
import { Toaster } from "./components/Toaster";
import { HomePage } from "./pages/HomePage";
import { PAGE_ORDER, useApp, type Page } from "./store";
import { rgbTripleOf } from "./lib/palette";

const PAGE_SPRING = { type: "spring" as const, stiffness: 250, damping: 28, mass: 0.9 };

/*
 * Код-сплиттинг: каждая страница — отдельный чанк, который парсится при первом
 * заходе, а не всё сразу при старте. Меньше JS распарсено в памяти = меньше
 * ОЗУ и быстрее запуск. HomePage — статически (первый экран), остальные
 * тихо докачиваются в фоне в простое (preload ниже) — навигация не «ждёт».
 */
const FeedPage = lazy(() => import("./pages/DiscoverPages").then((m) => ({ default: m.FeedPage })));
const ChartsPage = lazy(() => import("./pages/DiscoverPages").then((m) => ({ default: m.ChartsPage })));
const LikesPage = lazy(() => import("./pages/LibraryPages").then((m) => ({ default: m.LikesPage })));
const PlaylistsPage = lazy(() => import("./pages/LibraryPages").then((m) => ({ default: m.PlaylistsPage })));
const HistoryPage = lazy(() => import("./pages/LibraryPages").then((m) => ({ default: m.HistoryPage })));
const LocalPlaylistsPage = lazy(() => import("./pages/LocalPlaylistsPage").then((m) => ({ default: m.LocalPlaylistsPage })));
const ArtistPage = lazy(() => import("./pages/ArtistPage").then((m) => ({ default: m.ArtistPage })));
const NowPlayingPage = lazy(() => import("./pages/NowPlayingPage").then((m) => ({ default: m.NowPlayingPage })));
const PlaylistPage = lazy(() => import("./pages/PlaylistPage").then((m) => ({ default: m.PlaylistPage })));
const SearchPage = lazy(() => import("./pages/SearchPage").then((m) => ({ default: m.SearchPage })));
const SettingsPage = lazy(() => import("./pages/SettingsPage").then((m) => ({ default: m.SettingsPage })));
const TrackPage = lazy(() => import("./pages/TrackPage").then((m) => ({ default: m.TrackPage })));
const FullscreenLyrics = lazy(() => import("./components/FullscreenLyrics").then((m) => ({ default: m.FullscreenLyrics })));

export function App() {
  useEffect(() => {
    const id = window.setInterval(() => {
      const { current: c, playing, position, duration } = useApp.getState();
      api().islandState(
        c ? { title: c.title, artist: c.user?.username ?? "", cover: c.artwork_url ?? "", playing, position, duration } : null,
      );
    }, 500);
    return () => window.clearInterval(id);
  }, []);
  const page = useApp((s) => s.page);
  const fullscreen = useApp((s) => s.fullscreen);
  const lyricScale = useApp((s) => s.ui.lyricScale);
  const palette = useApp((s) => s.palette);

  // инициализация стора: настройки, сессия, заставка (splashStatus/splashDone внутри init)
  useEffect(() => {
    void useApp.getState().init();
  }, []);

  // через 2.5с после старта тихо докачиваем чанки страниц в фоне (по одному,
  // без пика CPU): навигация потом мгновенная, а старт всё равно лёгкий
  useEffect(() => {
    const chunks = [
      import("./pages/NowPlayingPage"),
      import("./pages/SearchPage"),
      import("./pages/DiscoverPages"),
      import("./pages/LibraryPages"),
      import("./pages/LocalPlaylistsPage"),
      import("./pages/SettingsPage"),
      import("./pages/PlaylistPage"),
      import("./pages/ArtistPage"),
      import("./pages/TrackPage"),
      import("./components/FullscreenLyrics"),
    ];
    const timers = chunks.map((p, i) => window.setTimeout(() => void p.catch(() => undefined), i * 220));
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, []);

  // автообновление: когда обновление скачалось — тихий тост с подсказкой
  useEffect(() => {
    return api().onUpdateState((state) => {
      if (state.status === "downloaded") {
        useApp.getState().toast(`Обновление до версии ${state.version ?? ""} скачано — установится при выходе`, "success");
      }
    });
  }, []);

  // масштаб текста песен — CSS-переменная для SyncedLyrics
  useEffect(() => {
    document.documentElement.style.setProperty("--lyr-scale", String(lyricScale));
  }, [lyricScale]);

  // палитра обложки — CSS-переменные для акцентов (подсветка слов, кнопки, свечение)
  const preset = useApp((s) => s.ui.accentPreset);
  useEffect(() => {
    const root = document.documentElement.style;
    // «auto» = кроваво-красный; другой цвет можно выбрать пресетом в настройках
    const main = preset && preset !== "auto" ? preset : "#c4000f";
    root.setProperty("--oc-accent", main);
    root.setProperty("--oc-accent-rgb", rgbTripleOf(main));
    root.setProperty("--oc-accent2", "#6e0008");
    root.setProperty("--oc-accent2-rgb", "110, 0, 8");
    root.setProperty("--oc-light", "#ff6b70");
    root.setProperty("--oc-dark", "#140002");
  }, [palette, preset]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // автоповтор ОС отключаем: удержание Space/стрелок не должно «строчить»
      // плей/паузу и перемотку (раньше каждый повтор вызывал действие заново)
      if (e.repeat) return;
      const st = useApp.getState();
      const target = e.target as HTMLElement | null;
      const typing = Boolean(
        target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable),
      );

      if (e.code === "Space" && !typing) {
        e.preventDefault();
        // если фокус на кнопке — снимаем, чтобы пробел не «нажал» её повторно
        if (target && target.tagName === "BUTTON") target.blur();
        if (st.current) st.togglePlay();
        return;
      }

      // стрелки: перемотка ±5с; с Ctrl — предыдущий/следующий трек
      if (!typing && e.key === "ArrowLeft" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        if (st.current) st.seek(Math.max(0, (st.position || 0) - 5));
        return;
      }
      if (!typing && e.key === "ArrowRight" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        if (st.current) st.seek((st.position || 0) + 5);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "ArrowLeft") {
        e.preventDefault();
        st.prev();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "ArrowRight") {
        e.preventDefault();
        st.next();
        return;
      }

      // L — лайк текущему треку (без модификаторов, чтобы не мешать Ctrl+L и Alt+L)
      if (
        !typing &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        (e.key === "l" || e.key === "L" || e.key === "л" || e.key === "Л")
      ) {
        if (st.current && st.profile) void st.toggleLike(st.current);
        return;
      }

      // F — полноэкранный текст
      if (
        !typing &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        (e.key === "f" || e.key === "F" || e.key === "а" || e.key === "А")
      ) {
        if (st.current) st.setFullscreen(!st.fullscreen);
        return;
      }

      // [ и ] (и «х»/«ъ» в русской раскладке) — мелкий сдвиг текста ±0.1с
      if (
        !typing &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        (e.key === "[" || e.key === "х" || e.key === "Х")
      ) {
        e.preventDefault();
        if (st.current) st.shiftLyrics(-0.1);
        return;
      }
      if (
        !typing &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        (e.key === "]" || e.key === "ъ" || e.key === "Ъ")
      ) {
        e.preventDefault();
        if (st.current) st.shiftLyrics(0.1);
        return;
      }

      // M — очередь (панель)
      if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === "m" || e.key === "M" || e.key === "ь" || e.key === "Ь")) {
        st.toggleQueue();
        return;
      }

      // ? — окно со списком горячих клавиш (shift+/)
      if (!typing && (e.key === "?" || (e.shiftKey && e.key === "/"))) {
        e.preventDefault();
        st.toggleHelp();
        return;
      }

      if (e.key === "Escape") {
        if (st.menu) st.closeMenu();
        else if (st.fullscreen) st.setFullscreen(false);
        else if (st.metaFor != null) st.closeMetaModal();
        else if (st.queueOpen) st.toggleQueue();
        else if (st.customModal != null) st.closeCustomModal();
        else if (st.lyricsPickerOpen) st.closeLyricsPicker();
        else if (st.helpOpen) st.toggleHelp();
        else if (st.tapSyncOpen) st.closeTapSync();
        else if (st.pickerFor != null) st.closePicker();
        // на экране «Сейчас играет» Esc возвращает туда, откуда пришли
        else if (st.page === "now") st.goBack();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="h-full flex flex-col">
      <Background />
      <TitleBar />
      <NavBar />

      <main className="flex-1 min-h-0 relative">
        <PageTransition pageKey={page} order={PAGE_ORDER[page]}>
          {page === "home" && <HomePage />}
          {page === "feed" && <FeedPage />}
          {page === "charts" && <ChartsPage />}
          {page === "now" && <NowPlayingPage />}
          {page === "search" && <SearchPage />}
          {page === "likes" && <LikesPage />}
          {page === "playlists" && <PlaylistsPage />}
          {page === "mine" && <LocalPlaylistsPage />}
          {page === "history" && <HistoryPage />}
          {page === "settings" && <SettingsPage />}
          {page === "playlist" && <PlaylistPage />}
          {page === "artist" && <ArtistPage />}
          {page === "track" && <TrackPage />}
        </PageTransition>
      </main>

      <AnimatePresence>{fullscreen && <FullscreenLyrics key="fullscreen-lyrics" />}</AnimatePresence>
      <QueuePanel />
      <CustomLyricsModal />
      <LyricsPickerModal />
      <HelpModal />
      <TapSyncModal />
      <PlaylistPickerModal />
      <TrackMetaModal />
      <TrackContextMenu />
      <AccountsModal />
      <Toaster />
    </div>
  );
}

/** Окно горячих клавиш (открывается клавишей «?»). */
function HelpModal() {
  const open = useApp((s) => s.helpOpen);
  const close = () => useApp.getState().toggleHelp();
  const rows: [string, string][] = [
    ["Пробел", "плей / пауза"],
    ["← / →", "перемотка ±5 секунд"],
    ["Ctrl+← / Ctrl+→", "предыдущий / следующий трек"],
    ["L", "лайк текущего трека"],
    ["F", "полноэкранный текст"],
    ["M", "очередь"],
    ["Ctrl+K", "поиск"],
    ["[ / ]", "сдвиг текста на ±0.1с (отстаёт — плюс, спешит — минус)"],
    ["?", "этот список"],
    ["Esc", "закрыть / вернуться назад"],
    ["Медиа-клавиши клавиатуры", "плей / пауза, трек вперёд/назад — работают и из фона"],
  ];
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[80] flex items-center justify-center p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={close}
          style={{ background: "rgba(0,0,0,0.6)", backdropFilter: "blur(8px)" }}
        >
          <motion.div
            className="w-full max-w-[440px] rounded-3xl border border-white/[0.1] p-6 no-drag"
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ type: "spring", stiffness: 300, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            style={{ background: "linear-gradient(180deg, #17171a, #101012)" }}
          >
            <div className="text-[16px] font-extrabold mb-4">Горячие клавиши</div>
            <div className="flex flex-col gap-2">
              {rows.map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-4 text-[13px]">
                  <span className="px-2.5 py-1 rounded-lg bg-white/[0.07] border border-white/[0.12] font-bold text-[12px] tabular-nums">{k}</span>
                  <span className="text-white/60 text-right">{v}</span>
                </div>
              ))}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Обёртка страницы: fade + slide + blur, направление по порядку пунктов навигации. */
function PageTransition({
  pageKey,
  order,
  children,
}: {
  pageKey: Page;
  order: number;
  children: React.ReactNode;
}) {
  // предыдущий порядок храним в ref — определяем направление перехода
  const prevRef = useRef(order);
  const dir = order >= prevRef.current ? 1 : -1;
  prevRef.current = order;

  return (
    <AnimatePresence mode="wait" initial={false} custom={dir}>
      <motion.div
        key={pageKey}
        className="absolute inset-0"
        initial={{ opacity: 0, x: dir * 34, filter: "blur(10px)" }}
        animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
        exit={{ opacity: 0, x: -dir * 26, filter: "blur(10px)" }}
        transition={PAGE_SPRING}
      >
        <Suspense fallback={<div className="absolute inset-0" />}>{children}</Suspense>
      </motion.div>
    </AnimatePresence>
  );
}

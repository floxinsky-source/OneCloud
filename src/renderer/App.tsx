import { startIslandBridge } from "./islandBridge";
// Корневой компонент: шапка, навигация, фон, страницы с spring-анимацией
// (fade + slide, направление зависит от порядка пунктов), полноэкранный
// текст, панель очереди, модалки и тосты.
// Горячие клавиши: пробел — плей/пауза, ←/→ — ±5с, Ctrl+←/→ — пред/след,
// L — лайк, F — полноэкранный текст, Esc — выход.
import { AnimatePresence, motion, MotionConfig } from "framer-motion";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { X } from "lucide-react";
import { installDialogFocus } from "./lib/dialogFocus";
import { AccountsModal } from "./components/AccountsModal";
import { Atmosphere } from "./components/Atmosphere";
import { Background } from "./components/Background";
import { PlayerBar } from "./components/PlayerBar";
import { NavBar } from "./components/NavBar";
import { OnboardingModal } from "./components/OnboardingModal";
import { QueuePanel } from "./components/QueuePanel";
import { PlaylistPickerModal } from "./components/PlaylistPickerModal";
import { TrackContextMenu } from "./components/TrackContextMenu";
import { TrackMetaModal } from "./components/TrackMetaModal";
import { TitleBar } from "./components/TitleBar";
import { Toaster } from "./components/Toaster";
import { WhatsNewModal } from "./components/WhatsNewModal";
import { HomePage } from "./pages/HomePage";
import { PAGE_ORDER, useApp, type Page } from "./store";
import { rgbTripleOf } from "./lib/palette";
import { getThemePreset, themeVars } from "../shared/themePresets";

const PAGE_SPRING = { duration: .23, ease: [.22, .8, .24, 1] as const };

/*
 * Код-сплиттинг: каждая страница — отдельный чанк, который парсится при первом
 * заходе, а не всё сразу при старте. Меньше JS распарсено в памяти = меньше
 * ОЗУ и быстрее запуск. Главная загружается сразу.
 */
const FeedPage = lazy(() => import("./pages/DiscoverPages").then((m) => ({ default: m.FeedPage })));
const ChartsPage = lazy(() => import("./pages/DiscoverPages").then((m) => ({ default: m.ChartsPage })));
const LikesPage = lazy(() => import("./pages/LibraryPages").then((m) => ({ default: m.LikesPage })));
const PlaylistsPage = lazy(() => import("./pages/LibraryPages").then((m) => ({ default: m.PlaylistsPage })));
const MomentsPage = lazy(() => import("./pages/MomentsPage").then(m => ({default: m.MomentsPage})));
const HistoryPage = lazy(() => import("./pages/LibraryPages").then((m) => ({ default: m.HistoryPage })));
const LocalPlaylistsPage = lazy(() => import("./pages/LocalPlaylistsPage").then((m) => ({ default: m.LocalPlaylistsPage })));
const ArtistPage = lazy(() => import("./pages/ArtistPage").then((m) => ({ default: m.ArtistPage })));
const NowPlayingPage = lazy(() => import("./pages/NowPlayingPage").then((m) => ({ default: m.NowPlayingPage })));
const PlaylistPage = lazy(() => import("./pages/PlaylistPage").then((m) => ({ default: m.PlaylistPage })));
const SearchPage = lazy(() => import("./pages/SearchPage").then((m) => ({ default: m.SearchPage })));
const SettingsPage = lazy(() => import("./pages/SettingsPage").then((m) => ({ default: m.SettingsPage })));
const TrackPage = lazy(() => import("./pages/TrackPage").then((m) => ({ default: m.TrackPage })));
const FullscreenLyrics = lazy(() => import("./components/FullscreenLyrics").then((m) => ({ default: m.FullscreenLyrics })));

const LyricsDialogs=lazy(()=>import("./components/LyricsDialogs"));

// Load editing tools on first use, then retain the dialogs for smooth exit transitions.
function DeferredLyricsDialogs(){
  const requested=useApp(s=>Boolean(s.customModal || s.lyricsPickerOpen || s.tapSyncOpen || s.lrcEditorOpen));
  const [mounted,setMounted]=useState(false);
  useEffect(()=>{if(requested)setMounted(true)},[requested]);
  return mounted || requested ? <Suspense fallback={null}><LyricsDialogs/></Suspense> : null;
}

export function App() {
  useEffect(() => startIslandBridge(), []);
  useEffect(installDialogFocus,[]);
  const page = useApp((s) => s.page);
  const fullscreen = useApp((s) => s.fullscreen);
  useEffect(()=>{api().setWindowFullscreen(fullscreen)},[fullscreen]);
  const lyricScale = useApp((s) => s.ui.lyricScale);
  const coverAccent = useApp(s=>s.ui.colorMode==="everywhere" && s.current ? s.palette.accent : null);
  const [dropping, setDropping] = useState(false);

  // инициализация стора: настройки, сессия, заставка (splashStatus/splashDone внутри init)
  useEffect(() => {
    void useApp.getState().init();
  }, []);

  const reduced = useApp(s=>s.ui.reduceMotion || s.ui.profile === "ultra");
  const glass = useApp(s=>s.ui.glass && s.ui.profile === "classic");
  useEffect(()=>{
    document.documentElement.dataset.motion = reduced ? "reduced" : "normal";
    document.documentElement.dataset.glass = glass ? "true" : "false";
  }, [glass, reduced]);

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

  // профиль производительности и тема оформления — data-атрибуты + CSS-переменные
  const appProfile = useApp((s) => s.ui.profile);
  const themePreset = useApp((s) => s.ui.themePreset);
  const accentPreset = useApp((s) => s.ui.accentPreset);
  useEffect(() => {
    document.documentElement.dataset.profile = appProfile;
    document.documentElement.dataset.theme = themePreset;
    const preset = getThemePreset(themePreset);
    const root = document.documentElement.style;
    // тема задаёт фон/глоу/вторичный акцент; акцент — только если пользователь не выбрал свой цвет
    const vars = themeVars(preset, accentPreset && accentPreset !== "auto" ? accentPreset : null);
    for (const [k, v] of Object.entries(vars)) root.setProperty(k, v);
  }, [appProfile, themePreset, accentPreset]);

  // палитра обложки — CSS-переменные для акцентов (подсветка слов, кнопки, свечение)
  useEffect(() => {
    const root = document.documentElement.style;
    // «auto» = кроваво-красный; пресет темы может переопределить акцент (mono/carbon)
    const themeAcc = getThemePreset(themePreset).accent;
    const main = accentPreset && accentPreset !== "auto" ? accentPreset : coverAccent ?? themeAcc ?? "#c4000f";
    root.setProperty("--oc-accent", main);
    root.setProperty("--oc-accent-rgb", rgbTripleOf(main));
  }, [coverAccent, accentPreset, themePreset, appProfile]);

  // перетаскивание ссылок SoundCloud в окно: трек — играет, плейлист — открывается
  const dragDepth = useRef(0);
  useEffect(() => {
    const SC_URL = /https:\/\/(www\.|m\.)?(soundcloud\.com|on\.soundcloud\.com)\/\S+/i;
    const onDragEnter = (e: DragEvent): void => {
      e.preventDefault();
      dragDepth.current++;
      if (Array.from(e.dataTransfer?.types ?? []).includes("text/uri-list") || Array.from(e.dataTransfer?.types ?? []).includes("text/plain")) {
        setDropping(true);
      }
    };
    const onDragOver = (e: DragEvent): void => {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    };
    const onDragLeave = (e: DragEvent): void => {
      e.preventDefault();
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setDropping(false);
    };
    const onDrop = (e: DragEvent): void => {
      e.preventDefault();
      dragDepth.current = 0;
      setDropping(false);
      const raw = e.dataTransfer?.getData("text/uri-list") || e.dataTransfer?.getData("text/plain") || "";
      const url = raw.split(/\r?\n/).find((l) => SC_URL.test(l.trim()))?.trim();
      if (!url) return;
      const st = useApp.getState();
      void api()
        .resolve(url)
        .then((res) => {
          if (res.type === "track") {
            st.playTrack(res.track);
            st.toast(`Играем: ${res.track.title}`, "success");
          } else {
            void st.playPlaylist(res.playlist);
            st.toast(`Плейлист: ${res.playlist.title}`, "success");
          }
        })
        .catch((err: Error) => st.toast(`Не удалось распознать ссылку: ${err.message}`, "error"));
    };
    window.addEventListener("dragenter", onDragEnter);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onDragEnter);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // автоповтор ОС отключаем: удержание Space/стрелок не должно «строчить»
      // плей/паузу и перемотку (раньше каждый повтор вызывал действие заново)
      if (e.repeat || e.defaultPrevented) return;
      const st = useApp.getState();
      const target = e.target as HTMLElement | null;
      const typing = Boolean(
        target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable),
      );

      if(typing && e.key!=="Escape")return;
      const localDialog=document.querySelector<HTMLElement>("[data-local-dialog]");
      if(localDialog && !st.accountsOpen && !st.pickerFor){
        if(e.key==="Escape"){e.preventDefault();localDialog.click()}
        return;
      }
      if (e.key !== "Escape" && (st.onboardingOpen || st.accountsOpen || st.whatsNewOpen || st.pickerFor || st.helpOpen || st.customModal || st.lyricsPickerOpen || st.lrcEditorOpen || st.tapSyncOpen || st.metaFor || st.menu)) return;
      if (e.code === "KeyB" && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
        st.toggleMoment();
        return;
      }
      if (e.code === "Space" && !typing) {
        if (target?.matches("button:focus-visible, [role=button]:focus-visible")) return;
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
        (e.code==="KeyL" || e.key.toLowerCase()==="l" || e.key.toLowerCase()==="д")
      ) {
        if (st.current) void st.toggleLike(st.current);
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
        else if (st.accountsOpen) st.closeAccounts();
        else if (st.lrcEditorOpen) st.closeLrcEditor();
        else if (st.onboardingOpen) st.closeOnboarding();
        else if (st.whatsNewOpen) st.closeWhatsNew();
        else if (st.metaFor != null) st.closeMetaModal();
        else if (st.customModal != null) st.closeCustomModal();
        else if (st.lyricsPickerOpen) st.closeLyricsPicker();
        else if (st.helpOpen) st.toggleHelp();
        else if (st.tapSyncOpen) st.closeTapSync();
        else if (st.pickerFor != null) { document.querySelector<HTMLButtonElement>(".oc-picker .oc-close")?.click(); }
        else if (st.queueOpen) st.toggleQueue();
        // на экране «Сейчас играет» Esc возвращает туда, откуда пришли
        else if (st.fullscreen) st.setFullscreen(false);
        else if (st.page === "now") st.goBack();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <MotionConfig reducedMotion={reduced ? "always" : "user"}>
    <div className="oc-shell">
      <Background />
      <Atmosphere/>
      <TitleBar />
      <NavBar />
      <main className="oc-content">
        <PageTransition pageKey={page} order={PAGE_ORDER[page]}>
          {page === "home" && <HomePage />}
          {page === "feed" && <FeedPage />}
          {page === "charts" && <ChartsPage />}
          {page === "now" && <NowPlayingPage />}
          {page === "search" && <SearchPage />}
          {page === "moments" && <MomentsPage />}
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
      <PlayerBar/>

      <Suspense fallback={null}><AnimatePresence>{fullscreen && <FullscreenLyrics key="fullscreen-lyrics" />}</AnimatePresence></Suspense>
      <QueuePanel />
      <DeferredLyricsDialogs/>
      <HelpModal />
      <PlaylistPickerModal />
      <TrackMetaModal />
      <TrackContextMenu />
      <AccountsModal />
      <OnboardingModal />
      <WhatsNewModal />
      <Toaster />

      {/* подсветка при перетаскивании ссылки SoundCloud в окно */}
      {dropping && (
        <div className="fixed inset-0 z-[85] pointer-events-none flex items-center justify-center">
          <div className="absolute inset-0 border-2 border-dashed border-[rgba(var(--oc-accent-rgb,225,6,19),0.7)] bg-[rgba(var(--oc-accent-rgb,225,6,19),0.08)] rounded-none" />
          <div className="relative px-6 py-4 rounded-2xl bg-[#0e0e10]/95 border border-[rgba(var(--oc-accent-rgb,225,6,19),0.6)] text-[14px] font-bold text-white shadow-[0_10px_36px_rgba(0,0,0,0.6)]">
            Отпусти — играем ссылку SoundCloud
          </div>
        </div>
      )}
    </div>
    </MotionConfig>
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
    ["B", "сохранить момент"],
    ["L", "лайк текущего трека"],
    ["F", "полноэкранный текст"],
    ["M", "очередь"],
    ["Ctrl+K", "поиск"],
    ["Ctrl+Alt+I", "скрыть или показать островок"],
    ["[ / ]", "сдвиг текста на ±0,1 секунды"],
    ["?", "этот список"],
    ["Esc", "закрыть / вернуться назад"],
    ["Медиаклавиши", "управление в фоновом режиме"],
  ];
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="oc-overlay oc-keyboard" role="dialog" aria-modal="true" aria-label="Горячие клавиши"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={close}
          style={{ background: "rgba(0,0,0,0.6)", backdropFilter: "blur(8px)" }}
        >
          <motion.div
            className="oc-dialog no-drag"
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ type: "spring", stiffness: 300, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            style={{ background: "linear-gradient(180deg, #17171a, #101012)" }}
          >
            <div className="flex items-center justify-between mb-5"><h2>Горячие клавиши</h2>
            <button className="oc-icon" aria-label="Закрыть" onClick={close}><X size={18}/></button></div>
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
    <AnimatePresence initial={false} custom={dir}>
      <motion.div
        key={pageKey}
        className="absolute inset-0"
        initial={{ opacity: 0, x: dir * 13 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: -dir * 10, pointerEvents:"none" }}
        transition={PAGE_SPRING}
      >
        <Suspense fallback={<div className="absolute inset-0" />}>{children}</Suspense>
      </motion.div>
    </AnimatePresence>
  );
}

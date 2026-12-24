// Слайс оболочки: инициализация, тосты, настройки UI, свечение, модалки
// (меню/пикер/метаданные/справка), таймер сна. Остальные слайсы — в соседних файлах.
import type { StateCreator } from "zustand";
import { engine } from "../../audio/engine";
import { api } from "../../api";
import { DEFAULT_PALETTE } from "../../lib/palette";
import { DEFAULT_UI } from "../../../shared/types";
import { applyPalette, fadeOutAndStop, isStubTrack, hydrateStubs, persistSettings, setPendingResume, startPosPersist } from "../helpers";
import type { AppStore, ShellSlice } from "../types";
import type { ScPlaylist } from "../../../shared/types";

let toastSeq = 1;
let sleepTimer: ReturnType<typeof setTimeout> | null = null;

export const shellSlice: StateCreator<AppStore, [], [], ShellSlice> = (set, get) => ({
  shown: false,
  fullscreen: false,
  queueOpen: false,

  ui: { ...DEFAULT_UI },
  glow: "rgb(120, 6, 16)",
  palette: { ...DEFAULT_PALETTE },
  toasts: [],

  menu: null,
  pickerFor: null,
  metaFor: null,
  metaStore: {},
  helpOpen: false,
  sleepMode: "off",
  onboardingOpen: false,
  whatsNewOpen: false,

  // ---- тосты ----
  toast: (text, kind = "info", action) => {
    const id = toastSeq++;
    set({ toasts: [...get().toasts, { id, text, kind, ...(action ? { action } : {}) }] });
    setTimeout(() => get().dropToast(id), action ? 7500 : 5200);
  },
  dropToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),

  // ---- инициализация ----
  init: async () => {
    const s = await api().loadSettings().catch(() => null);
    if (s) {
      const queue = s.queue ?? [];
      const index = Math.min(Math.max(s.index ?? 0, 0), Math.max(queue.length - 1, 0));
      const current = s.lastTrack ?? queue[index] ?? null;
      const ui = { ...DEFAULT_UI, ...(s.ui ?? {}) };
      // защита от кривых/старых значений профиля/темы/фона из settings.json
      ui.profile = ui.profile === "lite" || ui.profile === "ultra" ? ui.profile : "classic";
      if (ui.fsBg !== "blood" && ui.fsBg !== "cover" && ui.fsBg !== "black") ui.fsBg = "blood";
      if (typeof ui.fsBlobs !== "boolean") ui.fsBlobs = true;
      if (typeof ui.fsGrain !== "boolean") ui.fsGrain = true;
      set({
        volume: s.volume ?? ui.defaultVolume,
        muted: s.muted ?? false,
        shuffle: s.shuffle ?? false,
        repeat: s.repeat ?? "off",
        queue,
        index: current ? index : -1,
        current,
        ui,
        lyricOffsets: s.lyricOffsets ?? {},
        localHistory: s.localHistory ?? [],
      });
      // автовозобновление: запоминаем сохранённую позицию, применится при первом
      // запуске воспроизведения восстановленного трека (без автоплея)
      if (ui.autoResume && current && typeof s.lastPos === "number" && s.lastPos > 5) {
        setPendingResume(s.lastPos);
      }
    }
    engine.setVolume(get().volume);
    engine.setMuted(get().muted);
    // эффекты / визуализатор / устройство вывода / скорость — применяем при старте
    const stUi = get().ui;
    engine.setBaseRate(stUi.speed);
    engine.applyFx(stUi.fx);
    engine.setVisualizer(stUi.visualizer);
    if (stUi.outputDeviceId) void engine.setOutputDevice(stUi.outputDeviceId);

    // локальные плейлисты — грузим сразу (работают и без входа)
    try {
      const local = await api().loadLocalPlaylists();
      if (Array.isArray(local)) set({ localPlaylists: local });
    } catch {
      // пусто — первый запуск
    }

    // локальные метаданные треков (теги/оценки/заметки)
    try {
      const meta = await api().metaGet();
      if (meta && typeof meta === "object") set({ metaStore: meta });
    } catch {
      // пусто — первый запуск
    }

    // восстановленный при старте трек: подтягиваем текст и свечение заранее (без автозапуска звука),
    // чтобы на экране «Сейчас играет» текст был сразу, а не «Текст отсутствует»
    const restored = get().current;
    if (restored) {
      void get().loadLyrics(restored);
      void applyPalette(restored);
    }
    // очередь, сохранённая прошлыми версиями, может содержать заглушки без
    // названия/обложки — докачиваем метаданные сразу при старте
    if (restored || get().queue.length) {
      const st = get();
      if ((restored && isStubTrack(restored)) || st.queue.some(isStubTrack)) void hydrateStubs();
    }

    engine.setHandlers({
      onState: (patch) => set(patch),
      onEnded: () => get().handleEnd(true),
      onError: (message) => {
        const { queue, index, current } = get();
        const has = queue.length > 0 && (index + 1 < queue.length || get().repeat === "all");
        get().toast(
          has && current ? `${message}: «${current.title}». Переходим к следующему треку` : message,
          "error",
        );
        get().handleEnd(false);
      },
      onCommand: (cmd, arg) => {
        const st = get();
        if (cmd === "toggle") st.togglePlay();
        else if (cmd === "next") st.next();
        else if (cmd === "prev") st.prev();
      else if (cmd === ("like" as string) && st.current) void st.toggleLike(st.current);
      else if ((cmd as string).startsWith("seek:")) st.seek(Number((cmd as string).slice(5)) * st.duration);
        else if (cmd === "seek" && arg != null) st.seek(arg);
      },
      // поток всегда возвращает полный трек: если в очереди была заглушка из
      // плейлиста (только id) — восполняем название/обложку/исполнителя на лету
      onTrackMeta: (full) => {
        const { current, queue } = get();
        if (!current || current.id !== full.id) return;
        const same =
          current.title === full.title &&
          current.artwork_url === full.artwork_url &&
          current.user?.username === full.user?.username &&
          current.playback_count === full.playback_count;
        if (same) return;
        set({ current: full, queue: queue.map((t) => (t.id === full.id ? full : t)) });
        persistSettings();
      },
    });

    // медиа-клавиши, трей и глобальные хоткеи (main -> renderer)
    api().onMedia((cmd) => {
      const st = get();
      if (cmd === "toggle") st.togglePlay();
      else if (cmd === "next") st.next();
      else if (cmd === "prev") st.prev();
      else if (cmd === "like" && st.current && st.profile) void st.toggleLike(st.current);
    });

    // периодическое сохранение позиции для автовозобновления (раз в 15с во время игры)
    startPosPersist();

    // заставка: статус и завершение после восстановления сессии
    try {
      const profile = await api().restoreSession();
      set({ profile });
      api().splashStatus("Загрузка плейлистов...");
      if (profile) {
        await Promise.race([
          Promise.all([get().loadLikes(), get().loadPlaylists(), get().loadHistory()]),
          new Promise((r) => setTimeout(r, 7000)),
        ]);
      }
    } catch {
      // гостевой режим
    }
    api().splashDone();
    set({ shown: true });
    // подключённые сервисы + приветствие с выбором аккаунта при первом запуске
    void get().loadServices();

    // ---- синхронизация аккаунта ----
    // при возврате в окно тихо подтягиваем лайки/плейлисты/историю: данные
    // всегда актуальны, даже если лайк поставили с телефона/официального сайта
    window.addEventListener("focus", () => {
      const st = get();
      if (st.profile) void st.syncAccount();
    });
    // страховка вечной сессии: если restoreSession при старте вернул null из-за
    // сетевого сбоя (токен в main сохранён и НЕ удалён) — через 10с пробуем тихо ещё раз
    if (!get().profile) {
      setTimeout(() => {
        void api()
          .restoreSession()
          .then((profile) => {
            if (profile && !get().profile) {
              set({ profile });
              void get().syncAccount();
              get().toast(`Сессия восстановлена: ${profile.username}`, "success");
            }
          })
          .catch(() => undefined);
      }, 10000);
    }

    try {
      // окно аккаунтов показываем только ПОСЛЕ онбординга (иначе два окна одновременно);
      // флаг ставится сам — новые пользователи сначала проходят визард
      if (!get().profile && !localStorage.getItem("oc-welcome-done") && get().ui.onboardingDone) {
        set({ accountsOpen: true, accountsWelcome: true });
      }
    } catch {
      // localStorage недоступен — просто без приветствия
    }

    // онбординг-визард: первый запуск (или пока не пройдён) — показываем после заставки
    if (!get().ui.onboardingDone) {
      setTimeout(() => set({ onboardingOpen: true }), 800);
    } else {
      // «Что нового» — один раз на версию
      import("../../lib/whatsNew").then(({ checkWhatsNew }) => {
        if (checkWhatsNew()) set({ whatsNewOpen: true });
      });
    }
  },

  setFullscreen: (on) => set({ fullscreen: on }),

  setUi: (patch) => {
    const ui = { ...get().ui, ...patch };
    set({ ui });
    // громкость по умолчанию применяется только при следующем запуске —
    // слайдер в настройках не должен менять текущую громкость на ходу
    persistSettings();
    // смена режима цветов пересчитывает свечение сразу (без перезапуска)
    if (patch.colorMode) {
      const track = get().current;
      if (track) void applyPalette(track, get().palette);
      else {
        const fallbackGlow = patch.colorMode === "everywhere" ? get().palette.glow : "rgb(120, 6, 16)";
        set({ glow: fallbackGlow });
      }
    }
    // скорость применяется мгновенно (тон сохраняется)
    if (patch.speed != null) engine.setRate(patch.speed);
    // эффекты, визуализатор и устройство вывода применяются сразу
    if (patch.fx != null) engine.applyFx(get().ui.fx);
    if (patch.visualizer != null) engine.setVisualizer(get().ui.visualizer);
    if (patch.outputDeviceId != null) void engine.setOutputDevice(get().ui.outputDeviceId);
  },

  toggleQueue: () => set({ queueOpen: !get().queueOpen }),
  toggleHelp: () => set({ helpOpen: !get().helpOpen }),

  // ---- онбординг и «Что нового» ----
  startOnboarding: () => set({ onboardingOpen: true }),
  closeOnboarding: () => set({ onboardingOpen: false }),
  openWhatsNew: () => set({ whatsNewOpen: true }),
  closeWhatsNew: () => set({ whatsNewOpen: false }),

  // ---- контекстное меню ----
  openMenu: (x, y, track, list) => set({ menu: { x, y, track, list } }),
  closeMenu: () => set({ menu: null }),

  // ---- добавление в плейлист ----
  openPicker: (track) => {
    // локальные плейлисты доступны без входа — пикер открываем всегда.
    // Старый тост-«пугалка» по флагу oc-playlist-write убран: запись в плейлисты
    // SoundCloud работает (PUT вместо PATCH/POST), а реальную ошибку показывает
    // само действие; первый же успех сбрасывает устаревший флаг.
    if (!get().profile && !get().playlists.length) void get().loadPlaylists().catch(() => undefined);
    set({ pickerFor: track });
  },

  closePicker: () => set({ pickerFor: null }),

  createPlaylist: async (title) => {
    try {
      const playlist = await api().createPlaylist(title);
      set({ playlists: [playlist, ...get().playlists] });
      // запись на SoundCloud снова работает — сбрасываем старый kill-switch,
      // чтобы из тоста при открытии пикера больше не пугал «доступны только локальные»
      localStorage.removeItem("oc-playlist-write");
      get().toast(`Плейлист «${title}» создан`, "success");
      return playlist;
    } catch (err) {
      localStorage.setItem("oc-playlist-write", "no");
      get().toast(`Не удалось создать плейлист: ${(err as Error).message}`, "error");
      return null;
    }
  },

  addTrackToPlaylist: async (playlistId, trackId) => {
    // трек из пикера — локально дописываем его в список плейлиста, чтобы
    // «Мои плейлисты» и открытая страница обновились без перезапроса
    const track = get().pickerFor;
    try {
      const ok = await api().addToPlaylist(playlistId, trackId);
      if (ok) {
        localStorage.removeItem("oc-playlist-write");
        const patchList = (p: ScPlaylist) =>
          p.tracks.some((t) => t.id === trackId)
            ? p
            : { ...p, track_count: Math.max(p.track_count, p.tracks.length + 1), tracks: [...p.tracks, ...(track ? [track] : [])] };
        set({
          playlists: get().playlists.map((p) => (p.id === playlistId ? patchList(p) : p)),
        });
        const op = get().openPlaylist;
        if (op && op.id === playlistId) set({ openPlaylist: patchList(op) });
        get().toast("Добавлено в плейлист", "success");
      } else get().toast("Трек уже в этом плейлисте");
    } catch (err) {
      localStorage.setItem("oc-playlist-write", "no");
      get().toast(`Не удалось добавить в плейлист: ${(err as Error).message}`, "error");
    }
    set({ pickerFor: null });
  },

  removeTrackFromPlaylist: async (playlistId, trackId) => {
    const removeFrom = (p: ScPlaylist): ScPlaylist =>
      p.tracks.some((t) => t.id === trackId)
        ? { ...p, track_count: Math.max(0, p.track_count - 1), tracks: p.tracks.filter((t) => t.id !== trackId) }
        : p;
    // оптимистично: убираем сразу, при ошибке откатываем
    const prevPlaylists = get().playlists;
    const prevOpen = get().openPlaylist;
    const removedTrack = prevOpen?.tracks.find((t) => t.id === trackId) ?? prevPlaylists.find((p) => p.id === playlistId)?.tracks.find((t) => t.id === trackId) ?? null;
    set({
      playlists: prevPlaylists.map((p) => (p.id === playlistId ? removeFrom(p) : p)),
      openPlaylist: prevOpen && prevOpen.id === playlistId ? removeFrom(prevOpen) : prevOpen,
    });
    try {
      await api().removeFromPlaylist(playlistId, trackId);
      get().toast("Убрано из плейлиста", "success", {
        label: "Отменить",
        run: () => {
          const st = get();
          const addBack = (p: ScPlaylist): ScPlaylist =>
            p.tracks.some((t) => t.id === trackId)
              ? p
              : { ...p, track_count: Math.max(p.track_count, p.tracks.length + 1), tracks: [...p.tracks, ...(removedTrack ? [removedTrack] : [])] };
          set({
            playlists: st.playlists.map((p) => (p.id === playlistId ? addBack(p) : p)),
            openPlaylist: st.openPlaylist && st.openPlaylist.id === playlistId ? addBack(st.openPlaylist) : st.openPlaylist,
          });
          void api()
            .addToPlaylist(playlistId, trackId)
            .catch(() => st.toast("Не удалось вернуть трек на SoundCloud — он вернётся при синхронизации", "error"));
          st.toast("Вернули в плейлист", "success");
        },
      });
    } catch (err) {
      set({ playlists: prevPlaylists, openPlaylist: prevOpen });
      get().toast(`Не удалось убрать из плейлиста: ${(err as Error).message}`, "error");
    }
  },

  // ---- метаданные треков (теги / оценка / заметка) ----
  openMetaModal: (track) => set({ metaFor: track }),
  closeMetaModal: () => set({ metaFor: null }),
  saveTrackMeta: async (trackId, patch) => {
    try {
      const next = await api().metaSet(trackId, patch);
      set({ metaStore: { ...get().metaStore, [String(trackId)]: next } });
    } catch (err) {
      get().toast(`Не сохранить заметку: ${(err as Error).message}`, "error");
    }
  },

  // ---- таймер сна ----
  setSleepTimer: (mode) => {
    if (sleepTimer) {
      clearTimeout(sleepTimer);
      sleepTimer = null;
    }
    // если фейд уже убавил громкость — восстанавливаем
    engine.setVolume(get().volume);
    engine.setMuted(get().muted);
    if (mode === "off") {
      set({ sleepMode: "off" });
      get().toast("Таймер сна выключен");
      return;
    }
    set({ sleepMode: mode });
    const label = mode === "end" ? "до конца трека" : `${mode} мин`;
    get().toast(`Таймер сна: ${label}, громкость плавно затухает в конце`, "success");
    if (mode !== "end") {
      const ms = Number(mode) * 60_000;
      sleepTimer = setTimeout(() => {
        sleepTimer = null;
        fadeOutAndStop();
      }, ms);
    }
  },
});

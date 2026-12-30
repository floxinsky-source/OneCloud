// Слайс оболочки: инициализация, тосты, настройки UI, свечение, модалки
// (меню/пикер/метаданные/справка), таймер сна. Остальные слайсы — в соседних файлах.
import type { StateCreator } from "zustand";
import { checkWhatsNew } from "../../lib/whatsNew";
import { readableMessage } from "../../lib/message";
import { engine } from "../../audio/engine";
import { api } from "../../api";
import { DEFAULT_PALETTE } from "../../lib/palette";
import { DEFAULT_UI, type UiSettings } from "../../../shared/types";
import { applyPalette, fadeOutAndStop, isStubTrack, hydrateStubs, persistSettings, setPendingResume, startPosPersist } from "../helpers";
import type { AppStore, ShellSlice } from "../types";
import type { ScPlaylist } from "../../../shared/types";

function needsAnalysis(ui: UiSettings): boolean {
  return ui.profile!=="ultra" && !ui.reduceMotion && (ui.visualizer || (ui.accentPulse && ui.bgAnimations));
}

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
    text = readableMessage(text);
    if (get().toasts.some(t => t.text === text && !action)) return;
    if (kind === "error" && /подтвердить вход|подтвердите вход|подключите soundcloud/i.test(text)) {
      action = { label: "Войти", run: () => get().openAccounts() };
    }
    const id = toastSeq++;
    set({ toasts: [...get().toasts.slice(-2), { id, text, kind, ...(action ? { action } : {}) }] });
  },
  dropToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),

  // ---- инициализация ----
  init: async () => {
    const s = await api().loadSettings().catch(() => null);
    if (s) {
      const queue = Array.isArray(s.queue) ? s.queue.filter(t => t?.id) : [];
      if (!queue.length && s.lastTrack?.id) queue.push(s.lastTrack);
      const index = Math.min(Math.max(s.index ?? 0, 0), Math.max(queue.length - 1, 0));
      const current = queue[index] ?? null;
      const ui = { ...DEFAULT_UI, ...(s.ui ?? {}) };
      // защита от кривых/старых значений профиля/темы/фона из settings.json
      ui.profile = ui.profile === "lite" || ui.profile === "ultra" ? ui.profile : "classic";
      if (ui.fsBg !== "blood" && ui.fsBg !== "cover" && ui.fsBg !== "black") ui.fsBg = "blood";
      if (typeof ui.fsBlobs !== "boolean") ui.fsBlobs = true;
      if(!/^#[0-9a-f]{6}$/i.test(ui.accentPreset))ui.accentPreset="auto";
      if(!["winter","always","off"].includes(ui.snow))ui.snow="winter";
      if (typeof ui.fsGrain !== "boolean") ui.fsGrain = true;
      set({
        volume: ui.rememberVolume ? s.volume ?? ui.defaultVolume : ui.defaultVolume,
        muted: s.muted ?? false,
        shuffle: s.shuffle ?? false,
        repeat: s.repeat ?? "off",
        queue,
        index: current ? index : -1,
        current,
        ui,
        lyricOffsets: s.lyricOffsets ?? {},
        lyricsOffset: current ? s.lyricOffsets?.[String(current.id)] ?? 0 : 0,
        position: ui.autoResume && current && (s.lastPos ?? 0) > 5 ? (s.lastPos ?? 0) : 0,
        duration: (current?.duration ?? 0) / 1000,
        localHistory: s.localHistory ?? [],
        history: s.localHistory ?? [],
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
    engine.setVisualizer(needsAnalysis(stUi));
    if (stUi.outputDeviceId) void engine.setOutputDevice(stUi.outputDeviceId);

    const [collection, profile] = await Promise.all([
      api().loadCollection().catch(() => null), api().cachedProfile().catch(() => null),
    ]);
    if (collection) set({
      savedPlaylists: Array.isArray(collection.savedPlaylists) ? collection.savedPlaylists : [],
      guestLikes: Array.isArray(collection.guestLikes) ? collection.guestLikes : [],
      moments: Array.isArray(collection.moments) ? collection.moments : [],
    });
    if (profile) set({ profile });
    else { get().useGuestLibrary(); get().restoreLibrary(); }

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
        else if (cmd === "seek" && arg != null) st.seek(arg);
      },
      // поток всегда возвращает полный трек: если в очереди была заглушка из
      // плейлиста (только id) — восполняем название/обложку/исполнителя на лету
      onTrackMeta: (full) => {
        const { current, queue } = get();
        if (!current || current.id !== full.id) return;
        const same =
          current.title === full.title &&
          current.full_track===full.full_track &&
          current.duration===full.duration &&
          current.artwork_url === full.artwork_url &&
          current.user?.username === full.user?.username &&
          current.playback_count === full.playback_count;
        if (same) return;
        set({ current: full, queue: queue.map((t) => (t.id === full.id ? full : t)) });
        persistSettings();
      },
    });

    api().onSessionExpired(()=>{
      if(!get().profile)return;
      get().useGuestLibrary();
      void get().loadServices();
      get().toast("Подтвердите вход в SoundCloud заново","error");
    });

    // медиа-клавиши, трей и глобальные хоткеи (main -> renderer)
    api().onMedia((cmd) => {
      const st = get();
      if (cmd === "toggle") st.togglePlay();
      else if (cmd === "next") st.next();
      else if (cmd === "prev") st.prev();
      else if (cmd === "like" && st.current) void st.toggleLike(st.current);
      else if (cmd === "islandLyrics") st.setUi({ islandLyric: !st.ui.islandLyric });
      else if (cmd.startsWith("seek:")) {
        const fraction = Number(cmd.slice(5));
        if (Number.isFinite(fraction)) st.seek(Math.max(0, Math.min(1, fraction)) * st.duration);
      }
    });

    // периодическое сохранение позиции для автовозобновления (раз в 15с во время игры)
    startPosPersist();

    // Заставка ждёт только локальных данных. Подтверждение входа идёт в фоне.
    api().splashDone();
    set({ shown: true, onboardingOpen: !get().ui.onboardingDone });
    void get().loadServices();
    if (profile) {
      void api().restoreSession().then(restored => {
        if (get().profile !== profile) return;
        if (!restored) {
          get().useGuestLibrary();
          void get().loadServices();
          get().toast("Подтвердите вход в SoundCloud заново", "error");
          return;
        }
        if (restored.username !== profile.username || restored.avatar_url !== profile.avatar_url) set({ profile: restored });
        void get().syncAccount();
      }).catch(() => undefined);
    }
    window.addEventListener("focus", () => {
      if (get().profile) void get().syncAccount();
    });
    if (get().ui.onboardingDone && checkWhatsNew()) set({ whatsNewOpen:true });
  },

  setFullscreen: (on) => set({ fullscreen: on }),

  setUi: (patch) => {
    if (Object.entries(patch).every(([key,value])=>get().ui[key as keyof typeof DEFAULT_UI]===value)) return;
    const before = get().ui;
    const ui = { ...before, ...patch };
    set({ ui });
    // громкость по умолчанию применяется только при следующем запуске —
    // слайдер в настройках не должен менять текущую громкость на ходу
    persistSettings(patch.closeToTray != null || patch.onboardingDone != null);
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
    if (needsAnalysis(before) !== needsAnalysis(ui)) engine.setVisualizer(needsAnalysis(ui));
    if (patch.outputDeviceId != null) void engine.setOutputDevice(get().ui.outputDeviceId);
  },

  toggleQueue: () => set({ queueOpen: !get().queueOpen }),
  toggleHelp: () => set({ helpOpen: !get().helpOpen }),

  // ---- онбординг и «Что нового» ----
  startOnboarding: () => set({ onboardingOpen: true }),
  closeOnboarding: () => {
    checkWhatsNew();
    if (!get().ui.onboardingDone) get().setUi({onboardingDone:true});
    set({ onboardingOpen: false });
  },
  openWhatsNew: () => set({ whatsNewOpen: true }),
  closeWhatsNew: () => set({ whatsNewOpen: false }),

  // ---- контекстное меню ----
  openMenu: (x, y, track, list) => set({ menu: { x, y, track, list } }),
  closeMenu: () => set({ menu: null }),

  // ---- добавление в плейлист ----
  openPicker: (track) => {
    if (get().profile && !get().playlists.length) void get().loadPlaylists();
    set({ pickerFor: track });
  },

  closePicker: () => set({ pickerFor: null }),

  createPlaylist: async (title) => {
    const owner=get().profile?.id;
    if(!owner)return null;
    try {
      const playlist = await api().createPlaylist(title);
      if(owner!==get().profile?.id)return null;
      set({ playlists: [playlist, ...get().playlists] });
      get().toast(`Плейлист «${title}» создан`, "success");
      return playlist;
    } catch (err) {
      get().toast(`Не удалось создать плейлист: ${(err as Error).message}`, "error");
      return null;
    }
  },

  addTrackToPlaylist: async (playlistId, trackId, picked) => {
    // трек из пикера — локально дописываем его в список плейлиста, чтобы
    // «Мои плейлисты» и открытая страница обновились без перезапроса
    const track = picked ?? get().pickerFor;
    const owner=get().profile?.id;
    if(!owner)return;
    try {
      const ok = await api().addToPlaylist(playlistId, trackId);
      if(get().profile?.id!==owner)return;
      if (ok) {
        const patchList = (p: ScPlaylist) =>
          p.tracks.some((t) => t.id === trackId)
            ? p
            : { ...p, duration:p.duration+(track?.duration??0), track_count: Math.max(p.track_count + 1, p.tracks.length + 1), tracks: [...p.tracks, ...(track ? [track] : [])] };
        set({
          playlists: get().playlists.map((p) => (p.id === playlistId ? patchList(p) : p)),
        });
        const op = get().openPlaylist;
        if (op && op.id === playlistId) set({ openPlaylist: patchList(op) });
        get().toast("Добавлено в плейлист", "success");
      } else get().toast("Трек уже в этом плейлисте");
    } catch (err) {
      get().toast((err as Error).message, "error");
      return;
    }
    if (get().pickerFor === track) set({ pickerFor: null });
  },

  removeTrackFromPlaylist: async (playlistId, trackId) => {
    const owner=get().profile?.id;
    if(!owner)return;
    const removedTrack=get().openPlaylist?.tracks.find(t=>t.id===trackId);
    const remove = (p:ScPlaylist) => {
      if(p.id!==playlistId)return p;
      const idx=p.tracks.findIndex(t=>t.id===trackId);
      const tracks=p.tracks.slice();
      if(idx>=0)tracks.splice(idx,1);
      return {...p,tracks,duration:Math.max(0,p.duration-(removedTrack?.duration??0)),track_count:Math.max(tracks.length,p.track_count-1)};
    };
    try {
      await api().removeFromPlaylist(playlistId,trackId);
      if(get().profile?.id!==owner)return;
      set(s=>({playlists:s.playlists.map(remove),openPlaylist:s.openPlaylist?remove(s.openPlaylist):null}));
      get().toast("Убрано из плейлиста","success",removedTrack?{
        label:"Вернуть в конец",
        run:()=>{if(get().profile?.id===owner)void get().addTrackToPlaylist(playlistId,trackId,removedTrack);}
      }:undefined);
    } catch(err) {
      get().toast("Не удалось убрать трек. "+(err as Error).message,"error");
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

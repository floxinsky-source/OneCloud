// Слайс аккаунта и библиотеки: лайки, плейлисты, история, сервисы, локальные плейлисты.
import type { StateCreator } from "zustand";
import { api } from "../../api";
import { mergeHistory } from "../helpers";
import type { AppStore, LibrarySlice } from "../types";

export const librarySlice: StateCreator<AppStore, [], [], LibrarySlice> = (set, get) => ({
  profile: null,
  services: [],
  accountsOpen: false,
  accountsWelcome: false,

  likes: [],
  likedIds: {},
  likesNext: null,
  likesLoading: false,
  likesAt: 0,
  playlists: [],
  playlistsLoading: false,
  playlistsAt: 0,
  history: [],
  historyLoading: false,
  historyAt: 0,
  localHistory: [],

  localPlaylists: [],

  toggleLike: async (track) => {
    if (!get().profile) {
      get().toast("Войдите в аккаунт, чтобы лайкать треки", "error");
      return;
    }
    const liked = Boolean(get().likedIds[track.id]);
    // оптимистично
    if (liked) {
      const likedIds = { ...get().likedIds };
      delete likedIds[track.id];
      set({ likedIds, likes: get().likes.filter((t) => t.id !== track.id) });
    } else {
      set({ likedIds: { ...get().likedIds, [track.id]: true }, likes: [track, ...get().likes] });
    }
    try {
      await api().setLike(track.id, !liked);
      get().toast(liked ? "Лайк убран" : "Добавлено в лайки", "success");
    } catch (err) {
      // откат
      if (liked) set({ likedIds: { ...get().likedIds, [track.id]: true }, likes: [track, ...get().likes] });
      else {
        const likedIds = { ...get().likedIds };
        delete likedIds[track.id];
        set({ likedIds, likes: get().likes.filter((t) => t.id !== track.id) });
      }
      get().toast(`Не удалось ${liked ? "убрать" : "поставить"} лайк: ${(err as Error).message}`, "error");
    }
  },

  loadLikes: async () => {
    if (!get().profile || get().likesLoading) return;
    set({ likesLoading: true });
    try {
      const page = await api().getLikes();
      set({
        likes: page.collection,
        likesNext: page.next,
        likedIds: { ...Object.fromEntries(page.collection.map((t) => [t.id, true as const])), ...get().likedIds },
      });
    } catch (err) {
      get().toast(`Не удалось загрузить лайки: ${(err as Error).message}`, "error");
    } finally {
      // отметка времени при любом исходе — чтобы не зациклить перезапросы
      set({ likesLoading: false, likesAt: Date.now() });
    }
  },

  loadMoreLikes: async () => {
    const { likesNext, likesLoading, profile } = get();
    if (!profile || !likesNext || likesLoading) return;
    set({ likesLoading: true });
    try {
      const page = await api().getLikes(likesNext);
      set({
        likes: [...get().likes, ...page.collection],
        likesNext: page.next,
      });
    } catch {
      set({ likesNext: null });
    } finally {
      set({ likesLoading: false });
    }
  },

  loadPlaylists: async () => {
    if (!get().profile || get().playlistsLoading) return;
    set({ playlistsLoading: true });
    try {
      set({ playlists: await api().getPlaylists() });
    } catch (err) {
      get().toast(`Не удалось загрузить плейлисты: ${(err as Error).message}`, "error");
    } finally {
      set({ playlistsLoading: false, playlistsAt: Date.now() });
    }
  },

  loadHistory: async () => {
    if (!get().profile || get().historyLoading) return;
    set({ historyLoading: true });
    try {
      set({ history: mergeHistory(get().localHistory, await api().getHistory()) });
    } catch (err) {
      // сервер недоступен — показываем хотя бы локальную историю
      const local = get().localHistory;
      if (local.length) set({ history: local.slice(0, 60) });
      else get().toast(`Не удалось загрузить историю: ${(err as Error).message}`, "error");
    } finally {
      set({ historyLoading: false, historyAt: Date.now() });
    }
  },

  // «Войти» везде открывает окно выбора сервиса; сам вход — connectService
  doLogin: async () => {
    set({ accountsOpen: true, accountsWelcome: false });
  },

  openAccounts: () => {
    set({ accountsOpen: true, accountsWelcome: false });
    void get().loadServices();
  },

  closeAccounts: () => {
    try {
      localStorage.setItem("oc-welcome-done", "1");
    } catch {
      // не критично
    }
    set({ accountsOpen: false, accountsWelcome: false });
  },

  loadServices: async () => {
    try {
      set({ services: await api().servicesStatus() });
    } catch {
      // список подключений необязателен
    }
  },

  connectService: async (id, opts) => {
    try {
      const list = await api().servicesConnect(id, opts);
      set({ services: list });
      const connected = list.find((x) => x.id === id)?.connected ?? false;
      if (id === "soundcloud") {
        const profile = connected ? await api().restoreSession() : null;
        if (profile) {
          set({ profile });
          get().toast(`Вы вошли как ${profile.username}`, "success");
          void Promise.all([get().loadLikes(), get().loadPlaylists(), get().loadHistory()]).catch(() => undefined);
        }
      } else if (connected) {
        get().toast("Аккаунт подключён", "success");
      }
      if (connected) {
        try {
          localStorage.setItem("oc-welcome-done", "1");
        } catch {
          // не критично
        }
      }
      return connected;
    } catch (err) {
      get().toast(`Вход не удался: ${(err as Error).message}`, "error");
      return false;
    }
  },

  disconnectService: async (id) => {
    try {
      if (id === "soundcloud") await get().doLogout();
      else set({ services: await api().servicesDisconnect(id) });
      void get().loadServices();
    } catch (err) {
      get().toast(`Не удалось отключить: ${(err as Error).message}`, "error");
    }
  },

  doLogout: async () => {
    await api().logout();
    set({ profile: null, likes: [], likedIds: {}, likesNext: null, playlists: [], history: [] });
    get().toast("Вы вышли из аккаунта");
  },

  // ---- локальные плейлисты ----
  lpCreate: (title) => {
    const pl = { id: `lp-${Date.now()}-${Math.floor(Math.random() * 1e5)}`, title, createdAt: Date.now(), tracks: [] };
    const list = [pl, ...get().localPlaylists];
    set({ localPlaylists: list });
    void api().saveLocalPlaylists(list).catch(() => undefined);
    return pl;
  },

  lpRename: (id, title) => {
    const list = get().localPlaylists.map((p) => (p.id === id ? { ...p, title } : p));
    set({ localPlaylists: list });
    void api().saveLocalPlaylists(list).catch(() => undefined);
  },

  lpDelete: (id) => {
    const list = get().localPlaylists.filter((p) => p.id !== id);
    set({ localPlaylists: list });
    void api().saveLocalPlaylists(list).catch(() => undefined);
  },

  lpAddTrack: (id, track) => {
    const list = get().localPlaylists.map((p) =>
      p.id === id && !p.tracks.some((t) => t.id === track.id) ? { ...p, tracks: [...p.tracks, track] } : p,
    );
    set({ localPlaylists: list });
    void api().saveLocalPlaylists(list).catch(() => undefined);
  },

  lpSetTracks: (id, tracks) => {
    const list = get().localPlaylists.map((p) => (p.id === id ? { ...p, tracks } : p));
    set({ localPlaylists: list });
    void api().saveLocalPlaylists(list).catch(() => undefined);
  },

  lpReplaceAll: (list) => {
    set({ localPlaylists: list });
    void api().saveLocalPlaylists(list).catch(() => undefined);
  },
});

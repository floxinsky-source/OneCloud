// Слайс поиска: запрос, вкладки, результаты, вставленная ссылка SoundCloud.
import type { StateCreator } from "zustand";
import { api } from "../../api";
import { extractItems } from "../helpers";
import type { AppStore, SearchSlice } from "../types";

const SC_LINK = /^https:\/\/(www\.|m\.)?soundcloud\.com\//;
let searchTimer: ReturnType<typeof setTimeout> | null = null;

export const searchSlice: StateCreator<AppStore, [], [], SearchSlice> = (set, get) => ({
  query: "",
  searchTab: "tracks",
  results: {},
  searching: false,

  setQuery: (q) => {
    set({ query: q });
    if (searchTimer) clearTimeout(searchTimer);
    if (!q.trim()) {
      set({ results: {}, searching: false });
      return;
    }
    if (get().page !== "search") set({ page: "search" });
    searchTimer = setTimeout(() => void get().runSearch(), 400);
  },

  setSearchTab: (tab) => {
    set({ searchTab: tab });
    if (get().query.trim() && !get().results[tab]) void get().runSearch();
  },

  runSearch: async () => {
    const q = get().query.trim();
    const tab = get().searchTab;
    if (!q) return;
    // вставленная ссылка SoundCloud — resolve вместо поиска
    if (SC_LINK.test(q)) {
      await get().handleLink();
      return;
    }
    set({ searching: true });
    try {
      const r = await api().search(q, tab);
      if (get().query.trim() !== q || get().searchTab !== tab) return;
      set({ results: { ...get().results, [tab]: { items: extractItems(r), next: r.next } } });
    } catch (err) {
      get().toast(`Ошибка поиска: ${(err as Error).message}`, "error");
    } finally {
      set({ searching: false });
    }
  },

  loadMoreSearch: async () => {
    const tab = get().searchTab;
    const q0 = get().query.trim();
    const entry = get().results[tab];
    if (!entry?.next || get().searching) return;
    set({ searching: true });
    try {
      const r = await api().searchNext(entry.next);
      const cur = get().results[tab];
      // пользователь мог сменить вкладку/запрос, пока летел запрос — не примешиваем
      if (!cur?.next || get().searchTab !== tab || get().query.trim() !== q0) return;
      set({
        results: { ...get().results, [tab]: { items: [...cur.items, ...extractItems(r)], next: r.next } },
      });
    } catch (err) {
      get().toast(`Не удалось загрузить ещё: ${(err as Error).message}`, "error");
    } finally {
      set({ searching: false });
    }
  },

  handleLink: async () => {
    const q = get().query.trim();
    if (!SC_LINK.test(q)) return;
    set({ query: "", results: {}, searching: true });
    try {
      const r = await api().resolve(q);
      if (r.type === "track") {
        // радио-режим: очередь доберётся похожими, чтобы prev/next работали
        get().playTrack(r.track);
        get().toast(`Играет: ${r.track.title}`, "success");
      } else {
        await get().openPlaylistPage(r.playlist);
      }
    } catch (err) {
      get().toast(`Ссылка не распознана: ${(err as Error).message}`, "error");
    }
  },
});

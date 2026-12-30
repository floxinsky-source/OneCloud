// Слайс навигации: страницы, история переходов, страницы артиста/трека, лента, чарты.
import type { StateCreator } from "zustand";
import { api } from "../../api";
import { readableMessage } from "../../lib/message";
import type { AppStore, NavEntry, NavSlice } from "../types";

export const navSlice: StateCreator<AppStore, [], [], NavSlice> = (set, get) => {
  let playlistRequest=0;
  function revisit(entry:NavEntry) {
    // History entries keep the target, not the previous artist's results.
    if (entry.page==="playlist" && entry.playlist) void get().openPlaylistPage(entry.playlist);
    if (entry.page==="artist" && entry.artistId && get().artist?.id!==entry.artistId) {
      set({artist:null,artistLoading:true,artistTracks:[],artistTracksLoading:true,artistPlaylists:[],artistPlaylistsLoading:false,following:null});
      void get().openArtistPage(entry.artistId);
    }
    if (entry.page==="track" && entry.track) {
      set({trackComments:[],commentsLoading:true});
      void get().openTrackPage(entry.track);
    }
  }
  return {
  page: "home",
  openPlaylist: null,
  playlistLoading:false,
  playlistError:null,
  backStack: [],
  fwdStack: [],

  artistId: null,
  artist: null,
  artistLoading: false,
  artistTracks: [],
  artistTracksLoading: false,
  artistPlaylists: [],
  artistPlaylistsLoading: false,
  following: null,

  trackPage: null,
  trackComments: [],
  commentsLoading: false,

  related: [],
  relatedLoading: false,
  relatedFor: null,

  feed: [],
  feedLoading: false,
  feedAt: 0,
  chartsGenre: "soundcloud:genres:all-music",
  charts: [],
  chartsLoading: false,

  // ---- навигация с историей ----
  setPage: (page) => {
    const st = get();
    if (st.page === page && page !== "playlist") return;
    const cur: NavEntry = { page: st.page, playlist: st.openPlaylist, artistId: st.artistId, track: st.trackPage };
    set({
      backStack: [...st.backStack, cur].slice(-40),
      fwdStack: [],
      page,
      openPlaylist: null,
      fullscreen: false,
    });
  },

  goBack: () => {
    const st = get();
    if (!st.backStack.length) return;
    const cur: NavEntry = { page: st.page, playlist: st.openPlaylist, artistId: st.artistId, track: st.trackPage };
    const prev = st.backStack[st.backStack.length - 1];
    set({
      backStack: st.backStack.slice(0, -1),
      fwdStack: [...st.fwdStack, cur].slice(-40),
      page: prev.page,
      openPlaylist: prev.playlist,
      artistId: prev.artistId,
      trackPage: prev.track,
      fullscreen: false,
    });
    revisit(prev);
  },

  goForward: () => {
    const st = get();
    if (!st.fwdStack.length) return;
    const cur: NavEntry = { page: st.page, playlist: st.openPlaylist, artistId: st.artistId, track: st.trackPage };
    const next = st.fwdStack[st.fwdStack.length - 1];
    set({
      fwdStack: st.fwdStack.slice(0, -1),
      backStack: [...st.backStack, cur].slice(-40),
      page: next.page,
      openPlaylist: next.playlist,
      artistId: next.artistId,
      trackPage: next.track,
      fullscreen: false,
    });
    revisit(next);
  },

  openPlaylistPage: async (playlist, resolved=false) => {
    const st = get();
    const already = st.page === "playlist" && st.openPlaylist?.id === playlist.id;
    if (!already) {
      const cur: NavEntry = { page: st.page, playlist: st.openPlaylist, artistId: st.artistId, track: st.trackPage };
      set({
        backStack: [...st.backStack, cur].slice(-40),
        fwdStack: [],
        page: "playlist",
        openPlaylist: { ...playlist, tracks: playlist.tracks ?? [] },
        fullscreen: false,
      });
    }
    // в поиске/библиотеке треки бывают обрезаны — дотягиваем полный плейлист
    const request=++playlistRequest;
    if(resolved && playlist.tracks?.length===playlist.track_count){
      set({openPlaylist:playlist,playlistLoading:false,playlistError:null});
      return;
    }
    const snapshot=get().openPlaylist;
    set({playlistLoading:true,playlistError:null});
    try{
      const full=await api().getPlaylist(playlist.id);
      if (request!==playlistRequest || get().openPlaylist!==snapshot) return;
      if (!full) throw new Error("Плейлист недоступен");
      set({openPlaylist:full});
    } catch(err) {
      if(request===playlistRequest && get().openPlaylist===snapshot) set({playlistError:readableMessage((err as Error).message)});
    } finally {
      if(request===playlistRequest) set({playlistLoading:false});
    }
  },

  // ---- страница артиста ----
  openArtistPage: async (userId) => {
    const st = get();
    if (!(st.page === "artist" && st.artistId === userId)) {
      const cur: NavEntry = { page: st.page, playlist: st.openPlaylist, artistId: st.artistId, track: st.trackPage };
      set({
        backStack: [...st.backStack, cur].slice(-40),
        fwdStack: [],
        page: "artist",
        openPlaylist: null,
        artistId: userId,
        artist: null,
        artistLoading: true,
        artistTracks: [],
        artistTracksLoading: true,
        artistPlaylists: [],
        artistPlaylistsLoading: false,
        following: null,
        fullscreen: false,
      });
    }
    try {
      const user = await api().getUser(userId);
      if (get().artistId === userId) set({ artist: user, artistLoading: false });
    } catch (err) {
      if (get().artistId === userId) {
        set({ artistLoading: false });
        get().toast(`Профиль артиста недоступен: ${(err as Error).message}`, "error");
      }
    }
    if(get().artistId!==userId)return;
    void get().loadArtistTracks();
    if (get().profile) {
      void api()
        .isFollowing(userId)
        .then((on) => {
          if (get().artistId === userId) set({ following: on });
        })
        .catch(() => {if(get().artistId===userId)set({ following: null });});
    }
  },

  loadArtistTracks: async () => {
    const id = get().artistId;
    if (!id) return;
    set({ artistTracksLoading: true });
    try {
      const tracks = await api().getUserTracks(id);
      if (get().artistId === id) set({ artistTracks: tracks, artistTracksLoading: false });
    } catch {
      if (get().artistId === id) set({ artistTracksLoading: false });
    }
  },

  loadArtistPlaylists: async () => {
    const id = get().artistId;
    if (!id || get().artistPlaylistsLoading || get().artistPlaylists.length) return;
    set({ artistPlaylistsLoading: true });
    try {
      const lists = await api().getUserPlaylists(id);
      if (get().artistId === id) set({ artistPlaylists: lists, artistPlaylistsLoading: false });
    } catch {
      if (get().artistId === id) set({ artistPlaylistsLoading: false });
    }
  },

  toggleFollow: async () => {
    const id = get().artistId;
    const cur = get().following;
    if (!id || cur == null) return;
    const next = !cur;
    set({ following: next });
    try {
      await api().setFollow(id, next);
      get().toast(next ? "Вы подписались" : "Подписка убрана", "success");
    } catch (err) {
      if(get().artistId!==id)return;
      set({ following: cur });
      get().toast((err as Error).message, "error");
    }
  },

  // ---- страница трека ----
  openTrackPage: async (track) => {
    const st = get();
    if (!(st.page === "track" && st.trackPage?.id === track.id)) {
      const cur: NavEntry = { page: st.page, playlist: st.openPlaylist, artistId: st.artistId, track: st.trackPage };
      set({
        backStack: [...st.backStack, cur].slice(-40),
        fwdStack: [],
        page: "track",
        openPlaylist: null,
        trackPage: track,
        trackComments: [],
        commentsLoading: true,
        fullscreen: false,
      });
    }
    // дотягиваем полный объект (в очереди бывали обрезанные описания)
    void api()
      .getTrack(track.id)
      .then((full) => {
        if (get().trackPage?.id === track.id) set({ trackPage: full });
      })
      .catch(() => undefined);
    try {
      const comments = await api().getComments(track.id);
      if (get().trackPage?.id === track.id) set({ trackComments: comments, commentsLoading: false });
    } catch {
      if (get().trackPage?.id === track.id) set({ commentsLoading: false });
    }
  },

  // ---- лента подписок и чарты ----
  loadFeed: async (force = false) => {
    const st = get();
    if (st.feedLoading) return;
    if (!force && st.feed.length && Date.now() - st.feedAt < 5 * 60 * 1000) return;
    set({ feedLoading: true });
    try {
      const items = await api().getFeed();
      set({ feed: items, feedLoading: false, feedAt: Date.now() });
    } catch (err) {
      set({ feedLoading: false });
      get().toast((err as Error).message, "error");
    }
  },

  loadCharts: async (genre) => {
    const g = genre ?? get().chartsGenre;
    set({ chartsGenre: g, chartsLoading: true });
    try {
      const items = await api().getCharts(g);
      if (get().chartsGenre === g) set({ charts: items, chartsLoading: false });
    } catch (err) {
      if (get().chartsGenre !== g) return;
      set({ chartsLoading: false });
      get().toast((err as Error).message, "error");
    }
  },

  loadRelated: async (track) => {
    if (get().relatedFor === track.id) return;
    set({ relatedFor: track.id, related: [], relatedLoading: true });
    try {
      const items = await api().getRelated(track.id);
      if (get().relatedFor === track.id) set({ related: items, relatedLoading: false });
    } catch {
      // секция просто не показывается — без ошибок
      if (get().relatedFor === track.id) set({ relatedLoading: false });
    }
  },
  };
};

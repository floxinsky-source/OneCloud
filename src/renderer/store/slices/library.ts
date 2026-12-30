// Слайс аккаунта и библиотеки: лайки, плейлисты, история, сервисы, локальные плейлисты.
import type { StateCreator } from "zustand";
import { engine } from "../../audio/engine";
import { api } from "../../api";
import { atPosition } from "../../lib/lineAt";
import { mergeHistory } from "../helpers";
import type { AppStore, LibrarySlice } from "../types";

import type { ScTrack } from "../../../shared/types";

const ids = (tracks: ScTrack[]) => Object.fromEntries(tracks.map(t => [t.id, true as const]));
function persistLocal(s: AppStore) {
  const { guestLikes, savedPlaylists, moments } = s;
  void api().saveCollection({ guestLikes, savedPlaylists, moments })
    .catch(() => s.toast("Не удалось сохранить медиатеку на диске", "error"));
}
function patchLike(likes: ScTrack[], track: ScTrack, add: boolean) {
  const rest = likes.filter(t => t.id !== track.id);
  return add ? [track, ...rest] : rest;
}

export const librarySlice: StateCreator<AppStore, [], [], LibrarySlice> = (set, get) => {
  // Keep changes made while a page of likes is in flight. Fetching the rest of
  // the library should neither undo the click nor discard all other tracks.
  let pending = new Set<number>();
  let duringSync: Set<number> | null = null;
  let account = 0;
  function resetAccount() {
    engine.clearPrefetch();
    account++;
    pending = new Set();
    duringSync = null;
  }
  let choice=0;
  const sourceKey="oc-library-profile-v1";
  let hidden = new Set<number>();
  const combined=(remote:ScTrack[],local=get().guestLikes)=>{
    const index=new Map(local.map(t=>[t.id,t]));
    for(const t of remote)if(!hidden.has(t.id) && !index.has(t.id))index.set(t.id,t);
    return [...index.values()];
  };
  function remember(){
    try{
      const source=get().librarySource;
      if(source)localStorage.setItem(sourceKey,JSON.stringify({source,hidden:[...hidden]}));
      else localStorage.removeItem(sourceKey);
    }catch{ /* storage unavailable */ }
  }
  async function readLikes(more:boolean){
    const {librarySource:source,likesNext,likesLoading}=get();
    if(!source || likesLoading || (more&&!likesNext))return;
    const ticket=account;
    set({likesLoading:true,likesError:""});
    try{
      const page=await api().publicLikes(source.id,more?likesNext:null);
      if(ticket!==account)return;
      const sourceLikes=more?[...get().sourceLikes,...page.collection]:page.collection;
      const likes=combined(sourceLikes);
      set({sourceLikes,likes,likedIds:ids(likes),likesNext:page.next});
    }catch{
      if(ticket===account)set({likesError:"Не удалось загрузить лайки SoundCloud. Попробуйте ещё раз."});
    }finally{
      if(ticket===account)set({likesLoading:false,likesAt:Date.now()});
    }
  }
  async function readLists(){
    const source=get().librarySource;
    if(!source || get().playlistsLoading)return;
    const ticket=account;
    set({playlistsLoading:true,listsError:""});
    try{
      const result=await api().publicPlaylists(source.id);
      if(ticket!==account)return;
      set({playlists:result.own,sourceFavorites:result.liked,
        listsError:result.incomplete?"Часть плейлистов недоступна. Обновите список позже.":""});
    }catch{
      if(ticket===account)set({listsError:"Не удалось загрузить плейлисты SoundCloud. Проверьте соединение."});
    }finally{
      if(ticket===account)set({playlistsLoading:false,playlistsAt:Date.now()});
    }
  }
  function activate(source:NonNullable<AppStore["librarySource"]>,ignore:number[]){
    resetAccount();
    hidden=new Set(ignore);
    const likes=get().guestLikes;
    set({librarySource:source,sourceLikes:[],sourceFavorites:[],sourcePending:false,listsError:"",likesError:"",
      likes,likedIds:ids(likes),likesNext:null,playlists:[],likesLoading:false,playlistsLoading:false,likesAt:0,playlistsAt:0});
    remember();
    void readLists();
    void readLikes(false);
  }
  return {
  librarySource:null,sourceLikes:[],sourceFavorites:[],sourcePending:false,listsError:"",likesError:"",
  attachLibrary:async address=>{
    if(get().profile)return false;
    const ticket=++choice;
    set({sourcePending:true});
    try{
      const source=await api().libraryProfile(address);
      if(ticket!==choice || get().profile)return false;
      activate(source,get().librarySource?.id===source.id?[...hidden]:[]);
      return true;
    }catch(e){
      if(ticket===choice)throw e;
      return false;
    }finally{
      if(ticket===choice)set({sourcePending:false});
    }
  },
  restoreLibrary:()=>{
    if(get().profile || get().librarySource)return;
    try{
      const saved=JSON.parse(localStorage.getItem(sourceKey)||"null");
      if(Number.isSafeInteger(saved?.source?.id) && saved.source.id>0 && typeof saved.source.username==="string")
        activate(saved.source,Array.isArray(saved.hidden)?saved.hidden:[]);
    }catch{ /* empty on first start */ }
  },
  detachLibrary:()=>{
    if(get().profile)return;
    get().useGuestLibrary();
    remember();
  },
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

  guestLikes: [],
  savedPlaylists: [],
  moments: [],
  useGuestLibrary: () => {
    resetAccount();
    choice++;
    hidden.clear();
    set({librarySource:null,sourceLikes:[],sourceFavorites:[],sourcePending:false,listsError:"",likesError:""});
    const likes = get().guestLikes;
    set({ profile: null, likes, likedIds: ids(likes), likesNext: null, playlists: [], history: get().localHistory,
      likesLoading: false, playlistsLoading: false, historyLoading: false, likesAt: 0, historyAt: 0, playlistsAt: 0,
      feed: [], feedAt: 0, following: null });
  },
  toggleSavedPlaylist: (playlist) => {
    const saved = get().savedPlaylists;
    const exists = saved.some(p => p.id === playlist.id);
    // Закладка хранит только метаданные. Актуальный состав загружаем при открытии.
    set({ savedPlaylists: exists ? saved.filter(p => p.id !== playlist.id) : [{ ...playlist, artwork_url: playlist.artwork_url || playlist.tracks?.[0]?.artwork_url || null, tracks: [] }, ...saved] });
    persistLocal(get());
    get().toast(exists ? "Убрано из сохранённых" : "Плейлист сохранён на этом устройстве", "success");
  },
  toggleMoment: () => {
    const { current, position, moments, lyrics, lyricsOffset } = get();
    if (!current) return;
    const time = Math.max(0, Math.floor(position));
    const existing = moments.find(m => m.track.id === current.id && Math.abs(m.time - time) <= 2);
    const line=lyrics && (lyrics.kind==="synced"||lyrics.kind==="estimated")?atPosition(lyrics.lines,position+lyricsOffset):"";
    set({ moments: existing ? moments.filter(m => m !== existing) : [{ track: current, time, line }, ...moments] });
    persistLocal(get());
    get().toast(existing ? "Момент удалён" : "Момент сохранён в медиатеке", "success");
  },
  removeMoment: (moment) => {
    set({ moments: get().moments.filter(m => m !== moment) });
    persistLocal(get());
    get().toast("Момент удалён", "info", { label: "Отменить", run() {
      if (get().moments.some(m=>m.track.id===moment.track.id && m.time===moment.time)) return;
      set({ moments: [moment, ...get().moments] });
      persistLocal(get());
    }});
  },
  playMoment: ({ track, time }) => {
    if (get().current?.id !== track.id) get().playTracks([track], 0);
    else if (!get().playing && !get().buffering) get().togglePlay();
    get().seek(time);
  },

  toggleLike: async (track) => {
    const { profile, likedIds, likes } = get();
    if (pending.has(track.id)) return;
    const liked = Boolean(likedIds[track.id]);
    const previousIndex = likes.findIndex(t => t.id === track.id);
    const next = patchLike(likes, track, !liked);
    if (!profile) {
      const guestLikes=patchLike(get().guestLikes,track,!liked);
      if(get().librarySource){
        if(liked)hidden.add(track.id);
        else hidden.delete(track.id);
        remember();
      }
      const merged=combined(get().sourceLikes,guestLikes);
      set({ guestLikes, likes: merged, likedIds: ids(merged) });
      persistLocal(get());
      get().toast(liked ? "Убрано из лайков на этом устройстве" : "Сохранено в лайках на этом устройстве", "success");
      return;
    }
    const ticket = account;
    const requests = pending;
    requests.add(track.id);
    duringSync?.add(track.id);
    set({ likes: next, likedIds: ids(next) });
    try {
      await api().setLike(track.id, !liked);
      if (account === ticket) get().toast(liked ? "Лайк убран" : "Добавлено в лайки SoundCloud", "success");
    } catch (err) {
      if (account !== ticket) return;
      const restored = get().likes.filter(t => t.id !== track.id);
      if (liked) restored.splice(Math.max(0, previousIndex), 0, track);
      set({ likes: restored, likedIds: ids(restored) });
      get().toast((err as Error).message, "error");
    } finally {
      requests.delete(track.id);
    }
  },

  loadLikes: async (quiet = false) => {
    if(get().librarySource)return readLikes(false);
    const { profile, likesLoading } = get();
    if (!profile || likesLoading) return;
    const stamp = account;
    const changes = duringSync = new Set(pending);
    set({ likesLoading: true });
    try {
      const page = await api().getLikes();
      if (stamp !== account) return;
      const likes = [
        ...get().likes.filter(t => changes.has(t.id)),
        ...page.collection.filter(t => !changes.has(t.id)),
      ];
      set({ likes, likesNext: page.next, likedIds: ids(likes) });
    } catch (err) {
      if (!quiet && stamp === account) get().toast((err as Error).message, "error");
    } finally {
      if (duringSync === changes) duringSync = null;
      if (stamp === account) set({ likesLoading: false, likesAt: Date.now() });
    }
  },

  loadMoreLikes: async () => {
    if(get().librarySource)return readLikes(true);
    const { likesNext, likesLoading, profile } = get();
    if (!profile || !likesNext || likesLoading) return;
    const stamp = account;
    const changes = duringSync = new Set(pending);
    set({ likesLoading: true });
    try {
      const page = await api().getLikes(likesNext);
      if (stamp !== account) return;
      const likes = [...new Map([...get().likes, ...page.collection.filter(t => !changes.has(t.id))].map(t => [t.id, t])).values()];
      set({ likes, likedIds: ids(likes), likesNext: page.next === likesNext ? null : page.next });
    } catch {
      if (stamp === account) get().toast("Не удалось загрузить следующие треки. Попробуйте снова", "error");
    } finally {
      if (duringSync === changes) duringSync = null;
      if (stamp === account) set({ likesLoading: false });
    }
  },

  loadPlaylists: async (quiet = false) => {
    if(get().librarySource)return readLists();
    const { profile, playlists } = get();
    if (!profile || get().playlistsLoading) return;
    const stamp = account;
    set({ playlistsLoading: true });
    try {
      const list = await api().getPlaylists();
      if (stamp === account && playlists === get().playlists) set({ playlists: list });
    } catch (err) {
      if (!quiet && stamp === account) get().toast((err as Error).message, "error");
    } finally {
      if (stamp === account) set({ playlistsLoading: false, playlistsAt: Date.now() });
    }
  },

  loadHistory: async (quiet = false) => {
    const { profile } = get();
    if (!profile || get().historyLoading) return;
    const stamp = account;
    set({ historyLoading: true });
    try {
      const data = await api().getHistory();
      if (stamp === account) set({ history: mergeHistory(get().localHistory, data) });
    } catch (err) {
      if (!quiet && stamp === account && !get().history.length) get().toast((err as Error).message, "error");
    } finally {
      if (stamp === account) set({ historyLoading: false, historyAt: Date.now() });
    }
  },

  syncAccount: async () => {
    const st = get();
    if (!st.profile) return;
    const stale = Date.now() - 5 * 60_000;
    await Promise.all([
      st.likesAt < stale && st.likes.length <= 100 && st.loadLikes(true),
      st.playlistsAt < stale && st.loadPlaylists(true),
      st.historyAt < stale && st.loadHistory(true),
    ]);
  },

  // «Войти» везде открывает окно выбора сервиса; сам вход — connectService
  doLogin: async () => {
    get().openAccounts();
  },

  openAccounts: () => {
    set({ accountsOpen: true, accountsWelcome: false });
    void get().loadServices();
  },

  closeAccounts: () => {
    void api().cancelLogin().catch(() => undefined);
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
      if (id === "soundcloud") {
        const profile = await api().login();
        if (!profile) return false;
        resetAccount();
        choice++;
        hidden.clear();
        set({librarySource:null,sourceLikes:[],sourceFavorites:[],sourcePending:false,listsError:"",likesError:"",
          profile, likes: [], likedIds: {}, likesNext: null, playlists: [], history: get().localHistory,
          feed: [], feedAt: 0, following: null, likesLoading: false, playlistsLoading: false, historyLoading: false,
          likesAt: 0, historyAt: 0, playlistsAt: 0 });
        remember();
        get().toast(`Вы вошли как ${profile.username}`, "success");
        void get().loadServices();
        void get().syncAccount().catch(() => undefined);
        return true;
      }
      const list = await api().servicesConnect(id, opts);
      set({ services: list });
      const connected = list.find((x) => x.id === id)?.connected ?? false;
      if (connected) {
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
      if (id === "soundcloud") throw err;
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
    get().useGuestLibrary();
    void get().loadServices();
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
  };
};

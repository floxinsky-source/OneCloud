// preload главного окна: типизированный API через contextBridge
import { contextBridge, ipcRenderer } from "electron";
import { IPC } from "../shared/ipc";
import type { OneCloudApi, UpdateState } from "../shared/ipc";
import type { RepeatMode, SearchType, Settings } from "../shared/types";
type MediaCmd = "toggle" | "next" | "prev" | "like" | "islandLyrics" | `seek:${number}`;

const api: OneCloudApi = {
  // SoundCloud
  search: (query: string, type: SearchType) => ipcRenderer.invoke(IPC.search, query, type),
  searchNext: (next: string) => ipcRenderer.invoke(IPC.searchNext, next),
  getTrack: (idOrUrl: number | string) => ipcRenderer.invoke(IPC.track, idOrUrl),
  getStream: (trackId: number) => ipcRenderer.invoke(IPC.stream, trackId),
  resolve: (url: string) => ipcRenderer.invoke(IPC.resolve, url),
  getPlaylist: (idOrUrl: number | string) => ipcRenderer.invoke(IPC.playlist, idOrUrl),
  getRelated: (trackId: number) => ipcRenderer.invoke(IPC.related, trackId),
  hydrateTracks: (ids: number[]) => ipcRenderer.invoke(IPC.tracksHydrate, ids),
  createPlaylist: (title: string) => ipcRenderer.invoke(IPC.playlistCreate, title),
  addToPlaylist: (playlistId: number, trackId: number) =>
    ipcRenderer.invoke(IPC.playlistAddTrack, playlistId, trackId),
  removeFromPlaylist: (playlistId: number, trackId: number) =>
    ipcRenderer.invoke(IPC.playlistRemoveTrack, playlistId, trackId),

  // Тексты
  getLyrics: (req) => ipcRenderer.invoke(IPC.lyricsGet, req),
  lyricsCandidates: (req) => ipcRenderer.invoke(IPC.lyricsCandidates, req),
  applyLyricsCandidate: (trackId: number, key: string) => ipcRenderer.invoke(IPC.lyricsApply, trackId, key),
  markNoLyrics: (trackId: number) => ipcRenderer.invoke(IPC.lyricsNo, trackId),
  clearLyricsPick: (trackId: number) => ipcRenderer.invoke(IPC.lyricsClearPick, trackId),
  geniusStatus: () => ipcRenderer.invoke(IPC.lyricsGeniusStatus),
  geniusSave: (token?: string) => ipcRenderer.invoke(IPC.lyricsGeniusSave, token),
  findLyricsByLine: (line: string) => ipcRenderer.invoke(IPC.lyricsByLine, line),
  soundcloudStatus: () => ipcRenderer.invoke(IPC.authStatus),
  libraryProfile: address=>ipcRenderer.invoke(IPC.libraryProfile,address),
  publicLikes: (id,cursor)=>ipcRenderer.invoke(IPC.publicLikes,id,cursor),
  publicPlaylists: id=>ipcRenderer.invoke(IPC.publicPlaylists,id),
  openWebAccount: mode=>ipcRenderer.invoke(IPC.webAccount,mode),
  cancelLogin: () => ipcRenderer.invoke(IPC.authCancel),
  onSessionExpired: cb => {
    const listener=()=>cb();
    ipcRenderer.on(IPC.sessionExpired,listener);
    return ()=>{ipcRenderer.removeListener(IPC.sessionExpired,listener)};
  },
  cachedProfile: () => ipcRenderer.invoke(IPC.authCached),
  sysMem: () => ipcRenderer.invoke(IPC.sysMem),

  // локальные плейлисты
  loadLocalPlaylists: () => ipcRenderer.invoke(IPC.lpLoad),
  saveLocalPlaylists: (list) => ipcRenderer.invoke(IPC.lpSave, list),

  // импорт плейлистов
  importSpotify: (url: string) => ipcRenderer.invoke(IPC.importSpotify, url),
  importYandex: (url: string) => ipcRenderer.invoke(IPC.importYandex, url),
  importYoutube: (url: string) => ipcRenderer.invoke(IPC.importYoutube, url),
  servicesStatus: () => ipcRenderer.invoke(IPC.servicesStatus),
  servicesConnect: (id, opts) => ipcRenderer.invoke(IPC.servicesConnect, id, opts),
  servicesDisconnect: (id) => ipcRenderer.invoke(IPC.servicesDisconnect, id),
  servicesPlaylists: (id) => ipcRenderer.invoke(IPC.servicesPlaylists, id),
  servicesItems: (id, playlistId) => ipcRenderer.invoke(IPC.servicesItems, id, playlistId),
  importParseFile: (name: string, content: string) => ipcRenderer.invoke(IPC.importParse, name, content),
  importMatchOne: (item) => ipcRenderer.invoke(IPC.importMatchOne, item),
  saveCustomLyrics: (trackId: number, text: string, title?: string, artist?: string) =>
    ipcRenderer.invoke(IPC.lyricsCustom, trackId, text, title, artist),
  clearLyricsCache: () => ipcRenderer.invoke(IPC.lyricsClearCache),

  // Аккаунт
  login: () => ipcRenderer.invoke(IPC.login),
  restoreSession: () => ipcRenderer.invoke(IPC.restore),
  logout: () => ipcRenderer.invoke(IPC.logout),
  getLikes: (cursor?: string | null) => ipcRenderer.invoke(IPC.likes, cursor),
  getPlaylists: () => ipcRenderer.invoke(IPC.playlists),
  getHistory: () => ipcRenderer.invoke(IPC.history),
  setLike: (trackId: number, liked: boolean) => ipcRenderer.invoke(IPC.like, trackId, liked),

  // артисты / треки / лента / чарты
  getUser: (idOrUrl: number | string) => ipcRenderer.invoke(IPC.userGet, idOrUrl),
  getUserTracks: (userId: number) => ipcRenderer.invoke(IPC.userTracks, userId),
  getUserPlaylists: (userId: number) => ipcRenderer.invoke(IPC.userPlaylists, userId),
  setFollow: (userId: number, on: boolean) => ipcRenderer.invoke(IPC.userFollow, userId, on),
  isFollowing: (userId: number) => ipcRenderer.invoke(IPC.userIsFollowing, userId),
  getComments: (trackId: number) => ipcRenderer.invoke(IPC.comments, trackId),
  getFollowings: () => ipcRenderer.invoke(IPC.followings),
  getFeed: () => ipcRenderer.invoke(IPC.feed),
  getCharts: (genre: string) => ipcRenderer.invoke(IPC.charts, genre),

  // метаданные треков / перевод
  metaGet: (ids?: number[]) => ipcRenderer.invoke(IPC.metaGet, ids),
  metaSet: (trackId: number, patch: unknown) => ipcRenderer.invoke(IPC.metaSet, trackId, patch),
  translateLines: (lines: string[], lang: string) => ipcRenderer.invoke(IPC.translate, lines, lang),

  // интеграции
  lastfmStatus: () => ipcRenderer.invoke(IPC.lastfmStatus),
  lastfmConnect: (apiKey: string, apiSecret: string) => ipcRenderer.invoke(IPC.lastfmConnect, apiKey, apiSecret),
  lastfmDisconnect: () => ipcRenderer.invoke(IPC.lastfmDisconnect),
  lastfmNow: (payload: unknown) => ipcRenderer.invoke(IPC.lastfmNow, payload),
  lastfmScrobble: (payload: unknown) => ipcRenderer.invoke(IPC.lastfmScrobble, payload),
  telegramSend: (
    track: { title: string; permalink_url: string; username: string },
    imageDataUrl?: string | null,
  ) => ipcRenderer.invoke(IPC.telegramSend, track, imageDataUrl ?? null),
  telegramGet: () => ipcRenderer.invoke(IPC.telegramGet),
  telegramSave: (config: { botToken?: string; chatId?: string }) => ipcRenderer.invoke(IPC.telegramSave, config ?? {}),

  // Настройки
  loadCollection: () => ipcRenderer.invoke(IPC.collectionLoad),
  saveCollection: (data) => ipcRenderer.invoke(IPC.collectionSave, data),
  loadSettings: () => ipcRenderer.invoke(IPC.settingsLoad),
  saveSettings: (settings: Settings) => ipcRenderer.invoke(IPC.settingsSave, settings),
  flushSettings: (settings: Settings) => ipcRenderer.sendSync(IPC.settingsFlush, settings),
  savePosition: (id, seconds) => ipcRenderer.send(IPC.positionSave, id, seconds),

  // Окно
  minimize: () => ipcRenderer.send(IPC.winMinimize),
  setWindowFullscreen: (on) => ipcRenderer.send(IPC.winFullscreen,on),
  toggleMaximize: () => ipcRenderer.send(IPC.winToggleMax),
  close: () => ipcRenderer.send(IPC.winClose),
  isMaximized: () => ipcRenderer.invoke(IPC.winIsMaximized),
  onMaximizedChanged: (cb) => {
    const listener = (_e: unknown, maximized: boolean) => cb(maximized);
    ipcRenderer.on(IPC.winMaximizedChanged, listener);
    return () => ipcRenderer.removeListener(IPC.winMaximizedChanged, listener);
  },
  onShown: (cb) => {
    const listener = () => cb();
    ipcRenderer.on(IPC.winShown, listener);
    return () => ipcRenderer.removeListener(IPC.winShown, listener);
  },
  islandState: (s: unknown) => ipcRenderer.send("island:state", s),
  discordState: (s: unknown) => ipcRenderer.send("discord:state", s),
  onMedia: (cb: (cmd: MediaCmd) => void) => {
    const listener = (_e: unknown, cmd: MediaCmd) => cb(cmd);
    ipcRenderer.on(IPC.media, listener);
    return () => ipcRenderer.removeListener(IPC.media, listener);
  },

  // Заставка
  splashStatus: (text: string) => ipcRenderer.send(IPC.splashStatus, text),
  splashDone: () => ipcRenderer.send(IPC.splashDone),

  // Прочее
  openExternal: (url: string) => ipcRenderer.send(IPC.openExternal, url),
  devLog: (...args: unknown[]) =>
    ipcRenderer.send(
      IPC.devLog,
      args
        .map((a) => (typeof a === "string" ? a : JSON.stringify(a)))
        .join(" ")
        .slice(0, 2000),
    ),

  // Обновления
  checkForUpdates: () => ipcRenderer.invoke(IPC.updateCheck),
  installUpdate: () => ipcRenderer.send(IPC.updateInstall),
  onUpdateState: (cb) => {
    const listener = (_e: unknown, state: UpdateState) => cb(state);
    ipcRenderer.on(IPC.updateState, listener);
    return () => ipcRenderer.removeListener(IPC.updateState, listener);
  },
};

contextBridge.exposeInMainWorld("onecloud", api);
export type { OneCloudApi, RepeatMode };

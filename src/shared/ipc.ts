// Контракт между renderer и main (через contextBridge). Все имена каналов — в одном месте.
import type {
  LikesPage,
  LyricsCandidate,
  LyricsRequest,
  LyricsResult,
  LocalPlaylist,
  ImportMatchResult,
  ImportTrackItem,
  ServiceId,
  ServicePlaylist,
  ServiceStatus,
  LastfmStatus,
  Profile,
  ResolveResult,
  ScComment,
  ScPlaylist,
  ScTrack,
  ScUser,
  ScUserFull,
  ScrobblePayload,
  SearchResult,
  SearchType,
  Settings,
  StreamInfo,
  TelegramSendResult,
  TrackMeta,
  LineSearchResult,
} from "./types";

export const IPC = {
  search: "sc:search",
  searchNext: "sc:searchNext",
  track: "sc:track",
  stream: "sc:stream",
  resolve: "sc:resolve",
  playlist: "sc:playlist",
  related: "sc:related",
  tracksHydrate: "tracks:hydrate",
  playlistCreate: "playlist:create",
  playlistAddTrack: "playlist:addTrack",
  playlistRemoveTrack: "playlist:removeTrack",
  lyricsGet: "lyrics:get",
  lyricsCustom: "lyrics:custom",
  lyricsClearCache: "lyrics:clearCache",
  lyricsCandidates: "lyrics:candidates",
  lyricsApply: "lyrics:apply",
  lyricsNo: "lyrics:no",
  lyricsClearPick: "lyrics:clearPick",
  lyricsGeniusStatus: "lyrics:geniusStatus",
  lyricsGeniusSave: "lyrics:geniusSave",
  /** поиск песни по строчке из текста (LRCLIB) */
  lyricsByLine: "lyrics:byLine",
  /** состояние настройки OAuth для входа в браузере */
  authStatus: "auth:status",
  webAccount: "auth:web",
  libraryProfile: "library:profile",
  publicLikes: "library:likes",
  publicPlaylists: "library:playlists",
  authCancel: "auth:cancel",
  sessionExpired:"auth:expired",
  authCached: "auth:cached",
  /** объём оперативной памяти машины (онбординг, рекомендация профиля) */
  sysMem: "sys:mem",
  lpLoad: "lp:load",
  lpSave: "lp:save",
  importSpotify: "import:spotify",
  importYandex: "import:yandex",
  importYoutube: "import:youtube",
  servicesStatus: "services:status",
  servicesConnect: "services:connect",
  servicesDisconnect: "services:disconnect",
  servicesPlaylists: "services:playlists",
  servicesItems: "services:items",
  importParse: "import:parse",
  importMatchOne: "import:matchOne",
  login: "auth:login",
  restore: "auth:restore",
  logout: "auth:logout",
  likes: "user:likes",
  playlists: "user:playlists",
  history: "user:history",
  like: "user:like",
  // артисты, треки, лента, чарты
  userGet: "sc:user",
  userTracks: "sc:userTracks",
  userPlaylists: "sc:userPlaylists",
  userFollow: "sc:follow",
  userIsFollowing: "sc:isFollowing",
  comments: "sc:comments",
  followings: "sc:followings",
  feed: "sc:feed",
  charts: "sc:charts",
  // локальные метаданные треков
  metaGet: "meta:get",
  metaSet: "meta:set",
  // перевод текста
  translate: "translate:lines",
  // интеграции
  lastfmStatus: "lastfm:status",
  lastfmConnect: "lastfm:connect",
  lastfmDisconnect: "lastfm:disconnect",
  lastfmNow: "lastfm:now",
  lastfmScrobble: "lastfm:scrobble",
  telegramSend: "telegram:send",
  telegramGet: "telegram:get",
  telegramSave: "telegram:save",
  collectionLoad: "collection:load",
  collectionSave: "collection:save",
  settingsLoad: "settings:load",
  settingsSave: "settings:save",
  settingsFlush: "settings:flush",
  positionSave: "settings:position",
  winMinimize: "window:minimize",
  winFullscreen:"window:fullscreen",
  winToggleMax: "window:toggleMax",
  winClose: "window:close",
  winIsMaximized: "window:isMaximized",
  winMaximizedChanged: "window:maximizedChanged",
  winShown: "window:shown",
  splashStatus: "splash:status",
  splashDone: "splash:done",
  openExternal: "shell:openExternal",
  media: "app:media",
  devLog: "dev:log",
  updateCheck: "update:check",
  updateInstall: "update:install",
  updateState: "update:state",
} as const;

export type MainToRendererEvents = {
  [IPC.winMaximizedChanged]: (maximized: boolean) => void;
  [IPC.winShown]: () => void;
  /** команда с медиа-клавиш / трея / глобальных хоткеев: toggle | next | prev | like */
  [IPC.media]: (cmd: "toggle" | "next" | "prev" | "like" | "islandLyrics" | `seek:${number}`) => void;
  /** статус автообновления (electron-updater) */
  [IPC.updateState]: (state: UpdateState) => void;
};

/** Состояние автообновления (electron-updater + GitHub Releases). */
export interface UpdateState {
  status: "checking" | "available" | "none" | "downloading" | "downloaded" | "error" | "disabled";
  /** версия, доступная для установки */
  version?: string;
  /** текущая версия приложения */
  current?: string;
  /** прогресс скачивания, 0–100 */
  percent?: number;
  /** текст ошибки (status=error) */
  message?: string;
}

export interface OneCloudApi {
  search(query: string, type: SearchType): Promise<SearchResult>;
  searchNext(next: string): Promise<SearchResult>;
  getTrack(idOrUrl: number | string): Promise<ScTrack>;
  getStream(trackId: number): Promise<StreamInfo>;
  resolve(url: string): Promise<ResolveResult>;
  getPlaylist(idOrUrl: number | string): Promise<ScPlaylist>;
  getRelated(trackId: number): Promise<ScTrack[]>;
  /** докачать полные объекты треков по id (для заглушек без названия/обложки) */
  hydrateTracks(ids: number[]): Promise<ScTrack[]>;
  createPlaylist(title: string): Promise<ScPlaylist>;
  addToPlaylist(playlistId: number, trackId: number): Promise<boolean>;
  /** убрать трек из своего плейлиста SoundCloud */
  removeFromPlaylist(playlistId: number, trackId: number): Promise<boolean>;
  getLyrics(req: LyricsRequest): Promise<LyricsResult>;
  /** кандидаты текста для модалки «Не тот текст?» */
  lyricsCandidates(req: LyricsRequest): Promise<LyricsCandidate[]>;
  /** применить выбранный кандидата (запоминается для трека) */
  applyLyricsCandidate(trackId: number, key: string): Promise<LyricsResult>;
  /** пометить: у трека нет текста */
  markNoLyrics(trackId: number): Promise<LyricsResult>;
  /** снять выбор/пометку и запустить поиск заново */
  clearLyricsPick(trackId: number): Promise<void>;
  saveCustomLyrics(trackId: number, text: string, title?: string, artist?: string): Promise<LyricsResult>;
  clearLyricsCache(): Promise<void>;
  /** статус резервного источника Genius (токен хранится шифрованно, наружу — только маска) */
  geniusStatus(): Promise<{ configured: boolean; tokenMasked: string | null }>;
  /** сохранить/удалить токен Genius (пустая строка/undefined — удалить) */
  geniusSave(token?: string): Promise<{ configured: boolean; tokenMasked: string | null }>;
  /** поиск песни по строчке из текста (LRCLIB, минимум 2 слова) */
  findLyricsByLine(line: string): Promise<LineSearchResult[]>;
  soundcloudStatus(): Promise<{configured:boolean}>;
  libraryProfile(address:string):Promise<ScUser>;
  publicLikes(id:number,cursor?:string|null):Promise<LikesPage>;
  publicPlaylists(id:number):Promise<{own:ScPlaylist[];liked:ScPlaylist[];incomplete:boolean}>;
  openWebAccount(mode:"soundcloud"|"spotify"|"sc-browser"|"sp-browser"):Promise<string|null|void>;
  cancelLogin(): Promise<void>;
  onSessionExpired(cb:()=>void):()=>void;
  cachedProfile(): Promise<Profile | null>;
  /** общий объём оперативной памяти, байт (0 — неизвестно) */
  sysMem(): Promise<number>;
  // локальные плейлисты
  loadLocalPlaylists(): Promise<LocalPlaylist[]>;
  saveLocalPlaylists(list: LocalPlaylist[]): Promise<void>;
  // импорт плейлистов из внешних сервисов
  importSpotify(url: string): Promise<{ title: string; items: ImportTrackItem[] }>;
  importYandex(url: string): Promise<{ title: string; items: ImportTrackItem[] }>;
  importYoutube(url: string): Promise<{ title: string; items: ImportTrackItem[] }>;
  // подключённые сервисы
  servicesStatus(): Promise<ServiceStatus[]>;
  servicesConnect(id: ServiceId, opts?: { clientId?: string }): Promise<ServiceStatus[]>;
  servicesDisconnect(id: ServiceId): Promise<ServiceStatus[]>;
  servicesPlaylists(id: ServiceId): Promise<ServicePlaylist[]>;
  servicesItems(id: ServiceId, playlistId: string): Promise<{ title: string; items: ImportTrackItem[] }>;
  importParseFile(name: string, content: string): Promise<ImportTrackItem[]>;
  importMatchOne(item: ImportTrackItem): Promise<ImportMatchResult>;
  login(): Promise<Profile | null>;
  restoreSession(): Promise<Profile | null>;
  logout(): Promise<void>;
  getLikes(cursor?: string | null): Promise<LikesPage>;
  getPlaylists(): Promise<ScPlaylist[]>;
  getHistory(): Promise<ScTrack[]>;
  setLike(trackId: number, liked: boolean): Promise<boolean>;
  // страницы артиста / трека, лента подписок, чарты
  getUser(idOrUrl: number | string): Promise<ScUserFull>;
  getUserTracks(userId: number): Promise<ScTrack[]>;
  getUserPlaylists(userId: number): Promise<ScPlaylist[]>;
  setFollow(userId: number, on: boolean): Promise<boolean>;
  isFollowing(userId: number): Promise<boolean>;
  getComments(trackId: number): Promise<ScComment[]>;
  getFollowings(): Promise<ScUser[]>;
  getFeed(): Promise<ScTrack[]>;
  getCharts(genre: string): Promise<ScTrack[]>;
  // локальные метаданные (теги, оценка, заметка)
  metaGet(ids?: number[]): Promise<Record<string, TrackMeta>>;
  metaSet(trackId: number, patch: Partial<TrackMeta>): Promise<TrackMeta>;
  // перевод строк текста (бесплатный endpoint, кэш в main)
  translateLines(lines: string[], lang: string): Promise<string[]>;
  // интеграции
  lastfmStatus(): Promise<LastfmStatus>;
  lastfmConnect(apiKey: string, apiSecret: string): Promise<LastfmStatus>;
  lastfmDisconnect(): Promise<LastfmStatus>;
  lastfmNow(payload: ScrobblePayload): Promise<void>;
  lastfmScrobble(payload: ScrobblePayload): Promise<void>;
  telegramSend(
    track: { title: string; permalink_url: string; username: string; artwork_url?: string | null },
    imageDataUrl?: string | null,
  ): Promise<TelegramSendResult>;
  /** конфиг бота (chat_id замаскирован) */
  telegramGet(): Promise<{ botTokenMasked: string; chatId: string }>;
  telegramSave(config: { botToken?: string; chatId?: string }): Promise<{ botTokenMasked: string; chatId: string }>;
  loadCollection(): Promise<import("./types").Collection>;
  saveCollection(collection: import("./types").Collection): Promise<void>;
  loadSettings(): Promise<Settings | null>;
  saveSettings(settings: Settings): Promise<void>;
  flushSettings(settings: Settings): boolean;
  savePosition(id:number,seconds:number):void;
  minimize(): void;
  setWindowFullscreen(on:boolean):void;
  toggleMaximize(): void;
  close(): void;
  isMaximized(): Promise<boolean>;
  onMaximizedChanged(cb: (maximized: boolean) => void): () => void;
  onShown(cb: () => void): () => void;
  islandState(state: unknown): void;
  /** состояние плеера для Discord Rich Presence (троттлинг в main) */
  discordState(state: unknown): void;
  onMedia(cb: (cmd: "toggle" | "next" | "prev" | "like" | "islandLyrics" | `seek:${number}`) => void): () => void;
  splashStatus(text: string): void;
  splashDone(): void;
  openExternal(url: string): void;
  devLog(...args: unknown[]): void;
  /** проверить обновления вручную (в dev/без publish-конфига — status: disabled) */
  checkForUpdates(): Promise<UpdateState>;
  /** перезапустить и установить скачанное обновление */
  installUpdate(): void;
  /** подписка на статус автообновления из main */
  onUpdateState(cb: (state: UpdateState) => void): () => void;
}

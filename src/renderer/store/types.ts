// Типы центрального стора (zustand). Стор разрезан на слайсы, каждый со своей
// частью состояния и действий; AppStore — их пересечение. Все компоненты по-прежнему
// импортируют useApp из "../store" (см. store/index.ts).
import type {
  LyricsResult,
  LocalPlaylist,
  Profile,
  RepeatMode,
  ScComment,
  ScPlaylist,
  ScTrack,
  ScUserFull,
  SearchType,
  ServiceId,
  ServiceStatus,
  TrackMeta,
  TrackPalette,
  UiSettings,
} from "../../shared/types";

export interface Toast {
  id: number;
  text: string;
  kind: "info" | "error" | "success";
  /** кнопка действия в тосте (например «Отменить» для undo) */
  action?: { label: string; run: () => void };
}

export type Page =
  | "home"
  | "now"
  | "search"
  | "likes"
  | "playlists"
  | "history"
  | "moments"
  | "settings"
  | "playlist"
  | "mine"
  | "feed"
  | "charts"
  | "artist"
  | "track";

/** Порядок страниц для направления анимации переходов. */
export const PAGE_ORDER: Record<Page, number> = {
  home: 0,
  feed: 1,
  search: 2,
  charts: 3,
  likes: 4,
  playlists: 5,
  mine: 6,
  history: 7,
  moments: 6.5,
  settings: 8,
  now: 9,
  playlist: 10,
  artist: 11,
  track: 12,
};

export interface NavEntry {
  page: Page;
  playlist: ScPlaylist | null;
  /** страница артиста */
  artistId: number | null;
  /** страница трека */
  track: ScTrack | null;
}

// ---------- слайс: оболочка (инициализация, тосты, UI, модалки) ----------

export interface ShellSlice {
  shown: boolean;
  fullscreen: boolean;
  queueOpen: boolean;

  ui: UiSettings;
  glow: string;
  /** палитра обложки играющего трека */
  palette: TrackPalette;
  toasts: Toast[];

  /** контекстное меню трека (list — список, из которого вызвали: «Играть» встанет очередью из него) */
  menu: { x: number; y: number; track: ScTrack; list?: ScTrack[] } | null;
  /** выбор плейлиста для добавления трека (нужен сам трек — локально дописываем его в список) */
  pickerFor: ScTrack | null;
  /** модалка метаданных трека (теги / оценка / заметка) */
  metaFor: ScTrack | null;
  metaStore: Record<string, TrackMeta>;
  /** окно списка горячих клавиш (?) */
  helpOpen: boolean;
  /** таймер сна: off / N минут / до конца трека */
  sleepMode: "off" | "15" | "30" | "60" | "end";
  /** онбординг-визард (первый запуск или повтор из настроек) */
  onboardingOpen: boolean;
  /** модалка «Что нового» после обновления */
  whatsNewOpen: boolean;

  toast: (text: string, kind?: Toast["kind"], action?: Toast["action"]) => void;
  dropToast: (id: number) => void;
  init: () => Promise<void>;
  setFullscreen: (on: boolean) => void;
  setUi: (patch: Partial<UiSettings>) => void;
  toggleQueue: () => void;
  toggleHelp: () => void;
  /** повторно показать онбординг (кнопка в настройках) */
  startOnboarding: () => void;
  closeOnboarding: () => void;
  openWhatsNew: () => void;
  closeWhatsNew: () => void;
  openMenu: (x: number, y: number, track: ScTrack, list?: ScTrack[]) => void;
  closeMenu: () => void;
  openPicker: (track: ScTrack) => void;
  closePicker: () => void;
  createPlaylist: (title: string) => Promise<ScPlaylist | null>;
  addTrackToPlaylist: (playlistId: number, trackId: number, track?: ScTrack) => Promise<void>;
  /** убрать трек из своего плейлиста SoundCloud (оптимистично, с откатом при ошибке) */
  removeTrackFromPlaylist: (playlistId: number, trackId: number) => Promise<void>;
  openMetaModal: (track: ScTrack) => void;
  closeMetaModal: () => void;
  saveTrackMeta: (trackId: number, patch: Partial<TrackMeta>) => Promise<void>;
  /** таймер сна с плавным затуханием громкости */
  setSleepTimer: (mode: "off" | "15" | "30" | "60" | "end") => void;
}

// ---------- слайс: навигация и данные страниц ----------

export interface NavSlice {
  page: Page;
  openPlaylist: ScPlaylist | null;
  playlistLoading: boolean;
  playlistError: string | null;
  backStack: NavEntry[];
  fwdStack: NavEntry[];

  // страница артиста
  artistId: number | null;
  artist: ScUserFull | null;
  artistLoading: boolean;
  artistTracks: ScTrack[];
  artistTracksLoading: boolean;
  artistPlaylists: ScPlaylist[];
  artistPlaylistsLoading: boolean;
  /** подписка на артиста (null — гость/неизвестно) */
  following: boolean | null;

  // страница трека
  trackPage: ScTrack | null;
  trackComments: ScComment[];
  commentsLoading: boolean;

  // похожие треки
  related: ScTrack[];
  relatedLoading: boolean;
  relatedFor: number | null;

  // лента подписок и чарты
  feed: ScTrack[];
  feedLoading: boolean;
  feedAt: number;
  chartsGenre: string;
  charts: ScTrack[];
  chartsLoading: boolean;

  setPage: (page: Page) => void;
  goBack: () => void;
  goForward: () => void;
  openPlaylistPage: (playlist: ScPlaylist, resolved?: boolean) => Promise<void>;
  /** страница артиста: профиль, треки, альбомы, подписка */
  openArtistPage: (userId: number) => Promise<void>;
  loadArtistTracks: () => Promise<void>;
  loadArtistPlaylists: () => Promise<void>;
  toggleFollow: () => Promise<void>;
  /** страница трека: описание, статистика, комментарии */
  openTrackPage: (track: ScTrack) => Promise<void>;
  /** лента подписок: новые треки тех, на кого подписан */
  loadFeed: (force?: boolean) => Promise<void>;
  /** чарты SoundCloud по жанру */
  loadCharts: (genre?: string) => Promise<void>;
  loadRelated: (track: ScTrack) => Promise<void>;
}

// ---------- слайс: аккаунт и библиотека ----------

type LocalCollection = import("../../shared/types").Collection;
export interface LibrarySlice extends LocalCollection {
  toggleSavedPlaylist: (playlist: ScPlaylist) => void;
  toggleMoment: () => void;
  removeMoment: (moment: import("../../shared/types").Moment) => void;
  playMoment: (moment: import("../../shared/types").Moment) => void;
  librarySource: Profile | null;
  sourcePending:boolean;
  sourceLikes:ScTrack[];
  sourceFavorites:ScPlaylist[];
  listsError:string;
  likesError:string;
  attachLibrary:(address:string)=>Promise<boolean>;
  restoreLibrary:()=>void;
  detachLibrary:()=>void;
  useGuestLibrary: () => void;
  profile: Profile | null;
  /** подключённые сервисы (SoundCloud, Spotify, Яндекс Музыка, YouTube) */
  services: ServiceStatus[];
  /** окно «Аккаунты и сервисы»; welcome — первый запуск */
  accountsOpen: boolean;
  accountsWelcome: boolean;

  likes: ScTrack[];
  likedIds: Record<number, true>;
  likesNext: string | null;
  likesLoading: boolean;
  /** время последней успешной загрузки лайков (для автообновления и защиты от циклов) */
  likesAt: number;
  playlists: ScPlaylist[];
  playlistsLoading: boolean;
  playlistsAt: number;
  history: ScTrack[];
  historyLoading: boolean;
  historyAt: number;
  /** локальная история прослушиваний (SoundCloud пишет туда только официальные клиенты) */
  localHistory: ScTrack[];

  /** локальные плейлисты (работают без входа) */
  localPlaylists: LocalPlaylist[];

  toggleLike: (track: ScTrack) => Promise<void>;
  loadLikes: (quiet?: boolean) => Promise<void>;
  loadMoreLikes: () => Promise<void>;
  loadPlaylists: (quiet?: boolean) => Promise<void>;
  loadHistory: (quiet?: boolean) => Promise<void>;
  /** Тихая пересинхронизация аккаунта (фокус окна/возврат из свёрнутого состояния):
   *  без тостов об ошибках, лайки/плейлисты/история подтягиваются с сервера. */
  syncAccount: () => Promise<void>;
  /** «Войти» везде открывает окно выбора сервиса */
  doLogin: () => Promise<void>;
  doLogout: () => Promise<void>;
  openAccounts: () => void;
  closeAccounts: () => void;
  loadServices: () => Promise<void>;
  connectService: (id: ServiceId, opts?: { clientId?: string }) => Promise<boolean>;
  disconnectService: (id: ServiceId) => Promise<void>;
  lpCreate: (title: string) => LocalPlaylist;
  lpRename: (id: string, title: string) => void;
  lpDelete: (id: string) => void;
  lpAddTrack: (id: string, track: ScTrack) => void;
  lpSetTracks: (id: string, tracks: ScTrack[]) => void;
  lpReplaceAll: (list: LocalPlaylist[]) => void;
}

// ---------- слайс: плеер ----------

export interface PlayerSlice {
  queue: ScTrack[];
  index: number;
  current: ScTrack | null;
  playing: boolean;
  buffering: boolean;
  position: number;
  duration: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;

  playTracks: (tracks: ScTrack[], start: number) => void;
  /** проиграть и открыть экран «Сейчас играет» (для явных кликов по трекам) */
  playNow: (tracks: ScTrack[], start: number) => void;
  /** одиночный трек в «радио»-режиме: очередь добирается похожими, чтобы next/prev работал */
  playTrack: (track: ScTrack) => void;
  /** плейлист целиком: при заглушках в поиске сначала докачивает полный плейлист */
  playPlaylist: (playlist: ScPlaylist) => Promise<void>;
  /** добирает похожие треки к очереди из одного трека (радио-режим) */
  fillQueueFromRelated: (track: ScTrack) => Promise<void>;
  playNext: (track: ScTrack) => void;
  addToQueue: (track: ScTrack) => void;
  removeFromQueue: (trackId: number, atPos?: number) => void;
  togglePlay: () => void;
  next: () => void;
  prev: () => void;
  seek: (t: number) => void;
  setVolume: (v: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  setRepeat: (value:RepeatMode) => void;
  cycleRepeat: () => void;
  handleEnd: (natural: boolean) => void;
}

// ---------- слайс: тексты песен ----------

export interface LyricsSlice {
  lyrics: LyricsResult | null;
  lyricsLoading: boolean;
  lyricsOffset: number;
  lyricOffsets: Record<string, number>;
  customModal: number | null;
  tapSyncOpen: boolean;
  /** модалка «Не тот текст?» */
  lyricsPickerOpen: boolean;
  /** полный LRC-редактор */
  lrcEditorOpen: boolean;

  loadLyrics: (track: ScTrack, force?: boolean) => Promise<void>;
  shiftLyrics: (delta: number) => void;
  resetLyricsShift: () => void;
  openCustomModal: () => void;
  closeCustomModal: () => void;
  saveCustom: (text: string) => Promise<void>;
  clearLyricsCache: () => Promise<void>;
  openTapSync: () => void;
  closeTapSync: () => void;
  openLyricsPicker: () => void;
  closeLyricsPicker: () => void;
  /** полный LRC-редактор */
  openLrcEditor: () => void;
  closeLrcEditor: () => void;
  /** применить кандидата из модалки «Не тот текст?» */
  applyLyricsPick: (key: string) => Promise<void>;
  /** пометить: у текущего трека нет текста */
  markNoLyrics: () => Promise<void>;
  /** снять выбор/пометку и найти заново */
  clearLyricsPick: () => void;
}

// ---------- слайс: поиск ----------

export interface SearchSlice {
  query: string;
  searchTab: SearchType;
  results: Partial<Record<SearchType, { items: unknown[]; next: string | null }>>;
  searching: boolean;
  lineSearch: boolean;
  searchError: string;
  setLineSearch: (on:boolean)=>void;

  setQuery: (q: string) => void;
  setSearchTab: (tab: SearchType) => void;
  runSearch: () => Promise<void>;
  loadMoreSearch: () => Promise<void>;
  handleLink: () => Promise<void>;
}

/** Полное состояние приложения: пересечение слайсов. */
export type AppStore = ShellSlice & NavSlice & LibrarySlice & PlayerSlice & LyricsSlice & SearchSlice;

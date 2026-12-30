// Общие типы данных SoundCloud / текстов / настроек (используются в main, preload и renderer)
import type { PerfProfile } from "./profiles";
import type { ThemePresetId } from "./themePresets";

export interface ScUser {
  id: number;
  username: string;
  permalink_url: string;
  avatar_url: string | null;
  full_name?: string;
  verified?: boolean;
  followers_count?: number;
  track_count?: number;
}

export interface TranscodingFormat {
  protocol: string;
  mime_type: string;
}

export interface Transcoding {
  url: string;
  preset: string;
  duration: number;
  snipped: boolean;
  format: TranscodingFormat;
  quality: string;
}

export interface ScTrack {
  id: number;
  urn: string;
  title: string;
  permalink_url: string;
  artwork_url: string | null;
  /** длительность в миллисекундах */
  duration: number;
  full_track?: boolean;
  playback_count?: number;
  favoritings_count?: number;
  reposts_count?: number;
  comment_count?: number;
  created_at?: string;
  genre?: string;
  description?: string;
  /** теги трека строкой вида "tag1 "tag with spaces" tag2" */
  tag_list?: string;
  user: ScUser;
  media?: { transcodings: Transcoding[] };
  policy?: string;
  streamable?: boolean;
  state?: string;
  /** локальный признак лайка (не из API) */
  user_liked?: boolean;
}

export interface ScPlaylist {
  id: number;
  urn: string;
  title: string;
  permalink_url: string;
  artwork_url: string | null;
  track_count: number;
  duration: number;
  user: ScUser;
  tracks: ScTrack[];
  is_album?: boolean;
  description?: string | null;
  created_at?: string;
}

export type SearchType = "tracks" | "playlists" | "users";

/** Расширенный профиль артиста (страница артиста). */
export interface ScUserFull extends ScUser {
  description?: string | null;
  city?: string;
  country?: string;
  playlist_count?: number;
  comments_count?: number;
  web_profiles?: Record<string, string> | null;
  tags?: string[];
  first_name?: string;
  last_name?: string;
}

/** Комментарий к треку (timestamp — мс от начала трека). */
export interface ScComment {
  id: number;
  body: string;
  created_at?: string;
  timestamp: number;
  user: ScUser;
}

/** Локальные метаданные трека: теги, оценка, заметка. */
export interface TrackMeta {
  tags: string[];
  rating: number;
  note: string;
  at: number;
}

export interface LastfmStatus {
  connected: boolean;
  username: string | null;
  hasKeys: boolean;
}

/** Параметры скробблинга/now playing в Last.fm. */
export interface ScrobblePayload {
  artist: string;
  track: string;
  album?: string;
  durationSec?: number;
  /** unix-время начала прослушивания (секунды) */
  startedAt?: number;
}

/** Ответ telegram:send. */
export interface TelegramSendResult {
  ok: boolean;
  error?: string;
}

/** Настройки эффектов звука (slowed + reverb / nightcore). */
export interface FxSettings {
  /** любой из параметров отличается от нейтрального */
  on: boolean;
  /** 0.5–2, vinyl-стиль (питч следует за скоростью) */
  speed: number;
  /** сдвиг тона в полутонах, -12…12 */
  pitch: number;
  /** 0–100% */
  reverb: number;
}

export interface SearchResult {
  type: SearchType;
  tracks?: ScTrack[];
  playlists?: ScPlaylist[];
  users?: ScUser[];
  next: string | null;
}

export interface LyricsWord {
  word: string;
  start: number;
  end: number;
}

export interface LyricsLine {
  time: number;
  text: string;
  words: LyricsWord[];
}

/** synced — тайминги из LRC (LRCLIB/QQ Music/NetEase); estimated — примерные (обычный текст,
 *  время распределено); plain — без таймингов. genius — текст из Genius (резервный источник,
 *  всегда estimated/plain). */
export type LyricsKind = "synced" | "estimated" | "plain" | "none";
export type LyricsSource = "custom" | "pick" | "cache" | "lrclib" | "genius" | "qq" | "netease" | null;

/** Нормализованная запись текста из любого внешнего источника (LRCLIB / QQ Music / NetEase /
 *  Genius). Все провайдеры возвращают именно такую форму — lyrics.ts.rank и кэш не различают,
 *  откуда пришла запись. */
export interface RemoteTrack {
  trackName?: string;
  name?: string;
  artistName?: string;
  albumName?: string | null;
  /** длительность в секундах */
  duration?: number;
  plainLyrics?: string | null;
  /** LRC с тайм-тегами, если источник их отдал */
  syncedLyrics?: string | null;
}

export interface LyricsResult {
  kind: LyricsKind;
  lines: LyricsLine[];
  plain: string | null;
  source: LyricsSource;
  title: string | null;
  artist: string | null;
  /** название/исполнитель записи, чей текст был принят */
  matchedTitle?: string | null;
  matchedArtist?: string | null;
  /** текст найден как оригинал кавера */
  cover?: boolean;
  /** настоящий источник, если result пришёл из кэша (тогда source = "cache") */
  origin?: LyricsSource;
}

/** Кандидат текста для модалки «Не тот текст?» */
export interface LyricsCandidate {
  key: string;
  title: string;
  artist: string;
  /** длительность в секундах, 0 — неизвестна */
  duration: number;
  synced: boolean;
  plain: boolean;
  score: number;
  /** первые две строки превью */
  preview: string[];
  /** найден как оригинал кавера */
  cover?: boolean;
  /** кандидат из резервного источника Genius (без синхронных таймингов) */
  genius?: boolean;
  /** кандидат из внешнего источника с синхронным LRC */
  provider?: "qq" | "netease";
}

export interface LyricsRequest {
  trackId: number;
  username: string;
  title: string;
  durationMs: number;
  /** игнорировать кэш и искать в LRCLIB заново («Найти ещё раз») */
  force?: boolean;
  /** ручной поиск из модалки «Не тот текст?»: своя пара название/артист */
  queryTitle?: string;
  queryArtist?: string;
}

export interface Profile {
  id: number;
  username: string;
  avatar_url: string | null;
  permalink_url: string;
  full_name?: string;
  followers_count?: number;
  track_count?: number;
}

export type StreamProtocol = "progressive" | "hls";

export interface StreamInfo {
  url: string;
  protocol: StreamProtocol;
  track: ScTrack;
}

export type RepeatMode = "off" | "all" | "one";

/** Пользовательские настройки интерфейса (страница «Настройки»). */
export type SnowMode = "winter" | "always" | "off";
export interface UiSettings {
  snow: SnowMode;
  wallpaper: boolean;
  wallpaperDim: number;
  autoplayRelated: boolean;
  reduceMotion: boolean;
  glass: boolean;
  /** множитель размера текста песен, 0.8–1.5 */
  lyricScale: number;
  /** множитель размытия фонового свечения, 0.4–1.6 */
  blurIntensity: number;
  /** опережение подсветки слов, мс (0–300) */
  lookaheadMs: number;
  /** анимированное свечение фона вкл/выкл */
  bgAnimations: boolean;
  /** громкость при запуске, 0–1 */
  defaultVolume: number;
  rememberVolume: boolean;
  /** закрывать окно в трей вместо выхода */
  closeToTray: boolean;
  /** цвета из обложки: везде / полноэкранный и главная / выключено */
  colorMode: "everywhere" | "bright" | "off";
  /** режим текста в полноэкранном виде */
  lyricsMode: "karaoke" | "kino" | "minimal";
  /** стиль анимации текста песен: плавная заливка / волна / неон / пульс / фокус */
  lyricsAnim: "smooth" | "wave" | "neon" | "pulse" | "focus";
  /** скорость воспроизведения 0.75–1.5 (тон сохраняется) */
  speed: number;
  /** акцент интерфейса: "auto" (из обложки) или hex-пресет */
  accentPreset: string;
  /** slowed + reverb / nightcore */
  fx: FxSettings;
  /** визуализатор в полноэкранном режиме */
  visualizer: boolean;
  /** сцена атмосферы в полноэкранном режиме */
  vizScene: "aurora" | "bokeh" | "stars" | "rings" | "embers" | "rays" | "ribbon" | "eclipse" | "tunnel";
  /** сила эффектов атмосферы, 0.4–1.6 */
  vizIntensity: number;
  /** построчный перевод текста песен */
  translateOn: boolean;
  /** язык перевода */
  translateLang: string;
  /** авто-таймкоды: если синхронного текста нет — анализ звука и умная раскладка строк */
  autoTimings: boolean;
  /** устройство вывода (deviceId из enumerateDevices, "" — системное по умолчанию) */
  outputDeviceId: string;
  /** автоматически отправлять «Сейчас слушаю» в Telegram */
  telegramAuto: boolean;
  /** автозапуск приложения вместе с Windows */
  autostart: boolean;
  /** глобальная горячая клавиша показать/скрыть окно (акселератор Electron) */
  toggleHotkey: string;
  /** профиль производительности (Classic / Lite / Ultra-Lite) */
  profile: PerfProfile;
  /** пресет темы оформления (Blood Red / AMOLED Pure / …) */
  themePreset: ThemePresetId;
  /** реактивный акцент: пульс обложки/прогресса в такт басу */
  accentPulse: boolean;
  /** фон полноэкранного режима: кроваво-красный (по умолчанию) / под обложку / чёрный */
  fsBg: "blood" | "cover" | "black";
  /** анимированные пятна-«меш» на фоне полноэкранного режима */
  fsBlobs: boolean;
  /** зерно и виньетка поверх фона полноэкранного режима */
  fsGrain: boolean;
  /** строка песни в динамике-айленде (одна строка, с фейдом) */
  islandLyric: boolean;
  /** продолжать с места остановки после перезапуска приложения */
  autoResume: boolean;
  /** онбординг-визард уже пройден */
  onboardingDone: boolean;
  /** Discord Rich Presence включён */
  discordOn: boolean;
  /** Client ID Discord-приложения (создаётся на discord.com/developers) */
  discordClientId: string;
  /** глобальные хоткеи: лайк / след. / пред. трек (акселераторы Electron) */
  likeHotkey: string;
  nextHotkey: string;
  prevHotkey: string;
}

export const DEFAULT_UI: UiSettings = {
  snow: "winter",
  wallpaper: false,
  wallpaperDim: 0.64,
  autoplayRelated: true,
  reduceMotion: false,
  glass: true,
  lyricScale: 1,
  blurIntensity: 1,
  lookaheadMs: 100,
  bgAnimations: true,
  defaultVolume: 0.8,
  rememberVolume: true,
  closeToTray: false,
  colorMode: "bright",
  lyricsMode: "karaoke",
  lyricsAnim: "smooth",
  speed: 1,
  accentPreset: "auto",
  fx: { on: false, speed: 1, pitch: 0, reverb: 0 },
  visualizer: true,
  vizScene: "ribbon",
  vizIntensity: 1,
  translateOn: false,
  translateLang: "ru",
  autoTimings: true,
  outputDeviceId: "",
  telegramAuto: false,
  autostart: false,
  toggleHotkey: "Control+Alt+O",
  profile: "classic",
  themePreset: "blood",
  accentPulse: true,
  fsBg: "blood",
  fsBlobs: true,
  fsGrain: true,
  islandLyric: true,
  autoResume: true,
  onboardingDone: false,
  discordOn: false,
  discordClientId: "",
  likeHotkey: "Alt+Shift+L",
  nextHotkey: "Alt+Shift+N",
  prevHotkey: "Alt+Shift+P",
};

export interface Moment {
  track: ScTrack;
  time: number;
  line: string;
}
export interface Collection {
  guestLikes: ScTrack[];
  savedPlaylists: ScPlaylist[];
  moments: Moment[];
}

export interface Settings {
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  lastTrack: ScTrack | null;
  queue: ScTrack[];
  index: number;
  ui: UiSettings;
  /** сдвиг текста для конкретных треков (ключ — id трека) */
  lyricOffsets: Record<string, number>;
  /** локальная история прослушиваний (SoundCloud пишет только официальные клиенты) */
  localHistory?: ScTrack[];
  /** позиция в треке при последнем сохранении, секунды (автовозобновление после перезапуска) */
  lastPos?: number;
}

/** Кандидат «поиска песни по строчке текста» (LRCLIB). */
export interface LineSearchResult {
  title: string;
  artist: string;
  album: string | null;
  /** длительность в секундах, 0 — неизвестна */
  duration: number;
  /** есть синхронный LRC */
  synced: boolean;
  /** первые строки найденного текста (превью совпадения) */
  preview: string[];
}

export type ResolveResult =
  | { type: "track"; track: ScTrack }
  | { type: "playlist"; playlist: ScPlaylist };

/** Полная палитра трека, извлечённая из обложки (node-vibrant). */
export interface TrackPalette {
  /** главный акцент (rgb()) */
  accent: string;
  /** вторичный акцент для градиентов и меша */
  accent2: string;
  /** тёмный тон обложки (фоны, подложки) */
  dark: string;
  mid: string;
  light: string;
  /** цвет текста НА акценте с контрастом ≥ 4.5:1 */
  textOnAccent: string;
  /** css-строка для свечения фона */
  glow: string;
  /** true — обложка не дала живых цветов, применён фирменный красный */
  fallback?: boolean;
}

export interface LikesPage {
  collection: ScTrack[];
  next: string | null;
}

/** Локальный плейлист (в JSON в userData, работает без входа). */
export interface LocalPlaylist {
  id: string;
  title: string;
  createdAt: number;
  tracks: ScTrack[];
}

/** Строка списка из внешнего сервиса для импорта */
export interface ImportTrackItem {
  artist: string;
  title: string;
  durationMs?: number;
}

export interface ImportMatchCandidate {
  id: number;
  title: string;
  artist: string;
  artwork: string | null;
  durationMs: number;
  permalink: string;
}

export interface ImportMatchResult {
  best: ImportMatchCandidate | null;
  candidates: ImportMatchCandidate[];
  titleSim: number;
  score: number;
}

/** Сервисы, которые можно подключить. SoundCloud — основной (через него играет музыка). */
export type ServiceId = "soundcloud" | "spotify" | "yandex" | "youtube";

export interface ServiceStatus {
  id: ServiceId;
  connected: boolean;
  /** имя пользователя в сервисе */
  user?: string;
  /** сохранённый Client ID (Spotify) */
  clientId?: string;
}

/** Плейлист в подключённом аккаунте (для выбора в «Импорте»). */
export interface ServicePlaylist {
  id: string;
  title: string;
  count: number;
}

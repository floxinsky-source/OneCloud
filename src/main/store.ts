// Простейшее JSON-хранилище в app.getPath("userData") — без нативных модулей.
import { app } from "electron";
import fs from "node:fs";
import path from "node:path";

// Ключи перечислены явно, StoreName = keyof typeof FILES: обращение к
// незарегистрированному файлу ловится компилятором, а не падает в рантайме
// с «The "path" argument must be of type string».
const FILES = {
  settings: "settings.json",
  position: "position.json",
  collection: "collection.json",
  auth: "auth.json",
  /** client_id, рабочие маршруты api-v2 и id текущего пользователя */
  misc: "misc.json",
  lyricsCache: "lyrics-cache.json",
  /** выбор пользователя из модалки «Не тот текст?» — приоритет выше кэша */
  lyricsPicks: "lyrics-picks.json",
  customLyrics: "custom-lyrics.json",
  palette: "palette-cache.json",
  /** локальные плейлисты (работают без входа) */
  localPlaylists: "local-playlists.json",
  /** локальные метаданные треков: теги, оценки, заметки */
  trackMeta: "track-meta.json",
  /** кэш перевода строк текста */
  translations: "translations.json",
  /** ключи и сессии интеграций: Last.fm, Telegram-бот */
  integrations: "integrations.json",
  /** зашифрованные токены подключённых сервисов (Spotify, Яндекс Музыка) */
  secrets: "secrets.json",
  /** несекретные данные подключений: Client ID Spotify, имена пользователей */
  services: "services.json",
} as const;

export type StoreName = keyof typeof FILES;

function filePath(name: StoreName): string {
  return path.join(app.getPath("userData"), FILES[name]);
}

export function readJson<T>(name: StoreName, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(filePath(name), "utf8")) as T;
  } catch {
    return fallback;
  }
}

export function writeJson(name: StoreName, data: unknown): void {
  const dir = app.getPath("userData");
  fs.mkdirSync(dir, { recursive: true });
  const target = filePath(name);
  const tmp = `${target}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data), "utf8");
  fs.renameSync(tmp, target);
}

/** Атомарно обновить часть JSON-файла и вернуть новое состояние. */
export function updateJson<T extends object>(name: StoreName, fallback: T, patch: Partial<T>): T {
  const next = { ...readJson(name, fallback), ...patch };
  writeJson(name, next);
  return next;
}

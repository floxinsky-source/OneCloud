// Обёртка SoundCloud: библиотека soundcloud.ts для client_id/поиска/стримов,
// прямые запросы api-v2 с OAuth-токеном для пользовательских данных.
// Часть пользовательских эндпоинтов api-v2 недокументирована, поэтому каждый
// запрос идёт по цепочке путей-кандидатов; сработавший путь запоминается в
// misc.json и логируется в консоль, а пользователю показывается понятная ошибка.
import { Soundcloud } from "soundcloud.ts";
import { readJson, writeJson } from "./store";
import { readToken } from "./token";
import type {
  LikesPage,
  ResolveResult,
  ScComment,
  ScPlaylist,
  ScTrack,
  ScUser,
  ScUserFull,
  SearchResult,
  SearchType,
  StreamInfo,
} from "../shared/types";

/* eslint-disable @typescript-eslint/no-explicit-any */

export const sc = new Soundcloud();

export class AuthError extends Error {
  constructor(message = "Требуется вход в аккаунт SoundCloud") {
    super(message);
    this.name = "AuthError";
  }
}

// ---------- misc-хранилище: client_id, рабочий user_id и маршруты ----------

interface MiscStore {
  clientId: string | null;
  /** id текущего пользователя (для путей users/{id}/...) */
  meId?: number;
  /** маршрут ленты лайков */
  likesPath?: string;
  /** маршрут истории прослушиваний */
  historyPath?: string;
  /** маршрут плейлистов */
  playlistsPath?: string;
  /** рабочий способ постановки лайка: track_likes | me_track_likes | track_likes_post */
  likeToggle?: string;
  /** рабочий путь создания плейлиста: playlists | me_playlists */
  playlistCreate?: string;
  /** рабочая форма тела PUT playlists/{id}: full_objects (как веб-клиент) | urns */
  playlistAdd?: string;
}

function readMisc(): MiscStore {
  return readJson<MiscStore>("misc", { clientId: null });
}

function updateMisc(patch: Partial<MiscStore>): void {
  writeJson("misc", { ...readMisc(), ...patch });
}

let clientIdPromise: Promise<string> | null = null;

export function ensureClientId(): Promise<string> {
  const saved = readMisc();
  if (!sc.api.clientId && saved.clientId) {
    sc.api.clientId = saved.clientId;
  }
  if (!clientIdPromise) {
    clientIdPromise = sc.api
      .getClientId()
      .then((id: string) => {
        updateMisc({ clientId: id });
        return id;
      })
      .catch((err: Error) => {
        clientIdPromise = null;
        throw new Error(`Не удалось получить client_id SoundCloud: ${err.message}`);
      });
  }
  return clientIdPromise;
}

// ---------- HTTP ----------

/** Толерантный разбор ответа: пустое тело -> null, битый JSON -> текст (не бросаем исключение). */
async function parseResponse(res: Response, label: string): Promise<any> {
  if (res.status === 401 || res.status === 403) {
    throw new AuthError("Сессия SoundCloud недействительна, войдите заново");
  }
  if (!res.ok) throw new Error(`SoundCloud API ${res.status}: ${label}`);
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/**
 * Курсоры/next_href приходят из рендера и подставляются в запросы с OAuth-токеном.
 * Принимаем только относительные пути и абсолютные URL с хостом api-v2.soundcloud.com:
 * токен не должен уезжать на сторонний домен даже при скомпрометированном рендере.
 */
function guardApiUrl(url: string): string {
  if (!url.startsWith("http")) return url;
  try {
    const u = new URL(url);
    if (/(^|\.)soundcloud\.com$/i.test(u.hostname) && u.protocol === "https:") return u.toString();
  } catch {
    // некорректный URL — упадём ниже
  }
  throw new Error("Недопустимый адрес запроса SoundCloud API");
}

/** Запрос с OAuth-токеном (пользовательские данные api-v2). */
async function authedFetch(pathOrUrl: string, init?: { method?: string; body?: unknown }): Promise<any> {
  const token = await readToken();
  if (!token) throw new AuthError();
  const clientId = await ensureClientId();
  const url0 = guardApiUrl(
    pathOrUrl.startsWith("http")
      ? pathOrUrl
      : `https://api-v2.soundcloud.com/${pathOrUrl.replace(/^\//, "")}`,
  );
  let url = url0;
  if (!url.includes("client_id=")) {
    url += (url.includes("?") ? "&" : "?") + `client_id=${clientId}`;
  }
  // веб-клиент SoundCloud всегда передаёт oauth_token в query — некоторые маршруты api-v2
  // (особенно запись: PUT/POST/DELETE) принимают токен только в таком виде;
  // Authorization-заголовок оставляем для совместимости, дублирование безвредно
  if (!url.includes("oauth_token=")) {
    url += `&oauth_token=${encodeURIComponent(token)}`;
  }
  const res = await fetch(url, {
    method: init?.method ?? "GET",
    headers: { Accept: "application/json", Authorization: `OAuth ${token}` },
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  return parseResponse(res, url.split("?")[0]);
}

/** Публичный запрос без токена; принимает и относительный путь api-v2. */
async function publicFetch(urlOrPath: string): Promise<any> {
  const clientId = await ensureClientId();
  const base = guardApiUrl(
    urlOrPath.startsWith("http")
      ? urlOrPath
      : `https://api-v2.soundcloud.com/${urlOrPath.replace(/^\//, "")}`,
  );
  const full = base.includes("client_id=") ? base : base + (base.includes("?") ? "&" : "?") + `client_id=${clientId}`;
  const res = await fetch(full, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(15000) });
  return parseResponse(res, full.split("?")[0]);
}

type PathSource = string | (() => Promise<string>);

/**
 * Пробует пути-кандидаты по очереди; сработавший запоминает в misc (key) и логирует.
 * Источники-функции вычисляются лениво (например, требуют getMe()).
 */
async function authedTryPaths(sources: PathSource[], key: "likesPath" | "historyPath" | "playlistsPath"): Promise<any> {
  const saved = readMisc()[key];
  const queue: PathSource[] = [];
  if (saved) queue.push(saved);
  queue.push(...sources.filter((s) => s !== saved));

  const tried: string[] = [];
  const errors: string[] = [];
  for (const source of queue) {
    let path: string;
    try {
      path = typeof source === "function" ? await source() : source;
    } catch (err) {
      if (err instanceof AuthError) throw err;
      errors.push((err as Error).message);
      continue;
    }
    if (tried.includes(path)) continue;
    tried.push(path);
    try {
      const data = await authedFetch(path);
      if (path !== saved) {
        updateMisc({ [key]: path });
        console.log(`[soundcloud] рабочий путь (${key}): ${path.split("?")[0]}`);
      }
      return data;
    } catch (err) {
      if (err instanceof AuthError) throw err;
      errors.push(`${path.split("?")[0]} -> ${(err as Error).message}`);
      console.log(`[soundcloud] путь не сработал: ${errors[errors.length - 1]}`);
    }
  }
  throw new Error(`SoundCloud не вернул данные (${key}). Пробовали: ${errors.join(" | ") || "нет кандидатов"}`);
}

// ---------- маппинг ----------

export function mapUser(u: any): ScUser {
  return {
    id: u.id ?? 0,
    username: u.username ?? u.full_name ?? "Неизвестный исполнитель",
    permalink_url: u.permalink_url ?? "",
    avatar_url: u.avatar_url ?? null,
    full_name: u.full_name,
    verified: u.verified,
    followers_count: u.followers_count,
    track_count: u.track_count,
  };
}

export function mapTrack(t: any): ScTrack {
  return {
    id: t.id,
    urn: t.urn ?? `soundcloud:tracks:${t.id}`,
    // частичные треки из плейлистов бывают без title — не даём пустой строке уехать в UI
    title: t.title ?? "Без названия",
    permalink_url: t.permalink_url ?? "",
    artwork_url: t.artwork_url ?? null,
    // в чартах/трендах длительность приходит в full_duration
    duration: t.duration ?? t.full_duration ?? 0,
    full_track: !t.full_duration || t.full_duration > (t.duration ?? 0) + 1000,
    playback_count: t.playback_count,
    favoritings_count: t.likes_count ?? t.favoritings_count,
    reposts_count: t.reposts_count,
    comment_count: t.comment_count,
    created_at: t.created_at,
    genre: t.genre,
    description: t.description,
    tag_list: t.tag_list,
    user: mapUser(t.user ?? {}),
    policy: t.policy,
    streamable: t.streamable,
    state: t.state,
  };
}

function mapPlaylist(p: any): ScPlaylist {
  return {
    id: p.id,
    urn: p.urn ?? `soundcloud:playlists:${p.id}`,
    title: p.title,
    permalink_url: p.permalink_url,
    artwork_url: p.artwork_url ?? null,
    track_count: p.track_count ?? (p.tracks?.length ?? 0),
    duration: p.duration ?? 0,
    user: mapUser(p.user ?? {}),
    tracks: (p.tracks ?? []).filter((t: any) => t && t.id).map(mapTrack),
    is_album: p.is_album,
    description: p.description ?? null,
    created_at: p.created_at,
  };
}

// ---------- докачка полных треков (гидрация) ----------

const HYDRATE_CHUNK = 50;
/** сессионный кэш полных треков: повторные запросы плейлистов (автообновление)
 * и гидрация очереди не должны снова гонять /tracks?ids=… по сети */
const HYDRATE_CACHE = new Map<number, ScTrack>();
const HYDRATE_CACHE_MAX = 1200;

/**
 * Признак частичного трека: SoundCloud в плейлистах (особенно me/playlists) отдаёт
 * треки-заглушки только с id/urn — без исполнителя, ссылки и обложки. Настоящий
 * трек всегда имеет permalink_url и пользователя с id.
 */
function isStubTrack(t: ScTrack): boolean {
  return !t.permalink_url || !t.user?.id || t.title === "Без названия";
}

/** Скачивает полные объекты для недостающих id (чанками по 50), с кэшем. */
async function fetchFullTracks(ids: number[]): Promise<Map<number, ScTrack>> {
  const missing = [...new Set(ids)].filter((id) => Number.isFinite(id) && id > 0 && !HYDRATE_CACHE.has(id));
  const fetched = new Map<number, ScTrack>();
  for (let i = 0; i < missing.length; i += HYDRATE_CHUNK) {
    const chunk = missing.slice(i, i + HYDRATE_CHUNK);
    try {
      const data = await publicFetch(`https://api-v2.soundcloud.com/tracks?ids=${chunk.join(",")}`);
      // ВАЖНО: этот эндпоинт возвращает голый JSON-массив, а не {collection: [...]},
      // поэтому гидрация по id раньше молча не находила ни одного трека
      const list: any[] = Array.isArray(data) ? data : (data?.collection ?? []);
      for (const raw of list) {
        if (raw?.id) {
          const mapped = mapTrack(raw);
          fetched.set(Number(raw.id), mapped);
        }
      }
    } catch (err) {
      // удалённые/недоступные треки остаются заглушками с запасными названиями
      console.log(`[soundcloud] докачка треков (${chunk.length} шт.) не сработала: ${(err as Error).message}`);
    }
  }
  for (const [id, track] of fetched) {
    HYDRATE_CACHE.set(id, track);
  }
  // не даём кэшу расти бесконечно
  while (HYDRATE_CACHE.size > HYDRATE_CACHE_MAX) {
    const oldest = HYDRATE_CACHE.keys().next().value;
    if (oldest === undefined) break;
    HYDRATE_CACHE.delete(oldest);
  }
  for (const id of ids) {
    const cached = HYDRATE_CACHE.get(id);
    if (cached) fetched.set(id, cached);
  }
  return fetched;
}

/**
 * Докачивает полные объекты треков на места заглушек, порядок сохраняется.
 * Именно из-за заглушек в плейлистах «не было названий и обложек», хотя сама
 * песня играла: поток резолвится по id и не требует полных метаданных.
 */
async function hydrateTracks(tracks: ScTrack[]): Promise<ScTrack[]> {
  const stubIds = tracks.filter(isStubTrack).map((t) => t.id);
  if (!stubIds.length) return tracks;
  const fetched = await fetchFullTracks(stubIds);
  if (!fetched.size) return tracks;
  const patched = tracks.map((t) => (isStubTrack(t) && fetched.has(t.id) ? (fetched.get(t.id) as ScTrack) : t));
  const filled = patched.reduce((n, t, i) => (n + (t !== tracks[i] ? 1 : 0)), 0);
  if (filled) console.log(`[soundcloud] докачано полных треков: ${filled}/${stubIds.length}`);
  return patched;
}

/** Гидрация по списку id (для renderer: заглушки в очереди/плейлистах). */
export async function hydrateTracksByIds(ids: number[]): Promise<ScTrack[]> {
  const clean = [...new Set(ids.filter((id) => Number.isFinite(id) && id > 0))];
  if (!clean.length) return [];
  const fetched = await fetchFullTracks(clean);
  return clean.map((id) => fetched.get(id)).filter((t): t is ScTrack => Boolean(t));
}

/** Плейлист с гарантированно полными треками (страницы плейлистов, воспроизведение). */
async function withHydratedTracks(p: ScPlaylist): Promise<ScPlaylist> {
  try {
    return { ...p, tracks: await hydrateTracks(p.tracks ?? []) };
  } catch {
    return p;
  }
}

// ---------- публичные методы ----------

export async function search(query: string, type: SearchType): Promise<SearchResult> {
  const q = query.trim();
  if (!q) return { type, next: null };
  await ensureClientId();
  if (type === "tracks") {
    const r = await sc.tracks.search({ q, limit: 40 });
    return { type, tracks: (r.collection ?? []).map(mapTrack), next: r.next_href ?? null };
  }
  if (type === "playlists") {
    const r = await sc.playlists.search({ q, limit: 40 });
    return { type, playlists: (r.collection ?? []).map(mapPlaylist), next: r.next_href ?? null };
  }
  const r = await sc.users.search({ q, limit: 40 });
  return { type, users: (r.collection ?? []).map(mapUser), next: r.next_href ?? null };
}

/** Следующая страница поиска по next_href; тип определяется по пути URL. */
export async function searchNext(next: string): Promise<SearchResult> {
  const url = guardApiUrl(
    next.startsWith("http") ? next : `https://api-v2.soundcloud.com/${next.replace(/^\//, "")}`,
  );
  const data = await publicFetch(url);
  const collection = data?.collection ?? [];
  const last = url.split("?")[0].split("/").pop() ?? "";
  const type: SearchType = last.includes("users") ? "users" : last.includes("playlists") ? "playlists" : "tracks";
  if (type === "tracks") return { type, tracks: collection.map(mapTrack), next: data?.next_href ?? null };
  if (type === "playlists") return { type, playlists: collection.map(mapPlaylist), next: data?.next_href ?? null };
  return { type, users: collection.map(mapUser), next: data?.next_href ?? null };
}

export async function getTrack(idOrUrl: number | string): Promise<ScTrack> {
  await ensureClientId();
  return mapTrack(await sc.tracks.get(idOrUrl as any));
}

export async function getPlaylist(idOrUrl: number | string): Promise<ScPlaylist> {
  await ensureClientId();
  const asNumber = typeof idOrUrl === "number" ? idOrUrl : Number(idOrUrl);
  // приватные плейлисты не отдаются без OAuth — сначала пробуем авторизованный запрос,
  // при любой неудаче (гость, недоступность) откатываемся к публичному клиенту
  if (Number.isFinite(asNumber) && asNumber > 0) {
    try {
      const data = await authedFetch(`playlists/${asNumber}`);
      if (data?.id) return await withHydratedTracks(mapPlaylist(data));
    } catch (err) {
      console.log(`[soundcloud] авторизованный playlists/${asNumber} не сработал: ${(err as Error).message}`);
    }
  }
  return withHydratedTracks(mapPlaylist(await sc.playlists.get(idOrUrl as any)));
}

/** Похожие треки (related) — публичный эндпоинт api-v2. При неудаче возвращает []. */
export async function getRelated(trackId: number): Promise<ScTrack[]> {
  try {
    await ensureClientId();
    const data = await publicFetch(`https://api-v2.soundcloud.com/tracks/${trackId}/related?limit=24`);
    const collection = (data?.collection ?? []).filter((t: any) => t && t.id && t.title);
    return collection.map(mapTrack);
  } catch (err) {
    console.log(`[soundcloud] related недоступен: ${(err as Error).message}`);
    return [];
  }
}

// ---------- запись плейлистов (недокументированные пути api-v2) ----------
// Карта маршрутов веб-клиента SoundCloud (asset-скрипты soundcloud.com):
//   soundLikesCreate: {method:"put", path:"users/:userId/track_likes/:id"}
//   playlistUpdate:   {method:"put", path:"playlists/:id"}   — ПОЛНЫЙ ресурс плейлиста
//   playlistCreate:   {method:"post", path:"playlists"}
// Маршрутов playlists/:id/tracks и likes/tracks/{urn} НЕ существует — запросы на них
// дают 404 (именно поэтому лайки и «добавить в плейлист» раньше не работали).

/** urn по сырому объекту трека (частичные объекты из плейлистов без urn тоже валидны). */
export function trackUrnOf(t: unknown): string | null {
  const x = t as { urn?: unknown; id?: unknown } | null;
  if (typeof x?.urn === "string" && x.urn) return x.urn;
  const id = Number(x?.id);
  return Number.isFinite(id) && id > 0 ? `soundcloud:tracks:${id}` : null;
}

export type PlaylistForm = "full_objects" | "urns";

/** Порядок форм тела PUT: рабочая форма из misc первой. */
function playlistFormOrder(savedForm?: string): PlaylistForm[] {
  return savedForm === "urns" ? ["urns", "full_objects"] : ["full_objects", "urns"];
}

/**
 * Две формы тела PUT playlists/{id}: объекты треков (как отправляет веб-клиент)
 * и urn-строки (на случай строгой валидации). Порядок — рабочая форма из misc первой.
 * Сырые объекты/urn добавляемого трека кладём в конец, если его там ещё нет.
 */
export function buildPlaylistTrackForms(
  rawTracks: unknown[],
  rawTrack: unknown,
  savedForm?: string,
): { form: PlaylistForm; tracks: unknown[] }[] {
  const newUrn = trackUrnOf(rawTrack);
  const existingUrns = rawTracks.map(trackUrnOf).filter((u): u is string => Boolean(u));
  const duplicate = newUrn != null && existingUrns.includes(newUrn);
  const objects = duplicate ? [...rawTracks] : [...rawTracks, rawTrack];
  const urns = duplicate ? existingUrns : newUrn ? [...existingUrns, newUrn] : existingUrns;
  const forms: { form: PlaylistForm; tracks: unknown[] }[] = [
    { form: "full_objects", tracks: objects },
    { form: "urns", tracks: urns },
  ];
  if (savedForm === "urns") forms.reverse();
  return forms;
}

/** Список треков для PUT без удаляемого (форма соответствует текущей попытке). */
export function playlistTracksWithout(rawTracks: unknown[], trackId: number, form: PlaylistForm): unknown[] {
  if (form === "urns") {
    const gone = `soundcloud:tracks:${trackId}`;
    return rawTracks.map(trackUrnOf).filter((u): u is string => Boolean(u)).filter((u) => u !== gone);
  }
  return rawTracks.filter((t) => Number((t as { id?: unknown } | null)?.id) !== trackId);
}

/** Сырой ресурс плейлиста (нужен для PUT: сервер принимает полный ресурс). */
async function fetchRawPlaylist(playlistId: number): Promise<any> {
  const raw = await authedFetch(`playlists/${playlistId}?representation=full`);
  if (!raw?.id) throw new Error("SoundCloud не вернул плейлист");
  return raw;
}

/** Сырой объект трека; при неудаче — минимальный {id, urn, kind:"track"} для urn-формы. */
async function fetchRawTrack(trackId: number): Promise<unknown> {
  try {
    const raw = await publicFetch(`tracks/${trackId}`);
    if (raw?.id) return raw;
  } catch (err) {
    console.log(`[soundcloud] сырой трек ${trackId} недоступен: ${(err as Error).message}`);
  }
  return { id: trackId, urn: `soundcloud:tracks:${trackId}`, kind: "track" };
}

/**
 * Создание плейлиста: POST playlists (веб-клиент), затем me/playlists.
 * Сработавший путь запоминается в misc и логируется; при неудаче — понятная ошибка,
 * renderer скрывает кнопку «Создать плейлист».
 */
export async function createPlaylist(title: string): Promise<ScPlaylist> {
  const misc = readMisc();
  const candidates: { path: string; mode: string }[] = [];
  if (misc.playlistCreate === "me_playlists") {
    candidates.push({ path: "me/playlists", mode: "me_playlists" }, { path: "playlists", mode: "playlists" });
  } else {
    candidates.push({ path: "playlists", mode: "playlists" }, { path: "me/playlists", mode: "me_playlists" });
  }

  const errors: string[] = [];
  for (const c of candidates) {
    try {
      const data = await authedFetch(c.path, { method: "POST", body: { title, sharing: "public", tracks: [] } });
      if (!data?.id) throw new Error("пустой ответ");
      if (c.mode !== misc.playlistCreate) {
        updateMisc({ playlistCreate: c.mode });
        console.log(`[soundcloud] рабочий путь (playlistCreate): ${c.path} (${c.mode})`);
      }
      return withHydratedTracks(mapPlaylist(data));
    } catch (err) {
      if (err instanceof AuthError) throw err;
      errors.push(`${c.path} -> ${(err as Error).message}`);
      console.log(`[soundcloud] создание плейлиста не сработало: ${errors[errors.length - 1]}`);
    }
  }
  throw new Error(`SoundCloud не позволил создать плейлист. Пробовали: ${errors.join(" | ")}`);
}

/**
 * Добавление трека в плейлист — как в веб-клиенте SoundCloud:
 * GET playlists/{id} (полный ресурс) -> PUT playlists/{id} с обновлённым tracks.
 * Сервер не принимает PATCH/POST playlists/{id}/tracks (404) — только PUT полного ресурса.
 * Трек, который уже в плейлисте, — false (renderer покажет «уже в плейлисте»).
 */
export async function addToPlaylist(playlistId: number, trackId: number): Promise<boolean> {
  const misc = readMisc();
  const raw = await fetchRawPlaylist(playlistId);
  const current: unknown[] = Array.isArray(raw.tracks) ? raw.tracks : [];
  if (current.some((t) => Number((t as { id?: unknown } | null)?.id) === trackId)) return false;

  const rawTrack = await fetchRawTrack(trackId);
  const errors: string[] = [];
  for (const form of buildPlaylistTrackForms(current, rawTrack, misc.playlistAdd)) {
    try {
      await authedFetch(`playlists/${playlistId}?representation=full`, {
        method: "PUT",
        body: { ...raw, tracks: form.tracks },
      });
      if (form.form !== misc.playlistAdd) {
        updateMisc({ playlistAdd: form.form });
        console.log(`[soundcloud] рабочая форма PUT плейлиста: ${form.form}`);
      }
      return true;
    } catch (err) {
      if (err instanceof AuthError) throw err;
      errors.push(`PUT (${form.form}) -> ${(err as Error).message}`);
      console.log(`[soundcloud] добавление в плейлист не сработало: ${errors[errors.length - 1]}`);
    }
  }
  throw new Error(`SoundCloud не позволил изменить плейлист. Пробовали: ${errors.join(" | ")}`);
}

/**
 * Удаление трека из плейлиста — тем же путём, что и добавление:
 * GET полного ресурса -> PUT playlists/{id} без удаляемого трека.
 * Трек, которого в плейлисте нет, считается успехом.
 */
export async function removeFromPlaylist(playlistId: number, trackId: number): Promise<boolean> {
  const misc = readMisc();
  const raw = await fetchRawPlaylist(playlistId);
  const current: unknown[] = Array.isArray(raw.tracks) ? raw.tracks : [];
  if (!current.some((t) => Number((t as { id?: unknown } | null)?.id) === trackId)) return true;

  const errors: string[] = [];
  for (const form of playlistFormOrder(misc.playlistAdd)) {
    const tracks = playlistTracksWithout(current, trackId, form);
    try {
      await authedFetch(`playlists/${playlistId}?representation=full`, {
        method: "PUT",
        body: { ...raw, tracks },
      });
      if (form !== misc.playlistAdd) {
        updateMisc({ playlistAdd: form });
        console.log(`[soundcloud] рабочая форма PUT плейлиста: ${form}`);
      }
      return true;
    } catch (err) {
      if (err instanceof AuthError) throw err;
      errors.push(`PUT (${form}) -> ${(err as Error).message}`);
      console.log(`[soundcloud] удаление из плейлиста не сработало: ${errors[errors.length - 1]}`);
    }
  }
  throw new Error(`SoundCloud не позволил изменить плейлист. Пробовали: ${errors.join(" | ")}`);
}

export async function resolve(url: string): Promise<ResolveResult> {
  await ensureClientId();
  const r = await sc.resolve.get(url);
  if (r?.kind === "playlist") return { type: "playlist", playlist: await getPlaylist(r.id) };
  if (r?.kind === "track") return { type: "track", track: mapTrack(r) };
  if (r?.id && r?.title) return { type: "track", track: mapTrack(r) };
  throw new Error("Ссылка SoundCloud не распознана");
}
/** stream URL: сначала progressive (mp3), иначе HLS; сниппет — только если полноценного нет. */
export async function getStream(trackId: number): Promise<StreamInfo> {
  await ensureClientId();
  const raw = await sc.tracks.get(trackId);
  const mapped = mapTrack(raw);
  for (const protocol of ["progressive", "hls"] as const) {
    try {
      const url = await sc.util.streamLink(raw, protocol);
      if (!url) continue;
      // hls-линк приходит как m3u8; страховка по содержимому URL
      const resolved: "progressive" | "hls" = url.includes(".m3u8") ? "hls" : protocol === "hls" && !url.includes(".m3u8") ? "progressive" : protocol;
      console.log(`[soundcloud] поток: ${resolved} для «${mapped.title}»`);
      return { url, protocol: resolved, track: mapped };
    } catch (err) {
      console.log(`[soundcloud] streamLink(${protocol}) не сработал: ${(err as Error).message}`);
    }
  }
  throw new Error(`Трек «${mapped.title}» недоступен для прослушивания`);
}

// ---------- пользовательские данные (OAuth) ----------

export async function getMe(): Promise<any> {
  const me = await authedFetch("me");
  if (me?.id) updateMisc({ meId: Number(me.id) });
  return me;
}

function mapLikesPage(data: any): LikesPage {
  const collection = (data?.collection ?? [])
    .map((x: any) => (x?.track?.id ? mapTrack(x.track) : null))
    .filter((t: any): t is ScTrack => Boolean(t));
  return { collection, next: data?.next_href ?? null };
}

/** Лайки пользователя: me/likes/tracks (официальный), затем варианты веб-клиента. */
export async function getLikes(cursor?: string | null): Promise<LikesPage> {
  if (cursor) return mapLikesPage(await authedFetch(cursor));
  const data = await authedTryPaths(
    [
      "me/likes/tracks?limit=50",
      async () => `users/${(await getMe()).id}/track_likes?limit=50`,
      async () => `users/${(await getMe()).id}/likes/tracks?limit=50`,
    ],
    "likesPath",
  );
  return mapLikesPage(data);
}

/** Плейлисты пользователя: me/playlists (официальный), затем варианты веб-клиента. */
export async function getMyPlaylists(): Promise<ScPlaylist[]> {
  const data = await authedTryPaths(
    [
      "me/playlists?limit=100",
      async () => `users/${(await getMe()).id}/playlists_without_albums?limit=100`,
      async () => `users/${(await getMe()).id}/playlists?limit=100`,
    ],
    "playlistsPath",
  );
  const lists: ScPlaylist[] = (data?.collection ?? []).map(mapPlaylist);
  // треки «моих» плейлистов приходят заглушками (только id) — докачиваем полные объекты
  // одним набором чанков и раскладываем обратно по плейлистам; без этого в карточках
  // плейлистов и в очереди не было названий и обложек
  const allTracks = lists.flatMap((p) => p.tracks ?? []);
  const hydrated = await hydrateTracks(allTracks);
  let cursor = 0;
  for (const p of lists) {
    const n = p.tracks?.length ?? 0;
    p.tracks = hydrated.slice(cursor, cursor + n);
    cursor += n;
  }
  return lists;
}

/** История прослушиваний: элементы бывают {track} (play-history) и сам трек (recently-played). */
function mapHistory(data: any): ScTrack[] {
  return (data?.collection ?? [])
    .map((x: any) => (x?.track?.id ? mapTrack(x.track) : x?.id ? mapTrack(x) : null))
    .filter((t: any): t is ScTrack => Boolean(t));
}

export async function getHistory(): Promise<ScTrack[]> {
  const data = await authedTryPaths(
    [
      "me/play-history/tracks?limit=50",
      "me/recently-played/tracks",
      "me/listening-history?limit=50",
    ],
    "historyPath",
  );
  return mapHistory(data);
}

// ---------- лайки (PUT/DELETE, как в веб-клиенте) ----------

export type LikeMode = "track_likes" | "me_track_likes" | "track_likes_post";

export interface LikeAttempt {
  path: string;
  method: string;
  mode: LikeMode;
  /** попытка с только что обновлённым meId (защита от повторного refresh) */
  fresh?: boolean;
}

/**
 * Цепочка попыток лайка/анлайка. Канонический путь веб-клиента —
 * PUT (лайк) / DELETE (анлайк) на users/{userId}/track_likes/{trackId}:
 * POST на этот же путь даёт 404 (метод не сматчится), likes/tracks/{urn} и
 * me/favorites/{id} на api-v2 не существуют вообще.
 */
export function buildLikeAttempts(meId: number | null, trackId: number, liked: boolean, savedMode?: string): LikeAttempt[] {
  const verb = liked ? "PUT" : "DELETE";
  const list: LikeAttempt[] = [];
  if (meId) list.push({ path: `users/${meId}/track_likes/${trackId}`, method: verb, mode: "track_likes" });
  list.push({ path: `me/track_likes/${trackId}`, method: verb, mode: "me_track_likes" });
  // запаска на случай отката SoundCloud к старому поведению (POST вместо PUT)
  if (meId && liked) list.push({ path: `users/${meId}/track_likes/${trackId}`, method: "POST", mode: "track_likes_post" });
  const saved = savedMode && list.some((x) => x.mode === savedMode) ? savedMode : null;
  const ordered = saved ? [...list.filter((x) => x.mode === saved), ...list.filter((x) => x.mode !== saved)] : list;
  // дубликаты (DELETE на users/… и me/… встречается один раз, POST-дубль DELETE убираем)
  const seen = new Set<string>();
  return ordered.filter((x) => {
    const k = `${x.method} ${x.path}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** id текущего пользователя; force=true — игнорировать кэш. Не AuthError наружу. */
async function resolveMeId(force = false): Promise<number | null> {
  if (!force) {
    const cached = readMisc().meId;
    if (cached) return cached;
  }
  try {
    const me = await getMe();
    return me?.id ? Number(me.id) : null;
  } catch (err) {
    if (err instanceof AuthError) throw err;
    console.log(`[soundcloud] профиль не получен: ${(err as Error).message}`);
    return null;
  }
}

/**
 * Лайк/анлайк: PUT/DELETE users/{meId}/track_likes/{id} (метод из карты маршрутов
 * веб-клиента). Если meId протух (404) — один раз обновляем профиль и пробуем снова;
 * запаски: me/track_likes/{id} и POST-вариант для старых версий API.
 */
export async function setLike(trackId: number, liked: boolean): Promise<boolean> {
  let meId = await resolveMeId();
  const errors: string[] = [];
  let attempts = buildLikeAttempts(meId, trackId, liked, readMisc().likeToggle);

  for (let i = 0; i < attempts.length; i++) {
    const c = attempts[i];
    try {
      await authedFetch(c.path, { method: c.method });
      if (c.mode !== readMisc().likeToggle) {
        updateMisc({ likeToggle: c.mode });
        console.log(`[soundcloud] лайк ок: ${c.method} ${c.path.split("?")[0]} (${c.mode})`);
      }
      return true;
    } catch (err) {
      if (err instanceof AuthError) throw err;
      const msg = `${c.method} ${c.path.split("?")[0]} -> ${(err as Error).message}`;
      errors.push(msg);
      console.log(`[soundcloud] лайк не прошёл: ${msg}`);
      // 404 на users/{id}/... может означать протухший meId — один раз обновляем
      // профиль и вставляем попытки с новым id в очередь
      if (c.mode === "track_likes" && !c.fresh && (err as Error).message.includes("404")) {
        const fresh = await resolveMeId(true);
        if (fresh && fresh !== meId) {
          meId = fresh;
          const retry = buildLikeAttempts(fresh, trackId, liked, undefined)
            .filter((x) => x.mode === "track_likes")
            .map((x) => ({ ...x, fresh: true as const }));
          attempts = [...attempts.slice(0, i + 1), ...retry, ...attempts.slice(i + 1)];
        }
      }
    }
  }
  throw new Error(`Не удалось ${liked ? "поставить" : "убрать"} лайк. Пробовали: ${errors.join(" | ")}`);
}

// ---------- страницы артистов, лента подписок, чарты, комментарии ----------

/** Полный профиль артиста: описание, город, теги, соцсети (web-profiles). */
export async function getUser(idOrUrl: number | string): Promise<ScUserFull> {
  await ensureClientId();
  const raw: any = await sc.users.get(idOrUrl as any);
  const base = mapUser(raw);
  return {
    ...base,
    description: raw.description ?? null,
    city: raw.city || undefined,
    country: raw.country || undefined,
    playlist_count: raw.playlist_count,
    comments_count: raw.comments_count,
    web_profiles: raw.web_profiles ?? null,
    tags: typeof raw.tag_list === "string" ? raw.tag_list.split(/[\s,]+/).filter(Boolean) : undefined,
  };
}

/** Треки артиста (api-v2 отдаёт новые первыми). */
export async function getUserTracks(userId: number): Promise<ScTrack[]> {
  await ensureClientId();
  const data = await publicFetch(`users/${userId}/tracks?limit=200`);
  return (data?.collection ?? []).filter((t: any) => t?.id).map(mapTrack);
}

/** Плейлисты и альбомы артиста с докачкой полных треков. */
export async function getUserPlaylists(userId: number): Promise<ScPlaylist[]> {
  await ensureClientId();
  const data = await publicFetch(`users/${userId}/playlists?limit=50`);
  const lists = (data?.collection ?? []).filter((p: any) => p?.id).map(mapPlaylist);
  for (const p of lists) await withHydratedTracks(p);
  return lists;
}

/** Подписка/отписка: PUT/DELETE users/{id}/followers (веб-клиент api-v2). */
export async function setFollow(userId: number, on: boolean): Promise<boolean> {
  const attempts: string[] = on ? ["PUT", "POST"] : ["DELETE"];
  let lastErr: Error | null = null;
  for (const method of attempts) {
    try {
      await authedFetch(`users/${userId}/followers`, { method });
      console.log(`[soundcloud] подписка ${on ? "оформлена" : "убрана"} (${method}): ${userId}`);
      return true;
    } catch (err) {
      if (err instanceof AuthError) throw err;
      lastErr = err as Error;
    }
  }
  throw new Error(`Не удалось ${on ? "подписаться" : "отписаться"}: ${lastErr?.message ?? "нет способов"}`);
}

/** Подписан ли на артиста (me/followings/{id} отвечает 200, если да). */
export async function isFollowing(userId: number): Promise<boolean> {
  try {
    await authedFetch(`me/followings/${userId}`);
    return true;
  } catch (err) {
    if (err instanceof AuthError) throw err;
    return false;
  }
}

/** Комментарии к треку: коллекция api-v2, timestamp — позиция в треке (мс).
 *  Эндпоинт требует OAuth (анонимно отвечает 400), поэтому сначала авторизованный запрос. */
export async function getComments(trackId: number): Promise<ScComment[]> {
  await ensureClientId();
  const parse = (data: any): ScComment[] =>
    ((data?.collection ?? []) as any[])
      .filter((c) => c?.id && c?.body)
      .map((c: any) => ({
        id: Number(c.id),
        body: String(c.body ?? ""),
        created_at: c.created_at,
        timestamp: Number(c.timestamp ?? 0),
        user: mapUser(c.user ?? {}),
      }));
  try {
    const data = await authedFetch(`tracks/${trackId}/comments?limit=60`);
    const out = parse(data);
    if (out.length) return out;
  } catch (err) {
    if (err instanceof AuthError) throw err;
    console.log(`[soundcloud] авторизованные комментарии не сработали: ${(err as Error).message}`);
  }
  try {
    const data = await publicFetch(`tracks/${trackId}/comments?limit=60`);
    return parse(data);
  } catch (err) {
    console.log(`[soundcloud] комментарии недоступны: ${(err as Error).message}`);
    return [];
  }
}

/** Подписки текущего пользователя (до 200). */
export async function getFollowings(): Promise<ScUser[]> {
  const data = await authedFetch("me/followings?limit=200");
  return (data?.collection ?? []).map(mapUser).filter((u: ScUser) => u.id > 0);
}

/**
 * Лента подписок: свежие треки тех, на кого пользователь подписан.
 * Берём до 100 подписок, по 4 последних трека от каждой (параллельно, чанки по 6),
 * сортируем по дате. Требует входа — AuthError наружу.
 */
export async function getFeed(): Promise<ScTrack[]> {
  const users = await getFollowings();
  if (!users.length) return [];
  const batches: ScUser[][] = [];
  for (let i = 0; i < users.length; i += 6) batches.push(users.slice(i, i + 6));
  const collected: ScTrack[] = [];
  for (const batch of batches) {
    const parts = await Promise.all(
      batch.map(async (u) => {
        try {
          const data = await publicFetch(`users/${u.id}/tracks?limit=4`);
          return (data?.collection ?? []).filter((t: any) => t?.id).map(mapTrack);
        } catch {
          return [] as ScTrack[];
        }
      }),
    );
    for (const p of parts) collected.push(...p);
  }
  collected.sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));
  return collected.slice(0, 120);
}

/** Чарты SoundCloud: тренды жанра. kind=top у api-v2 больше не отвечает (404),
 *  рабочая комбинация — kind=trending; на всякий случай оставляем top запаской. */
export async function getCharts(genre: string): Promise<ScTrack[]> {
  await ensureClientId();
  const g = genre || "soundcloud:genres:all-music";
  let data: any = null;
  for (const kind of ["trending", "top"]) {
    try {
      data = await publicFetch(
        `https://api-v2.soundcloud.com/charts?kind=${kind}&genre=${encodeURIComponent(g)}&limit=60`,
      );
      if (data?.results?.length) break;
    } catch (err) {
      console.log(`[soundcloud] charts (${kind}) не сработали: ${(err as Error).message}`);
    }
  }
  return ((data?.collection ?? data?.results ?? []) as any[])
    .filter((x: any) => x?.track?.id)
    .map((x: any) => mapTrack(x.track));
}

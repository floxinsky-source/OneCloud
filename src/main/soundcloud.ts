import { soundcloudLink } from "../shared/soundcloudLink";
// Гостевой каталог и авторизованный API разделены. Запросы аккаунта уходят
// только в api.soundcloud.com через OAuth-клиент с обновлением сессии.
import { Soundcloud } from "soundcloud.ts";
import { readJson, writeJson } from "./store";
import { readProfile } from "./token";
import { accountRequest as authedFetch, apiUrl, SoundCloudError, resolveStreamUrl } from "./oauth";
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

interface MiscStore { clientId: string | null }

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
  if ([401,403,404,429].includes(res.status)) throw new SoundCloudError(res.status);
  if (!res.ok) throw new Error(`SoundCloud API ${res.status}: ${label}`);
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function guardApiUrl(url: string): string {
  const parsed = new URL(url);
  if (parsed.origin !== "https://api-v2.soundcloud.com") throw new Error("Неверный адрес каталога");
  return parsed.href;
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

// В API первичен urn. Внутри плеера и в старых сохранениях id числовой.
function idOf(value: any): number {
  const n = Number(typeof value?.urn==="string" && value.urn ? value.urn.split(":").at(-1) : value?.id);
  return Number.isSafeInteger(n) && n > 0 ? n : 0;
}
function resource(kind: "playlists" | "tracks" | "users", id: number): string {
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error("Некорректный идентификатор SoundCloud");
  return "soundcloud:" + kind + ":" + id;
}
function items(data: any): any[] {
  return Array.isArray(data) ? data : Array.isArray(data?.collection) ? data.collection : [];
}

export function mapUser(u: any): ScUser {
  return {
    id: idOf(u),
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
    id: idOf(t),
    urn: t.urn ?? `soundcloud:tracks:${idOf(t)}`,
    // частичные треки из плейлистов бывают без title — не даём пустой строке уехать в UI
    title: t.title ?? "Без названия",
    permalink_url: t.permalink_url ?? "",
    artwork_url: t.artwork_url ?? null,
    // в чартах/трендах длительность приходит в full_duration
    duration: t.duration ?? t.full_duration ?? 0,
    full_track: t.access !== "preview" && (!t.full_duration || t.full_duration <= (t.duration ?? 0) + 1000),
    playback_count: t.playback_count,
    favoritings_count: t.likes_count ?? t.favoritings_count,
    reposts_count: t.reposts_count,
    comment_count: t.comment_count,
    created_at: t.created_at,
    genre: t.genre,
    description: t.description,
    tag_list: t.tag_list,
    user: mapUser(t.user ?? {}),
    policy: t.access==="blocked"?"BLOCK":t.policy,
    streamable: t.access==="blocked"?false:t.streamable,
    state: t.state,
  };
}

function mapPlaylist(p: any): ScPlaylist {
  return {
    id: idOf(p),
    urn: p.urn ?? `soundcloud:playlists:${idOf(p)}`,
    title: p.title || "Плейлист",
    permalink_url: p.permalink_url,
    artwork_url: p.artwork_url ?? null,
    track_count: p.track_count ?? (p.tracks?.length ?? 0),
    duration: p.duration ?? 0,
    user: mapUser(p.user ?? {urn:p.user_urn}),
    tracks: items(p.tracks).filter(idOf).map(mapTrack),
    is_album: p.is_album ?? p.playlist_type==="album",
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
let hydratedUser:number | undefined;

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
  const user=readProfile()?.id;
  if(user!==hydratedUser){HYDRATE_CACHE.clear();hydratedUser=user}
  const missing = [...new Set(ids)].filter((id) => Number.isFinite(id) && id > 0 && !HYDRATE_CACHE.has(id));
  const fetched = new Map<number, ScTrack>();
  for (let i = 0; i < missing.length; i += HYDRATE_CHUNK) {
    const chunk = missing.slice(i, i + HYDRATE_CHUNK);
    try {
      const data=user?await authedFetch("tracks?limit=50&urns="+encodeURIComponent(chunk.map(id=>resource("tracks",id)).join(",")))
      :await publicFetch("tracks?ids="+chunk.join(","));
      if(user!==readProfile()?.id)return new Map();
      // ВАЖНО: этот эндпоинт возвращает голый JSON-массив, а не {collection: [...]},
      // поэтому гидрация по id раньше молча не находила ни одного трека
      const list: any[] = Array.isArray(data) ? data : (data?.collection ?? []);
      for (const raw of list) {
        if (idOf(raw)) {
          const mapped = mapTrack(raw);
          fetched.set(mapped.id, mapped);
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
  if(!["tracks","playlists","users"].includes(type))throw new Error("Неизвестный тип поиска");
  if (readProfile()) {
    const url = apiUrl(type);
    url.search = new URLSearchParams({ q, limit: "40", linked_partitioning: "true" }).toString();
    return searchNext(url.href);
  }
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
  const url = new URL(next, "https://api-v2.soundcloud.com/").href;
  const official = new URL(url).origin === "https://api.soundcloud.com";
  if (official && !/^\/(tracks|users|playlists)$/.test(new URL(url).pathname)) throw new Error("Некорректная страница поиска");
  const data = official ? await authedFetch(url) : await publicFetch(guardApiUrl(url));
  const collection = items(data).filter(idOf);
  const last = url.split("?")[0].split("/").pop() ?? "";
  const type: SearchType = last.includes("users") ? "users" : last.includes("playlists") ? "playlists" : "tracks";
  if (type === "tracks") return { type, tracks: collection.map(mapTrack), next: data?.next_href ?? null };
  if (type === "playlists") return { type, playlists: collection.map(mapPlaylist), next: data?.next_href ?? null };
  return { type, users: collection.map(mapUser), next: data?.next_href ?? null };
}

export async function getTrack(idOrUrl: number | string): Promise<ScTrack> {
  if(readProfile()){
    if(typeof idOrUrl==="string" && !/^\d+$/.test(idOrUrl)){
      const data=await resolve(idOrUrl);
      if(data.type!=="track")throw new Error("Это не трек");
      return data.track;
    }
    return mapTrack(await authedFetch("tracks/"+resource("tracks",Number(idOrUrl))));
  }
  await ensureClientId();
  return mapTrack(await sc.tracks.get(idOrUrl as any));
}

export async function getPlaylist(idOrUrl: number | string): Promise<ScPlaylist> {
  const id = Number(idOrUrl);
  if (readProfile() && Number.isSafeInteger(id) && id > 0) {
    return withHydratedTracks(mapPlaylist(await fetchRawPlaylist(id,false)));
  }
  if(typeof idOrUrl==="string" && !/^\d+$/.test(idOrUrl)){
    const data=await resolve(idOrUrl);
    if(data.type!=="playlist")throw new Error("Это не плейлист");
    return data.playlist;
  }
  resource("playlists",id);
  const data=await publicFetch("playlists/"+id+"?representation=full");
  if(idOf(data)!==id) throw new Error("Плейлист недоступен");
  return withHydratedTracks(mapPlaylist(data));
}

export async function getRelated(trackId: number): Promise<ScTrack[]> {
  const data = readProfile()
    ? await authedFetch("tracks/" + resource("tracks", trackId) + "/related?limit=24&linked_partitioning=true")
    : await publicFetch("tracks/" + trackId + "/related?limit=24");
  return items(data).filter((t) => idOf(t) && t.title && t.access !== "blocked").map(mapTrack);
}

// При изменении SoundCloud заменяет весь список. Никогда не отдаём ему
// усечённую страницу, пропущенные/скрытые треки или устаревшую копию из UI.
async function fetchRawPlaylist(id: number, forWrite=true): Promise<any> {
  const path = "playlists/" + resource("playlists", id);
  const raw = await authedFetch(path + "?show_tracks=true&access=playable,preview,blocked");
  if (idOf(raw) !== id) throw new Error("Плейлист не найден");
  if (!Array.isArray(raw.tracks) || raw.tracks.length < raw.track_count) {
    let page: string | null = path + "/tracks?limit=200&linked_partitioning=true&access=playable,preview,blocked";
    const seen = new Set<string>();
    const tracks: unknown[] = [];
    while (page && !seen.has(page) && seen.size < 100) {
      seen.add(page);
      const data = await authedFetch(page);
      tracks.push(...items(data));
      page = data.next_href ?? null;
    }
    if (forWrite && (page || tracks.length !== raw.track_count)) throw new Error("Не удалось получить весь плейлист. Попробуйте обновить его позже");
    if(forWrite || tracks.length>=(raw.tracks?.length??0)) raw.tracks = tracks;
  }
  return raw;
}

export async function createPlaylist(title: string): Promise<ScPlaylist> {
  const name = title.trim();
  if (!name || name.length > 100) throw new Error("Введите название до 100 символов");
  const result = await authedFetch("playlists", {
    method: "POST", body: { playlist: { title: name, sharing: "private", tracks: [] } },
  });
  if (!idOf(result)) throw new Error("SoundCloud не вернул созданный плейлист");
  return mapPlaylist(result);
}

const playlistWrites = new Map<number, Promise<boolean>>();
function changePlaylist(playlistId: number, trackId: number, add: boolean): Promise<boolean> {
  const previous = playlistWrites.get(playlistId) ?? Promise.resolve(true);
  const accountId = readProfile()?.id;
  const job = previous.catch(() => false).then(async () => {
    const raw = await fetchRawPlaylist(playlistId);
    if (!accountId || accountId !== readProfile()?.id || idOf(raw.user??{urn:raw.user_urn}) !== accountId) {
      throw new Error("Менять можно только свои плейлисты");
    }
    if (raw.tracks.length !== raw.track_count || raw.tracks.some((t: unknown) => !idOf(t))) {
      throw new Error("Плейлист загружен не полностью. Изменения не отправлены");
    }
    const tracks: { urn: string }[] = raw.tracks.map((t: unknown) => ({ urn: resource("tracks", idOf(t)) }));
    const urn = resource("tracks", trackId);
    const index = tracks.findIndex(t => t.urn === urn);
    if (add && index >= 0) return false;
    if (!add && index < 0) return true;
    if (add) tracks.push({ urn });
    else tracks.splice(index, 1);
    await authedFetch("playlists/" + resource("playlists", playlistId), {
      method: "PUT", body: { playlist: { tracks } },
    });
    return true;
  }).finally(() => { if (playlistWrites.get(playlistId) === job) playlistWrites.delete(playlistId); });
  playlistWrites.set(playlistId, job);
  return job;
}

export const addToPlaylist = (playlistId: number, trackId: number) => changePlaylist(playlistId, trackId, true);
export const removeFromPlaylist = (playlistId: number, trackId: number) => changePlaylist(playlistId, trackId, false);

// Only use the public share host for short-link expansion. Never attach OAuth.
async function expandShare(link:URL):Promise<URL>{
  const signal=AbortSignal.timeout(10000);
  for(let hop=0;hop<4;hop++){
    const response=await fetch(link.href,{redirect:"manual",signal});
    await response.body?.cancel();
    const location=response.headers.get("location");
    if(!location || ![301,302,303,307,308].includes(response.status))break;
    const next=new URL(location,link);
    if(next.protocol!=="https:" || next.username || next.password || next.port ||
        !/^(?:(?:www|m|on)\.)?soundcloud\.com$/i.test(next.hostname))break;
    link=soundcloudLink(next.href);
    if(link.hostname!=="on.soundcloud.com")return link;
  }
  throw new Error("Не удалось раскрыть короткую ссылку. Скопируйте полный адрес со страницы SoundCloud");
}

export async function resolve(url:string):Promise<ResolveResult>{
  let link=soundcloudLink(url);
  const account=readProfile()?.id;
  // The guest SDK's resolve.get(url) returns a number. We need the full
  // resource, including its kind and URN, before choosing a detail endpoint.
  const lookup=(u:URL)=>{
    const path="resolve?url="+encodeURIComponent(u.href);
    return account?authedFetch(path):publicFetch(path);
  };
  let data;
  if(link.hostname==="on.soundcloud.com"){
    if(account){
      try{ data=await lookup(link) }
      catch(err){ if(!(err instanceof SoundCloudError && [400,404,422].includes(err.status)))throw err }
    }
    if(!data?.kind){link=await expandShare(link);data=undefined}
  }
  data??=await lookup(link);
  const id=idOf(data);
  if(id && (data.kind==="playlist" || data.urn?.startsWith("soundcloud:playlists:"))){
    const full=Array.isArray(data.tracks) && data.tracks.length===data.track_count && data.tracks.every(idOf);
    const playlist=full ? await withHydratedTracks(mapPlaylist(data)) : await getPlaylist(id);
    return {type:"playlist",playlist};
  }
  if(id && (data.kind==="track" || data.urn?.startsWith("soundcloud:tracks:")))return {type:"track",track:mapTrack(data)};
  throw new Error("Вставьте ссылку на конкретный трек или плейлист SoundCloud");
}
/** По OAuth используем доступные трансляции. Для отрывка явно возвращаем отметку preview. */
export async function getStream(trackId: number): Promise<StreamInfo> {
  if (readProfile()) {
    const path = "tracks/" + resource("tracks", trackId);
    const [track, streams] = await Promise.all([authedFetch(path), authedFetch(path + "/streams")]);
    const hls=streams?.hls_aac_160_url || streams?.hls_mp3_128_url;
    const preview=streams?.preview_mp3_128_url;
    if(track?.access==="blocked" || (!hls&&!preview)) throw new Error("Автор ограничил воспроизведение этого трека");
    const mapped=mapTrack(track);
    if(!hls)mapped.full_track=false;
    return {track:mapped,protocol:hls?"hls":"progressive",url:await resolveStreamUrl(hls||preview)};
  }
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

// A public profile is a read-only source. It is never used for OAuth or /me.
export async function libraryProfile(address:string):Promise<ScUser>{
  if(typeof address!=="string")throw new Error("Укажите профиль SoundCloud");
  const raw=address.trim().replace(/^@/,"");
  const url=soundcloudLink(/^[a-zA-Z0-9_-]{1,100}$/.test(raw)?"https://soundcloud.com/"+raw:raw);
  const link=url.hostname==="on.soundcloud.com"?await expandShare(url):url;
  const match=link.pathname.match(/^\/([a-zA-Z0-9_-]{1,100})(?:\/(?:likes|sets|tracks|albums|reposts))?\/?$/i);
  if(!match || /^(you|discover|search|stream|charts|upload|settings|login|feed)$/i.test(match[1]))
    throw new Error("Укажите ссылку на профиль или @ник из адреса SoundCloud");
  const data=await publicFetch("resolve?url="+encodeURIComponent("https://soundcloud.com/"+match[1]));
  if(!idOf(data) || data?.kind!=="user")throw new Error("Не удалось найти этот профиль SoundCloud");
  return mapUser(data);
}

function publicPage(id:number,section:"track_likes"|"playlists"|"playlist_likes",cursor?:string|null){
  resource("users",id);
  const path="/users/"+id+"/"+section;
  const u=new URL(cursor || path+"?limit=100&linked_partitioning=1","https://api-v2.soundcloud.com");
  if(u.origin!=="https://api-v2.soundcloud.com" || u.username || u.password || u.pathname!==path)
    throw new Error("Неверная страница медиатеки");
  u.hash="";
  for(const key of ["client_id","oauth_token","access_token"])u.searchParams.delete(key);
  return u.href;
}

export async function publicLikes(id:number,cursor?:string|null):Promise<LikesPage>{
  const page=publicPage(id,"track_likes",cursor);
  const data=await publicFetch(page);
  const collection=items(data).map(x=>x.track??x).filter(x=>idOf(x)&&x.title&&x.kind!=="playlist").map(mapTrack);
  const next=data?.next_href ? publicPage(id,"track_likes",data.next_href) : null;
  return {collection,next:next===page?null:next};
}

async function profileLists(id:number,section:"playlists"|"playlist_likes"){
  const result=new Map<number,ScPlaylist>();
  const seen=new Set<string>();
  let page:string|null=publicPage(id,section);
  while(page && !seen.has(page) && seen.size<100){
    seen.add(page);
    const data=await publicFetch(page);
    for(const row of items(data)){
      const p=row.playlist??row;
      if(!idOf(p) || !p.title || (p.kind && p.kind!=="playlist"))continue;
      const list=mapPlaylist(p);
      // Fetch a fresh track list on open. Keep cover metadata for cards.
      result.set(list.id,{...list,artwork_url:list.artwork_url||list.tracks?.[0]?.artwork_url||null,tracks:[]});
    }
    page=data?.next_href?publicPage(id,section,data.next_href):null;
  }
  return {lists:[...result.values()],incomplete:!!page};
}
export async function publicPlaylists(id:number){
  const [own,liked]=await Promise.allSettled([profileLists(id,"playlists"),profileLists(id,"playlist_likes")]);
  if(own.status==="rejected" && liked.status==="rejected")throw own.reason;
  const lists=own.status==="fulfilled"?own.value.lists:[];
  const ids=new Set(lists.map(p=>p.id));
  return {own:lists,liked:liked.status==="fulfilled"?liked.value.lists.filter(p=>!ids.has(p.id)):[],
    incomplete:own.status==="rejected" || liked.status==="rejected" || own.value.incomplete || liked.value.incomplete};
}

export async function getLikes(cursor?: string | null): Promise<LikesPage> {
  const url = apiUrl(cursor || "me/likes/tracks?limit=100&linked_partitioning=true");
  if (url.pathname !== "/me/likes/tracks") throw new Error("Некорректная страница лайков");
  const data = await authedFetch(url.href);
  const collection = items(data).map((x) => x?.track ?? x).filter(idOf).map(mapTrack);
  return { collection, next: data?.next_href ?? null };
}

export async function getMyPlaylists(): Promise<ScPlaylist[]> {
  const list: ScPlaylist[] = [];
  const seen = new Set<string>();
  let path: string | null = "me/playlists?limit=100&linked_partitioning=true&show_tracks=false";
  while (path && !seen.has(path) && seen.size < 50) {
    seen.add(path);
    const data = await authedFetch(path);
    list.push(...items(data).filter(idOf).map(mapPlaylist));
    path = data?.next_href ?? null;
  }
  return list;
}

export async function getHistory(): Promise<ScTrack[]> {
  const data = await authedFetch("me/recently-played/tracks");
  return items(data).map((x) => x?.track ?? x).filter(idOf).map(mapTrack);
}

export async function setLike(trackId: number, liked: boolean): Promise<boolean> {
  await authedFetch("likes/tracks/" + resource("tracks", trackId), { method: liked ? "POST" : "DELETE" });
  return true;
}

// ---------- страницы артистов, лента подписок, чарты, комментарии ----------

/** Полный профиль артиста: описание, город, теги, соцсети (web-profiles). */
export async function getUser(idOrUrl: number | string): Promise<ScUserFull> {
  const userId=Number(idOrUrl);
  let raw:any;
  if(readProfile() && Number.isSafeInteger(userId) && userId>0){
    raw=await authedFetch("users/"+resource("users",userId));
  } else {
    await ensureClientId();
    raw=await sc.users.get(idOrUrl as any);
  }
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
  const data=readProfile()?await authedFetch("users/"+resource("users",userId)+"/tracks?limit=200&linked_partitioning=true")
      :await publicFetch("users/"+userId+"/tracks?limit=200");
  return items(data).filter(idOf).map(mapTrack);
}

/** Плейлисты и альбомы артиста с докачкой полных треков. */
export async function getUserPlaylists(userId: number): Promise<ScPlaylist[]> {
  const data=readProfile()?await authedFetch("users/"+resource("users",userId)+"/playlists?limit=50&show_tracks=false&linked_partitioning=true")
      :await publicFetch("users/"+userId+"/playlists?limit=50");
  return items(data).filter(idOf).map(mapPlaylist);
}

export async function setFollow(userId: number, on: boolean): Promise<boolean> {
  await authedFetch("me/followings/" + resource("users", userId), { method: on ? "PUT" : "DELETE" });
  return true;
}

export async function isFollowing(userId: number): Promise<boolean> {
  try {
    await authedFetch("me/followings/" + resource("users", userId));
    return true;
  } catch (err) {
    if (err instanceof SoundCloudError && err.status === 404) return false;
    throw err;
  }
}

export async function getComments(trackId: number): Promise<ScComment[]> {
  const data = readProfile()
    ? await authedFetch("tracks/" + resource("tracks", trackId) + "/comments?limit=60")
    : await publicFetch("tracks/" + trackId + "/comments?limit=60");
  return items(data).filter((c) => idOf(c) && c.body).map(c => ({
    id: idOf(c), body: String(c.body), created_at: c.created_at,
    timestamp: Number(c.timestamp ?? 0), user: mapUser(c.user ?? {}),
  }));
}

export async function getFollowings(): Promise<ScUser[]> {
  return items(await authedFetch("me/followings?limit=200")).filter(idOf).map(mapUser);
}

export async function getFeed(): Promise<ScTrack[]> {
  const data = await authedFetch("me/followings/tracks?limit=100");
  return items(data).map(t => t.track ?? t).filter(idOf).map(mapTrack);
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
      if (data?.collection?.length || data?.results?.length) break;
    } catch (err) {
      console.log(`[soundcloud] charts (${kind}) не сработали: ${(err as Error).message}`);
    }
  }
  return ((data?.collection ?? data?.results ?? []) as any[])
    .filter((x:any)=>idOf(x?.track))
    .map((x: any) => mapTrack(x.track));
}

import { yrcToLrc } from "../shared/yrc";
// NetEase Cloud Music (网易云音乐) — третий источник текстов: огромная база
// синхронных LRC, в том числе много русской и европейской музыки.
//   поиск: music.163.com/api/search/get?s=…&type=1&limit=…
//   текст: music.163.com/api/song/lyric?id=…&lv=-1&kv=-1&tv=-1
// Без cookie API шифрует ответы поиска или отдаёт заглушку «暂无歌词»
// («текста нет»), поэтому ходим с cookie os=pc; appver=2.9.7 и мобильным
// User-Agent — так поиск и текст работают без аккаунта.
import type { RemoteTrack } from "../shared/types";
import { stripCreditLines, stripTitleCreditLine } from "../shared/lrc";
import { toLatin } from "../shared/lyricsMatch";

const SEARCH = "https://music.163.com/api/search/get";
const LYRIC = "https://music.163.com/api/song/lyric";
const UA = "NeteaseMusicMobile/8.7.0";
const COOKIE = "os=pc; appver=2.9.7";
const REFERER = "https://music.163.com/";
const TIMEOUT_MS = 6000;
/** строк в поисковой выдаче на один запрос */
const SEARCH_LIMIT = 6;
/** сколько верхних хитов проверяем на наличие текста */
const LYRIC_HITS = 4;
/** минимум строк с тайм-тегами, чтобы считать LRC настоящим текстом */
const MIN_TIMED_LINES = 3;

// ---------- разбор ответов (чистые функции, покрыты тестами) ----------

interface NESong {
  id?: number;
  name?: string;
  /** длительность в миллисекундах (старый формат search/get) */
  duration?: number;
  artists?: { name?: string }[];
  album?: { name?: string } | null;
}

interface NESearchResponse {
  code?: number;
  /** при антибот-защите result приходит строкой (шифротекст) — считаем «ничего не нашли» */
  result?: { songs?: NESong[] } | string | null;
}

interface NELyricResponse {
  code?: number;
  uncollected?: boolean;
  lrc?: { lyric?: string };
}

export interface NEHit {
  id: number;
  name: string;
  artist: string;
  /** длительность в секундах */
  duration: number;
  album: string;
}

export function parseNeteaseSearch(payload: unknown): NEHit[] {
  const d = (payload ?? {}) as NESearchResponse;
  // шифрованный ответ (антибот без cookie): result — строка
  if (typeof d.result === "string") return [];
  const list = d.result?.songs ?? [];
  return list
    .filter((s): s is NESong & { id: number; name: string } => Boolean(s?.id && s?.name))
    .map((s) => ({
      id: s.id,
      name: s.name,
      artist: (s.artists ?? [])
        .map((x) => x.name ?? "")
        .filter(Boolean)
        .join("/"),
      duration: Math.round((Number(s.duration) || 0) / 1000),
      album: s.album?.name ?? "",
    }));
}

/** Отсев заглушек: «暂无歌词» (текста нет), инструментали «纯音乐», пустые ответы. */
export function neteaseLyricUsable(lrc: string): boolean {
  if (!lrc.trim()) return false;
  if (/暂无歌词|纯音乐|没有歌词/.test(lrc)) return false;
  const timed = lrc.split(/\r?\n/).filter((l) => /\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/.test(l)).length;
  return timed >= MIN_TIMED_LINES;
}

// ---------- HTTP ----------

async function neFetchJson(url: string): Promise<unknown | null> {
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": UA,
        Cookie: COOKIE,
        Referer: REFERER,
        Accept: "application/json, text/plain, */*",
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      if (res.status !== 404) console.log(`[netease] ${res.status} ${url.slice(28, 110)}`);
      return null;
    }
    return (await res.json()) as unknown;
  } catch (err) {
    console.log(`[netease] ошибка: ${(err as Error).message}`);
    return null;
  }
}

// ---------- публичное API провайдера ----------

/** Найденный хит + его LRC → нормализованная запись RemoteTrack. */
export function neHitToTrack(hit: NEHit, lrc: string): RemoteTrack {
  const cleaned = stripTitleCreditLine(stripCreditLines(lrc), hit.name, hit.artist);
  return {
    trackName: hit.name,
    artistName: hit.artist,
    albumName: hit.album || null,
    duration: hit.duration || undefined,
    syncedLyrics: cleaned,
    plainLyrics: null,
  };
}

/**
 * Поиск по NetEase Cloud Music. Запросы: «артист название», транслит, название
 * целиком — все параллельно; у верхних хитов запрашиваем текст. Возвращает
 * только записи с настоящим синхронным LRC.
 */
export async function searchNeteaseCandidates(opts: {
  artist: string;
  title: string;
  limit?: number;
}): Promise<RemoteTrack[]> {
  const artist = (opts.artist ?? "").trim();
  const title = (opts.title ?? "").trim();
  if (!title) return [];

  const queries = new Set<string>();
  if (artist) {
    queries.add(`${artist} ${title}`);
    const latA = toLatin(artist);
    const latT = toLatin(title);
    if (latA !== artist || latT !== title) queries.add(`${latA} ${latT}`.trim());
  }
  queries.add(title);
  const latTitle = toLatin(title);
  if (latTitle !== title) queries.add(latTitle);

  const searchRes = await Promise.allSettled(
    [...queries].slice(0, 3).map((q) =>
      neFetchJson(`${SEARCH}?s=${encodeURIComponent(q)}&type=1&limit=${SEARCH_LIMIT}&offset=0`).then(
        (v) => parseNeteaseSearch(v),
      ),
    ),
  );
  const hits: NEHit[] = [];
  const seen = new Set<number>();
  for (const r of searchRes) {
    if (r.status !== "fulfilled") continue;
    for (const h of r.value) {
      if (seen.has(h.id)) continue;
      seen.add(h.id);
      hits.push(h);
    }
  }

  const top = hits.slice(0, opts.limit ?? LYRIC_HITS);
  if (!top.length) return [];

  const lyricRes = await Promise.allSettled(
    top.map(async (hit): Promise<RemoteTrack | null> => {
      const data = (await neFetchJson(`${LYRIC}?id=${hit.id}&lv=-1&kv=-1&tv=-1`)) as NELyricResponse | null;
      // yrc — пословные тайминги; если их нет или запрос не прошёл, берём обычный LRC
      const v1 = (await neFetchJson(`${LYRIC}/v1?id=${hit.id}&cp=false&lv=0&yv=0`)) as { yrc?: { lyric?: string } } | null;
      const words = yrcToLrc(v1?.yrc?.lyric ?? "");
      const raw = words && neteaseLyricUsable(words) ? words : (data?.lrc?.lyric ?? "");
      if (!neteaseLyricUsable(raw)) return null;
      return neHitToTrack(hit, raw);
    }),
  );
  return lyricRes
    .filter((p): p is PromiseFulfilledResult<RemoteTrack | null> => p.status === "fulfilled" && Boolean(p.value))
    .map((p) => p.value as RemoteTrack);
}

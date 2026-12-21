// QQ Music (QQ音乐) — второй источник текстов после LRCLIB: крупнейшая в мире
// база синхронных LRC. Работает БЕЗ токена и без аккаунта:
//   поиск: c.y.qq.com/soso/fcgi-bin/client_search_cp?w=…&format=json
//   текст: c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg?songmid=…&format=json
// Текст приходит в base64 и всегда с тайм-тегами [mm:ss.xx]. Обязателен
// Referer: https://y.qq.com/, иначе API отвечает пустотой.
import type { RemoteTrack } from "../shared/types";
import { stripCreditLines, stripTitleCreditLine } from "../shared/lrc";
import { toLatin } from "../shared/lyricsMatch";

const SEARCH = "https://c.y.qq.com/soso/fcgi-bin/client_search_cp";
const LYRIC = "https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg";
const REFERER = "https://y.qq.com/";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) OneCloud/1.2 Chrome/140 Safari/537.36";
const TIMEOUT_MS = 6000;
/** строк в поисковой выдаче на один запрос */
const SEARCH_LIMIT = 6;
/** сколько верхних хитов проверяем на наличие текста */
const LYRIC_HITS = 4;
/** минимум строк с тайм-тегами, чтобы считать LRC настоящим текстом */
const MIN_TIMED_LINES = 3;

// ---------- разбор ответов (чистые функции, покрыты тестами) ----------

interface QQSong {
  songmid?: string;
  songname?: string;
  interval?: number;
  albumname?: string;
  singer?: { name?: string }[];
}

interface QQSearchResponse {
  code?: number;
  data?: { song?: { list?: QQSong[] } };
}

interface QQLyricResponse {
  retcode?: number;
  /** base64-строка с LRC */
  lyric?: string;
  /** base64-перевод — не используем (свой перевод есть в приложении) */
  trans?: string;
}

export interface QQHit {
  songmid: string;
  songname: string;
  singer: string;
  /** длительность в секундах */
  interval: number;
  albumname: string;
}

export function parseQQSearch(payload: unknown): QQHit[] {
  const d = (payload ?? {}) as QQSearchResponse;
  const list = d.data?.song?.list ?? [];
  return list
    .filter((s): s is QQSong & { songmid: string; songname: string } => Boolean(s?.songmid && s?.songname))
    .map((s) => ({
      songmid: s.songmid,
      songname: s.songname,
      singer: (s.singer ?? [])
        .map((x) => x.name ?? "")
        .filter(Boolean)
        .join("/"),
      interval: Number(s.interval) || 0,
      albumname: s.albumname ?? "",
    }));
}

/** base64 → LRC; битая строка отдаёт пустоту (кандидат просто отбросится). */
export function decodeQQLrc(b64: string): string {
  // Buffer.from не бросает на мусоре, а молча декодирует его — проверяем формат сами
  if (!/^[A-Za-z0-9+/\s]*={0,2}\s*$/.test(b64)) return "";
  try {
    return Buffer.from(b64, "base64").toString("utf8");
  } catch {
    return "";
  }
}

/** Строки LRC с реальными тайм-тегами (не метаданные [ti:]/[ar:]). */
export function timedLines(lrc: string): number {
  return lrc.split(/\r?\n/).filter((l) => /\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/.test(l)).length;
}

/** Отсев заглушек: пустые ответы, инструментали «纯音乐，请欣赏», метаданные без текста. */
export function qqLyricsUsable(lrc: string): boolean {
  if (!lrc.trim()) return false;
  if (/纯音乐|没有填词的纯音乐|没有歌词/.test(lrc)) return false;
  return timedLines(lrc) >= MIN_TIMED_LINES;
}

// ---------- HTTP ----------

async function qqFetchJson(url: string): Promise<unknown | null> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Referer: REFERER, Accept: "application/json, text/plain, */*" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      if (res.status !== 404) console.log(`[qq] ${res.status} ${url.slice(30, 110)}`);
      return null;
    }
    return (await res.json()) as unknown;
  } catch (err) {
    console.log(`[qq] ошибка: ${(err as Error).message}`);
    return null;
  }
}

// ---------- публичное API провайдера ----------

/** Превращает найденный хит + его LRC в нормализованную запись RemoteTrack. */
export function qqHitToTrack(hit: QQHit, lrc: string): RemoteTrack {
  const cleaned = stripTitleCreditLine(stripCreditLines(lrc), hit.songname, hit.singer);
  return {
    trackName: hit.songname,
    artistName: hit.singer,
    albumName: hit.albumname || null,
    duration: hit.interval || undefined,
    syncedLyrics: cleaned,
    plainLyrics: null,
  };
}

/**
 * Поиск по QQ Music. Запросы: «артист название», транслит, название целиком —
 * все параллельно; у верхних хитов запрашиваем текст. Возвращает только
 * записи с настоящим синхронным LRC.
 */
export async function searchQQCandidates(opts: {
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
      qqFetchJson(`${SEARCH}?w=${encodeURIComponent(q)}&format=json&n=${SEARCH_LIMIT}`).then((v) =>
        parseQQSearch(v),
      ),
    ),
  );
  const hits: QQHit[] = [];
  const seen = new Set<string>();
  for (const r of searchRes) {
    if (r.status !== "fulfilled") continue;
    for (const h of r.value) {
      if (seen.has(h.songmid)) continue;
      seen.add(h.songmid);
      hits.push(h);
    }
  }

  const top = hits.slice(0, opts.limit ?? LYRIC_HITS);
  if (!top.length) return [];

  const lyricRes = await Promise.allSettled(
    top.map(async (hit): Promise<RemoteTrack | null> => {
      const data = (await qqFetchJson(
        `${LYRIC}?songmid=${encodeURIComponent(hit.songmid)}&g_tk=5381&format=json`,
      )) as QQLyricResponse | null;
      if (!data?.lyric) return null;
      const raw = decodeQQLrc(data.lyric);
      if (!qqLyricsUsable(raw)) return null;
      return qqHitToTrack(hit, raw);
    }),
  );
  return lyricRes
    .filter((p): p is PromiseFulfilledResult<RemoteTrack | null> => p.status === "fulfilled" && Boolean(p.value))
    .map((p) => p.value as RemoteTrack);
}

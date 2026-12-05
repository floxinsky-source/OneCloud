// Импорт плейлистов из Spotify / Яндекс Музыки / текста / файла (Exportify, TuneMyMusic,
// Soundiiz, простой список). Разбор исходника → поиск совпадений на SoundCloud через
// sc.search + scoreCandidate (та же логика, что и в подборе текстов).
import * as sc from "./soundcloud";
import { scoreCandidate, titleSim, artistSim } from "../shared/lyricsMatch";
import type { ImportMatchCandidate, ImportMatchResult, ImportTrackItem, ScTrack } from "../shared/types";

const UA = "OneCloudMusicDesktop/1.1";
const FETCH_TIMEOUT_MS = 15000;

async function httpText(url: string, init?: RequestInit): Promise<string> {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      ...init,
      headers: { "User-Agent": UA, Accept: "text/html,application/json,*/*", ...(init?.headers ?? {}) },
      signal: ac.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(t);
  }
}

// ---------- Spotify: embed-страница без ключей ----------

export async function fetchSpotifyPlaylist(rawUrl: string): Promise<{ title: string; items: ImportTrackItem[] }> {
  const m = rawUrl.match(/playlist\/([A-Za-z0-9]+)/);
  if (!m) throw new Error("Не похоже на ссылку плейлиста Spotify (open.spotify.com/playlist/<id>)");
  const id = m[1];
  const html = await httpText(`https://open.spotify.com/embed/playlist/${id}`);
  const mNext = html.match(/<script id="__NEXT_DATA__" type="application\/json">([^<]+)<\/script>/);
  if (!mNext) throw new Error("Spotify не отдал данные embed-страницы — используйте импорт из файла или списка");
  let root: unknown;
  try {
    root = JSON.parse(mNext[1]);
  } catch {
    throw new Error("Не удалось разобрать данные Spotify");
  }
  const items: ImportTrackItem[] = [];
  let title = "Spotify-плейлист";
  // стабильные пути (embed v1/v2), плюс обходной поиск любых {title, artists}
  const entities = findObjects(root, (o) => Array.isArray((o as Record<string, unknown>).tracks));
  for (const e of entities) {
    const ent = e as { title?: unknown; tracks?: unknown[] };
    if (typeof ent.title === "string") title = ent.title;
    for (const t of ent.tracks ?? []) {
      const tr = t as { title?: unknown; name?: unknown; artists?: unknown; artist?: unknown; duration?: unknown };
      const artists = Array.isArray(tr.artists) ? tr.artists.map((a) => String((a as { name?: unknown }).name ?? "")).join(", ") : typeof tr.artist === "string" ? tr.artist : "";
      const name = typeof tr.title === "string" ? tr.title : typeof tr.name === "string" ? tr.name : "";
      if (name) {
        const dur = typeof tr.duration === "number" ? tr.duration : 0;
        items.push({ artist: artists, title: name, durationMs: dur > 0 ? dur : undefined });
      }
    }
  }
  if (!items.length) throw new Error("В embed-данных Spotify не нашлось треков — используйте импорт из файла или списка");
  return { title, items };
}

/** Обход JSON: все объекты, для которых pred истинна. */
function findObjects(node: unknown, pred: (o: Record<string, unknown>) => boolean, out: Record<string, unknown>[] = [], depth = 0): Record<string, unknown>[] {
  if (depth > 12 || !node || typeof node !== "object") return out;
  if (Array.isArray(node)) {
    for (const v of node) findObjects(v, pred, out, depth + 1);
    return out;
  }
  const obj = node as Record<string, unknown>;
  if (pred(obj)) out.push(obj);
  for (const v of Object.values(obj)) findObjects(v, pred, out, depth + 1);
  return out;
}

// ---------- YouTube / YouTube Music: публичные плейлисты по ссылке ----------

const BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

export async function fetchYoutubePlaylist(rawUrl: string): Promise<{ title: string; items: ImportTrackItem[] }> {
  const m = rawUrl.match(/[?&]list=([A-Za-z0-9_-]+)/);
  if (!m) throw new Error("Не похоже на ссылку плейлиста YouTube (в адресе должно быть list=…)");
  const html = await httpText(`https://www.youtube.com/playlist?list=${m[1]}&hl=en`, {
    headers: { "User-Agent": BROWSER_UA, "Accept-Language": "en-US,en;q=0.9", Cookie: "CONSENT=YES+1; SOCS=CAI" },
  });
  const mm = html.match(/ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
  if (!mm) throw new Error("YouTube не отдал данные плейлиста — он приватный или недоступен");
  let root: unknown;
  try {
    root = JSON.parse(mm[1]);
  } catch {
    throw new Error("Не удалось разобрать ответ YouTube");
  }
  const runs = (o: unknown): string => {
    const r = (o as { runs?: { text?: string }[]; simpleText?: string } | undefined);
    return r?.simpleText ?? (r?.runs ?? []).map((x) => x.text ?? "").join("");
  };
  const meta = findObjects(root, (o) => "playlistMetadataRenderer" in o)[0] as { playlistMetadataRenderer?: { title?: string } } | undefined;
  const title = meta?.playlistMetadataRenderer?.title || "Плейлист YouTube";
  const items: ImportTrackItem[] = [];
  for (const r of findObjects(root, (o) => "videoId" in o && "title" in o && "shortBylineText" in o)) {
    const raw = runs(r.title).replace(/\s*[([](official|lyric|lyrics|audio|video|music video|clip|mv|hd|4k)[^)\]]*[)\]]/gi, "").trim();
    const channel = runs(r.shortBylineText).replace(/\s*-\s*Topic$/i, "").replace(/VEVO$/i, "").trim();
    if (!raw || raw === "[Deleted video]" || raw === "[Private video]") continue;
    let artist = channel;
    let name = raw;
    const sp = raw.split(/\s[-–—]\s/);
    if (sp.length >= 2) {
      artist = sp[0].trim();
      name = sp.slice(1).join(" - ").trim();
    }
    const sec = Number((r as { lengthSeconds?: string }).lengthSeconds);
    items.push({ artist, title: name, durationMs: sec > 0 ? sec * 1000 : undefined });
  }
  if (!items.length) throw new Error("В плейлисте YouTube не нашлось видео (возможно, он приватный)");
  return { title, items };
}

// ---------- Яндекс Музыка: публичные данные страницы ----------

export async function fetchYandexPlaylist(rawUrl: string): Promise<{ title: string; items: ImportTrackItem[] }> {
  const path = rawUrl.replace(/^https?:\/\/(music\.)?yandex\.ru\/?/, "").replace(/^music\//, "");
  if (!/^(users\/[^/]+\/playlists\/\d+|playlists\/[0-9a-f-]{8,})/i.test(path)) {
    throw new Error("Не похоже на ссылку плейлиста Яндекс Музыки");
  }
  // публичный API часто закрыт по региону — пробуем его, затем страницу; ошибки честные
  try {
    const url = rawUrl.includes("/users/")
      ? `https://api.music.yandex.net/${path.replace("users/", "users/").replace("playlists/", "playlists/")}`
      : `https://api.music.yandex.net/playlists/${rawUrl.split("/").pop()}`;
    const txt = await httpText(url);
    const data = JSON.parse(txt) as { playlist?: { title?: string; tracks?: { track?: YandexTrack }[] } };
    const pl = data.playlist;
    if (pl?.tracks?.length) {
      const items: ImportTrackItem[] = [];
      for (const t of pl.tracks) {
        const tr = t.track;
        if (tr?.title) items.push({ artist: (tr.artists ?? []).map((a) => a.name).join(", "), title: tr.title, durationMs: tr.durationMs ?? undefined });
      }
      return { title: pl.title ?? "Плейлист Яндекс Музыки", items };
    }
  } catch {
    // упадём на разбор страницы ниже
  }
  let html: string;
  try {
    html = await httpText(rawUrl);
  } catch {
    throw new Error("Яндекс Музыка недоступна из этого региона — используйте импорт из файла или вставьте список текстом");
  }
  const m = html.match(/"tracks"\s*:\s*(\[[^\]]*?"title"[\s\S]{0,4000}?\])\s*[,}]/);
  if (!m) throw new Error("Не удалось вытащить треки со страницы Яндекс Музыки — используйте импорт из файла или списка");
  try {
    const arr = JSON.parse(m[1]) as YandexTrack[];
    const items: ImportTrackItem[] = [];
    for (const t of arr) {
      if (t?.title) items.push({ artist: (t.artists ?? []).map((a) => a.name ?? "").join(", "), title: t.title, durationMs: t.durationMs ?? undefined });
    }
    if (!items.length) throw new Error("no items");
    return { title: "Плейлист Яндекс Музыки", items };
  } catch {
    throw new Error("Яндекс Музыка недоступна из этого региона — используйте импорт из файла или вставьте список текстом");
  }
}

interface YandexTrack {
  title?: string;
  durationMs?: number;
  artists?: { name?: string }[];
}

// ---------- текст / файл ----------

const TRACK_NUM = /^\s*\d{1,3}[).]\s+/;

/** Каждая строка — «Артист - Название» (любой сервис: VK, YouTube Music, Apple Music...). */
export function parseImportText(text: string): ImportTrackItem[] {
  const items: ImportTrackItem[] = [];
  for (const lineRaw of text.split(/\r?\n/)) {
    const line = lineRaw.replace(TRACK_NUM, "").trim();
    if (!line || line.length < 2) continue;
    // «Артист - Название»: дефис последний/первый — берём самый устойчивый сплит
    const parts = line.split(/\s+[-–—]\s+/);
    let artist = "";
    let title = line;
    if (parts.length >= 2) {
      artist = parts[0].trim();
      title = parts.slice(1).join(" - ").trim();
    }
    if (title) items.push({ artist, title });
  }
  return items;
}

function splitCsvLine(line: string, delim: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else quoted = false;
      } else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

const COL_TITLE = ["track name", "title", "song", "track", "название", "трек"];
const COL_ARTIST = ["artist name(s)", "artist", "artists", "исполнитель", "артист"];
const COL_DUR = ["duration", "длительность"];

function msFromCell(cell: string): number | undefined {
  if (/^\d+$/.test(cell)) return Number(cell) > 10000 ? Number(cell) : undefined;
  const m = cell.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})$/);
  if (m) return (Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3])) * 1000;
  return undefined;
}

/** CSV (Exportify/TuneMyMusic/Soundiiz) или простой TXT; JSON — массив объектов. */
export function parseImportFile(name: string, content: string): ImportTrackItem[] {
  if (/\.json$/i.test(name) || content.trimStart().startsWith("[") || content.trimStart().startsWith("{")) {
    let data: unknown;
    try {
      data = JSON.parse(content);
    } catch {
      throw new Error("Не удалось разобрать JSON");
    }
    const arr = Array.isArray(data) ? data : Array.isArray((data as { items?: unknown[] }).items) ? (data as { items: unknown[] }).items : null;
    if (!arr) throw new Error("В JSON не нашлось массива треков");
    return arr
      .map((row) => {
        const o = row as Record<string, unknown>;
        const get = (keys: string[]) => {
          for (const k of Object.keys(o)) if (keys.some((c) => c.toLowerCase() === k.toLowerCase())) return String(o[k] ?? "");
          return "";
        };
        const artist = get(["artistName", "Artist Name(s)", "artist", "artists", "Исполнитель"]);
        const title = get(["trackName", "Track Name", "title", "name", "Название"]);
        const durRaw = String(o["durationMs"] ?? o["Duration (ms)"] ?? o["duration"] ?? "");
        return { artist, title, durationMs: msFromCell(durRaw) } as ImportTrackItem;
      })
      .filter((it) => it.title);
  }
  // CSV или список строк
  const firstLine = content.split(/\r?\n/).find((l) => l.trim()) ?? "";
  const delim = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const header = splitCsvLine(firstLine, delim).map((h) => h.toLowerCase());
  const looksCsv = COL_TITLE.some((c) => header.some((h) => h.includes(c)));
  if (looksCsv) {
    const iTitle = header.findIndex((h) => COL_TITLE.some((c) => h.includes(c)));
    const iArtist = header.findIndex((h) => COL_ARTIST.some((c) => h.includes(c)));
    const iDur = header.findIndex((h) => COL_DUR.some((c) => h.includes(c)));
    return content
      .split(/\r?\n/)
      .slice(1)
      .filter((l) => l.trim())
      .map((l) => {
        const cells = splitCsvLine(l, delim);
        const title = iTitle >= 0 ? (cells[iTitle] ?? "") : "";
        const artist = iArtist >= 0 ? (cells[iArtist] ?? "") : "";
        return { artist, title, durationMs: iDur >= 0 ? msFromCell(cells[iDur] ?? "") : undefined };
      })
      .filter((it) => it.title);
  }
  return parseImportText(content);
}

// ---------- сопоставление с SoundCloud ----------

function toCandidate(t: ScTrack): ImportMatchCandidate {
  return {
    id: t.id,
    title: t.title,
    artist: t.user?.username ?? "",
    artwork: t.artwork_url,
    durationMs: t.duration,
    permalink: t.permalink_url,
  };
}

/** Поиск лучшего совпадения одной строки на SoundCloud (top-5 кандидатов + лучший). */
export async function matchOne(item: ImportTrackItem): Promise<ImportMatchResult> {
  const q = `${item.artist} ${item.title}`.trim().slice(0, 120);
  let tracks: ScTrack[] = [];
  try {
    const r = await sc.search(q, "tracks");
    tracks = (r.tracks ?? []).filter((t) => !t.policy || t.policy === "ALLOW");
  } catch (err) {
    throw new Error(`Поиск не удался: ${(err as Error).message}`);
  }
  const ctx = {
    title: item.title,
    artist: item.artist,
    durationSec: item.durationMs ? Math.round(item.durationMs / 1000) : 0,
    isCover: false,
  };
  const scored = tracks
    .map((t) => {
      const ts = scoreCandidate(
        { trackName: t.title, artistName: t.user?.username, duration: t.duration / 1000, syncedLyrics: null, plainLyrics: null },
        ctx,
      );
      // для импорта дополнительно доверяем совпадению артиста
      const asim = item.artist ? artistSim(item.artist, t.user?.username ?? "") : 0;
      return { t, ts, asim, total: ts.score * 0.82 + asim * 0.18 };
    })
    .sort((a, b) => b.total - a.total);
  const candidates = scored.slice(0, 5).map((s) => toCandidate(s.t));
  const bestScored = scored.find((s) => {
    if (s.ts.titleSim < 0.72) return false;
    if (item.durationMs) {
      const diff = Math.abs(s.t.duration - item.durationMs) / 1000;
      if (diff > 6 && s.asim < 0.5) return false;
    }
    return s.ts.score >= 0.6 || s.asim >= 0.75;
  });
  return {
    best: bestScored ? toCandidate(bestScored.t) : null,
    candidates,
    titleSim: bestScored?.ts.titleSim ?? scored[0]?.ts.titleSim ?? 0,
    score: bestScored?.total ?? 0,
  };
}

/** Похожести названий — используется рендером для строк «было → стало». */
export { titleSim };

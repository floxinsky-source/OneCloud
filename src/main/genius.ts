// Genius как РЕЗЕРВНЫЙ источник текстов (после LRCLIB). Нужен бесплатный
// Client Access Token (genius.com/api-clients) — пользователь включает его в
// настройках; без токена модуль полностью пассивен. Genius отдаёт текст БЕЗ
// таймингов — приложение само раскладывает время (estimateSynced).
// Токен хранится шифрованно (safeStorage/DPAPI), в рендер уходит только маска.
import { readSecret, writeSecret, clearSecret } from "./secrets";

const API = "https://api.genius.com";
const SECRET_NAME = "genius";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) OneCloud/1.2 Chrome/140 Safari/537.36";
const SEARCH_TIMEOUT_MS = 8000;
const PAGE_TIMEOUT_MS = 12000;
/** сколько верхних хитов Genius проверяем (страница + парсинг — не бесплатно) */
const MAX_HITS = 3;

export interface GeniusStatus {
  configured: boolean;
  tokenMasked: string | null;
}

export function maskToken(token: string): string {
  if (token.length <= 10) return "••••••";
  return `${token.slice(0, 6)}…${token.slice(-4)}`;
}

export async function getGeniusStatus(): Promise<GeniusStatus> {
  const token = await readSecret(SECRET_NAME);
  return { configured: Boolean(token), tokenMasked: token ? maskToken(token) : null };
}

export async function saveGeniusToken(token?: string): Promise<GeniusStatus> {
  const t = (token ?? "").trim();
  if (t) await writeSecret(SECRET_NAME, t);
  else clearSecret(SECRET_NAME);
  return getGeniusStatus();
}

// ---------- извлечение текста со страницы Genius ----------

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&apos;": "'",
  "&#x27;": "'",
  "&#39;": "'",
  "&nbsp;": " ",
  "&hellip;": "…",
  "&mdash;": "—",
  "&ndash;": "–",
};

export function decodeEntities(s: string): string {
  return s.replace(/&(amp|lt|gt|quot|apos|#x27|#39|nbsp|hellip|mdash|ndash);/g, (m) => ENTITIES[m] ?? m);
}

/**
 * Достаёт текст песни из HTML страницы genius.com.
 * Текст лежит в цепочке <div data-lyrics-container="true"> — контейнеры вложены
 * друг в друга, поэтому обходим <div>/<\/div> со счётчиком глубины.
 */
export function extractGeniusLyrics(html: string): string {
  const MARKER = 'data-lyrics-container="true"';
  const chunks: string[] = [];
  let at = html.indexOf(MARKER);
  while (at !== -1) {
    const openEnd = html.indexOf(">", at);
    if (openEnd === -1) break;
    // ищем закрывающий </div> с учётом вложенных div
    const re = /<div\b|<\/div>/g;
    re.lastIndex = openEnd + 1;
    let depth = 1;
    let end = html.length;
    let m: RegExpExecArray | null;
    while ((m = re.exec(html))) {
      if (m[0] === "<div") depth += 1;
      else {
        depth -= 1;
        if (depth === 0) {
          end = m.index;
          break;
        }
      }
    }
    chunks.push(html.slice(openEnd + 1, end));
    at = html.indexOf(MARKER, end);
  }
  if (!chunks.length) return "";

  const text = decodeEntities(
    chunks
      .join("\n")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li)>/gi, "\n")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/\r/g, "")
    // маркеры секций («[Куплет 1: …]», «[Chorus]») — мусор для строки текста
    .replace(/^\s*\[[^\]]{0,80}\]\s*$/gm, "")
    .split("\n")
    .map((l) => l.trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  // слишком короткий результат — скорее всего не текст (Cloudflare/разметка), не берём
  const lines = text.split("\n").filter(Boolean);
  return lines.length >= 3 ? text : "";
}

// ---------- поиск ----------

interface GeniusHit {
  title?: string;
  full_title?: string;
  url?: string;
  primary_artist?: { name?: string };
}

/** Плейн-текст песни из Genius — в том же формате, что LrclibTrack (без duration). */
export interface GeniusPlain {
  trackName: string;
  artistName: string;
  plainLyrics: string;
}

/** Поиск по Genius (нужен токен). Возвращает до limit кандидатов с текстом. */
export async function searchGeniusCandidates(opts: {
  artist: string;
  title: string;
  limit?: number;
}): Promise<GeniusPlain[]> {
  const token = await readSecret(SECRET_NAME);
  if (!token) return [];
  const q = [opts.artist.trim(), opts.title.trim()].filter(Boolean).join(" ");
  if (!q) return [];

  try {
    const res = await fetch(`${API}/search?q=${encodeURIComponent(q)}&per_page=10`, {
      headers: { Authorization: `Bearer ${token}`, "User-Agent": UA, Accept: "application/json" },
      signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
    });
    if (!res.ok) {
      // 401 — токен неверный/отозван; 429 — лимит. Молчать нельзя, но и ронять поиск нельзя.
      console.log(`[genius] search ${res.status}`);
      return [];
    }
    const data = (await res.json()) as { response?: { hits?: { result?: GeniusHit }[] } };
    const hits = (data.response?.hits ?? [])
      .map((h) => h.result)
      .filter((r): r is GeniusHit => Boolean(r && r.url))
      .slice(0, opts.limit ?? MAX_HITS);
    if (!hits.length) return [];

    const pages = await Promise.allSettled(
      hits.map(async (hit): Promise<GeniusPlain | null> => {
        const page = await fetch(hit.url as string, {
          headers: { "User-Agent": UA, Accept: "text/html" },
          signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
        });
        if (!page.ok) return null;
        const lyrics = extractGeniusLyrics(await page.text());
        if (!lyrics) return null;
        return {
          trackName: hit.title ?? hit.full_title ?? "",
          artistName: hit.primary_artist?.name ?? "",
          plainLyrics: lyrics,
        };
      }),
    );
    return pages
      .filter((p): p is PromiseFulfilledResult<GeniusPlain> => p.status === "fulfilled" && Boolean(p.value))
      .map((p) => p.value);
  } catch (err) {
    console.log(`[genius] ошибка: ${(err as Error).message}`);
    return [];
  }
}

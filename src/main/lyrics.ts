// Тексты песен: очистка названий SoundCloud, запросы к четырём источникам —
// LRCLIB (основной, открытая база LRC), QQ Music и NetEase Cloud Music (крупнейшие
// базы синхронных LRC с таймкодами, без токенов), резервный Genius (если пользователь
// задал токен в настройках, текст без таймингов); парсер LRC, кэш в JSON.
// Подбор: кандидаты собираются ото ВСЕХ источников параллельно и ранжируются вместе;
// главный сигнал — похожесть НАЗВАНИЯ (titleSim из shared/lyricsMatch, сравнение
// в латинском пространстве — кириллица транслитерируется). Кандидат с плохим
// названием не принимается никогда, даже при идеальной длительности.
import { readJson, writeJson } from "./store";
import type {
  LyricsCandidate,
  LyricsLine,
  LyricsRequest,
  LyricsResult,
  LyricsSource,
  RemoteTrack,
  LineSearchResult,
} from "../shared/types";
import { estimateSynced, parseLrc, plainToLines, polishTimings } from "../shared/lrc";
import {
  cleanTitle,
  detectCover,
  scoreCandidate,
  splitArtistTitle,
  toLatin,
  type CandidateCtx,
  type CandidateScore,
} from "../shared/lyricsMatch";
import { searchGeniusCandidates } from "./genius";
import { searchQQCandidates } from "./lyricsQQ";
import { searchNeteaseCandidates } from "./lyricsNetease";

export { estimateSynced, parseLrc, plainToLines, polishTimings };

const LRCLIB_GET = "https://lrclib.net/api/get";
const LRCLIB_SEARCH = "https://lrclib.net/api/search";
const USER_AGENT = "OneCloudMusicDesktop/1.4 (SoundCloud client with synced lyrics)";
const MAX_CACHE = 300;
/** таймаут одного HTTP-запроса к LRCLIB */
const FETCH_TIMEOUT_MS = 6000;
/** кэш найденных текстов */
const POS_TTL = 1000 * 60 * 60 * 24 * 30;
/** кэш «не нашлось» — чтобы при повторном воспроизведении не гонять всю цепочку заново */
const NEG_TTL = 1000 * 60 * 60 * 24 * 3;
/** версия алгоритма подбора: записи кэша со старой версией сбрасываются автоматически,
 *  чтобы неверно подобранные тексты и старые «не нашлось» не жили в кэше.
 *  v3 — транслитерация в матчинге + резервный источник Genius.
 *  v4 — добавлены источники QQ Music и NetEase (синхронные LRC): негативные
 *  кэши старых версий сбрасываются, треки без текста ищутся заново. */
const ALGO_VERSION = 5;
/** время старта процесса: негативный кэш, записанный прошлыми запусками, перепроверяем один раз за сессию */
const SESSION_START = Date.now();
/** сколько кандидатов помним для модалки «Не тот текст?» */
const PICKER_CANDIDATES = 8;

interface CacheEntry {
  v: number;
  result: LyricsResult;
  at: number;
  /** негативный результат (ни один источник не нашёл) — живёт короче */
  neg?: boolean;
}

/** Выбор пользователя из модалки «Не тот текст?» — приоритет выше кэша. */
interface StoredPick {
  kind: "synced" | "estimated" | "plain";
  lines: LyricsLine[];
  plain: string | null;
  title: string | null;
  artist: string | null;
  cover: boolean;
}

interface PickEntry {
  at: number;
  /** пользователь пометил: у этого трека нет текста */
  noLyrics?: boolean;
  result?: StoredPick;
}

// ---------- очистка названий ----------

export { cleanTitle, splitArtistTitle };

// ---------- LRCLIB: запросы ----------

async function lrclibFetch(url: string): Promise<RemoteTrack[] | RemoteTrack | null> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" }, signal: ac.signal });
    if (!res.ok) {
      // 429/5xx не молча: видно в логе, что лимит или сбой LRCLIB
      if (res.status !== 404) console.log(`[lyrics] ${res.status} ${url.slice(28, 120)}`);
      return null;
    }
    return (await res.json()) as RemoteTrack[] | RemoteTrack;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Строит все варианты запросов по приоритету: (а) search по названию (и частям
 * «Артист - Трек» в обоих порядках) без автора, (б) search q=название, (в) get+search
 * с вариантами артиста (канал, артист из названия, подсказка кавера), (г) «артист
 * название». Все пойдут параллельно, дедуплицируются.
 */
function gatherQueries(req: LyricsRequest): string[] {
  const title = (req.queryTitle ?? "").trim() || req.title;
  const channel = (req.queryArtist ?? "").trim() || req.username || "";
  const urls: string[] = [];
  const push = (u: string) => {
    if (!urls.includes(u)) urls.push(u);
  };

  const split = splitArtistTitle(title);
  const cleaned = cleanTitle(title);
  const cov = detectCover(title);

  // варианты названия: правая/левая часть «Артист - Трек» (обе — порядок бывает любым),
  // название целиком, для кавера — название оригинала
  const trackVariants: string[] = [];
  const addTrack = (t: string) => {
    const v = collapseTitle(t);
    if (v && v.length >= 2 && !trackVariants.includes(v)) trackVariants.push(v);
  };
  if (split.artist) {
    addTrack(split.title);
    addTrack(split.artist);
  }
  addTrack(cleaned);
  if (cov.isCover) addTrack(cov.title);

  // (а)+(б): по каждому варианту названия — точный поиск и свободный
  for (const t of trackVariants.slice(0, 3)) {
    push(`${LRCLIB_SEARCH}?track_name=${encodeURIComponent(t)}`);
    push(`${LRCLIB_SEARCH}?q=${encodeURIComponent(t)}`);
    // латиница-вариант: LRCLIB часто хранит русские песни в транслите
    const lat = collapseTitle(toLatin(t));
    if (lat && lat !== t) push(`${LRCLIB_SEARCH}?q=${encodeURIComponent(lat)}`);
  }

  // (в) варианты артиста: канал, артист из названия, подсказка кавера
  const artists: string[] = [];
  const addArtist = (a: string) => {
    const v = collapseTitle(a);
    if (v && v.length >= 2 && !artists.includes(v)) artists.push(v);
  };
  addArtist(channel);
  addArtist(split.artist ?? "");
  if (cov.isCover) addArtist(cov.artistHint ?? "");

  const mainTrack = trackVariants[0] ?? cleaned;
  for (const a of artists.slice(0, 3)) {
    push(`${LRCLIB_GET}?artist_name=${encodeURIComponent(a)}&track_name=${encodeURIComponent(mainTrack)}&album_name=&duration=${Math.round(req.durationMs / 1000)}`);
    push(`${LRCLIB_GET}?artist_name=${encodeURIComponent(a)}&track_name=${encodeURIComponent(mainTrack)}`);
    push(`${LRCLIB_SEARCH}?artist_name=${encodeURIComponent(a)}&track_name=${encodeURIComponent(mainTrack)}`);
  }
  // (г) «артист название» свободным поиском (оригинал + транслит)
  for (const a of artists.slice(0, 2)) {
    push(`${LRCLIB_SEARCH}?q=${encodeURIComponent(`${a} ${mainTrack}`)}`);
    const latA = collapseTitle(toLatin(a));
    const latT = collapseTitle(toLatin(mainTrack));
    if (latA && latT && (latA !== a || latT !== mainTrack)) {
      push(`${LRCLIB_SEARCH}?q=${encodeURIComponent(`${latA} ${latT}`)}`);
    }
  }
  return urls.slice(0, 18);
}

/** Стопка пробелов/разделителей в одну строку (для вариантов названий). */
function collapseTitle(s: string): string {
  return s.replace(/\s{2,}/g, " ").trim();
}

// ---------- LRCLIB: сбор и ранжирование кандидатов ----------

interface RankedItem {
  item: RemoteTrack;
  score: CandidateScore;
  cover: boolean;
  /** откуда кандидат: LRCLIB, QQ Music, NetEase или резервный Genius */
  src: "lrclib" | "genius" | "qq" | "netease";
}

/** Приоритет источников при дублях: у LRCLIB чище данные и длительность, у QQ/NetEase —
 *  официальные LRC, у Genius — только обычный текст. */
const SRC_RANK: Record<RankedItem["src"], number> = { lrclib: 4, qq: 3, netease: 2, genius: 1 };

function candKey(item: RemoteTrack): string {
  return `${item.artistName ?? ""}|${item.trackName ?? item.name ?? ""}|${item.duration ?? 0}`;
}

function candidateContext(req: LyricsRequest): { ctx: CandidateCtx; cov: ReturnType<typeof detectCover> } {
  const title = (req.queryTitle ?? "").trim() || req.title;
  const channel = (req.queryArtist ?? "").trim() || req.username || "";
  const cov = detectCover(title);
  return {
    cov,
    ctx: {
      title,
      artist: channel,
      durationSec: Math.round(req.durationMs / 1000),
      isCover: cov.isCover,
    },
  };
}

/** Запускает все запросы параллельно (LRCLIB + QQ Music + NetEase + Genius),
 *  дедуплицирует и ранжирует ВСЕХ кандидатов вместе. */
async function collectCandidates(req: LyricsRequest): Promise<RankedItem[]> {
  const urls = gatherQueries(req);
  const { ctx, cov } = candidateContext(req);
  const sources: Promise<{ v: RemoteTrack[] | RemoteTrack | null; src: RankedItem["src"] }>[] = [
    ...urls.map(async (u) => ({ v: await lrclibFetch(u), src: "lrclib" as const })),
    searchGeniusCandidates({ artist: ctx.artist, title: ctx.title }).then((list) => ({
      v: list.length ? (list as unknown as RemoteTrack[]) : null,
      src: "genius" as const,
    })),
    searchQQCandidates({ artist: ctx.artist, title: ctx.title }).then((list) => ({
      v: list.length ? list : null,
      src: "qq" as const,
    })),
    searchNeteaseCandidates({ artist: ctx.artist, title: ctx.title }).then((list) => ({
      v: list.length ? list : null,
      src: "netease" as const,
    })),
  ];
  const settled = await Promise.allSettled(sources);

  const map = new Map<string, RankedItem>();
  for (const r of settled) {
    if (r.status !== "fulfilled" || !r.value.v) continue;
    const { src } = r.value;
    const items = Array.isArray(r.value.v) ? r.value.v : [r.value.v];
    for (const it of items) {
      if (!it || (!it.plainLyrics && !it.syncedLyrics)) continue;
      const key = candKey(it);
      const prev = map.get(key);
      // при дублях предпочитаем запись с текстом (лучше — синхронный), затем LRCLIB > QQ > NetEase > Genius
      const better =
        !prev ||
        (!prev.item.syncedLyrics && it.syncedLyrics) ||
        (!prev.item.plainLyrics && !prev.item.syncedLyrics && it.plainLyrics) ||
        SRC_RANK[src] > SRC_RANK[prev.src];
      if (better) {
        map.set(key, { item: it, score: scoreCandidate(it, ctx), cover: cov.isCover, src });
      }
    }
  }

  const ranked = [...map.values()]
    .map((r) => ({ ...r, score: scoreCandidate(r.item, ctx) }))
    .sort((a, b) => b.score.score - a.score.score);
  // почти равный по очкам кандидат с настоящими таймингами слов и той же длиной — вперёд
  const i = ranked.findIndex(
    (r) =>
      r.item.syncedLyrics?.includes("<") &&
      Math.abs((r.item.duration ?? 0) - ctx.durationSec) <= 2 &&
      r.score.score > 0 && r.score.score >= ranked[0].score.score * 0.9,
  );
  if (i > 0) ranked.unshift(...ranked.splice(i, 1));
  return ranked;
}

// ---------- память кандидатов для модалки «Не тот текст?» ----------

const candidateMemory = new Map<string, { at: number; items: RankedItem[]; durationSec: number }>();

function rememberCandidates(trackId: number, items: RankedItem[], durationSec: number): void {
  const now = Date.now();
  for (const [k, v] of candidateMemory) if (now - v.at > 10 * 60 * 1000) candidateMemory.delete(k);
  if (candidateMemory.size > 4) {
    const first = candidateMemory.keys().next().value;
    if (first !== undefined) candidateMemory.delete(first);
  }
  candidateMemory.set(String(trackId), { at: now, items, durationSec });
}

function previewOf(item: RemoteTrack): string[] {
  const raw = item.syncedLyrics ?? item.plainLyrics ?? "";
  return raw
    .split(/\r?\n/)
    .map((l) => l.replace(/\[[^\]]*\]/g, "").trim())
    .filter(Boolean)
    .slice(0, 2);
}

function candidateToInfo(item: RemoteTrack, score: number, cover: boolean, src: RankedItem["src"]): LyricsCandidate {
  return {
    key: candKey(item),
    title: item.trackName ?? item.name ?? "",
    artist: item.artistName ?? "",
    duration: item.duration ?? 0,
    synced: Boolean(item.syncedLyrics),
    plain: Boolean(item.plainLyrics && !item.syncedLyrics),
    score: Math.round(score * 100) / 100,
    preview: previewOf(item),
    cover: cover || undefined,
    genius: src === "genius" || undefined,
    provider: src === "qq" || src === "netease" ? src : undefined,
  };
}

// ---------- преобразование к LyricsResult ----------

function toResultFromItem(item: RemoteTrack, durationSec: number, cover: boolean, src: RankedItem["src"]): LyricsResult | null {
  const base = {
    source: src as LyricsSource,
    title: item.trackName ?? item.name ?? null,
    artist: item.artistName ?? null,
    matchedTitle: item.trackName ?? item.name ?? null,
    matchedArtist: item.artistName ?? null,
    cover: cover || undefined,
  };
  if (item.syncedLyrics) {
    const lines = polishTimings(parseLrc(item.syncedLyrics), durationSec);
    if (lines.length) return { kind: "synced", lines, plain: item.plainLyrics ?? null, ...base };
  }
  if (item.plainLyrics) {
    const estimated = estimateSynced(item.plainLyrics, durationSec * 1000);
    if (estimated.length) return { kind: "estimated", lines: estimated, plain: item.plainLyrics, ...base };
    return { kind: "plain", lines: plainToLines(item.plainLyrics), plain: item.plainLyrics, ...base };
  }
  return null;
}

function emptyResult(): LyricsResult {
  return { kind: "none", lines: [], plain: null, source: null, title: null, artist: null };
}

// ---------- кэш (с версией алгоритма) ----------

function loadCache(): Record<string, CacheEntry> {
  const raw = readJson<Record<string, CacheEntry>>("lyricsCache", {});
  const out: Record<string, CacheEntry> = {};
  let dropped = 0;
  for (const [k, e] of Object.entries(raw)) {
    if (e && e.v === ALGO_VERSION && e.result && e.result.kind) out[k] = e;
    else dropped += 1;
  }
  if (dropped) writeJson("lyricsCache", out);
  return out;
}

function writeCache(trackId: number | string, result: LyricsResult, neg: boolean): void {
  const cache = loadCache();
  const now = Date.now();
  const entries = Object.entries(cache)
    .filter(([, e]) => now - e.at < (e.neg ? NEG_TTL : POS_TTL))
    .sort((a, b) => b[1].at - a[1].at)
    .slice(0, MAX_CACHE - 1);
  entries.unshift([String(trackId), { v: ALGO_VERSION, result, at: now, neg }]);
  writeJson("lyricsCache", Object.fromEntries(entries));
}

// ---------- выбор пользователя (picks) ----------

function loadPicks(): Record<string, PickEntry> {
  return readJson<Record<string, PickEntry>>("lyricsPicks", {});
}

function pickToResult(pick: StoredPick): LyricsResult {
  return {
    kind: pick.kind,
    lines: pick.lines,
    plain: pick.plain,
    source: "pick",
    title: pick.title,
    artist: pick.artist,
    matchedTitle: pick.title,
    matchedArtist: pick.artist,
    cover: pick.cover || undefined,
  };
}

function pickFrom(result: LyricsResult): StoredPick {
  return {
    kind: (result.kind === "synced" || result.kind === "estimated" || result.kind === "plain"
      ? result.kind
      : "plain") as StoredPick["kind"],
    lines: result.lines,
    plain: result.plain,
    title: result.matchedTitle ?? result.title,
    artist: result.matchedArtist ?? result.artist,
    cover: Boolean(result.cover),
  };
}

// ---------- публичное API ----------

/** Дедупликация параллельных запросов одного трека: switchTo и предзагрузка могли
 *  одновременно стрелять одним и тем же getLyrics — до 18 LRCLIB-запросов * 2. */
const lyricsInflight = new Map<string, Promise<LyricsResult>>();

/** Основной запрос текстов: кастомные -> выбор пользователя -> кэш (негативный тоже) -> LRCLIB. */
export async function getLyrics(req: LyricsRequest): Promise<LyricsResult> {
  const inflightKey = `${req.trackId}|${req.force ? 1 : 0}`;
  const running = lyricsInflight.get(inflightKey);
  if (running) return running;
  const job = getLyricsUncached(req).finally(() => lyricsInflight.delete(inflightKey));
  lyricsInflight.set(inflightKey, job);
  return job;
}

async function getLyricsUncached(req: LyricsRequest): Promise<LyricsResult> {
  const custom = readJson<Record<string, { text: string; title?: string; artist?: string }>>("customLyrics", {});
  const mine = custom[req.trackId];
  if (mine) return customToResult(mine.text, mine.title, mine.artist);

  if (!req.force) {
    const pick = loadPicks()[String(req.trackId)];
    if (pick) {
      if (pick.noLyrics) return { ...emptyResult(), source: "pick" };
      if (pick.result) return pickToResult(pick.result);
    }
  }

  const cache = loadCache();
  if (!req.force) {
    const hit = cache[req.trackId];
    if (hit) {
      const fresh = Date.now() - hit.at < (hit.neg ? NEG_TTL : POS_TTL);
      // негативный кэш прошлых запусков перепроверяем: базы текстов пополняются
      const retryable = hit.neg && hit.at < SESSION_START;
      if (fresh && !retryable) {
        if (hit.neg) return hit.result;
        // кэш мог сохранить plain без таймингов — апгрейдим до estimated на лету
        if (hit.result.kind === "plain" && hit.result.plain) {
          const estimated = estimateSynced(hit.result.plain, req.durationMs);
          if (estimated.length)
            return { ...hit.result, kind: "estimated", lines: estimated, source: "cache", origin: hit.result.source };
        }
        return { ...hit.result, source: "cache", origin: hit.result.source };
      }
    }
  }

  const ranked = await collectCandidates(req);
  rememberCandidates(req.trackId, ranked, Math.round(req.durationMs / 1000));
  const accepted = ranked.find((r) => r.score.pass) ?? null;
  const durationSec = Math.max(1, Math.round(req.durationMs / 1000));
  const result = accepted ? toResultFromItem(accepted.item, durationSec, accepted.cover, accepted.src) ?? emptyResult() : emptyResult();
  if (accepted) {
    console.log(
      `[lyrics] принят: "${result.matchedTitle}" — ${result.matchedArtist} (score=${accepted.score.score.toFixed(2)}, titleSim=${accepted.score.titleSim.toFixed(2)}, cover=${Boolean(result.cover)}, источник=${accepted.src})`,
    );
  }
  writeCache(req.trackId, result, result.kind === "none");
  return result;
}

/** Кандидаты для модалки «Не тот текст?»: без правил допуска, отсортированы по оценке. */
export async function searchLyricsCandidates(req: LyricsRequest): Promise<LyricsCandidate[]> {
  const ranked = await collectCandidates(req);
  rememberCandidates(req.trackId, ranked, Math.round(req.durationMs / 1000));
  return ranked.slice(0, PICKER_CANDIDATES).map((r) => candidateToInfo(r.item, r.score.score, r.cover, r.src));
}

/** Применяет выбранный кандидата: сохраняет как выбор пользователя (приоритет выше кэша). */
export async function applyLyricsCandidate(trackId: number, key: string): Promise<LyricsResult> {
  const mem = candidateMemory.get(String(trackId));
  const hit = mem?.items.find((r) => candKey(r.item) === key);
  if (!hit) throw new Error("Кандидат устарел — откройте список заново");
  const durationSec = Math.max(1, mem?.durationSec || Math.round(hit.item.duration ?? 0) || 0);
  const result = toResultFromItem(hit.item, durationSec, hit.cover, hit.src) ?? emptyResult();
  if (result.kind === "none") throw new Error("У этой записи нет текста");

  const picks = loadPicks();
  picks[String(trackId)] = { at: Date.now(), result: pickFrom(result) };
  writeJson("lyricsPicks", picks);
  return { ...result, source: "pick" };
}

/** Пользователь пометил: у трека нет текста в базе. */
export function markNoLyrics(trackId: number): LyricsResult {
  const picks = loadPicks();
  picks[String(trackId)] = { at: Date.now(), noLyrics: true };
  writeJson("lyricsPicks", picks);
  return { ...emptyResult(), source: "pick" };
}

/** Снимает выбор/пометку пользователя и сбрасывает кэш трека, чтобы поиск прошёл заново. */
export function clearLyricsPick(trackId: number): void {
  const picks = loadPicks();
  delete picks[String(trackId)];
  writeJson("lyricsPicks", picks);
  const cache = loadCache();
  delete cache[String(trackId)];
  writeJson("lyricsCache", cache);
}

function customToResult(text: string, title?: string, artist?: string): LyricsResult {
  const TIME_TAG_TEST = /\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/;
  if (TIME_TAG_TEST.test(text)) {
    const lines = parseLrc(text);
    if (lines.length) return { kind: "synced", lines, plain: text, source: "custom", title: title ?? null, artist: artist ?? null };
  }
  const plain = text.trim();
  if (!plain) return emptyResult();
  return { kind: "plain", lines: plainToLines(plain), plain, source: "custom", title: title ?? null, artist: artist ?? null };
}

/** Сохраняет пользовательский текст/LRC (в приоритете над LRCLIB). */
export async function saveCustomLyrics(trackId: number, text: string, title?: string, artist?: string): Promise<LyricsResult> {
  const all = readJson<Record<string, { text: string; title?: string; artist?: string }>>("customLyrics", {});
  const trimmed = text.trim();
  if (trimmed) {
    all[String(trackId)] = { text: trimmed, title, artist };
  } else {
    delete all[String(trackId)];
  }
  writeJson("customLyrics", all);
  return trimmed ? customToResult(trimmed, title, artist) : emptyResult();
}

/** Очистка кэша текстов LRCLIB (свой текст и выбор пользователя не трогаются). */
export function clearLyricsCache(): void {
  writeJson("lyricsCache", {});
  console.log("[lyrics] кэш текстов очищен");
}

// ---------- поиск песни по строчке из текста ----------

const MIN_LINE_CHARS = 8;

/** Нормализация строки: сносим кавычки/пунктуацию по краям, сжимаем пробелы. */
function normalizeLine(raw: string): string {
  return raw
    .replace(/["«»'’`]+/g, " ")
    .replace(/[.,!?;:…]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Поиск песни по строчке из текста (LRCLIB /api/search?q=…).
 * Название трека и исполнитель берутся из найденной записи — дальше пользователь
 * запускает обычный поиск по ним на SoundCloud. Топ-10 кандидатов.
 */
export async function searchLyricsByLine(raw: string): Promise<LineSearchResult[]> {
  const line = normalizeLine(String(raw ?? ""));
  if (line.length < MIN_LINE_CHARS || line.split(" ").filter(Boolean).length < 2) return [];
  const url = `${LRCLIB_SEARCH}?q=${encodeURIComponent(line)}`;
  const found = await lrclibFetch(url);
  if (!found || !Array.isArray(found)) return [];
  const out: LineSearchResult[] = [];
  for (const t of found) {
    const title = (t.trackName ?? t.name ?? "").trim();
    const artist = (t.artistName ?? "").trim();
    if (!title || !artist) continue;
    // превью совпадения: до трёх непустых строк найденного текста
    const plainLines = (t.plainLyrics ?? "")
      .split(/\r?\n/)
      .map((s: string) => s.trim())
      .filter(Boolean)
      .slice(0, 3);
    out.push({
      title,
      artist,
      album: t.albumName ?? null,
      duration: t.duration ?? 0,
      synced: Boolean(t.syncedLyrics),
      preview: plainLines,
    });
    if (out.length >= 10) break;
  }
  return out;
}

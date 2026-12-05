// Чистая логика сопоставления трека с результатами LRCLIB (без Electron-импортов —
// легко тестируется отдельно). Здесь же самотесты: runLyricsSelfTests().
//
// Главная идея: НЕЛЬЗЯ принимать кандидата только потому, что подошла длительность
// (так текст «заебало» превратился в «Бесы»). Название песни — главный сигнал:
// кандидат с плохим названием не принимается никогда.

// ---------- нормализация ----------

/** Убирает эмодзи и прочие символы вне букв/цифр. */
const NON_LETTER = /[^\p{L}\p{N}]+/gu;

/** Нижний регистр, ё→е, без диакритики, без пунктуации/эмодзи, схлопнутые пробелы. */
export function normalizeText(input: string): string {
  const nfd = String(input ?? "").toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
  return nfd.replace(/ё/g, "е").replace(NON_LETTER, " ").replace(/\s{2,}/g, " ").trim();
}

const BRACKET_NOISE =
  /\b(prod|produced|production|official|officially|audio|video|visuali[sz]er|lyric|lyrics|remaster(?:ed)?|hd|hq|4k|explicit|clean|slowed|reverb|sped up|speed up|nightcore|radio edit|mix|edit|ver|version|instrumental|karaoke|acoustic|live|demo|out now|free download|download|snip|snippet|teaser|trailer|preview|full|bonus|deluxe|remix|rework|bootleg|extended|vip|flip|orig|original|boosted)\b/i;

const FEAT = /\b(feat\.?|ft\.?|featuring|vs\.?|x)\b/i;
const EMOJI = /[\u{1F000}-\u{1FAFF}\u{1F900}-\u{1F9FF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}\u{20E3}]/gu;

function stripEmoji(s: string): string {
  return s.replace(EMOJI, " ").replace(/\u00a0/g, " ");
}

function collapse(s: string): string {
  return s
    .replace(/\(\s*\)/g, " ")
    .replace(/\[\s*\]/g, " ")
    .replace(/\{\s*\}/g, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,;!?:])/g, "$1")
    .replace(/^[\s\-–—_|:,.]+|[\s\-–—_|:,.]+$/g, "")
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, "")
    .trim();
}

/** Убирает из названия шум: (prod. ...), [Official ...], feat./ft., эмодзи, вложенные скобки. */
export function cleanTitle(input: string): string {
  let t = stripEmoji(input);
  for (let i = 0; i < 3; i++) {
    const before = t;
    t = t.replace(/\(([^()]*)\)/gi, (all, inner: string) => (BRACKET_NOISE.test(inner) || FEAT.test(inner) ? " " : all));
    t = t.replace(/\[([^\[\]]*)\]/gi, (all, inner: string) => (BRACKET_NOISE.test(inner) || FEAT.test(inner) ? " " : all));
    if (t === before) break;
  }
  t = t.replace(/\s*\b(feat\.?|ft\.?|featuring)\b\s*[^()\[\]]*/gi, " ");
  t = t.replace(/\s*\b(prod\.?|produced by)\b\s*[^()\[\]]*/gi, " ");
  t = collapse(t);
  if (!t) t = collapse(stripEmoji(input).replace(/[()\[\]]/g, " "));
  return t;
}

export interface ParsedTitle {
  artist: string | null;
  title: string;
}

/** "Артист - Трек" -> {artist, title}; иначе {artist: null, title}. */
export function splitArtistTitle(raw: string): ParsedTitle {
  const t = stripEmoji(raw);
  const parts = t.split(/\s+[-–—|]\s+/).filter(Boolean);
  if (parts.length === 2) {
    const [a, b] = [collapse(parts[0]), collapse(parts[1])];
    if (a && b && a.length <= 48) return { artist: cleanTitle(a), title: cleanTitle(b) };
  }
  return { artist: null, title: cleanTitle(t) };
}

// ---------- транслитерация ----------

// LRCLIB и Genius часто хранят русские песни в латинице («Kino», «Gruppa krovi»),
// а SoundCloud даёт кириллицу. Левенштейн между алфавитами даёт ноль, поэтому
// сравнения названий/артистов идут в «латинском пространстве».
const CYR_TO_LAT: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z",
  и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r",
  с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sch",
  ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
};

const CYR_RE = /[а-яё]/gi;

/** Есть ли кириллица в строке. */
export function hasCyrillic(input: string): boolean {
  return /[а-яё]/i.test(String(input ?? ""));
}

/** Кириллица → латиница (по буквам, ь/ъ выбрасываются). Латиница/цифры не меняются. */
export function toLatin(input: string): string {
  return String(input ?? "").replace(CYR_RE, (ch) => {
    const lat = CYR_TO_LAT[ch.toLowerCase()] ?? "";
    if (!lat) return "";
    // сохранить регистр для читаемых запросов: «Некий» → «Nekiy»
    return ch === ch.toLowerCase() ? lat : lat.charAt(0).toUpperCase() + lat.slice(1);
  });
}

// ---------- похожесть строк ----------

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = new Array<number>(b.length + 1);
  let cur = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= b.length; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, cur] = [cur, prev];
  }
  return prev[b.length];
}

function jaccard(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const setB = new Set(b);
  let inter = 0;
  const seenA = new Set<string>();
  for (const t of a) {
    if (seenA.has(t)) continue;
    seenA.add(t);
    if (setB.has(t)) inter += 1;
  }
  const union = new Set([...a, ...b]).size;
  return union ? inter / union : 0;
}

/**
 * Похожесть названий 0..1: максимум из дистанции Левенштейна, Jaccard по токенам
 * и полного вхождения одного названия в другое (только если короче ≥ 4 символов).
 * Короткие названия (≤ 5 символов после нормализации) принимаются только при
 * точном совпадении — иначе «Бесы» легко бы совпали с «Мои бесы».
 */
export function titleSim(a: string, b: string): number {
  // сравнение в латинском пространстве: кириллица транслитерируется, поэтому
  // «Всех убило солью» совпадает с «Vseh ubilo solyu» из LRCLIB
  const na = normalizeText(toLatin(cleanTitle(a)));
  const nb = normalizeText(toLatin(cleanTitle(b)));
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.length <= 5 || nb.length <= 5) return 0;
  const lev = 1 - levenshtein(na, nb) / Math.max(na.length, nb.length);
  const jac = jaccard(na.split(" "), nb.split(" "));
  let contain = 0;
  const [short, long] = na.length <= nb.length ? [na, nb] : [nb, na];
  if (short.length >= 4 && long.includes(short)) contain = Math.min(0.95, short.length / long.length);
  return Math.max(lev, jac, contain);
}

/** Похожесть исполнителей 0..1 (вхождения и перестановки токенов тоже считаются). */
export function artistSim(a: string, b: string): number {
  const na = normalizeText(toLatin(a));
  const nb = normalizeText(toLatin(b));
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const lev = 1 - levenshtein(na, nb) / Math.max(na.length, nb.length);
  const contain = na.includes(nb) || nb.includes(na) ? Math.min(na.length, nb.length) / Math.max(na.length, nb.length) : 0;
  return Math.max(lev, contain, jaccard(na.split(" "), nb.split(" ")));
}

/**
 * Похожесть длительности 0..1. relaxed (каверы): допуск ±30% и неизвестная
 * длительность не наказываются сильно — длительность никогда не спасает плохое название.
 */
export function durationScore(itemDur: number | null | undefined, durSec: number, relaxed = false): number {
  if (!itemDur || !durSec) return 0.5;
  const diff = Math.abs(itemDur - durSec);
  if (relaxed) {
    if (diff <= Math.max(8, durSec * 0.3)) return 0.8;
    if (diff <= durSec * 0.45) return 0.5;
    return 0.15;
  }
  if (diff <= 3) return 1;
  if (diff <= 5) return 0.85;
  if (diff <= durSec * 0.1 + 4) return 0.6;
  if (diff <= 20) return 0.3;
  return 0.05;
}

// ---------- каверы ----------

const COVER_INNER = /(cover|кавер|tribute|в исполнении)/i;
// ВАЖНО: \b в JS не дружит с кириллицей (ё/к — не \w), поэтому для русских маркеров
// границы не используем, а для латинских берём \b, чтобы не ловить слово "discover"
const COVER_TITLE = /(\b(?:cover|covers|covered|tribute)\b)|кавер|в исполнении/i;

export interface CoverInfo {
  isCover: boolean;
  /** название без маркеров кавера */
  title: string;
  /** подсказка об исполнителе оригинала ("кавер на X", "Оригинал - X (cover)") */
  artistHint: string | null;
}

/** Определяет кавер по названию/описанию и достаёт название оригинальной песни. */
export function detectCover(rawTitle: string, description?: string | null): CoverInfo {
  const descHit = Boolean(description && COVER_INNER.test(description) && description.length < 800);
  const isCover = COVER_TITLE.test(rawTitle) || descHit;
  if (!isCover) return { isCover: false, title: rawTitle, artistHint: null };

  let t = stripEmoji(rawTitle);
  let artistHint: string | null = null;

  // "(cover)", "[кавер]", "(кавер на X)", "(tribute to X)" — маркер в скобках
  t = t.replace(/\(([^()]*)\)/gi, (all, inner: string) => {
    if (!COVER_INNER.test(inner)) return all;
    const m =
      inner.match(/(?:tribute\s+to|кавер\w*\s+на|cover\s+of|оригинал[а-я]*\s*[-–—]?)\s*(.{2,})$/i) ??
      null;
    if (m) artistHint = collapse(m[1]);
    return " ";
  });
  t = t.replace(/\[([^\[\]]*)\]/gi, (all, inner: string) => (COVER_INNER.test(inner) ? " " : all));

  // "cover by X" / "в исполнении X" — X каверщик, выбрасываем
  t = t.replace(/\bcover\s+by\s+[^,(\[]+/gi, " ");
  t = t.replace(/в исполнении\s+[^,(\[]+/gi, " ");
  // "кавер на X" — X исполнитель оригинала
  t = t.replace(/кавер\S*\s+на\s+([^,(\[]+)/gi, (_all, x: string) => {
    artistHint = artistHint ?? collapse(x);
    return " ";
  });

  // "Оригинал - Исполнитель оригинала (cover)" → правая часть подсказывает артиста
  const parts = t.split(/\s+[-–—|]\s+/).filter(Boolean);
  if (parts.length === 2 && !artistHint) artistHint = collapse(parts[1]) || null;

  t = t.replace(COVER_TITLE, " ");
  return { isCover: true, title: collapse(t) || collapse(stripEmoji(rawTitle).replace(/[()\[\]]/g, " ")), artistHint };
}

// ---------- оценка кандидата ----------

/** Порог похожести названия: ниже — кандидат отбрасывается, даже если длительность идеальна. */
export const TITLE_GATE = 0.72;
/** Итоговый порог: ниже — считаем, что текст не нашёлся. */
export const ACCEPT_SCORE = 0.6;

export interface CandidateCtx {
  /** исходное название трека SoundCloud */
  title: string;
  /** имя канала / артист из названия (может быть пустым) */
  artist: string;
  durationSec: number;
  isCover: boolean;
}

export interface CandidateScore {
  titleSim: number;
  artistSim: number;
  duration: number;
  synced: boolean;
  score: number;
  /** прошёл ли кандидат правила допуска */
  pass: boolean;
}

/** Убирает из НАЗВАНИЯ упоминание артиста записи вместе со соседями по перечислению
 *  («dabbackwood, volhey» целиком), сохраняя дефисы структуры «Артист - Трек».
 *  SoundCloud кладёт имена артистов в название — из-за этого чужая песня того же
 *  артиста «совпадает» по названию. */
function stripArtistFromTitle(title: string, artist: string): string {
  const nA = normalizeText(artist);
  if (!nA || nA.length < 3) return title;
  const words = nA.split(" ").filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const artistRe = words.join("[^0-9A-Za-zА-Яа-яЁё\\u0400-\\u04FF]*");
  const token = "[\\p{L}\\p{N}][\\p{L}\\p{N}'’\\-.]*";
  // слева и справа от артиста забираем соседей через запятую (вторые артисты)
  const re = new RegExp(
    `(?:${token}[\\s,]+)*${artistRe}(?:[\\s,]+${token})*`,
    "iu",
  );
  return title
    .replace(re, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s\-–—|:,.]+|[\s\-–—|:,.]+$/g, "")
    .trim();
}

export interface ScorableItem {
  trackName?: string;
  name?: string;
  artistName?: string;
  duration?: number;
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
}

/** ts с вычуриванием артиста записи: SoundCloud кладёт имена артистов в название,
 *  поэтому «заебало - dabbackwood, volhey» против чужой «dabbackwood, volhey - кошмары»
 *  после удаления «dabbackwood, volhey» превращается в «заебало» против «кошмары». */
function bestTitleSimEx(a: string, b: string, bArtist: string): { ts: number; viaCross: boolean } {
  const aS = stripArtistFromTitle(a, bArtist);
  const bS = stripArtistFromTitle(b, bArtist);
  const plain = bestTitleSim(a, b);
  const stripped = bArtist && (aS !== a || bS !== b) ? bestTitleSim(aS, bS) : plain;
  return stripped.ts >= plain.ts ? stripped : plain;
}

/** Лучшее совпадение названий с учётом форматов «Артист - Трек» и «Трек - Артист».
 *  viaCross — совпадение через крестовую пару (название-часть одного ↔ артист-часть другого):
 *  принимается только при согласии артиста записи. */
function bestTitleSim(a: string, b: string): { ts: number; viaCross: boolean } {
  let ts = titleSim(a, b);
  let viaCross = false;
  const pa = splitArtistTitle(a);
  const pb = splitArtistTitle(b);
  const take = (v: number, cross: boolean) => {
    if (v > ts) {
      ts = v;
      viaCross = cross;
    }
  };
  if (pa.artist) {
    take(titleSim(pa.title, b), false);
    take(titleSim(pa.artist, b), false);
  }
  if (pb.artist) {
    take(titleSim(a, pb.title), false);
    take(titleSim(a, pb.artist), false);
  }
  if (pa.artist && pb.artist) {
    take(titleSim(pa.title, pb.title), false);
    // крестовые пары для разных порядков «Артист - Трек»; артист↔артист не сравниваем:
    // у двух разных песен одного артиста совпадает именно артист-часть
    take(titleSim(pa.title, pb.artist), true);
    take(titleSim(pa.artist, pb.title), true);
  }
  return { ts, viaCross };
}

export function scoreCandidate(item: ScorableItem, ctx: CandidateCtx): CandidateScore {
  const itemTitle = item.trackName ?? item.name ?? "";
  const { ts, viaCross } = bestTitleSimEx(ctx.title, itemTitle, item.artistName ?? "");
  const as = ctx.artist && item.artistName ? artistSim(ctx.artist, item.artistName) : 0;
  const ds = durationScore(item.duration, ctx.durationSec, ctx.isCover);
  const synced = Boolean(item.syncedLyrics);
  let score: number;
  if (ctx.isCover) {
    // у кавера автор неважен: ищем оригинал только по названию, длительность не обязательна
    score = 0.7 * ts + 0.2 * ds + 0.1 * (synced ? 1 : 0);
  } else {
    score = 0.55 * ts + 0.25 * ds + 0.12 * as + 0.08 * (synced ? 1 : 0);
  }
  let pass = ts >= TITLE_GATE && score >= ACCEPT_SCORE;
  // крестовое совпадение принимается только при согласии артиста записи:
  // длительность никогда не спасает, а крест — самая двусмысленная пара,
  // именно через неё пролезал чужой текст («кошмары» вместо «заебало»)
  if (!ctx.isCover && pass && viaCross && as < 0.4) pass = false;
  return { titleSim: ts, artistSim: ctx.isCover ? 0 : as, duration: ds, synced, score, pass };
}

// ---------- самотесты ----------

/** Запускается вручную (в dev-режиме при старте main): список «✓/✗ описание». */
export function runLyricsSelfTests(): string[] {
  const out: string[] = [];
  const check = (ok: boolean, label: string) => out.push(`${ok ? "✓" : "✗ FAIL"} ${label}`);

  check(normalizeText("ЗаёБало!!!") === "заебало", `normalizeText: "${normalizeText("ЗаёБало!!!")}"`);
  check(normalizeText("Émile — Née") === "emile nee", `normalizeText диакритика: "${normalizeText("Émile — Née")}"`);
  check(cleanTitle("Песня (prod. by beatmaker)") === "Песня", `cleanTitle prod: "${cleanTitle("Песня (prod. by beatmaker)")}"`);
  check(cleanTitle("Песня (Official Audio)") === "Песня", `cleanTitle official: "${cleanTitle("Песня (Official Audio)")}"`);
  check(cleanTitle("Песня feat. Кто-то") === "Песня", `cleanTitle feat: "${cleanTitle("Песня feat. Кто-то")}"`);

  // главный кейс: «заебало» не должно иметь ничего общего с «Бесы»
  const wrong = titleSim("заебало", "Бесы");
  check(wrong < 0.2, `titleSim(заебало, Бесы) = ${wrong.toFixed(2)} — почти 0`);
  check(titleSim("заебало", "Заебало") === 1, `titleSim(заебало, Заебало) = 1`);
  check(titleSim("Пожалуйста, только не домой", "пожалуйста только не домой") === 1, "titleSim с пунктуацией = 1");
  // короткие названия — только точное совпадение
  check(titleSim("Бесы", "Мои бесы") === 0, `titleSim(Бесы, Мои бесы) = 0 (короткое название)`);
  // вхождение: длинное название содержит короткое
  check(titleSim("заебало", "заебало 2") >= 0.72, `titleSim(заебало, заебало 2) вхождение`);
  // кандидат с идеальной длительностью, но чужим названием — не принимается
  const bad = scoreCandidate(
    { trackName: "Бесы", artistName: "dskml", duration: 92, syncedLyrics: "[00:01.00] x" },
    { title: "заебало - dabbackwood, volhey", artist: "dskml", durationSec: 92, isCover: false },
  );
  check(!bad.pass, `чужой текст не проходит (score=${bad.score.toFixed(2)}, titleSim=${bad.titleSim.toFixed(2)})`);
  // регрессия: у другой песни ТОГО ЖЕ артиста совпадает артист-часть, но не название — не принимать
  const sameArtist = scoreCandidate(
    { trackName: "dabbackwood, volhey - кошмары", artistName: "dabbackwood", duration: 150, syncedLyrics: "[00:01.00] x" },
    { title: "заебало - dabbackwood, volhey", artist: "dskml", durationSec: 92, isCover: false },
  );
  check(
    !sameArtist.pass,
    `другая песня того же артиста не проходит (score=${sameArtist.score.toFixed(2)}, titleSim=${sameArtist.titleSim.toFixed(2)})`,
  );
  // верный кандидат с тем же названием и длительностью ±2с — принимается
  const good = scoreCandidate(
    { trackName: "Заебало", artistName: "dskml", duration: 92, syncedLyrics: "[00:01.00] x" },
    { title: "заебало - dabbackwood, volhey", artist: "dskml", durationSec: 92, isCover: false },
  );
  check(good.pass, `правильный кандидат проходит (score=${good.score.toFixed(2)}, titleSim=${good.titleSim.toFixed(2)})`);
  // длительность не спасает кандидата с плохим названием
  const durOnly = scoreCandidate(
    { trackName: "Совсем другое", artistName: "dskml", duration: 92 },
    { title: "заебало", artist: "dskml", durationSec: 92, isCover: false },
  );
  check(!durOnly.pass, `длительность не спасает (score=${durOnly.score.toFixed(2)})`);

  // кросс-скрипт: русский текст находит латинскую запись в LRCLIB (транслит)
  check(titleSim("Всех убило солью", "Vseh ubilo solyu") >= 0.95, `titleSim транслит: ${titleSim("Всех убило солью", "Vseh ubilo solyu").toFixed(2)}`);
  check(titleSim("Некий Парень", "Nekiy Paren") >= 0.9, `titleSim артист-транслит: ${titleSim("Некий Парень", "Nekiy Paren").toFixed(2)}`);
  check(artistSim("Некий Парень", "Nekiy Paren") >= 0.9, `artistSim транслит: ${artistSim("Некий Парень", "Nekiy Paren").toFixed(2)}`);
  check(artistSim("некий парень", "Некий Парень") === 1, "artistSim регистр/алфавит не важны");

  const cov = detectCover("Кукушка - Виктор Цой (cover by Кто-то)");
  check(cov.isCover, `detectCover: "(cover by …)" распознан`);
  check(cov.title.includes("Кукушка") && !/cover/i.test(cov.title), `оригинал извлечён: "${cov.title}"`);
  const cov2 = detectCover("Птица (кавер на ДДТ)");
  check(cov2.isCover && cov2.artistHint === "ДДТ", `detectCover: "кавер на X" → hint="${cov2.artistHint}"`);
  return out;
}

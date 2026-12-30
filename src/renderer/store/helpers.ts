// Общие помощники стора: persist настроек, переключение трека, скробблинг,
// Telegram, палитра, дозагрузка заглушек, санитизация текстов из кэша.
// Хранит ссылку на стор через bindStore() — без циклических импортов:
// helpers знает только типы (types.ts), store/index вызывает bindStore(useApp).
import type { StoreApi, UseBoundStore } from "zustand";
import { engine } from "../audio/engine";
import { api } from "../api";
import { paletteFor } from "../lib/palette";
import type { AppStore } from "./types";
import type { LyricsResult, LyricsLine, LyricsWord, ScTrack, TrackPalette, Settings } from "../../shared/types";

type AppStoreHook = UseBoundStore<StoreApi<AppStore>>;

let storeRef: AppStoreHook | null = null;

/** Вызывается один раз из store/index.ts сразу после создания стора. */
export function bindStore(store: AppStoreHook): void {
  storeRef = store;
}

function app(): AppStoreHook {
  if (!storeRef) throw new Error("store ещё не создан");
  return storeRef;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let scrobbleTimer: ReturnType<typeof setTimeout> | null = null;
let scrobbleStartEpoch = 0;
let prefetchLyricsTimer: ReturnType<typeof setTimeout> | null = null;
let hydratingStubs = false;
let sleepFade: number | null = null;

/** Признак трека-заглушки: есть только id, метаданных нет. */
export function isStubTrack(t: ScTrack | null | undefined): boolean {
  if (!t) return false;
  return (
    !t.permalink_url ||
    !t.user?.id ||
    !t.title ||
    t.title === "Без названия" ||
    t.user?.username === "Неизвестный исполнитель"
  );
}

/** Локальная история поверх серверной, без дублей по id. */
export function mergeHistory(local: ScTrack[], server: ScTrack[]): ScTrack[] {
  const seen = new Set<number>();
  const out: ScTrack[] = [];
  for (const t of [...local, ...server]) {
    if (!t || seen.has(t.id)) continue;
    seen.add(t.id);
    out.push(t);
  }
  return out.slice(0, 60);
}

export function pickRandom(length: number, notIndex: number): number {
  let i = Math.floor(Math.random() * length);
  if (i === notIndex) i = (i + 1) % length;
  return i;
}

export function extractItems(r: { type: string; tracks?: unknown[]; playlists?: unknown[]; users?: unknown[] }): unknown[] {
  return r.type==="playlists"?r.playlists??[]:r.type==="users"?r.users??[]:r.tracks??[];
}

/**
 * Санитизация результата текстов: данные приходят из кэша на диске и от API —
 * кривой объект (не-массив lines, слова без таймингов) раньше мог уронить рендер
 * до белого экрана. Теперь кривые записи отбрасываются на границе стора.
 */
function sanitizeWords(words: unknown, lineTime: number): LyricsWord[] {
  if (!Array.isArray(words)) return [];
  const out: LyricsWord[] = [];
  for (const w of words) {
    if (!w || typeof w !== "object") continue;
    const obj = w as Partial<LyricsWord>;
    const start = typeof obj.start === "number" && Number.isFinite(obj.start) ? obj.start : lineTime;
    const end = typeof obj.end === "number" && Number.isFinite(obj.end) && obj.end >= start ? obj.end : start + 0.3;
    const word = typeof obj.word === "string" ? obj.word : "";
    if (!word) continue;
    out.push({ word, start, end });
  }
  return out;
}

export function sanitizeLyrics(result: LyricsResult | null | undefined): LyricsResult {
  const empty: LyricsResult = { kind: "none", lines: [], plain: null, source: null, title: null, artist: null };
  if (!result || typeof result !== "object") return empty;
  const plain = typeof result.plain === "string" ? result.plain : null;
  if (result.kind === "none" || !Array.isArray(result.lines)) return { ...empty, plain };
  const lines: LyricsLine[] = [];
  for (const l of result.lines) {
    if (!l || typeof l !== "object") continue;
    const time = typeof l.time === "number" && Number.isFinite(l.time) ? l.time : 0;
    const text = typeof l.text === "string" ? l.text : "";
    if (!text) continue;
    lines.push({ time, text, words: sanitizeWords(l.words, time) });
  }
  if (!lines.length) return { ...empty, plain };
  if (result.kind!=="plain")lines.sort((a,b)=>a.time-b.time);
  return { ...result, lines };
}

// ---------- persist настроек ----------

function snapshot(): Settings {
    const s = app().getState();
    return {
      volume: s.volume,
      muted: s.muted,
      shuffle: s.shuffle,
      repeat: s.repeat,
      lastTrack: s.current,
      queue: s.queue,
      index: s.index,
      ui: s.ui,
      lyricOffsets: s.lyricOffsets,
      localHistory: s.localHistory,
      lastPos: Math.max(0, Math.floor(s.position || 0)),
    };
}

export function persistSettings(immediate=false): void {
  if (saveTimer) clearTimeout(saveTimer);
  const save=()=>{
    saveTimer=null;
    void api().saveSettings(snapshot()).catch(()=>app().getState().toast("Не удалось сохранить настройки на диске","error"));
  };
  if(immediate)save();
  else saveTimer=setTimeout(save,420);
}

// Only a closing renderer must wait for a reply. A pending timer would be
// discarded by Chromium when the user quits right after changing a preference.
function saveBeforeExit():void{
  const state=app().getState();
  if (!state.shown || (!saveTimer && !(state.current && state.ui.autoResume))) return;
  if(saveTimer)clearTimeout(saveTimer);
  saveTimer=null;
  api().flushSettings(snapshot());
}

// ---------- автовозобновление после перезапуска ----------

/** Позиция восстановленного трека, которую нужно применить при первом запуске. */
let pendingResumeSec = 0;
let posPersistTimer: ReturnType<typeof setInterval> | null = null;

/** Запомнить позицию из settings.json (вызывается из init, без автоплея). */
export function setPendingResume(sec: number): void {
  pendingResumeSec = Math.max(0, sec);
}

/** Забрать сохранённую позицию (одноразово) — применяется при первом запуске трека. */
export function consumePendingResume(): number {
  const sec = pendingResumeSec;
  pendingResumeSec = 0;
  return sec;
}

/** Запускает периодическое сохранение позиции (раз в 15с во время воспроизведения). */
export function startPosPersist(): void {
  if (posPersistTimer) return;
  window.addEventListener("beforeunload",saveBeforeExit);
  posPersistTimer = setInterval(() => {
    const s = app().getState();
    if (s.ui.autoResume && s.playing && s.current && !saveTimer) {
      api().savePosition(s.current.id, Math.max(0, Math.floor(s.position || 0)));
    }
  }, 15000);
}

// ---------- интеграции ----------

/** Last.fm: now playing сразу + скроббл после половины трека (правило Last.fm). */
export function notifyLastfm(track: ScTrack): void {
  if (scrobbleTimer) clearTimeout(scrobbleTimer);
  scrobbleTimer = null;
  const artist = track.user?.username || "Unknown artist";
  const payload = {
    artist,
    track: track.title,
    durationSec: track.duration / 1000,
    startedAt: scrobbleStartEpoch,
  };
  void api().lastfmNow(payload).catch(() => undefined);
  const afterSec = Math.min(Math.max(track.duration / 2000, 15), 240);
  if (track.duration > 10000) {
    scrobbleTimer = setTimeout(() => {
      scrobbleTimer = null;
      void api().lastfmScrobble({ ...payload, startedAt: scrobbleStartEpoch }).catch(() => undefined);
    }, afterSec * 1000);
  }
}

/** Автоотправка «Сейчас слушаю» в Telegram (карточка-цитата, если есть текст и обложка). */
export function notifyTelegram(track: ScTrack): void {
  const st = app().getState();
  if (!st.ui.telegramAuto) return;
  const send = (imageDataUrl: string | null) =>
    void api()
      .telegramSend(
        {
          title: track.title,
          permalink_url: track.permalink_url,
          username: track.user?.username ?? "",
          artwork_url: track.artwork_url,
        },
        imageDataUrl,
      )
      .then((res) => {
        if (!res.ok) st.toast(`Telegram: ${res.error ?? "не отправлено"}`, "error");
      })
      .catch(() => undefined);
  const quote = (lyrics: LyricsResult | null): string =>
    lyrics && lyrics.kind !== "none" && lyrics.lines.length ? (lyrics.lines.find((l) => l.text)?.text ?? "") : "";
  const buildAndSend = (q: string): void => {
    void import("../lib/quoteCard")
      .then(({ makeQuoteCard }) => makeQuoteCard(track, q, app().getState().palette))
      .then((card) => send(card))
      .catch(() => send(null));
  };
  // switchTo обнуляет lyrics ДО запроса текста, поэтому на момент смены трека
  // цитаты ещё нет. Ждём загрузку текста до 15с: карточка уйдёт с цитатой;
  // если текст не нашёлся — отправляем без неё (не блокируя «Сейчас слушаю»).
  const startedAt = Date.now();
  const trySend = (): void => {
    const cur = app().getState();
    if (cur.current?.id !== track.id) return; // трек уже сменился — не спамим
    const q = quote(cur.lyrics);
    if (q) {
      buildAndSend(q);
      return;
    }
    if (cur.lyricsLoading && Date.now() - startedAt < 15000) {
      setTimeout(trySend, 1200);
      return;
    }
    buildAndSend("");
  };
  trySend();
}

/** Палитра + свечение для играющего трека. known — уже готовая палитра (смена режима цветов). */
export async function applyPalette(track: ScTrack, known?: TrackPalette): Promise<void> {
  const st = app().getState();
  const palette = known ?? (await paletteFor(track.artwork_url));
  // «выключено» — фирменный красный везде; «полноэкранный и главная» — обложечные
  // цвета только там (фон фирменный); «везде» — и в фоне тоже
  const glow = st.ui.colorMode === "everywhere" ? palette.glow : "rgb(120, 6, 16)";
  if (app().getState().current?.id === track.id) app().setState({ palette, glow });
}

// ---------- переключение трека ----------

/**
 * Единая точка переключения трека: выставляет очередь/индекс, подставляет
 * сохранённый посдвиг текста, запускает поток, текст, свечение и предзагрузку следующего.
 * Плюс пишет трек в локальную историю прослушиваний.
 */
export function switchTo(track: ScTrack, index: number, queue: ScTrack[]): void {
  const st = app().getState();
  const offset = st.lyricOffsets[String(track.id)] ?? 0;
  // локальная история: без дублей, максимум 50 записей (SoundCloud не пишет
  // прослушивания из сторонних клиентов, поэтому ведём свою)
  const localHistory = [track, ...st.localHistory.filter((t) => t.id !== track.id)].slice(0, 50);
  app().setState({
    queue,
    index,
    current: track,
    lyrics: null,
    lyricsOffset: offset,
    related: [],
    relatedFor: null,
    localHistory,
    history: mergeHistory(localHistory, st.history),
    position: 0,
    duration: track.duration / 1000,
  });
  // новый трек — сохранённая позиция прошлой сессии больше не актуальна
  pendingResumeSec = 0;
  persistSettings();
  void engine.play(track);
  void app().getState().loadLyrics(track);
  void applyPalette(track);
  schedulePrefetch(queue, index);
  // интеграции: Last.fm (now playing + скроббл) и автоотправка в Telegram
  scrobbleStartEpoch = Math.floor(Date.now() / 1000);
  notifyLastfm(track);
  notifyTelegram(track);
  // страховка: если где-то проскочила заглушка (старый кэш очереди, редкий источник) —
  // докачиваем полные метаданные, чтобы название/обложка появились сами
  if (isStubTrack(track) || queue.some(isStubTrack)) void hydrateStubs();
}

/**
 * Докачивает полные треки для всех заглушек в очереди и среди играющих
 * (одним пакетным запросом через IPC) и подставляет их на места.
 */
export async function hydrateStubs(): Promise<void> {
  if (hydratingStubs) return;
  hydratingStubs = true;
  try {
    const st = app().getState();
    const ids = [...new Set([st.current, ...st.queue])]
      .filter((t): t is ScTrack => Boolean(t) && isStubTrack(t))
      .map((t) => t.id)
      .filter((id) => Number.isFinite(id) && id > 0);
    if (!ids.length) return;
    const full = await api().hydrateTracks(ids);
    if (!full.length) return;
    const byId = new Map(full.map((t) => [t.id, t]));
    const patch = (t: ScTrack): ScTrack => byId.get(t.id) ?? t;
    const cur = app().getState();
    app().setState({
      queue: cur.queue.map(patch),
      current: cur.current ? patch(cur.current) : null,
    });
    persistSettings();
    const patched = app().getState().current;
    // подтянулись название/обложка — обновляем свечение и MediaSession
    if (patched && byId.has(patched.id)) {
      void applyPalette(patched);
      if (patched.artwork_url) {
        const artwork = patched.artwork_url.replace("-large.", "-t500x500.");
        if ("mediaSession" in navigator) {
          navigator.mediaSession.metadata = new MediaMetadata({
            title: patched.title,
            artist: patched.user?.username ?? "",
            album: "OneCloud music",
            artwork: [{ src: artwork, sizes: "500x500", type: "image/jpeg" }],
          });
        }
      }
    }
  } catch {
    // тихо: заглушки остаются с запасными названиями
  } finally {
    hydratingStubs = false;
  }
}

/** Предзагрузка следующего трека: поток — сразу, текст — чуть позже (кэш в main). */
export function schedulePrefetch(queue: ScTrack[], index: number): void {
  if (prefetchLyricsTimer) clearTimeout(prefetchLyricsTimer);
  if (app().getState().shuffle || app().getState().repeat === "one") return;
  const nextIndex = index + 1 < queue.length ? index + 1 : -1;
  if (nextIndex < 0) return;
  const next = queue[nextIndex];
  if (!next || next.id === app().getState().current?.id) return;
  void engine.prefetch(next);
  prefetchLyricsTimer = setTimeout(() => {
    prefetchLyricsTimer = null;
    void api()
      .getLyrics({
        trackId: next.id,
        username: next.user?.username ?? "",
        title: next.title,
        durationMs: next.duration,
      })
      .catch(() => undefined);
  }, 3000);
}

/** Таймер сна: плавно убирает громкость за 6 секунд и ставит паузу. */
export function fadeOutAndStop(): void {
  // window.setInterval — гарантированно DOM-тип (number), без неоднозначности
  // между lib.dom и @types/node в зависимости от цепочки импортов
  if (sleepFade != null) window.clearInterval(sleepFade);
  const startVol = app().getState().volume;
  const started = Date.now();
  sleepFade = window.setInterval(() => {
    const t = (Date.now() - started) / 6000;
    if (t >= 1) {
      window.clearInterval(sleepFade!);
      sleepFade = null;
      engine.pause();
      engine.setVolume(startVol);
      app().setState({ sleepMode: "off", playing: false });
      app().getState().toast("Таймер сна: воспроизведение остановлено");
      return;
    }
    engine.setVolume(Math.max(0, startVol * (1 - Math.min(1, t))));
  }, 200);
}

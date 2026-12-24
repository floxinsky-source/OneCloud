// Discord Rich Presence: сырой named pipe IPC (\\.\pipe\discord-ipc-N) без библиотек.
// Фрейм: little-endian u32 op + u32 len + JSON. Опкод 0 — handshake (client_id),
// опкод 1 — SET_ACTIVITY. Если Discord не запущен или pipe не найден — тихо ждём
// и переподключаемся с бэкоффом; включается в настройках (нужен Client ID приложения,
// созданного на discord.com/developers/applications).
import net from "node:net";
import type { ScTrack } from "../shared/types";

export interface DiscordPayload {
  title: string;
  artist: string;
  cover: string | null;
  /** длительность трека, сек */
  durationSec: number;
  /** позиция воспроизведения, сек */
  positionSec: number;
  playing: boolean;
  /** ссылка «Слушать в SoundCloud» (только https://soundcloud.com) */
  url: string | null;
}

const PIPES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `\\\\.\\pipe\\discord-ipc-${n}`);
const RECONNECT_MS = 15_000;
const APP_ID = "1585792360866910342";

let socket: net.Socket | null = null;
let connected = false;
let enabled = false;
let clientId = "";
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let buffer: Buffer<ArrayBufferLike> = Buffer.alloc(0);
let lastSent: string | null = null;
/** ключ последнего статуса (title|artist|playing) и время отправки — троттлинг по лимитам Discord */
let lastKey = "";
let lastSentAt = 0;
/** интервал обновления таймстампов играющего трека (лимит Discord: ~5 апдейтов / 20 с) */
const REFRESH_MS = 14_000;

function writeFrame(sock: net.Socket, op: number, payload: unknown): void {
  const json = Buffer.from(JSON.stringify(payload ?? null), "utf8");
  const head = Buffer.alloc(8);
  head.writeUInt32LE(op, 0);
  head.writeUInt32LE(json.length, 4);
  sock.write(Buffer.concat([head, json]));
}

function send(op: number, payload: unknown): boolean {
  if (!socket || !connected) return false;
  try {
    writeFrame(socket, op, payload);
    return true;
  } catch {
    return false;
  }
}

function scheduleReconnect(): void {
  if (!enabled || retryTimer) return;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    connect();
  }, RECONNECT_MS);
}

function cleanupSocket(): void {
  connected = false;
  lastSent = null;
  lastKey = "";
  lastSentAt = 0;
  if (socket) {
    try {
      socket.destroy();
    } catch {
      // уже мёртв
    }
  }
  socket = null;
}

function connect(): void {
  if (!enabled || !clientId) return;
  let pipeIndex = 0;
  const tryNext = (): void => {
    if (pipeIndex >= PIPES.length) {
      cleanupSocket();
      scheduleReconnect();
      return;
    }
    const path = PIPES[pipeIndex++];
    const sock = net.connect(path, () => {
      socket = sock;
      connected = true;
      // handshake: nonce обязателен, но Discord принимает и фиксированный
      writeFrame(sock, 0, { v: 1, client_id: clientId, nonce: cryptoNonce() });
    });
    sock.on("data", (chunk: Buffer) => {
      buffer = buffer.length ? Buffer.concat([buffer, chunk]) : chunk;
      // разбираем накопленный буфер на фреймы
      while (buffer.length >= 8) {
        const len = buffer.readUInt32LE(4);
        if (buffer.length < 8 + len) break;
        buffer = buffer.subarray(8 + len);
      }
    });
    sock.on("error", () => {
      //pipe занят/не тот — пробуем следующий
      if (socket === sock) {
        cleanupSocket();
        tryNext();
      } else {
        try {
          sock.destroy();
        } catch {
          // не важно
        }
      }
    });
    sock.on("close", () => {
      if (socket === sock) {
        cleanupSocket();
        scheduleReconnect();
      }
    });
  };
  tryNext();
}

function cryptoNonce(): string {
  return `${Date.now().toString(16)}-${Math.floor(Math.random() * 1e8).toString(16)}`;
}

/** Валидный URL для кнопки: только https и только soundcloud.com (анти-инъекция). */
function safeUrl(url: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && /(^|\.)soundcloud\.com$/.test(u.hostname) ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Обновляет статус Discord (троттлинг: тот же трек/пауза не спамят pipe). */
export function setActivity(p: DiscordPayload | null): void {
  if (!enabled || !connected) return;
  let activity: Record<string, unknown> | null;
  if (!p) {
    activity = null;
  } else {
    const startSec = Math.max(0, Math.floor(p.positionSec));
    const timestamps =
      p.playing && p.durationSec > 0
        ? { start: Date.now() - startSec * 1000, end: Date.now() + (p.durationSec - startSec) * 1000 }
        : null;
    const assets = p.cover && /^https:\/\//.test(p.cover) ? { large_image: p.cover, large_text: p.title } : undefined;
    const url = safeUrl(p.url);
    activity = {
      state: p.playing ? p.artist : `Пауза · ${p.artist}`,
      details: p.title,
      ...(timestamps ? { timestamps } : {}),
      ...(assets ? { assets } : {}),
      ...(url ? { buttons: [{ label: "Слушать в SoundCloud", url }] } : {}),
      type: 2,
      instance: false,
    };
  }
  const key = p ? `${p.title}|${p.artist}|${p.playing ? "1" : "0"}` : "";
  const now = Date.now();
  // тот же статус играющего трека обновляем не чаще REFRESH_MS (нужно только для
  // свежих таймстампов); смена трека/пауза/очистка — отправляются сразу
  if (key && key === lastKey && p?.playing && now - lastSentAt < REFRESH_MS) return;
  const serialized = JSON.stringify(activity);
  if (serialized === lastSent && key === lastKey) return;
  if (send(1, { cmd: "SET_ACTIVITY", args: { pid: process.pid, activity }, nonce: cryptoNonce() })) {
    lastSent = serialized;
    lastKey = key;
    lastSentAt = now;
  }
}

/** Удобная обёртка из объекта трека. */
export function updateFromTrack(track: ScTrack | null, playing: boolean, positionSec: number): void {
  if (!track) {
    setActivity(null);
    return;
  }
  const cover = track.artwork_url?.replace("-large.", "-t500x500.") ?? null;
  const payload: DiscordPayload = {
    title: track.title,
    artist: track.user?.username ?? "SoundCloud",
    cover,
    durationSec: Math.round(track.duration / 1000),
    positionSec,
    playing,
    url: track.permalink_url ?? null,
  };
  setActivity(payload);
}

/** Применяет настройки (вызывается при сохранении настроек и на старте). */
export function applyDiscordSettings(opts: { on: boolean; clientId: string }): void {
  const wantOn = Boolean(opts.on);
  const nextId = opts.clientId.trim().length >= 16 ? opts.clientId.trim() : APP_ID;
  const idChanged = nextId !== clientId;
  clientId = nextId;
  if (wantOn === enabled && wantOn && !idChanged) return;
  if (!wantOn && enabled) {
    enabled = false;
    setActivity(null);
    cleanupSocket();
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    return;
  }
  if (wantOn && (!enabled || idChanged)) {
    enabled = true;
    cleanupSocket();
    connect();
  }
}

export function discordActive(): boolean {
  return enabled && connected;
}

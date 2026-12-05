// Last.fm скробблинг: чистый JS без нативных модулей.
// Поток: пользователь вводит свой бесплатный API key + secret -> открываем страницу
// авторизации Last.fm с обратным вызовом onecloud://auth/lastfm -> протокол ловим
// (open-url / second-instance) -> обмен token на session key с подписью md5.
// Скробблы: track.updateNowPlaying на старте и track.scrobble после половины трека.
import { app, shell } from "electron";
import crypto from "node:crypto";
import { readJson, writeJson } from "./store";
import type { LastfmStatus, ScrobblePayload } from "../shared/types";

/* eslint-disable @typescript-eslint/no-explicit-any */

const API_URL = "https://ws.audioscrobbler.com/2.0/";

interface IntegrationsStore {
  lastfm?: {
    apiKey: string;
    apiSecret: string;
    sessionKey: string;
    username: string;
  };
  telegram?: {
    botToken: string;
    chatId: string;
  };
}

function readStore(): IntegrationsStore {
  return readJson<IntegrationsStore>("integrations", {});
}

function updateStore(patch: Partial<IntegrationsStore>): void {
  writeJson("integrations", { ...readStore(), ...patch });
}

export function readTelegramConfig(): { botToken: string; chatId: string } {
  const t = readStore().telegram;
  return { botToken: t?.botToken ?? "", chatId: t?.chatId ?? "" };
}

export function saveTelegramConfig(botToken: string, chatId: string): void {
  updateStore({ telegram: { botToken: botToken.trim(), chatId: chatId.trim() } });
}

// ---------- ключи и сессия ----------

export function lastfmStatus(): LastfmStatus {
  const lf = readStore().lastfm;
  const hasKeys = Boolean(lf?.apiKey && lf?.apiSecret);
  return {
    connected: Boolean(lf?.sessionKey && hasKeys),
    username: lf?.username || null,
    hasKeys,
  };
}

export function saveKeys(apiKey: string, apiSecret: string): void {
  const prev = readStore().lastfm;
  updateStore({
    lastfm: {
      apiKey: apiKey.trim(),
      apiSecret: apiSecret.trim(),
      sessionKey: prev?.sessionKey ?? "",
      username: prev?.username ?? "",
    },
  });
}

export function disconnect(): LastfmStatus {
  const lf = readStore().lastfm;
  if (lf) updateStore({ lastfm: { apiKey: lf.apiKey, apiSecret: lf.apiSecret, sessionKey: "", username: "" } });
  return lastfmStatus();
}

/** Открывает страницу авторизации Last.fm (callback на наш протокол onecloud://). */
export async function connect(apiKey: string, apiSecret: string): Promise<LastfmStatus> {
  saveKeys(apiKey, apiSecret);
  const url = `https://www.last.fm/api/auth/?api_key=${encodeURIComponent(apiKey.trim())}&cb=${encodeURIComponent("onecloud://auth/lastfm")}`;
  await shell.openExternal(url);
  return lastfmStatus();
}

// ---------- протокол onecloud:// ----------

let pendingToken: string | null = null;

/** Регистрирует протокол; вызывается до app.whenReady. */
export function registerProtocol(): void {
  try {
    if (!app.isDefaultProtocolClient("onecloud")) {
      app.setAsDefaultProtocolClient("onecloud");
    }
  } catch (err) {
    console.log(`[lastfm] протокол onecloud:// не зарегистрирован: ${(err as Error).message}`);
  }
}

/** Разбор URL из Windows-argv (в ссылке может быть экранирование &). */
function extractUrl(args: string[]): string | null {
  for (const a of args) {
    if (a.startsWith("onecloud://")) return a;
    const m = /onecloud:\/\/[^"&]*&[^"&]*/.exec(a);
    if (m) return m[0];
  }
  return null;
}

/** Обработка onecloud://auth/lastfm?token=... из open-url или argv второго инстанса. */
export function handleAuthUrl(raw: string): void {
  try {
    const url = new URL(raw.replace(/\\/g, "/").replace(/\/\//, "://"));
    const token = url.searchParams.get("token");
    if (token) {
      pendingToken = token;
      void exchangeSession();
    }
  } catch (err) {
    console.log(`[lastfm] не разобрали ссылку авторизации: ${(err as Error).message}`);
  }
}

export function handleSecondInstance(args: string[]): void {
  const url = extractUrl(args);
  if (url) handleAuthUrl(url);
}

// ---------- подпись и запросы ----------

function sign(params: Record<string, string>, secret: string): string {
  const flat = Object.keys(params)
    .sort()
    .map((k) => `${k}${params[k]}`)
    .join("");
  return crypto.createHash("md5").update(flat + secret, "utf8").digest("hex");
}

async function postForm(params: Record<string, string>): Promise<any> {
  const body = new URLSearchParams(params);
  const res = await fetch(API_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    signal: AbortSignal.timeout(10000),
  });
  const data: any = await res.json().catch(() => null);
  if (data?.error !== undefined) {
    throw new Error(`Last.fm ${data.error}: ${data.message ?? "ошибка"}`);
  }
  if (!res.ok) throw new Error(`Last.fm HTTP ${res.status}`);
  return data;
}

/** Обмен token на session key (method=auth.getSession). */
async function exchangeSession(): Promise<void> {
  const lf = readStore().lastfm;
  const token = pendingToken;
  pendingToken = null;
  if (!lf?.apiKey || !lf?.apiSecret || !token) return;
  const params: Record<string, string> = {
    api_key: lf.apiKey,
    method: "auth.getSession",
    token,
  };
  params.api_sig = sign(params, lf.apiSecret);
  params.format = "json";
  try {
    const data = await postForm(params);
    const session = data?.session;
    if (session?.key) {
      updateStore({
        lastfm: { apiKey: lf.apiKey, apiSecret: lf.apiSecret, sessionKey: session.key, username: session.name ?? "" },
      });
      console.log(`[lastfm] сессия открыта: ${session.name}`);
    }
  } catch (err) {
    console.log(`[lastfm] обмен token не удался: ${(err as Error).message}`);
  }
}

/** Now playing — обновляем сразу при старте трека. Ошибки молча логируем. */
export async function nowPlaying(payload: ScrobblePayload): Promise<void> {
  const lf = readStore().lastfm;
  if (!lf?.sessionKey) return;
  const params: Record<string, string> = {
    api_key: lf.apiKey,
    artist: payload.artist,
    track: payload.track,
    method: "track.updateNowPlaying",
    sk: lf.sessionKey,
  };
  if (payload.album) params.album = payload.album;
  if (payload.durationSec && payload.durationSec > 5) params.duration = String(Math.round(payload.durationSec));
  params.api_sig = sign(params, lf.apiSecret);
  params.format = "json";
  try {
    await postForm(params);
  } catch (err) {
    console.log(`[lastfm] now playing не прошёл: ${(err as Error).message}`);
  }
}

/** Скроббл — после половины трека / 4 минут (правило Last.fm). */
export async function scrobble(payload: ScrobblePayload): Promise<void> {
  const lf = readStore().lastfm;
  if (!lf?.sessionKey) return;
  const params: Record<string, string> = {
    api_key: lf.apiKey,
    artist: payload.artist,
    track: payload.track,
    method: "track.scrobble",
    sk: lf.sessionKey,
    timestamp: String(payload.startedAt ?? Math.floor(Date.now() / 1000)),
  };
  if (payload.album) params.album = payload.album;
  if (payload.durationSec && payload.durationSec > 5) params.duration = String(Math.round(payload.durationSec));
  params.api_sig = sign(params, lf.apiSecret);
  params.format = "json";
  try {
    await postForm(params);
    console.log(`[lastfm] скроббл: ${payload.artist} — ${payload.track}`);
  } catch (err) {
    console.log(`[lastfm] скроббл не прошёл: ${(err as Error).message}`);
  }
}

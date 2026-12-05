// Подключение аккаунтов внешних сервисов и чтение их плейлистов для импорта.
// Музыка всегда играет через SoundCloud: треки из Spotify / Яндекс Музыки сопоставляются
// с SoundCloud (см. import.ts), а здесь мы только входим в аккаунт и достаём списки.
//  • Spotify — OAuth PKCE через loopback http://127.0.0.1:53682/callback; нужен свой
//    Client ID (бесплатно создаётся на developer.spotify.com).
//  • Яндекс Музыка — OAuth в окне входа Яндекса (токен приходит во фрагменте URL).
//  • YouTube / YouTube Music — публичные плейлисты по ссылке (см. import.ts), вход не нужен.
import { BrowserWindow } from "electron";
import crypto from "node:crypto";
import http from "node:http";
import { clearSecret, readSecret, writeSecret } from "./secrets";
import { readJson, writeJson } from "./store";
import * as auth from "./auth";
import { readProfile } from "./token";
import type { ImportTrackItem, ServiceId, ServicePlaylist, ServiceStatus } from "../shared/types";

interface Meta {
  spotifyClientId?: string;
  spotifyUser?: string;
  yandexUser?: string;
  yandexUid?: number;
}
const readMeta = (): Meta => readJson<Meta>("services", {});
const patchMeta = (p: Partial<Meta>): void => writeJson("services", { ...readMeta(), ...p });

const FETCH_TIMEOUT_MS = 15000;
const MAX_TRACKS = 600;

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...init, signal: ac.signal });
    if (res.status === 401) throw new Error("Сессия сервиса истекла — подключите аккаунт заново");
    if (res.status === 403) throw new Error("Сервис отказал в доступе (403) — проверьте права приложения");
    if (!res.ok) throw new Error(`Сервис ответил HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(t);
  }
}

// ======================================================================= статус

export function servicesStatus(): ServiceStatus[] {
  const m = readMeta();
  const sc = readProfile();
  return [
    { id: "soundcloud", connected: Boolean(sc), user: sc?.username },
    { id: "spotify", connected: Boolean(m.spotifyUser), user: m.spotifyUser, clientId: m.spotifyClientId },
    { id: "yandex", connected: Boolean(m.yandexUser), user: m.yandexUser },
    { id: "youtube", connected: false },
  ];
}

export async function connectService(
  id: ServiceId,
  opts: { clientId?: string } | undefined,
  parent?: BrowserWindow,
): Promise<ServiceStatus[]> {
  if (id === "soundcloud") await auth.login(parent);
  else if (id === "spotify") await connectSpotify(opts?.clientId ?? readMeta().spotifyClientId ?? "", parent);
  else if (id === "yandex") await connectYandex(parent);
  else throw new Error("YouTube подключается ссылкой на плейлист — вход не нужен");
  return servicesStatus();
}

export async function disconnectService(id: ServiceId): Promise<ServiceStatus[]> {
  if (id === "soundcloud") await auth.logout();
  else if (id === "spotify") {
    clearSecret("spotify");
    patchMeta({ spotifyUser: undefined });
  } else if (id === "yandex") {
    clearSecret("yandex");
    patchMeta({ yandexUser: undefined, yandexUid: undefined });
  }
  return servicesStatus();
}

export async function listPlaylists(id: ServiceId): Promise<ServicePlaylist[]> {
  if (id === "spotify") return spotifyPlaylists();
  if (id === "yandex") return yandexPlaylists();
  return [];
}

export async function playlistItems(id: ServiceId, playlistId: string): Promise<{ title: string; items: ImportTrackItem[] }> {
  if (id === "spotify") return spotifyItems(playlistId);
  if (id === "yandex") return yandexItems(playlistId);
  throw new Error("Для этого сервиса нет списка плейлистов");
}

// ======================================================================= Spotify

const SP_PORT = 53682;
export const SPOTIFY_REDIRECT = `http://127.0.0.1:${SP_PORT}/callback`;
const SP_SCOPES = "playlist-read-private playlist-read-collaborative user-library-read";

interface SpTokens {
  access: string;
  refresh: string;
  exp: number;
}

async function spTokenRequest(body: Record<string, string>): Promise<SpTokens> {
  const res = await fetchJson<{ access_token: string; refresh_token?: string; expires_in: number }>(
    "https://accounts.spotify.com/api/token",
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(body).toString(),
    },
  );
  return { access: res.access_token, refresh: res.refresh_token ?? body.refresh_token ?? "", exp: Date.now() + res.expires_in * 1000 };
}

async function spotifyToken(): Promise<string> {
  const raw = await readSecret("spotify");
  if (!raw) throw new Error("Spotify не подключён");
  let t = JSON.parse(raw) as SpTokens;
  if (t.exp - 60_000 < Date.now()) {
    const clientId = readMeta().spotifyClientId;
    if (!clientId || !t.refresh) throw new Error("Сессия Spotify истекла — подключите аккаунт заново");
    t = await spTokenRequest({ grant_type: "refresh_token", refresh_token: t.refresh, client_id: clientId });
    await writeSecret("spotify", JSON.stringify(t));
  }
  return t.access;
}

async function spGet<T>(pathOrUrl: string): Promise<T> {
  const token = await spotifyToken();
  const url = pathOrUrl.startsWith("http") ? pathOrUrl : `https://api.spotify.com/v1${pathOrUrl}`;
  return fetchJson<T>(url, { headers: { Authorization: `Bearer ${token}` } });
}

export async function connectSpotify(clientIdRaw: string, parent?: BrowserWindow): Promise<void> {
  const clientId = clientIdRaw.trim();
  if (!/^[0-9a-f]{32}$/i.test(clientId)) {
    throw new Error("Client ID Spotify — 32 символа (цифры и буквы a–f). Создайте приложение на developer.spotify.com");
  }
  const verifier = crypto.randomBytes(64).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  const state = crypto.randomBytes(16).toString("hex");
  const authUrl =
    "https://accounts.spotify.com/authorize?" +
    new URLSearchParams({
      client_id: clientId,
      response_type: "code",
      redirect_uri: SPOTIFY_REDIRECT,
      scope: SP_SCOPES,
      state,
      code_challenge_method: "S256",
      code_challenge: challenge,
    }).toString();

  const code = await new Promise<string>((resolve, reject) => {
    let win: BrowserWindow | null = null;
    let settled = false;
    const server = http.createServer((req, res) => {
      const u = new URL(req.url ?? "/", SPOTIFY_REDIRECT);
      if (u.pathname !== "/callback") {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(
        "<html><body style=\"background:#050505;color:#fff;font-family:sans-serif;text-align:center;padding-top:20vh\">Готово — вернитесь в OneCloud.</body></html>",
      );
      const err = u.searchParams.get("error");
      const c = u.searchParams.get("code");
      if (err) finish(new Error(err === "access_denied" ? "Вход отменён" : `Spotify: ${err}`));
      else if (!c || u.searchParams.get("state") !== state) finish(new Error("Ответ Spotify не прошёл проверку"));
      else finish(null, c);
    });
    const timer = setTimeout(() => finish(new Error("Время входа истекло")), 5 * 60 * 1000);
    function finish(err: Error | null, value?: string): void {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      server.close();
      if (win && !win.isDestroyed()) win.destroy();
      if (err) reject(err);
      else resolve(value ?? "");
    }
    server.on("error", () => finish(new Error(`Порт ${SP_PORT} занят — закройте программу, которая его использует`)));
    server.listen(SP_PORT, "127.0.0.1", () => {
      win = new BrowserWindow({
        width: 480,
        height: 760,
        title: "Вход в Spotify",
        backgroundColor: "#050505",
        autoHideMenuBar: true,
        parent,
        webPreferences: { partition: "persist:spotify", contextIsolation: true, nodeIntegration: false },
      });
      win.on("closed", () => finish(new Error("Вход отменён")));
      void win.loadURL(authUrl);
    });
  });

  const tokens = await spTokenRequest({
    grant_type: "authorization_code",
    code,
    redirect_uri: SPOTIFY_REDIRECT,
    client_id: clientId,
    code_verifier: verifier,
  });
  await writeSecret("spotify", JSON.stringify(tokens));
  patchMeta({ spotifyClientId: clientId });
  const me = await spGet<{ display_name?: string; id: string }>("/me");
  patchMeta({ spotifyUser: me.display_name || me.id });
}

async function spotifyPlaylists(): Promise<ServicePlaylist[]> {
  const out: ServicePlaylist[] = [];
  const liked = await spGet<{ total?: number }>("/me/tracks?limit=1").catch(() => ({ total: 0 }));
  out.push({ id: "liked", title: "Понравившиеся треки", count: liked.total ?? 0 });
  let url: string | null = "/me/playlists?limit=50";
  let guard = 0;
  while (url && guard++ < 10) {
    const page: { items?: { id: string; name: string; tracks?: { total?: number }; items?: { total?: number } }[]; next?: string | null } =
      await spGet(url);
    for (const p of page.items ?? []) {
      if (p?.id) out.push({ id: p.id, title: p.name || "Без названия", count: p.tracks?.total ?? p.items?.total ?? 0 });
    }
    url = page.next ?? null;
  }
  return out;
}

interface SpTrackObj {
  name?: string;
  type?: string;
  duration_ms?: number;
  artists?: { name?: string }[];
}

async function spotifyItems(id: string): Promise<{ title: string; items: ImportTrackItem[] }> {
  const items: ImportTrackItem[] = [];
  let title = "Понравившиеся треки (Spotify)";
  let url: string | null;
  if (id === "liked") url = "/me/tracks?limit=50";
  else {
    const info = await spGet<{ name?: string }>(`/playlists/${encodeURIComponent(id)}?fields=name`).catch(() => ({ name: "" }));
    title = info.name || "Плейлист Spotify";
    url = `/playlists/${encodeURIComponent(id)}/tracks?limit=100`;
  }
  let guard = 0;
  while (url && items.length < MAX_TRACKS && guard++ < 20) {
    const page: { items?: { track?: SpTrackObj | null; item?: SpTrackObj | null }[]; next?: string | null } = await spGet(url);
    for (const row of page.items ?? []) {
      const t = row.track ?? row.item;
      if (!t?.name || (t.type && t.type !== "track")) continue;
      items.push({
        artist: (t.artists ?? []).map((a) => a.name ?? "").filter(Boolean).join(", "),
        title: t.name,
        durationMs: t.duration_ms && t.duration_ms > 0 ? t.duration_ms : undefined,
      });
    }
    url = page.next ?? null;
  }
  if (!items.length) throw new Error("В этом плейлисте Spotify не нашлось треков");
  return { title, items };
}

// ======================================================================= Яндекс Музыка

// публичный client_id приложения Яндекс Музыки: токен выдаётся на странице входа Яндекса
const YM_CLIENT_ID = "23cabbbdc6cd418abb4b39c32c41195d";
const YM_HEADERS = { "X-Yandex-Music-Client": "YandexMusicAndroid/24023231", "User-Agent": "Yandex-Music-API" };

interface YmTrack {
  id?: string | number;
  title?: string;
  durationMs?: number;
  artists?: { name?: string }[];
}

async function ymGet<T>(path: string, init?: RequestInit): Promise<T> {
  const token = await readSecret("yandex");
  if (!token) throw new Error("Яндекс Музыка не подключена");
  const res = await fetchJson<{ result: T }>(`https://api.music.yandex.net${path}`, {
    ...init,
    headers: { ...YM_HEADERS, Authorization: `OAuth ${token}`, ...(init?.headers ?? {}) },
  });
  return res.result;
}

export async function connectYandex(parent?: BrowserWindow): Promise<void> {
  const token = await new Promise<string>((resolve, reject) => {
    let settled = false;
    const win = new BrowserWindow({
      width: 480,
      height: 720,
      title: "Вход в Яндекс",
      backgroundColor: "#050505",
      autoHideMenuBar: true,
      parent,
      webPreferences: { partition: "persist:yandex", contextIsolation: true, nodeIntegration: false },
    });
    const finish = (err: Error | null, value?: string): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!win.isDestroyed()) win.destroy();
      if (err) reject(err);
      else resolve(value ?? "");
    };
    const timer = setTimeout(() => finish(new Error("Время входа истекло")), 5 * 60 * 1000);
    const check = (url: string): void => {
      const m = url.match(/[#&?]access_token=([^&]+)/);
      if (m) finish(null, decodeURIComponent(m[1]));
    };
    win.webContents.on("will-redirect", (_e, url) => check(url));
    win.webContents.on("did-navigate", (_e, url) => check(url));
    win.webContents.on("did-navigate-in-page", (_e, url) => check(url));
    win.webContents.on("did-fail-load", (_e, code, _d, url, isMain) => {
      if (isMain && code !== -3 && !/access_token=/.test(url)) {
        finish(new Error("Яндекс недоступен из вашей сети или региона"));
      }
    });
    win.on("closed", () => finish(new Error("Вход отменён")));
    void win.loadURL(`https://oauth.yandex.ru/authorize?response_type=token&client_id=${YM_CLIENT_ID}`).catch(() => undefined);
  });
  await writeSecret("yandex", token);
  const st = await ymGet<{ account?: { uid?: number; login?: string; displayName?: string } }>("/account/status");
  if (!st.account?.uid) throw new Error("Яндекс не вернул данные аккаунта");
  patchMeta({ yandexUid: st.account.uid, yandexUser: st.account.displayName || st.account.login || String(st.account.uid) });
}

async function yandexPlaylists(): Promise<ServicePlaylist[]> {
  const uid = readMeta().yandexUid;
  if (!uid) throw new Error("Яндекс Музыка не подключена");
  const list = await ymGet<{ kind: number; title?: string; trackCount?: number }[]>(`/users/${uid}/playlists/list`);
  const out: ServicePlaylist[] = [{ id: "liked", title: "Мне нравится", count: 0 }];
  for (const p of list ?? []) out.push({ id: String(p.kind), title: p.title || "Без названия", count: p.trackCount ?? 0 });
  return out;
}

/** Плейлисты Яндекса часто отдают только id треков — дотягиваем названия пачками по 100. */
async function ymResolve(ids: string[]): Promise<YmTrack[]> {
  const out: YmTrack[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const res = await ymGet<YmTrack[]>("/tracks", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ "track-ids": chunk.join(",") }).toString(),
    });
    out.push(...(res ?? []));
  }
  return out;
}

async function yandexItems(id: string): Promise<{ title: string; items: ImportTrackItem[] }> {
  const uid = readMeta().yandexUid;
  if (!uid) throw new Error("Яндекс Музыка не подключена");
  let title = "Мне нравится (Яндекс)";
  let tracks: YmTrack[] = [];
  if (id === "liked") {
    const lib = await ymGet<{ library?: { tracks?: { id: string | number }[] } }>(`/users/${uid}/likes/tracks`);
    const ids = (lib.library?.tracks ?? []).slice(0, MAX_TRACKS).map((t) => String(t.id));
    tracks = await ymResolve(ids);
  } else {
    const pl = await ymGet<{ title?: string; tracks?: { id?: string | number; track?: YmTrack }[] }>(`/users/${uid}/playlists/${encodeURIComponent(id)}`);
    title = pl.title || "Плейлист Яндекс Музыки";
    const rows = (pl.tracks ?? []).slice(0, MAX_TRACKS);
    const missing = rows.filter((r) => !r.track?.title && r.id != null).map((r) => String(r.id));
    const resolved = missing.length ? await ymResolve(missing) : [];
    const byId = new Map(resolved.map((t) => [String(t.id), t]));
    tracks = rows.map((r) => (r.track?.title ? r.track : byId.get(String(r.id))) ?? {});
  }
  const items: ImportTrackItem[] = [];
  for (const t of tracks) {
    if (!t.title) continue;
    items.push({ artist: (t.artists ?? []).map((a) => a.name ?? "").filter(Boolean).join(", "), title: t.title, durationMs: t.durationMs || undefined });
  }
  if (!items.length) throw new Error("В этом плейлисте Яндекс Музыки не нашлось треков");
  return { title, items };
}

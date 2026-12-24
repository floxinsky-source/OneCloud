// Вход через BrowserWindow на soundcloud.com/signin (partition "persist:soundcloud"),
// чтение cookie oauth_token, профиль через /me, автовход и выход.
import { BrowserWindow, session } from "electron";
import { AuthError, getMe, mapUser } from "./soundcloud";
import { clearAuth, readProfile, readToken, writeProfile, writeToken } from "./token";
import type { Profile } from "../shared/types";

const PARTITION = "persist:soundcloud";
const SIGNIN_URL = "https://soundcloud.com/signin";
const TOKEN_COOKIE = "oauth_token";
const POLL_MS = 700;
const TIMEOUT_MS = 5 * 60 * 1000;

/* eslint-disable @typescript-eslint/no-explicit-any */

export function authSession(): Electron.Session {
  return session.fromPartition(PARTITION);
}

/** Открывает окно входа; возвращает профиль или null (окно закрыто/таймаут). */
export async function login(parent?: BrowserWindow): Promise<Profile | null> {
  const existing = await readToken();
  if (existing) {
    const profile = await restoreSession();
    if (profile) return profile;
  }

  const win = new BrowserWindow({
    width: 440,
    height: 700,
    title: "Вход в SoundCloud",
    backgroundColor: "#050505",
    autoHideMenuBar: true,
    parent,
    modal: false,
    webPreferences: {
      session: authSession(),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.setMenuBarVisibility(false);
  await win.loadURL(SIGNIN_URL);

  return new Promise<Profile | null>((resolve) => {
    let settled = false;
    const done = (value: Profile | null) => {
      if (settled) return;
      settled = true;
      clearInterval(poll);
      clearTimeout(timer);
      if (!win.isDestroyed()) win.destroy();
      resolve(value);
    };

    const poll = setInterval(async () => {
      try {
        const cookies = await authSession().cookies.get({ name: TOKEN_COOKIE });
        const token = cookies.find((c) => c.domain?.includes("soundcloud.com"))?.value;
        if (!token) return;
        await writeToken(token);
        const profile = await fetchProfile(token);
        done(profile);
      } catch {
        // cookie ещё не появилась или профиль недоступен — ждём
      }
    }, POLL_MS);

    win.on("closed", () => done(null));
    const timer = setTimeout(() => void done(readProfile()), TIMEOUT_MS);
  });
}

async function fetchProfile(_token: string): Promise<Profile | null> {
  const me = await getMe();
  const profile = mapUser(me);
  writeProfile(profile);
  return profile;
}

/**
 * Автовход при запуске: проверяем сохранённый токен запросом /me.
 * Логика сохранения сессии: выходим из аккаунта ТОЛЬКО когда SoundCloud явно
 * сказал, что токен невалиден (401/403 -> AuthError). Сетевые сбои (нет интернета,
 * таймаут, DNS, 5xx) не разлогинивают — делаем пару мягких ретраев и оставляем
 * сохранённый вход: у пользователя не пропадает профиль после одного неудачного
 * запуска с плохой сетью.
 */
export async function restoreSession(): Promise<Profile | null> {
  const token = await readToken();
  if (!token) return null;
  const RETRIES = 2;
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    try {
      return await fetchProfile(token);
    } catch (err) {
      if (err instanceof AuthError) {
        // токен реально отозван/просрочен — только в этом случае чистим вход
        clearAuth();
        return null;
      }
      // сеть/сервер: на последней попытке возвращаем null, но НЕ выходим из аккаунта
      if (attempt < RETRIES) await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
    }
  }
  return null;
}

export async function logout(): Promise<void> {
  clearAuth();
  try {
    await authSession().cookies.remove("https://soundcloud.com", TOKEN_COOKIE);
    await authSession().clearStorageData({ storages: ["cookies", "localstorage"] });
  } catch {
    // сессия уже чистая
  }
}

/**
 * Разбор вставленного токена из любого формата: сырой токен, «OAuth <token>»,
 * URL-закодированная строка, заголовок Cookie с oauth_token=….
 */
export function parseTokenInput(input: string): string | null {
  const text = String(input ?? "").trim();
  if (!text) return null;
  // oauth_token=... в куках или query-параметрах (расшифровываем %XX)
  const cookieMatch = /oauth_token(?:=|%3[dD])(?:%22|"|\s)*([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{32,64})/i.exec(text);
  if (cookieMatch) return cookieMatch[1];
  // «OAuth <token>» или просто UUID/hex-токен в тексте
  const rawMatch = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|(?:^|[\s"])[0-9a-f]{32,64}(?:[\s"]|$))/i.exec(
    text.replace(/^oauth\s+/i, ""),
  );
  if (rawMatch) return rawMatch[1].trim();
  return null;
}

/**
 * Вход по вставленному токену/куке: парсим oauth_token, прописываем куку в
 * сессию SoundCloud (как это сделал бы браузер) и проверяем профилем через /me.
 * Бросает ошибку с человекочитаемым текстом — её показываем тостом.
 */
export async function loginWithToken(input: string): Promise<Profile> {
  const token = parseTokenInput(input);
  if (!token) {
    throw new Error("Не похоже на токен SoundCloud: вставь oauth_token или строку Cookie");
  }
  try {
    await authSession().cookies.set({
      url: "https://soundcloud.com",
      name: TOKEN_COOKIE,
      value: token,
      domain: ".soundcloud.com",
      path: "/",
      secure: true,
      httpOnly: true,
    });
  } catch {
    // в некоторых версиях Electron cookie.set строг к полям — не критично:
    // токен всё равно читается из auth.json, а сессия нужна только для повторного входа
  }
  await writeToken(token);
  try {
    const profile = await fetchProfile(token);
    if (!profile) throw new Error("пустой профиль");
    return profile;
  } catch (err) {
    if (err instanceof AuthError) clearAuth();
    throw new Error(
      err instanceof AuthError
        ? "SoundCloud отклонил токен: возможно, он устарел — войди через окно браузера"
        : `Не удалось проверить токен: ${(err as Error).message}`,
    );
  }
}

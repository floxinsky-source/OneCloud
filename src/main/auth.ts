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

// Хранение oauth-токена через safeStorage (пароль приложение не видит — только токен из cookie).
// Electron 45+: isEncryptionAvailable/decryptString объявлены устаревшими — используем
// асинхронные isAsyncEncryptionAvailable/decryptStringAsync, без предупреждений в консоли.
import { safeStorage } from "electron";
import { readJson, writeJson } from "./store";
import type { Profile } from "../shared/types";

interface AuthData {
  enc: string | null;
  profile: Profile | null;
  savedAt: number;
}

const EMPTY: AuthData = { enc: null, profile: null, savedAt: 0 };

function fallbackEncrypt(token: string): string {
  // safeStorage недоступен (не бывает на Windows, но подстрахуемся) — base64 без шифрования
  return Buffer.from(token, "utf8").toString("base64");
}

export async function readToken(): Promise<string | null> {
  const data = readJson<AuthData>("auth", EMPTY);
  if (!data.enc) return null;
  try {
    if (await safeStorage.isAsyncEncryptionAvailable()) {
      const dec = await safeStorage.decryptStringAsync(Buffer.from(data.enc, "base64"));
      // ключ ротации: если система просит — тихо перекодируем токен заново
      if (dec.shouldReEncrypt) void writeToken(dec.result).catch(() => {});
      return dec.result;
    }
    return Buffer.from(data.enc, "base64").toString("utf8");
  } catch {
    return null;
  }
}

export async function writeToken(token: string): Promise<void> {
  const enc = (await safeStorage.isAsyncEncryptionAvailable())
    ? safeStorage.encryptString(token).toString("base64")
    : fallbackEncrypt(token);
  const data = readJson<AuthData>("auth", EMPTY);
  writeJson("auth", { ...data, enc, savedAt: Date.now() });
}

export function readProfile(): Profile | null {
  return readJson<AuthData>("auth", EMPTY).profile;
}

export function writeProfile(profile: Profile | null): void {
  const data = readJson<AuthData>("auth", EMPTY);
  writeJson("auth", { ...data, profile });
}

export function clearAuth(): void {
  writeJson("auth", EMPTY);
}

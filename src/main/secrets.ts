// Шифрованное хранилище токенов подключённых сервисов (Spotify, Яндекс Музыка).
// Тот же подход, что и в token.ts: safeStorage (DPAPI на Windows), пароль приложение не видит.
import { safeStorage } from "electron";
import { readJson, writeJson } from "./store";

type Bag = Record<string, string>;

export async function writeSecret(name: string, value: string): Promise<void> {
  const enc = (await safeStorage.isAsyncEncryptionAvailable())
    ? safeStorage.encryptString(value).toString("base64")
    : Buffer.from(value, "utf8").toString("base64");
  const bag = readJson<Bag>("secrets", {});
  writeJson("secrets", { ...bag, [name]: enc });
}

export async function readSecret(name: string): Promise<string | null> {
  const enc = readJson<Bag>("secrets", {})[name];
  if (!enc) return null;
  try {
    if (await safeStorage.isAsyncEncryptionAvailable()) {
      const dec = await safeStorage.decryptStringAsync(Buffer.from(enc, "base64"));
      return dec.result;
    }
    return Buffer.from(enc, "base64").toString("utf8");
  } catch {
    return null;
  }
}

export function clearSecret(name: string): void {
  const bag = readJson<Bag>("secrets", {});
  delete bag[name];
  writeJson("secrets", bag);
}

// Только main-процесс знает секрет приложения и токены. Одна атомарная запись
// для пары access/refresh: SoundCloud ротирует refresh при каждом обмене.
import provider from "./soundcloud-client.json";
import { safeStorage } from "electron";
import { readJson, writeJson } from "./store";
import type { Profile } from "../shared/types";

export type Credentials = { clientId: string; clientSecret: string; authOrigin?:never } | { clientId:string;authOrigin:string;clientSecret?:never };
export type SessionTokens = { access: string; refresh: string; expiresAt: number; clientId: string; authOrigin?:string };
type RecordData = { version: 2; session?: string; profile?: Profile; client?: string };
const empty = (): RecordData => ({ version: 2 });
function load(): RecordData {
  const data = readJson<RecordData>("auth", empty());
  // Legacy cookie logins are not OAuth grants. Never send them to the public API.
  return data?.version === 2 ? data : empty();
}

async function encrypt(value: unknown): Promise<string> {
  if (!await safeStorage.isAsyncEncryptionAvailable()) throw new Error("Защищённое хранилище Windows недоступно");
  return (await safeStorage.encryptStringAsync(JSON.stringify(value))).toString("base64");
}

async function decrypt<T>(value: string): Promise<T> {
  const data = await safeStorage.decryptStringAsync(Buffer.from(value, "base64"));
  return JSON.parse(data.result) as T;
}

export function readProfile(): Profile | null {
  return load().profile ?? null;
}

export async function clientConfig(): Promise<Credentials | null> {
  const clientId = process.env.SOUNDCLOUD_CLIENT_ID?.trim();
  const clientSecret = process.env.SOUNDCLOUD_CLIENT_SECRET?.trim();
  if (clientId && clientSecret) return { clientId, clientSecret };
  const client = load().client;
  if(client) return decrypt<Credentials>(client);
  const publicId = clientId || provider.clientId;
  const origin = process.env.ONECLOUD_AUTH_URL?.trim() || provider.authOrigin;
  if(!publicId || !origin) return null;
  const endpoint = new URL(origin);
  if(endpoint.protocol!=="https:" || endpoint.username || endpoint.password || endpoint.pathname!=="/" || endpoint.search || endpoint.hash) {
    throw new Error("Недопустимый адрес сервера авторизации OneCloud");
  }
  return {clientId:publicId,authOrigin:endpoint.origin};
}

export async function configure(clientId: string, clientSecret: string): Promise<void> {
  if (process.env.SOUNDCLOUD_CLIENT_ID && process.env.SOUNDCLOUD_CLIENT_SECRET) {
    throw new Error("Ключи уже заданы в окружении OneCloud");
  }
  if (typeof clientId !== "string" || typeof clientSecret !== "string" ||
      !/^[\w.-]{5,256}$/.test(clientId.trim()) || !/^\S{5,512}$/.test(clientSecret.trim())) {
    throw new Error("Проверьте Client ID и Client Secret приложения SoundCloud");
  }
  const client = await encrypt({ clientId: clientId.trim(), clientSecret: clientSecret.trim() });
  if (load().session) throw new Error("Сначала отключите текущий аккаунт SoundCloud");
  writeJson("auth", { version: 2, client });
}

export async function readSession(): Promise<SessionTokens | null> {
  const { session } = load();
  return session ? decrypt<SessionTokens>(session) : null;
}

export async function saveSession(tokens: SessionTokens, profile: Profile | null, valid: () => boolean): Promise<void> {
  const session = await encrypt(tokens);
  if (!valid()) throw new Error("Вход отменён");
  writeJson("auth", { ...load(), session, ...(profile ? { profile } : {}) });
}

export function clearAuth(): void {
  const { client } = load();
  writeJson("auth", { version: 2, client });
}

// OAuth 2.1 + PKCE в браузере по умолчанию. Код возвращается через протокол
// onecloud:// в уже запущенный экземпляр. Токены не передаются в renderer.
import { shell } from "electron";
import { createHash, randomBytes } from "node:crypto";
import { accountRequest, exchange, invalidateSession, startNewSession, REDIRECT_URI } from "./oauth";
import { mapUser } from "./soundcloud";
import { clientConfig, readProfile, readSession, saveSession, type Credentials } from "./token";
import type { Profile } from "../shared/types";

interface Pending {
  state: string;
  verifier: string;
  config: Credentials;
  used: boolean;
  finish: (profile: Profile | null, error?: unknown) => void;
}
let pending: Pending | null = null;
let attempt = 0;

export async function status() {
  const config = await clientConfig();
  return {configured:Boolean(config)};
}

export function cancelLogin(): void {
  attempt++;
  pending?.finish(null);
}

export async function login(): Promise<Profile | null> {
  cancelLogin();
  const ticket = attempt;
  const config = await clientConfig();
  if (ticket !== attempt) return null;
  if (!config) throw new Error("Синхронизация не настроена. Откройте SoundCloud в браузере.");
  const verifier = randomBytes(48).toString("base64url");
  const state = randomBytes(32).toString("base64url");
  const target = new URL("https://secure.soundcloud.com/authorize");
  target.search = new URLSearchParams({
    client_id: config.clientId, redirect_uri: REDIRECT_URI, response_type: "code",
    state, code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  }).toString();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => op.finish(null, new Error("Время входа истекло. Попробуйте ещё раз")), 300000);
    const op: Pending = {
      state, verifier, config, used: false,
      finish(profile, error) {
        if (op !== pending) return;
        pending = null;
        clearTimeout(timer);
        if (error) reject(error);
        else resolve(profile);
      },
    };
    pending = op;
    void shell.openExternal(target.href).catch(() => op.finish(null, new Error("Не удалось открыть браузер")));
  });
}

export async function handleAuthUrl(raw: string): Promise<void> {
  const op = pending;
  if (!op || op.used) return;
  let url: URL;
  try { url = new URL(raw); } catch { return; }
  if (url.protocol !== "onecloud:" || url.host !== "auth" || url.pathname !== "/soundcloud" ||
      url.searchParams.get("state") !== op.state) return;
  op.used = true;
  const code = url.searchParams.get("code");
  if (url.searchParams.has("error") || !code) return op.finish(null, new Error("Вход в SoundCloud отменён"));
  try {
    const tokens = await exchange(op.config, {
      grant_type: "authorization_code", redirect_uri: REDIRECT_URI, code_verifier: op.verifier, code,
    });
    if (pending !== op) return;
    const profile = mapUser(await accountRequest("me", undefined, tokens.access));
    if (!profile.id) throw new Error("Не удалось получить профиль SoundCloud");
    if (pending !== op) return;
    // A slow refresh from a previous account must not replace this new grant.
    startNewSession();
    await saveSession(tokens, profile, () => op === pending);
    op.finish(profile);
  } catch (err) { op.finish(null, err); }
}

let restoring: Promise<Profile | null> | null = null;
export function restoreSession(): Promise<Profile | null> {
  if (!restoring) {
    const ticket = attempt;
    const job = (async () => {
      const cached = readProfile();
      if (!cached) return null;
      try {
        const profile = mapUser(await accountRequest("me"));
        if (ticket !== attempt) return readProfile();
        return profile.id ? profile : cached;
      } catch {
        // A 403, timeout or a transient outage must never erase a valid grant.
        return readProfile();
      }
    })().finally(() => { if (restoring === job) restoring = null; });
    restoring = job;
  }
  return restoring;
}

export async function logout(): Promise<void> {
  cancelLogin();
  restoring = null;
  // Start the read before clearing the local record, without blocking logout.
  const previous = readSession().catch(() => null);
  invalidateSession();
  const tokens = await previous;
  // Revoke only this application's authorization, never the browser login.
  if (tokens) {
    void fetch("https://api.soundcloud.com/disconnect", {
      method: "POST", headers: { Authorization: "OAuth " + tokens.access },
      redirect: "error", signal: AbortSignal.timeout(8000),
    }).catch(() => undefined);
  }
}

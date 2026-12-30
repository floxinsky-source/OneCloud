import { clearAuth, clientConfig, readSession, saveSession, type Credentials, type SessionTokens } from "./token";

export const REDIRECT_URI = "onecloud://auth/soundcloud";

export class AuthError extends Error {
  constructor(message = "Подключите SoundCloud в разделе «Аккаунты»") {
    super(message);
    this.name = "AuthError";
  }
}

export class SoundCloudError extends Error {
  constructor(public readonly status: number) {
    const messages: Record<number, string> = {
      403: "SoundCloud не разрешил это действие. Проверьте права на трек или плейлист",
      404: "Материал больше не доступен в SoundCloud",
      409: "Данные изменились. Обновите список и попробуйте снова",
      422: "SoundCloud не принял изменения. Проверьте состав и размер плейлиста",
      429: "Достигнут лимит SoundCloud. Повторите позже",
    };
    super(messages[status] ?? (status >= 500 ? "SoundCloud временно недоступен" : "SoundCloud отклонил запрос (" + status + ")"));
  }
}

export async function exchange(client: Credentials, params: Record<string, string>): Promise<SessionTokens> {
  const body = new URLSearchParams({...params,client_id:client.clientId});
  if (client.clientSecret) body.set("client_secret",client.clientSecret);
  const endpoint = client.authOrigin ?? "https://secure.soundcloud.com";
  const response = await fetch(endpoint + "/oauth/token", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(15000),
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body,
  });
  const json = await response.json().catch(() => null);
  if (!response.ok) {
    if (json?.error === "invalid_grant") throw new AuthError("Нужно ещё раз подтвердить вход в SoundCloud");
    if (json?.error === "invalid_client") throw new Error("Проверьте ключи приложения SoundCloud");
    throw new SoundCloudError(response.status);
  }
  if (typeof json?.access_token !== "string" || !json.access_token || typeof json.refresh_token !== "string" || !json.refresh_token) {
    throw new Error("SoundCloud не вернул данные для продления входа");
  }
  const seconds = Number(json.expires_in) || 3600;
  return { access: json.access_token, refresh: json.refresh_token, expiresAt: Date.now() + seconds * 1000, clientId: client.clientId, ...(client.authOrigin ? {authOrigin:client.authOrigin} : {}) };
}

// Identical refreshes share a promise, including delayed 401 responses from an older request.
let generation = 0;
let expired: (()=>void)|undefined;
export function onSessionExpired(handler:()=>void){expired=handler}
let refreshing: Promise<SessionTokens> | null = null;
export function startNewSession(): void {
  generation++;
  refreshing = null;
}
export function invalidateSession(): void {
  startNewSession();
  clearAuth();
}

async function accessToken(epoch: number, rejected?: string): Promise<string> {
  const tokens = await readSession();
  if (!tokens || epoch !== generation) throw new AuthError();
  if (tokens.expiresAt > Date.now() + 60000 && tokens.access !== rejected) return tokens.access;
  if (!refreshing) {
    refreshing = (async () => {
      const client = await clientConfig();
      if (!client || client.clientId !== tokens.clientId || client.authOrigin !== tokens.authOrigin) throw new Error("Проверьте настройки приложения SoundCloud");
      const latest = await readSession();
      if (epoch !== generation || !latest) throw new AuthError();
      if (latest.refresh !== tokens.refresh) return latest;
      try {
        const fresh = await exchange(client, { grant_type: "refresh_token", refresh_token: tokens.refresh });
        await saveSession(fresh, null, () => generation === epoch);
        return fresh;
      } catch (err) {
        if (err instanceof AuthError && epoch === generation) {invalidateSession();expired?.();}
        throw err;
      }
    })().finally(() => { if (epoch === generation) refreshing = null; });
  }
  return (await refreshing).access;
}

export function apiUrl(path: string): URL {
  const url = new URL(path, "https://api.soundcloud.com/");
  if (url.origin !== "https://api.soundcloud.com" || url.username || url.password) {
    throw new Error("Недопустимый адрес SoundCloud");
  }
  for (const key of ["oauth_token", "access_token", "client_id"]) url.searchParams.delete(key);
  return url;
}

type RequestOptions={method?:string;body?:unknown};
async function authorized(path:string,init?:RequestOptions,loginToken?:string,stream=false){
  const url = apiUrl(path);
  const epoch = generation;
  const send = async (access: string) => {
    const method=init?.method ?? "GET";
    const signal=AbortSignal.timeout(15000);
    const canResolve=method==="GET" && url.pathname==="/resolve";
    let target=url;
    for(let redirects=0;redirects<=3;redirects++){
      if(epoch!==generation)throw new AuthError();
      const result=await fetch(target.href,{
        method,redirect:canResolve || stream?"manual":"error",signal,
        headers:{Accept:"application/json",Authorization:"OAuth "+access,
          ...(init?.body!==undefined?{"Content-Type":"application/json"}:{})},
        body:init?.body!==undefined?JSON.stringify(init.body):undefined,
      });
      if(!canResolve || ![301,302,303,307,308].includes(result.status))return result;
      const location=result.headers.get("location");
      if(!location)break;
      const next=apiUrl(new URL(location,target).href);
      if(!/^\/(?:tracks|playlists|users)\/[^/]+\/?$/.test(next.pathname))break;
      target=next;
    }
    throw new Error("Не удалось открыть ссылку SoundCloud");
  };
  const access = loginToken ?? await accessToken(epoch);
  let response = await send(access);
  if (response.status === 401 && !loginToken) {
    response = await send(await accessToken(epoch, access));
  }
  if (epoch !== generation) throw new AuthError();
  if (response.status === 401) throw new AuthError("Подтвердите вход в SoundCloud заново");
  return {response,epoch};
}

export async function accountRequest(path: string, init?: RequestOptions, loginToken?: string) {
  const {response,epoch}=await authorized(path,init,loginToken);
  if (!response.ok) throw new SoundCloudError(response.status);
  const text = await response.text();
  if (epoch !== generation) throw new AuthError();
  if(!text.trim())return null;
  try{return JSON.parse(text)}
  catch{throw new Error("SoundCloud вернул неожиданный ответ. Попробуйте позже")}
}

// The API may return a signed CDN link or a URL on api.soundcloud.com which
// first needs an authorized redirect. Only a final HTTPS URL reaches the player.
export async function resolveStreamUrl(raw:string):Promise<string>{
  let url=new URL(raw);
  if(url.origin==="https://api.soundcloud.com"){
    if(!/^\/tracks\/[^/]+\/stream(?:s)?\//.test(url.pathname))throw new Error("Неизвестный адрес потока SoundCloud");
    const {response,epoch}=await authorized(url.href,undefined,undefined,true);
    const location=response.headers.get("location");
    if(location && [301,302,303,307,308].includes(response.status)){
      await response.body?.cancel();
      url=new URL(location,url);
    }else if(response.ok && response.headers.get("content-type")?.includes("application/json")){
      const data=await response.json();
      if(typeof data?.url!=="string")throw new Error("SoundCloud не вернул адрес потока");
      url=new URL(data.url);
    }else{
      await response.body?.cancel();
      if(!response.ok)throw new SoundCloudError(response.status);
      throw new Error("Формат потока недоступен");
    }
    if(epoch!==generation)throw new AuthError();
  }
  if(url.protocol!=="https:" || url.username || url.password || url.hostname==="api.soundcloud.com" ||
     ["access_token","oauth_token","client_secret"].some(k=>url.searchParams.has(k))){
    throw new Error("Недопустимый адрес потока SoundCloud");
  }
  return url.href;
}

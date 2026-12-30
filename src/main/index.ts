// Точка входа main-процесса: single instance, bootstrap, все IPC-обработчики,
// медиа-клавиши клавиатуры (globalShortcut), CORS-заголовки для аудио-CDN,
// системные медиа-панели Windows (SMTC через MediaSessionService) и системный трей.
import { app, globalShortcut, ipcMain, session, shell } from "electron";
import os from "node:os";
import { IPC } from "../shared/ipc";
import type { SearchType, Settings, TrackMeta } from "../shared/types";
import type { ImportTrackItem, LocalPlaylist } from "../shared/types";
import * as auth from "./auth";
import { openWebAccount } from "./webAccount";
import { onSessionExpired } from "./oauth";
import * as discord from "./discord";
import { fetchSpotifyPlaylist, fetchYandexPlaylist, fetchYoutubePlaylist, matchOne, parseImportFile } from "./import";
import * as services from "./services";
import type { ServiceId } from "../shared/types";
import * as lastfm from "./lastfm";
import {
  applyLyricsCandidate,
  clearLyricsCache,
  clearLyricsPick,
  getLyrics,
  markNoLyrics,
  saveCustomLyrics,
  searchLyricsByLine,
  searchLyricsCandidates,
} from "./lyrics";
import { runLyricsSelfTests } from "../shared/lyricsMatch";
import * as genius from "./genius";
import * as sc from "./soundcloud";
import { readJson, writeJson } from "./store";
import { createTray } from "./tray";
import { createIsland } from "./island";
import * as telegram from "./telegram";
import { translateLines } from "./translate";
import {
  createMainWindow,
  createSplash,
  getMainWindow,
  requestFinishSplash,
  setQuitting,
  setSplashStatus,
} from "./window";
import { readProfile } from "./token";
import { checkNow as checkUpdates, initUpdater, quitAndInstall } from "./updater";

// SMTC: обложка/кнопки в системной панели громкости Windows (MediaSessionService)
try {
  app.commandLine.appendSwitch("enable-features", "MediaSessionService");
} catch {
  // старые версии Electron не знают этот флаг — не критично
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.setAppUserModelId("com.onecloud.music");
  // Только основной установленный экземпляр регистрирует OAuth callback.
  if(app.isPackaged)lastfm.registerProtocol();
  onSessionExpired(()=>getMainWindow()?.webContents.send(IPC.sessionExpired));

  app.on("second-instance", (_event, argv) => {
    // повторный запуск с onecloud://auth/lastfm?token=… — забираем токен авторизации
    const redirect = argv.find((value) => value.startsWith("onecloud://auth/soundcloud?"));
    if (redirect) void auth.handleAuthUrl(redirect);
    else lastfm.handleSecondInstance(argv);
    const win = getMainWindow();
    if (win) {
      if (win.isMinimized()) win.restore();
      if (!win.isVisible()) win.show();
      win.focus();
    }
  });

  app.on("open-url", (event, url) => {
    event.preventDefault();
    if (url.startsWith("onecloud://auth/soundcloud?")) void auth.handleAuthUrl(url);
    else lastfm.handleAuthUrl(url);
  });

  app.whenReady().then(() => {
    void bootstrap();
    registerMediaKeys();
  });

  app.on("before-quit", () => {
    setQuitting(true);
  });

  app.on("will-quit", () => {
    globalShortcut.unregisterAll();
    // статус Discord чистим при выходе (если успеет — pipe уже умирает вместе с нами)
    try {
      discord.applyDiscordSettings({ on: false, clientId: "" });
    } catch {
      // не критично
    }
  });

  app.on("window-all-closed", () => {
    app.quit();
  });
}

async function bootstrap(): Promise<void> {
  // секреты интеграций (Last.fm sessionKey, Telegram botToken) — до IPC:
  // миграция legacy-plaintext в safeStorage и прогрев кэша в памяти
  await lastfm.initIntegrations();

  // обработчики IPC регистрируем до создания окон, чтобы renderer не обратился раньше времени
  registerIpc();

  installWebRequests();
  applyStartupSettings();

  createSplash();
  createMainWindow();
  createTray();
  createIsland();

  // автообновления (в dev/без publish-конфига тихо отключены)
  initUpdater();

  setSplashStatus("Запуск...");
  // client_id в фоне — не блокируем показ окна
  if(!readProfile())void sc.ensureClientId().catch((err: Error) => {
    console.error("[soundcloud] client_id:", err.message);
  });

  // самотесты подбора текстов — в dev-режиме, чтобы логика допуска не молча сломалась
  if (!app.isPackaged) {
    for (const line of runLyricsSelfTests()) console.log(`[lyrics-test] ${line}`);
  }

  // The renderer restores once after settings load. Do not block startup on the network.
  setSplashStatus(readProfile() ? "Открываем медиатеку…" : "Почти готово…");

  // предохранитель: если renderer не сообщил о готовности — показываем окно
  setTimeout(() => requestFinishSplash(), 12000);
}

/** Медиа-клавиши клавиатуры: плей/пауза, следующий/предыдущий трек. */
function registerMediaKeys(): void {
  const send = (cmd: "toggle" | "next" | "prev" | "like") => () => {
    getMainWindow()?.webContents.send(IPC.media, cmd);
  };
  const bindings: [string, () => void][] = [
    ["MediaPlayPause", send("toggle")],
    ["MediaNextTrack", send("next")],
    ["MediaPreviousTrack", send("prev")],
  ];
  for (const [accel, fn] of bindings) {
    try {
      globalShortcut.register(accel, fn);
    } catch (err) {
      console.log(`[media] не удалось занять ${accel}: ${(err as Error).message}`);
    }
  }
}

// ---------- CORS для аудио-CDN и разрешения медиа ----------

/**
 * Обход CORS для звуковых потоков sndcdn.com: Web Audio (реверб, визуализатор)
 * требует CORS-clean медиа, иначе узел молчит. Добавляем заголовок
 * Access-Control-Allow-Origin в ответы CDN, если его там нет.
 * Заодно разрешаем media — чтобы enumerateDevices показывал названия устройств.
 */
function installWebRequests(): void {
  const ses = session.defaultSession;
  const MEDIA_HOST = /(^|\.)sndcdn\.com$/i;
  ses.webRequest.onHeadersReceived((details, callback) => {
    try {
      const host = new URL(details.url).hostname;
      if (MEDIA_HOST.test(host)) {
        const headers = details.responseHeaders ?? {};
        const hasAcao = Object.keys(headers).some((k) => k.toLowerCase() === "access-control-allow-origin");
        if (!hasAcao) headers["Access-Control-Allow-Origin"] = ["*"];
        callback({ responseHeaders: headers });
        return;
      }
    } catch {
      // некорректный URL — пропускаем без изменений
    }
    callback({});
  });
  const allowMedia = (_wc: unknown, permission: string): boolean =>
    permission === "media" || permission === "audio-capture";
  // media даём ТОЛЬКО собственным страницам приложения (file:// в релизе,
  // localhost в dev): вешать микрофон/камеру SoundCloud и сторонним origin нельзя.
  // Вся остальная геометрия разрешений — deny по умолчанию.
  const ownOrigin = (url: string | undefined): boolean => {
    try {
      const u = new URL(url ?? "");
      return u.protocol === "file:" || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(u.origin);
    } catch {
      return false;
    }
  };
  ses.setPermissionRequestHandler((_wc, permission, cb, details) => {
    cb(Boolean(allowMedia(null, permission)) && ownOrigin(details?.requestingUrl));
  });
  ses.setPermissionCheckHandler((_wc, permission, origin) => {
    const originUrl = origin?.startsWith("file://") ? "file://" : origin;
    return Boolean(allowMedia(null, permission)) && ownOrigin(originUrl);
  });
}

// ---------- автозапуск, горячие клавиши и Discord ----------

let toggleAccel: string | null = null;
/** зарегистрированные глобальные хоткеи (лайк/next/prev) — пере-регистрируются при сохранении настроек */
let extraHotkeys: { accel: string; cmd: "like" | "next" | "prev" }[] = [];

/** Читает settings.json и применяет автозапуск, глобальные хоткеи, Discord. */
function applyStartupSettings(): void {
  const s = readJson<Settings | null>("settings", null);
  try {
    const want = Boolean(s?.ui?.autostart);
    const cur = app.getLoginItemSettings().openAtLogin;
    if (want !== cur) app.setLoginItemSettings({ openAtLogin: want });
  } catch (err) {
    console.log(`[startup] автозапуск не применился: ${(err as Error).message}`);
  }
  try {
    if (toggleAccel) globalShortcut.unregister(toggleAccel);
    toggleAccel = null;
    const accel = (s?.ui?.toggleHotkey ?? "").trim();
    if (accel) {
      globalShortcut.register(accel, () => {
        const win = getMainWindow();
        if (!win) return;
        if (win.isVisible() && win.isFocused()) win.hide();
        else {
          win.show();
          win.focus();
        }
      });
      toggleAccel = accel;
      console.log(`[startup] горячая клавиша окна: ${accel}`);
    }
  } catch (err) {
    console.log(`[startup] горячая клавиша не занялась: ${(err as Error).message}`);
  }

  // глобальные хоткеи лайка/треков: работают из любой программы, как медиаклавиши
  try {
    for (const h of extraHotkeys) globalShortcut.unregister(h.accel);
    extraHotkeys = [];
    const candidates: ["like" | "next" | "prev", string][] = [
      ["like", (s?.ui?.likeHotkey ?? "").trim()],
      ["next", (s?.ui?.nextHotkey ?? "").trim()],
      ["prev", (s?.ui?.prevHotkey ?? "").trim()],
    ];
    const seen = new Set<string>();
    for (const [cmd, accel] of candidates) {
      if (!accel || seen.has(accel)) continue;
      seen.add(accel);
      try {
        globalShortcut.register(accel, () => getMainWindow()?.webContents.send(IPC.media, cmd));
        extraHotkeys.push({ accel, cmd });
      } catch {
        // комбинация занята другой программой — просто не регистрируем
      }
    }
    if (extraHotkeys.length) {
      console.log(`[startup] глобальные хоткеи: ${extraHotkeys.map((h) => `${h.accel}=${h.cmd}`).join(", ")}`);
    }
  } catch (err) {
    console.log(`[startup] хоткеи не применились: ${(err as Error).message}`);
  }

  // Discord Rich Presence (если включён и есть Client ID)
  try {
    discord.applyDiscordSettings({ on: Boolean(s?.ui?.discordOn), clientId: String(s?.ui?.discordClientId ?? "") });
  } catch (err) {
    console.log(`[discord] настройки не применились: ${(err as Error).message}`);
  }
}

// ---------- локальные метаданные треков (теги / оценка / заметка) ----------

type MetaMap = Record<string, TrackMeta>;
const EMPTY_META: TrackMeta = { tags: [], rating: 0, note: "", at: 0 };
/** максимум записей локальных метаданных треков (старые вытесняются) */
const META_LIMIT = 1500;

function readTrackMeta(ids?: number[]): MetaMap {
  const all = readJson<MetaMap>("trackMeta", {});
  if (!ids?.length) return all;
  const out: MetaMap = {};
  for (const id of ids) {
    const v = all[String(id)];
    if (v) out[String(id)] = v;
  }
  return out;
}

function writeTrackMeta(trackId: number, patch: Partial<TrackMeta>): TrackMeta {
  const all = readJson<MetaMap>("trackMeta", {});
  const prev = all[String(trackId)] ?? EMPTY_META;
  const next: TrackMeta = {
    tags: Array.isArray(patch.tags) ? patch.tags : (prev.tags ?? []),
    rating: Number.isFinite(patch.rating) ? Number(patch.rating) : (prev.rating ?? 0),
    note: typeof patch.note === "string" ? patch.note : (prev.note ?? ""),
    at: Date.now(),
  };
  all[String(trackId)] = next;
  // лимит размера: без него файл рос бесконечно и вместе с ним — память/время чтения.
  // Старые записи (по времени правки) вытесняются первыми.
  const keys = Object.keys(all);
  if (keys.length > META_LIMIT) {
    for (const k of keys.sort((a, b) => (all[a]?.at ?? 0) - (all[b]?.at ?? 0)).slice(0, keys.length - META_LIMIT)) {
      delete all[k];
    }
  }
  writeJson("trackMeta", all);
  return next;
}

let lastSystemSettings = "";
function registerIpc(): void {
  // SoundCloud
  ipcMain.handle(IPC.search, (_e, query: string, type: SearchType) => sc.search(query, type));
  ipcMain.handle(IPC.searchNext, (_e, next: string) => sc.searchNext(next));
  ipcMain.handle(IPC.track, (_e, idOrUrl: number | string) => sc.getTrack(idOrUrl));
  ipcMain.handle(IPC.stream, (_e, trackId: number) => sc.getStream(trackId));
  ipcMain.handle(IPC.resolve, (_e, url: string) => sc.resolve(url));
  ipcMain.handle(IPC.playlist, (_e, idOrUrl: number | string) => sc.getPlaylist(idOrUrl));
  ipcMain.handle(IPC.related, (_e, trackId: number) => sc.getRelated(trackId));
  ipcMain.handle(IPC.tracksHydrate, (_e, ids: number[]) => sc.hydrateTracksByIds(Array.isArray(ids) ? ids : []));
  ipcMain.handle(IPC.playlistCreate, (_e, title: string) => sc.createPlaylist(title));
  ipcMain.handle(IPC.playlistAddTrack, (_e, playlistId: number, trackId: number) =>
    sc.addToPlaylist(playlistId, trackId),
  );
  ipcMain.handle(IPC.playlistRemoveTrack, (_e, playlistId: number, trackId: number) =>
    sc.removeFromPlaylist(playlistId, trackId),
  );

  // Тексты
  ipcMain.handle(IPC.lyricsGet, (_e, req) => getLyrics(req));
  ipcMain.handle(IPC.lyricsCandidates, (_e, req) => searchLyricsCandidates(req));
  ipcMain.handle(IPC.lyricsApply, (_e, trackId: number, key: string) => applyLyricsCandidate(trackId, key));
  ipcMain.handle(IPC.lyricsNo, (_e, trackId: number) => markNoLyrics(trackId));
  ipcMain.handle(IPC.lyricsClearPick, (_e, trackId: number) => clearLyricsPick(trackId));
  ipcMain.handle(IPC.lyricsCustom, (_e, trackId: number, text: string, title?: string, artist?: string) =>
    saveCustomLyrics(trackId, text, title, artist),
  );
  ipcMain.handle(IPC.lyricsClearCache, () => clearLyricsCache());
  ipcMain.handle(IPC.lyricsGeniusStatus, () => genius.getGeniusStatus());
  ipcMain.handle(IPC.lyricsGeniusSave, (_e, token?: string) => genius.saveGeniusToken(token));
  ipcMain.handle(IPC.lyricsByLine, (_e, line: string) => searchLyricsByLine(String(line ?? "")));
  ipcMain.handle(IPC.authStatus, () => auth.status());
  ipcMain.handle(IPC.libraryProfile, (_event,address:string)=>sc.libraryProfile(address));
  ipcMain.handle(IPC.publicLikes, (_event,id:number,cursor?:string|null)=>sc.publicLikes(id,cursor));
  ipcMain.handle(IPC.publicPlaylists, (_event,id:number)=>sc.publicPlaylists(id));
  ipcMain.handle(IPC.webAccount, (event,mode)=>{
    const parent=getMainWindow();
    if(!parent || event.sender!==parent.webContents)throw new Error("Окно недоступно");
    return openWebAccount(mode,parent);
  });
  ipcMain.handle(IPC.authCancel, () => auth.cancelLogin());
  ipcMain.handle(IPC.authCached, () => readProfile());
  ipcMain.handle(IPC.sysMem, () => os.totalmem());

  // Локальные плейлисты и импорт
  ipcMain.handle(IPC.lpLoad, () => readJson<LocalPlaylist[]>("localPlaylists", []));
  ipcMain.handle(IPC.lpSave, (_e, list: LocalPlaylist[]) => {
    writeJson("localPlaylists", Array.isArray(list) ? list : []);
  });
  ipcMain.handle(IPC.importSpotify, (_e, url: string) => fetchSpotifyPlaylist(String(url)));
  ipcMain.handle(IPC.importYandex, (_e, url: string) => fetchYandexPlaylist(String(url)));
  ipcMain.handle(IPC.importYoutube, (_e, url: string) => fetchYoutubePlaylist(String(url)));
  ipcMain.handle(IPC.servicesStatus, () => services.servicesStatus());
  ipcMain.handle(IPC.servicesConnect, (_e, id: ServiceId, opts?: { clientId?: string }) =>
    services.connectService(id, opts, getMainWindow() ?? undefined),
  );
  ipcMain.handle(IPC.servicesDisconnect, (_e, id: ServiceId) => services.disconnectService(id));
  ipcMain.handle(IPC.servicesPlaylists, (_e, id: ServiceId) => services.listPlaylists(id));
  ipcMain.handle(IPC.servicesItems, (_e, id: ServiceId, playlistId: string) => services.playlistItems(id, String(playlistId)));
  ipcMain.handle(IPC.importParse, (_e, name: string, content: string) => parseImportFile(String(name), String(content)));
  ipcMain.handle(IPC.importMatchOne, (_e, item: ImportTrackItem) => matchOne(item));

  // Аккаунт
  ipcMain.handle(IPC.login, () => auth.login());
  ipcMain.handle(IPC.restore, () => auth.restoreSession());
  ipcMain.handle(IPC.logout, () => auth.logout());
  ipcMain.handle(IPC.likes, (_e, cursor?: string | null) => sc.getLikes(cursor));
  ipcMain.handle(IPC.playlists, () => sc.getMyPlaylists());
  ipcMain.handle(IPC.history, () => sc.getHistory());
  ipcMain.handle(IPC.like, (_e, trackId: number, liked: boolean) => sc.setLike(trackId, liked));

  // Артисты / треки / лента / чарты
  ipcMain.handle(IPC.userGet, (_e, idOrUrl: number | string) => sc.getUser(idOrUrl));
  ipcMain.handle(IPC.userTracks, (_e, id: number) => sc.getUserTracks(Number(id)));
  ipcMain.handle(IPC.userPlaylists, (_e, id: number) => sc.getUserPlaylists(Number(id)));
  ipcMain.handle(IPC.userFollow, (_e, id: number, on: boolean) => sc.setFollow(Number(id), Boolean(on)));
  ipcMain.handle(IPC.userIsFollowing, (_e, id: number) => sc.isFollowing(Number(id)));
  ipcMain.handle(IPC.comments, (_e, trackId: number) => sc.getComments(Number(trackId)));
  ipcMain.handle(IPC.followings, () => sc.getFollowings());
  ipcMain.handle(IPC.feed, () => sc.getFeed());
  ipcMain.handle(IPC.charts, (_e, genre: string) => sc.getCharts(String(genre || "")));

  // Метаданные треков / перевод
  ipcMain.handle(IPC.metaGet, (_e, ids?: number[]) => readTrackMeta(Array.isArray(ids) ? ids : undefined));
  ipcMain.handle(IPC.metaSet, (_e, trackId: number, patch: Partial<TrackMeta>) =>
    writeTrackMeta(Number(trackId), patch ?? {}),
  );
  ipcMain.handle(IPC.translate, (_e, lines: string[], lang: string) =>
    translateLines(Array.isArray(lines) ? lines : [], String(lang ?? "ru")),
  );

  // Интеграции
  ipcMain.handle(IPC.lastfmStatus, () => lastfm.lastfmStatus());
  ipcMain.handle(IPC.lastfmConnect, (_e, key: string, secret: string) =>
    lastfm.connect(String(key ?? ""), String(secret ?? "")),
  );
  ipcMain.handle(IPC.lastfmDisconnect, () => lastfm.disconnect());
  ipcMain.handle(IPC.lastfmNow, (_e, payload) => lastfm.nowPlaying(payload));
  ipcMain.handle(IPC.lastfmScrobble, (_e, payload) => lastfm.scrobble(payload));
  ipcMain.handle(IPC.telegramSend, (_e, track, imageDataUrl?: string | null) =>
    telegram.sendNowPlaying(track, imageDataUrl ?? null),
  );
  ipcMain.handle(IPC.telegramGet, () => telegram.getTelegramConfig());
  ipcMain.handle(IPC.telegramSave, (_e, config: { botToken?: string; chatId?: string }) =>
    telegram.saveTelegram(config?.botToken, config?.chatId),
  );

  // Discord: состояние плеера присылает renderer (islandBridge-стиль, раз в 0.5с)
  ipcMain.on("discord:state", (_e, payload) => {
    try {
      if (payload && typeof payload === "object") {
        discord.updateFromTrack(
          (payload as { track?: import("../shared/types").ScTrack | null }).track ?? null,
          Boolean((payload as { playing?: boolean }).playing),
          Number((payload as { positionSec?: number }).positionSec ?? 0),
        );
      } else {
        discord.updateFromTrack(null, false, 0);
      }
    } catch {
      // кривой payload — молча
    }
  });

  // Настройки: сохранение также переприменяет автозапуск и горячую клавишу
  ipcMain.handle(IPC.collectionLoad, () => readJson("collection", { guestLikes: [], savedPlaylists: [], moments: [] }));
  ipcMain.handle(IPC.collectionSave, (_e, collection: import("../shared/types").Collection) => {
    if (!Array.isArray(collection?.guestLikes) || !Array.isArray(collection.savedPlaylists) || !Array.isArray(collection.moments)) {
      throw new Error("Неверный формат медиатеки");
    }
    writeJson("collection", collection);
  });
  // Checkpoints during playback are tiny, even with thousands of queued tracks.
  ipcMain.handle(IPC.settingsLoad, () => {
    const settings = readJson<(Settings & {savedAt?: number}) | null>("settings", null);
    const checkpoint = readJson<{track:number;seconds:number;savedAt:number}|null>("position",null);
    if (checkpoint && settings?.lastTrack?.id===checkpoint.track && checkpoint.savedAt>(settings.savedAt??0)) {
      settings.lastPos=checkpoint.seconds;
    }
    return settings;
  });
  ipcMain.on(IPC.positionSave, (event,track:number,seconds:number) => {
    if(event.sender!==getMainWindow()?.webContents || !Number.isSafeInteger(track) || !Number.isFinite(seconds) || seconds<0)return;
    try { writeJson("position",{track,seconds,savedAt:Date.now()}); }
    catch { console.warn("Не удалось сохранить позицию"); }
  });
  function saveSettings(s:Settings){
    writeJson("settings", {...s, savedAt:Date.now()});
    const next = JSON.stringify([s.ui.autostart, s.ui.toggleHotkey, s.ui.likeHotkey, s.ui.nextHotkey, s.ui.prevHotkey, s.ui.discordOn, s.ui.discordClientId]);
    if (next !== lastSystemSettings) {
      applyStartupSettings();
      lastSystemSettings = next;
    }
  }
  ipcMain.handle(IPC.settingsSave, (_e, s: Settings) => saveSettings(s));
  ipcMain.on(IPC.settingsFlush, (event, s: Settings) => {
    try {
      if(event.sender!==getMainWindow()?.webContents) { event.returnValue=false;return; }
      saveSettings(s);
      event.returnValue=true;
    }catch {event.returnValue=false;}
  });

  // Обновления
  ipcMain.handle(IPC.updateCheck, () => checkUpdates());
  ipcMain.on(IPC.updateInstall, () => quitAndInstall());

  // Окно
  ipcMain.handle(IPC.winIsMaximized, () => getMainWindow()?.isMaximized() ?? false);
  ipcMain.on(IPC.winMinimize, () => getMainWindow()?.minimize());
  ipcMain.on(IPC.winFullscreen,(e,on:boolean)=>{
    const win=getMainWindow();
    if (win && e.sender===win.webContents && typeof on==="boolean" && on!==win.isFullScreen()) win.setFullScreen(on);
  });
  ipcMain.on(IPC.winToggleMax, () => {
    const win = getMainWindow();
    if (!win) return;
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
  });
  ipcMain.on(IPC.winClose, () => getMainWindow()?.close());
  ipcMain.on(IPC.splashStatus, (_e, text: string) => setSplashStatus(String(text)));
  ipcMain.on(IPC.splashDone, () => requestFinishSplash());

  // Прочее
  ipcMain.on(IPC.openExternal, (_e, url: string) => {
    // любые https-ссылки: SoundCloud, t.me (шаринг), last.fm, соцсети артистов
    if (typeof url === "string" && /^https:\/\/\S{1,2000}$/.test(url)) {
      void shell.openExternal(url);
    }
  });
  ipcMain.on(IPC.devLog, (_e, line: string) => console.log("[renderer]", line));
}

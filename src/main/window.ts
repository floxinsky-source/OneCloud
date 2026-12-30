// Окна: заставка (splash) и главное безрамочное окно, fade-переходы, статусы.
// «Не закрывать, а сворачивать в трей»: при close с включённой настройкой окно
// прячется; настоящий выход возможен через трей (setQuitting) — тогда флаг quit.
import { BrowserWindow, app } from "electron";
import path from "node:path";
import { IPC } from "../shared/ipc";
import type { Settings } from "../shared/types";
import { readJson } from "./store";

const SPLASH_MIN_MS = 650;
const SPLASH_FADE_MS = 260;
const DEV_URL = "http://localhost:5173";
const MIN_W = 1000;
const MIN_H = 650;

let splash: BrowserWindow | null = null;
let main: BrowserWindow | null = null;
let splashShownAt = 0;
let pendingStatus: string | null = null;
let finishRequested = false;
let earlyFinish = false;
let finished = false;
let quitting = false;

export function setQuitting(value: boolean): void {
  quitting = value;
}

export function isQuitting(): boolean {
  return quitting;
}

// ---------- заставка ----------

export function createSplash(): void {
  splash = new BrowserWindow({
    width: 460,
    height: 460,
    frame: false,
    transparent: true,
    hasShadow: false,
    alwaysOnTop: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    show: false,
    backgroundColor: "#00000000",
    webPreferences: {
      preload: path.join(__dirname, "../preload/splash.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  splash.setAlwaysOnTop(true, "screen-saver");
  void splash.loadFile(path.join(__dirname, "../renderer/splash.html")).catch(()=>finishSplash());
  setTimeout(()=>{if(!splashShownAt && !finished)finishSplash()},4000);
  splash.once("ready-to-show", () => {
    if (!splash || finished) return;
    splash.show();
    splashShownAt = Date.now();
    if (earlyFinish) requestFinishSplash();
    if (pendingStatus) {
      splash.webContents.send(IPC.splashStatus, pendingStatus);
      pendingStatus = null;
    }
  });
  splash.on("closed", () => {
    splash = null;
  });
}

export function setSplashStatus(text: string): void {
  if (splash && splashShownAt) {
    splash.webContents.send(IPC.splashStatus, text);
  } else {
    pendingStatus = text;
  }
}

export function requestFinishSplash(): void {
  if (finishRequested) return;
  if (!splashShownAt) { earlyFinish = true; return; }
  finishRequested = true;
  const elapsed = Date.now() - splashShownAt;
  const wait = Math.max(0, SPLASH_MIN_MS - elapsed);
  setTimeout(finishSplash, wait);
}

function finishSplash(): void {
  if (finished) return;
  finished = true;
  try {
    splash?.webContents.send(IPC.splashDone);
  } catch {
    // окно заставки уже закрыто
  }
  setTimeout(() => {
    if (splash && !splash.isDestroyed()) splash.close();
    showMainWindow();
  }, SPLASH_FADE_MS);
}

// ---------- главное окно ----------

function windowIcon(): string | undefined {
  if (app.isPackaged) return undefined; // иконка встроена в exe
  return path.join(app.getAppPath(), "build", "icon.png");
}

export function createMainWindow(): BrowserWindow {
  main = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: MIN_W,
    minHeight: MIN_H,
    frame: false,
    show: false,
    backgroundColor: "#050505",
    autoHideMenuBar: true,
    icon: windowIcon(),
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      // троттлинг фонового окна оставляем включённым (по умолчанию): когда окно
      // свёрнуто/скрыто в трей, Chromium замирает rAF-циклы и CSS-анимации —
      // процесс не жжёт CPU в простое. Аудио при этом продолжает играть, а
      // медиа-клавиши работают через globalShortcut в main-процессе.
    },
  });
  main.setMenuBarVisibility(false);

  main.on("ready-to-show", () => {
    // окно показывается только после исчезновения заставки
  });
  main.on("maximize", () => notifyMaximized(true));
  main.on("unmaximize", () => notifyMaximized(false));
  main.on("closed", () => {
    main = null;
  });

  // «не закрывать, а сворачивать в трей»: читаем настройку на каждый close
  main.on("close", (event) => {
    if (quitting) return;
    const settings = readJson<Settings | null>("settings", null);
    if (settings?.ui?.closeToTray) {
      event.preventDefault();
      main?.hide();
    }
  });

  main.webContents.on("before-input-event", (_event, input) => {
    if (app.isPackaged) return;
    if (input.type === "keyDown" && input.key === "F12") {
      main?.webContents.toggleDevTools();
    }
  });

  if (app.isPackaged) {
    void main.loadFile(path.join(__dirname, "../renderer/index.html"));
  } else {
    void loadDevServer();
  }
  return main;
}

async function loadDevServer(attempt = 0): Promise<void> {
  if (!main) return;
  try {
    await main.loadURL(DEV_URL);
  } catch {
    if (attempt < 40) {
      setTimeout(() => void loadDevServer(attempt + 1), 500);
    }
  }
}

export function showMainWindow(): void {
  if (!main) return;
  const wasMaximized = main.isMaximized();
  if (!main.isVisible()) {
    main.show();
    main.webContents.send(IPC.winShown);
  }
  if (wasMaximized) main.maximize();
  main.focus();
}

export function getMainWindow(): BrowserWindow | null {
  return main;
}

export function notifyMaximized(maximized: boolean): void {
  if (!main || main.isDestroyed()) return;
  main.webContents.send(IPC.winMaximizedChanged, maximized);
}

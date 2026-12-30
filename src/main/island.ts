// Динамик-айленд: прозрачное окно поверх всех, видно когда приложение не в фокусе.
import fs from "node:fs";
import { app, BrowserWindow, globalShortcut, ipcMain, screen } from "electron";
import path from "node:path";
import { IPC } from "../shared/ipc";
import { getMainWindow } from "./window";
import { islandHtml } from "./islandHtml";

let win: BrowserWindow | null = null;
let ready = false;
let disposeTimer: ReturnType<typeof setTimeout> | undefined;
let state: unknown = null;
let dot = false;
let track = false;
let muted = false; // Ctrl+Alt+I
const dotFile = () => path.join(app.getPath("userData"), "island-dot");

function place(): void {
  const a = screen.getPrimaryDisplay().workArea;
  win?.setBounds(
    dot
      ? { x: a.x + 6, y: a.y + 6, width: 28, height: 28 }
      : { x: a.x + Math.round((a.width - 470) / 2), y: a.y + 4, width: 470, height: 224 },
  );
}

function sync(): void {
  const main = getMainWindow();
  const away = !main || !main.isVisible() || main.isMinimized() || !main.isFocused();
  // фокус на самом айленде не должен его прятать
  if (track && !muted && (away || win?.isFocused())) {
    if (disposeTimer) { clearTimeout(disposeTimer); disposeTimer = undefined; }
    if (!win) build();
    else if (ready && !win.isVisible()) {
      win.webContents.send("island:state", state);
      win.showInactive();
      win.webContents.send("island:show");
    }
  } else if (win) {
    if (win.isVisible()) win.hide();
    if (!disposeTimer) disposeTimer = setTimeout(() => {
      disposeTimer = undefined;
      if (win && !win.isVisible()) win.destroy();
    }, 60000);
  }
}

function build(): void {
  ready = false;
  win = new BrowserWindow({
    show: false, frame: false, transparent: true, resizable: false, movable: false,
    skipTaskbar: true, focusable: false, hasShadow: false, fullscreenable: false,
    webPreferences: { preload: path.join(__dirname, "../preload/island.js"), sandbox: true, spellcheck: false },
  });
  win.once("closed", () => { win = null; ready = false; });
  win.setAlwaysOnTop(true, "screen-saver");
  place();
  win.setIgnoreMouseEvents(!dot, { forward: true });
  win.webContents.on("did-finish-load", () => {
    ready = true;
    win?.webContents.send("island:mode", dot);
    sync();
  });
  void win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(islandHtml));
}

export function createIsland(): void {
  dot = fs.existsSync(dotFile()); // помним, что айленд скрыт
  globalShortcut.register("Control+Alt+I", () => { muted = !muted; sync(); });
  ipcMain.on("island:state", (_e, s) => {
    track = Boolean(s);
    state = s;
    if (s && ready && win?.isVisible()) win.webContents.send("island:state", s);
    if (!s || !win || !win.isVisible()) sync();
  });
  ipcMain.on("island:hover", (_e, on: boolean) => win?.setIgnoreMouseEvents(!on && !dot, { forward: true }));
  ipcMain.on("island:cmd", (_e, cmd: string) => getMainWindow()?.webContents.send(IPC.media, cmd));
  ipcMain.on("island:dot", (_e, on: boolean) => {
    dot = on;
    if (on) fs.writeFileSync(dotFile(), "");
    else fs.rmSync(dotFile(), { force: true });
    place();
    win?.setIgnoreMouseEvents(!on, { forward: true });
    win?.webContents.send("island:mode", on);
  });
  const main = getMainWindow();
  const check = () => { setImmediate(sync); };
  main?.on("show", check).on("hide", check).on("blur", check).on("focus", check)
    .on("minimize", check).on("restore", check);
  screen.on("display-metrics-changed", place);
  // иначе скрытое окно айленда не даст сработать window-all-closed
  getMainWindow()?.on("closed", () => {
    track = false;
    clearTimeout(disposeTimer);
    win?.destroy();
    win = null;
  });
}

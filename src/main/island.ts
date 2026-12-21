// Динамик-айленд: прозрачное окно поверх всех, видно когда приложение не в фокусе.
import { BrowserWindow, ipcMain, screen } from "electron";
import path from "node:path";
import { IPC } from "../shared/ipc";
import { getMainWindow } from "./window";
import { islandHtml } from "./islandHtml";

let win: BrowserWindow | null = null;
let dot = false;
let track = false;

function place(): void {
  const a = screen.getPrimaryDisplay().workArea;
  win?.setBounds(
    dot
      ? { x: a.x + 6, y: a.y + 6, width: 28, height: 28 }
      : { x: a.x + Math.round((a.width - 420) / 2), y: a.y + 4, width: 420, height: 180 },
  );
}

function sync(): void {
  if (!win || win.isDestroyed()) return;
  const main = getMainWindow();
  const away = !main || !main.isVisible() || main.isMinimized() || !main.isFocused();
  // фокус на самом айленде не должен его прятать
  if (track && (away || win.isFocused())) {
    if (!win.isVisible()) {
      win.showInactive();
      win.webContents.send("island:show");
    }
  } else win.hide();
}

export function createIsland(): void {
  win = new BrowserWindow({
    show: false, frame: false, transparent: true, resizable: false, movable: false,
    skipTaskbar: true, focusable: false, hasShadow: false, fullscreenable: false,
    webPreferences: { preload: path.join(__dirname, "../preload/island.js"), sandbox: true },
  });
  win.setAlwaysOnTop(true, "screen-saver");
  place();
  win.setIgnoreMouseEvents(true, { forward: true });
  void win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(islandHtml));

  ipcMain.on("island:state", (_e, s) => {
    track = Boolean(s);
    if (s) win?.webContents.send("island:state", s);
    sync();
  });
  ipcMain.on("island:hover", (_e, on: boolean) => win?.setIgnoreMouseEvents(!on && !dot, { forward: true }));
  ipcMain.on("island:cmd", (_e, cmd: string) => getMainWindow()?.webContents.send(IPC.media, cmd));
  ipcMain.on("island:dot", (_e, on: boolean) => {
    dot = on;
    place();
    win?.setIgnoreMouseEvents(!on, { forward: true });
    win?.webContents.send("island:mode", on);
  });
  setInterval(sync, 400);
  // иначе скрытое окно айленда не даст сработать window-all-closed
  getMainWindow()?.on("closed", () => win?.destroy());
}

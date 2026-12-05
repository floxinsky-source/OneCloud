// Трей: иконка в системном трее с меню плей/пауза/далее/назад/выход.
// Команды отправляются в renderer через IPC.media (там живёт плеер).
import { Menu, Tray, app, nativeImage } from "electron";
import path from "node:path";
import { IPC } from "../shared/ipc";
import { getMainWindow, setQuitting, showMainWindow } from "./window";

let tray: Tray | null = null;

/** В сборке иконка лежит рядом с main-бандлом (dist/main), в dev — в build/. */
export function trayIconPath(): string {
  return app.isPackaged ? path.join(__dirname, "icon.png") : path.join(app.getAppPath(), "build", "icon.png");
}

export function createTray(): void {
  if (tray) return;
  try {
    const icon = nativeImage.createFromPath(trayIconPath());
    tray = new Tray(icon.resize({ width: 16, height: 16 }));
  } catch (err) {
    console.log("[tray] не удалось создать иконку трея:", (err as Error).message);
    return;
  }
  tray.setToolTip("OneCloud music");

  const send = (cmd: "toggle" | "next" | "prev") => () => {
    getMainWindow()?.webContents.send(IPC.media, cmd);
  };

  const menu = Menu.buildFromTemplate([
    { label: "Открыть OneCloud music", click: () => showMainWindow() },
    { type: "separator" },
    { label: "Играть / Пауза", click: send("toggle") },
    { label: "Следующий трек", click: send("next") },
    { label: "Предыдущий трек", click: send("prev") },
    { type: "separator" },
    {
      label: "Выход",
      click: () => {
        setQuitting(true);
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);

  // клик по иконке — показать/спрятать окно
  tray.on("click", () => {
    const win = getMainWindow();
    if (!win) return;
    if (win.isVisible() && win.isFocused()) win.hide();
    else showMainWindow();
  });
  console.log("[tray] трей создан");
}

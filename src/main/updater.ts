// Автообновления через electron-updater + GitHub Releases.
// Feed берётся из electron-builder.yml (publish: provider: github) — перед сборкой
// укажите там своего owner/repo. В dev-режиме и без настроенного feed обновления
// просто не активируются (status: disabled), приложение работает как раньше.
import { app } from "electron";
import { autoUpdater } from "electron-updater";
import { IPC } from "../shared/ipc";
import type { UpdateState } from "../shared/ipc";
import { getMainWindow } from "./window";

let started = false;

function sendState(state: UpdateState): void {
  const win = getMainWindow();
  if (win && !win.isDestroyed()) win.webContents.send(IPC.updateState, state);
}

function withCurrent(state: UpdateState): UpdateState {
  return { ...state, current: app.getVersion() };
}

/** Подписывает события и запускает фоновые проверки (только в собранном приложении). */
export function initUpdater(): void {
  if (started || !app.isPackaged) return;
  started = true;

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = console;

  autoUpdater.on("checking-for-update", () => sendState(withCurrent({ status: "checking" })));
  autoUpdater.on("update-available", (info) => {
    sendState(withCurrent({ status: "available", version: info.version }));
  });
  autoUpdater.on("update-not-available", (info) => {
    sendState(withCurrent({ status: "none", version: info.version }));
  });
  autoUpdater.on("download-progress", (p) => {
    sendState(withCurrent({ status: "downloading", percent: Math.round(p.percent) }));
  });
  autoUpdater.on("update-downloaded", (info) => {
    sendState(withCurrent({ status: "downloaded", version: info.version }));
  });
  autoUpdater.on("error", (err) => {
    // нет сети / нет релиза на GitHub / не настроен feed — просто пишем в лог
    console.log(`[updater] ошибка проверки обновлений: ${err.message}`);
    sendState(withCurrent({ status: "error", message: err.message }));
  });

  // первая проверка — через 15с после старта, дальше каждые 6 часов
  setTimeout(() => void checkNow(), 15000);
  setInterval(() => void checkNow(), 6 * 60 * 60 * 1000);
}

/** Ручная проверка (кнопка в настройках). Никогда не бросает исключение. */
export async function checkNow(): Promise<UpdateState> {
  if (!app.isPackaged) return withCurrent({ status: "disabled" });
  try {
    const result = await autoUpdater.checkForUpdates();
    const version = result?.updateInfo?.version;
    const available = Boolean(result?.isUpdateAvailable);
    return withCurrent({ status: available ? "available" : "none", version });
  } catch (err) {
    return withCurrent({ status: "error", message: (err as Error).message });
  }
}

/** Перезапуск с установкой скачанного обновления. */
export function quitAndInstall(): void {
  try {
    autoUpdater.quitAndInstall();
  } catch {
    // установщик уже запущен или обновление не скачано — игнорируем
  }
}

// Аудит IPC-контракта: каждый канал из src/shared/ipc.ts должен иметь
// обработчик в src/main/index.ts и метод в src/preload/index.ts.
// Запуск: node scripts/audit-ipc.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const ipcSrc = fs.readFileSync(path.join(root, "src/shared/ipc.ts"), "utf8");
const mainSrc = fs.readFileSync(path.join(root, "src/main/index.ts"), "utf8");
const windowSrc = fs.readFileSync(path.join(root, "src/main/window.ts"), "utf8");
const traySrc = fs.readFileSync(path.join(root, "src/main/tray.ts"), "utf8");
const preloadSrc = fs.readFileSync(path.join(root, "src/preload/index.ts"), "utf8");

// имена каналов: name: "value"
const channels = [...ipcSrc.matchAll(/^\s{2}([A-Za-z0-9]+):\s*"([^"]+)"/gm)].map((m) => [m[1], m[2]]);
// события main -> renderer: main шлёт через webContents.send, renderer слушает через on*
const MAIN_TO_RENDERER = new Set(["winMaximizedChanged", "winShown", "media"]);

let problems = 0;
for (const [name, value] of channels) {
  // main: обработчики ipcMain.* в index.ts либо отправка webContents.send в window.ts / tray.ts
  const handledInMain =
    new RegExp(`ipcMain\\.(?:handle|on)\\(\\s*IPC\\.${name}`).test(mainSrc) ||
    (MAIN_TO_RENDERER.has(name) &&
      (new RegExp(`send\\(\\s*IPC\\.${name}`).test(windowSrc) || new RegExp(`send\\(IPC\\.${name}`).test(traySrc)));
  const bridged =
    new RegExp(`(?:\\b${name}\\s*:|IPC\\.${name}\\b)`).test(preloadSrc) || MAIN_TO_RENDERER.has(name);

  const ok = handledInMain && bridged;
  if (!ok) problems++;
  console.log(
    `${ok ? "OK  " : "FAIL"}  ${name.padEnd(20)} ${value.padEnd(26)} main:${handledInMain ? "+" : "-"} preload:${bridged ? "+" : "-"}`,
  );
}

console.log(problems ? `\n${problems} проблем(ы)` : "\nКонтракт IPC полный.");
process.exit(problems ? 1 : 0);

// Dev-режим: поднимает Vite-сервер, собирает main+preload и запускает Electron.
// Без shell:true у spawn: node 22+ ругается DEP0190 на «args + shell», поэтому
// дочерние процессы запускаются напрямую через process.execPath и абсолютные пути.
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);

// конфиги .ts собраны как CJS-файлы (в package.json нет "type":"module") — это
// разрешённый сценарий, глушим предупреждение Vite про configLoader: "native"
process.env.VITE_CONFIG_NATIVE_IGNORE_WARNING = "true";

const run = (cmd, args) =>
  new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: "inherit", cwd: root });
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`))));
  });

const viteBin = path.join(root, "node_modules", "vite", "bin", "vite.js");
if (!fs.existsSync(viteBin)) {
  console.error("[dev] не найден node_modules/vite/bin/vite.js — выполните npm ci");
  process.exit(1);
}

console.log("[dev] сборка main-процесса...");
await run(process.execPath, [viteBin, "build", "--config", "vite.main.config.mts"]);
console.log("[dev] сборка preload...");
await run(process.execPath, [path.join(root, "scripts", "build-preload.mjs")]);

console.log("[dev] запуск Vite-сервера...");
const server = await (async () => {
  const vite = await import("vite");
  return vite.createServer({ configFile: path.join(root, "vite.config.mts"), root });
})();
await server.listen(5173);
console.log("[dev] Vite готов на http://localhost:5173");

const electronPath = require("electron");
// OC_REMOTE_DEBUG_PORT: открыть CDP-порт для отладки/e2e-проверок (chrome-devtools-protocol)
const extraArgs = process.env.OC_REMOTE_DEBUG_PORT ? [`--remote-debugging-port=${process.env.OC_REMOTE_DEBUG_PORT}`] : [];
const child = spawn(electronPath, [...extraArgs, "."], { stdio: "inherit", cwd: root });
child.on("exit", () => {
  server.close();
  process.exit(0);
});

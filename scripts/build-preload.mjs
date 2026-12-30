// Сборка preload-скриптов (index, splash, island): отдельные проходы Vite, каждый вход —
// один самодостаточный CJS-файл. Чанки недопустимы: в sandbox-preload Electron
// относительные require не работают. Внешние зависимости — только electron.
import { build } from "vite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);

const preloadConfig = (entryName) => ({
  configFile: false,
  build: {
    outDir: "dist/preload",
    emptyOutDir: false,
    sourcemap: false,
    minify: false,
    target: "node20",
    copyPublicDir: false,
    lib: {
      entry: path.resolve(root, `src/preload/${entryName}.ts`),
      formats: ["cjs"],
      fileName: () => `${entryName}.js`,
    },
    rolldownOptions: {
      external: ["electron"],
      output: {
        codeSplitting: false,
      },
    },
  },
});

fs.rmSync(path.join(root, "dist/preload"), { recursive: true, force: true });

for (const name of ["index", "splash", "island"]) {
  console.log(`[preload] сборка ${name}...`);
  await build(preloadConfig(name));
}

// страховка: рядом с preload-файлами не должно быть никаких чанков
const outDir = path.join(root, "dist/preload");
const files = fs.readdirSync(outDir);
const unexpected = files.filter((f) => !["index.js", "splash.js", "island.js"].includes(f));
if (unexpected.length) {
  console.warn(`[preload] предупреждение: лишние файлы в dist/preload: ${unexpected.join(", ")}`);
} else {
  console.log("[preload] готово: index.js, splash.js, island.js — без чанков");
}

// иконка трея рядом с main-бандлом: в сборке asar путь __dirname/dist/main/icon.png
const traySrc = path.join(root, "build/icon.png");
const trayDst = path.join(root, "dist/main/icon.png");
if (fs.existsSync(traySrc)) {
  fs.copyFileSync(traySrc, trayDst);
  console.log("[tray] иконка скопирована в dist/main/icon.png");
} else {
  console.warn("[tray] build/icon.png не найден — трей в сборке будет без иконки");
}

// Заставка для dev-режима: renderer в dev раздаётся Vite-сервером, но окно splash
// грузится из файла dist/renderer/splash.html. Production-сборку (`vite build`) этот
// файл кладёт сама (с CSP и бандлом скрипта) — перезаписывать её нельзя, копируем
// только если сборки ещё не было (запуск dev без предварительного `npm run build`).
const splashSrc = path.join(root, "splash.html");
const splashDst = path.join(root, "dist/renderer", "splash.html");
if (fs.existsSync(splashSrc) && !fs.existsSync(splashDst)) {
  fs.mkdirSync(path.dirname(splashDst), { recursive: true });
  fs.copyFileSync(splashSrc, splashDst);
  console.log("[splash] splash.html скопирован в dist/renderer/splash.html (для dev)");
} else if (!fs.existsSync(splashSrc)) {
  console.warn("[splash] корневой splash.html не найден — заставка в dev не откроется");
}

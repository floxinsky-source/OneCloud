// Конфиг сборки preload-скриптов: два отдельных прохода (index и splash), каждый —
// единый самодостаточный CJS-файл без чанков (в sandbox-preload относительные
// require недоступны). Внешние — только electron.
import { defineConfig } from "vite";
import path from "node:path";

const preload = (entryName: string) =>
  defineConfig({
    build: {
      outDir: "dist/preload",
      emptyOutDir: false,
      sourcemap: false,
      minify: false,
      target: "node20",
      copyPublicDir: false,
      lib: {
        entry: path.resolve(__dirname, `src/preload/${entryName}.ts`),
        formats: ["cjs"],
        fileName: () => `${entryName}.js`,
      },
      rollupOptions: {
        external: ["electron"],
        output: {
          inlineDynamicImports: true,
        },
      },
    },
  });

export default [preload("index"), preload("splash")];

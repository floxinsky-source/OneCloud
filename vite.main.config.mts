// Конфиг сборки main-процесса: единый CJS-бандл без внешних node_modules.
import { defineConfig } from "vite";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: { "@shared": path.resolve(root, "src/shared") },
  },
  build: {
    outDir: "dist/main",
    emptyOutDir: true,
    sourcemap: false,
    minify: false,
    target: "node20",
    lib: {
      entry: path.resolve(root, "src/main/index.ts"),
      formats: ["cjs"],
      fileName: () => "index.js",
    },
    rolldownOptions: {
      external: [
        "electron",
        "ffmpeg-static",
        /^node:/,
        // Встроенные модули Node без префикса: soundcloud.ts требует "url", "fs",
        // "path", "stream", "child_process". Без external Vite подставляет браузерные
        // заглушки и пагинация поиска (new URL) ломается в рантайме main-процесса.
        "assert",
        "async_hooks",
        "buffer",
        "child_process",
        "cluster",
        "console",
        "constants",
        "crypto",
        "dgram",
        "diagnostics_channel",
        "dns",
        "domain",
        "events",
        "fs",
        "http",
        "http2",
        "https",
        "inspector",
        "module",
        "net",
        "os",
        "path",
        "perf_hooks",
        "process",
        "punycode",
        "querystring",
        "readline",
        "repl",
        "stream",
        "string_decoder",
        "timers",
        "tls",
        "tty",
        "url",
        "util",
        "v8",
        "vm",
        "worker_threads",
        "zlib",
      ],
    },
  },
});

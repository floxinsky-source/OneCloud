// Конфиг renderer-сборки (React + Tailwind). Заставка и главное окно собираются вместе.
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

// CSP вшивается в index.html/splash.html только в prod-сборке: в dev Vite-HMR
// требует inline-скрипты и ws-подключение, которые strict-CSP заблокировал бы.
// blob: в script-src/worker-src нужен для питч-ворклета (AudioWorklet addModule
// из Blob URL), media-src blob: — для MSE-потоков hls.js.
const CSP = [
  "default-src 'self'",
  "script-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' https: data: blob:",
  "media-src 'self' https: blob: data:",
  "font-src 'self' data:",
  "connect-src 'self' https:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
].join("; ");

/** Вшивает CSP-мету в HTML только при build (в dev-сервере не трогает). */
function cspPlugin(): Plugin {
  return {
    name: "oc-csp",
    transformIndexHtml(html, ctx) {
      if (ctx.server) return html; // dev: HMR без CSP
      return html.replace(
        "</head>",
        `    <meta http-equiv="Content-Security-Policy" content="${CSP}" />\n  </head>`,
      );
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss(), cspPlugin()],
  resolve: {
    alias: { "@shared": path.resolve(__dirname, "src/shared") },
  },
  build: {
    outDir: "dist/renderer",
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, "index.html"),
        splash: path.resolve(__dirname, "splash.html"),
      },
    },
  },
});

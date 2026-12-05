// Отдельный конфиг для unit-тестов (не влияет на сборку приложения).
// Тестируется чистая логика: LRC/тайминги (shared/lrc), подбор кандидатов
// (shared/lyricsMatch), математика цвета (renderer/lib/paletteColor).
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});

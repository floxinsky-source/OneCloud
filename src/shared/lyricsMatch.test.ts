// Тесты подбора кандидатов текста (главные регрессии из runLyricsSelfTests + extras).
import { describe, expect, it } from "vitest";
import { cleanTitle, detectCover, normalizeText, scoreCandidate, splitArtistTitle, titleSim } from "./lyricsMatch";

describe("normalizeText / cleanTitle", () => {
  it("нижний регистр, ё→е, без пунктуации", () => {
    expect(normalizeText("ЗаёБало!!!")).toBe("заебало");
    expect(normalizeText("Émile — Née")).toBe("emile nee");
  });

  it("чистит (prod.), (Official Audio), feat.", () => {
    expect(cleanTitle("Песня (prod. by beatmaker)")).toBe("Песня");
    expect(cleanTitle("Песня (Official Audio)")).toBe("Песня");
    expect(cleanTitle("Песня feat. Кто-то")).toBe("Песня");
  });

  it("разбивает «Артист - Трек»", () => {
    expect(splitArtistTitle("dabbackwood - заебало")).toEqual({ artist: "dabbackwood", title: "заебало" });
  });
});

describe("titleSim", () => {
  it("чужие названия не похожи (главный кейс «заебало» vs «Бесы»)", () => {
    expect(titleSim("заебало", "Бесы")).toBeLessThan(0.2);
  });

  it("то же название = 1, с пунктуацией = 1", () => {
    expect(titleSim("заебало", "Заебало")).toBe(1);
    expect(titleSim("Пожалуйста, только не домой", "пожалуйста только не домой")).toBe(1);
  });

  it("короткие названия — только точное совпадение", () => {
    expect(titleSim("Бесы", "Мои бесы")).toBe(0);
  });

  it("транслит: кириллица совпадает с латиницей из LRCLIB", () => {
    expect(titleSim("Всех убило солью", "Vseh ubilo solyu")).toBeGreaterThanOrEqual(0.9);
    expect(titleSim("Некий Парень", "Nekiy Paren")).toBeGreaterThanOrEqual(0.9);
    // «Vsekh» (ГОСТ) против нашего «Vseh» — всё равно выше порога допуска
    expect(titleSim("Всех убило солью", "Vsekh ubilo solyu")).toBeGreaterThanOrEqual(0.8);
  });

  it("разные песни не совпадают даже в транслите", () => {
    expect(titleSim("заебало", "besy")).toBeLessThan(0.3);
  });
});

describe("scoreCandidate", () => {
  it("латинская запись LRCLIB проходит для русского трека (транслит-матчинг)", () => {
    const r = scoreCandidate(
      { trackName: "Vseh ubilo solyu", artistName: "Nekiy Paren", duration: 165, plainLyrics: "text" },
      { title: "Некий Парень - Всех убило солью", artist: "Некий Парень", durationSec: 165, isCover: false },
    );
    expect(r.titleSim).toBeGreaterThanOrEqual(0.72);
    expect(r.pass).toBe(true);
  });

  it("чужой текст не проходит даже с идеальной длительностью", () => {
    const r = scoreCandidate(
      { trackName: "Бесы", artistName: "dskml", duration: 92, syncedLyrics: "[00:01.00] x" },
      { title: "заебало - dabbackwood, volhey", artist: "dskml", durationSec: 92, isCover: false },
    );
    expect(r.pass).toBe(false);
  });

  it("другая песня того же артиста не проходит", () => {
    const r = scoreCandidate(
      { trackName: "dabbackwood, volhey - кошмары", artistName: "dabbackwood", duration: 150, syncedLyrics: "[00:01.00] x" },
      { title: "заебало - dabbackwood, volhey", artist: "dskml", durationSec: 92, isCover: false },
    );
    expect(r.pass).toBe(false);
  });

  it("правильный кандидат проходит", () => {
    const r = scoreCandidate(
      { trackName: "Заебало", artistName: "dskml", duration: 92, syncedLyrics: "[00:01.00] x" },
      { title: "заебало - dabbackwood, volhey", artist: "dskml", durationSec: 92, isCover: false },
    );
    expect(r.pass).toBe(true);
    expect(r.synced).toBe(true);
  });

  it("длительность не спасает кандидата с плохим названием", () => {
    const r = scoreCandidate(
      { trackName: "Совсем другое", artistName: "dskml", duration: 92 },
      { title: "заебало", artist: "dskml", durationSec: 92, isCover: false },
    );
    expect(r.pass).toBe(false);
  });

  it("кандидат без синхронных таймингов получает меньше баллов", () => {
    const withSync = scoreCandidate(
      { trackName: "Заебало", artistName: "dskml", duration: 92, syncedLyrics: "[00:01.00] x" },
      { title: "заебало", artist: "dskml", durationSec: 92, isCover: false },
    );
    const plainOnly = scoreCandidate(
      { trackName: "Заебало", artistName: "dskml", duration: 92, plainLyrics: "x" },
      { title: "заебало", artist: "dskml", durationSec: 92, isCover: false },
    );
    expect(plainOnly.score).toBeLessThan(withSync.score);
  });
});

describe("detectCover", () => {
  it("(cover by X) распознаётся, оригинал извлекается", () => {
    const cov = detectCover("Кукушка - Виктор Цой (cover by Кто-то)");
    expect(cov.isCover).toBe(true);
    expect(cov.title.includes("Кукушка")).toBe(true);
    expect(/cover/i.test(cov.title)).toBe(false);
  });

  it("«кавер на X» даёт подсказку артиста", () => {
    const cov = detectCover("Птица (кавер на ДДТ)");
    expect(cov.isCover).toBe(true);
    expect(cov.artistHint).toBe("ДДТ");
  });
});

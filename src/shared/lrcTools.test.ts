import { describe, expect, it } from "vitest";
import { detectSpeedRatio, isSpeedVariantTitle, parseChapters, scaleLrcTimestamps } from "./lrcTools";

describe("scaleLrcTimestamps", () => {
  it("масштабирует тайминги speed-up (x1.25): 60с -> 75с", () => {
    const src = "[00:60.00]Первая строка";
    expect(scaleLrcTimestamps(src, 1.25)).toBe("[01:15.00]Первая строка");
  });

  it("сохраняет текст и порядок строк, обрабатывает несколько тегов", () => {
    const src = "[00:10.00][00:20.00]Припев\n[00:40.50]Куплет";
    const out = scaleLrcTimestamps(src, 1.5);
    expect(out.split("\n")).toEqual(["[00:15.00][00:30.00]Припев", "[01:00.75]Куплет"]);
  });

  it("не трогает строки без тегов и пустые", () => {
    expect(scaleLrcTimestamps("Просто текст\n\nвторая", 2)).toBe("Просто текст\n\nвторая");
  });

  it("ratio 1 возвращает исходный текст", () => {
    const src = "[00:30.00]Строка";
    expect(scaleLrcTimestamps(src, 1)).toBe(src);
  });

  it("корректно обрабатывает часы и тысячные доли", () => {
    const out = scaleLrcTimestamps("[61:01.123]x", 2);
    expect(out).toBe("[122:02.246]x");
  });

  it("переносит через минуту с нулём (padStart)", () => {
    expect(scaleLrcTimestamps("[00:59.00]a", 2)).toBe("[01:58.00]a");
  });
});

describe("detectSpeedRatio", () => {
  it("считает коэффициент для speed-up-названия с кандидатом оригинала", () => {
    // трек 150с (speed up), оригинал 120с -> 1.25
    expect(detectSpeedRatio(150_000, 120, "Track Name (speed up)")).toBeCloseTo(1.25);
  });

  it("возвращает 1 без маркера скорости", () => {
    expect(detectSpeedRatio(150_000, 120, "Обычный трек")).toBe(1);
  });

  it("возвращает 1, если длительности почти совпадают", () => {
    expect(detectSpeedRatio(150_000, 148, "Track (slowed + reverb)")).toBe(1);
  });

  it("возвращает 1 при абсурдной разнице (другой трек)", () => {
    expect(detectSpeedRatio(60_000, 20, "Track speed up")).toBe(1);
  });

  it("возвращает 1 без длительности кандидата", () => {
    expect(detectSpeedRatio(150_000, undefined, "Track speed up")).toBe(1);
  });
});

describe("isSpeedVariantTitle", () => {
  it("узнаёт популярные маркеры", () => {
    expect(isSpeedVariantTitle("Song (speed up)")).toBe(true);
    expect(isSpeedVariantTitle("Song - slowed + reverb")).toBe(true);
    expect(isSpeedVariantTitle("Song nightcore mix")).toBe(true);
    expect(isSpeedVariantTitle("Song (sped up)")).toBe(true);
    expect(isSpeedVariantTitle("Обычная песня")).toBe(false);
  });
});

describe("parseChapters", () => {
  it("разбирает описание микса в главы", () => {
    const desc = "Треклист:\n00:00 Intro\n[12:34] Drop\n1:02:10 Вторая часть\n\nПодписывайтесь";
    const chapters = parseChapters(desc);
    expect(chapters).toEqual([
      { time: 0, label: "Intro" },
      { time: 12 * 60 * 1000 + 34 * 1000, label: "Drop" },
      { time: 3730 * 1000, label: "Вторая часть" },
    ]);
  });

  it("понимает тире и скобки в подписи", () => {
    const chapters = parseChapters("00:00 - Начало\n03:20 — Брейкдаун");
    expect(chapters[0].label).toBe("Начало");
    expect(chapters[1].label).toBe("Брейкдаун");
    expect(chapters[1].time).toBe(200_000);
  });

  it("сортирует по времени и выкидывает дубли", () => {
    const chapters = parseChapters("02:00 B\n00:30 A\n02:00 B");
    expect(chapters.map((c) => c.label)).toEqual(["A", "B"]);
  });

  it("пустое описание и мусор дают пустой список", () => {
    expect(parseChapters(null)).toEqual([]);
    expect(parseChapters("")).toEqual([]);
    expect(parseChapters("обычный текст без таймкодов")).toEqual([]);
  });
});

// Тесты чистой логики таймингов: parseLrc, polishTimings, estimateSynced.
import { describe, expect, it } from "vitest";
import { estimateSynced, parseLrc, plainToLines, polishTimings } from "./lrc";
import type { LyricsLine } from "./types";

const lrc = (lines: string[]): string => lines.join("\n");

describe("parseLrc", () => {
  it("парсит миллисекундные теги", () => {
    const lines = parseLrc(lrc(["[00:01.00] первая", "[00:03.50] вторая"]));
    expect(lines).toHaveLength(2);
    expect(lines[0].time).toBeCloseTo(1, 5);
    expect(lines[1].time).toBeCloseTo(3.5, 5);
    expect(lines[0].words.length).toBe(1);
    expect(lines[0].words[0].start).toBeCloseTo(1, 5);
  });

  it("дробная часть «:5» трактуется как 500 мс, а не 5 мс", () => {
    const lines = parseLrc(lrc(["[01:02:5] тест"]));
    expect(lines[0].time).toBeCloseTo(62.5, 3);
  });

  it("несколько тегов на строке дают несколько записей", () => {
    const lines = parseLrc(lrc(["[00:01.00][00:10.00] припев"]));
    expect(lines).toHaveLength(2);
    expect(lines[0].time).toBeCloseTo(1, 5);
    expect(lines[1].time).toBeCloseTo(10, 5);
    expect(lines[1].text).toBe("припев");
  });

  it("строки без тегов и метатеги игнорируются", () => {
    const lines = parseLrc(lrc(["[ti:Название]", "просто строка", "[00:02.00] текст"]));
    expect(lines).toHaveLength(1);
    expect(lines[0].text).toBe("текст");
  });

  it("записи сортируются по времени даже из перепутанного файла", () => {
    const lines = parseLrc(lrc(["[00:20.00] конец", "[00:05.00] начало"]));
    expect(lines[0].text).toBe("начало");
    expect(lines[1].text).toBe("конец");
  });

  it("слова внутри строки монотонны и не выходят за границу следующей строки", () => {
    const lines = parseLrc(
      lrc(["[00:05.00] мы входим в этот дом один раз", "[00:10.00] следующая строка"]),
    );
    const words = lines[0].words;
    expect(words.length).toBe(7);
    for (let i = 1; i < words.length; i++) {
      expect(words[i].start).toBeGreaterThanOrEqual(words[i - 1].end - 1e-9);
    }
    for (const w of words) {
      expect(w.end).toBeLessThanOrEqual(10 + 1e-9);
      expect(w.start).toBeGreaterThanOrEqual(5 - 1e-9);
    }
  });
});

describe("polishTimings", () => {
  const mkLine = (time: number, text: string): LyricsLine => ({
    time,
    text,
    words: [{ word: text, start: time, end: time + 1 }],
  });

  it("дропает скачки времени назад", () => {
    const input = [mkLine(5, "а"), mkLine(3, "назад"), mkLine(10, "б")];
    const lines = polishTimings(input, 60);
    expect(lines.map((l) => l.text)).toEqual(["а", "б"]);
  });

  it("дропает строки за пределами трека", () => {
    const lines = polishTimings(parseLrc(lrc(["[00:05.00] а", "[03:00.00] далеко"])), 60);
    expect(lines.map((l) => l.text)).toEqual(["а"]);
  });

  it("сжимает тайминги sped up-версии (текст залезает в аутро)", () => {
    // трек 180с, текст кончается на 179с (оригинал на 200с)
    const input = [mkLine(10, "раз"), mkLine(90, "два"), mkLine(179, "три")];
    const out = polishTimings(input, 180);
    const last = out[out.length - 1].time;
    // после сжатия последняя строка должна уехать назад, к правдоподобному концу (~173с)
    expect(last).toBeLessThan(176);
    expect(last).toBeGreaterThan(150);
  });

  it("НЕ растягивает тайминги при коротком положительном дрейфе (нормальное аутро)", () => {
    // трек 180с, текст честно кончается на 167с — типичное аутро 13с
    const input = [mkLine(10, "раз"), mkLine(80, "два"), mkLine(167, "три")];
    const out = polishTimings(input, 180);
    expect(out[out.length - 1].time).toBeCloseTo(167, 1);
  });

  it("растягивает только при большом дрейфе (текст кончается подозрительно рано)", () => {
    // трек 200с, текст кончается на 140с — дрейф 52с (>= 6с, < 35% длительности)
    const input = [mkLine(5, "раз"), mkLine(70, "два"), mkLine(140, "три")];
    const out = polishTimings(input, 200);
    const last = out[out.length - 1].time;
    expect(last).toBeGreaterThan(140);
    // растяжение ограничено k <= 1.15
    expect(last).toBeLessThan(170);
  });

  it("не масштабирует дрейф больше 35% длительности (слишком ненадёжные данные)", () => {
    const input = [mkLine(5, "раз"), mkLine(50, "два"), mkLine(100, "три")];
    const out = polishTimings(input, 200);
    expect(out[out.length - 1].time).toBeCloseTo(100, 1);
  });

  it("первая строка не срабатывает в первые мгновения длинного трека", () => {
    const out = polishTimings([mkLine(0.2, "старт"), mkLine(30, "дальше")], 120);
    expect(out[0].time).toBeGreaterThanOrEqual(1.2);
  });
});

describe("estimateSynced", () => {
  it("распределяет строки монотонно внутри длительности", () => {
    const plain = plainToLines("раз\nдва\nтри\nчетыре");
    const lines = estimateSynced(plain.map((l) => l.text).join("\n"), 120_000);
    expect(lines).toHaveLength(4);
    for (let i = 1; i < lines.length; i++) {
      expect(lines[i].time).toBeGreaterThan(lines[i - 1].time);
    }
    expect(lines[0].time).toBeGreaterThan(120 * 0.02);
    expect(lines[3].time).toBeLessThan(120);
  });

  it("пустой текст даёт пустой результат", () => {
    expect(estimateSynced("\n\n  \n", 100_000)).toEqual([]);
  });

  it("пауза между строфами: вторая строфа начинается позже, чем без разрыва", () => {
    const withBreak = estimateSynced("раз\nдва\n\nтри\nчетыре", 120_000);
    const noBreak = estimateSynced("раз\nдва\nтри\nчетыре", 120_000);
    // «три» во втором варианте начинается раньше — пауза строфы его отодвинула
    expect(withBreak[2].time).toBeGreaterThan(noBreak[2].time);
    for (let i = 1; i < withBreak.length; i++) {
      expect(withBreak[i].time).toBeGreaterThan(withBreak[i - 1].time);
    }
  });

  it("подсказка vocalStart сдвигает начало текста на конец вступления", () => {
    const lines = estimateSynced("раз\nдва\nтри\nчетыре", 180_000, { vocalStart: 30, vocalEnd: 172 });
    expect(lines[0].time).toBeGreaterThanOrEqual(29.5);
    expect(lines[3].time).toBeLessThanOrEqual(172);
    expect(lines[3].time).toBeGreaterThan(lines[0].time);
  });

  it("число пауз равно числу строф — строфы раскладываются по реальным границам", () => {
    // 2 строфы × 2 строки, одна пауза на 60-й секунде
    const lines = estimateSynced("раз\nдва\n\nтри\nчетыре", 120_000, {
      vocalStart: 1,
      vocalEnd: 118,
      boundaries: [60],
    });
    // первая строфа целиком до границы, вторая — после
    expect(lines[1].time).toBeLessThan(60);
    expect(lines[2].time).toBeGreaterThanOrEqual(59.5);
    expect(lines[3].time).toBeGreaterThan(lines[2].time);
  });

  it("число пауз близко к числу строк — строки привязываются к ближайшим границам", () => {
    const lines = estimateSynced("раз\nдва\nтри\nчетыре", 120_000, {
      vocalStart: 1,
      vocalEnd: 118,
      boundaries: [31, 61, 91],
    });
    expect(lines[0].time).toBeLessThan(32);
    expect(lines[1].time).toBeGreaterThan(29);
    expect(lines[1].time).toBeLessThan(63);
    expect(lines[3].time).toBeGreaterThan(88);
  });

  it("строка-тег и пустые строки не попадают в результат", () => {
    const lines = estimateSynced("[00:00.00]\n\nраз\nдва\n", 60_000);
    expect(lines.map((l) => l.text)).toEqual(["раз", "два"]);
  });
});

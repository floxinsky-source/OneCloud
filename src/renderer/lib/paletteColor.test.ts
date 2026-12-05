// Тесты математики цвета палитры (вынесена в paletteColor — без DOM/node-vibrant).
import { describe, expect, it } from "vitest";
import {
  contrast,
  ensureTextOnAccent,
  hexToRgb,
  hslToRgb,
  isVivid,
  paletteFromHexes,
  rgbTripleOf,
  rgbToHsl,
  DEFAULT_PALETTE,
} from "./paletteColor";

describe("конвертация цветов", () => {
  it("hex → rgb", () => {
    expect(hexToRgb("E10613")).toEqual([225, 6, 19]);
    expect(hexToRgb("#FF5C5C")).toEqual([255, 92, 92]);
  });

  it("rgb → hsl → rgb — круговая конвертация", () => {
    const rgb: [number, number, number] = [225, 6, 19];
    const back = hslToRgb(rgbToHsl(rgb)).map((v) => Math.round(v));
    expect(back).toEqual(rgb);
  });
});

describe("контраст текста на акценте", () => {
  it("гарантирует 4.5:1 для белого ИЛИ чёрного", () => {
    for (const hex of ["E10613", "FFD400", "00FF66", "888888", "C0FFEE", "101010"]) {
      const { accent, text } = ensureTextOnAccent(hexToRgb(hex));
      const acc = accent.map((v) => Math.round(v)) as [number, number, number];
      const t = text.match(/\d+/g)?.map(Number) as [number, number, number];
      const c = contrast(acc, t);
      expect(c).toBeGreaterThanOrEqual(4.49);
    }
  });
});

describe("isVivid / paletteFromHexes", () => {
  it("серый цвет не считается живым — fallback на фирменный красный", () => {
    expect(isVivid(hexToRgb("888888"))).toBe(false);
    const pal = paletteFromHexes("888888", null, null, null);
    expect(pal.fallback).toBe(true);
    expect(pal.accent).toBe(DEFAULT_PALETTE.accent);
  });

  it("живой цвет даёт полную палитру без fallback", () => {
    const pal = paletteFromHexes("2266FF", "AA22FF", "001133", "88BBFF");
    expect(pal.fallback).toBeUndefined();
    expect(pal.accent).toMatch(/^rgb\(/);
    expect(pal.textOnAccent).toMatch(/^rgb\(/);
    for (const key of ["accent2", "dark", "mid", "light", "glow"] as const) {
      expect(pal[key]).toMatch(/^rgb\(/);
    }
  });
});

describe("rgbTripleOf", () => {
  it("извлекает тройку из rgb()-строки", () => {
    expect(rgbTripleOf("rgb(225, 6, 19)")).toBe("225, 6, 19");
  });

  it("мусор даёт дефолтный акцент", () => {
    expect(rgbTripleOf("бред")).toBe("225, 6, 19");
  });
});

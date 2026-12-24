import { describe, expect, it } from "vitest";
import { getThemePreset, rgbTripleOf, THEME_PRESETS, themeVars } from "./themePresets";

describe("THEME_PRESETS", () => {
  it("содержит 5 пресетов с уникальными id", () => {
    expect(THEME_PRESETS).toHaveLength(5);
    expect(new Set(THEME_PRESETS.map((p) => p.id)).size).toBe(5);
  });

  it("дефолт — Blood Red на чёрном фоне", () => {
    expect(getThemePreset("blood").bg).toBe("#050505");
    expect(getThemePreset("unknown-id")).toBe(THEME_PRESETS[0]);
    expect(getThemePreset(undefined)).toBe(THEME_PRESETS[0]);
  });

  it("AMOLED — чистый чёрный", () => {
    expect(getThemePreset("amoled").bg).toBe("#000000");
  });

  it("у всех пресетов валидные HEX-цвета превью", () => {
    for (const p of THEME_PRESETS) {
      for (const c of p.preview) expect(/^#[0-9a-f]{6}$/i.test(c)).toBe(true);
      expect(/^#[0-9a-f]{6}$/i.test(p.bg)).toBe(true);
    }
  });
});

describe("themeVars", () => {
  it("ставит фон, глоу и акцент, когда нет переопределения от пользователя", () => {
    const carbon = getThemePreset("carbon");
    const vars = themeVars(carbon, null);
    expect(vars["--oc-bg"]).toBe("#0a0a0b");
    expect(vars["--oc-glow-scale"]).toBe("0.35");
    expect(vars["--oc-accent"]).toBe("#a3a3ad");
    expect(vars["--oc-accent-rgb"]).toBe("163, 163, 173");
  });

  it("явный акцент пользователя (accentPreset) побеждает акцент пресета", () => {
    const mono = getThemePreset("mono");
    const vars = themeVars(mono, "#c4000f");
    expect(vars["--oc-accent"]).toBe("#c4000f");
    expect(vars["--oc-accent-rgb"]).toBe("196, 0, 15");
  });

  it("Blood не подменяет пользовательский авто-акцент", () => {
    const blood = getThemePreset("blood");
    const vars = themeVars(blood, null);
    expect(vars["--oc-accent"]).toBeUndefined();
    expect(vars["--oc-accent-rgb"]).toBeUndefined();
  });
});

describe("rgbTripleOf", () => {
  it("переводит hex в тройку rgb", () => {
    expect(rgbTripleOf("#c4000f")).toBe("196, 0, 15");
    expect(rgbTripleOf("#E10613")).toBe("225, 6, 19");
  });
  it("понимает rgb() и даёт безопасный дефолт на мусоре", () => {
    expect(rgbTripleOf("rgb(10, 20, 30)")).toBe("10, 20, 30");
    expect(rgbTripleOf("not-a-color")).toBe("225, 6, 19");
  });
});

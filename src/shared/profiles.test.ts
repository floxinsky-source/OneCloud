import { describe, expect, it } from "vitest";
import { profileOverrides, profileAllows, recommendProfile } from "./profiles";

const GB = 1024 * 1024 * 1024;

describe("recommendProfile", () => {
  it("рекомендует Ultra-Lite на слабых машинах (≤4 ГБ)", () => {
    expect(recommendProfile(4 * GB)).toBe("ultra");
    expect(recommendProfile(2 * GB)).toBe("ultra");
    expect(recommendProfile(4.5 * GB)).toBe("ultra");
  });

  it("рекомендует Lite на средних (≤8 ГБ)", () => {
    expect(recommendProfile(8 * GB)).toBe("lite");
    expect(recommendProfile(6 * GB)).toBe("lite");
  });

  it("рекомендует Classic на мощных (>8 ГБ)", () => {
    expect(recommendProfile(16 * GB)).toBe("classic");
    expect(recommendProfile(32 * GB)).toBe("classic");
  });

  it("на неизвестной памяти безопасно рекомендует Lite", () => {
    expect(recommendProfile(null)).toBe("lite");
    expect(recommendProfile(0)).toBe("lite");
    expect(recommendProfile(undefined)).toBe("lite");
  });
});

describe("profileOverrides", () => {
  it("Ultra-Lite глушит фон и пульс акцента", () => {
    expect(profileOverrides("ultra")).toEqual({ bgAnimations: false, blurIntensity: 0.4, accentPulse: false });
  });
  it("Classic возвращает полный вид", () => {
    expect(profileOverrides("classic")).toEqual({ bgAnimations: true, blurIntensity: 1, accentPulse: true });
  });
});

describe("profileAllows", () => {
  it("Classic разрешает всё", () => {
    for (const f of ["visualizer", "accentPulse", "islandLyric", "liquidBar"] as const) {
      expect(profileAllows("classic", f)).toBe(true);
    }
  });
  it("Lite оставляет айленд-караоке и пульс, но отключает визуализатор и жидкий бар", () => {
    expect(profileAllows("lite", "islandLyric")).toBe(true);
    expect(profileAllows("lite", "accentPulse")).toBe(true);
    expect(profileAllows("lite", "visualizer")).toBe(true);
    expect(profileAllows("lite", "liquidBar")).toBe(false);
  });
  it("Ultra-Lite глушит всё перечисленное", () => {
    for (const f of ["visualizer", "accentPulse", "islandLyric", "liquidBar"] as const) {
      expect(profileAllows("ultra", f)).toBe(f === "islandLyric");
    }
  });
});

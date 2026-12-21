// Чистая математика цвета для палитры обложки: hex/rgb/hsl, контраст 4.5:1,
// сборка палитры изhex-кандидатов Vibrant. Без DOM и node-vibrant — тестируется
// через vitest напрямую (вынесено из lib/palette.ts).
import type { TrackPalette } from "../../shared/types";

export type Rgb = [number, number, number];

export const BRAND_RED: TrackPalette = {
  accent: "rgb(225, 6, 19)",
  accent2: "rgb(255, 92, 92)",
  dark: "rgb(20, 8, 10)",
  mid: "rgb(120, 6, 16)",
  light: "rgb(255, 120, 128)",
  textOnAccent: "rgb(255, 255, 255)",
  glow: "rgb(150, 8, 20)",
  fallback: true,
};

/** Палитра без обложки (фирменный красный) — используется как дефолт в сторе. */
export const DEFAULT_PALETTE: TrackPalette = BRAND_RED;

export function hexToRgb(hex: string): Rgb {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export function rgbCss([r, g, b]: Rgb): string {
  return `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
}

export function rgbTriple([r, g, b]: Rgb): string {
  return `${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}`;
}

export function rgbToHsl([r, g, b]: Rgb): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;
  return [h, s, l];
}

export function hslToRgb([h, s, l]: [number, number, number]): Rgb {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue = (t: number): number => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [hue(h + 1 / 3) * 255, hue(h) * 255, hue(h - 1 / 3) * 255];
}

export function shift(hsl: [number, number, number], dl: number, ds = 0): Rgb {
  return hslToRgb([hsl[0], Math.min(1, Math.max(0, hsl[1] + ds)), Math.min(1, Math.max(0, hsl[2] + dl))]);
}

export function luminance([r, g, b]: Rgb): number {
  const f = (c: number) => {
    c /= 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function contrast(a: Rgb, b: Rgb): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const WHITE: Rgb = [255, 255, 255];
const NEAR_BLACK: Rgb = [16, 10, 11];

/** Текст на акценте: белый или почти чёрный, при необходимости подгоняем яркость акцента до 4.5:1. */
export function ensureTextOnAccent(accent: Rgb): { accent: Rgb; text: string } {
  const hsl = rgbToHsl(accent);
  let cur = accent;
  let text = contrast(cur, WHITE) >= 4.5 ? rgbCss(WHITE) : contrast(cur, NEAR_BLACK) >= 4.5 ? rgbCss(NEAR_BLACK) : null;
  if (!text) {
    // слишком светлый для белого и слишком тёмный для чёрного — сажаем в середину
    for (let i = 0; i < 8 && !text; i++) {
      cur = shift(hsl, (hsl[2] > 0.62 ? -0.06 : 0.06) * (i + 1));
      text = contrast(cur, WHITE) >= 4.5 ? rgbCss(WHITE) : contrast(cur, NEAR_BLACK) >= 4.5 ? rgbCss(NEAR_BLACK) : null;
    }
    if (!text) text = rgbCss(WHITE);
  }
  return { accent: cur, text };
}

/** Живой ли цвет: достаточная насыщенность и не слишком тёмный/светлый. */
export function isVivid(rgb: Rgb): boolean {
  const [, s, l] = rgbToHsl(rgb);
  return s >= 0.16 && l >= 0.12 && l <= 0.82;
}

export function paletteFromHexes(main: string | null, second: string | null, darkHex: string | null, lightHex: string | null): TrackPalette {
  if (!main) return { ...BRAND_RED };
  const accent0 = hexToRgb(main);
  if (!isVivid(accent0)) return { ...BRAND_RED };
  const hsl = rgbToHsl(accent0);
  // поднимаем выразительность: акцент не темнее 0.42 и не бледнее 0.6
  const fixed = shift(hsl, hsl[2] < 0.42 ? 0.46 - hsl[2] : hsl[2] > 0.62 ? 0.55 - hsl[2] : 0, hsl[1] < 0.3 ? 0.3 - hsl[1] : 0);
  const { accent, text } = ensureTextOnAccent(fixed);
  const accentArr: Rgb = accent;
  const accentHsl = rgbToHsl(accentArr);

  const secondRgb: Rgb = second && isVivid(hexToRgb(second)) ? hexToRgb(second) : shift(accentHsl, 0.08, -0.12);
  const darkRgb: Rgb = darkHex ? hexToRgb(darkHex) : shift(accentHsl, -Math.max(0.24, accentHsl[2] - 0.16));
  const midRgb: Rgb = shift(accentHsl, -Math.max(0.12, accentHsl[2] * 0.5));
  const lightRgb: Rgb = lightHex && isVivid(hexToRgb(lightHex)) ? hexToRgb(lightHex) : shift(accentHsl, Math.max(0.18, 0.82 - accentHsl[2]), 0.05);

  return {
    accent: rgbCss(accentArr),
    accent2: rgbCss(secondRgb),
    dark: rgbCss(darkRgb),
    mid: rgbCss(midRgb),
    light: rgbCss(lightRgb),
    textOnAccent: text,
    glow: rgbCss(shift(rgbToHsl(midRgb), -0.05)),
  };
}

export const PALETTE_CSS_DEFAULTS = {
  accent: rgbTriple(hexToRgb("E10613")),
  accent2: rgbTriple(hexToRgb("FF5C5C")),
};

/** r, g, b из "rgb(1, 2, 3)" / "rgb(r, g, b)". */
export function rgbTripleOf(cssColor: string): string {
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(cssColor);
  if (hex) return hex.slice(1).map((h) => parseInt(h, 16)).join(", ");
  const nums = cssColor.match(/\d+/g);
  return nums && nums.length >= 3 ? `${nums[0]}, ${nums[1]}, ${nums[2]}` : PALETTE_CSS_DEFAULTS.accent;
}

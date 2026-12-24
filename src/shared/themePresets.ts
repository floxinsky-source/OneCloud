// Пресеты тем оформления. База OneCloud — кроваво-красный + чёрный; пресеты
// меняют фон, силу свечений и (при «авто»-акценте) подкрашивают акцент под тему.
// Чистый модуль, покрыт тестами.

export type ThemePresetId = "blood" | "amoled" | "carbon" | "ember" | "mono";

export interface ThemePreset {
  id: ThemePresetId;
  label: string;
  hint: string;
  /** фон окна/тела приложения */
  bg: string;
  /** множитель силы свечений (умножается на opacity глоу-слоёв) */
  glowScale: number;
  /** переопределение акцента; null — акцент берётся из настройки «Акцент интерфейса» */
  accent: string | null;
  /** вторичный акцент для градиентов */
  accent2: string;
  /** светлый тон для мелких подсветок */
  light: string;
  /** три цвета для превью-карточки в онбординге */
  preview: [string, string, string];
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: "blood",
    label: "Blood Red",
    hint: "Фирменный: чёрный фон и кроваво-красные свечения",
    bg: "#050505",
    glowScale: 1,
    accent: null,
    accent2: "#6e0008",
    light: "#ff6b70",
    preview: ["#050505", "#c4000f", "#ff6b70"],
  },
  {
    id: "amoled",
    label: "AMOLED Pure",
    hint: "Чистый #000000 — экономит OLED-экран и выглядит глубже",
    bg: "#000000",
    glowScale: 0.55,
    accent: null,
    accent2: "#6e0008",
    light: "#ff6b70",
    preview: ["#000000", "#c4000f", "#8a0b16"],
  },
  {
    id: "carbon",
    label: "Carbon Matte",
    hint: "Матово-графитовый монохром без лишних свечений",
    bg: "#0a0a0b",
    glowScale: 0.35,
    accent: "#a3a3ad",
    accent2: "#3f3f46",
    light: "#e4e4e7",
    preview: ["#0a0a0b", "#52525b", "#a3a3ad"],
  },
  {
    id: "ember",
    label: "Solar Ember",
    hint: "Тёплый красно-оранжевый, как угли",
    bg: "#0b0402",
    glowScale: 1.1,
    accent: "#e8590c",
    accent2: "#7c2d0e",
    light: "#ffb26b",
    preview: ["#0b0402", "#e8590c", "#ffb26b"],
  },
  {
    id: "mono",
    label: "Vision Mono",
    hint: "Строгий ч/б — только контент, ноль цвета",
    bg: "#050505",
    glowScale: 0.2,
    accent: "#e5e5e5",
    accent2: "#2e2e33",
    light: "#fafafa",
    preview: ["#050505", "#3f3f46", "#e5e5e5"],
  },
];

export function getThemePreset(id: string | undefined | null): ThemePreset {
  return THEME_PRESETS.find((p) => p.id === id) ?? THEME_PRESETS[0];
}

/** HEX/rgb → "r, g, b" для CSS-переменной *-rgb. */
export function rgbTripleOf(color: string): string {
  const hex = /^#?([0-9a-f]{6})$/i.exec(color.trim());
  if (hex) {
    const n = parseInt(hex[1], 16);
    return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
  }
  const rgb = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i.exec(color);
  if (rgb) return `${Number(rgb[1])}, ${Number(rgb[2])}, ${Number(rgb[3])}`;
  return "225, 6, 19";
}

/** Набор CSS-переменных темы для document.documentElement.style. */
export function themeVars(preset: ThemePreset, accentOverride: string | null): Record<string, string> {
  const accent = accentOverride ?? preset.accent;
  const vars: Record<string, string> = {
    "--oc-bg": preset.bg,
    "--oc-glow-scale": String(preset.glowScale),
    "--oc-accent2": preset.accent2,
    "--oc-accent2-rgb": rgbTripleOf(preset.accent2),
    "--oc-light": preset.light,
  };
  if (accent) {
    vars["--oc-accent"] = accent;
    vars["--oc-accent-rgb"] = rgbTripleOf(accent);
  }
  return vars;
}

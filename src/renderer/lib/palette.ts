// Палитра трека из обложки (node-vibrant): accent/accent2/dark/mid/light/textOnAccent
// с гарантией контраста 4.5:1 для текста на акценте. Серые/пустые обложки получают
// фирменный кроваво-красный #E10613. Кэш по url обложки в localStorage.
// Чистая математика цвета — в lib/paletteColor.ts (покрыта vitest-тестами).
import { Vibrant } from "node-vibrant/browser";
import { bigArtwork } from "./format";
import { DEFAULT_PALETTE, paletteFromHexes } from "./paletteColor";
import type { TrackPalette } from "../../shared/types";

export { DEFAULT_PALETTE, PALETTE_CSS_DEFAULTS, rgbTripleOf } from "./paletteColor";

// ---------- кэш ----------

const cache = new Map<string, TrackPalette>(
  (() => {
    try {
      return JSON.parse(localStorage.getItem("oc-palette-v2") ?? "[]") as [string, TrackPalette][];
    } catch {
      return [];
    }
  })(),
);

function persist(): void {
  try {
    localStorage.setItem("oc-palette-v2", JSON.stringify([...cache.entries()].slice(-160)));
  } catch {
    // переполнение localStorage не критично
  }
}

function fallbackPalette(): TrackPalette {
  return { ...DEFAULT_PALETTE };
}

/** Палитра трека по url обложки. Всегда возвращает объект (при ошибке — фирменный красный). */
export async function paletteFor(url: string | null | undefined): Promise<TrackPalette> {
  const target = bigArtwork(url);
  if (!target) return fallbackPalette();
  const cached = cache.get(target);
  if (cached) return cached;
  try {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = target;
    await img.decode();
    const pal = await Vibrant.from(img).getPalette();
    const pick = (k: keyof typeof pal): string | null => (pal[k]?.hex ? (pal[k]!.hex as string) : null);
    const main = pick("Vibrant") ?? pick("LightVibrant") ?? pick("DarkVibrant") ?? pick("Muted");
    const second = pick("DarkVibrant") ?? pick("LightVibrant") ?? pick("LightMuted");
    const dark = pick("DarkMuted") ?? pick("DarkVibrant");
    const light = pick("LightMuted") ?? pick("LightVibrant");
    const palette = paletteFromHexes(main, second, dark, light);
    cache.set(target, palette);
    persist();
    return palette;
  } catch {
    return fallbackPalette();
  }
}

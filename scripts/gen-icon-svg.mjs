// Генератор векторной иконки OneCloud (рваная красная звезда-взрыв + белая обводка-стикер).
// Запуск: node scripts/gen-icon-svg.mjs  ->  src/assets/icon.svg
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(fileURLToPath(new URL(".", import.meta.url)), "..");

// Детерминированный PRNG, чтобы иконка всегда получалась одинаковой
function mulberry32(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function starPath() {
  const rnd = mulberry32(20261203);
  const cx = 256, cy = 258;
  const N = 12;
  const pts = [];
  const push = (a, r) => pts.push([(cx + Math.cos(a) * r).toFixed(1), (cy + Math.sin(a) * r).toFixed(1)]);
  for (let i = 0; i < N; i++) {
    const base = (i / N) * Math.PI * 2 - Math.PI / 2;
    const tipA = base + (rnd() - 0.5) * 0.16;
    const rOut = 168 + rnd() * 52;
    const rIn = 54 + rnd() * 34;
    if (rnd() < 0.4) {
      // расщеплённый луч — «рваный» кончик
      const d = 0.09 + rnd() * 0.05;
      push(tipA - d, rOut * 0.93);
      push(tipA, rOut * 0.7);
      push(tipA + d, rOut);
    } else {
      push(tipA, rOut);
    }
    const valleyA = base + Math.PI / N + (rnd() - 0.5) * 0.14;
    push(valleyA, rIn);
  }
  return "M" + pts.map((p) => p.join(" ")).join("L") + "Z";
}

function smallStar(cx, cy, r) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 === 0 ? r : r * 0.42;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    pts.push([(cx + Math.cos(a) * rr).toFixed(1), (cy + Math.sin(a) * rr).toFixed(1)]);
  }
  return "M" + pts.map((p) => p.join(" ")).join("L") + "Z";
}

function sparkle(cx, cy, r) {
  const k = r * 0.22;
  return [
    `M${cx} ${cy - r}`,
    `Q${cx + k} ${cy - k} ${cx + r} ${cy}`,
    `Q${cx + k} ${cy + k} ${cx} ${cy + r}`,
    `Q${cx - k} ${cy + k} ${cx - r} ${cy}`,
    `Q${cx - k} ${cy - k} ${cx} ${cy - r}`,
    "Z",
  ].join("");
}

const burst = starPath();

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0b0b0c"/>
      <stop offset="1" stop-color="#050505"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#E10613" stop-opacity="0.42"/>
      <stop offset="0.6" stop-color="#B1060F" stop-opacity="0.12"/>
      <stop offset="1" stop-color="#B1060F" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="red" x1="0.15" y1="0" x2="0.85" y2="1">
      <stop offset="0" stop-color="#E10613"/>
      <stop offset="0.55" stop-color="#C5070F"/>
      <stop offset="1" stop-color="#B1060F"/>
    </linearGradient>
  </defs>
  <rect x="0" y="0" width="512" height="512" rx="114" ry="114" fill="url(#bg)"/>
  <circle cx="256" cy="262" r="236" fill="url(#glow)"/>
  <!-- белая обводка-стикер, смещённая относительно красной формы -->
  <path d="${burst}" transform="translate(-7,-7)" fill="none" stroke="#ffffff" stroke-width="6" stroke-linejoin="round" stroke-linecap="round" opacity="0.96"/>
  <path d="${burst}" fill="url(#red)"/>
  <!-- маленькая белая контурная звёздочка слева -->
  <path d="${smallStar(92, 112, 30)}" fill="none" stroke="#ffffff" stroke-width="6" stroke-linejoin="round" transform="rotate(-14 92 112)"/>
  <!-- маленькая белая искорка справа внизу -->
  <path d="${sparkle(416, 408, 30)}" fill="#ffffff"/>
  <circle cx="372" cy="440" r="6" fill="#ffffff"/>
</svg>
`;

const out = path.join(root, "src", "assets", "icon.svg");
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, svg);
console.log("written", out);

// Атмосфера полноэкранного режима: 9 живых сцен в цветах обложки, которые дышат в такт
// музыке (данные — AnalyserNode из Web Audio графа движка; граф включается автоматически,
// когда визуализатор активен). Сцены: Аврора, Боке, Космос, Кольцо (спектр вокруг
// обложки), Искры, Лучи. Всё рисуется одним canvas с режимом «lighter» — мягкое
// аддитивное свечение. Каждый удар баса пишется в CSS-переменную --oc-beat (0–1), по ней
// обложка в полноэкранном режиме «бьётся» вместе с музыкой.
import { useEffect, useRef } from "react";
import { engine } from "../audio/engine";
import { useApp } from "../store";
import type { UiSettings } from "../../shared/types";

export type VizScene = UiSettings["vizScene"];
type RGB = [number, number, number];

interface Frame {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  /** время сцены, с (идёт быстрее, когда музыка громче) */
  t: number;
  dt: number;
  bass: number;
  mid: number;
  treb: number;
  level: number;
  /** вспышка от удара баса, плавно гаснет */
  pulse: number;
  /** true в кадре, когда пришёлся удар */
  beat: boolean;
  live: boolean;
  /** сила эффектов 0.4–1.6 */
  k: number;
  /** центр и радиус «якоря» (обложка слева или центр экрана) */
  anchor: { cx: number; cy: number; r0: number; dim: number };
}
type SceneFn = (f: Frame) => void;

function parseColor(c: string): RGB {
  if (c.startsWith("#")) {
    const hex = c.length === 4 ? c.slice(1).split("").map((x) => x + x).join("") : c.slice(1, 7);
    const n = parseInt(hex, 16);
    if (!Number.isNaN(n)) return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const m = c.match(/\d+(\.\d+)?/g);
  if (m && m.length >= 3) return [Number(m[0]), Number(m[1]), Number(m[2])];
  return [225, 6, 19];
}
const rgba = (c: RGB, a: number): string =>
  `rgba(${c[0] | 0}, ${c[1] | 0}, ${c[2] | 0}, ${Math.max(0, Math.min(1, a)).toFixed(3)})`;
/** осветляет цвет к белому: на тёмном фоне свечение читается ярче */
const lift = (c: RGB, f: number): RGB => [c[0] + (255 - c[0]) * f, c[1] + (255 - c[1]) * f, c[2] + (255 - c[2]) * f];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);

/** Предрисованное мягкое свечение (белое ядро → цвет → прозрачность) для быстрых частиц. */
function glowSprite(c: RGB): HTMLCanvasElement {
  const s = document.createElement("canvas");
  s.width = s.height = 64;
  const g = s.getContext("2d");
  if (g) {
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, rgba(lift(c, 0.75), 1));
    grad.addColorStop(0.18, rgba(lift(c, 0.3), 0.85));
    grad.addColorStop(0.5, rgba(c, 0.28));
    grad.addColorStop(1, rgba(c, 0));
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  }
  return s;
}

// ---------------------------------------------------------------- АВРОРА
// Пять полупрозрачных «занавесов» плывут по верхней части экрана; бас раскачивает амплитуду,
// общая громкость вытягивает их вниз.
function makeAurora(cols: RGB[]): SceneFn {
  const rib = Array.from({ length: 5 }, (_, i) => ({
    base: 0.12 + i * 0.09,
    amp: 34 + i * 10,
    freq: 0.0014 + i * 0.00045,
    speed: 0.2 + i * 0.07,
    phase: i * 1.7,
    col: lift(cols[i % cols.length], 0.12),
    len: 0.3 + (i % 3) * 0.07,
  }));
  return (f) => {
    const { ctx, w, h, t, k } = f;
    ctx.globalCompositeOperation = "lighter";
    const step = 20;
    for (const r of rib) {
      const amp = r.amp * (0.7 + f.bass * 1.7) * (h / 900);
      const baseY = h * r.base;
      const len = h * r.len * (0.75 + f.level * 1.0);
      const up = len * 0.35;
      const topY: number[] = [];
      ctx.beginPath();
      for (let x = -step; x <= w + step; x += step) {
        const y =
          baseY +
          Math.sin(x * r.freq + t * r.speed + r.phase) * amp +
          Math.sin(x * r.freq * 2.4 - t * r.speed * 0.8 + r.phase * 2) * amp * 0.45;
        topY.push(y);
        if (x === -step) ctx.moveTo(x, y - up);
        else ctx.lineTo(x, y - up);
      }
      let idx = topY.length - 1;
      for (let x = w + step; x >= -step; x -= step) {
        ctx.lineTo(x, topY[idx] + len * (0.8 + 0.2 * Math.sin(x * 0.004 + t * 0.5 + r.phase)));
        idx--;
      }
      ctx.closePath();
      const y0 = baseY - amp * 1.5 - up;
      const y1 = baseY + amp * 1.5 + len;
      const g = ctx.createLinearGradient(0, y0, 0, y1);
      const mid = Math.max(0.05, Math.min(0.95, (baseY - y0) / (y1 - y0)));
      g.addColorStop(0, rgba(r.col, 0));
      g.addColorStop(mid, rgba(r.col, 0.24 * k * (0.6 + f.mid * 1.2 + f.pulse * 0.6)));
      g.addColorStop(1, rgba(r.col, 0));
      ctx.fillStyle = g;
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
  };
}

// ---------------------------------------------------------------- БОКЕ
// Большие мягкие огни с яркой кромкой, как расфокусированные городские огни ночью.
function makeBokeh(cols: RGB[], w: number, h: number): SceneFn {
  const sc = h / 900;
  const orbs = Array.from({ length: 26 }, () => ({
    x: rnd(0, w),
    y: rnd(0, h),
    r: rnd(26, 104) * sc,
    vy: -rnd(6, 20),
    vx: rnd(-8, 8),
    c: lift(cols[Math.floor(Math.random() * cols.length)], 0.15),
    ph: rnd(0, 6.28),
    a: rnd(0.5, 1),
  }));
  return (f) => {
    const { ctx, t, k } = f;
    ctx.globalCompositeOperation = "lighter";
    const drift = 0.6 + f.level * 2.2;
    for (const o of orbs) {
      o.x += (o.vx + Math.sin(t * 0.3 + o.ph) * 6) * f.dt * drift;
      o.y += o.vy * f.dt * drift;
      if (o.y < -o.r * 1.6) {
        o.y = h + o.r * 1.6;
        o.x = rnd(0, w);
      }
      const rr = o.r * (1 + f.bass * 0.38 + 0.05 * Math.sin(t + o.ph));
      const al = o.a * (0.5 + 0.5 * Math.sin(t * 0.7 + o.ph * 2)) * (0.55 + f.treb * 1.3 + f.pulse * 0.5) * k;
      const g = ctx.createRadialGradient(o.x, o.y, 0, o.x, o.y, rr);
      g.addColorStop(0, rgba(o.c, 0.05 * al));
      g.addColorStop(0.72, rgba(o.c, 0.12 * al));
      g.addColorStop(0.9, rgba(o.c, 0.3 * al));
      g.addColorStop(1, rgba(o.c, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(o.x, o.y, rr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
  };
}

// ---------------------------------------------------------------- КОСМОС
// Полёт сквозь звёздное поле: скорость растёт с громкостью, на удар баса — рывок «варпа».
function makeStars(cols: RGB[]): SceneFn {
  const tints: RGB[] = [[255, 255, 255], [235, 240, 255], ...cols.map((c) => lift(c, 0.45))];
  interface Star {
    x: number;
    y: number;
    z: number;
    c: RGB;
  }
  const mk = (init: boolean): Star => ({
    x: rnd(-1, 1),
    y: rnd(-1, 1),
    z: init ? rnd(0.05, 1) : 1,
    c: tints[Math.floor(Math.random() * tints.length)],
  });
  const stars = Array.from({ length: 200 }, () => mk(true));
  return (f) => {
    const { ctx, w, h, k } = f;
    const cx = w / 2;
    const cy = h * 0.48;
    const scale = Math.max(w, h) * 0.18;
    const speed = (0.035 + f.level * 0.4 + f.pulse * 0.45) * k;
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      s.z -= speed * f.dt;
      if (s.z <= 0.03) {
        stars[i] = mk(false);
        continue;
      }
      const x1 = cx + (s.x / s.z) * scale;
      const y1 = cy + (s.y / s.z) * scale;
      if (x1 < -40 || x1 > w + 40 || y1 < -40 || y1 > h + 40) {
        stars[i] = mk(false);
        continue;
      }
      const zp = s.z + Math.max(0.002, speed * 0.05);
      const x0 = cx + (s.x / zp) * scale;
      const y0 = cy + (s.y / zp) * scale;
      const near = 1 - s.z;
      ctx.strokeStyle = rgba(s.c, near * 0.95 * Math.min(1, 0.55 + k * 0.4));
      ctx.lineWidth = 0.7 + near * 2.6;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
    ctx.lineCap = "butt";
    ctx.globalCompositeOperation = "source-over";
  };
}

// ---------------------------------------------------------------- КОЛЬЦО
// Круговой спектр вокруг обложки + расходящиеся волны на каждый удар баса.
function makeRings(cols: RGB[]): SceneFn {
  const HALF = 40;
  const BARS = HALF * 2;
  const smooth = new Array<number>(HALF).fill(0);
  const ripples: { r: number; a: number }[] = [];
  const c0 = lift(cols[0], 0.1);
  const c1 = lift(cols[1] ?? cols[0], 0.2);
  const c2 = lift(cols[2] ?? cols[0], 0.35);
  return (f) => {
    const { ctx, h, t, k } = f;
    const { cx, cy, r0, dim } = f.anchor;
    const sp = f.live ? engine.getSpectrum(HALF) : smooth.map(() => 0);
    for (let i = 0; i < HALF; i++) smooth[i] += (sp[i] - smooth[i]) * (sp[i] > smooth[i] ? 0.55 : 0.1);
    if (f.beat && ripples.length < 4) ripples.push({ r: r0, a: 0.55 });

    ctx.globalCompositeOperation = "lighter";
    // мягкое гало
    const halo = ctx.createRadialGradient(cx, cy, r0 * 0.7, cx, cy, r0 * (2.3 + f.pulse * 0.7));
    halo.addColorStop(0, rgba(c0, 0.3 * k * dim * (0.45 + f.pulse + f.bass * 0.6)));
    halo.addColorStop(1, rgba(c0, 0));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, r0 * 3.1, 0, Math.PI * 2);
    ctx.fill();

    // волны
    for (let i = ripples.length - 1; i >= 0; i--) {
      const r = ripples[i];
      r.r += f.dt * (150 + r0 * 0.9);
      r.a -= f.dt * 0.5;
      if (r.a <= 0) {
        ripples.splice(i, 1);
        continue;
      }
      ctx.strokeStyle = rgba(c1, r.a * k * dim);
      ctx.lineWidth = 1.5 + r.a * 3;
      ctx.beginPath();
      ctx.arc(cx, cy, r.r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // столбики спектра (зеркально — кольцо симметрично)
    const maxLen = Math.min(170, h * 0.16) * k;
    const rot = t * 0.1;
    ctx.lineCap = "round";
    ctx.lineWidth = Math.max(2.4, h * 0.0042);
    for (let i = 0; i < BARS; i++) {
      const v = smooth[i < HALF ? i : BARS - 1 - i];
      const ang = (i / BARS) * Math.PI * 2 + rot - Math.PI / 2;
      const len = 6 + v * maxLen * (0.75 + f.pulse * 0.45);
      const col = mix(mix(c0, c1, (i % HALF) / HALF), c2, v * 0.8);
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      ctx.strokeStyle = rgba(col, (0.45 + v * 0.55) * dim);
      ctx.beginPath();
      ctx.moveTo(cx + ca * r0, cy + sa * r0);
      ctx.lineTo(cx + ca * (r0 + len), cy + sa * (r0 + len));
      ctx.stroke();
    }
    ctx.lineCap = "butt";
    ctx.globalCompositeOperation = "source-over";
  };
}

// ---------------------------------------------------------------- ИСКРЫ
// Светлячки и искры поднимаются от низа экрана, покачиваясь; на удар баса — россыпь.
function makeEmbers(cols: RGB[], h: number): SceneFn {
  const sprites = cols.map((c) => glowSprite(lift(c, 0.1)));
  const sc = 0.65 + h / 1000;
  interface P {
    x: number;
    y: number;
    vx: number;
    vy: number;
    r: number;
    s: number;
    ph: number;
    life: number;
  }
  const parts: P[] = [];
  let acc = 0;
  const spawn = (w: number, burst: boolean): void => {
    parts.push({
      x: rnd(0, w),
      y: h * rnd(0.85, 1.08),
      vx: rnd(-14, 14),
      vy: -rnd(30, 105) * (burst ? 1.5 : 1),
      r: rnd(2, 6.5) * sc,
      s: Math.floor(Math.random() * sprites.length),
      ph: rnd(0, 6.28),
      life: rnd(0.8, 1.3),
    });
  };
  return (f) => {
    const { ctx, w, t, k } = f;
    acc += f.dt * (f.live ? 8 + f.level * 70 : 3) * k;
    while (acc >= 1) {
      acc -= 1;
      if (parts.length < 190) spawn(w, false);
    }
    if (f.beat) for (let i = 0; i < 16 && parts.length < 220; i++) spawn(w, true);
    ctx.globalCompositeOperation = "lighter";
    const speed = 0.7 + f.level * 1.6;
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.y += p.vy * f.dt * speed;
      p.x += (p.vx + Math.sin(t * 1.3 + p.ph) * 20) * f.dt;
      p.life -= f.dt * 0.24;
      if (p.life <= 0 || p.y < -30) {
        parts.splice(i, 1);
        continue;
      }
      const flick = 0.65 + 0.35 * Math.sin(t * 7 + p.ph * 3);
      ctx.globalAlpha = Math.min(1, p.life * 1.4) * flick * Math.min(1, 0.5 + k * 0.45);
      const d = p.r * (3.2 + f.bass * 1.6);
      ctx.drawImage(sprites[p.s], p.x - d, p.y - d, d * 2, d * 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  };
}

// ---------------------------------------------------------------- ЛУЧИ
// Световые лучи из верхних углов, как свет сквозь витраж, + плывущая пыль в лучах.
function makeRays(cols: RGB[], w: number, h: number): SceneFn {
  const origins = [
    { x: w * 0.04, y: -h * 0.12, base: Math.PI * 0.36, c: lift(cols[0], 0.2) },
    { x: w * 0.98, y: -h * 0.2, base: Math.PI * 0.64, c: lift(cols[1] ?? cols[0], 0.2) },
  ];
  const len = Math.hypot(w, h) * 1.1;
  const motes = Array.from({ length: 50 }, () => ({
    x: rnd(0, w),
    y: rnd(0, h),
    r: rnd(0.8, 2.6),
    vx: rnd(-6, 6),
    vy: rnd(-4, 9),
    ph: rnd(0, 6.28),
    c: lift(cols[Math.floor(Math.random() * cols.length)], 0.5),
  }));
  return (f) => {
    const { ctx, t, k } = f;
    ctx.globalCompositeOperation = "lighter";
    origins.forEach((o, oi) => {
      for (let i = 0; i < 7; i++) {
        const ang = o.base + (i - 3) * 0.17 + Math.sin(t * 0.22 + i * 1.3 + oi) * 0.07;
        const spread = 0.045 + 0.02 * Math.sin(t * 0.4 + i + oi * 2);
        const ex = o.x + Math.cos(ang) * len;
        const ey = o.y + Math.sin(ang) * len;
        const g = ctx.createLinearGradient(o.x, o.y, ex, ey);
        const shimmer = 0.65 + 0.35 * Math.sin(t * 0.9 + i * 1.9 + oi * 3);
        g.addColorStop(0, rgba(o.c, 0.2 * k * (0.4 + f.mid * 1.4 + f.pulse * 0.6) * shimmer));
        g.addColorStop(1, rgba(o.c, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(o.x, o.y);
        ctx.lineTo(o.x + Math.cos(ang - spread) * len, o.y + Math.sin(ang - spread) * len);
        ctx.lineTo(o.x + Math.cos(ang + spread) * len, o.y + Math.sin(ang + spread) * len);
        ctx.closePath();
        ctx.fill();
      }
    });
    for (const m of motes) {
      m.x += (m.vx + Math.sin(t * 0.5 + m.ph) * 5) * f.dt * (0.6 + f.level * 2);
      m.y += m.vy * f.dt * (0.6 + f.level * 2);
      if (m.x < -10) m.x = f.w + 10;
      if (m.x > f.w + 10) m.x = -10;
      if (m.y < -10) m.y = f.h + 10;
      if (m.y > f.h + 10) m.y = -10;
      const tw = 0.4 + 0.6 * Math.abs(Math.sin(t * 1.1 + m.ph * 2));
      ctx.fillStyle = rgba(m.c, 0.5 * tw * Math.min(1, k));
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r * (1 + f.treb * 0.8), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
  };
}

/** Полупрозрачные нити. Кривые Безье пересекаются на движущихся узлах. */
function makeRibbon(cols:RGB[]):SceneFn {
  const ruby=cols[0], fire=cols[1]??ruby, light=lift(cols[2]??fire,.28);
  return ({ctx,w,h,t,bass,mid,treb,pulse,k})=>{
    ctx.save();
    ctx.globalCompositeOperation="lighter";
    const beat=bass*.07+pulse*.038;
    const crest=.17+beat+.06*Math.sin(t*.65);
    const color=ctx.createLinearGradient(0,h*.6,w,h*.26);
    color.addColorStop(0,rgba(fire,.52));
    color.addColorStop(.18,rgba(ruby,.75));
    color.addColorStop(.37,rgba(light,.68));
    color.addColorStop(.56,rgba(ruby,.24));
    color.addColorStop(.75,rgba(ruby,.36));
    color.addColorStop(.92,rgba(fire,.86));
    color.addColorStop(1,rgba(light,.9));
    ctx.strokeStyle=color;
    const count=w>1200?50:36;
    for(let layer=0;layer<2;layer++){
      const top=layer===0;
      const a=.23*Math.sin(t*.34+layer*.8);
      const b=.12*Math.cos(.45*t+layer);
      for(let i=0;i<count;i++){
        const v=i/(count-1), phase=(v-.5)*2;
        const curl=Math.sin(t*.56+v*2.65+layer*1.1);
        const edge=i===0 || i===count-1;
        const base=top?.32:.7;
        const y=base+phase*(.082+mid*.058);
        const offset=top?-1:1;
        ctx.beginPath();
        ctx.moveTo(-w*.1,(base+offset*curl*.15+phase*.22)*h);
        ctx.bezierCurveTo(
          w*(.12+a*.3),h*(y+offset*(crest+v*.35)),
          w*(.19+b),h*(base-offset*(.24+beat+curl*.21)),
          w*(.46+a*.21),h*(base+offset*curl*.085+phase*.04)
        );
        ctx.bezierCurveTo(
          w*(.73+b),h*(y+offset*(crest+.34*curl)),
          w*(.76-a*.58),h*(base-offset*(.24+v*.29+beat)),
          w*1.12,h*(base+offset*(.16+b+phase*.49))
        );
        ctx.globalAlpha=Math.min(.82,k*(edge?.32+treb*.09:.068+.022*Math.cos(v*22+t)+bass*.022));
        ctx.lineWidth=edge?1.65:1.15;
        ctx.stroke();
        if(i%9===0) {
          ctx.globalAlpha=Math.min(.1,k*.025);ctx.lineWidth=11+pulse*12;ctx.stroke();
        }
      }
    }
    ctx.restore();
  };
}

/** Слоистая корона с движущимся бликом и отдельным ореолом высоких частот. */
function makeEclipse(cols:RGB[]):SceneFn {
  const ruby=cols[0], light=lift(cols[1]??ruby,.46);
  const sparkle=glowSprite(light);
  return ({ctx,w,h,anchor,t,k,bass,pulse,treb,mid})=>{
    const {cx,cy,r0}=anchor;
    const r=r0*(1.17+bass*.07+pulse*.08);
    ctx.save();
    ctx.translate(cx,cy);ctx.globalCompositeOperation="lighter";
    const g=ctx.createRadialGradient(0,0,r*.67,0,0,r*1.8);
    for(const [p,alpha] of [[0,0],[.25,.08],[.285,.62],[.297,.97],[.32,.46],[.43,.13],[1,0]])
      g.addColorStop(p,rgba(p===.297?light:ruby,alpha*k));
    ctx.fillStyle=g;ctx.fillRect(-w,-h,w*2,h*2);
    const n=240;
    ctx.lineWidth=1;
    ctx.strokeStyle=rgba(light,(.19+treb*.25)*k);
    ctx.beginPath();
    for(let i=0;i<n;i++){
      const a=i*Math.PI*2/n;
      const reach=r*(1.016+(.023+.055*mid+.1*treb)*(.65+.35*Math.cos(2*a-t))*(1+.55*Math.sin(9*a+t)+.25*Math.cos(29*a-t*2)));
      ctx.moveTo(Math.cos(a)*r,Math.sin(a)*r);ctx.lineTo(Math.cos(a)*reach,Math.sin(a)*reach);
    }
    ctx.stroke();
    const angle=t*.28-.96;
    for(let j=0;j<5;j++) {
      ctx.strokeStyle=rgba(j%2?light:ruby,(.25+j*.105)*k);
      ctx.beginPath();ctx.lineWidth=.9+j*.14;
      ctx.arc(0,0,r*(1.004+j*.005),angle-j*.1,angle+.18+j*.28);
      ctx.stroke();
    }
    const radius=r*(.49+pulse*.55);
    ctx.drawImage(sparkle,r*Math.cos(angle)-radius,r*Math.sin(angle)-radius,radius*2,radius*2);
    ctx.restore();
  };
}

/** Проекция колец. Чем ближе плоскость, тем быстрее она проходит край кадра. */
function makeTunnel(cols:RGB[]):SceneFn {
  const c=cols[0], tip=lift(cols[1]??c,.28);
  let travel=0;
  return ({ctx,w,h,anchor,t,k,bass,mid,treb,dt,pulse})=>{
    travel+=dt*(.8+1.6*bass+1.8*pulse);
    ctx.save();ctx.globalCompositeOperation="lighter";
    const count=26;
    for(let i=0;i<count;i++){
      const z=(i+travel)%count/count;
      const near=1/(1.1-z);
      const s=Math.min(w,h)*.122*near;
      const a=t*.3+z*3.25;
      const x=anchor.cx+(w*.28)*Math.cos(a)*z*z;
      const y=anchor.cy+(h*.33)*Math.sin(a*1.14)*z*z;
      const opacity=Math.min(1,(1-z)*8,z*6)*k;
      ctx.save();ctx.translate(x,y);ctx.rotate(z*1.3+t*.2);
      const g=ctx.createLinearGradient(-s,-s,s,s);
      g.addColorStop(0,rgba(tip,.6*opacity));g.addColorStop(.4,rgba(c,.31*opacity));
      g.addColorStop(.7,rgba(c,.15*opacity));g.addColorStop(1,rgba(tip,.45*opacity));
      ctx.strokeStyle=g;
      ctx.beginPath();
      ctx.ellipse(0,0,s*(1.36+.24*mid),s*(1+.15*bass),0,0,Math.PI*2);
      ctx.lineWidth=Math.min(4.8,.45+.38*near+treb);
      ctx.stroke();
      ctx.globalAlpha=.18;ctx.lineWidth*=5;ctx.stroke();ctx.restore();
    }
    ctx.restore();
  };
}

function createScene(kind: VizScene, cols: RGB[], w: number, h: number): SceneFn {
  switch (kind) {
    case "ribbon": return makeRibbon(cols);
    case "eclipse": return makeEclipse(cols);
    case "tunnel": return makeTunnel(cols);
    case "bokeh":
      return makeBokeh(cols, w, h);
    case "stars":
      return makeStars(cols);
    case "rings":
      return makeRings(cols);
    case "embers":
      return makeEmbers(cols, h);
    case "rays":
      return makeRays(cols, w, h);
    default:
      return makeAurora(cols);
  }
}

interface Props {
  colors: string[];
  scene?: VizScene;
  /** сила эффектов 0.4–1.6 */
  intensity?: number;
  /** где центр сцены «Кольцо»: вокруг обложки слева или в центре экрана */
  anchor?: "cover" | "center";
}

export function Visualizer({ colors, scene = "ribbon", intensity = 1, anchor = "cover" }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const lite=useApp(s=>s.ui.profile!=="classic");
  const reduced=useApp(s=>s.ui.reduceMotion);
  const request=useRef<()=>void>(()=>undefined);
  const kRef=useRef(intensity);
  kRef.current=intensity;
  const anchorRef=useRef(anchor);
  anchorRef.current=anchor;
  useEffect(()=>request.current(),[anchor,intensity]);
  // родитель каждый раз отдаёт новый массив — перезапускаем сцену только если цвета реально сменились
  const colorKey = colors.join("|");

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    // цвета вида "rgb(1, 2, 3)" содержат запятые, но не «|» — делим безопасно
    const parsed = colorKey.split("|").filter(Boolean).map(parseColor);
    const cols: RGB[] = parsed.length ? parsed : [[225, 6, 19]];
    // мягкие свечения не требуют полного разрешения — экономим GPU
    const limit=lite?820_000:2_050_000;
    let w = 1;
    let h = 1;
    let draw: SceneFn = () => undefined;
    const resize = () => {
      w = Math.max(1, canvas.clientWidth);
      h = Math.max(1, canvas.clientHeight);
      const dpr=Math.min(lite?.92:1.4,window.devicePixelRatio||1,Math.sqrt(limit/(w*h)));
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw = createScene(scene, cols, w, h);
      request.current();
    };
    resize();
    window.addEventListener("resize", resize);

    // плавное появление новой сцены
    canvas.style.transition = "none";
    canvas.style.opacity = "0";
    const fadeRaf = requestAnimationFrame(() => {
      canvas.style.transition = reduced?"none":"opacity .45s ease";
      canvas.style.opacity = "1";
    });

    const root = (canvas.closest("[data-fs-root]") as HTMLElement | null) ?? document.documentElement;
    let raf = 0;
    let t = 0;
    let level = 0;
    let bass = 0;
    let mid = 0;
    let treb = 0;
    let pulse = 0;
    let lastBass = 0;
    let beatCool = 0;
    let last = -Infinity;
    const fps=lite?24:60;

    const step = () => {
      raf=0;
      if(document.hidden)return;
      const live=useApp.getState().playing && !reduced && !media.matches;
      if(live)raf=requestAnimationFrame(step);
      const now=performance.now();
      if(live && now-last < 1000/fps-1)return;
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      ctx.clearRect(0, 0, w, h);

      if(!live)level=bass=mid=treb=pulse=lastBass=0;
      const a = live ? engine.getAnalysis() : { level: 0, bass: 0, mid: 0, treble: 0 };
      // быстрая атака, медленное затухание — картинка не дёргается
      const up = 1 - Math.exp(-dt * 20);
      const down = 1 - Math.exp(-dt * 4.5);
      const sm = (cur: number, to: number): number => cur + (to - cur) * (to > cur ? up : down);
      level = sm(level, a.level);
      bass = sm(bass, a.bass);
      mid = sm(mid, a.mid);
      treb = sm(treb, a.treble);

      beatCool = Math.max(0, beatCool - dt);
      let beat = false;
      if (live && a.bass > lastBass + 0.05 && beatCool <= 0) {
        beat = true;
        beatCool = 0.22;
        pulse = Math.min(1, pulse + (a.bass - lastBass) * 2.6 + 0.12);
      }
      lastBass = a.bass;
      pulse = Math.max(0, pulse - dt * 1.9);
      root.style.setProperty("--oc-beat", (pulse * 0.8 + bass * 0.2).toFixed(3));

      t += dt * (0.35 + level * 1.1 + (live ? 0.35 : 0));

      const k = kRef.current;
      // общая вспышка от удара — тёплое свечение из центра
      if (pulse > 0.03) {
        const c = cols[0];
        const g = ctx.createRadialGradient(w / 2, h * 0.56, 0, w / 2, h * 0.56, Math.max(w, h) * (0.3 + pulse * 0.3));
        g.addColorStop(0, rgba(c, 0.14 * pulse * k));
        g.addColorStop(0.55, rgba(cols[1] ?? c, 0.07 * pulse * k));
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }

      // якорь для «Кольца»: вокруг обложки слева или по центру
      let cx = w / 2;
      let cy = h * 0.5;
      let r0 = Math.min(w, h) * 0.22;
      let dim = 0.55;
      if (anchorRef.current === "cover") {
        const colW = Math.min(w * 0.34, 380);
        const cover = Math.min(colW, 340, h * 0.38);
        cx = 28 + colW / 2;
        cy = h * 0.47;
        r0 = (cover / 2) * 1.22;
        dim = 1;
      }

      draw({ ctx, w, h, t, dt, bass, mid, treb, level, pulse, beat, live, k, anchor: { cx, cy, r0, dim } });
      ctx.globalAlpha = 1;
    };
    const wake=()=>{ if(!raf && !document.hidden)raf=requestAnimationFrame(step); };
    request.current=wake;
    const unsubscribe=useApp.subscribe((state,prev)=>{if(state.playing!==prev.playing)wake()});
    const media=matchMedia("(prefers-reduced-motion: reduce)");
    media.addEventListener("change",wake);
    document.addEventListener("visibilitychange",wake);
    wake();
    return () => {
      unsubscribe();request.current=()=>undefined;
      media.removeEventListener("change",wake);
      document.removeEventListener("visibilitychange",wake);
      cancelAnimationFrame(raf);
      cancelAnimationFrame(fadeRaf);
      window.removeEventListener("resize", resize);
      root.style.removeProperty("--oc-beat");
    };
  }, [colorKey, scene,lite,reduced]);

  return <canvas ref={canvasRef} className="absolute inset-0 w-full h-full pointer-events-none" />;
}

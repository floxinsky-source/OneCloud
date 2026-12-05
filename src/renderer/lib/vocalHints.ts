// Чистый DSP анализа аудио (без зависимостей от Electron/DOM) — определяет
// вокальную область и паузы по огибающей энергии в речевом диапазоне.
// Используется авто-таймкодами (renderer/lib/autoTiming) и покрыт тестами.

/** Подсказки для estimateSynced: где поют и где паузы. */
export interface VocalHints {
  /** секунда, где начинается вокал (конец инструментального вступления) */
  vocalStart: number;
  /** секунда, где вокал заканчивается (начало аутро/тишины) */
  vocalEnd: number;
  /** центры пауз внутри вокальной области — стыки куплетов/частей */
  boundaries: number[];
}

/**
 * Строит подсказки из декодированного буфера: моно-сведение → фильтр речевого
 * диапазона (220–3800 Гц, двупроходные однополюсные IIR) → RMS-окна по 1024
 * сэмпла → адаптивный порог (процентили) → вокальная область и паузы в ней.
 */
export function vocalHintsFromBuffer(buf: AudioBuffer, durationSec: number): VocalHints | null {
  const rate = buf.sampleRate;
  const n = buf.length;
  if (n < rate * 8) return null; // короче 8с анализ не имеет смысла

  const mono = new Float32Array(n);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const ch = buf.getChannelData(c);
    for (let i = 0; i < n; i++) mono[i] += ch[i];
  }
  // двупроходный high-pass 220 Гц (убирает бас/кик) + low-pass 3800 Гц (убирает тарелки)
  highpass(mono, 220 / rate, 2);
  lowpass(mono, 3800 / rate, 2);

  const W = 1024;
  const m = Math.floor(n / W);
  const winSec = W / rate;
  const rms = new Float32Array(m);
  for (let w = 0; w < m; w++) {
    let s = 0;
    const off = w * W;
    for (let i = 0; i < W; i++) {
      const v = mono[off + i];
      s += v * v;
    }
    rms[w] = Math.sqrt(s / W);
  }
  smooth(rms, 5);

  const sorted = Array.from(rms).sort((a, b) => a - b);
  const q = (p: number): number => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
  const floor = q(0.1);
  const loud = q(0.85);
  if (loud <= floor * 1.5 || loud <= 0) return null; // плоский сигнал — анализ бессмыслен
  // полностью адаптивный порог: чуть выше пола тишины, заметно ниже громкого вокала
  const thr = floor + (loud - floor) * 0.28;

  const minRun = Math.max(1, Math.round(0.45 / winSec)); // устойчивый кусок вокала
  const minGap = Math.max(1, Math.round(0.9 / winSec)); // пауза между куплетами

  const active = (w: number): boolean => rms[w] > thr;
  let startW = -1;
  for (let w = 0; w < m; w++) {
    if (!active(w)) continue;
    let run = 0;
    while (w + run < m && active(w + run)) run++;
    if (run >= minRun) {
      startW = w;
      break;
    }
    w += run; // короткий всплеск пропускаем целиком
  }
  if (startW < 0) return null;
  let endW = startW;
  for (let w = m - 1; w >= startW; w--) {
    if (!active(w)) continue;
    let run = 0;
    while (w - run >= startW && active(w - run)) run++;
    if (run >= minRun) {
      endW = w;
      break;
    }
    w -= run;
  }

  const vocalStart = Math.max(0, startW * winSec - 0.15);
  const vocalEnd = Math.min(durationSec - 0.5, (endW + 1) * winSec + 0.3);
  // правдоподобность: вокал занимает существенную часть трека
  if (vocalEnd - vocalStart < durationSec * 0.25 || vocalEnd - vocalStart < 15) return null;

  // паузы внутри вокальной области
  const boundaries: number[] = [];
  let w = startW;
  while (w < endW) {
    if (active(w)) {
      w += 1;
      continue;
    }
    let gap = 0;
    while (w + gap < endW && !active(w + gap)) gap++;
    if (gap >= minGap) boundaries.push((w + gap / 2) * winSec);
    w += gap;
  }
  return { vocalStart, vocalEnd, boundaries: boundaries.slice(0, 60) };
}

/** Однополюсный high-pass (fcOverFs = частота среза / частота дискретизации), passes раз. */
function highpass(data: Float32Array, fcOverFs: number, passes: number): void {
  const alpha = 1 / (1 + 2 * Math.PI * fcOverFs);
  for (let p = 0; p < passes; p++) {
    let prevIn = data[0];
    let prevOut = data[0];
    for (let i = 1; i < data.length; i++) {
      const x = data[i];
      prevOut = alpha * (prevOut + x - prevIn);
      prevIn = x;
      data[i] = prevOut;
    }
  }
}

/** Однополюсный low-pass (fcOverFs = частота среза / частота дискретизации), passes раз. */
function lowpass(data: Float32Array, fcOverFs: number, passes: number): void {
  for (let p = 0; p < passes; p++) {
    let prev = data[0];
    for (let i = 1; i < data.length; i++) {
      prev += fcOverFs * (data[i] - prev);
      data[i] = prev;
    }
  }
}

/** Скользящее среднее по окну win окон (сглаживание огибающей). */
function smooth(data: Float32Array, win: number): void {
  const half = Math.floor(win / 2);
  const out = new Float32Array(data.length);
  for (let i = 0; i < data.length; i++) {
    let s = 0;
    let c = 0;
    for (let j = Math.max(0, i - half); j <= Math.min(data.length - 1, i + half); j++) {
      s += data[j];
      c++;
    }
    out[i] = s / c;
  }
  data.set(out);
}

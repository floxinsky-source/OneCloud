// Тесты DSP анализа вокала (чистые функции, синтетический AudioBuffer — без сети).
import { describe, expect, it } from "vitest";
import { vocalHintsFromBuffer } from "./vocalHints";

const RATE = 22050;

/** Мини-«AudioBuffer»: один канал, передаётся как duck-typed объект. */
function fakeBuffer(data: Float32Array): AudioBuffer {
  return {
    sampleRate: RATE,
    length: data.length,
    numberOfChannels: 1,
    getChannelData: () => data,
    duration: data.length / RATE,
  } as unknown as AudioBuffer;
}

/** Псевдослучайный шум (детерминированный — тесты стабильны). */
function noise(seed: { v: number }): number {
  seed.v = (seed.v * 1103515245 + 12345) % 2147483648;
  return seed.v / 2147483648 - 0.5;
}

/** «Вокал»: 300 Гц несущая с модуляцией слогами ~4 Гц + шипение. */
function sing(data: Float32Array, from: number, to: number, amp: number): void {
  const seed = { v: 42 };
  let phase = 0;
  for (let i = Math.floor(from * RATE); i < Math.min(Math.floor(to * RATE), data.length); i++) {
    const t = i / RATE;
    const syllable = 0.5 + 0.5 * Math.sin(2 * Math.PI * 4 * t);
    phase += (2 * Math.PI * 300) / RATE;
    data[i] = Math.sin(phase) * amp * syllable + noise(seed) * 0.08 * syllable;
  }
}

describe("vocalHintsFromBuffer", () => {
  it("находит вокальную область и паузу: вступление 20с, пауза 45–47с, аутро с 100с", () => {
    const dur = 120;
    const data = new Float32Array(RATE * dur);
    sing(data, 20, 45, 0.5); // куплет
    sing(data, 47, 100, 0.5); // припев после паузы 45–47с
    const hints = vocalHintsFromBuffer(fakeBuffer(data), dur);
    expect(hints).not.toBeNull();
    expect(hints!.vocalStart).toBeGreaterThan(17);
    expect(hints!.vocalStart).toBeLessThan(23);
    expect(hints!.vocalEnd).toBeGreaterThan(97);
    expect(hints!.vocalEnd).toBeLessThan(104);
    expect(Array.isArray(hints!.boundaries)).toBe(true);
    // пауза 45–47с найдена как граница
    expect(hints!.boundaries.some((b) => b > 43 && b < 49)).toBe(true);
  });

  it("плоский тихий сигнал — null (анализ бессмыслен)", () => {
    const data = new Float32Array(RATE * 30); // чистая тишина
    expect(vocalHintsFromBuffer(fakeBuffer(data), 30)).toBeNull();
  });

  it("слишком короткий буфер — null", () => {
    const data = new Float32Array(RATE * 4);
    expect(vocalHintsFromBuffer(fakeBuffer(data), 4)).toBeNull();
  });

  it("вокал без пауз — пустой список границ", () => {
    const dur = 60;
    const data = new Float32Array(RATE * dur);
    sing(data, 5, 55, 0.5);
    const hints = vocalHintsFromBuffer(fakeBuffer(data), dur);
    expect(hints).not.toBeNull();
    expect(hints!.boundaries.length).toBe(0);
    expect(hints!.vocalStart).toBeLessThan(8);
    expect(hints!.vocalEnd).toBeGreaterThan(52);
  });
});

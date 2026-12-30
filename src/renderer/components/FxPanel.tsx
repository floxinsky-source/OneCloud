// Панель эффектов звука: пресеты «Slowed + Reverb» / «Nightcore» и слайдеры
// скорости (vinyl-стиль: питч следует за скоростью), питча (полутоны) и реверба.
// Скорость 1 / питч 0 / реверб 0 = исходный звук.
import { useApp } from "../store";
import type { FxSettings } from "../../shared/types";

const PRESETS: { label: string; fx: FxSettings }[] = [
  { label: "Обычная", fx: { on: false, speed: 1, pitch: 0, reverb: 0 } },
  { label: "Slowed + Reverb", fx: { on: true, speed: 0.82, pitch: 0, reverb: 45 } },
  { label: "Nightcore", fx: { on: true, speed: 1.27, pitch: 0, reverb: 0 } },
  { label: "Slowed", fx: { on: true, speed: 0.86, pitch: 0, reverb: 0 } },
];

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export function FxPanel({ embedded = false }: { embedded?: boolean }) {
  const fx = useApp((s) => s.ui.fx);
  const setUi = useApp((s) => s.setUi);

  const update = (patch: Partial<FxSettings>): void => {
    const next: FxSettings = { ...fx, ...patch, on: true };
    setUi({ fx: next });
  };
  const applyPreset = (p: FxSettings): void => {
    setUi({ fx: { ...p } });
  };

  const activePreset = PRESETS.findIndex((p) => p.fx.on === fx.on && Math.abs(p.fx.speed - fx.speed) < 0.005 && Math.abs(p.fx.pitch - fx.pitch) < 0.05 && Math.abs(p.fx.reverb - fx.reverb) < 0.5);

  return (
    <div
      className={embedded ? "flex flex-col gap-3.5" : "w-[300px] rounded-2xl border border-white/[0.12] p-4 flex flex-col gap-3.5"}
      style={embedded ? undefined : { background: "linear-gradient(180deg, #17171a, #101012)", boxShadow: "0 24px 60px rgba(0,0,0,0.6)" }}
    >
      <div className="flex items-center justify-between">
        <div className="text-[13px] font-extrabold">Эффекты звука</div>
        {fx.on && (
          <button className="text-[11px] text-white/45 hover:text-white transition" onClick={() => applyPreset(PRESETS[0].fx)}>
            Сбросить
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {PRESETS.map((p, i) => (
          <button
            key={p.label}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition ${
              activePreset === i ? "text-white bg-[rgba(var(--oc-accent-rgb,225,6,19),0.3)] border border-[rgba(var(--oc-accent-rgb,225,6,19),0.6)]" : "text-white/60 hover:text-white bg-white/[0.06] border border-white/[0.12]"
            }`}
            onClick={() => applyPreset(p.fx)}
          >
            {p.label}
          </button>
        ))}
      </div>

      <Slider
        label="Скорость"
        value={fx.speed}
        min={0.5}
        max={1.5}
        step={0.01}
        display={`${fx.speed.toFixed(2)}x`}
        onChange={(v) => update({ speed: clamp(v, 0.5, 1.5) })}
      />
      <Slider
        label="Питч (тон)"
        value={fx.pitch}
        min={-6}
        max={6}
        step={0.5}
        display={`${fx.pitch > 0 ? "+" : ""}${fx.pitch.toFixed(1)} пт`}
        onChange={(v) => update({ pitch: clamp(v, -6, 6) })}
      />
      <Slider
        label="Реверберация"
        value={fx.reverb}
        min={0}
        max={100}
        step={1}
        display={`${Math.round(fx.reverb)}%`}
        onChange={(v) => update({ reverb: clamp(v, 0, 100) })}
      />
      <div className="text-[10.5px] text-white/35 leading-snug">
        Скорость и питч работают как на виниловой пластинке: замедление понижает тон, ускорение повышает — так звучат slowed и nightcore.
      </div>
    </div>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (v: number) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between text-[11.5px]">
        <span className="text-white/60 font-bold">{label}</span>
        <span className="text-white/85 tabular-nums">{display}</span>
      </div>
      <input
        type="range" aria-label={label}
        className="range w-full"
        style={{ ["--fill" as string]: `${((value - min) / (max - min)) * 100}%` }}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

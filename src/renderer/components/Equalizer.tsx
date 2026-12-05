// Мини-эквалайзер играющего трека.
interface EqualizerProps {
  playing: boolean;
  bars?: number;
  className?: string;
  barClass?: string;
}

export function Equalizer({ playing, bars = 4, className = "", barClass = "bg-[rgb(var(--oc-accent-rgb,225,6,19))]" }: EqualizerProps) {
  return (
    <span className={`inline-flex items-end gap-[2px] h-[14px] ${className}`}>
      {Array.from({ length: bars }, (_, i) => (
        <span
          key={i}
          className={`w-[3px] rounded-full ${playing ? "eq-bar" : ""} ${barClass}`}
          style={{
            height: "100%",
            animationDelay: `${i * 0.16}s`,
            animationDuration: `${0.75 + (i % 3) * 0.14}s`,
            transform: playing ? undefined : "scaleY(0.3)",
            opacity: playing ? 1 : 0.5,
          }}
        />
      ))}
    </span>
  );
}

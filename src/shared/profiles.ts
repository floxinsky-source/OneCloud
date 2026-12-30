// Профили производительности: Classic / Lite / Ultra-Lite.
// Чистые функции без side-effect'ов — используются онбордингом, настройками
// и рантаймом (глушение блюра/анимаций/визуализатора). Покрыты тестами.

export type PerfProfile = "classic" | "lite" | "ultra";

export interface ProfileInfo {
  key: PerfProfile;
  label: string;
  hint: string;
  /** краткий список отличий для карточки онбординга */
  bullets: string[];
}

export const PROFILE_INFOS: ProfileInfo[] = [
  {
    key: "classic",
    label: "Classic",
    hint: "Жидкое стекло, полноэкранные сцены и пульсация в такт музыке",
    bullets: ["Все эффекты и свечения", "60 FPS анимации", "Визуализатор и пульс акцента"],
  },
  {
    key: "lite",
    label: "Lite",
    hint: "Меньше размытия и слоёв. Частота кадров визуализатора ограничена",
    bullets: ["Без backdrop-размытия", "Спокойный фон без пульса", "Минимум анимаций"],
  },
  {
    key: "ultra",
    label: "Ultra-Lite",
    hint: "Статичный фон, без визуализатора и прозрачных эффектов. Текст островка доступен",
    bullets: ["Никаких фоновых слоёв и свечений", "Визуализатор и пульс выключены", "Скромный прогресс-бар без жидких эффектов"],
  },
];

/**
 * Рекомендация профиля по объёму оперативной памяти (как в онбординге Rustsound):
 * ≤4 ГБ — Ultra-Lite, ≤8 ГБ — Lite, иначе Classic. Неизвестный/нулевой объём — Lite
 * (безопасный максимум экономии без потери вида? нет: Lite, он достаточно красив).
 */
export function recommendProfile(totalMemBytes: number | null | undefined): PerfProfile {
  if (!totalMemBytes || !Number.isFinite(totalMemBytes) || totalMemBytes <= 0) return "lite";
  const gb = totalMemBytes / (1024 * 1024 * 1024);
  if (gb <= 4.5) return "ultra";
  if (gb <= 8.5) return "lite";
  return "classic";
}

/** Какие настройки UI профиль жёстко глушит (применяются как переопределение). */
export function profileOverrides(profile: PerfProfile): { bgAnimations: boolean; blurIntensity: number; accentPulse: boolean } {
  if (profile === "ultra") return { bgAnimations: false, blurIntensity: 0.4, accentPulse: false };
  if (profile === "lite") return { bgAnimations: true, blurIntensity: 0.4, accentPulse: true };
  return { bgAnimations: true, blurIntensity: 1, accentPulse: true };
}

/** Рантайм-гейты: что функция должна просто проверить, не трогая настройки пользователя. */
export function profileAllows(profile: PerfProfile, feature: "visualizer" | "accentPulse" | "islandLyric" | "liquidBar"): boolean {
  switch (profile) {
    case "classic":
      return true;
    case "lite":
      return feature !== "liquidBar";
    case "ultra":
      return feature === "islandLyric";
  }
}

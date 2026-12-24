// Онбординг-визард из трёх шагов (как в классических плеерах):
// 1. Приветствие → 2. Режим работы по объёму ОЗУ (Classic / Lite / Ultra-Lite)
// → 3. Выбор темы оформления. Прогресс — три полоски сверху, оранжево-красная — активный шаг.
// Повторно открывается кнопкой в настройках («Показать экран приветствия снова»).
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { api } from "../api";
import { useApp } from "../store";
import { recommendProfile, PROFILE_INFOS, type PerfProfile } from "../../shared/profiles";
import { THEME_PRESETS, type ThemePresetId } from "../../shared/themePresets";
import { profileOverrides } from "../../shared/profiles";
import { CheckIcon, StarLogo, Spinner } from "./Icons";

const GB = 1024 * 1024 * 1024;

export function OnboardingModal() {
  const open = useApp((s) => s.onboardingOpen);
  const closeOnboarding = useApp((s) => s.closeOnboarding);
  const setUi = useApp((s) => s.setUi);
  const ui = useApp((s) => s.ui);
  const toast = useApp((s) => s.toast);

  const [step, setStep] = useState(0);
  const [memGb, setMemGb] = useState<number | null>(null);
  const [recommended, setRecommended] = useState<PerfProfile>("classic");
  const [pickedProfile, setPickedProfile] = useState<PerfProfile | null>(null);
  const [pickedTheme, setPickedTheme] = useState<ThemePresetId | null>(null);
  const [finishing, setFinishing] = useState(false);

  // шаг 2: объём оперативки с машины → рекомендация (один раз на открытие)
  useEffect(() => {
    if (!open) return;
    setStep(0);
    setPickedProfile(null);
    setPickedTheme(null);
    setFinishing(false);
    void api()
      .sysMem()
      .then((bytes) => {
        if (!bytes) return;
        setMemGb(Math.round((bytes / GB) * 10) / 10);
        setRecommended(recommendProfile(bytes));
      })
      .catch(() => undefined);
  }, [open]);

  const profile = pickedProfile ?? recommended;
  const theme = pickedTheme ?? ui.themePreset;

  const finish = async (): Promise<void> => {
    setFinishing(true);
    // профиль применяет свои переопределения поверх текущих настроек (блюр/фон/пульс),
    // чтобы переключение работало мгновенно и без перезапуска
    const overrides = profileOverrides(profile);
    setUi({
      profile,
      themePreset: theme,
      onboardingDone: true,
      ...overrides,
    });
    // главный экран сразу красим под выбранную тему (App.tsx подхватит через ui)
    try {
      localStorage.setItem("oc-welcome-done", "1");
    } catch {
      // без localStorage — не страшно
    }
    toast(`Готово: профиль «${PROFILE_INFOS.find((p) => p.key === profile)?.label}», тема «${THEME_PRESETS.find((t) => t.id === theme)?.label}»`, "success");
    await new Promise((r) => setTimeout(r, 120));
    closeOnboarding();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="onboarding"
          className="fixed inset-0 z-[95] flex items-center justify-center p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          style={{ background: "rgba(0,0,0,0.82)", backdropFilter: "blur(14px)" }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 26 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 18 }}
            transition={{ type: "spring", stiffness: 300, damping: 30 }}
            className="glass glass-blur relative w-[min(760px,94vw)] max-h-[92vh] overflow-y-auto thin-scroll rounded-3xl p-7 flex flex-col glow-ring"
            style={{ background: "linear-gradient(180deg, #131316, #0c0c0e)" }}
          >
            {/* прогресс: три полоски, активная — акцентная */}
            <div className="flex gap-2 mb-6">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className={`h-1.5 flex-1 rounded-full transition-colors duration-300 ${
                    i <= step ? "bg-[rgb(var(--oc-accent-rgb,225,6,19))]" : "bg-white/[0.09]"
                  }`}
                />
              ))}
            </div>

            {step === 0 && (
              <div className="flex flex-col items-center text-center py-8">
                <div className="mb-5 beat">
                  <StarLogo size={72} />
                </div>
                <h1 className="text-[24px] font-extrabold tracking-tight">
                  Добро пожаловать в <span className="text-[rgb(var(--oc-accent-rgb,225,6,19))]">OneCloud</span>
                </h1>
                <p className="text-[13.5px] text-white/55 mt-2.5 max-w-[420px] leading-relaxed">
                  Плеер SoundCloud с синхронными текстами песен. Два быстрых шага — и всё готово:
                  подберём режим под твой компьютер и выберем оформление.
                </p>
                <div className="flex items-center gap-3 mt-8">
                  <button
                    className="px-5 py-2.5 rounded-xl text-[13px] font-semibold text-white/60 hover:text-white hover:bg-white/[0.08] transition"
                    onClick={() => void finish()}
                  >
                    Пропустить
                  </button>
                  <button
                    className="px-7 py-3 rounded-xl text-[14px] font-bold text-white flex items-center gap-2 transition"
                    style={{
                      background: "linear-gradient(135deg, rgb(var(--oc-accent-rgb, 225, 6, 19)), color-mix(in srgb, rgb(var(--oc-accent-rgb, 225, 6, 19)) 70%, #000))",
                      boxShadow: "0 6px 24px rgba(var(--oc-accent-rgb, 225, 6, 19),0.45)",
                    }}
                    onClick={() => setStep(1)}
                  >
                    Настроить →
                  </button>
                </div>
              </div>
            )}

            {step === 1 && (
              <div className="flex flex-col">
                <h2 className="text-[19px] font-extrabold">Выберите режим работы</h2>
                <p className="text-[13px] text-white/55 mt-1.5 mb-5">
                  {memGb != null ? (
                    <>
                      На этом компьютере обнаружено: <b className="text-white/85">{memGb} ГБ</b> оперативной памяти —
                      рекомендуем режим <b className="text-[rgb(var(--oc-accent-rgb,225,6,19))]">{PROFILE_INFOS.find((p) => p.key === recommended)?.label}</b>
                    </>
                  ) : (
                    "Определяем характеристики компьютера…"
                  )}
                </p>
                <div className="grid grid-cols-3 gap-3">
                  {PROFILE_INFOS.map((p) => {
                    const active = profile === p.key;
                    const isRec = p.key === recommended;
                    return (
                      <button
                        key={p.key}
                        onClick={() => setPickedProfile(p.key)}
                        className={`relative text-left rounded-2xl p-4 border transition ${
                          active
                            ? "border-[rgb(var(--oc-accent-rgb,225,6,19))] bg-[rgba(var(--oc-accent-rgb,225,6,19),0.12)]"
                            : "border-white/[0.1] bg-white/[0.03] hover:border-white/25 hover:bg-white/[0.06]"
                        }`}
                      >
                        {isRec && (
                          <span className="absolute top-2.5 right-2.5 px-1.5 py-0.5 rounded-md text-[9.5px] font-extrabold uppercase tracking-wide text-white bg-[rgb(var(--oc-accent-rgb,225,6,19))]">
                            вам
                          </span>
                        )}
                        <div className="text-[15px] font-extrabold mb-1">{p.label}</div>
                        <div className="text-[11px] text-white/50 leading-snug mb-2.5 min-h-[42px]">{p.hint}</div>
                        <ul className="text-[10.5px] text-white/40 leading-relaxed flex flex-col gap-0.5">
                          {p.bullets.map((b) => (
                            <li key={b} className="flex gap-1.5">
                              <span className="text-[rgb(var(--oc-accent-rgb,225,6,19))] shrink-0">•</span>
                              {b}
                            </li>
                          ))}
                        </ul>
                      </button>
                    );
                  })}
                </div>
                <div className="flex justify-between mt-6">
                  <button
                    className="px-5 py-2.5 rounded-xl text-[13px] font-semibold text-white/60 hover:text-white hover:bg-white/[0.08] transition"
                    onClick={() => setStep(0)}
                  >
                    ← Назад
                  </button>
                  <button
                    className="px-7 py-3 rounded-xl text-[14px] font-bold text-white transition"
                    style={{
                      background: "linear-gradient(135deg, rgb(var(--oc-accent-rgb, 225, 6, 19)), color-mix(in srgb, rgb(var(--oc-accent-rgb, 225, 6, 19)) 70%, #000))",
                      boxShadow: "0 6px 24px rgba(var(--oc-accent-rgb, 225, 6, 19),0.45)",
                    }}
                    onClick={() => setStep(2)}
                  >
                    Выбрать дизайн →
                  </button>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="flex flex-col">
                <h2 className="text-[19px] font-extrabold">Выберите дизайн</h2>
                <p className="text-[13px] text-white/55 mt-1.5 mb-5">
                  Основная тема — кроваво-красный и чёрный. В Lite и Ultra-Lite тяжёлые свечения
                  приглушаются, чтобы приложение летало.
                </p>
                <div className="grid grid-cols-5 gap-2.5">
                  {THEME_PRESETS.map((t) => {
                    const active = theme === t.id;
                    return (
                      <button
                        key={t.id}
                        title={t.hint}
                        onClick={() => setPickedTheme(t.id)}
                        className={`relative rounded-2xl p-2.5 border transition ${
                          active
                            ? "border-white/70 bg-white/[0.08]"
                            : "border-white/[0.1] bg-white/[0.03] hover:border-white/30 hover:bg-white/[0.06]"
                        }`}
                      >
                        <div
                          className="w-full h-16 rounded-xl mb-2 relative overflow-hidden"
                          style={{ background: t.preview[0] }}
                        >
                          <span
                            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-9 h-9 rounded-full"
                            style={{ background: t.preview[1], boxShadow: `0 0 18px ${t.preview[1]}` }}
                          />
                          <span
                            className="absolute left-2.5 right-2.5 bottom-2 h-1 rounded-full"
                            style={{ background: t.preview[2], opacity: 0.85 }}
                          />
                        </div>
                        <div className="text-[12px] font-bold truncate">{t.label}</div>
                        {active && (
                          <span className="absolute top-1.5 right-1.5 text-[rgb(var(--oc-accent-rgb,225,6,19))]">
                            <CheckIcon size={15} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className="text-[11.5px] text-white/40 mt-2.5 min-h-[16px]">
                  {THEME_PRESETS.find((t) => t.id === theme)?.hint}
                </div>
                <div className="flex justify-between mt-5">
                  <button
                    className="px-5 py-2.5 rounded-xl text-[13px] font-semibold text-white/60 hover:text-white hover:bg-white/[0.08] transition"
                    onClick={() => setStep(1)}
                  >
                    ← Назад
                  </button>
                  <button
                    className="px-7 py-3 rounded-xl text-[14px] font-bold text-white flex items-center gap-2 transition disabled:opacity-60"
                    style={{
                      background: "linear-gradient(135deg, rgb(var(--oc-accent-rgb, 225, 6, 19)), color-mix(in srgb, rgb(var(--oc-accent-rgb, 225, 6, 19)) 70%, #000))",
                      boxShadow: "0 6px 24px rgba(var(--oc-accent-rgb, 225, 6, 19),0.45)",
                    }}
                    disabled={finishing}
                    onClick={() => void finish()}
                  >
                    {finishing ? <Spinner size={15} /> : <CheckIcon size={16} />}
                    Запустить OneCloud
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

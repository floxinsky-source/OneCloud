import { IslandStats } from "../components/IslandStats";
// Страница «Настройки»: профиль производительности и темы, текст песен, оформление,
// звук, устройство вывода, автовозобновление, автозапуск и глобальные хоткеи,
// перевод текста, Last.fm, Telegram, Discord, поведение окна (трей), кэш и аккаунт.
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { api } from "../api";
import { useApp } from "../store";
import { LogoutIcon, Spinner, TimerIcon, UndoIcon } from "../components/Icons";
import type { LastfmStatus, UiSettings } from "../../shared/types";
import type { UpdateState } from "../../shared/ipc";
import { PROFILE_INFOS, recommendProfile, type PerfProfile } from "../../shared/profiles";
import { THEME_PRESETS, type ThemePresetId } from "../../shared/themePresets";

function Row({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-6 py-3">
      <div className="min-w-0">
        <div className="text-[13.5px] font-semibold text-white/90">{title}</div>
        {hint && <div className="text-[11.5px] text-white/45 mt-0.5 leading-relaxed">{hint}</div>}
      </div>
      <div className="shrink-0 flex items-center gap-3">{children}</div>
    </div>
  );
}

function Slider({
  value,
  min,
  max,
  step,
  format,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className="flex items-center gap-3 w-[240px]">
      <input
        type="range"
        className="range flex-1"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ ["--fill" as string]: `${pct}%` }}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span className="text-[12px] text-white/60 tabular-nums w-12 text-right">{format(value)}</span>
    </div>
  );
}

function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      className={`relative w-11 h-6.5 rounded-full border transition-colors ${
        on ? "bg-[rgba(var(--oc-accent-rgb,225,6,19),0.85)] border-[rgb(var(--oc-accent-rgb,225,6,19))]" : "bg-white/[0.08] border-white/[0.15]"
      }`}
      onClick={() => onChange(!on)}
      role="switch"
      aria-checked={on}
    >
      <motion.span
        className="absolute top-1/2 -translate-y-1/2 w-4.5 h-4.5 rounded-full bg-white shadow"
        animate={{ left: on ? 26 : 5 }}
        transition={{ type: "spring", stiffness: 500, damping: 30 }}
        style={{ width: 18, height: 18 }}
      />
    </button>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 260, damping: 26 }}
      className="glass p-5 flex flex-col"
    >
      <h2 className="text-[11px] uppercase tracking-[0.14em] text-white/45 font-semibold mb-1">{title}</h2>
      <div className="divide-y divide-white/[0.05]">{children}</div>
    </motion.section>
  );
}

const LANGS: [string, string][] = [
  ["ru", "Русский"],
  ["en", "Английский"],
  ["es", "Испанский"],
  ["de", "Немецкий"],
  ["fr", "Французский"],
  ["uk", "Украинский"],
];

const HOTKEYS: [string, string][] = [
  ["Control+Alt+O", "Ctrl+Alt+O"],
  ["Control+Alt+M", "Ctrl+Alt+M"],
  ["Control+Shift+S", "Ctrl+Shift+S"],
  ["Alt+Space", "Alt+Пробел"],
];

function textInputCls(extra = ""): string {
  return `h-9 px-3 rounded-xl bg-white/[0.06] border border-white/[0.12] text-[12.5px] outline-none focus:border-[rgba(var(--oc-accent-rgb,225,6,19),0.65)] transition ${extra}`;
}

export function SettingsPage() {
  const ui = useApp((s) => s.ui);
  const setUi = useApp((s) => s.setUi);
  const profile = useApp((s) => s.profile);
  const doLogin = useApp((s) => s.doLogin);
  const doLogout = useApp((s) => s.doLogout);
  const clearLyricsCache = useApp((s) => s.clearLyricsCache);
  const shiftLyrics = useApp((s) => s.shiftLyrics);
  const resetLyricsShift = useApp((s) => s.resetLyricsShift);
  const lyricsOffset = useApp((s) => s.lyricsOffset);
  const current = useApp((s) => s.current);
  const sleepMode = useApp((s) => s.sleepMode);
  const setSleepTimer = useApp((s) => s.setSleepTimer);
  const startOnboarding = useApp((s) => s.startOnboarding);
  const openWhatsNew = useApp((s) => s.openWhatsNew);
  const [busy, setBusy] = useState(false);
  const [memGb, setMemGb] = useState<number | null>(null);

  useEffect(() => {
    void api()
      .sysMem()
      .then((bytes) => setMemGb(bytes ? Math.round((bytes / (1024 * 1024 * 1024)) * 10) / 10 : null))
      .catch(() => undefined);
  }, []);

  return (
    <div className="h-full overflow-y-auto px-6 py-5 flex flex-col gap-4 pb-8">
      <h1 className="text-[22px] font-extrabold tracking-tight shrink-0">Настройки</h1>

      <IslandStats />

      <Section title="Профиль производительности">
        <Row
          title="Режим работы"
          hint={
            memGb != null
              ? `На этом ПК ${memGb} ГБ ОЗУ — рекомендуем «${PROFILE_INFOS.find((p) => p.key === recommendProfile(memGb * 1024 ** 3))?.label}»`
              : "Классический — полный вид; Lite и Ultra-Lite глушат эффекты ради скорости"
          }
        >
          <div className="flex items-center gap-1 p-1 rounded-2xl bg-white/[0.06] border border-white/[0.1]">
            {PROFILE_INFOS.map((p) => (
              <button
                key={p.key}
                title={p.hint}
                className={`px-3 py-1.5 rounded-xl text-[11.5px] font-bold transition ${
                  ui.profile === p.key ? "text-white bg-[rgba(var(--oc-accent-rgb,225,6,19),0.3)]" : "text-white/50 hover:text-white/85"
                }`}
                onClick={() => {
                  if (p.key === ui.profile) return;
                  setUi({ profile: p.key as PerfProfile });
                  useApp.getState().toast(`Профиль: ${p.label}`, "success");
                }}
              >
                {p.label}
              </button>
            ))}
          </div>
        </Row>
        <Row
          title="Экран приветствия"
          hint="Онбординг заново: выбор режима по объёму памяти и темы"
        >
          <button
            className="px-4 py-2 rounded-xl text-[12.5px] font-bold text-white/85 bg-white/[0.06] border border-white/[0.12] hover:bg-white/[0.13] transition"
            onClick={() => startOnboarding()}
          >
            Показать снова
          </button>
        </Row>
      </Section>

      <Section title="Тема оформления">
        <Row title="Пресет" hint="Основная база — кроваво-красный и чёрный; монохромные темы подкрашивают акцент, только если в «Акценте интерфейса» стоит «Кровавый»">
          <div className="flex items-center gap-1.5 flex-wrap">
            {THEME_PRESETS.map((t) => (
              <button
                key={t.id}
                title={t.hint}
                className={`px-3 py-1.5 rounded-xl text-[11.5px] font-bold transition border flex items-center gap-2 ${
                  ui.themePreset === t.id ? "border-white/70 text-white" : "border-white/[0.12] text-white/55 hover:text-white/85"
                }`}
                onClick={() => setUi({ themePreset: t.id as ThemePresetId })}
              >
                <span
                  className="inline-block w-3.5 h-3.5 rounded-full border border-white/20"
                  style={{ background: `linear-gradient(135deg, ${t.preview[1]}, ${t.preview[0]})` }}
                />
                {t.label}
              </button>
            ))}
          </div>
        </Row>
        <Row title="Реактивный акцент" hint="Обложка и прогресс-бар пульсируют в такт басу">
          <Toggle on={ui.accentPulse && ui.profile !== "ultra"} onChange={(v) => setUi({ accentPulse: v })} />
        </Row>
      </Section>

      <Section title="Полноэкранный режим">
        <Row title="Фон" hint="«Кровавый» — фирменный красный всегда; «Под обложку» — цвета из палитры трека; «Чёрный» — чистый фон без пятен">
          <div className="flex items-center gap-1 p-1 rounded-2xl bg-white/[0.06] border border-white/[0.1]">
            {[
              { key: "blood", label: "Кровавый" },
              { key: "cover", label: "Обложка" },
              { key: "black", label: "Чёрный" },
            ].map((b) => (
              <button
                key={b.key}
                className={`px-3 py-1.5 rounded-xl text-[11.5px] font-bold transition ${
                  ui.fsBg === b.key ? "text-white bg-[rgba(var(--oc-accent-rgb,225,6,19),0.3)]" : "text-white/50 hover:text-white/85"
                }`}
                onClick={() => setUi({ fsBg: b.key as UiSettings["fsBg"] })}
              >
                {b.label}
              </button>
            ))}
          </div>
        </Row>
        <Row title="Анимированные пятна" hint="Плавно плывущие пятна цвета фона (в «Чёрном» фоне не показываются)">
          <Toggle on={ui.fsBlobs} onChange={(v) => setUi({ fsBlobs: v })} />
        </Row>
        <Row title="Зерно и виньетка" hint="Кинематографичная плёнка поверх полноэкранного режима">
          <Toggle on={ui.fsGrain} onChange={(v) => setUi({ fsGrain: v })} />
        </Row>
      </Section>

      <Section title="Текст песен">
        <Row title="Размер шрифта текста" hint="Применяется к панели и полноэкранному тексту">
          <Slider
            value={ui.lyricScale}
            min={0.8}
            max={1.5}
            step={0.05}
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => setUi({ lyricScale: v })}
          />
        </Row>
        <Row title="Опережение подсветки" hint="Слова подсвечиваются чуть раньше, чтобы попадать в голос">
          <Slider
            value={ui.lookaheadMs}
            min={0}
            max={300}
            step={10}
            format={(v) => `${v} мс`}
            onChange={(v) => setUi({ lookaheadMs: v })}
          />
        </Row>
        <Row
          title="Сдвиг текста для текущего трека"
          hint={current ? `Мелкая подстройка таймингов; запоминается для «${current.title}»` : "Включите трек, чтобы подстроить текст"}
        >
          <div className="flex items-center gap-1.5">
            <button
              className="px-2 py-1 rounded-lg text-[11px] font-bold text-white/70 hover:text-white bg-white/[0.06] hover:bg-white/[0.12] transition"
              onClick={() => shiftLyrics(-0.1)}
            >
              −0.1с
            </button>
            <button
              className="px-2 py-1 rounded-lg text-[11px] font-bold text-white/70 hover:text-white bg-white/[0.06] hover:bg-white/[0.12] transition"
              onClick={() => shiftLyrics(-0.5)}
            >
              −0.5с
            </button>
            <span className="tabular-nums text-white/60 text-[12px] w-11 text-center">
              {lyricsOffset > 0 ? "+" : ""}
              {lyricsOffset.toFixed(1)}
            </span>
            <button
              className="px-2 py-1 rounded-lg text-[11px] font-bold text-white/70 hover:text-white bg-white/[0.06] hover:bg-white/[0.12] transition"
              onClick={() => shiftLyrics(0.5)}
            >
              +0.5с
            </button>
            <button
              className="px-2 py-1 rounded-lg text-[11px] font-bold text-white/70 hover:text-white bg-white/[0.06] hover:bg-white/[0.12] transition"
              onClick={() => shiftLyrics(0.1)}
            >
              +0.1с
            </button>
            <button
              className="p-1.5 rounded-lg text-white/60 hover:text-white hover:bg-white/[0.12] transition"
              title="Сбросить сдвиг"
              onClick={resetLyricsShift}
            >
              <UndoIcon size={14} />
            </button>
          </div>
        </Row>
      </Section>

      <Section title="Оформление">
        <Row
          title="Цвета из обложки"
          hint="Акцент интерфейса берётся из палитры обложки играющего трека"
        >
          <div className="flex items-center gap-1 p-1 rounded-2xl bg-white/[0.06] border border-white/[0.1]">
            {(
              [
                ["everywhere", "Везде"],
                ["bright", "Полноэкранный и главная"],
                ["off", "Выключено"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                className={`px-3 py-1.5 rounded-xl text-[11.5px] font-bold transition ${
                  ui.colorMode === key ? "text-white bg-[rgba(var(--oc-accent-rgb,225,6,19),0.3)]" : "text-white/50 hover:text-white/85"
                }`}
                onClick={() => setUi({ colorMode: key })}
              >
                {label}
              </button>
            ))}
          </div>
        </Row>
        <Row title="Режим текста в полноэкранном виде" hint="Переключается и прямо в полноэкранном режиме">
          <div className="flex items-center gap-1 p-1 rounded-2xl bg-white/[0.06] border border-white/[0.1]">
            {(
              [
                ["karaoke", "Караоке"],
                ["kino", "Кино"],
                ["minimal", "Минимал"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                className={`px-3 py-1.5 rounded-xl text-[11.5px] font-bold transition ${
                  ui.lyricsMode === key ? "text-white bg-[rgba(var(--oc-accent-rgb,225,6,19),0.3)]" : "text-white/50 hover:text-white/85"
                }`}
                onClick={() => setUi({ lyricsMode: key })}
              >
                {label}
              </button>
            ))}
          </div>
        </Row>
        <Row
          title="Акцент интерфейса"
          hint="Фиксированный цвет или палитра обложки (режим «Цвета из обложки» выше)"
        >
          <div className="flex items-center gap-1.5">
            {[
              ["auto", "Кровавый", "#c4000f"],
              ["rgb(var(--oc-accent-rgb, 225, 6, 19))", "", "rgb(var(--oc-accent-rgb, 225, 6, 19))"],
              ["#FF3B30", "", "#FF3B30"],
              ["#C62828", "", "#C62828"],
              ["#E8590C", "", "#E8590C"],
              ["#8E2440", "", "#8E2440"],
            ].map(([key, label, color]) => (
              <button
                key={key as string}
                className={`h-8 rounded-lg px-2.5 text-[11px] font-bold transition border ${
                  ui.accentPreset === key ? "border-white/70 text-white" : "border-white/[0.12] text-white/50 hover:text-white/85"
                }`}
                style={color ? { background: `${color}33` } : undefined}
                onClick={() => setUi({ accentPreset: key as string })}
                title={label || String(color)}
              >
                {label || (
                  <span className="inline-block w-4 h-4 rounded-full align-middle" style={{ background: String(color) }} />
                )}
              </button>
            ))}
          </div>
        </Row>
        <Row title="Скорость воспроизведения" hint="0.75x–1.5x, тон сохраняется">
          <div className="flex items-center gap-1 p-1 rounded-2xl bg-white/[0.06] border border-white/[0.1]">
            {[0.75, 1, 1.25, 1.5].map((r) => (
              <button
                key={r}
                className={`px-3 py-1.5 rounded-xl text-[11.5px] font-bold tabular-nums transition ${
                  ui.speed === r ? "text-white bg-[rgba(var(--oc-accent-rgb,225,6,19),0.3)]" : "text-white/50 hover:text-white/85"
                }`}
                onClick={() => setUi({ speed: r })}
              >
                {r}x
              </button>
            ))}
          </div>
        </Row>
        <Row title="Таймер сна" hint="Плавное затухание громкости перед паузой">
          <div className="flex items-center gap-1 p-1 rounded-2xl bg-white/[0.06] border border-white/[0.1]">
            {(
              [
                ["off", "Выкл"],
                ["15", "15 м"],
                ["30", "30 м"],
                ["60", "60 м"],
                ["end", "До конца трека"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                className={`px-3 py-1.5 rounded-xl text-[11.5px] font-bold transition ${
                  sleepMode === key ? "text-white bg-[rgba(var(--oc-accent-rgb,225,6,19),0.3)]" : "text-white/50 hover:text-white/85"
                }`}
                onClick={() => setSleepTimer(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </Row>
        <Row title="Размытие фона" hint="Интенсивность свечения из цвета обложки">
          <Slider
            value={ui.blurIntensity}
            min={0.4}
            max={1.6}
            step={0.1}
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => setUi({ blurIntensity: v })}
          />
        </Row>
        <Row title="Анимации фона" hint="Мягкое свечение, реагирующее на смену трека">
          <Toggle on={ui.bgAnimations} onChange={(v) => setUi({ bgAnimations: v })} />
        </Row>
      </Section>

      <Section title="Звук">
        <Row title="Громкость по умолчанию" hint="Устанавливается при запуске приложения">
          <Slider
            value={ui.defaultVolume}
            min={0}
            max={1}
            step={0.05}
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => setUi({ defaultVolume: v })}
          />
        </Row>
        <Row title="Устройство вывода" hint="Колонки, наушники, Bluetooth — применяется мгновенно к текущему звуку">
          <DeviceSelect />
        </Row>
      </Section>

      <Section title="Авто-таймкоды текста">
        <Row
          title="Анализировать звук для таймингов"
          hint="Если синхронного текста не нашлось: приложение скачивает трек, находит вокальную область и паузы между куплетами и раскладывает строки по ним. Иначе — умная раскладка по слогам и строфам"
        >
          <Toggle on={ui.autoTimings} onChange={(v) => setUi({ autoTimings: v })} />
        </Row>
      </Section>

      <Section title="Перевод текста">
        <Row title="Показывать перевод" hint="Второй строкой мелким шрифтом под каждой строкой текста">
          <Toggle on={ui.translateOn} onChange={(v) => setUi({ translateOn: v })} />
        </Row>
        <Row title="Язык перевода" hint="Бесплатный сервис без ключей; перевод кэшируется локально">
          <div className="flex items-center gap-1 p-1 rounded-2xl bg-white/[0.06] border border-white/[0.1]">
            {LANGS.map(([code, label]) => (
              <button
                key={code}
                className={`px-2.5 py-1.5 rounded-xl text-[11.5px] font-bold transition ${
                  ui.translateLang === code ? "text-white bg-[rgba(var(--oc-accent-rgb,225,6,19),0.3)]" : "text-white/50 hover:text-white/85"
                }`}
                onClick={() => setUi({ translateLang: code })}
              >
                {label}
              </button>
            ))}
          </div>
        </Row>
      </Section>

      <Section title="Автозапуск и окно">
        <Row title="Запускать вместе с Windows" hint="Приложение стартует свернутым в трей, звук не включается">
          <Toggle on={ui.autostart} onChange={(v) => setUi({ autostart: v })} />
        </Row>
        <Row title="Продолжать с места остановки" hint="После перезапуска приложение само перемотает восстановленный трек на позицию, где ты остановился">
          <Toggle on={ui.autoResume} onChange={(v) => setUi({ autoResume: v })} />
        </Row>
        <Row title="Глобальная горячая клавиша окна" hint="Показать/спрятать приложение из любого места, даже когда окно спрятано">
          <div className="flex items-center gap-1 p-1 rounded-2xl bg-white/[0.06] border border-white/[0.1]">
            {HOTKEYS.map(([accel, label]) => (
              <button
                key={accel}
                className={`px-2.5 py-1.5 rounded-xl text-[11.5px] font-bold transition ${
                  ui.toggleHotkey === accel ? "text-white bg-[rgba(var(--oc-accent-rgb,225,6,19),0.3)]" : "text-white/50 hover:text-white/85"
                }`}
                onClick={() => setUi({ toggleHotkey: accel })}
              >
                {label}
              </button>
            ))}
          </div>
        </Row>
      </Section>

      <Section title="Глобальные хоткеи">
        <Row title="Лайк текущему треку" hint="Работает из любой программы (акселератор Electron, например Alt+Shift+L; пусто — выключено)">
          <input
            className={textInputCls("w-44 text-center font-semibold")}
            value={ui.likeHotkey}
            placeholder="Alt+Shift+L"
            spellCheck={false}
            onChange={(e) => setUi({ likeHotkey: e.target.value })}
          />
        </Row>
        <Row title="Следующий трек" hint="Например Alt+Shift+N">
          <input
            className={textInputCls("w-44 text-center font-semibold")}
            value={ui.nextHotkey}
            placeholder="Alt+Shift+N"
            spellCheck={false}
            onChange={(e) => setUi({ nextHotkey: e.target.value })}
          />
        </Row>
        <Row title="Предыдущий трек" hint="Например Alt+Shift+P">
          <input
            className={textInputCls("w-44 text-center font-semibold")}
            value={ui.prevHotkey}
            placeholder="Alt+Shift+P"
            spellCheck={false}
            onChange={(e) => setUi({ prevHotkey: e.target.value })}
          />
        </Row>
        <Row title="Медиаклавиши" hint="Плей/пауза и трек вперед/назад на клавиатуре работают всегда">
          <span className="flex items-center gap-1.5 text-white/45">
            <TimerIcon size={15} />
          </span>
        </Row>
      </Section>

      <LastfmSection />
      <GeniusSection />
      <TelegramSection />
      <DiscordSection />

      <Section title="Окно и трей">
        <Row title="Не закрывать, а сворачивать в трей" hint="Кнопка «Закрыть» прячет окно; выход — через меню трея">
          <Toggle on={ui.closeToTray} onChange={(v) => setUi({ closeToTray: v })} />
        </Row>
        <Row title="Строка песни в айленде" hint="Текущая строка текста мелким шрифтом в раскрытом айленде (выключается в Ultra-Lite)">
          <Toggle on={ui.islandLyric} onChange={(v) => setUi({ islandLyric: v })} />
        </Row>
      </Section>

      <Section title="Данные">
        <Row title="Кэш текстов" hint="Удалить сохранённые тексты LRCLIB; свой текст остаётся">
          <button
            className="px-4 py-2 rounded-xl text-[12.5px] font-bold text-white/85 bg-white/[0.06] border border-white/[0.12] hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.22)] hover:border-[rgba(var(--oc-accent-rgb,225,6,19),0.45)] transition flex items-center gap-2 disabled:opacity-50"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void clearLyricsCache().finally(() => setBusy(false));
            }}
          >
            {busy ? <Spinner size={13} /> : null}
            Очистить кэш текстов
          </button>
        </Row>
        <Row title="Что нового" hint="Список изменений последней версии">
          <button
            className="px-4 py-2 rounded-xl text-[12.5px] font-bold text-white/85 bg-white/[0.06] border border-white/[0.12] hover:bg-white/[0.13] transition"
            onClick={() => openWhatsNew()}
          >
            Открыть
          </button>
        </Row>
        <Row title="Горячие клавиши внутри окна" hint="Пробел — плей/пауза · ←/→ — ±5с · Ctrl+←/→ — трек · L — лайк · F — текст · [ / ] — сдвиг текста · Ctrl+K — поиск">
          <span className="flex items-center gap-1.5 text-white/45">
            <TimerIcon size={15} />
          </span>
        </Row>
      </Section>

      <UpdatesSection />

      <Section title="Аккаунт">
        <Row
          title={profile ? `Вы вошли как ${profile.username}` : "Аккаунт SoundCloud"}
          hint={profile ? "Синхронизация лайков, плейлистов и истории" : "Нужен для лайков, плейлистов и истории"}
        >
          {profile ? (
            <div className="flex items-center gap-2">
            <button
              className="px-4 py-2 rounded-xl text-[12.5px] font-bold text-white/80 bg-white/[0.07] border border-white/[0.12] hover:bg-white/[0.13] transition"
              onClick={() => useApp.getState().openAccounts()}
            >
              Аккаунты и сервисы
            </button>
            <button
              className="px-4 py-2 rounded-xl text-[12.5px] font-bold text-[rgb(var(--oc-accent-rgb,225,6,19))] bg-[rgba(var(--oc-accent-rgb,225,6,19),0.12)] border border-[rgba(var(--oc-accent-rgb,225,6,19),0.4)] hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.25)] transition flex items-center gap-2"
              onClick={() => void doLogout()}
            >
              <LogoutIcon size={14} />
              Выйти из аккаунта
            </button>
            </div>
          ) : (
            <button
              className="px-4 py-2 rounded-xl text-[12.5px] font-bold text-white flex items-center gap-2 transition"
              style={{ background: "linear-gradient(135deg, rgb(var(--oc-accent-rgb, 225, 6, 19)), color-mix(in srgb, rgb(var(--oc-accent-rgb, 225, 6, 19)) 70%, #000))", boxShadow: "0 6px 20px rgba(var(--oc-accent-rgb, 225, 6, 19),0.4)" }}
              onClick={() => void doLogin()}
            >
              Аккаунты и сервисы
            </button>
          )}
        </Row>
      </Section>
    </div>
  );
}

/** Выбор устройства вывода (enumerateDevices + setSinkId). */
function DeviceSelect() {
  const ui = useApp((s) => s.ui);
  const setUi = useApp((s) => s.setUi);
  const toast = useApp((s) => s.toast);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const list = await navigator.mediaDevices.enumerateDevices();
        if (!cancelled) setDevices(list.filter((d) => d.kind === "audiooutput"));
      } catch {
        // список недоступен — покажем «по умолчанию»
      }
    };
    void load();
    navigator.mediaDevices?.addEventListener?.("devicechange", load);
    return () => {
      cancelled = true;
      navigator.mediaDevices?.removeEventListener?.("devicechange", load);
    };
  }, []);

  const apply = (id: string) => {
    setUi({ outputDeviceId: id });
    const name = devices.find((d) => d.deviceId === id)?.label || "системное устройство";
    toast(`Звук: ${name}`, "success");
  };

  const options: [string, string][] = [["", "По умолчанию (система)"]];
  devices.forEach((d, i) => {
    options.push([d.deviceId, d.label || `Устройство ${i + 1}`]);
  });

  return (
    <select
      value={ui.outputDeviceId}
      onChange={(e) => apply(e.target.value)}
      className={textInputCls("w-[260px] cursor-pointer appearance-none")}
      title="Выбрать, куда играет звук"
    >
      {options.map(([id, label]) => (
        <option key={id || "default"} value={id} className="bg-[#17171a]">
          {label}
        </option>
      ))}
    </select>
  );
}

/** Секция обновлений: статус автообновления (electron-updater), ручная проверка, установка. */
function UpdatesSection() {
  const toast = useApp((s) => s.toast);
  const [state, setState] = useState<UpdateState | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => api().onUpdateState((s) => setState(s)), []);

  const check = async () => {
    setBusy(true);
    try {
      const res = await api().checkForUpdates();
      setState(res);
      if (res.status === "disabled") toast("Обновления работают только в установленном приложении", "info");
      else if (res.status === "none") toast(`У вас последняя версия ${res.current ?? ""}`, "success");
      else if (res.status === "error") toast(`Проверка не удалась: ${res.message ?? "нет сети"}`, "error");
    } finally {
      setBusy(false);
    }
  };

  const statusText = (): string => {
    if (!state || state.status === "none") return state?.current ? `Версия ${state.current} — установлена последняя` : "Последняя версия установлена";
    switch (state.status) {
      case "checking":
        return "Проверяем обновления…";
      case "available":
        return `Доступна версия ${state.version ?? ""} — скачивается…`;
      case "downloading":
        return `Скачивание обновления… ${state.percent ?? 0}%`;
      case "downloaded":
        return `Версия ${state.version ?? ""} готова к установке`;
      case "error":
        return "Проверка не удалась (нет сети?)";
      case "disabled":
        return "В dev-режиме обновления отключены";
      default:
        return "";
    }
  };

  const downloaded = state?.status === "downloaded";

  return (
    <Section title="Обновления">
      <Row
        title={statusText()}
        hint="Проверка запускается сама при старте и каждые 6 часов; установка — на выходе из приложения или кнопкой ниже"
      >
        <div className="flex items-center gap-2">
          <button
            className="px-4 py-2 rounded-xl text-[12.5px] font-bold text-white/85 bg-white/[0.06] border border-white/[0.12] hover:bg-white/[0.14] transition disabled:opacity-50 flex items-center gap-2"
            onClick={() => void check()}
            disabled={busy}
          >
            {busy ? <Spinner size={13} /> : null}
            Проверить сейчас
          </button>
          {downloaded && (
            <button
              className="px-4 py-2 rounded-xl text-[12.5px] font-bold text-white transition"
              style={{ background: "linear-gradient(135deg, rgb(var(--oc-accent-rgb, 225, 6, 19)), color-mix(in srgb, rgb(var(--oc-accent-rgb, 225, 6, 19)) 70%, #000))" }}
              onClick={() => api().installUpdate()}
            >
              Перезапустить и установить
            </button>
          )}
        </div>
      </Row>
    </Section>
  );
}

/** Секция Last.fm: свои бесплатные API-ключи, подключение через браузер, статус. */
function LastfmSection() {
  const toast = useApp((s) => s.toast);
  const [status, setStatus] = useState<LastfmStatus | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void api()
      .lastfmStatus()
      .then(setStatus)
      .catch(() => undefined);
  }, []);

  const connect = async () => {
    if (!apiKey.trim() || !apiSecret.trim()) {
      toast("Введите API key и Shared secret со страницы last.fm/api/accounts", "info");
      return;
    }
    setBusy(true);
    try {
      const next = await api().lastfmConnect(apiKey.trim(), apiSecret.trim());
      setStatus(next);
      toast("Страница авторизации Last.fm открыта в браузере — подтвердите доступ", "info");
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title="Last.fm — скробблинг">
      {status?.connected ? (
        <>
          <Row title={`Подключено: ${status.username}`} hint="Слушания уходят в профиль Last.fm автоматически (после половины трека)">
            <button
              className="px-4 py-2 rounded-xl text-[12.5px] font-bold text-[rgb(var(--oc-accent-rgb,225,6,19))] bg-[rgba(var(--oc-accent-rgb,225,6,19),0.12)] border border-[rgba(var(--oc-accent-rgb,225,6,19),0.4)] hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.25)] transition"
              onClick={() =>
                void api()
                  .lastfmDisconnect()
                  .then(setStatus)
              }
            >
              Отключить
            </button>
          </Row>
        </>
      ) : (
        <>
          <Row title="API key и Shared secret" hint="Бесплатные ключи на last.fm/api/accounts/create (Create an API account)">
            <div className="flex flex-col gap-2">
              <input
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="API key"
                className={textInputCls("w-[260px]")}
              />
              <input
                value={apiSecret}
                onChange={(e) => setApiSecret(e.target.value)}
                placeholder="Shared secret"
                type="password"
                className={textInputCls("w-[260px]")}
              />
            </div>
          </Row>
          <Row title="Подключить профиль" hint="Откроется Last.fm в браузере; подтвердите доступ — OneCloud подхватит сессию сам">
            <button
              className="px-4 py-2 rounded-xl text-[12.5px] font-bold text-white transition disabled:opacity-50"
              style={{ background: "linear-gradient(135deg, var(--oc-accent, rgb(var(--oc-accent-rgb, 225, 6, 19))), rgba(var(--oc-accent-rgb,225,6,19),0.7))" }}
              onClick={() => void connect()}
              disabled={busy}
            >
              {busy ? <Spinner size={13} /> : "Подключить Last.fm"}
            </button>
          </Row>
        </>
      )}
    </Section>
  );
}

/** Секция Genius: необязательный токен резервного источника текстов песен. */
function GeniusSection() {
  const toast = useApp((s) => s.toast);
  const [token, setToken] = useState("");
  const [saved, setSaved] = useState<{ configured: boolean; tokenMasked: string | null } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void api()
      .geniusStatus()
      .then(setSaved)
      .catch(() => undefined);
  }, []);

  const save = async () => {
    setBusy(true);
    try {
      const next = await api().geniusSave(token.trim() || undefined);
      setSaved(next);
      setToken("");
      toast(next.configured ? "Токен Genius сохранён" : "Токен Genius удалён", "success");
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title="Тексты песен — Genius (резервный источник)">
      <Row
        title="Токен Genius API"
        hint="Необязательно. Основные источники с таймкодами — LRCLIB, QQ Music и NetEase, они работают без токена; Genius добирает то, чего там нет (текст без таймингов — приложение расставит время само). Бесплатный токен: genius.com/api-clients → Create API Client → Client Access Token"
      >
        <input
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder={saved?.tokenMasked ?? "вставьте Client Access Token"}
          type="password"
          className={textInputCls("w-[240px]")}
        />
      </Row>
      <Row title="Сохранить токен" hint="Хранится шифрованно (DPAPI). Оставьте поле пустым и нажмите «Сохранить», чтобы отключить источник">
        <button
          className="px-4 py-2 rounded-xl text-[12.5px] font-bold text-white transition disabled:opacity-50"
          style={{ background: "linear-gradient(135deg, var(--oc-accent, rgb(var(--oc-accent-rgb, 225, 6, 19))), rgba(var(--oc-accent-rgb,225,6,19),0.7))" }}
          onClick={() => void save()}
          disabled={busy}
        >
          {busy ? <Spinner size={13} /> : "Сохранить"}
        </button>
      </Row>
    </Section>
  );
}

/** Секция Telegram: токен бота + chat_id, автоотправка «Сейчас слушаю», тест. */
function TelegramSection() {
  const toast = useApp((s) => s.toast);
  const current = useApp((s) => s.current);
  const ui = useApp((s) => s.ui);
  const setUi = useApp((s) => s.setUi);
  const [chatId, setChatId] = useState("");
  const [botToken, setBotToken] = useState("");
  const [saved, setSaved] = useState<{ botTokenMasked: string; chatId: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void api()
      .telegramGet()
      .then(setSaved)
      .catch(() => undefined);
  }, []);

  const save = async () => {
    setBusy(true);
    try {
      const next = await api().telegramSave({
        botToken: botToken.trim() || undefined,
        chatId: chatId.trim() || undefined,
      });
      setSaved(next);
      setBotToken("");
      setChatId("");
      toast("Бот сохранён", "success");
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const testSend = async () => {
    if (!current) {
      toast("Включите трек, чтобы отправить «Сейчас слушаю»", "info");
      return;
    }
    setBusy(true);
    try {
      const res = await api().telegramSend({
        title: current.title,
        permalink_url: current.permalink_url,
        username: current.user.username,
        artwork_url: current.artwork_url,
      });
      if (res.ok) toast("Отправлено в Telegram", "success");
      else toast(res.error ?? "Telegram не смог отправить сообщение", "error");
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title="Telegram — «Сейчас слушаю»">
      <Row title="Токен бота" hint="Создайте бота у @BotFather и вставьте сюда токен">
        <input
          value={botToken}
          onChange={(e) => setBotToken(e.target.value)}
          placeholder={saved?.botTokenMasked || "123456:ABC-DEF…"}
          type="password"
          className={textInputCls("w-[240px]")}
        />
      </Row>
      <Row title="Chat ID" hint="Ваш id или id канала (для канала: @имя или -100…). Узнать: @userinfobot">
        <input value={chatId} onChange={(e) => setChatId(e.target.value)} placeholder={saved?.chatId || "@username или -100…"} className={textInputCls("w-[240px]")} />
      </Row>
      <Row title="Сохранить бота" hint="Токен и chat_id хранятся локально в userData">
        <button
          className="px-4 py-2 rounded-xl text-[12.5px] font-bold text-white/85 bg-white/[0.06] border border-white/[0.12] hover:bg-white/[0.14] transition disabled:opacity-50"
          onClick={() => void save()}
          disabled={busy || (!botToken.trim() && !chatId.trim())}
        >
          Сохранить
        </button>
        <button
          className="px-4 py-2 rounded-xl text-[12.5px] font-bold text-white transition disabled:opacity-50"
          style={{ background: "linear-gradient(135deg, var(--oc-accent, rgb(var(--oc-accent-rgb, 225, 6, 19))), rgba(var(--oc-accent-rgb,225,6,19),0.7))" }}
          onClick={() => void testSend()}
          disabled={busy}
          title="Отправить карточку текущего трека ботом"
        >
          Отправить сейчас
        </button>
      </Row>
      <Row title="Автоотправка «Сейчас слушаю»" hint="Каждый новый трек уезжает в Telegram карточкой с обложкой">
        <Toggle on={ui.telegramAuto} onChange={(v) => setUi({ telegramAuto: v })} />
      </Row>
    </Section>
  );
}

/** Discord Rich Presence: включение и Client ID приложения (создаётся на discord.com/developers). */
function DiscordSection() {
  const ui = useApp((s) => s.ui);
  const setUi = useApp((s) => s.setUi);
  const toast = useApp((s) => s.toast);
  const valid = ui.discordClientId.trim().length >= 16;

  return (
    <Section title="Discord Rich Presence">
      <Row title="Показывать в Discord" hint="Что сейчас играет — в профиле Discord. Нужен запущенный настольный Discord">
        <Toggle on={ui.discordOn} onChange={(v) => setUi({ discordOn: v })} />
      </Row>
      <Row
        title="Client ID приложения"
        hint="Создай приложение на discord.com/developers/applications и вставь его Application ID (число). Статус появится после смены трека или через ~15 секунд"
      >
        <div className="flex items-center gap-2">
          <input
            className={textInputCls("w-56 font-mono")}
            value={ui.discordClientId}
            placeholder="1234567890123456789"
            spellCheck={false}
            onChange={(e) => setUi({ discordClientId: e.target.value.trim() })}
          />
          {ui.discordOn && !valid && (
            <button
              className="px-3 py-2 rounded-xl text-[11.5px] font-bold text-white/70 bg-white/[0.06] border border-white/[0.12] hover:bg-white/[0.12] transition"
              onClick={() => toast("Вставь Application ID (минимум 16 цифр) из настроек Discord-приложения", "error")}
            >
              Проверить
            </button>
          )}
        </div>
      </Row>
    </Section>
  );
}

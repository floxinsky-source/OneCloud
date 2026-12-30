import { IslandStats } from "../components/IslandStats";
// Страница «Настройки»: профиль производительности и темы, текст песен, оформление,
// звук, устройство вывода, автовозобновление, автозапуск и глобальные хоткеи,
// перевод текста, Last.fm, Telegram, Discord, поведение окна (трей), кэш и аккаунт.
import { motion } from "framer-motion";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { api } from "../api";
import { useApp } from "../store";
import { LogoutIcon, Spinner, UndoIcon } from "../components/Icons";
import type { LastfmStatus } from "../../shared/types";
import type { UpdateState } from "../../shared/ipc";
import { PROFILE_INFOS, recommendProfile } from "../../shared/profiles";
import { THEME_PRESETS } from "../../shared/themePresets";
import { ImagePlus, Check, CircleHelp, Settings2, Palette, AudioLines, Captions, RectangleEllipsis, Radio, RotateCcw, Snowflake, type LucideIcon } from "lucide-react";
import { FxPanel } from "../components/FxPanel";
import { SCENES } from "../lib/scenes";
import { saveWallpaper, useWallpaper } from "../lib/wallpaper";
import { islandPrefs } from "../islandBridge";
import ruby from "../../assets/ruby-wave.png";

const tabs:[string,string,LucideIcon][]=[
  ["look","Оформление",Palette],["audio","Звук",AudioLines],["lyrics","Текст и сцены",Captions],
  ["island","Островок",RectangleEllipsis],["accounts","Сервисы",Radio],["app","Система",Settings2],
];
const LabelContext=createContext("");
const percent=(value:number)=>Math.round(value*100)+"%";
function Row({title,hint,children}:{title:string;hint?:string;children:React.ReactNode}){
  return <div className="oc-setting-row">
    <div><strong>{title}</strong>{hint && <p>{hint}</p>}</div>
    <div className="oc-options"><LabelContext.Provider value={title}>{children}</LabelContext.Provider></div>
  </div>;
}

function Section({title,children}:{title:string;children:React.ReactNode}){
  return <section className="oc-section"><h2>{title}</h2>{children}</section>;
}

function Toggle({on,onChange,disabled=false}:{on:boolean;onChange:(on:boolean)=>void;disabled?:boolean}) {
  const label=useContext(LabelContext);
  return <button role="switch" className="oc-switch" aria-label={label} aria-checked={on} disabled={disabled} onClick={()=>onChange(!on)}>
    <motion.span initial={false} animate={{x:on?19:0}} transition={{type:"spring",stiffness:600,damping:36}}/>
  </button>;
}

function Choices<K extends string>({value,items,onChange}:{value:K;items:readonly (readonly [K,string])[];onChange:(key:K)=>void}) {
  const label=useContext(LabelContext);
  return <div className="oc-segments" role="group" aria-label={label}>
    {items.map(([key,name])=><button key={key} aria-pressed={key===value} onClick={()=>onChange(key)}>{name}</button>)}
  </div>;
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
    <div className="oc-setting-slider">
      <input
        type="range" aria-label={useContext(LabelContext)} aria-valuetext={format(value)}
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

function Appearance(){
  const ui=useApp(s=>s.ui);
  const setUi=useApp(s=>s.setUi);
  const file=useRef<HTMLInputElement>(null);
  const photo=useWallpaper(ui.wallpaper);
  const [working,setWorking]=useState(false);
  const upload=async(f:File|null)=>{
    setWorking(true);
    try{await saveWallpaper(f);setUi({wallpaper:!!f});}
    catch(e){useApp.getState().toast((e as Error).message || "Не удалось обновить фон","error");}
    finally{setWorking(false);}
  };
  return <>
    <div className="oc-photo" style={{backgroundImage:"linear-gradient(94deg,#14080cea,#11060992 45%,transparent),url("+(photo||ruby)+")"}}>
      <div>
        <h2>{photo?"Твой фон":"Фон приложения"}</h2>
        <p>Фото останется на этом устройстве</p>
        <input ref={file} hidden type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={e=>{
          const f=e.target.files?.[0];e.target.value="";if(f)void upload(f);
        }}/>
        <div>
          <button className="oc-secondary" disabled={working} onClick={()=>file.current?.click()}><ImagePlus size={16}/>{photo?"Заменить":"Выбрать фото"}</button>
          {ui.wallpaper && <button className="oc-secondary" disabled={working} onClick={()=>void upload(null)}><RotateCcw size={15}/>Сбросить</button>}
        </div>
      </div>
      <Snowflake size={19}/>
      <LabelContext.Provider value="Снег"><Choices value={ui.snow} items={[[ "winter","Зимой"],["always","Всегда"],["off","Выкл."]]} onChange={snow=>setUi({snow})}/></LabelContext.Provider>
      <small>{ui.snow==="winter"?"Снег · с декабря по февраль":ui.snow==="always"?"Снег круглый год":"Снег выключен"}</small>
    </div>
    {ui.wallpaper && <Section title="Изображение">
      <Row title="Затемнение" hint="Подстрой яркость, чтобы обложки и текст оставались разборчивыми">
        <Slider min={.26} max={.94} step={.01} format={percent} value={ui.wallpaperDim} onChange={wallpaperDim=>setUi({wallpaperDim})}/>
      </Row>
    </Section>}
    <Section title="Цвет и материал">
      <div className="oc-themes">{THEME_PRESETS.map(theme=>
        <button key={theme.id} aria-pressed={ui.themePreset===theme.id} onClick={()=>setUi({themePreset:theme.id})}>
          <span style={{background:"radial-gradient(ellipse 100% 150% at 0 105%,"+theme.preview[1]+",transparent 85%),"+theme.preview[0]}}>
            <i style={{background:theme.preview[2]}}/>
            {ui.themePreset===theme.id && <Check size={16}/>}
          </span>
          {theme.label}
        </button>)}</div>
      <Row title="Цвет акцента" hint="Кнопки, переключатели и подсветка">
        <div className="oc-accents">
          {[["auto","Из темы"],["#e10613","Рубин"],["#ff3b30","Алый"],["#c62828","Гранат"],["#e8590c","Янтарь"],["#8e2440","Бордо"]].map(([id,label])=>
            <button key={id} style={id==="auto"?undefined:{background:id}}
              aria-pressed={ui.accentPreset.toLowerCase()===id} aria-label={label} onClick={()=>setUi({accentPreset:id})}>
              {id==="auto"?label:ui.accentPreset.toLowerCase()===id?<Check size={14}/>:null}</button>)}
        </div>
      </Row>
      <Row title="Цвета обложки" hint="Подстраивать подсветку под трек">
        <Choices value={ui.colorMode} items={[["everywhere","Везде"],["bright","В плеере"],["off","Выкл."]]} onChange={colorMode=>setUi({colorMode})}/>
      </Row>
      <Row title="Жидкое стекло" hint={ui.profile==="classic"?"Прозрачные края с преломлением фона":"Доступно в режиме Classic на вкладке «Система»"}>
        <Toggle disabled={ui.profile!=="classic"} on={ui.glass && ui.profile==="classic"} onChange={glass=>setUi({glass})}/>
      </Row>
    </Section>
    <Section title="Движение">
      <Row title="Уменьшить движение" hint={ui.profile==="ultra"?"Включено в режиме Ultra-Lite":"Спокойные переходы, статичный снег и фон"}>
        <Toggle disabled={ui.profile==="ultra"} on={ui.reduceMotion || ui.profile==="ultra"} onChange={reduceMotion=>setUi({reduceMotion})}/>
      </Row>
      <Row title="Свечение фона" hint="Мягкий ореол в цвет темы">
        <Toggle disabled={ui.profile==="ultra"} on={ui.bgAnimations&&ui.profile!=="ultra"} onChange={bgAnimations=>setUi({bgAnimations})}/>
      </Row>
      {ui.bgAnimations && ui.profile!=="ultra" && <>
        <Row title="Размер свечения"><Slider value={ui.blurIntensity} min={.5} max={1.6} step={.1} format={percent} onChange={blurIntensity=>setUi({blurIntensity})}/></Row>
        <Row title="Пульсация в такт музыке">
          <Toggle disabled={ui.reduceMotion} on={ui.accentPulse && !ui.reduceMotion} onChange={accentPulse=>setUi({accentPulse})}/>
        </Row>
      </>}
    </Section>
  </>;
}

function IslandOptions(){
  const [prefs,setPrefs]=useState(islandPrefs);
  const lyric=useApp(s=>s.ui.islandLyric);
  const setUi=useApp(s=>s.setUi);
  function save(patch: Partial<typeof prefs>){
    const next={...prefs,...patch};
    try {localStorage.setItem("oc-island",JSON.stringify(next));}
    catch {useApp.getState().toast("Не удалось сохранить настройку","error");return;}
    setPrefs(next);window.dispatchEvent(new Event("oc-island-change"));
  }
  return <>
    <div className="oc-island-preview" style={{backgroundImage:"linear-gradient(115deg,#1c080dbc,#0a040644),url("+ruby+")"}}>
      <div className="oc-demo-island" style={{scale:prefs.scale,opacity:prefs.on?1:.5}}>
        <span className="oc-demo-art" style={{backgroundImage:"url("+ruby+")"}}/>
        <span><strong>Полярный свет</strong>{lyric && <small>Горит полярный свет</small>}</span>
        <button className="oc-icon" aria-label="Показать строку песни" aria-pressed={lyric} onClick={()=>setUi({islandLyric:!lyric})}><Captions size={20}/></button>
        <i/><i/><i/><i/>
      </div>
    </div>
    <Section title="Динамический островок">
      <Row title="Показывать поверх окон" hint="Когда OneCloud свёрнут или потерял фокус. Ctrl + Alt + I временно скрывает островок">
        <Toggle on={prefs.on} onChange={on=>save({on})}/>
      </Row>
      <Row title="Строка песни" hint="Показывать синхронный текст, если он есть">
        <Toggle on={lyric} onChange={islandLyric=>setUi({islandLyric})}/>
      </Row>
      <Row title="Размер"><Slider value={prefs.scale} min={.8} max={1.2} step={.05} format={percent} onChange={scale=>save({scale})}/></Row>
    </Section>
    <Section title="Твоя статистика"><IslandStats/></Section>
  </>;
}

export function SettingsPage() {
  const ui = useApp((s) => s.ui);
  const setUi = useApp((s) => s.setUi);
  const profile = useApp((s) => s.profile);
  const source = useApp(s=>s.librarySource);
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

  const [tab,setTab]=useState("look");
  return <div className="oc-settings">
    <header>
      <div><h1>Настройки</h1><button className="oc-link" onClick={startOnboarding}><CircleHelp size={16}/>Как пользоваться</button></div>
      <nav aria-label="Категории настроек">
        {tabs.map(([id,label,Icon])=><button key={id} onClick={()=>setTab(id)} aria-pressed={tab===id}>
          <Icon size={16}/>{label}
          {tab===id && <motion.span layoutId="oc-settings-tab" transition={{type:"spring",stiffness:480,damping:38}}/>}
        </button>)}
      </nav>
    </header>
    <div className="oc-settings-scroll" key={tab}>
      <div>
      {tab==="look" && <Appearance/>}
      {tab==="island" && <IslandOptions/>}
      {tab==="audio" && <>
        <Section title="Воспроизведение">
          <Row title="Продолжать рекомендациями" hint="Когда очередь закончится, продолжать похожими треками, если повтор выключен">
            <Toggle on={ui.autoplayRelated} onChange={autoplayRelated=>setUi({autoplayRelated})}/>
          </Row>
                  <Row title="Продолжать с места остановки" hint="Запоминать позицию при закрытии приложения">
          <Toggle on={ui.autoResume} onChange={(v) => setUi({ autoResume: v })} />
        </Row>
          <Row title="Скорость" hint="Тональность сохраняется">
            <Choices value={String(ui.speed)} items={[["0.75","0,75×"],["1","1×"],["1.25","1,25×"],["1.5","1,5×"]]} onChange={speed=>setUi({speed:Number(speed)})}/>
          </Row>
          <Row title="Таймер сна" hint="Плавно убирать звук перед паузой">
            <Choices value={sleepMode} items={[["off","Выкл."],["15","15 мин"],["30","30 мин"],["60","60 мин"],["end","До конца трека"]]} onChange={setSleepTimer}/>
          </Row>
        </Section>
              <Section title="Звук">
        <Row title="Громкость при запуске" hint="Звук, отключённый перед выходом, останется выключенным">
          <Choices value={ui.rememberVolume?"last":"fixed"} items={[["last","Как при выходе"],["fixed","Задать"]]} onChange={value=>setUi({rememberVolume:value==="last"})}/>
        </Row>
        {!ui.rememberVolume && <Row title="Начальная громкость" hint="Применится при следующем запуске">
          <Slider
            value={ui.defaultVolume}
            min={0}
            max={1}
            step={0.05}
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => setUi({ defaultVolume: v })}
          />
        </Row>}
        <Row title="Устройство вывода" hint="Колонки, наушники или Bluetooth">
          <DeviceSelect />
        </Row>
      </Section>
        <div className="oc-section oc-fx"><FxPanel embedded/></div>
      </>}
      {tab==="lyrics" && <>
        <Section title="На весь экран">
          <Row title="Визуализатор" hint={ui.profile==="ultra"?"Чтобы включить сцены, выбери Classic или Lite":"Цвет, свет и движение реагируют на звук"}>
            <Toggle on={ui.visualizer && ui.profile!=="ultra"} disabled={ui.profile==="ultra"} onChange={visualizer=>setUi({visualizer})}/>
          </Row>
          {ui.visualizer && ui.profile!=="ultra" && <>
            <div className="oc-scenes">{SCENES.map((scene,i)=>
              <button key={scene.key} aria-pressed={ui.vizScene===scene.key} onClick={()=>setUi({vizScene:scene.key})}>
                <span className={"oc-scene-swatch swatch-"+i}/>{scene.label}
              </button>)}</div>
            <Row title="Интенсивность" hint={SCENES.find(c=>c.key===ui.vizScene)?.hint}>
              <Slider min={.2} max={1.8} step={.05} value={ui.vizIntensity} format={percent} onChange={vizIntensity=>setUi({vizIntensity})}/>
            </Row>
          </>}
          <Row title="Цвет фона"><Choices value={ui.fsBg} items={[["blood","Кровавый"],["cover","Обложка"],["black","Чёрный"]]} onChange={fsBg=>setUi({fsBg})}/></Row>
          <Row title="Стиль текста"><Choices value={ui.lyricsMode} items={[["karaoke","Караоке"],["kino","Кино"],["minimal","Минимал"]]} onChange={lyricsMode=>setUi({lyricsMode})}/></Row>
                  <Row title="Переливы света" hint="Доступны для цветного фона">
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
          hint={current ? `Подстройка таймингов для «${current.title}»` : "Включи трек, чтобы подстроить текст"}
        >
          <div className="flex items-center gap-1.5">
            <button
              className="px-2 py-1 rounded-lg text-[11px] font-bold text-white/70 hover:text-white bg-white/[0.06] hover:bg-white/[0.12] transition"
              disabled={!current} onClick={() => shiftLyrics(-0.1)}
            >
              −0.1с
            </button>
            <button
              className="px-2 py-1 rounded-lg text-[11px] font-bold text-white/70 hover:text-white bg-white/[0.06] hover:bg-white/[0.12] transition"
              disabled={!current} onClick={() => shiftLyrics(-0.5)}
            >
              −0.5с
            </button>
            <span className="tabular-nums text-white/60 text-[12px] w-11 text-center">
              {lyricsOffset > 0 ? "+" : ""}
              {lyricsOffset.toFixed(1)}
            </span>
            <button
              className="px-2 py-1 rounded-lg text-[11px] font-bold text-white/70 hover:text-white bg-white/[0.06] hover:bg-white/[0.12] transition"
              disabled={!current} onClick={() => shiftLyrics(0.5)}
            >
              +0.5с
            </button>
            <button
              className="px-2 py-1 rounded-lg text-[11px] font-bold text-white/70 hover:text-white bg-white/[0.06] hover:bg-white/[0.12] transition"
              disabled={!current} onClick={() => shiftLyrics(0.1)}
            >
              +0.1с
            </button>
            <button
              className="p-1.5 rounded-lg text-white/60 hover:text-white hover:bg-white/[0.12] transition"
              aria-label="Сбросить сдвиг"
              onClick={resetLyricsShift}
            >
              <UndoIcon size={14} />
            </button>
          </div>
        </Row>
          <Row title="Автоматическая синхронизация" hint="Если временных меток нет, определять паузы и примерное начало строк по звуку">
            <Toggle on={ui.autoTimings} onChange={autoTimings=>setUi({autoTimings})}/>
          </Row>
        </Section>
        <Section title="Перевод">
          <Row title="Показывать перевод" hint="Текст песни отправляется сервису перевода">
            <Toggle on={ui.translateOn} onChange={translateOn=>setUi({translateOn})}/>
          </Row>
          <Row title="Язык перевода">
            <select className="oc-input" aria-label="Язык перевода" value={ui.translateLang} onChange={e=>setUi({translateLang:e.target.value})}>
              {LANGS.map(([code,label])=><option key={code} value={code}>{label}</option>)}
            </select>
          </Row>
        </Section>
      </>}
      {tab==="accounts" && <>
        <Section title="SoundCloud">
          <Row title={profile?.username||source?.username||"Подключить медиатеку"} hint={profile?"Лайки и плейлисты синхронизируются":source?"Публичная медиатека · изменения сохраняются на устройстве":"Плейлисты и лайки по ссылке на профиль"}>
            <button className="oc-secondary" onClick={()=>useApp.getState().openAccounts()}>{profile||source?"Управление":"Подключить"}</button>
            {profile && <button className="oc-link" onClick={()=>void doLogout()}><LogoutIcon size={15}/>Выйти</button>}
          </Row>
        </Section>
        <LastfmSection/><GeniusSection/><TelegramSection/><DiscordSection/>
      </>}
      {tab==="app" && <>
        <Section title="Производительность">
          <Row title="Режим работы" hint={memGb?"Оперативная память · "+memGb+" ГБ. Рекомендуем "+PROFILE_INFOS.find(p=>p.key===recommendProfile(memGb*1024**3))?.label:undefined}>
            <Choices value={ui.profile} items={PROFILE_INFOS.map(p=>[p.key,p.label] as const)} onChange={profile=>setUi({profile})}/>
          </Row>
          <p className="oc-mode-hint">{PROFILE_INFOS.find(p=>p.key===ui.profile)?.hint}</p>
        </Section>
        <Section title="Окно и запуск">
                  <Row title="Запускать вместе с Windows" hint="Приложение стартует свернутым в трей, звук не включается">
          <Toggle on={ui.autostart} onChange={(v) => setUi({ autostart: v })} />
        </Row>
                  <Row title="Сворачивать в трей при закрытии" hint="Полный выход доступен через меню значка OneCloud">
          <Toggle on={ui.closeToTray} onChange={(v) => setUi({ closeToTray: v })} />
        </Row>
        </Section>
        <Section title="Горячие клавиши">
          <Row title="Показать или скрыть окно">
            <select className="oc-input" value={ui.toggleHotkey} aria-label="Горячая клавиша окна" onChange={e=>setUi({toggleHotkey:e.target.value})}>
              {HOTKEYS.map(([key,label])=><option key={key} value={key}>{label}</option>)}
            </select>
          </Row>
                  <Row title="Лайк текущему треку" hint="Например Alt+Shift+L. Очисти поле, чтобы отключить">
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
          <Row title="Клавиши внутри приложения"><button className="oc-secondary" onClick={()=>useApp.getState().toggleHelp()}>Все сочетания</button></Row>
        </Section>
              <Section title="Данные">
        <Row title="Кэш текстов" hint="Тексты, которые ты добавил вручную, останутся">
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
        </Section>
        <UpdatesSection/>
      </>}
      </div>
    </div>
  </div>;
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
      aria-label="Выбрать, куда играет звук"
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
          aria-label="Отправить карточку текущего трека ботом"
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

  return (
    <Section title="Discord Rich Presence">
      <Row title="Показывать в Discord" hint="Что сейчас играет — в профиле Discord. Нужен запущенный настольный Discord">
        <Toggle on={ui.discordOn} onChange={(v) => setUi({ discordOn: v })} />
      </Row>
    </Section>
  );
}

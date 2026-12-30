import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Bookmark, Captions, Check, CirclePlus, Heart, Maximize, MousePointer2, Play, Search, Settings2, SkipForward, Snowflake } from "lucide-react";
import { useEffect, useState } from "react";
import { useApp } from "../store";
import ruby from "../../assets/ruby-wave.png";

const steps = [
  { title: "Привет, это OneCloud", text: "Нажми Ctrl + K и введи трек, артиста или плейлист. Ссылку SoundCloud можно вставить в поиск или перетащить в окно." },
  { title: "Музыка всегда рядом", text: "Плеер остаётся внизу. Сердце сохраняет трек, плюс добавляет его в плейлист. Без входа лайки останутся на устройстве." },
  { title: "Поймай момент", text: "Нажми на обложку и выбери строку песни для перемотки. Клавиша B сохранит момент, а F откроет полноэкранную сцену." },
  { title: "Островок поверх окон", text: "Переключись в другое окно и наведи курсор на островок. Кнопка субтитров показывает или скрывает строку песни. Попробуй здесь." },
  { title: "Настрой под себя", text: "В настройках выбери фон, снег, звук и эффекты. Нажми «Войти» рядом с поиском, чтобы открыть SoundCloud или Spotify." }
];

function Demo({step}: {step:number}) {
  const lyrics=useApp(s=>s.ui.islandLyric);
  const artwork=<span className="oc-demo-art" style={{backgroundImage:"url("+ruby+")"}}/>;
  const player=<div className="oc-demo-player">
    {artwork}<span><strong>Полярный свет</strong><small>OneCloud Mix</small></span>
    <Heart className="oc-demo-heart" size={20}/><CirclePlus size={20}/><Play fill="white" size={16}/><SkipForward fill="white" size={16}/>
    <div className="oc-demo-progress"/>
  </div>;
  return <div className={"oc-demo oc-demo-"+step}>
    {step===0 && <div className="oc-demo-search"><Search size={20}/><span>Полярный свет</span><kbd>Ctrl K</kbd></div>}
    {step===1 && <>{player}<MousePointer2 className="oc-demo-pointer" size={26} fill="white"/></>}
    {step===2 && <div className="oc-demo-lyrics"><Maximize size={16}/> 
      <span>За краем города</span><strong>Горит полярный свет <Bookmark size={22} fill="currentColor"/></strong><span>Летим навстречу утру</span>
      </div>}
    {step===3 && <div className="oc-demo-island">
      {artwork}<span><strong>Полярный свет</strong>{lyrics && <small>Горит полярный свет</small>}</span>
      <button className="oc-icon" aria-pressed={lyrics} onClick={()=>useApp.getState().setUi({islandLyric:!lyrics})}
        aria-label="Текст в островке"><Captions size={21}/></button>
      <i/><i/><i/><i/>
    </div>}
    {step===4 && <div className="oc-demo-finish"><div><Snowflake size={26}/></div><div><Settings2 size={40}/></div><div><Check size={26}/></div></div>}
  </div>;
}

function Guide(){
  const [step,set]=useState(0);
  const last=step===steps.length-1;
  const close=useApp(s=>s.closeOnboarding);
  const advance=()=>last?close():set(step+1);
  const current=steps[step];
  useEffect(()=>{
    function onKey(e: KeyboardEvent) {
      if (e.repeat || e.altKey || e.metaKey || e.ctrlKey) return;
      if(e.key==="ArrowLeft") {e.preventDefault();set(n=>Math.max(0,n-1));}
      if(e.key==="ArrowRight") {e.preventDefault();set(n=>Math.min(steps.length-1,n+1));}
    }
    window.addEventListener("keydown",onKey);
    return ()=>window.removeEventListener("keydown",onKey);
  },[]);
  return <motion.div className="oc-overlay oc-guide-overlay" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} transition={{duration:.24}}>
    <motion.section className="oc-dialog oc-guide" role="dialog" aria-modal="true" aria-labelledby="welcome-heading"
      initial={{y:25,scale:.95}} animate={{y:0,scale:1}} exit={{y:15,scale:.96}} transition={{type:"spring",stiffness:340,damping:31}}>
      <div className="oc-guide-picture" style={{backgroundImage:"linear-gradient(180deg,#0c0507aa,transparent 55%,#110e11),url("+ruby+")"}}>
        <div className="oc-guide-cap"><span>ONECLOUD</span>
          <button onClick={close} className="oc-link">{last?"Закрыть":"Пропустить"}</button></div>
        <AnimatePresence initial={false}>
          <motion.div key={step} className="oc-demo-wrap" initial={{opacity:0,y:10,scale:.96}} animate={{opacity:1,y:0,scale:1}} exit={{opacity:0,y:-10,scale:.98}}
            transition={{duration:.26,ease:[.22,.8,.24,1]}}><Demo step={step}/></motion.div>
        </AnimatePresence>
      </div>
      <div className="oc-guide-body">
        <motion.div key={step} aria-live="polite" initial={{opacity:0,x:9}} animate={{opacity:1,x:0}} transition={{duration:.25}}>
          <h2 id="welcome-heading">{current.title}</h2>
          <p>{current.text}</p>
        </motion.div>
        <div className="oc-guide-controls">
          <div className="oc-steps" role="group" aria-label="Шаги">
            {steps.map(({title},n)=><button key={title} aria-label={title} aria-current={step===n?"step":undefined} onClick={()=>set(n)}/>)}
          </div>
          {step>0 && <button className="oc-icon" aria-label="Назад" onClick={()=>set(step-1)}><ArrowLeft size={18}/></button>}
          <button className="oc-primary" autoFocus onClick={advance}>
            {last?"К музыке":"Дальше"}{last?<Play size={15} fill="white"/>:<ArrowRight size={16}/>}</button>
        </div>
      </div>
    </motion.section>
  </motion.div>;
}

export function OnboardingModal() {
  const open=useApp(s=>s.onboardingOpen);
  return <AnimatePresence>{open && <Guide/>}</AnimatePresence>;
}

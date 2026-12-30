import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { ArrowUpRight, ChevronDown, Cloud, Globe2, LoaderCircle, LogOut, Music2, X } from "lucide-react";
import { LibrarySource } from "./LibrarySource";
import { api } from "../api";
import { useApp } from "../store";
import { readableMessage } from "../lib/message";
import type { ServiceId } from "../../shared/types";

type Status = Awaited<ReturnType<ReturnType<typeof api>["soundcloudStatus"]>>;

function Dialog(){
  const services=useApp(s=>s.services);
  const profile=useApp(s=>s.profile);
  const source=useApp(s=>s.librarySource);
  const sourcePending=useApp(s=>s.sourcePending);
  const close=useApp(s=>s.closeAccounts);
  const [busy,setBusy]=useState<ServiceId|null>(null);
  const [error,setError]=useState("");
  const [config,setConfig]=useState<Status>();
  const sp=services.find(s=>s.id==="spotify");
  useEffect(()=>{
    void api().soundcloudStatus().then(setConfig).catch(()=>setConfig({configured:false}));
  },[]);
  const run=async(id:ServiceId,action:"web"|"browser"|"oauth"|"logout")=>{
    if(busy)return;
    setBusy(id);setError("");
    const store=useApp.getState();
    try{
      if(action==="logout")await store.disconnectService(id);
      else if(action==="oauth"){
        if(await store.connectService(id))close();
      } else {
        if(action==="web" && id==="spotify" && store.playing)store.togglePlay();
        const path=await api().openWebAccount(id==="spotify"?(action==="web"?"spotify":"sp-browser"):(action==="web"?"soundcloud":"sc-browser"));
        if(id==="soundcloud" && action==="web"){
          if(!path){setError("Укажи ссылку на профиль или @ник из адреса SoundCloud.");return}
          if(!useApp.getState().accountsOpen)return;
          if(await store.attachLibrary(path)){
            close();
            if(store.page!=="likes")store.setPage("playlists");
          }
        }
      }
    }catch(err){setError(readableMessage((err as Error).message))}
    finally{setBusy(null)}
  };
  return <motion.div className="oc-overlay" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} onClick={close}>
    <motion.section role="dialog" aria-modal="true" aria-label="Аккаунты" className="oc-dialog oc-account"
      initial={{opacity:0,scale:.96,y:18}} animate={{opacity:1,scale:1,y:0}} exit={{opacity:0,scale:.97,y:12}}
      transition={{type:"spring",stiffness:360,damping:32}} onClick={e=>e.stopPropagation()}>
      <button className="oc-icon oc-close" aria-label="Закрыть" onClick={close}><X size={18}/></button>
      <h2>Аккаунты</h2>
      <p>{config?.configured?"Подтвердите доступ в браузере. OneCloud запомнит вход на этом компьютере.":"После входа OneCloud попробует найти твой профиль для загрузки публичных плейлистов и лайков. Если окно осталось открытым, выбери Profile в меню сайта или укажи адрес ниже."}</p>
      {error && <p role="alert" className="oc-error">{error}</p>}
      {(["soundcloud","spotify"] as const).map(id=>{
        const sc=id==="soundcloud",name=sc?"SoundCloud":"Spotify";
        const native=sc?config?.configured:!!sp?.clientId;
        const connected=sc?!!profile:sp?.connected;
        const pending=busy===id;
        return <div key={id} className="provider-box">
          <strong>{sc?<Cloud size={21} color="#ff8759"/>:<Music2 size={20} color="#48cf81"/>}{name}
          <small>{connected?(sc?profile?.username:sp?.user):native?"OAuth":sc?"Публичная медиатека":"Веб-режим"}</small></strong>
          {pending && native && sc ?
            <button className="oc-secondary" onClick={()=>void api().cancelLogin()}><LoaderCircle size={16} className="animate-spin"/>Отменить вход</button> :
            <button className={sc?"oc-primary":"oc-secondary"} data-service={id} disabled={!!busy||!config||sourcePending}
              onClick={()=>void run(id,native?"oauth":"web")}>
              {pending?<LoaderCircle size={16} className="animate-spin"/>:null}
              {pending?"Открываем…":connected&&native?"Подтвердить вход":native?"Войти через "+name:sc?(source?"Обновить профиль через вход":"Войти и загрузить медиатеку"):"Открыть "+name+" в OneCloud"}<ArrowUpRight size={15}/></button>}
          {sc&&!profile&&<LibrarySource dialog disabled={!!busy}/>}
          {connected && <button className="oc-link" disabled={!!busy} onClick={()=>void run(id,"logout")}><LogOut size={14}/>Отключить {name}</button>}
          {!native && <button className="oc-link" data-browser={id} disabled={!!busy} onClick={()=>void run(id,"browser")}><Globe2 size={14}/>Войти в обычном браузере · отдельная сессия</button>}
        </div>
      })}
      <details>
        <summary>Другие сервисы<ChevronDown size={16}/></summary>
        <div className="oc-service"><Music2 size={18}/><span>Яндекс Музыка</span>
          <button className="oc-secondary" disabled={!!busy} onClick={()=>void run("yandex",services.some(s=>s.id==="yandex"&&s.connected)?"logout":"oauth")}>{services.some(s=>s.id==="yandex"&&s.connected)?"Отключить":"Подключить"}</button></div>
        <div className="oc-service"><Music2 size={18}/><span>YouTube Music</span><button className="oc-secondary" onClick={()=>{close();useApp.getState().setPage("mine")}}>К импорту</button></div>
      </details>
    </motion.section>
  </motion.div>
}
export function AccountsModal() {
  const open = useApp(s=>s.accountsOpen);
  return <AnimatePresence>{open && <Dialog/>}</AnimatePresence>;
}

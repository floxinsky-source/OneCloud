import { Cloud, LoaderCircle, ArrowRight } from "lucide-react";
import { useState } from "react";
import { useApp } from "../store";
import { readableMessage } from "../lib/message";

export function LibrarySource({dialog=false,disabled=false}:{dialog?:boolean;disabled?:boolean}){
  const source=useApp(s=>s.librarySource);
  const pending=useApp(s=>s.sourcePending);
  const [address,setAddress]=useState("");
  const [error,setError]=useState("");
  const [edit,setEdit]=useState(false);
  async function connect(){
    if(!address.trim()||pending||disabled)return;
    setError("");
    const st=useApp.getState();
    try{
      if(await st.attachLibrary(address)){
        setAddress("");setEdit(false);
        if(dialog){
          st.closeAccounts();
          if(st.page!=="likes")st.setPage("playlists");
        }
      }
    }catch(e){setError(readableMessage((e as Error).message))}
  }
  return <section className={"oc-source"+(dialog?" compact":"")}>
    <div className="oc-source-row">
      <span className="oc-source-avatar">{source?.avatar_url?<img src={source.avatar_url} alt=""/>:<Cloud size={20}/>}</span>
      <div className="oc-source-detail">
        <strong>{source?.username||"Медиатека SoundCloud"}</strong>
        <small>{source?"Публичные плейлисты и лайки · изменения на устройстве":"Вставь ссылку на профиль один раз, чтобы загрузить плейлисты и лайки."}</small>
      </div>
      {source?<button className="oc-secondary" disabled={pending||disabled} onClick={()=>setEdit(!edit)}>{edit?"Отмена":"Сменить"}</button>:
        !dialog&&<button className="oc-secondary" onClick={()=>useApp.getState().openAccounts()}>Войти</button>}
    </div>
    {(!source||edit)&&<form onSubmit={e=>{e.preventDefault();void connect()}}>
      <input className="oc-input" aria-label="Профиль SoundCloud" value={address} placeholder="soundcloud.com/ник или @ник" disabled={pending||disabled}
        onChange={e=>{setAddress(e.target.value);setError("")}}/>
      <button className="oc-primary" disabled={!address.trim()||pending||disabled}>{pending?<LoaderCircle size={16} className="animate-spin"/>:<ArrowRight size={16}/>}Загрузить</button>
    </form>}
    {error&&<small role="alert">{error}</small>}
    {dialog&&source&&<button className="oc-link" disabled={pending||disabled} onClick={()=>useApp.getState().detachLibrary()}>Отключить медиатеку</button>}
  </section>;
}

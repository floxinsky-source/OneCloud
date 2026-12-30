import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { CircleAlert, CheckCheck, Info, X } from "lucide-react";
import { useApp, type Toast } from "../store";

function Notice({toast}:{toast:Toast}) {
  const [over,setOver]=useState(false);
  const [focus,setFocus]=useState(false);
  const close=useApp(s=>s.dropToast);
  const {kind,action,id}=toast;
  useEffect(()=>{
    if(over||focus)return;
    const timer=window.setTimeout(()=>close(id),action?7500:kind==="error"?5500:3500);
    return ()=>clearTimeout(timer);
  },[over,focus,action,kind,id,close]);
  const Icon=kind==="error"?CircleAlert:kind==="success"?CheckCheck:Info;
  return <motion.div role={kind==="error"?"alert":"status"} data-kind={kind} className="oc-toast"
    layout initial={{opacity:0,y:16,scale:.96}} animate={{opacity:1,y:0,scale:1}} exit={{opacity:0,y:6,scale:.98}}
    transition={{type:"spring",stiffness:415,damping:32}}
    onPointerEnter={()=>setOver(true)} onPointerLeave={()=>setOver(false)}
    onFocus={()=>setFocus(true)} onBlur={()=>setFocus(false)}>
    <Icon size={17}/>
    <span>{toast.text}</span>
    {action && <button className="oc-toast-action" onClick={()=>{close(id);action.run()}}>{action.label}</button>}
    <button className="oc-icon" aria-label="Закрыть уведомление" onClick={()=>close(id)}><X size={14}/></button>
  </motion.div>;
}

export function Toaster(){
  const toasts=useApp(s=>s.toasts);
  return <div className="oc-toasts">
    <AnimatePresence>{toasts.map(t=><Notice key={t.id} toast={t}/>)}</AnimatePresence>
  </div>;
}

// Фотография не уходит в IPC и не дублируется в настройках при каждой записи.
import { useEffect, useState } from "react";

const STORE = "background";
const EVENT = "oc-wallpaper";

function picture(blob?: Blob | null):Promise<Blob | undefined> {
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open("onecloud-appearance",1);
    req.onupgradeneeded=()=>req.result.createObjectStore(STORE);
    req.onerror=()=>reject(req.error);
    req.onblocked=()=>reject(new Error("Хранилище обоев недоступно"));
    req.onsuccess=()=>{
      const db=req.result;
      const tx=db.transaction(STORE,blob===undefined?"readonly":"readwrite");
      const store=tx.objectStore(STORE);
      const op=blob===undefined?store.get("current"):blob?store.put(blob,"current"):store.delete("current");
      tx.oncomplete=()=>{db.close();resolve(blob===undefined?op.result:blob??undefined)};
      tx.onabort=()=>{db.close();reject(tx.error)};
    };
  });
}

export async function saveWallpaper(file:File | null):Promise<void>{
  if(file) {
    if (!["image/jpeg","image/png","image/webp","image/avif"].includes(file.type) || !file.size || file.size>32*1024*1024)
      throw new Error("Выбери JPEG, PNG, WebP или AVIF размером до 32 МБ");
    const bitmap=await createImageBitmap(file).catch(()=>{throw new Error("Не удалось открыть изображение")});
    const canvas=document.createElement("canvas");
    try {
      const ratio=Math.min(1,2560/Math.max(bitmap.width,bitmap.height));
      canvas.width=Math.max(1,Math.round(bitmap.width*ratio));
      canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
      const ctx=canvas.getContext("2d",{alpha:false});
      if(!ctx)throw new Error("Не удалось подготовить фон");
      ctx.imageSmoothingQuality="high";
      ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    } finally { bitmap.close(); }
    const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error("Не удалось сохранить фон")),"image/jpeg",.91));
    await picture(blob);
  } else await picture(null);
  window.dispatchEvent(new Event(EVENT));
}

export function useWallpaper(enabled:boolean) {
  const [url,setURL]=useState("");
  useEffect(()=>{
    if(!enabled){setURL("");return;}
    let previous="";
    let version=0;
    const load=async()=>{
      const t=++version;
      const photo=await picture().catch(()=>undefined);
      if(t!==version)return;
      const next=photo?URL.createObjectURL(photo):"";
      setURL(next);
      if(previous)URL.revokeObjectURL(previous);
      previous=next;
    };
    void load();
    window.addEventListener(EVENT,load);
    return ()=>{
      window.removeEventListener(EVENT,load);
      version++;
      if(previous)URL.revokeObjectURL(previous);
    };
  },[enabled]);
  return enabled?url:"";
}

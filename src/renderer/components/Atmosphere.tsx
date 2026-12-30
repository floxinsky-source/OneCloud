import { useEffect, useState } from "react";
import { useApp } from "../store";
import { useWallpaper } from "../lib/wallpaper";
import { snowActive, untilTomorrow } from "../../shared/season";

// Два бесшовных слоя перемещаются композитором. Нет цикла отрисовки на JS.
function flakeTile(seed:number,count:number,size:number){
  let x=seed;
  function random(){x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296}
  const dots=Array.from({length:count},()=>{
    const r=.55+random()*size;
    return '<circle cx="'+(5+random()*502).toFixed(1)+'" cy="'+(5+random()*502).toFixed(1)+'" r="'+r.toFixed(2)+'" opacity="'+(.3+.68*random()).toFixed(2)+'"/>';
  });
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" fill="#fff7fc">'+dots.join("")+'</svg>';
  return 'url("data:image/svg+xml,'+encodeURIComponent(svg)+'")';
}
const back=flakeTile(15,30,.92);
const front=flakeTile(124,13,1.76);

export function Atmosphere(){
  const mode=useApp(s=>s.ui.snow);
  const dim=useApp(s=>s.ui.wallpaperDim);
  const photo=useWallpaper(useApp(s=>s.ui.wallpaper));
  const full=useApp(s=>s.fullscreen);
  const lite=useApp(s=>s.ui.profile!=="classic");
  const [snow,setSnow]=useState(()=>snowActive(mode));
  const [hidden,setHidden]=useState(document.hidden);
  useEffect(()=>{
    let timer=0;
    function update(){
      window.clearTimeout(timer);
      setHidden(document.hidden);
      setSnow(snowActive(mode));
      if(mode==="winter" && !document.hidden)timer=window.setTimeout(update,untilTomorrow());
    }
    update();
    document.addEventListener("visibilitychange",update);
    window.addEventListener("focus",update);
    return ()=>{
      document.removeEventListener("visibilitychange",update);
      window.removeEventListener("focus",update);
      window.clearTimeout(timer);
    };
  },[mode]);
  return <>
    {photo && <div aria-hidden="true" className="oc-wallpaper" style={{backgroundImage:"url("+photo+")",opacity:1-Math.min(.94,Math.max(.26,dim))}}/>}
    {snow && !full && !hidden && <div className="oc-snow" aria-hidden="true">
      <i style={{backgroundImage:back}}/>
      {!lite && <i style={{backgroundImage:front}}/>}
    </div>}
  </>;
}

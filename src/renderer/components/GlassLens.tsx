import { useEffect, useId, useRef, useState } from "react";
import { useApp } from "../store";

// Rounded-rectangle signed distance field. RGB stores the displacement vector,
// so the edge refracts the real pixels behind the panel while text stays sharp.
// Rebuild only after resize, at half resolution. No frame-by-frame readbacks.
function lensMap(width: number, height: number, radius: number): string {
  const c = document.createElement("canvas");
  const w = c.width = Math.ceil(width / 2);
  const h = c.height = Math.ceil(height / 2);
  const r = Math.min(radius / 2, h / 2, w / 2);
  const ctx = c.getContext("2d")!;
  const pixels = ctx.createImageData(w,h);
  for (let y=0; y<h; y++) for (let x=0; x<w; x++) {
    const dx = x + .5 - w/2, dy = y + .5 - h/2;
    const nx = Math.max(0, Math.abs(dx) - w/2 + r);
    const ny = Math.max(0, Math.abs(dy) - h/2 + r);
    const distance = Math.hypot(nx,ny);
    const t = Math.min(1, Math.max(0, (r-distance)/Math.min(r, 9)));
    const refraction = distance > 0 ? 85 * Math.pow(1-t, 1.65) / distance : 0;
    const i = (y*w+x)*4;
    pixels.data[i] = 128 - Math.sign(dx)*nx*refraction;
    pixels.data[i+1] = 128 - Math.sign(dy)*ny*refraction;
    pixels.data[i+3] = 255;
  }
  ctx.putImageData(pixels,0,0);
  return c.toDataURL();
}

export function GlassLens({radius=26,blur=1.3}: {radius?:number;blur?:number}) {
  const enabled = useApp(s=>s.ui.glass && s.ui.profile==="classic");
  const shines = useApp(s=>!s.ui.reduceMotion);
  const id = "lens-" + useId().replace(/[^a-zA-Z0-9]/g,"");
  const ref = useRef<HTMLSpanElement>(null);
  const [map,setMap] = useState("");
  useEffect(()=>{
    const el = ref.current;
    if (!el || !enabled) return;
    let timer = 0;
    const ob = new ResizeObserver(([entry])=>{
      const { width, height } = entry.contentRect;
      clearTimeout(timer);
      if (width >= 32 && height >= 16) timer = window.setTimeout(()=>setMap(lensMap(width,height,radius)),80);
    });
    ob.observe(el);
    return ()=>{ ob.disconnect(); clearTimeout(timer); };
  }, [enabled,radius]);
  // The highlight follows the pointer. There is no animation loop while idle.
  useEffect(()=>{
    const el=ref.current;
    const surface=el?.parentElement;
    if(!enabled || !shines || !surface || !el)return;
    let frame=0;
    let x=0,y=0;
    function render(){
      frame=0;
      if(!surface || !el)return;
      const box=surface.getBoundingClientRect();
      el.style.setProperty("--gleam-x",Math.round(x-box.left)+"px");
      el.style.setProperty("--gleam-y",Math.round(y-box.top)+"px");
    }
    function follow(ev:PointerEvent){
      x=ev.clientX;
      y=ev.clientY;
      if(!frame)frame=requestAnimationFrame(render);
    }
    surface.addEventListener("pointermove",follow,{passive:true});
    return ()=>{
      cancelAnimationFrame(frame);
      surface.removeEventListener("pointermove",follow);
    };
  },[enabled,shines]);
  if (!enabled) return null;
  return <span className="oc-lens" ref={ref} aria-hidden="true"
    style={{backdropFilter:map ? `url(#${id}) blur(${blur}px) saturate(155%)` : "blur(4px)"}}>
    <svg width="0" height="0" focusable="false">
      <defs><filter id={id} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        {map && <feImage href={map} x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="lens"/>}
        <feDisplacementMap in="SourceGraphic" in2="lens" scale="25" xChannelSelector="R" yChannelSelector="G"/>
      </filter></defs>
    </svg>
  </span>;
}

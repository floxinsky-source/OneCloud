// One independent element tree for the collapsed, expanded and lyric-free modes.
export const islandHtml = `<!doctype html><html lang="ru"><meta charset="utf-8"><style>
*{margin:0;padding:0;box-sizing:border-box;user-select:none}
body{overflow:hidden;background:transparent;color:#fff;font:600 12px "Segoe UI",sans-serif}
#i{width:260px;height:42px;margin:4px auto 0;background:linear-gradient(130deg,#181316,#060607 45%,#10080c);border-radius:24px;overflow:hidden;
box-shadow:0 0 0 1px #ffffff26,inset 0 1px 1px #ffffff24,0 7px 18px #0007;transition:width .42s cubic-bezier(.25,1.18,.42,1),height .4s cubic-bezier(.25,1.15,.42,1),border-radius .35s}
#i.lyrics{width:330px;height:54px;border-radius:27px}
#i.open{width:372px;height:145px;border-radius:32px}
#i.open.lyrics{height:165px}
.in{animation:enter .45s cubic-bezier(.3,1.22,.5,1)}
@keyframes enter{from{transform:translateY(-46px) scale(.65);opacity:0}}
.row{display:flex;align-items:center;gap:9px;padding:6px 11px 6px 7px;height:42px;transition:height .35s,padding .35s}
.lyrics .row{height:54px}
.open .row{height:74px;padding:12px 17px 8px}
.open.lyrics .row{height:94px}
#cover{height:29px;width:29px;border-radius:50%;flex:none;object-fit:cover;background:radial-gradient(circle at 50% 50%,#e92635 15%,#42050b 16%,#15090d 90%);transition:width .35s,height .35s,border-radius .35s}
.open #cover{width:51px;height:51px;border-radius:14px}
.t{min-width:0;flex:1}.t div{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#a{display:none;color:#b8afb4;font-weight:400;margin-top:1px}
.open #a,.lyrics #line{display:block}
#line{display:none;color:#ff99a3;font-size:12px;font-weight:500;margin-top:2px}
#time{color:#c7c1c3;font-variant-numeric:tabular-nums;font-size:11px}
.more{padding:0 20px;opacity:0;transition:opacity .18s;visibility:hidden}
.open .more{opacity:1;visibility:visible;transition-delay:.13s}
.bar{cursor:pointer;height:13px;display:flex;align-items:center}
.track{width:100%;height:4px;background:#fff2;border-radius:8px;overflow:hidden}
#fill{height:100%;background:linear-gradient(to right,#bf0012,#ff384b);transform-origin:left}
.controls{display:flex;align-items:center;justify-content:space-around;margin-top:4px}
button{width:34px;height:34px;flex:none;display:grid;place-items:center;background:none;border:0;color:#eee;cursor:pointer;border-radius:50%;transition:transform .2s,background .2s}
button:hover{background:#ffffff17;transform:scale(1.09)}
button:active{transform:scale(.87)}
button svg{fill:currentColor;width:19px;height:19px}
button[aria-pressed=true]{color:#ff4355}
#like[aria-pressed=false] path{stroke:currentColor;fill:none;stroke-width:1.9;stroke-linejoin:round}
#play{background:white;color:#171417;width:38px;height:38px}
#play .pause,#play.active .play{display:none}
#play.active .pause{display:block}
#minimize{width:16px;height:24px}
#minimize:after,#dot:after{content:"";height:7px;width:7px;border-radius:50%;background:#f8273d;box-shadow:0 0 9px #e1061377}
#dot{display:none;width:28px;height:28px}
#dot:after{width:14px;height:14px;border:1px solid #ffffff50}
.dot #i{display:none}.dot #dot{display:grid}
.reduced *{animation:none!important;transition:none!important}
</style>
<div id="i"><div class="row"><img alt="" id="cover"><div class="t">
<div id="name"></div><div id="a"></div><div id="line"></div></div>
<span id="time"></span><button id="minimize" aria-label="Свернуть в точку"></button></div>
<div class="more"><div class="bar"><div class="track"><div id="fill"></div></div></div>
<div class="controls">
<button data-c="like" id="like" aria-label="Лайк"><svg viewBox="0 0 24 24"><path d="M12 21 3.5 12.7a5.4 5.4 0 0 1 8.5-6.6 5.4 5.4 0 0 1 8.5 6.6Z"/></svg></button>
<button data-c="prev" aria-label="Назад"><svg viewBox="0 0 24 24"><path d="M5 4h3v16H5zm15 0v16L9 12Z"/></svg></button>
<button data-c="toggle" id="play" aria-label="Играть"><svg viewBox="0 0 24 24"><path class="play" d="M7 4v16l13-8Z"/><path class="pause" d="M6 4h4v16H6zm8 0h4v16h-4z"/></svg></button>
<button data-c="next" aria-label="Вперёд"><svg viewBox="0 0 24 24"><path d="M16 4h3v16h-3zM4 4l11 8-11 8Z"/></svg></button>
<button data-c="islandLyrics" id="lyric-toggle" aria-label="Текст песни"><svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2" d="M3 6h18M3 12h13M3 18h9M17 17l2 2 3-5"/></svg></button>
</div></div></div><button id="dot" aria-label="Показать островок"></button>
<script>
const el=id=>document.getElementById(id), api=window.island, panel=el("i");
const fmt=s=>Math.floor(s/60)+":"+String(Math.floor(s%60)).padStart(2,"0");
let timer;
function collapse(){clearTimeout(timer);panel.classList.remove("open");api.hover(false)}
panel.onmouseenter=()=>{clearTimeout(timer);api.hover(true);panel.classList.add("open")};
panel.onmouseleave=()=>{timer=setTimeout(collapse,220)};
el("minimize").onclick=()=>{collapse();api.dot(true)};
el("dot").onclick=()=>api.dot(false);
document.querySelectorAll("[data-c]").forEach(b=>b.onclick=()=>api.cmd(b.dataset.c));
document.querySelector(".bar").onclick=e=>{
 const r=e.currentTarget.getBoundingClientRect();
 api.cmd("seek:"+Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)));
};
api.on("show",()=>{collapse();panel.classList.remove("in");void panel.offsetWidth;panel.classList.add("in")});
api.on("mode",d=>document.body.classList.toggle("dot",d));
function text(id,t){const node=el(id);if(node.textContent!==t)node.textContent=t}
api.on("state",s=>{
 if(!s)return;
 document.body.classList.toggle("reduced",s.reduceMotion);
 panel.style.zoom=Math.max(.8,Math.min(1.2,s.scale||1));
 el("like").setAttribute("aria-pressed",String(s.liked));
 el("like").setAttribute("aria-label",s.liked?"Убрать лайк":"Лайк");
 el("lyric-toggle").setAttribute("aria-pressed",String(s.showLyrics));
 text("name",s.title);text("a",s.artist);
 const lyric=s.showLyrics?s.lyric:"";
 if(el("line").textContent!==lyric){
   text("line",lyric); panel.classList.toggle("lyrics",Boolean(lyric));
   if(lyric&&!s.reduceMotion)el("line").animate([{opacity:0,transform:"translateY(3px)"},{opacity:1,transform:"none"}],{duration:220});
 }
 const cover=el("cover");
 if(s.cover && cover.getAttribute("src")!==s.cover)cover.src=s.cover;
 if(!s.cover)cover.removeAttribute("src");
 text("time",fmt(s.position));
 el("fill").style.transform="scaleX("+(s.duration?Math.max(0,Math.min(1,s.position/s.duration)):0)+")";
 el("play").classList.toggle("active",s.playing);
 el("play").setAttribute("aria-label",s.playing?"Пауза":"Играть");
});
</script></html>`;

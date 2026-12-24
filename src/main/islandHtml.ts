export const islandHtml = `<!doctype html><meta charset="utf-8"><style>
*{margin:0;box-sizing:border-box;user-select:none}
body{overflow:hidden;background:transparent;color:#fff;font:600 12px "Segoe UI",sans-serif}
#i{width:250px;height:38px;margin:4px auto 0;background:#000;border-radius:20px;overflow:hidden;cursor:pointer;
 box-shadow:0 0 0 1px #3a0509,0 6px 18px #0008;transition:width .5s cubic-bezier(.3,1.35,.5,1),height .5s cubic-bezier(.3,1.35,.5,1),border-radius .4s}
#i.open{width:380px;height:146px;border-radius:40px}
.in{animation:in .65s cubic-bezier(.3,1.4,.5,1)}
@keyframes in{from{transform:translateY(-55px) scale(.25);opacity:0}}
.row{display:flex;align-items:center;gap:10px;padding:6px 12px 6px 7px;transition:padding .4s}
img{width:26px;height:26px;border-radius:9px;object-fit:cover;background:#300;transition:width .4s,height .4s,border-radius .4s}
.open .row{padding:16px 22px 8px}.open img{width:52px;height:52px;border-radius:14px}
.t{flex:1;min-width:0;white-space:nowrap}.t div{overflow:hidden;text-overflow:ellipsis}
#a{display:none;color:#999;font-weight:400}.open #a{display:block}
#ly{display:none;font-size:11px;font-weight:600;color:#ff8a90;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;opacity:0;transition:opacity .35s ease;margin-top:2px;max-width:230px}
#ly.on{display:block}#ly.show{opacity:.92}#i:has(#ly.on):not(.open){width:320px;height:52px;border-radius:24px}
.d{width:9px;height:9px;border-radius:50%;background:#ff9f0a;box-shadow:0 0 8px #ff9f0a;animation:br 2.2s ease-in-out infinite;flex:none;cursor:pointer}
@keyframes br{50%{transform:scale(.65);opacity:.45}}
.more{padding:0 22px;opacity:0;transition:opacity .25s}.open .more{opacity:1;transition-delay:.15s}
.bar{cursor:pointer;height:6px;background:#333;border-radius:4px;overflow:hidden}#f{height:100%;background:#e10613}
.c{display:flex;justify-content:center;gap:34px;margin-top:8px}
button{background:none;border:0;color:#fff;font-size:20px;width:36px;cursor:pointer;transition:transform .15s}button:active{transform:scale(.75)}
#g{display:none;margin:7px;width:14px;height:14px;background:#30d158;box-shadow:0 0 10px #30d158}
.dot #i{display:none}.dot #g{display:block;animation:in .5s, br 2.2s .5s ease-in-out infinite}
</style>
<div id="i"><div class="row"><img id="img"><div class="t"><div id="n"></div><div id="a"></div><div id="ly"></div></div><span id="time"></span><span class="d" id="o" title="Скрыть"></span></div>
<div class="more"><div class="bar"><div id="f"></div></div><div class="c"><button data-c="like" id="l"><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M12 21 3.5 12.7a5.4 5.4 0 0 1 8.5-6.6 5.4 5.4 0 0 1 8.5 6.6Z"/></svg></button><button data-c="prev"><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M6 5h2v14H6zm14 0v14L9 12Z"/></svg></button><button data-c="toggle" id="p"></button><button data-c="next"><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M16 5h2v14h-2zM4 5l11 7-11 7Z"/></svg></button></div></div></div>
<div class="d" id="g" title="Показать"></div>
<script>
const $=(id)=>document.getElementById(id), api=window.island, i=$("i");
const fmt=(s)=>Math.floor(s/60)+":"+String(Math.floor(s%60)).padStart(2,"0");
let close;
i.onmouseenter=()=>{clearTimeout(close);api.hover(true);i.classList.add("open")};
i.onmouseleave=()=>{close=setTimeout(()=>{i.classList.remove("open");api.hover(false)},250)};
$("o").onclick=()=>{i.classList.remove("open");i.style.transition=".3s";i.style.transform="scale(.1)";i.style.opacity=0;setTimeout(()=>api.dot(true),280)};
$("g").onclick=()=>api.dot(false);
document.querySelectorAll("button").forEach(b=>b.onclick=()=>api.cmd(b.dataset.c));
document.querySelector(".bar").onclick=(e)=>api.cmd("seek:"+e.offsetX/e.currentTarget.clientWidth);
const pop=()=>{i.classList.remove("in");void i.offsetWidth;i.classList.add("in")};
let lastLyric="__none__";
const setLyric=(t)=>{const el=$("ly");if(t===lastLyric)return;lastLyric=t;el.classList.remove("show");if(t){setTimeout(()=>{el.textContent=t;el.classList.add("on","show")},180)}else{setTimeout(()=>{el.textContent="";el.classList.remove("on")},200)}};
api.on("show",pop);
api.on("mode",(d)=>{document.body.classList.toggle("dot",d);i.style.cssText="";if(!d)pop()});
api.on("state",(s)=>{i.style.zoom=s.scale;$("l").style.color=s.liked?"#e10613":"#fff";$("n").textContent=s.title;$("a").textContent=s.artist;setLyric(s.lyric||"");if($("img").getAttribute("src")!==s.cover)$("img").src=s.cover;
$("time").textContent=fmt(s.position);$("f").style.width=(s.duration?s.position/s.duration*100:0)+"%";$("p").innerHTML=s.playing?'<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M6 4h4v16H6zm8 0h4v16h-4z"/></svg>':'<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M7 4v16l13-8Z"/></svg>'});
</script>`;

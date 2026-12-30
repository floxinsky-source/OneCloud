// Smoke test for the packaged renderer + actual sandboxed preload. No remote requests or user data.
const {app,BrowserWindow,ipcMain,session} = require("electron");
const fs=require("node:fs");
const path=require("node:path");
const os=require("node:os");
const assert=require("node:assert/strict");
const root=path.resolve(__dirname,"..");
const dist=process.env.OC_SMOKE_DIST?path.resolve(process.env.OC_SMOKE_DIST):path.join(root,"dist");
const temp=fs.mkdtempSync(path.join(os.tmpdir(),"oc-smoke-"));
app.setPath("userData",temp);
app.commandLine.appendSwitch("autoplay-policy","no-user-gesture-required");
const output=process.env.OC_SMOKE_PATH||temp;
fs.mkdirSync(output,{recursive:true});
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const tour=process.argv.includes("--tour");
const fresh=tour||process.argv.includes("--fresh");
const expired=process.argv.includes("--expired");
const member=expired||process.argv.includes("--member");
const args=process.argv.filter(x=>x.startsWith("--"));
const artist={id:24,urn:"soundcloud:users:24",username:"Distant Signals",permalink_url:"https://soundcloud.com/demo",avatar_url:null};
const profile={...artist,id:49,username:"Саша"};
function cover(i){
  const hue=["#fa2b44","#34aca9","#f3792c","#497bff","#c13a83","#eaac6b","#847cef"][i%7];
  return "data:image/svg+xml;base64,"+Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="500" height="500" viewBox="0 0 500 500"><defs><radialGradient id="a"><stop stop-color="'+hue+'"/><stop offset="1" stop-color="#0a080d"/></radialGradient></defs><rect width="500" height="500" fill="url(#a)"/><g transform="rotate('+i*17+' 250 250)">'+Array.from({length:30},(_,n)=>'<ellipse fill="none" cx="'+(150+n*6)+'" cy="250" rx="'+(136-n*1.8)+'" ry="172" stroke="'+(n%6===0?"white":hue)+'" stroke-width="2" transform="rotate('+(n*3)+' 250 250)"/>').join("")+'</g></svg>').toString("base64");
}
const tracks=["Полярный свет","Северный ветер","Письма из мая","Тихий спутник","Лунная пыль","На частоте","Волны в небе","Дальний горизонт","Сквозь облака","В ноябре","Пятый мост","Наши города"].map((title,i)=>({
  id:i+1,urn:"soundcloud:tracks:"+(i+1),title,user:{...artist,username:["Distant Signals","Катя Неон","Тонкие линии","Low Winter","Тайга FM","Синие огни"][i%6]},artwork_url:cover(i),
  duration:226000,permalink_url:artist.permalink_url+"/demo-"+i,playback_count:(i+2)*8753,likes_count:100,genre:"Electronic"
}));
const list={id:57,urn:"soundcloud:playlists:57",user:artist,title:"Ночь на крыше",track_count:tracks.length,tracks,artwork_url:tracks[2].artwork_url,duration:226000*tracks.length,permalink_url:artist.permalink_url+"/sets/roof"};
const lyrics={kind:"synced",source:"custom",plain:null,title:tracks[0].title,artist:artist.username,lines:["Эхо скользит по воде","Фонари на той стороне","Вместе посмотрим на север","Пока горит полярный свет","Утро всё ближе к нам","Облака задевают крыши","Останься ещё на минуту"].map((text,i)=>({time:i*24,words:i%2===0?[]:text.split(" ").map((word,j)=>({word,start:i*24+j*2,end:i*24+j*2+2})),text}))};
function silence(seconds){
  const n=seconds*8000,b=Buffer.alloc(n+44,128);
  b.write("RIFF"); b.writeUInt32LE(n+36,4); b.write("WAVEfmt ",8); b.writeUInt32LE(16,16);
  b.writeUInt16LE(1,20); b.writeUInt16LE(1,22); b.writeUInt32LE(8000,24); b.writeUInt32LE(8000,28);
  b.writeUInt16LE(1,32); b.writeUInt16LE(8,34); b.write("data",36); b.writeUInt32LE(n,40);
  return "data:audio/wav;base64,"+b.toString("base64");
}
let settings={ui:{onboardingDone:!fresh,autoResume:true},lastPos:75,queue:fresh?[]:tracks.slice(0,4),index:0,localHistory:fresh?[]:tracks.slice(1,9)};
if(args.includes("--radio")) {
  settings.queue=[tracks[3]];
  settings.lastPos=0;
}
let collection={guestLikes:fresh?[]:tracks.slice(2,9),savedPlaylists:[],moments:[]};
let local=fresh?[]:[{id:"a",title:"Вечерняя прогулка",tracks:tracks.slice(1,5),createdAt:Date.now()}];
let account=member?profile:null;
let own=[{...list,id:79,urn:"soundcloud:playlists:79",user:profile,title:"На повторе",tracks:tracks.slice(2,6),track_count:4}];
const webCalls=[];const calls=[];
for(const [,name,channel] of fs.readFileSync(path.join(root,"src/shared/ipc.ts"),"utf8").split("} as const;")[0].matchAll(/^  (\w+):\s*"([^"]+)",/gm)){
  if(name==="settingsFlush"){
    ipcMain.on(channel,(event,value)=>{settings=value;calls.push(name);event.returnValue=true;});
    continue;
  }
  if(name==="positionSave"){
    ipcMain.on(channel,()=>calls.push(name));
    continue;
  }
  ipcMain.handle(channel,(_ev,v,t)=>{
    calls.push(name);
    switch(name){
      case "settingsLoad":return settings;
      case "settingsSave":settings=v;return;
      case "authCached":case "restore":return account;
      case "authStatus":return {configured:member,redirect:"onecloud://auth/soundcloud"};
      case "webAccount":webCalls.push(v);return args.includes("--connect")?"demo":null;
      case "libraryProfile":return profile;
      case "publicPlaylists":return {own,liked:[list],incomplete:false};
      case "publicLikes":return {collection:tracks.slice(9),next:null};
      case "login":return null;
      case "like":if(expired)throw Error("AuthError: Сессия SoundCloud недействительна, войдите заново");return true;
      case "logout":account=null;return;
      case "sysMem":return 16*1024**3;
      case "lpLoad":return local;
      case "lpSave":local=v;return;
      case "collectionLoad":return collection;
      case "collectionSave":collection=v;return;
      case "winIsMaximized":return false;
      case "servicesStatus":return [];
      case "metaGet":return {};
      case "lyricsGet":return lyrics;
      case "lyricsGeniusStatus":case "lastfmStatus":case "telegramGet":return {};
      case "charts":case "feed":case "history":case "userTracks":return tracks;
      case "likes":return {collection:tracks.slice(2,9),next:null};
      case "playlists":return own;
      case "playlist":return own.find(p=>p.id===v)??list;
      case "playlistCreate":{const p={...own[0],id:80,title:v,tracks:[],track_count:0};own.push(p);return p}
      case "playlistAddTrack":case "playlistRemoveTrack":return true;
      case "resolve":return {type:"playlist",playlist:list};
      case "search":return {type:t,tracks,playlists:[list],users:[artist],next:null};
      case "userPlaylists":return [list];
      case "userGet":return artist;
      case "track":return tracks.find(s=>s.id===v)??tracks[0];
      case "related":return tracks.slice(4);
      case "tracksHydrate":return v.map(id=>tracks.find(i=>i.id===id));
      case "stream":return {url:silence(args.includes("--radio") && v===4?.65:226),protocol:"progressive",track:tracks.find(s=>s.id===v)};
      case "comments":return [];
      case "updateCheck":return {status:"disabled"};
      default:return null;
    }
  })
}
let islandState=null, islandWindow=null;
ipcMain.on("island:state",(_e,state)=>{
  islandState=state;
  if(islandWindow && !islandWindow.isDestroyed()) islandWindow.webContents.send("island:state",state);
});
const errors=[];
const version=require("../package.json").version;
async function main(){
  const partition="onecloud-smoke";
  session.fromPartition(partition).webRequest.onBeforeRequest({urls:["http://*/*","https://*/*"]},(_d,cb)=>cb({cancel:true}));
  const win=new BrowserWindow({show:false,frame:false,width:1280,height:800,backgroundColor:"#090607",
    webPreferences:{partition,preload:path.join(dist,"preload/index.js"),backgroundThrottling:false,offscreen:true,contextIsolation:true,sandbox:true}});
  const wc=win.webContents;
  wc.setAudioMuted(true);
  wc.on("console-message",msg=>{
    if(msg.level==="error"||msg.level===3){errors.push(msg.message); console.error(msg.message.slice(0,400));}
  });
  wc.on("render-process-gone",(_e,d)=>errors.push(d.reason));
  const js=(code)=>wc.executeJavaScript(code,true);
  const q=JSON.stringify;
  const until=async(code,message,ms=6500)=>{
    const end=Date.now()+ms;
    do { if(await js("Boolean("+code+")"))return;await wait(80); }while(Date.now()<end);
    throw Error(message+" · "+await js("document.body.innerText.slice(-250)"));
  }
  const reload=async()=>{
    const done=new Promise(resolve=>wc.once("did-finish-load",resolve));
    wc.reload();await done;
    await until("document.querySelector('.oc-player') && document.querySelector('.oc-nav')", "player did not restart");
    await wait(700);
    assert(!(await js("!!document.querySelector('.oc-guide,.oc-release-notes')")),"repeated onboarding after reload");
  };
  const click=async(sel,delay=430)=>{
    const done=await js("(()=>{const el="+ (sel.startsWith("=")?'[...document.querySelectorAll("button,a,[role=button]")].find(e=>e.textContent.trim()==='+q(sel.slice(1))+')':'document.querySelector('+q(sel)+')')+";if(!el||el.disabled)return false;el.click();return true})()");
    if(!done) throw new Error("No clickable control "+sel+" in "+await js("document.body.innerText.slice(-350)"));
    await wait(delay);
  };
  const key=async key=>{await js("document.body.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,cancelable:true,key:"+q(key)+",code:"+q(key.length===1?"Key"+key.toUpperCase():key)+"}))");await wait(390)};
  const input=async(sel,value)=>{await js("(()=>{const el=document.querySelector("+q(sel)+");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,"+q(value)+");el.dispatchEvent(new Event('input',{bubbles:true}))})()");await wait(180)};
  const shot=async name=>{
    await wc.capturePage(undefined,{stayHidden:true,stayAwake:true});
    await wait(220);
    const snap=await wc.capturePage(undefined,{stayHidden:true,stayAwake:true});
    assert(!snap.isEmpty(),"empty frame");
    assert(!(await js("document.body.textContent.includes('Что-то сломалось на экране')")),"error boundary at "+name);
    fs.writeFileSync(path.join(output,name+".png"),snap.toPNG());
    assert.equal(await js("document.querySelectorAll('[title],button button').length"),0,"native tooltips or nested buttons on "+name);
    console.log("  "+name,await js("document.querySelectorAll('[title]').length+' native titles, '+document.querySelectorAll('button button').length+' nested buttons'"));
  };
  await win.loadFile(path.join(dist,"renderer/index.html"));
  for(let i=0;i<100;i++){
    if(await js("!!document.querySelector("+q(fresh?".oc-guide":".oc-release-notes")+")"))break;
    await wait(95);
  }
  await wait(590);
  if(fresh){
    await shot("guide");
    if(tour){
      for(let i=1;i<=4;i++){
        await click(".oc-guide-controls .oc-primary",530);
        assert.equal(await js("[...document.querySelectorAll('.oc-steps button')].findIndex(e=>e.ariaCurrent==='step')"),i);
        if(i===3){
          await click(".oc-demo-wrap [aria-label='Текст в островке']");
          await click(".oc-demo-wrap [aria-label='Текст в островке']");
        }
        await shot("guide-"+(i+1));
      }
      await click("=К музыке",220);
    }else await click("=Пропустить",190);
    await reload();
    assert(settings.ui.onboardingDone);
    console.log("First launch and restart OK");
  }
  else {await click(".oc-release-notes .oc-primary",870);for(let i=0;i<26 && await js("!!document.querySelector('.oc-release-notes')");i++){await wait(100)};assert(!(await js("!!document.querySelector('.oc-release-notes')")))}
  assert.equal(await js("localStorage.getItem('oc-whatsnew')"),version);
  await shot(fresh?"empty":"home");
  if(args.includes("--library")||args.includes("--connect")){
    if(args.includes("--connect")){
      await click(".oc-profile");
      await click('[data-service="soundcloud"]');
    }else{
      await click("=Плейлисты");
      await input(".oc-source input","@demo");
      await click(".oc-source .oc-primary");
    }
    await until("document.querySelectorAll('.oc-library .oc-card-info').length===2","missing public lists");
    await shot("library-connected");
    await click(".oc-library .oc-card-info");
    await until("document.querySelector('main [role=button][aria-label=\"Письма из мая\"]')","playlist rows missing");
    await shot("library-tracks");
    await click("main [role=button][aria-label='Письма из мая']");
    await until("document.querySelector('.oc-player').innerText.includes('Письма из мая')","playlist did not play");
    await click("=Лайки");
    await shot("library-likes");
    await click("main [aria-label='Играть · Наши города']");
    await until("document.querySelector('.oc-player').innerText.includes('Наши города')","like did not play");
    await reload();
    await click("=Плейлисты");
    await until("document.querySelectorAll('.oc-library .oc-card-info').length===2","library not restored");
    assert(!calls.includes("like"));
    assert.equal(webCalls.length,args.includes("--connect")?1:0);
    return;
  }
  if(args.includes("--web")){
    await click(".oc-profile");
    await shot("web-account");
    assert.equal(await js("document.querySelectorAll('.oc-account input').length"),1);
    for(const name of ["soundcloud","spotify"]){
      await click('[data-service="'+name+'"]',120);
      await until("document.querySelector('[data-browser="+name+"]:enabled')","web window did not open");
      await click('[data-browser="'+name+'"]',120);
      await until("document.querySelector('[data-service="+name+"]:enabled')","browser did not open");
    }
    assert.deepEqual(webCalls,["soundcloud","sc-browser","spotify","sp-browser"]);
    assert(!calls.includes("login"));
    await key("Escape");
    return;
  }
  if(args.includes("--home")) return;
  if(expired){
    await click(".oc-player [aria-label='Лайк']");
    await until("document.querySelector('.oc-toast-action')","sign in action missing");
    assert.equal(await js("document.querySelector('.oc-toast span').textContent"),"Подтвердите вход в SoundCloud заново");
    assert(!(await js("/user:like|Error invoking|AuthError/.test(document.body.innerText)")));
    assert(await js("!!document.querySelector('.oc-player [aria-label=Лайк]')"),"like was not rolled back");
    await shot("reauth");
    await click(".oc-toast-action");
    await until("document.querySelector('.oc-account .oc-primary')","confirmation missing");
    await click(".oc-account .oc-primary");
    assert(calls.includes("login"));
    assert(account && !(calls.includes("logout")));
    await shot("account-retry");
    console.log("Like error mapped and rolled back, cancellation kept session");
    return;
  }
  if(args.includes("--scenes")){
    await click(".oc-player [aria-label='На весь экран']",750);
    const seen=new Set();
    for(let n=0;n<9;n++){
      const scene=await js("document.querySelector('[data-fs-root]').dataset.scene");
      assert(!seen.has(scene),"scene repeated "+scene);
      seen.add(scene);
      assert(await js("!!document.querySelector('[data-fs-root] canvas')"));
      await shot("scene-"+scene);
      await click("[aria-label='Следующая сцена']",410);
    }
    assert.equal(await js("document.querySelector('[data-fs-root]').dataset.scene"),[...seen][0]);
    await key("m");await shot("fullscreen-queue");
    assert(await js("Boolean(document.elementFromPoint(innerWidth-125,200).closest('.oc-queue'))"),"queue covered by scene");
    await key("Escape");await key("Escape");
    await click(".oc-player [aria-label='Играть']",900);
    await click("=Настройки");await click("=Звук");
    await click("=Slowed + Reverb");
    await input(".oc-fx input[aria-label='Питч (тон)']","2");
    await wait(510);
    assert.equal(settings.ui.fx.pitch,2);
    await click("=Обычная",550);
    await click(".oc-player [aria-label='Пауза']");
    console.log("All scenes, effects, pitch and queue overlay OK");
    return;
  }
  if (args.includes("--radio")){
    await click(".oc-player [aria-label='Играть']",220);
    await until("document.querySelector('.oc-current strong')?.textContent==='Лунная пыль' && document.querySelector('.oc-player [aria-label=Пауза]')","radio failed to continue");
    assert.equal(calls.filter(c=>c==="related").length>0,true);
    await click(".oc-player [aria-label='Пауза']");
    await shot("radio");
    console.log("Real media ending continued to a recommendation");
    return;
  }
  if(!fresh && args.includes("--island")){
    const literal=fs.readFileSync(path.join(root,"src/main/islandHtml.ts"),"utf8");
    const html=literal.slice(literal.indexOf("\x60")+1,literal.lastIndexOf("\x60"));
    const island=islandWindow=new BrowserWindow({show:false,frame:false,width:470,height:224,transparent:true,
      webPreferences:{partition,preload:path.join(dist,"preload/island.js"),offscreen:true,backgroundThrottling:false,sandbox:true}});
    const small=island.webContents;
    const run=src=>small.executeJavaScript(src,true);
    const capture=async name=>{
      await wait(600);
      const image=await small.capturePage(undefined,{stayHidden:true,stayAwake:true});
      fs.writeFileSync(path.join(output,name+".png"),image.toPNG());
    };
    ipcMain.on("island:cmd",(_e,cmd)=>wc.send("app:media",cmd));
    ipcMain.on("island:dot",(_e,on)=>small.send("island:mode",on));
    await island.loadURL("data:text/html;charset=utf-8,"+encodeURIComponent(html));
    assert.equal(islandState.lyric,lyrics.lines[3].text);
    small.send("island:state",{...islandState,scale:1.2});small.send("island:show");
    await wait(590);
    assert.equal(await run("document.querySelector('#line').innerText"),lyrics.lines[3].text);
    await run("document.querySelector('#i').dispatchEvent(new MouseEvent('mouseenter'))");
    await capture("island");
    assert(await run("(()=>{let r=document.querySelector('#i').getBoundingClientRect();return r.x>=0&&r.right<=innerWidth&&r.bottom<=innerHeight})()"));
    await run("document.getElementById('lyric-toggle').click()");
    await capture("island-off");
    assert.equal(await run("document.querySelector('#line').textContent"),"");
    assert.equal(await run("getComputedStyle(document.getElementById('line')).display"),"none");
    assert.equal(islandState.showLyrics,false);
    await run("document.getElementById('lyric-toggle').click()");
    await wait(340);
    assert.equal(islandState.lyric,lyrics.lines[3].text);
    await run("document.getElementById('minimize').click()");await wait(200);
    assert(await run("document.body.classList.contains('dot')"));
    await run("document.getElementById('dot').click()");await wait(200);
    assert(!(await run("document.body.classList.contains('dot')")));
    island.destroy();islandWindow=null;
    console.log("Island bridge, toggle, compact mode and 120% fit OK");
    if(!args.includes("--flow"))return;
  }
  if(!fresh){
    await click(".oc-current-info");await shot("now");
    await click(".oc-player [aria-label='На весь экран']",780);await shot("full");
    assert(await js("!!document.querySelector('[data-fs-root] .lyr-line')?.innerText.trim()"),"fallback line missing");
    await click("[aria-label='Следующая сцена']",570);await shot("eclipse");
    await click("[aria-label='Только визуализатор']");await shot("eclipse-art");
    await click("[aria-label='Следующая сцена']",550);await shot("tunnel");
    await click("[aria-label='Только визуализатор']");await key("Escape");
    await click(".oc-player [aria-label='Очередь']");await shot("queue");await key("Escape");
    await click(".oc-player [aria-label='Добавить в плейлист']");await shot("picker");await key("Escape");
  }
  await click("=Плейлисты");await shot("playlists");
  if(args.includes("--flow")){
    await input("[aria-label='Ссылка на плейлист']",list.permalink_url);
    await click(".oc-add-link button");
    assert.equal(collection.savedPlaylists.length,1);
    await input("[aria-label='Ссылка на плейлист']",list.permalink_url);await click(".oc-add-link button");
    assert.equal(collection.savedPlaylists.length,1);
    await click(".oc-library .oc-card-info");await shot("playlist-page");
    await click("nav.oc-nav button[aria-current=page]");
    await click(".oc-library [aria-label='Убрать из сохранённых']");
    assert.equal(collection.savedPlaylists.length,0);
    await click(".oc-add-link button[type=button]");
    await input("#oc-search","Ночь");await wait(650);
    await shot("search-playlists");
    await click("main button[aria-label='Сохранить плейлист']");
    assert.equal(collection.savedPlaylists.length,1);
    assert.equal(collection.savedPlaylists[0].id,list.id);
    assert.equal(calls.filter(c=>c==="search").length,1);
    await click("=Главная");
    if(!fresh) {
      await click(".oc-player [aria-label='Лайк']");
      if(!member) assert.equal(collection.guestLikes[0].id,1);
      else assert(calls.includes("like"));
      await click(".oc-player [aria-label='Сохранить момент']");
      assert.equal(collection.moments[0].time,75);
      await click(".oc-player [aria-label='Добавить в плейлист']");
      await input(".oc-picker input","Мой список");await click(".oc-picker .oc-primary");
      if(!member) assert.equal(local[0].tracks[0].id,1);
      else assert(calls.includes("playlistAddTrack"));
      await click(".oc-player [aria-label='Играть']",750);
      assert(calls.includes("stream"));
      await shot("playing");
      await click(".oc-player [aria-label='Пауза']");
      await click(".oc-player [aria-label='Очередь']");
      await click(".oc-queue-prefs button");await click(".oc-queue-prefs button");await key("Escape");
    }
    await click(".oc-profile");await shot("account");await key("Escape");
  }
  await click("=Настройки");await shot("settings");
  if(args.includes("--wallpaper")){
    // Create a deterministic local PNG fixture and upload it through the real file control.
    await js(`(async()=>{
      const c=document.createElement("canvas");c.width=1200;c.height=750;
      const ctx=c.getContext("2d");
      const g=ctx.createLinearGradient(0,0,1100,680);
      g.addColorStop(0,"#8b192e");g.addColorStop(.47,"#201539");g.addColorStop(1,"#353973");
      ctx.fillStyle=g;ctx.fillRect(0,0,c.width,c.height);
      ctx.lineWidth=4;
      for(let i=0;i<28;i++){
        ctx.strokeStyle=i%3===0?"#fff2c7":"#ef445b";
        ctx.beginPath();ctx.ellipse(900,610,550,65+6*i,i*.1,0,Math.PI*2);ctx.stroke();
      }
      const file=new File([await new Promise(r=>c.toBlob(r))],"test.png",{type:"image/png"});
      const dt=new DataTransfer();dt.items.add(file);
      const input=document.querySelector(".oc-photo input[type=file]");
      input.files=dt.files;input.dispatchEvent(new Event("change",{bubbles:true}));
    })()`);
    await until("document.querySelector('.oc-wallpaper')?.style.backgroundImage?.includes('blob:')","wallpaper did not load");
    await click(".oc-photo [role=group] button:nth-child(2)");
    await until("document.querySelector('.oc-snow')","snow did not start");
    await click(".oc-photo [role=group] button:nth-child(3)");
    await until("!document.querySelector('.oc-snow')","snow did not stop");
    await click("[aria-label='Уменьшить движение']",60);
    await reload();
    assert(calls.includes("settingsFlush"),"no settings flush when leaving");
    assert.equal(settings.ui.snow,"off");
    assert(settings.ui.wallpaper);
    assert.equal(await js("document.documentElement.dataset.motion"),"reduced");
    await until("document.querySelector('.oc-wallpaper')","wallpaper did not persist");
    await shot("wallpaper");
    await click("=Настройки");
    await click("[aria-label='Уменьшить движение']");
    await click(".oc-photo [role=group] button:first-child");
    await click("=Сбросить");
    await until("!document.querySelector('.oc-wallpaper')","wallpaper did not clear");
    console.log("Wallpaper, reduced motion, closing flush and seasonal toggle OK");
  }
  win.setContentSize(1000,650);await wait(400);await shot("settings-small");
  for(const [label,name] of [["Звук","audio"],["Текст и сцены","lyrics"],["Островок","island"],["Сервисы","accounts"],["Система","system"]]){
    await click("="+label);await shot("preferences-"+name);
    const delta=await js("(()=>{const el=document.querySelector('.oc-settings-scroll');return el.scrollWidth-el.clientWidth})()");
    assert.equal(delta,0,"settings horizontal overflow in "+name);
  }
  await click("=Главная");await shot("home-small");
  assert.deepEqual(errors,[]);
}
const timeout=setTimeout(()=>{console.error("Smoke test timed out");app.exit(1)},160000);
app.whenReady().then(main).then(()=>{
  clearTimeout(timeout);console.log("UI OK",output);app.exit(errors.length?1:0);
}).catch(err=>{console.error(err);app.exit(1)});

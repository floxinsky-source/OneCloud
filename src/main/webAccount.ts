import { BrowserWindow, shell, type WebPreferences } from "electron";

const sites = {
  soundcloud: { name:"SoundCloud", domain:"soundcloud.com", url:"https://soundcloud.com/you/library", login:"https://soundcloud.com/login" },
  spotify: { name:"Spotify", domain:"spotify.com", url:"https://open.spotify.com/collection/playlists", login:"https://accounts.spotify.com/login" }
} as const;
type Service = keyof typeof sites;
const windows = new Map<Service,BrowserWindow>();
const identityHosts = new Set([
  "accounts.google.com", "accounts.youtube.com", "appleid.apple.com", "account.apple.com",
  "idmsa.apple.com", "www.facebook.com", "m.facebook.com", "facebook.com", "web.facebook.com"
]);

// A provider can start with window.open("") and navigate the popup afterwards.
// Keep the opener + session for postMessage, with no preload or native bridge.
export function allowedAccountUrl(raw:string, service:Service, popup=false) {
  if (popup && (raw === "" || raw === "about:blank")) return true;
  try {
    const u=new URL(raw);
    const domain=sites[service].domain;
    return u.protocol==="https:" && !u.username && !u.password && !u.port &&
      (u.hostname===domain || u.hostname.endsWith("."+domain) || identityHosts.has(u.hostname));
  } catch { return false }
}

function protect(win:BrowserWindow, service:Service, prefs:WebPreferences, depth=0) {
  const contents=win.webContents;
  const headline=(raw:string)=>{
    if(win.isDestroyed())return;
    let host="";
    try{host=new URL(raw).hostname}catch{ /* blank popup */ }
    win.setTitle(sites[service].name+" · "+(host||"Вход"));
  };
  win.on("page-title-updated",e=>e.preventDefault());
  contents.on("did-navigate",(_e,url)=>headline(url));
  contents.on("will-navigate",(e,url)=>{if(!allowedAccountUrl(url,service,depth>0))e.preventDefault()});
  contents.on("will-redirect",(e,url)=>{if(!allowedAccountUrl(url,service,depth>0))e.preventDefault()});
  contents.setWindowOpenHandler(({url})=>{
    if(depth>=3 || !allowedAccountUrl(url,service,true))return {action:"deny"};
    return {action:"allow",overrideBrowserWindowOptions:{
      parent:win,width:560,height:730,minWidth:380,minHeight:460,autoHideMenuBar:true,
      title:sites[service].name+" · Вход",webPreferences:prefs
    }};
  });
  contents.on("did-create-window",(child,info)=>{
    protect(child,service,prefs,depth+1);
    child.setTitle(sites[service].name+" · "+(info.url && info.url!=="about:blank"?new URL(info.url).hostname:"Вход"));
    child.show();
    child.focus();
  });
}

// After an explicit "connect" click, look only at the visible "my profile"
// link in the SoundCloud navigation. Never inspect cookies, forms or storage.
// The public permalink is a library choice, not evidence of account ownership.
export function visibleProfilePath():string|null{
  if(location.origin!=="https://soundcloud.com")return null;
  const links=document.querySelectorAll<HTMLAnchorElement>(
    "a.userNav__usernameButton, .userNav__usernameButton a, .header__userNav a[href], .userNav a[href], a.userNav__profile, .userNavMenu a[href]"
  );
  for(const a of links){
    if(!a.getClientRects().length || a.origin!==location.origin)continue;
    const match=a.pathname.match(/^\/([a-z0-9_-]{1,100})\/?$/i);
    if(match && !/^(you|discover|search|stream|charts|upload|settings|login|feed|messages|notifications|logout|pro|jobs|pages|stations|artists|people|library|terms-of-use)$/i.test(match[1]))
      return match[1];
  }
  return null;
}

function selectLibrary(win:BrowserWindow):Promise<string|null>{
  return new Promise(resolve=>{
    let busy=false,done=false;
    function finish(slug:string|null){
      if(done)return;
      done=true;
      clearInterval(timer);
      clearTimeout(deadline);
      win.removeListener("closed",closed);
      if(slug && !win.isDestroyed())win.close();
      resolve(slug);
    }
    function closed(){finish(null)}
    async function poll(){
      if(done || busy || win.isDestroyed())return;
      const c=win.webContents;
      if(c.isLoadingMainFrame() || !c.getURL().startsWith("https://soundcloud.com/"))return;
      busy=true;
      try{
        const slug:unknown=await c.executeJavaScript("("+visibleProfilePath.toString()+")()");
        if(typeof slug==="string" && /^[a-z0-9_-]{1,100}$/i.test(slug))finish(slug);
      }catch{ /* page changed during sign-in */ }
      finally{busy=false}
    }
    const timer=setInterval(()=>void poll(),1200);
    const deadline=setTimeout(closed,300000);
    win.once("closed",closed);
    void poll();
  });
}

export async function openWebAccount(mode:unknown,parent:BrowserWindow):Promise<string|null|void>{
  if(mode==="sc-browser" || mode==="sp-browser"){
    await shell.openExternal(sites[mode==="sc-browser"?"soundcloud":"spotify"].login);
    return;
  }
  const service=mode;
  if(service!=="soundcloud" && service!=="spotify")throw Error("Неизвестный сервис");
  const site=sites[service];
  const url=site.url;
  const existing=windows.get(service);
  if(existing && !existing.isDestroyed()){
    if(existing.isMinimized())existing.restore();
    existing.show();existing.focus();
    if(service==="soundcloud")return selectLibrary(existing);
    return;
  }
  const prefs:WebPreferences={
    partition:"persist:onecloud-site-"+service,sandbox:true,contextIsolation:true,
    nodeIntegration:false,webSecurity:true,webviewTag:false
  };
  const win=new BrowserWindow({
    width:1130,height:780,minWidth:620,minHeight:500,
    title:site.name+" · "+site.domain,backgroundColor:"#111111",autoHideMenuBar:true,
    webPreferences:prefs
  });
  windows.set(service,win);
  const destroy=()=>{if(!win.isDestroyed())win.destroy()};
  parent.once("closed",destroy);
  win.once("closed",()=>{parent.removeListener("closed",destroy);windows.delete(service)});
  const session=win.webContents.session;
  session.setPermissionRequestHandler((_c,_p,cb)=>cb(false));
  session.setPermissionCheckHandler(()=>false);
  protect(win,service,prefs);
  try{await win.loadURL(url);if(service==="soundcloud" && !win.isDestroyed())return selectLibrary(win)}
  catch(err){
    if(win.isDestroyed() || (err as {code?:string}).code==="ERR_ABORTED")return;
    destroy();
    throw Error("Сайт не открылся. Попробуйте войти в обычном браузере.");
  }
}

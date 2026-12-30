import { BrowserWindow, shell } from "electron";

const sites={
  soundcloud:{name:"SoundCloud",domain:"soundcloud.com",url:"https://soundcloud.com/you/library",login:"https://soundcloud.com/login"},
  spotify:{name:"Spotify",domain:"spotify.com",url:"https://open.spotify.com/collection/playlists",login:"https://accounts.spotify.com/login"}
} as const;
type Service=keyof typeof sites;
const windows=new Map<Service,BrowserWindow>();

// Persistent browser profiles are owned by Chromium. No preload, script injection,
// cookie inspection or sharing of browser credentials with the native player.
export async function openWebAccount(mode:unknown,parent:BrowserWindow):Promise<void>{
  if(mode==="sc-browser" || mode==="sp-browser"){
    await shell.openExternal(sites[mode==="sc-browser"?"soundcloud":"spotify"].login);
    return;
  }
  if(mode!=="soundcloud" && mode!=="spotify")throw Error("Неизвестный сервис");
  const existing=windows.get(mode);
  if(existing && !existing.isDestroyed()){
    if(existing.isMinimized())existing.restore();
    existing.show();existing.focus();return;
  }
  const site=sites[mode];
  const win=new BrowserWindow({
    width:1130,height:780,minWidth:620,minHeight:500,
    title:site.name+" · "+site.domain,backgroundColor:"#111111",autoHideMenuBar:true,
    webPreferences:{
      partition:"persist:onecloud-site-"+mode,sandbox:true,contextIsolation:true,
      nodeIntegration:false,webSecurity:true,webviewTag:false
    }
  });
  windows.set(mode,win);
  const destroy=()=>{if(!win.isDestroyed())win.destroy()};
  parent.once("closed",destroy);
  win.once("closed",()=>{parent.removeListener("closed",destroy);windows.delete(mode)});
  const contents=win.webContents;
  contents.session.setPermissionRequestHandler((_c,_p,cb)=>cb(false));
  contents.session.setPermissionCheckHandler(()=>false);
  function allowed(raw:string){
    try{
      const u=new URL(raw);
      return u.protocol==="https:" && !u.username && !u.password && !u.port &&
        (u.hostname===site.domain || u.hostname.endsWith("."+site.domain));
    }catch{return false}
  }
  contents.setWindowOpenHandler(({url})=>{
    if(allowed(url))return {action:"allow",overrideBrowserWindowOptions:{
      webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,partition:"persist:onecloud-site-"+mode}
    }};
    return {action:"deny"};
  });
  contents.on("will-navigate",(e,url)=>{if(!allowed(url))e.preventDefault()});
  contents.on("will-redirect",(e,url)=>{if(!allowed(url))e.preventDefault()});
  win.on("page-title-updated",e=>e.preventDefault());
  try{await win.loadURL(site.url)}
  catch(err){
    if(win.isDestroyed() || (err as {code?:string}).code==="ERR_ABORTED")return;
    destroy();
    throw Error("Сайт не открылся. Попробуйте войти в обычном браузере.");
  }
}

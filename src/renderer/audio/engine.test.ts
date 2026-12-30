import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import type { ScTrack, StreamInfo } from "../../shared/types";
import type { EnginePatch } from "./engine";

const getStream=vi.hoisted(()=>vi.fn());
vi.mock("../api",()=>({api:()=>({getStream})}));

let audio: AudioStub;
class AudioStub extends EventTarget{
  src:string="";
  currentTime=0;
  duration=100;
  paused=true;
  error:Error|null=null;
  ended=false;
  readyState=0;
  constructor(){super();audio=this}
  play=vi.fn(async()=>{this.paused=false;this.dispatchEvent(new Event("playing"))});
  pause(){this.paused=true;this.dispatchEvent(new Event("pause"))}
  removeAttribute(key:string){if(key==="src")this.src=""}
  hasAttribute(key:string){return key==="src" && Boolean(this.src)}
  load(){this.readyState=0; this.currentTime=0;this.error=null}
}
const song=(id:number)=>({id,title:"Test",user:{id:1,username:"QA"},duration:100000} as ScTrack);
function stream(id:number): StreamInfo{return {url:"test://"+id,protocol:"progressive",track:song(id)}}
const hooks={onState:vi.fn(),onError:vi.fn(),onCommand:vi.fn(),onEnded:vi.fn()};
function request(){
  let finish!:(data:StreamInfo)=>void;
  const pending=new Promise<StreamInfo>(resolve=>{finish=resolve});
  getStream.mockReturnValueOnce(pending);
  return finish;
}
let engine:(typeof import("./engine"))["engine"];
beforeEach(async()=>{
  vi.resetModules();
  vi.clearAllMocks();
  getStream.mockReset().mockImplementation(async(id:number)=>stream(id));
  vi.stubGlobal("Audio",AudioStub);
  vi.stubGlobal("navigator",{});
  engine=(await import("./engine")).engine;
  engine.setHandlers(hooks);
});
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers()});

describe("аудиодвижок",()=>{
  it("переход во время предзагрузки использует один запрос",async()=>{
    const done=request();
    engine.prefetch(song(2));
    const playing=engine.play(song(2));
    done(stream(2));await playing;
    expect(getStream).toHaveBeenCalledTimes(1);
    expect(audio.src).toBe("test://2");
    expect(audio.paused).toBe(false);
  });
  it("истёкший адрес потока запрашивается повторно",async()=>{
    vi.useFakeTimers();
    engine.prefetch(song(2));
    await vi.advanceTimersByTimeAsync(181000);
    await engine.play(song(2));
    expect(getStream).toHaveBeenCalledTimes(2);
  });
  it("после смены аккаунта не подставляет предыдущие ссылки",async()=>{
    const done=request();
    engine.prefetch(song(2));engine.clearPrefetch();
    done(stream(3));await Promise.resolve();
    await engine.play(song(2));
    expect(audio.src).toBe("test://2");
  });
  it("поздняя загрузка первой песни не прерывает вторую",async()=>{
    const done=request();
    const old=engine.play(song(1));
    await engine.play(song(2));
    done(stream(1));await old;
    expect(audio.play).toHaveBeenCalledOnce();
    expect(engine.id).toBe(2);
    expect(audio.src).toBe("test://2");
  });
  it("пауза до загрузки не отменяется событиями ожидания и старта",async()=>{
    const done=request();
    const loading=engine.play(song(1));
    engine.pause();
    hooks.onState.mockClear();
    done(stream(1));await loading;
    audio.dispatchEvent(new Event("waiting"));
    audio.dispatchEvent(new Event("playing"));
    expect(hooks.onState).not.toHaveBeenCalled();
    expect(audio.play).not.toHaveBeenCalled();
    engine.resume();
    expect(audio.play).toHaveBeenCalledOnce();
  });
  it("ошибка отложенного потока не включает следующую песню на паузе",async()=>{
    await engine.play(song(3));
    engine.pause();
    audio.error=new Error("offline");audio.dispatchEvent(new Event("error"));
    expect(hooks.onError).not.toHaveBeenCalled();
    expect(hooks.onEnded).not.toHaveBeenCalled();
    expect(engine.id).toBe(0);
  });
  it("применяет перемотку во время перехода только к новому источнику",async()=>{
    await engine.play(song(1));
    audio.readyState=1;
    const done=request();
    const loading=engine.play(song(2));
    expect(audio.src).toBe("");
    engine.seek(63);
    done(stream(2));await loading;
    audio.readyState=1;
    audio.dispatchEvent(new Event("loadedmetadata"));
    expect(audio.currentTime).toBe(63);
    expect(hooks.onState).toHaveBeenCalledWith({position:63} satisfies EnginePatch);
  });
  it("при остановке сбрасывает очередь событий старого трека",async()=>{
    const done=request();
    const loading=engine.play(song(4));
    engine.stop(); done(stream(4)); await loading;
    expect(audio.play).not.toHaveBeenCalled();
    expect(engine.currentStream).toBeNull();
    expect(engine.id).toBe(0);
  });
});

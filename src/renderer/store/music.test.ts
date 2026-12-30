import { beforeEach, describe, expect, it, vi } from "vitest";
import { createStore } from "zustand";
import type { AppStore } from "./types";
import { navSlice } from "./slices/nav";
import { searchSlice } from "./slices/search";
import { shellSlice } from "./slices/shell";
import { lyricsSlice } from "./slices/lyrics";
import { playerSlice } from "./slices/player";
import { librarySlice } from "./slices/library";
import { DEFAULT_UI, type ScTrack, type ScPlaylist } from "../../shared/types";

const io=vi.hoisted(()=>({
  libraryProfile:vi.fn(),publicLikes:vi.fn(),publicPlaylists:vi.fn(),
  resolve:vi.fn(),login:vi.fn(),getRelated:vi.fn(),getPlaylist:vi.fn(),saveCollection:vi.fn(async()=>undefined),setLike:vi.fn(),getLikes:vi.fn(),
  switchTo:vi.fn(),fadeOutAndStop:vi.fn(),toast:vi.fn(),seek:vi.fn(),resume:vi.fn(),stop:vi.fn()
}));
vi.mock("../lib/autoTiming",()=>({maybeAutoTiming:vi.fn()}));
vi.mock("../lib/palette",()=>({DEFAULT_PALETTE:{}}));
vi.mock("../api",()=>({api:()=>io}));
vi.mock("../audio/engine",()=>({engine:{clearPrefetch:vi.fn(),canAutoNext:()=>true,seek:io.seek,resume:io.resume,stop:io.stop,pause:vi.fn()}}));
vi.mock("./helpers",()=>({switchTo:io.switchTo,fadeOutAndStop:io.fadeOutAndStop,persistSettings:vi.fn(),consumePendingResume:()=>0,schedulePrefetch:vi.fn(),isStubTrack:()=>false}));

const user={id:1,username:"Юзер",permalink_url:"https://soundcloud.com/test",avatar_url:null};
const song=(id:number):ScTrack=>({id,urn:"soundcloud:tracks:"+id,user,title:"Test "+id,permalink_url:user.permalink_url+"/"+id,artwork_url:null,duration:184000});
function deferred<T>() {
  let resolve!:(v:T)=>void;
  const promise=new Promise<T>(done=>{resolve=done});
  return {promise,resolve};
}
const queue=[song(1),song(2),song(3)];
const build=()=>createStore<AppStore>()((...a)=>({
  ...playerSlice(...a),...librarySlice(...a),...navSlice(...a),...searchSlice(...a),...shellSlice(...a),...lyricsSlice(...a),
  queue,current:queue[2],index:2,related:[],relatedFor:null,playing:true,ui:{...DEFAULT_UI},toast:io.toast,
}));
let store=build();
const state=()=>store.getState();
beforeEach(()=>{
  vi.clearAllMocks();
  store=build();
  io.getRelated.mockResolvedValue([song(3),song(4),song(4),song(5)]);
  io.switchTo.mockImplementation((current:ScTrack,index:number,queue:ScTrack[])=>store.setState({current,index,queue,playing:true}));
});
describe("навигация по плейлистам",()=>{
  const list:ScPlaylist={...song(21),track_count:3,tracks:queue};
  it("оставляет ссылку для повтора после ошибки и открывает плейлист без повторного запроса",async()=>{
    const input="https://soundcloud.com/demo/sets/list?si=copy";
    io.resolve.mockRejectedValueOnce(Error("fetch failed")).mockResolvedValueOnce({type:"playlist",playlist:list});
    state().setQuery(input);
    await state().handleLink();
    expect(state().query).toBe(input);
    expect(state().searchError).toContain("интернет");
    await state().runSearch();
    expect(state().openPlaylist).toMatchObject(list);
    expect(state().query).toBe("");
    expect(io.getPlaylist).not.toHaveBeenCalled();
    expect(state().searching).toBe(false);
  });
  it("отличает обрыв сети от пустого плейлиста и позволяет повторить",async()=>{
    io.getPlaylist.mockRejectedValueOnce(Error("fetch failed")).mockResolvedValueOnce(list);
    const load=state().openPlaylistPage(list);
    expect(state().playlistLoading).toBe(true);
    await load;
    expect(state().playlistError).toContain("интернет");
    await state().openPlaylistPage(list);
    expect(state().playlistError).toBeNull();
    expect(state().playlistLoading).toBe(false);
    expect(state().backStack).toHaveLength(1);
  });
  it("новый ответ при возврате важнее устаревшего",async()=>{
    const first=deferred<ScPlaylist>();
    io.getPlaylist.mockReturnValueOnce(first.promise).mockResolvedValueOnce({...list,title:"новый"});
    const load=state().openPlaylistPage(list);
    state().goBack();
    state().goForward();
    await Promise.resolve();
    first.resolve(list);await load;
    expect(state().openPlaylist?.title).toBe("новый");
    expect(state().backStack).toHaveLength(1);
  });
});
describe("переход после плейлиста",()=>{
  it("добавляет уникальные рекомендации и сразу переходит к первой",async()=>{
    state().handleEnd(true);
    await Promise.resolve();
    expect(io.getRelated).toHaveBeenCalledWith(3);
    expect(state().queue.map(s=>s.id)).toEqual([1,2,3,4,5]);
    expect(state().index).toBe(3);
    expect(state().current?.id).toBe(4);
  });
  it("использует уже загруженные похожие треки",async()=>{
    store.setState({relatedFor:3,related:[song(8)]});
    state().next();
    expect(io.getRelated).not.toHaveBeenCalled();
    expect(state().current?.id).toBe(8);
  });
  it("не повторяет исходную очередь, когда все рекомендации знакомы",async()=>{
    io.getRelated.mockResolvedValueOnce([song(1)]).mockResolvedValueOnce([]);
    state().handleEnd(true);
    await Promise.resolve();await Promise.resolve();
    expect(io.getRelated).toHaveBeenCalledTimes(2);
    expect(io.switchTo).not.toHaveBeenCalled();
    expect(state().playing).toBe(false);
  });
  it("повтор трека и повтор списка приоритетнее радио",()=>{
    state().setRepeat("one");state().handleEnd(true);
    expect(io.seek).toHaveBeenCalledWith(0);
    expect(io.resume).toHaveBeenCalledOnce();
    state().setRepeat("all");state().handleEnd(true);
    expect(state().current?.id).toBe(1);
    expect(io.getRelated).not.toHaveBeenCalled();
  });
  it("таймер сна и выключенная настройка не запускают радио",()=>{
    store.setState({sleepMode:"end"});
    state().handleEnd(true);
    expect(io.fadeOutAndStop).toHaveBeenCalled();
    store.setState({sleepMode:"off",ui:{...state().ui,autoplayRelated:false}});
    state().handleEnd(true);
    expect(io.getRelated).not.toHaveBeenCalled();
    expect(state().playing).toBe(false);
  });
  it("не запускает рекомендации после ошибки источника",()=>{
    state().handleEnd(false);
    expect(io.getRelated).not.toHaveBeenCalled();
    expect(io.switchTo).not.toHaveBeenCalled();
  });
  it("поздний ответ не заменяет выбранную пользователем песню",async()=>{
    const pending=deferred<ScTrack[]>();
    io.getRelated.mockReturnValueOnce(pending.promise);
    state().handleEnd(true);
    state().playTracks([song(20)],0);
    pending.resolve([song(50)]);
    await pending.promise;
    expect(state().current?.id).toBe(20);
    expect(state().queue).toHaveLength(1);
  });
  it("сохраняет повторы разных позиций при удалении из очереди",()=>{
    const duplicates=[song(3),song(4),song(3)];
    store.setState({queue:duplicates,current:duplicates[2],index:2});
    state().removeFromQueue(3,0);
    expect(state().index).toBe(1);
    expect(state().queue.map(s=>s.id)).toEqual([4,3]);
  });
});

describe("медиатека",()=>{
  it("объединяет лайки без дублей и не изменяет публичный аккаунт",async()=>{
    store.setState({guestLikes:[song(10)]});
    io.libraryProfile.mockResolvedValueOnce(user);
    io.publicLikes.mockResolvedValue({collection:[song(9),song(10)],next:null});
    io.publicPlaylists.mockResolvedValue({own:[],liked:[],incomplete:false});
    await state().attachLibrary("demo");
    expect(state().likes.map(t=>t.id)).toEqual([10,9]);
    expect(state().profile).toBeNull();
    await state().toggleLike(song(9));
    await state().loadLikes();
    expect(state().likes.map(t=>t.id)).toEqual([10]);
    expect(io.setLike).not.toHaveBeenCalled();
    state().detachLibrary();
    expect(state().librarySource).toBeNull();
    expect(state().likes.map(t=>t.id)).toEqual([10]);
  });
  it("отбрасывает ответы после отключения профиля",async()=>{
    const slow=deferred<{collection:ScTrack[],next:null}>();
    io.libraryProfile.mockResolvedValueOnce(user);
    io.publicLikes.mockReturnValueOnce(slow.promise);
    io.publicPlaylists.mockResolvedValueOnce({own:[],liked:[],incomplete:false});
    await state().attachLibrary("demo");
    state().detachLibrary();
    slow.resolve({collection:[song(42)],next:null});
    await slow.promise;
    expect(state().likes).toHaveLength(0);
    expect(state().likesLoading).toBe(false);
  });
  it("хранит гостевые лайки отдельно от аккаунта",async()=>{
    await state().toggleLike(song(4));
    expect(io.setLike).not.toHaveBeenCalled();
    expect(io.saveCollection).toHaveBeenCalled();
    store.setState({profile:user,likes:[song(19)]});
    state().useGuestLibrary();
    expect(state().likes[0].id).toBe(4);
    expect(state().likedIds[4]).toBe(true);
  });
  it("не отправляет повторный лайк до ответа сервера",async()=>{
    store.setState({profile:user});
    const req=deferred<boolean>();
    io.setLike.mockReturnValueOnce(req.promise);
    const first=state().toggleLike(song(7));
    await state().toggleLike(song(7));
    expect(io.setLike).toHaveBeenCalledTimes(1);
    req.resolve(true);
    await first;
    expect(state().likedIds[7]).toBe(true);
  });
  it("откатывает только свой лайк при ошибке",async()=>{
    store.setState({profile:user});
    io.setLike.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(true);
    await Promise.all([state().toggleLike(song(7)),state().toggleLike(song(8))]);
    expect(state().likes.map(s=>s.id)).toEqual([8]);
    expect(state().likedIds[7]).toBeFalsy();
  });
  it("загрузка следующей страницы объединяет лайки без дублей",async()=>{
    store.setState({profile:user,likes:[song(1)],likesNext:"next",likedIds:{1:true}});
    io.getLikes.mockResolvedValueOnce({collection:[song(1),song(8)],next:null});
    await state().loadMoreLikes();
    expect(state().likes.map(s=>s.id)).toEqual([1,8]);
    expect(state().likedIds[8]).toBe(true);
  });
  it("устаревший ответ синхронизации не отменяет действие пользователя",async()=>{
    const req=deferred<{collection:ScTrack[];next:null}>();
    store.setState({profile:user});
    io.getLikes.mockReturnValueOnce(req.promise);
    const sync=state().loadLikes();
    io.setLike.mockResolvedValueOnce(true);
    await state().toggleLike(song(21));
    req.resolve({collection:[song(9)],next:null});await sync;
    expect(state().likes.map(s=>s.id)).toEqual([21,9]);
  });
  it("не возвращает снятый лайк при одновременной синхронизации", async()=>{
    const req=deferred<{collection:ScTrack[];next:null}>();
    store.setState({profile:user,likes:[song(5)],likedIds:{5:true}});
    io.getLikes.mockReturnValueOnce(req.promise);
    const sync=state().loadLikes();
    io.setLike.mockResolvedValueOnce(true);
    await state().toggleLike(song(5));
    req.resolve({collection:[song(5),song(7)],next:null});await sync;
    expect(state().likes.map(s=>s.id)).toEqual([7]);
  });
  it("отмена повторного входа не сбрасывает аккаунт и лайки",async()=>{
    store.setState({profile:user,likes:[song(2)],likedIds:{2:true}});
    io.login.mockResolvedValueOnce(null);
    expect(await state().connectService("soundcloud")).toBe(false);
    expect(state().profile).toBe(user);
    expect(state().likedIds[2]).toBe(true);
  });
  it("запоздалый ответ на лайк не меняет гостевую библиотеку",async()=>{
    store.setState({profile:user,guestLikes:[song(2)]});
    const req=deferred<boolean>();
    io.setLike.mockReturnValueOnce(req.promise);
    const liking=state().toggleLike(song(4));
    state().useGuestLibrary();
    await state().toggleLike(song(4));
    req.resolve(true);await liking;
    expect(state().likes.map(s=>s.id)).toEqual([4,2]);
    expect(io.toast).not.toHaveBeenCalledWith("Добавлено в лайки SoundCloud","success");
  });
  it("закладка плейлиста хранит только метаданные и берёт свежие треки при открытии",async()=>{
    state().toggleSavedPlaylist({...song(99),tracks:queue,track_count:queue.length});
    expect(state().savedPlaylists[0].tracks).toHaveLength(0);
    io.getPlaylist.mockResolvedValueOnce({tracks:[song(15)]});
    await state().playPlaylist(state().savedPlaylists[0]);
    expect(io.getPlaylist).toHaveBeenCalledWith(99);
    expect(state().current?.id).toBe(15);
  });
  it("вторая закладка рядом с существующей отменяет сохранение",()=>{
    store.setState({position:34.5});
    state().toggleMoment();expect(state().moments[0].time).toBe(34);
    store.setState({position:36});
    state().toggleMoment();expect(state().moments).toEqual([]);
  });
});

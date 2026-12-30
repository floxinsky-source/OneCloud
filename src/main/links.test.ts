import { afterEach, describe, expect, it, vi } from "vitest";
import { soundcloudLink } from "../shared/soundcloudLink";
import { resolve,getPlaylist,libraryProfile,publicLikes,publicPlaylists } from "./soundcloud";
import { allowedAccountUrl } from "./webAccount";
vi.mock("electron",()=>({}));
vi.mock("./token",()=>({readProfile:()=>null}));
vi.mock("./store",()=>({readJson:()=>({clientId:"fixture"}),writeJson:()=>{}}));
afterEach(()=>vi.unstubAllGlobals());

const page="https://soundcloud.com/example/sets/plejlist";
const shared=page+"?si=abc&utm_source=clipboard&utm_medium=text&utm_campaign=social_sharing";
const track={id:10,title:"Demo",permalink_url:"https://soundcloud.com/demo/test",user:{id:7}};
const list={id:21,kind:"playlist",title:"Пример",track_count:1,tracks:[track]};
describe("Shared links without login",()=>{
  it.each([shared,"["+shared+"]("+shared+")","Слушай "+shared,"m.soundcloud.com/example/sets/plejlist","http://www.soundcloud.com/example/sets/plejlist#t=2"])("normalizes %s",raw=>{
    expect(soundcloudLink(raw).href).toBe(page);
  });
  it("resolves a public playlist with a single request",async()=>{
    const req=vi.fn().mockResolvedValue(Response.json(list));
    vi.stubGlobal("fetch",req);
    expect(await resolve(shared)).toMatchObject({type:"playlist",playlist:{id:21,tracks:[{title:"Demo"}]}});
    expect(new URL(req.mock.calls[0][0]).searchParams.get("url")).toBe(page);
    expect(req).toHaveBeenCalledOnce();
  });
  it("reopens saved playlists by id and hydrates stubs without changing order",async()=>{
    const req=vi.fn().mockResolvedValueOnce(Response.json({...list,tracks:[{id:10},{id:12}],track_count:2}))
      .mockResolvedValueOnce(Response.json([{...track,id:12},track]));
    vi.stubGlobal("fetch",req);
    const p=await getPlaylist(21);
    expect(p.tracks?.map(t=>t.id)).toEqual([10,12]);
    expect(p.tracks?.[0].title).toBe("Demo");
  });
  it("expands short shares before guest lookup",async()=>{
    const req=vi.fn().mockResolvedValueOnce(Response.redirect(shared)).mockResolvedValueOnce(Response.json(list));
    vi.stubGlobal("fetch",req);
    expect((await resolve("https://on.soundcloud.com/link")).type).toBe("playlist");
    expect(new URL(req.mock.calls[1][0]).searchParams.get("url")).toBe(page);
  });
  it("does not follow unrelated redirects",async()=>{
    const req=vi.fn().mockResolvedValueOnce(Response.redirect("https://example.org/demo"));
    vi.stubGlobal("fetch",req);
    await expect(resolve("https://on.soundcloud.com/link")).rejects.toThrow();
    expect(req).toHaveBeenCalledOnce();
  });
  it("recognises tracks by URN",async()=>{
    vi.stubGlobal("fetch",vi.fn().mockResolvedValueOnce(Response.json({...track,urn:"soundcloud:tracks:10"})));
    expect(await resolve(track.permalink_url)).toMatchObject({type:"track",track:{id:10}});
  });
});
describe("Public library",()=>{
  it.each(["@demo","https://soundcloud.com/demo/likes?si=share","https://m.soundcloud.com/demo/sets"])("resolves a single public profile from %s",async address=>{
    const req=vi.fn().mockResolvedValueOnce(Response.json({id:13,kind:"user",username:"Demo"}));
    vi.stubGlobal("fetch",req);
    expect(await libraryProfile(address)).toMatchObject({id:13});
    expect(new URL(req.mock.calls[0][0]).searchParams.get("url")).toBe("https://soundcloud.com/demo");
  });
  it("does not treat private library routes or playlist paths as usernames",async()=>{
    await expect(libraryProfile("https://soundcloud.com/you/likes")).rejects.toThrow();
    await expect(libraryProfile(page)).rejects.toThrow();
  });
  it("only accepts likes cursors from the requested profile",async()=>{
    const req=vi.fn().mockResolvedValueOnce(Response.json({collection:[{track}],next_href:"https://api-v2.soundcloud.com/users/7/track_likes?offset=2&client_id=example"}));
    vi.stubGlobal("fetch",req);
    const result=await publicLikes(7);
    expect(result.collection[0].id).toBe(10);
    expect(result.next).not.toContain("client_id");
    await expect(publicLikes(8,result.next)).rejects.toThrow();
    await expect(publicLikes(7,"https://example.org/users/7/track_likes")).rejects.toThrow();
    expect(req).toHaveBeenCalledOnce();
  });
  it("collects owned and liked lists, follows pages and drops duplicates",async()=>{
    const req=vi.fn(async(url:string)=>{
      const u=new URL(url);
      if(u.pathname.endsWith("playlist_likes"))return Response.json({collection:[{playlist:list},{playlist:{...list,id:32}}]});
      if(u.searchParams.get("offset"))return Response.json({collection:[{...list,id:31}]});
      return Response.json({collection:[list],next_href:"https://api-v2.soundcloud.com/users/7/playlists?offset=1"});
    });
    vi.stubGlobal("fetch",req);
    const result=await publicPlaylists(7);
    expect(result.own.map(p=>p.id)).toEqual([21,31]);
    expect(result.liked.map(p=>p.id)).toEqual([32]);
    expect(result.incomplete).toBe(false);
  });
});
describe("Website sign-in",()=>{
  it.each(["about:blank","","https://accounts.google.com/","https://appleid.apple.com/","https://www.facebook.com/"])("permits authentication popup %s",url=>{
    expect(allowedAccountUrl(url,"soundcloud",true)).toBe(true);
    expect(allowedAccountUrl(url,"spotify",true)).toBe(true);
  });
  it.each(["javascript:alert(1)","file:///a","http://accounts.google.com","https://soundcloud.com.evil.org","https://a@accounts.google.com","https://appleid.apple.com:9090","https://example.net"])("rejects %s",url=>{
    expect(allowedAccountUrl(url,"soundcloud",true)).toBe(false);
  });
});

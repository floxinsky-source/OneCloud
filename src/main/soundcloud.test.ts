import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionTokens } from "./token";
import { resolve, getPlaylist, getUser, getUserTracks, getUserPlaylists, hydrateTracksByIds, addToPlaylist, createPlaylist, getHistory, getLikes, getMyPlaylists, getRelated, getStream, mapTrack, removeFromPlaylist, setLike } from "./soundcloud";
import { accountRequest, AuthError, invalidateSession } from "./oauth";
import { cancelLogin, handleAuthUrl, login, restoreSession } from "./auth";

const h = vi.hoisted(() => ({
  session: null as SessionTokens | null,
  open: vi.fn(async (_url: string) => undefined),
  clear: vi.fn(),
  request: vi.fn<typeof fetch>(),
}));
vi.mock("electron", () => ({ shell: { openExternal: h.open } }));
vi.mock("./token", () => ({
  readSession: async () => h.session,
  clientConfig: async () => ({ clientId: "demo", clientSecret: "client-test" }),
  saveSession: async (tokens: SessionTokens, _profile: unknown, valid: () => boolean) => {
    if (!valid()) throw Error("cancelled");
    h.session = tokens;
  },
  clearAuth: () => { h.session = null; h.clear(); },
  readProfile: () => h.session && ({ id: 1, username: "test" }),
}));

const reply = (body: unknown, status = 200) => new Response(body === null ? null : JSON.stringify(body), { status });
const grant = { access_token: "second", refresh_token: "rotate", expires_in: 3600 };
const raw = { id: 10, user: { urn: "soundcloud:users:1" }, track_count: 2, tracks: [{ id: 2 }, { urn: "soundcloud:tracks:3" }] };
const payload = (i: number) => JSON.parse(String(h.request.mock.calls[i][1]?.body));
beforeEach(() => {
  h.session = { access: "first", refresh: "refresh", clientId: "demo", expiresAt: Date.now() + 3600000 };
  h.request.mockReset();
  h.clear.mockReset();
  h.open.mockClear();
  vi.stubGlobal("fetch", h.request);
});
afterEach(() => { cancelLogin(); vi.unstubAllGlobals(); });

describe("SoundCloud OAuth", () => {
  it("opens only the official browser consent page and validates state before exchange", async () => {
    h.session = null;
    const result = login();
    await vi.waitFor(() => expect(h.open).toHaveBeenCalledOnce());
    const url = new URL(h.open.mock.calls[0][0]);
    expect(url.origin).toBe("https://secure.soundcloud.com");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("code_challenge")).toHaveLength(43);
    expect(url.href).not.toContain("client-test");
    const callback = url.searchParams.get("redirect_uri") + "?code=demo&state=";
    await handleAuthUrl(callback + "wrong");
    expect(h.request).not.toHaveBeenCalled();
    h.request.mockResolvedValueOnce(reply(grant)).mockResolvedValueOnce(reply({ urn: "soundcloud:users:1", username: "test" }));
    await handleAuthUrl(callback + url.searchParams.get("state"));
    await handleAuthUrl(callback + url.searchParams.get("state"));
    expect(h.request).toHaveBeenCalledTimes(2);
    expect(String(h.request.mock.calls[0][1]?.body)).toContain("code_verifier=");
    expect(await result).toMatchObject({ id: 1, username: "test" });
    expect(h.session).toMatchObject({ refresh: "rotate" });
  });
  it("cancels pending login without signing out", async () => {
    const result = login();
    await vi.waitFor(() => expect(h.open).toHaveBeenCalledOnce());
    cancelLogin();
    expect(await result).toBeNull();
    expect(h.session?.access).toBe("first");
  });
  it("does not let a late refresh overwrite a new browser login", async () => {
    h.session!.expiresAt = 0;
    let resume!:(response:Response)=>void;
    const wait=new Promise<Response>(done=>{resume=done});
    h.request.mockReturnValueOnce(wait);
    const old=accountRequest("me").catch(()=>null);
    await vi.waitFor(()=>expect(h.request).toHaveBeenCalledOnce());
    const result=login();
    await vi.waitFor(()=>expect(h.open).toHaveBeenCalledOnce());
    const url = new URL(h.open.mock.calls[0][0]);
    h.request.mockResolvedValueOnce(reply(grant)).mockResolvedValueOnce(reply({id:2,username:"new"}));
    await handleAuthUrl(url.searchParams.get("redirect_uri")+"?code=login&state="+url.searchParams.get("state"));
    expect((await result)?.id).toBe(2);
    resume(reply({...grant,refresh_token:"old",access_token:"stale"}));
    expect(await old).toBeNull();
    expect(h.session?.access).toBe("second");
    expect(h.clear).not.toHaveBeenCalled();
  });
  it("refreshes once for simultaneous requests", async () => {
    h.session!.expiresAt = 0;
    h.request.mockResolvedValueOnce(reply(grant)).mockImplementation(async () => reply({ id: 1 }));
    await Promise.all([accountRequest("me"), accountRequest("me"), accountRequest("me")]);
    expect(h.request.mock.calls.filter(([url]) => String(url).endsWith("/oauth/token"))).toHaveLength(1);
    expect(h.session?.refresh).toBe("rotate");
    expect(h.request.mock.calls.at(-1)?.[1]?.headers).toMatchObject({ Authorization: "OAuth second" });
  });
  it("retries a 401 once with a fresh grant", async () => {
    h.request.mockResolvedValueOnce(reply({},401)).mockResolvedValueOnce(reply(grant)).mockResolvedValueOnce(reply(null,204));
    await setLike(77, true);
    expect(h.request).toHaveBeenCalledTimes(3);
    expect(h.request.mock.calls[2][1]?.headers).toMatchObject({ Authorization: "OAuth second" });
  });
  it("does not loop on a second 401", async () => {
    h.request.mockResolvedValueOnce(reply({},401)).mockResolvedValueOnce(reply(grant)).mockResolvedValueOnce(reply({},401));
    await expect(setLike(77,true)).rejects.toThrow(AuthError);
    expect(h.request).toHaveBeenCalledTimes(3);
  });
  it.each([403,429,502])("keeps the cached profile on HTTP %s", async status => {
    h.request.mockResolvedValueOnce(reply({},status));
    expect(await restoreSession()).toMatchObject({ id: 1 });
    expect(h.clear).not.toHaveBeenCalled();
  });
  it("keeps saved access during an outage", async () => {
    h.request.mockRejectedValueOnce(Error("offline"));
    expect(await restoreSession()).toMatchObject({ id: 1 });
    expect(h.clear).not.toHaveBeenCalled();
  });
  it("clears only a definitively revoked grant", async () => {
    h.session!.expiresAt = 0;
    h.request.mockResolvedValueOnce(reply({ error: "invalid_grant" },400));
    expect(await restoreSession()).toBeNull();
    expect(h.clear).toHaveBeenCalledOnce();
  });
  it("prevents a late refresh from restoring a logged-out account", async () => {
    h.session!.expiresAt = 0;
    h.request.mockImplementationOnce(async () => { invalidateSession(); return reply(grant); });
    await expect(accountRequest("me")).rejects.toThrow();
    expect(h.session).toBeNull();
  });
});

describe("Account API", () => {
  it("resolves a short playlist URL on the official API after a redirect", async()=>{
    h.request.mockResolvedValueOnce(new Response(null,{status:302,headers:{location:"https://api.soundcloud.com/playlists/soundcloud:playlists:10"}}))
      .mockResolvedValueOnce(reply({...raw,kind:"playlist",track_count:0,tracks:[]}));
    const data=await resolve("https://on.soundcloud.com/demo");
    expect(data).toMatchObject({type:"playlist",playlist:{id:10}});
    expect(h.request).toHaveBeenCalledTimes(2);
  });
  it("never forwards access to a different origin or non-content path",async()=>{
    for(const location of ["https://example.org/tracks/3","https://api.soundcloud.com/me"]){
      h.request.mockResolvedValueOnce(new Response(null,{status:302,headers:{location}}));
      await expect(resolve("https://soundcloud.com/demo")).rejects.toThrow();
    }
    expect(h.request).toHaveBeenCalledTimes(2);
  });
  it("supports URNs for artist pages, hydration and history",async()=>{
    h.request.mockResolvedValueOnce(reply({urn:"soundcloud:users:8",username:"demo"}))
      .mockResolvedValueOnce(reply({collection:[{urn:"soundcloud:tracks:456"}]}))
      .mockResolvedValueOnce(reply([{urn:"soundcloud:playlists:29",user_urn:"soundcloud:users:8"}]))
      .mockResolvedValueOnce(reply({collection:[{urn:"soundcloud:tracks:456",title:"demo"}]}))
      .mockResolvedValueOnce(reply({collection:[]}));
    expect((await getUser(8)).id).toBe(8);
    expect((await getUserTracks(8))[0].id).toBe(456);
    expect((await getUserPlaylists(8))[0].user.id).toBe(8);
    expect((await hydrateTracksByIds([456]))[0].title).toBe("demo");
    await getHistory();
    expect(h.request.mock.calls.at(-1)?.[0]).toBe("https://api.soundcloud.com/me/recently-played/tracks");
  });
  it.each([[true, "POST"], [false, "DELETE"]] as const)("sets liked = %s via %s without tokens in URLs", async (liked, method) => {
    h.request.mockResolvedValueOnce(reply(null,204));
    await setLike(45, liked);
    expect(h.request).toHaveBeenCalledWith("https://api.soundcloud.com/likes/tracks/soundcloud:tracks:45",
      expect.objectContaining({ method, headers: expect.objectContaining({ Authorization: "OAuth first" }) }));
  });
  it("does not mistake a forbidden action for a logout", async () => {
    h.request.mockResolvedValueOnce(reply({},403));
    await expect(setLike(45, true)).rejects.toThrow(/права/);
    expect(h.request).toHaveBeenCalledTimes(1);
    expect(h.clear).not.toHaveBeenCalled();
  });
  it("handles bare tracks and like wrappers with URNs", async () => {
    h.request.mockResolvedValueOnce(reply({ collection: [{ urn: "soundcloud:tracks:4294967297" }, { track: { id: 6 } }] }));
    expect((await getLikes()).collection.map(t => t.id)).toEqual([4294967297,6]);
  });
  it("only accepts likes pagination on the service origin", async () => {
    await expect(getLikes("https://example.com/me/likes/tracks")).rejects.toThrow();
    await expect(getLikes("/me/playlists")).rejects.toThrow();
    expect(h.request).not.toHaveBeenCalled();
  });
  it("loads an additional page of playlists without hydrating every track", async () => {
    h.request.mockResolvedValueOnce(reply({ collection:[raw], next_href:"https://api.soundcloud.com/me/playlists?cursor=next" }))
      .mockResolvedValueOnce(reply([{...raw,id:33}]));
    expect((await getMyPlaylists()).map(p => p.id)).toEqual([10,33]);
  });
  it("creates private playlists by default", async () => {
    h.request.mockResolvedValueOnce(reply(raw,201));
    await createPlaylist("  Тест ");
    expect(payload(0)).toEqual({ playlist: { title:"Тест", sharing:"private", tracks:[] } });
  });
  it("sends ordered URNs without overwriting title, privacy or artwork", async () => {
    h.request.mockResolvedValueOnce(reply(raw)).mockResolvedValueOnce(reply(null,204));
    expect(await addToPlaylist(10,4)).toBe(true);
    expect(payload(1)).toEqual({ playlist: { tracks:[2,3,4].map(id=>({urn:"soundcloud:tracks:"+id})) } });
    expect(h.request.mock.calls[1][1]?.method).toBe("PUT");
  });
  it("detects a duplicate without writing", async () => {
    h.request.mockResolvedValueOnce(reply(raw));
    expect(await addToPlaylist(10,3)).toBe(false);
    expect(h.request).toHaveBeenCalledOnce();
  });
  it("removes only the selected track", async () => {
    h.request.mockResolvedValueOnce(reply(raw)).mockResolvedValueOnce(reply(null,204));
    expect(await removeFromPlaylist(10,2)).toBe(true);
    expect(payload(1)).toEqual({ playlist: { tracks:[{urn:"soundcloud:tracks:3"}] } });
  });
  it("allows listening to available tracks in an incomplete playlist", async()=>{
    const track={id:2,title:"Available",user:{id:1,username:"User"},permalink_url:"https://soundcloud.com/demo/2"};
    h.request.mockResolvedValueOnce(reply({...raw, tracks:[]})).mockResolvedValueOnce(reply({collection:[track]}));
    const list=await getPlaylist(10);
    expect(list.track_count).toBe(2);
    expect(list.tracks.map(t=>t.id)).toEqual([2]);
    expect(h.request).toHaveBeenCalledTimes(2);
  });
  it("follows an API stream redirect in main without sending credentials to a CDN",async()=>{
    const url="https://audio.example.com/fake/index.m3u8";
    h.request.mockResolvedValueOnce(reply({id:10})).mockResolvedValueOnce(reply({hls_aac_160_url:"https://api.soundcloud.com/tracks/10/streams/hls"}))
      .mockResolvedValueOnce(new Response(null,{status:302,headers:{location:url}}));
    expect(await getStream(10)).toMatchObject({url,protocol:"hls"});
    expect(h.request).toHaveBeenCalledTimes(3);
    expect(h.request.mock.calls[2][1]).toMatchObject({redirect:"manual",headers:{Authorization:"OAuth first"}});
  });
  it("labels a preview and respects blocked content",async()=>{
    const url="https://audio.example.com/fake/preview.mp3";
    h.request.mockResolvedValueOnce(reply({id:10,access:"preview"})).mockResolvedValueOnce(reply({preview_mp3_128_url:url}));
    expect(await getStream(10)).toMatchObject({url,protocol:"progressive",track:{full_track:false}});
    h.request.mockResolvedValueOnce(reply({id:10,access:"blocked"})).mockResolvedValueOnce(reply({preview_mp3_128_url:url}));
    await expect(getStream(10)).rejects.toThrow(/ограничил/);
  });
  it("rejects incomplete playlists instead of truncating them", async () => {
    h.request.mockResolvedValueOnce(reply({...raw, track_count:20})).mockResolvedValueOnce(reply(raw.tracks));
    await expect(addToPlaylist(10,4)).rejects.toThrow(/весь плейлист/);
    expect(h.request.mock.calls.every(([,opts])=>opts?.method==="GET")).toBe(true);
  });
  it("prevents overwriting unavailable tracks", async () => {
    h.request.mockResolvedValueOnce(reply({...raw, tracks:[null,{id:3}]}));
    await expect(addToPlaylist(10,4)).rejects.toThrow(/не полностью/);
  });
  it("prevents edits to a saved playlist by another user", async () => {
    h.request.mockResolvedValueOnce(reply({...raw, user:{id:2}}));
    await expect(addToPlaylist(10,4)).rejects.toThrow(/только свои/);
  });
  it("serializes edits to the same playlist", async () => {
    h.request.mockResolvedValueOnce(reply(raw)).mockResolvedValueOnce(reply(null,204))
      .mockResolvedValueOnce(reply({...raw, track_count:3, tracks:[...raw.tracks,{id:4}]})).mockResolvedValueOnce(reply(null,204));
    await Promise.all([addToPlaylist(10,4),addToPlaylist(10,5)]);
    expect(h.request.mock.calls.map(([,o])=>o?.method)).toEqual(["GET","PUT","GET","PUT"]);
    expect(payload(3).playlist.tracks).toHaveLength(4);
  });
  it("reads recent plays and excludes blocked recommendations", async () => {
    h.request.mockResolvedValueOnce(reply([{id:1}])).mockResolvedValueOnce(reply([{id:1,title:"One"},{id:2,title:"Two",access:"blocked"}]));
    expect((await getHistory())[0].id).toBe(1);
    expect((await getRelated(5)).map(t=>t.id)).toEqual([1]);
  });
  it("selects the AAC HLS stream", async () => {
    h.request.mockResolvedValueOnce(reply({id:1})).mockResolvedValueOnce(reply({hls_aac_160_url:"https://example.com/test.m3u8"}));
    expect(await getStream(1)).toMatchObject({ protocol:"hls", url:"https://example.com/test.m3u8" });
    expect(mapTrack({id:1,full_duration:80000,duration:30000}).full_track).toBe(false);
  });
});

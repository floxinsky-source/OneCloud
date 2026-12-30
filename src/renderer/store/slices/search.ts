// Слайс поиска: запрос, вкладки, результаты, вставленная ссылка SoundCloud.
import type { StateCreator } from "zustand";
import { api } from "../../api";
import { readableMessage } from "../../lib/message";
import { extractItems } from "../helpers";
import type { AppStore, SearchSlice } from "../types";

import { SC_LINK } from "../../../shared/soundcloudLink";
export { SC_LINK };
export const searchSlice: StateCreator<AppStore, [], [], SearchSlice> = (set, get) => {
  let revision=0;
  let active:number|null=null;
  let searchTimer:ReturnType<typeof setTimeout>|null=null;
  function invalidate(){
    if(searchTimer)clearTimeout(searchTimer);
    searchTimer=null;
    return ++revision;
  }
  return {
  query: "",
  searchTab: "tracks",
  results: {},
  searching: false,
  lineSearch:false,
  searchError:"",
  setLineSearch:(on)=>{
    invalidate();
    set({lineSearch:on,searching:false,searchError:""});
    if(!on && !get().results[get().searchTab])void get().runSearch();
  },

  setQuery: (q) => {
    invalidate();
    const link=SC_LINK.test(q.trim());
    set({query:q, results:{},searching:false,searchError:"",lineSearch:!link && get().lineSearch});
    if (!q.trim())return;
    if (get().page!=="search")get().setPage("search");
    if(link||get().lineSearch)return;
    set({searching:true});
    searchTimer = setTimeout(() => void get().runSearch(), 400);
  },

  setSearchTab: (tab) => {
    if(!get().lineSearch && get().searchTab===tab && active===revision)return;
    invalidate();
    set({searchTab:tab,searching:false,searchError:"",lineSearch:false});
    if (get().query.trim() && !get().results[tab]) void get().runSearch();
  },

  runSearch: async () => {
    if(get().lineSearch || active===revision)return;
    const stamp=invalidate();
    const q = get().query.trim();
    const tab = get().searchTab;
    if (!q) return;
    // вставленная ссылка SoundCloud — resolve вместо поиска
    if (SC_LINK.test(q)) {
      await get().handleLink();
      return;
    }
    active=stamp;
    set({searching:true,searchError:""});
    try{
      const r=await api().search(q, tab);
      if (stamp !== revision || get().query.trim() !== q || get().searchTab !== tab) return;
      set({ results: { ...get().results, [tab]: { items: extractItems(r), next: r.next } } });
    } catch (err) {
      if(stamp===revision)set({searchError:readableMessage((err as Error).message)});
    } finally {
      if(stamp===active)active=null;
      if (stamp === revision) set({ searching: false });
    }
  },

  loadMoreSearch: async () => {
    const tab = get().searchTab;
    const q0 = get().query.trim();
    const entry = get().results[tab];
    if (!entry?.next || get().searching) return;
    const stamp = ++revision;
    set({ searching: true });
    try {
      const r = await api().searchNext(entry.next);
      const cur = get().results[tab];
      // пользователь мог сменить вкладку/запрос, пока летел запрос — не примешиваем
      if (stamp !== revision || !cur?.next || get().searchTab !== tab || get().query.trim() !== q0) return;
      const combined=[...cur.items,...extractItems(r)];
      const items=[...new Map(combined.map(item=>[(item as {id:number}).id,item])).values()];
      set({ results:{...get().results,[tab]:{items,next:r.next===cur.next?null:r.next}} });
    } catch (err) {
      if(stamp===revision)get().toast(`Не удалось загрузить ещё: ${(err as Error).message}`, "error");
    } finally {
      if (stamp === revision) set({ searching: false });
    }
  },

  handleLink: async () => {
    const q = get().query.trim();
    if (!SC_LINK.test(q) || active===revision) return;
    const stamp = ++revision;
    active=stamp;
    set({ results: {}, searching: true, lineSearch:false, searchError:"" });
    try {
      const r = await api().resolve(q);
      if (revision !== stamp) return;
      set({query:""});
      if (r.type === "track") {
        // радио-режим: очередь доберётся похожими, чтобы prev/next работали
        get().playTrack(r.track);
        get().toast(`Играет: ${r.track.title}`, "success");
      } else {
        await get().openPlaylistPage(r.playlist, true);
      }
    } catch (err) {
      if (stamp === revision) set({searchError:readableMessage((err as Error).message)});
    } finally {
      if(active===stamp)active=null;
      if (stamp === revision) set({ searching: false });
    }
  },
  };
};

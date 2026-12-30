// Слайс плеера: очередь, воспроизведение, перемотка, режимы shuffle/repeat.
import type { StateCreator } from "zustand";
import { engine } from "../../audio/engine";
import { api } from "../../api";
import {
  switchTo,
  schedulePrefetch,
  isStubTrack,
  fadeOutAndStop,
  persistSettings,
  consumePendingResume,
} from "../helpers";
import type { AppStore, PlayerSlice } from "../types";
import { nextIndex, freshTracks } from "../../lib/queue";
import type { ScTrack } from "../../../shared/types";

export const playerSlice: StateCreator<AppStore, [], [], PlayerSlice> = (set, get) => {
  const played = new Set<number>();
  let request = 0;
  let loading: ScTrack[] | null = null;
  const continueRadio = async (natural: boolean) => {
    const { current, queue, index, relatedFor, related } = get();
    if (!current || queue === loading || !get().ui.autoplayRelated || get().repeat !== "off") return;
    const ticket = ++request;
    loading = queue;
    const valid = () => {
      const st = get();
      return ticket === request && st.queue === queue && st.index === index && st.current?.id === current.id &&
        st.ui.autoplayRelated && st.repeat === "off" && (!natural || !st.playing);
    };
    try {
      const choices = relatedFor === current.id && related.length ? related : await api().getRelated(current.id);
      if (!valid()) return;
      let extra = freshTracks(queue, choices);
      if (!extra.length && queue.length > 1) {
        const seed = queue.find(t => t.id !== current.id);
        if (seed) extra = freshTracks(queue, await api().getRelated(seed.id));
      }
      if (!valid()) return;
      if (!extra.length) {
        if (!natural) get().toast("Больше нет похожих треков");
        return;
      }
      const history = queue.slice(-250);
      switchTo(extra[0], history.length, [...history, ...extra]);
      get().toast("Играют рекомендации по треку «" + current.title + "»");
    } catch {
      if (valid()) get().toast("Не удалось загрузить рекомендации");
    } finally {
      if (loading === queue) loading = null;
    }
  };
  const advance = (natural: boolean, allowRadio: boolean) => {
    const { queue, index, repeat, shuffle } = get();
    if (!queue.length) return;
    const next = nextIndex(queue, index, shuffle, repeat === "all", played);
    if (next >= 0) {
      request++;
      switchTo(queue[next], next, queue);
    } else {
      if (natural || !allowRadio) set({ playing: false, buffering: false });
      if (allowRadio && get().ui.autoplayRelated && repeat === "off") void continueRadio(natural);
      else if (!natural) engine.pause();
    }
  };
  return ({
  queue: [],
  index: -1,
  current: null,
  playing: false,
  buffering: false,
  position: 0,
  duration: 0,
  volume: 0.8,
  muted: false,
  shuffle: false,
  repeat: "off",

  playTracks: (tracks, start) => {
    if (!tracks.length) return;
    request++;
    played.clear();
    const index = Math.min(Math.max(start, 0), tracks.length - 1);
    const track = tracks[index];
    switchTo(track, index, [...tracks]);
  },

  // явный клик по треку: играем и открываем экран «Сейчас играет».
  // Автопереход на следующий трек сюда НЕ попадает — он вызывает switchTo напрямую,
  // поэтому при смене трека «в фоне» пользователя не выбрасывает на этот экран.
  playNow: (tracks, start) => {
    get().playTracks(tracks, start);
    if (get().page !== "now") get().setPage("now");
  },

  // одиночный трек без списка: очередь из одного трека означала, что «следующий»
  // не работает (жалоба на запуск из поиска/главной по одному треку). Теперь после
  // старта добираем похожие треки — «радио»-режим, prev/next всегда доступны.
  playTrack: (track) => {
    get().playTracks([track], 0);
    if (get().ui.autoplayRelated && get().repeat === "off") void get().fillQueueFromRelated(track);
  },

  // плейлист кнопкой «Играть» прямо из карточки (поиск/библиотека): в поисковой
  // выдаче треки плейлиста приходят заглушками без названия/обложки — сначала
  // докачиваем полный плейлист, иначе в очереди окажутся безымянные треки.
  playPlaylist: async (playlist) => {
    const ticket = ++request;
    const local = playlist.tracks ?? [];
    const complete = local.length > 0 && local.length >= playlist.track_count && !local.some(isStubTrack);
    if (complete) {
      get().playTracks(local, 0);
      return;
    }
    try {
      const full = await api().getPlaylist(playlist.id);
      if (ticket !== request) return;
      if (!full.tracks?.length) { get().toast("В этом плейлисте нет доступных треков"); return; }
      // если этот плейлист открыт на своей странице — обновляем список на ней
      if (get().openPlaylist?.id === playlist.id && full.tracks?.length) set({ openPlaylist: full });
      get().playTracks(full.tracks?.length ? full.tracks : local, 0);
    } catch (err) {
      if (ticket !== request) return;
      if (local.length && !local.some(isStubTrack)) {
        get().playTracks(local, 0);
        get().toast(`Полный список плейлиста не подгрузился: ${(err as Error).message}`, "error");
      } else {
        get().toast(`Не удалось загрузить плейлист: ${(err as Error).message}`, "error");
      }
    }
  },

  /** Радио-режим: к одиночному треку в очереди добираем похожие (тихо, без тостов). */
  fillQueueFromRelated: async (track) => {
    try {
      const related = await api().getRelated(track.id);
      const st = get();
      // пользователь уже сменил контекст (другой трек/список) — очередь не трогаем
      if (st.current?.id !== track.id || st.queue.length !== 1 || st.queue[0]?.id !== track.id) return;
      if (!st.ui.autoplayRelated || st.repeat !== "off" || loading === st.queue) return;
      const extra = freshTracks(st.queue, related);
      if (!extra.length) return;
      set({ queue: [...st.queue, ...extra] });
      persistSettings();
      schedulePrefetch(get().queue, get().index);
    } catch {
      // related недоступен — остаётся очередь из одного трека, это не ошибка
    }
  },

  playNext: (track) => {
    const { queue, index, current } = get();
    if (!current) {
      get().playTracks([track], 0);
      return;
    }
    if (track.id === current.id) {
      get().toast("Этот трек уже играет");
      return;
    }
    // убираем прочие вхождения трека и ставим сразу после текущего — без дублей
    // (раньше трек, уже стоявший в очереди раньше текущего, оставался на месте)
    const without = queue.filter((t) => t.id !== track.id);
    const curPos = without.findIndex((t) => t.id === current.id);
    const insertAt = curPos >= 0 ? curPos + 1 : Math.min(index, without.length);
    const nextQueue = [...without.slice(0, insertAt), track, ...without.slice(insertAt)];
    set({ queue: nextQueue, index: curPos >= 0 ? curPos : Math.max(0, Math.min(index, nextQueue.length - 1)) });
    persistSettings();
    get().toast("Играет следующим", "success");
  },

  addToQueue: (track) => {
    const { queue, current } = get();
    if (queue.some((t) => t.id === track.id)) {
      get().toast("Трек уже в очереди");
      return;
    }
    set({ queue: [...queue, track] });
    if (!current) get().playTracks(get().queue, 0);
    else persistSettings();
    get().toast("Добавлено в очередь", "success");
  },

  removeFromQueue: (trackId, atPos) => {
    const { queue, index, current } = get();
    // позиция из панели очереди точнее поиска по id: в очереди могут быть повторы
    const pos = atPos != null && queue[atPos]?.id === trackId ? atPos : queue.findIndex((t) => t.id === trackId);
    if (pos < 0) return;
    // удаляем текущий трек: следующий занимает его место; если он был последним — стоп
    if (pos === index) {
      if (queue.length <= 1) {
        engine.stop();
        set({ queue: [], index: -1, current: null, lyrics:null, position:0,duration:0,fullscreen:false });
        persistSettings();
        get().toast("Очередь пуста");
        return;
      }
      if (pos < queue.length - 1) {
        const nextQueue = queue.filter((_, i) => i !== pos);
        const track = nextQueue[pos];
        switchTo(track, pos, nextQueue);
        get().toast("Играет следующий трек из очереди");
        return;
      }
      engine.stop();
      const remaining=queue.slice(0,-1);
      const previous=remaining[remaining.length-1];
      consumePendingResume();
      set({ queue:remaining,index:remaining.length-1,current:previous,position:0,duration:previous.duration/1000,lyrics:null,lyricsOffset:get().lyricOffsets[String(previous.id)]??0 });
      void get().loadLyrics(previous);
      persistSettings();
      return;
    }
    set({ queue: queue.filter((_, i) => i !== pos), index: pos < index ? index - 1 : index, current });
    persistSettings();
    // undo: вернуть трек на прежнее место одной кнопкой
    const removed = queue[pos];
    get().toast("Удалено из очереди", "success", {
      label: "Отменить",
      run: () => {
        const st = get();
        if (st.queue.some((t) => t.id === removed.id)) return;
        const restore = [...st.queue];
        const insertAt = Math.min(Math.max(pos, 0), restore.length);
        restore.splice(insertAt, 0, removed);
        let nextIndex = st.index;
        if (insertAt <= st.index) nextIndex = st.index + 1;
        set({ queue: restore, index: nextIndex });
        persistSettings();
        st.toast("Вернули в очередь", "success");
      },
    });
  },

  togglePlay: () => {
    request++;
    const { current, playing } = get();
    if (!current) return;
    if (playing || get().buffering) {
      engine.pause();
      persistSettings();
    } else if (engine.id === current.id) {
      engine.resume();
    } else {
      void engine.play(current, consumePendingResume());
      if (!get().lyrics && !get().lyricsLoading) void get().loadLyrics(current);
    }
  },

  next: () => advance(false, true),

  prev: () => {
    const { queue, index, repeat } = get();
    if (!queue.length) return;
    request++;
    if (get().position > 3) {
      if (engine.id===get().current?.id) engine.seek(0);
      else { consumePendingResume();set({position:0});persistSettings();}
      return;
    }
    if (index > 0) {
      switchTo(queue[index - 1], index - 1, queue);
      return;
    }
    // начало очереди: при «повторе всех» замыкаем круг, иначе просто включаем
    // текущий трек с начала (без прыжка в конец очереди)
    if (repeat === "all") {
      switchTo(queue[queue.length - 1], queue.length - 1, queue);
    } else {
      engine.seek(0);
    }
  },

  seek: (t) => {
    if (!Number.isFinite(t) || !get().current) return;
    request++;
    if (engine.id !== get().current?.id) get().togglePlay();
    engine.seek(t);
  },

  setVolume: (v) => {
    engine.setVolume(v);
    if (v > 0 && get().muted) engine.setMuted(false);
    set({ volume: v, muted: v === 0 ? get().muted : false });
    persistSettings();
  },

  toggleMute: () => {
    const muted = !get().muted;
    engine.setMuted(muted);
    set({ muted });
    persistSettings();
  },

  toggleShuffle: () => {
    played.clear();
    set({ shuffle: !get().shuffle });
    persistSettings();
  },

  setRepeat: repeat => {set({repeat});persistSettings()},
  cycleRepeat: () => {
    const order = ["off", "all", "one"] as const;
    const next = order[(order.indexOf(get().repeat) + 1) % order.length];
    get().setRepeat(next);
  },

  handleEnd: (natural) => {
    const { queue, repeat, current } = get();
    // таймер сна «до конца трека»: остановиться после текущего трека
    if (natural && get().sleepMode === "end") {
      fadeOutAndStop();
      return;
    }
    if (natural && repeat === "one" && current) {
      engine.seek(0);
      engine.resume();
      return;
    }
    if (!queue.length) return;
    if (!natural && !engine.canAutoNext()) {
      engine.stop();
      get().toast("Слишком много ошибок подряд, воспроизведение остановлено", "error");
      return;
    }
    advance(natural, natural);
  },
  });
};

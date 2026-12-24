// Слайс текстов песен: загрузка, посдвиг per-track, кастомный текст, тап-синк,
// модалка «Не тот текст?». Результаты с диска/IPC прогоняются через sanitizeLyrics.
import type { StateCreator } from "zustand";
import { api } from "../../api";
import { maybeAutoTiming } from "../../lib/autoTiming";
import { persistSettings, sanitizeLyrics } from "../helpers";
import type { AppStore, LyricsSlice } from "../types";

let lastLyricsTrackId = 0;

export const lyricsSlice: StateCreator<AppStore, [], [], LyricsSlice> = (set, get) => ({
  lyrics: null,
  lyricsLoading: false,
  lyricsOffset: 0,
  lyricOffsets: {},
  customModal: null,
  tapSyncOpen: false,
  lyricsPickerOpen: false,
  lrcEditorOpen: false,

  loadLyrics: async (track, force = false) => {
    // дедупликация: тот же трек уже ищется (switchTo + автоэффект панели) — не гоняем запрос повторно
    if (!force && lastLyricsTrackId === track.id && get().lyricsLoading && get().current?.id === track.id) return;
    lastLyricsTrackId = track.id;
    set({ lyrics: null, lyricsLoading: true, lyricsOffset: get().lyricOffsets[String(track.id)] ?? 0 });
    try {
      // страховочный таймаут: даже при зависших запросах спиннер не будет крутиться вечно
      // (таймер обязательно снимается — раньше оставался «висеть» на каждое открытие текста)
      let timeoutTimer: ReturnType<typeof setTimeout> | null = null;
      const result = await Promise.race([
        api().getLyrics({
          trackId: track.id,
          username: track.user?.username ?? "",
          title: track.title,
          durationMs: track.duration,
          force,
        }),
        new Promise<never>((_, reject) => {
          timeoutTimer = setTimeout(() => reject(new Error("timeout")), 25000);
        }),
      ]).finally(() => {
        if (timeoutTimer) clearTimeout(timeoutTimer);
      });
      // sanitize: кривой объект из кэша больше не доберётся до рендера
      if (lastLyricsTrackId === track.id) {
        set({ lyrics: sanitizeLyrics(result), lyricsLoading: false });
        // авто-таймкоды: если синхронного текста нет — анализируем звук и раскладываем строки точнее
        if (result.kind === "estimated" || result.kind === "plain") void maybeAutoTiming(track);
      }
    } catch (err) {
      if (lastLyricsTrackId === track.id) {
        set({ lyricsLoading: false });
        if ((err as Error).message === "timeout") {
          get().toast("Поиск текста занял слишком много времени — попробуйте «Найти ещё раз»");
        } else {
          get().toast(`Не удалось загрузить текст: ${(err as Error).message}`, "error");
        }
      }
    }
  },

  shiftLyrics: (delta) => {
    const track = get().current;
    const offset = Math.round((get().lyricsOffset + delta) * 10) / 10;
    set({ lyricsOffset: offset });
    if (track) {
      set({ lyricOffsets: { ...get().lyricOffsets, [String(track.id)]: offset } });
      persistSettings();
    }
    get().toast(`Сдвиг текста: ${offset > 0 ? "+" : ""}${offset.toFixed(1)} с`);
  },

  resetLyricsShift: () => {
    const track = get().current;
    set({ lyricsOffset: 0 });
    if (track) {
      const map = { ...get().lyricOffsets };
      delete map[String(track.id)];
      set({ lyricOffsets: map });
      persistSettings();
    }
    get().toast("Сдвиг сброшен");
  },

  openCustomModal: () => set({ customModal: get().current?.id ?? null }),
  closeCustomModal: () => set({ customModal: null }),
  openTapSync: () => set({ tapSyncOpen: true }),
  closeTapSync: () => set({ tapSyncOpen: false }),
  openLyricsPicker: () => set({ lyricsPickerOpen: true }),
  closeLyricsPicker: () => set({ lyricsPickerOpen: false }),
  openLrcEditor: () => set({ lrcEditorOpen: true }),
  closeLrcEditor: () => set({ lrcEditorOpen: false }),

  applyLyricsPick: async (key) => {
    const track = get().current;
    if (!track) return;
    try {
      const result = await api().applyLyricsCandidate(track.id, key);
      set({
        lyrics: sanitizeLyrics(result),
        lyricsPickerOpen: false,
        lyricsOffset: get().lyricOffsets[String(track.id)] ?? 0,
      });
      // выбранный кандидат может быть без таймингов (Genius/plain) — авто-таймкоды раскладывают время
      if (result.kind === "estimated" || result.kind === "plain") void maybeAutoTiming(track);
      get().toast("Текст применён", "success");
    } catch (err) {
      get().toast(`Не удалось применить текст: ${(err as Error).message}`, "error");
    }
  },

  markNoLyrics: async () => {
    const track = get().current;
    if (!track) return;
    try {
      const result = await api().markNoLyrics(track.id);
      set({ lyrics: sanitizeLyrics(result), lyricsPickerOpen: false });
      get().toast("Пометили: у трека нет текста");
    } catch (err) {
      get().toast(`Не удалось сохранить пометку: ${(err as Error).message}`, "error");
    }
  },

  clearLyricsPick: () => {
    const track = get().current;
    if (!track) return;
    void api().clearLyricsPick(track.id).catch(() => undefined);
    set({ lyrics: null });
    void get().loadLyrics(track, true);
  },

  clearLyricsCache: async () => {
    try {
      await api().clearLyricsCache();
      const track = get().current;
      if (track) {
        set({ lyrics: null });
        void get().loadLyrics(track, true);
      }
      get().toast("Кэш текстов очищен", "success");
    } catch (err) {
      get().toast(`Не удалось очистить кэш: ${(err as Error).message}`, "error");
    }
  },

  saveCustom: async (text) => {
    const track = get().current;
    if (!track) return;
    try {
      const result = await api().saveCustomLyrics(track.id, text, track.title, track.user?.username ?? "");
      set({ lyrics: sanitizeLyrics(result), customModal: null });
      get().toast(result.kind === "none" ? "Текст удалён" : "Свой текст сохранён", "success");
    } catch (err) {
      get().toast(`Не удалось сохранить текст: ${(err as Error).message}`, "error");
    }
  },
});

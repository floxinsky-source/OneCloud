// Центральный zustand-стор, собранный из слайсов (player / library / nav / lyrics /
// search / shell). Экспорт useApp и типов сохранён на прежних путях: все компоненты
// продолжают импортировать из "../store" или "./store".
import { create } from "zustand";
import { librarySlice } from "./slices/library";
import { lyricsSlice } from "./slices/lyrics";
import { navSlice } from "./slices/nav";
import { playerSlice } from "./slices/player";
import { searchSlice } from "./slices/search";
import { shellSlice } from "./slices/shell";
import { bindStore } from "./helpers";
import type { AppStore } from "./types";

export const useApp = create<AppStore>()((...a) => ({
  ...shellSlice(...a),
  ...navSlice(...a),
  ...librarySlice(...a),
  ...playerSlice(...a),
  ...lyricsSlice(...a),
  ...searchSlice(...a),
}));

// общие помощники (persist, switchTo, скробблинг…) работают через эту ссылку
bindStore(useApp);

export { PAGE_ORDER } from "./types";
export type { AppStore, Page, Toast, NavEntry } from "./types";

// dev-режим: доступ к стору и движку из консоли devtools и e2e-скриптов
if (import.meta.env && import.meta.env.DEV) {
  (window as unknown as { __oc?: unknown }).__oc = { useApp };
}

// «Что нового»: один раз на версию приложения после обновления.
// Тексты изменений — в WHATS_NEW, показ управляется флагом oc-whatsnew в localStorage.
import { version as APP_VERSION } from "../../../package.json";

export interface WhatsNewEntry {
  version: string;
  items: string[];
}

export const WHATS_NEW: WhatsNewEntry[] = [{
  version: APP_VERSION,
  items: [
    "Новая главная, плеер внизу окна и продолжение очереди похожими треками.",
    "Сохраняйте моменты клавишей B и плейлисты по ссылке или из поиска.",
    "SoundCloud и Spotify открываются в отдельных окнах с сохранением входа. В веб-режиме коллекции сайтов и приложения разделены.",
    "Свои обои, зимний снег, новые сцены и управление строкой песни в островке.",
    "В настройках можно повторить короткое знакомство с плеером.",
  ],
}];

/** Показать «Что нового» один раз на версию. */
export function checkWhatsNew(): boolean {
  try {
    const seen = localStorage.getItem("oc-whatsnew");
    if (seen === APP_VERSION) return false;
    localStorage.setItem("oc-whatsnew", APP_VERSION);
    return true;
  } catch {
    return false;
  }
}

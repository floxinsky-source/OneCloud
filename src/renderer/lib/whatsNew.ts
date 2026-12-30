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
    "Добавь профиль SoundCloud в «Плейлистах» или «Лайках». Вставь ссылку на профиль или его @ник один раз.",
    "Публичные плейлисты, их треки и понравившиеся подборки открываются в плеере.",
    "В «Лайках» собраны треки профиля и локальные лайки. Изменения публичной медиатеки остаются на этом устройстве.",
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

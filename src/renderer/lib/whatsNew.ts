// «Что нового»: один раз на версию приложения после обновления.
// Тексты изменений — в WHATS_NEW, показ управляется флагом oc-whatsnew в localStorage.
import { version as APP_VERSION } from "../../../package.json";

export interface WhatsNewEntry {
  version: string;
  items: string[];
}

export const WHATS_NEW: WhatsNewEntry[] = [
  {
    version: "1.7.0",
    items: [
      "Онбординг-визард: выбор режима работы по объёму оперативки и темы оформления",
      "Профили производительности Classic / Lite / Ultra-Lite",
      "Пресеты тем: Blood Red, AMOLED Pure, Carbon Matte, Solar Ember, Vision Mono",
      "«Жидкий» прогресс-бар и реактивный акцент в такт басу",
      "Строка песни в динамике-айленде (караоке, одна строка)",
      "Полный LRC-редактор с экспортом файла .lrc",
      "Поиск песни по строчке из текста (вкладка «Часть текста»)",
      "Живые подсказки под поиском и перетаскивание ссылок SoundCloud в окно",
      "Автовозобновление с места остановки после перезапуска",
      "Undo-кнопка «Отменить» в тостах очереди и плейлистов",
      "Discord Rich Presence, вход по куке, глобальные хоткеи лайка и треков",
    ],
  },
  {
    version: APP_VERSION,
    items: [
      "Лайки работают: метод PUT, как в веб-клиенте SoundCloud (плюс авточинка протухшего id профиля)",
      "Добавление и удаление треков в плейлисты SoundCloud — PUT полного ресурса вместо PATCH/POST",
      "Токен теперь передаётся и в query — записи больше не блокируются",
      "Настраиваемый фон полноэкранного режима: Кровавый (по умолчанию) / Под обложку / Чёрный",
      "Тумблеры пятен и зерна прямо в окошке настроек текста и на странице настроек",
    ],
  },
];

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

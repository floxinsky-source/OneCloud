// Построчный перевод текстов: один IPC-вызов на все строки, кэш и лимиты в main.
// Возвращает Map<индекс строки, перевод> — переводы пустых/неизменённых строк отсутствуют.
import { useEffect, useState } from "react";
import { api } from "../api";
import { useApp } from "../store";
import type { LyricsLine } from "../../shared/types";

export function useTranslations(lines: LyricsLine[], enabled: boolean): Map<number, string> {
  const [map, setMap] = useState<Map<number, string>>(new Map());
  const lang = useApp((s) => s.ui.translateLang);

  useEffect(() => {
    setMap(new Map());
    if (!enabled || !lines.length) return;
    let cancelled = false;
    const texts = lines.map((l) => (l.text || "").trim());
    void api()
      .translateLines(texts, lang)
      .then((res) => {
        if (cancelled || !Array.isArray(res)) return;
        const m = new Map<number, string>();
        for (let i = 0; i < lines.length; i++) {
          const t = String(res[i] ?? "").trim();
          if (t && t !== texts[i]) m.set(i, t);
        }
        setMap(m);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [lines, enabled, lang]);

  return map;
}

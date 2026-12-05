// Построчный перевод текстов песен через бесплатный публичный endpoint
// translate.googleapis.com (client=gtx, без ключей). Перевод кэшируется в
// translations.json — повторные показы и перезапуски приложения не бьют по лимитам.
import { readJson, writeJson } from "./store";

/* eslint-disable @typescript-eslint/no-explicit-any */

const ENDPOINTS = [
  "https://translate.googleapis.com/translate_a/single",
  "https://clients5.google.com/translate_a/single",
];

/** Один запрос перевода строки (два бесплатных endpoint — второй на случай лимитов первого). */
async function translateOne(text: string, lang: string): Promise<string> {
  let lastErr: Error | null = null;
  for (const endpoint of ENDPOINTS) {
    const url =
      `${endpoint}?client=gtx&sl=auto&tl=${encodeURIComponent(lang)}&dt=t&q=${encodeURIComponent(text)}`;
    try {
      const res = await fetch(url, {
        headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0 (OneCloud music)" },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: any = await res.json();
      // формат: [["перевод","оригинал",...],...] или [[[{"trans":"..."}]]]
      const first = Array.isArray(data?.[0]) ? data[0] : [];
      const joined = first
        .map((c: any) => (Array.isArray(c) && typeof c[0] === "string" ? c[0] : typeof c?.trans === "string" ? c.trans : ""))
        .join("")
        .trim();
      if (joined) return joined;
      throw new Error("пустой ответ");
    } catch (err) {
      lastErr = err as Error;
    }
  }
  // запаска: MyMemory (бесплатный, без ключа; лимит на сутки на IP)
  try {
    const src = /[\u0400-\u04FF]/.test(text) ? "ru" : "en";
    const pair = src === lang ? `${src}|en` : `${src}|${lang}`;
    const res = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${pair}`, {
      signal: AbortSignal.timeout(8000),
    });
    const d: any = await res.json();
    const t = String(d?.responseData?.translatedText ?? "");
    if (t && !t.includes("MYMEMORY WARNING")) return t.trim();
  } catch (err) {
    lastErr = err as Error;
  }
  throw lastErr ?? new Error("перевод недоступен");
}

type CacheShape = Record<string, string>;

function cacheKey(lang: string, text: string): string {
  return `${lang}|${text}`;
}

function readCache(): CacheShape {
  try {
    return readJson<CacheShape>("translations", {});
  } catch {
    return {};
  }
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

function saveCacheSoon(data: CacheShape): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      // не даём кэшу разрастаться: храним последние 4000 строк
      const entries = Object.entries(data);
      const trimmed = entries.length > 4000 ? Object.fromEntries(entries.slice(-4000)) : data;
      writeJson("translations", trimmed);
    } catch (err) {
      console.log(`[translate] кэш не записан: ${(err as Error).message}`);
    }
  }, 800);
}

/** Перевести список строк; кэш + параллелизм 4. Ошибка одной строки — пустая строка на её месте. */
export async function translateLines(lines: string[], lang: string): Promise<string[]> {
  const clean = lines.map((l) => (typeof l === "string" ? l.trim() : ""));
  const target = (lang || "ru").slice(0, 8).replace(/[^a-zA-Z-]/g, "") || "ru";
  const cache = readCache();
  const out: string[] = new Array(clean.length).fill("");
  const pending: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    if (!clean[i]) continue; // пустые строки не переводим
    const key = cacheKey(target, clean[i]);
    const hit = cache[key];
    if (hit !== undefined) out[i] = hit;
    else pending.push(i);
  }

  let failed = 0;
  const CONCURRENCY = 4;
  let cursor = 0;
  const worker = async (): Promise<void> => {
    while (cursor < pending.length) {
      const idx = pending[cursor++];
      const text = clean[idx];
      try {
        const translated = await translateOne(text, target);
        out[idx] = translated;
        cache[cacheKey(target, text)] = translated;
      } catch (err) {
        failed++;
        if (failed === 1) console.log(`[translate] строка не переведена: ${(err as Error).message}`);
        out[idx] = "";
      }
    }
  };
  if (pending.length) {
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, pending.length) }, () => worker()));
    saveCacheSoon(cache);
  }
  if (failed >= pending.length && pending.length > 0) {
    throw new Error("Сервис перевода недоступен");
  }
  return out;
}

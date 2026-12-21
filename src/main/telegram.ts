// Telegram-интеграция: «Сейчас слушаю» через собственного бота (нужны только
// token бота и chat_id — оба бесплатные, без прокси и ключей SoundCloud).
// Отправка: sendPhoto с карточкой-цитатой (PNG от renderer), при неудаче —
// sendPhoto с URL обложки, затем fallback на sendMessage.
import { readTelegramConfig, saveTelegramConfig } from "./lastfm";
import type { TelegramSendResult } from "../shared/types";

/* eslint-disable @typescript-eslint/no-explicit-any */

const TG_API = "https://api.telegram.org";

async function callApi<T = any>(botToken: string, method: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${TG_API}/bot${botToken}/${method}`, {
    ...init,
    signal: AbortSignal.timeout(15000),
  });
  const data: any = await res.json().catch(() => null);
  if (!data?.ok) {
    const desc = data?.description ?? `HTTP ${res.status}`;
    throw new Error(String(desc));
  }
  return data.result as T;
}

function caption(track: { title: string; permalink_url: string; username: string }): string {
  const link = track.permalink_url ? `\n\n${track.permalink_url}` : "";
  return `Сейчас слушаю:\n${track.username} — ${track.title}${link}`;
}

/** Разбор data:image/png;base64,... -> Buffer. */
function decodeDataUrl(dataUrl: string): Buffer | null {
  const m = /^data:image\/(png|jpe?g);base64,([\s\S]+)$/.exec(dataUrl.trim());
  if (!m) return null;
  try {
    return Buffer.from(m[2], "base64");
  } catch {
    return null;
  }
}

export async function sendNowPlaying(
  track: { title: string; permalink_url: string; username: string; artwork_url?: string | null },
  imageDataUrl?: string | null,
): Promise<TelegramSendResult> {
  const { botToken, chatId } = readTelegramConfig();
  if (!botToken || !chatId) {
    return { ok: false, error: "Не заданы токен бота или chat_id — заполните их в настройках" };
  }
  const text = caption(track);
  const image = imageDataUrl ? decodeDataUrl(imageDataUrl) : null;

  // 1) карточка-цитата PNG (multipart)
  if (image) {
    try {
      const form = new FormData();
      form.append("chat_id", chatId);
      form.append("caption", text);
      form.append("photo", new Blob([new Uint8Array(image)], { type: "image/png" }), "now-playing.png");
      await callApi(botToken, "sendPhoto", { method: "POST", body: form });
      return { ok: true };
    } catch (err) {
      console.log(`[telegram] sendPhoto с карточкой не удался: ${(err as Error).message}`);
    }
  }

  // 2) обложка по URL
  if (track.artwork_url) {
    try {
      await callApi(botToken, "sendPhoto", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: chatId, caption: text, photo: track.artwork_url }),
      });
      return { ok: true };
    } catch (err) {
      console.log(`[telegram] sendPhoto по URL не удался: ${(err as Error).message}`);
    }
  }

  // 3) текст без картинки
  try {
    await callApi(botToken, "sendMessage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text }),
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}

/** Маскированный конфиг для показа в настройках. */
export function getTelegramConfig(): { botTokenMasked: string; chatId: string } {
  const { botToken, chatId } = readTelegramConfig();
  const masked = botToken
    ? botToken.length > 14
      ? `${botToken.slice(0, 9)}…${botToken.slice(-4)}`
      : "•••"
    : "";
  return { botTokenMasked: masked, chatId };
}

/** Сохранить конфиг бота (пустые значения не затирают старые). Токен уходит в шифрованное secrets.json. */
export async function saveTelegram(botToken?: string, chatId?: string): Promise<{ botTokenMasked: string; chatId: string }> {
  const prev = readTelegramConfig();
  const nextToken = typeof botToken === "string" && botToken.trim() ? botToken.trim() : prev.botToken;
  const nextChat = typeof chatId === "string" && chatId.trim() ? chatId.trim() : prev.chatId;
  await saveTelegramConfig(nextToken, nextChat);
  return getTelegramConfig();
}

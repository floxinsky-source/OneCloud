/** Не показываем системные обёртки IPC и адреса запросов в интерфейсе. */
export function readableMessage(value: string): string {
  const message = value.replace(/Error invoking remote method '[^']+':\s*/gi, "")
    .replace(/\b(?:AuthError|SoundCloudError|TypeError|Error):\s*/g, "")
    .replace(/https?:\/\/[^\s"']+/g, "SoundCloud").trim();
  if (/сессия soundcloud|подтвердите вход|подтвердить вход|подключите soundcloud/i.test(message)) return "Подтвердите вход в SoundCloud заново";
  if (/timeout|timed out|operation was aborted/i.test(message)) return "Сервис долго не отвечает. Попробуйте позже";
  if (/failed to fetch|fetch failed|ENOTFOUND|ECONN|network error/i.test(message)) return "Проверьте подключение к интернету";
  return message.slice(0, 220) || "Не удалось выполнить действие";
}

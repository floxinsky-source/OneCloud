import type { SnowMode } from "./types";

// Сезон определяется по локальному времени, включая високосный февраль.
export function snowActive(mode: SnowMode, date = new Date()):boolean {
  const month=date.getMonth();
  return mode==="always" || (mode==="winter" && (month===11 || month<2));
}
export function untilTomorrow(now=new Date()):number {
  const next=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1);
  return Math.max(1000,next.getTime()-now.getTime()+150);
}

// NetEase yrc "[start,dur](ws,wd,0)слово" -> LRC с метками слов "<начало,конец>слово" (секунды).
export function yrcToLrc(yrc: string): string {
  const out: string[] = [];
  for (const row of yrc.split(/\r?\n/)) {
    const head = /^\[(\d+),\d+\]/.exec(row);
    if (!head) continue; // служебные JSON-строки
    const words: { s: number; e: number; t: string }[] = [];
    let glue = false;
    for (const m of row.matchAll(/\((\d+),(\d+),\d+\)((?:(?!\(\d+,\d+,\d+\)).)*)/g)) {
      const s = Number(m[1]) / 1000;
      const e = s + Number(m[2]) / 1000;
      const t = m[3];
      const prev = words[words.length - 1];
      if (glue && prev) {
        prev.t += t.trim();
        prev.e = e;
      } else if (t.trim()) words.push({ s, e, t: t.trim() });
      // слоги одного слова идут без пробела; иероглифы не склеиваем
      glue = !/\s$/.test(t) && !/[\u3040-\u9fff]$/.test(t);
    }
    if (!words.length) continue;
    const at = Number(head[1]) / 1000;
    const tag = `${String(Math.floor(at / 60)).padStart(2, "0")}:${(at % 60).toFixed(3).padStart(6, "0")}`;
    out.push(`[${tag}]${words.map((w) => `<${w.s},${w.e}>${w.t}`).join(" ")}`);
  }
  return out.join("\n");
}

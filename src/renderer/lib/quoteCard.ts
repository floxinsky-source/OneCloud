// Карточка-цитата для Telegram: canvas в renderer — цвета палитры, обложка,
// строка текста песни крупно, название/артист и логотип OneCloud. Возвращает
// data URL PNG. Если обложка не загрузилась (CORS) — вернём null и main
// отправит обычную обложку по URL.
import type { ScTrack, TrackPalette } from "../../shared/types";

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const done = (v: HTMLImageElement | null) => resolve(v);
    img.onload = () => done(img);
    img.onerror = () => done(null);
    img.src = url;
    setTimeout(() => done(img.complete && img.naturalWidth ? img : null), 6000);
  });
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && cur) {
      lines.push(cur);
      cur = w;
      if (lines.length === maxLines - 1) break;
    } else {
      cur = test;
    }
  }
  if (cur) lines.push(cur);
  if (!lines.length) lines.push(text);
  return lines.slice(0, maxLines);
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Собирает PNG-карточку «Сейчас слушаю» 1080x1080. */
export async function makeQuoteCard(
  track: ScTrack,
  quote: string,
  palette: TrackPalette,
): Promise<string | null> {
  try {
    const S = 1080;
    const canvas = document.createElement("canvas");
    canvas.width = S;
    canvas.height = S;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    // фон: глубокий градиент из палитры трека
    const bg = ctx.createLinearGradient(0, 0, S, S);
    bg.addColorStop(0, "#0c0c0e");
    bg.addColorStop(0.55, palette.dark || "#17171a");
    bg.addColorStop(1, "#09090b");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, S, S);

    // мягкое свечение цвета обложки
    const glow = ctx.createRadialGradient(S * 0.5, S * 0.34, 40, S * 0.5, S * 0.34, S * 0.6);
    glow.addColorStop(0, palette.accent.replace("rgb(", "rgba(").replace(")", ", 0.5)"));
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, S, S);

    // обложка
    const artUrl = track.artwork_url?.replace("-large.", "-t500x500.") ?? null;
    if (artUrl) {
      const img = await loadImage(artUrl);
      if (img) {
        const size = 460;
        const x = (S - size) / 2;
        const y = 96;
        ctx.save();
        roundRectPath(ctx, x, y, size, size, 40);
        ctx.clip();
        ctx.drawImage(img, x, y, size, size);
        ctx.restore();
        ctx.strokeStyle = "rgba(255,255,255,0.14)";
        ctx.lineWidth = 2;
        roundRectPath(ctx, x, y, size, size, 40);
        ctx.stroke();
      }
    }

    // строка-цитата
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffffff";
    const hasQuote = quote && quote.trim().length > 0;
    if (hasQuote) {
      ctx.font = "700 52px 'Segoe UI', 'Noto Sans', sans-serif";
      const lines = wrapText(ctx, quote.trim(), S - 220, 3);
      let y = 668;
      for (const line of lines) {
        ctx.fillText(line, S / 2, y, S - 200);
        y += 66;
      }
    }

    // название и артист
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.font = "800 44px 'Segoe UI', 'Noto Sans', sans-serif";
    const titleLines = wrapText(ctx, track.title || "Без названия", S - 220, hasQuote ? 1 : 2);
    let ty = hasQuote ? 856 : 700;
    for (const line of titleLines) {
      ctx.fillText(line, S / 2, ty, S - 200);
      ty += 54;
    }
    ctx.fillStyle = palette.accent;
    ctx.font = "700 34px 'Segoe UI', 'Noto Sans', sans-serif";
    ctx.fillText(track.user?.username ?? "", S / 2, ty + 14, S - 220);

    // лого
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.font = "800 30px 'Segoe UI', 'Noto Sans', sans-serif";
    ctx.fillText("OneCloud music", 64, S - 64);

    return canvas.toDataURL("image/png");
  } catch {
    return null;
  }
}

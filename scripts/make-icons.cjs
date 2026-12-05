// Генерация иконок и BMP установщика: SVG -> PNG (canvas в скрытом окне Electron) -> ICO/BMP.
// Запуск: node_modules/.bin/electron.cmd scripts/make-icons.cjs
const { app, BrowserWindow } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const buildDir = path.join(root, "build");
fs.mkdirSync(buildDir, { recursive: true });

const iconSvg = fs.readFileSync(path.join(root, "src", "assets", "icon.svg"), "utf8");

// ---------- растеризация через Image+canvas (работает в скрытых окнах без capturePage) ----------

function rasterize(win, svgString, width, height) {
  const js = `(async () => {
    const svg = ${JSON.stringify(svgString)};
    const url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error("svg load error")); img.src = url; });
    const c = document.createElement("canvas");
    c.width = ${width}; c.height = ${height};
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0, ${width}, ${height});
    return c.toDataURL("image/png");
  })()`;
  return win.webContents.executeJavaScript(js, true).then((dataUrl) => Buffer.from(String(dataUrl).split(",")[1], "base64"));
}

// ---------- PNG -> BMP (24 бита, без нативных модулей) ----------

function pngToBmp24(pngBuf) {
  const PNG = require("pngjs").PNG;
  const img = PNG.sync.read(pngBuf);
  const { width, height, data } = img;
  const rowSize = Math.floor((24 * width + 31) / 32) * 4;
  const pixelBytes = rowSize * height;
  const buf = Buffer.alloc(54 + pixelBytes);
  buf.write("BM", 0, "ascii");
  buf.writeUInt32LE(54 + pixelBytes, 2);
  buf.writeUInt32LE(54, 10);
  buf.writeUInt32LE(40, 14);
  buf.writeInt32LE(width, 18);
  buf.writeInt32LE(height, 22);
  buf.writeUInt16LE(1, 26);
  buf.writeUInt16LE(24, 28);
  buf.writeUInt32LE(0, 30);
  buf.writeUInt32LE(pixelBytes, 34);
  for (let y = 0; y < height; y++) {
    const dstRow = 54 + (height - 1 - y) * rowSize;
    for (let x = 0; x < width; x++) {
      const si = (y * width + x) * 4;
      const di = dstRow + x * 3;
      buf[di] = data[si + 2];
      buf[di + 1] = data[si + 1];
      buf[di + 2] = data[si];
    }
  }
  return buf;
}

// ---------- SVG-макеты установщика (вложенная иконка + текст) ----------

function nestedIcon(x, y, size) {
  const body = iconSvg.replace(' width="512" height="512"', "");
  return body.replace('<svg xmlns="http://www.w3.org/2000/svg"', `<svg x="${x}" y="${y}" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg"`);
}

function headerSvg() {
  // 150x57
  return `<svg xmlns="http://www.w3.org/2000/svg" width="150" height="57" viewBox="0 0 150 57">
  <defs>
    <radialGradient id="hg" cx="0.18" cy="0.5" r="0.75">
      <stop offset="0" stop-color="#E10613" stop-opacity="0.55"/>
      <stop offset="0.55" stop-color="#B1060F" stop-opacity="0.16"/>
      <stop offset="1" stop-color="#B1060F" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="150" height="57" fill="#050505"/>
  <rect width="150" height="57" fill="url(#hg)"/>
  ${nestedIcon(8, 3, 50)}
  <text x="66" y="26" font-family="Segoe UI, Arial, sans-serif" font-weight="800" font-size="17" fill="#ffffff">OneCloud</text>
  <text x="66" y="42" font-family="Segoe UI, Arial, sans-serif" font-weight="600" font-size="12" fill="#E10613">music</text>
</svg>`;
}

function sidebarSvg() {
  // 164x314
  return `<svg xmlns="http://www.w3.org/2000/svg" width="164" height="314" viewBox="0 0 164 314">
  <defs>
    <radialGradient id="sg" cx="0.5" cy="0.22" r="0.8">
      <stop offset="0" stop-color="#E10613" stop-opacity="0.5"/>
      <stop offset="0.5" stop-color="#B1060F" stop-opacity="0.16"/>
      <stop offset="1" stop-color="#B1060F" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="fade" x1="0" y1="1" x2="0" y2="0">
      <stop offset="0" stop-color="#B1060F" stop-opacity="0.35"/>
      <stop offset="1" stop-color="#B1060F" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect width="164" height="314" fill="#050505"/>
  <rect width="164" height="314" fill="url(#sg)"/>
  <rect y="314" width="164" height="90" transform="translate(0,-90)" fill="url(#fade)"/>
  ${nestedIcon(24, 64, 116)}
  <text x="82" y="212" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-weight="800" font-size="21" fill="#ffffff">OneCloud</text>
  <text x="82" y="231" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-weight="600" font-size="14" fill="#E10613">music</text>
  <text x="82" y="272" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="9.5" fill="rgba(255,255,255,0.55)">клиент SoundCloud</text>
  <text x="82" y="286" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="8.5" fill="#E10613">с синхронными текстами</text>
</svg>`;
}

app.whenReady().then(async () => {
  try {
    const win = new BrowserWindow({
      width: 640,
      height: 640,
      show: false,
      webPreferences: { backgroundThrottling: false, offscreen: true },
    });
    await win.loadURL("data:text/html,<html><body></body></html>");
    await new Promise((r) => setTimeout(r, 100));

    // 1) иконка приложения: 512 PNG + многослойный ICO (16/32/48/64/128/256)
    console.log("[icons] 512 PNG...");
    const png512 = await rasterize(win, iconSvg, 512, 512);
    fs.writeFileSync(path.join(buildDir, "icon.png"), png512);

    const { readPNG, resize } = await import("png-to-ico/lib/png.js");
    const base = await readPNG(png512);
    const sizes = [16, 32, 48, 64, 128, 256];
    const images = sizes.map((s) => resize(base, s, s, "bilinearInterpolation"));
    const icoMod = await import("png-to-ico");
    fs.writeFileSync(path.join(buildDir, "icon.ico"), icoMod.imagesToIco(images));
    console.log("[icons] ICO готов");

    // 2) BMP установщика (непрозрачные, 24 бита)
    console.log("[icons] header BMP...");
    fs.writeFileSync(path.join(buildDir, "installerHeader.bmp"), pngToBmp24(await rasterize(win, headerSvg(), 150, 57)));
    console.log("[icons] sidebar BMP...");
    fs.writeFileSync(path.join(buildDir, "installerSidebar.bmp"), pngToBmp24(await rasterize(win, sidebarSvg(), 164, 314)));

    win.destroy();
    const files = fs.readdirSync(buildDir).map((f) => `${f} (${Math.round(fs.statSync(path.join(buildDir, f)).size / 1024)} KB)`);
    console.log("OK:", files.join(", "));
    app.exit(0);
  } catch (err) {
    console.error("FAILED:", err);
    app.exit(1);
  }
});

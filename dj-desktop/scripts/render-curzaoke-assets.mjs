import { app, BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

const projectRoot = path.resolve(process.cwd());
const pickPngPath = path.join(projectRoot, 'public', 'curzaoke-pick.png');
const liarFontPath = path.join(projectRoot, 'src', 'assets', 'LiarScript.ttf');
const defaultGfxProPath = 'C:\\Users\\Bradl\\OneDrive\\Documents\\VirtualDJ\\Skins\\Default\\gfx-pro.png';

const videoSkinOutDir = path.join(projectRoot, 'public', 'vdj-videoskin', 'Curzaoke Karaoke');
const skinStageMetaOutDir = path.join(projectRoot, 'build', '_curzaoke-skin-assets');

fs.mkdirSync(videoSkinOutDir, { recursive: true });
fs.mkdirSync(skinStageMetaOutDir, { recursive: true });

const pickDataUrl = `data:image/png;base64,${fs.readFileSync(pickPngPath).toString('base64')}`;
const liarFontDataUrl = `data:font/ttf;base64,${fs.readFileSync(liarFontPath).toString('base64')}`;
const gfxProDataUrl = fs.existsSync(defaultGfxProPath)
  ? `data:image/png;base64,${fs.readFileSync(defaultGfxProPath).toString('base64')}`
  : '';

async function renderHtmlToFile(html, width, height, outFile, format = 'png') {
  const win = new BrowserWindow({
    width,
    height,
    show: false,
    frame: false,
    transparent: format === 'png',
    backgroundColor: format === 'png' ? '#00000000' : '#050918',
    useContentSize: true,
    webPreferences: {
      offscreen: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.setContentSize(width, height);
  const tmpHtml = path.join(skinStageMetaOutDir, `_tmp_${Date.now()}_${Math.random().toString(36).slice(2)}.html`);
  fs.writeFileSync(tmpHtml, html, 'utf8');
  try {
    await win.loadFile(tmpHtml);
    await win.webContents.executeJavaScript('document.fonts.ready.then(() => true)');
    await new Promise((r) => setTimeout(r, 250));
    const img = await win.webContents.capturePage({ x: 0, y: 0, width, height });
    const buf = format === 'jpeg' ? img.toJPEG(90) : img.toPNG();
    fs.writeFileSync(outFile, buf);
    console.log(`Rendered ${outFile} (${Math.round(buf.length / 1024)} KB)`);
  } finally {
    win.destroy();
    try { fs.unlinkSync(tmpHtml); } catch {}
  }
}

function buildStageBgHtml(includePreviewSampleSingers) {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  @font-face {
    font-family: 'LiarScript';
    src: url('${liarFontDataUrl}') format('truetype');
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1920px;
    height: 1080px;
    overflow: hidden;
    background: #040818;
    font-family: 'Segoe UI', system-ui, sans-serif;
    color: #fff;
  }
  .stage {
    position: relative;
    width: 1920px;
    height: 1080px;
    background:
      radial-gradient(ellipse 68% 58% at 22% 16%, rgba(37, 99, 235, 0.42), transparent 64%),
      radial-gradient(ellipse 62% 55% at 84% 12%, rgba(236, 201, 104, 0.24), transparent 60%),
      radial-gradient(ellipse 52% 46% at 50% 96%, rgba(30, 64, 175, 0.36), transparent 68%),
      linear-gradient(160deg, #040818 0%, #07102a 48%, #030614 100%);
  }
  /* Volumetric stage spotlight beams */
  .beam {
    position: absolute;
    top: -120px;
    width: 520px;
    height: 1320px;
    pointer-events: none;
    filter: blur(28px);
    opacity: 0.35;
  }
  .beam-left {
    left: -40px;
    transform: rotate(-18deg);
    background: linear-gradient(180deg, rgba(56, 189, 248, 0.55), rgba(37, 99, 235, 0.16) 55%, transparent);
  }
  .beam-right {
    right: 120px;
    transform: rotate(22deg);
    background: linear-gradient(180deg, rgba(245, 220, 134, 0.48), rgba(212, 175, 55, 0.12) 55%, transparent);
  }
  .beam-center {
    left: 690px;
    width: 440px;
    transform: rotate(4deg);
    opacity: 0.18;
    background: linear-gradient(180deg, rgba(96, 165, 250, 0.45), transparent 72%);
  }
  /* Subtle stage horizon & floor reflection */
  .stage-floor {
    position: absolute;
    left: 0; right: 0; bottom: 0;
    height: 220px;
    background: linear-gradient(180deg, rgba(236, 201, 104, 0.08) 0%, rgba(12, 22, 54, 0.65) 18%, rgba(3, 6, 16, 0.94) 100%);
    border-top: 1px solid rgba(236, 201, 104, 0.25);
  }
  /* Ambient bokeh particles */
  .bokeh {
    position: absolute;
    border-radius: 50%;
    pointer-events: none;
  }
  /* Luxury outer frame border */
  .frame-border {
    position: absolute;
    inset: 26px;
    border-radius: 28px;
    border: 1.5px solid rgba(236, 201, 104, 0.22);
    box-shadow: inset 0 0 80px rgba(37, 99, 235, 0.14);
    pointer-events: none;
  }
  /* Left hero branding showcase */
  .brand-col {
    position: absolute;
    left: 96px;
    top: 160px;
    width: 780px;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
  }
  .pick-halo {
    position: relative;
    width: 310px;
    height: 310px;
    display: grid;
    place-items: center;
    margin-bottom: 10px;
  }
  .pick-halo::before {
    content: '';
    position: absolute;
    inset: 14px;
    border-radius: 50%;
    background: radial-gradient(circle, rgba(37, 99, 235, 0.62), rgba(236, 201, 104, 0.22) 52%, transparent 72%);
    filter: blur(26px);
  }
  .pick-img {
    position: relative;
    width: 268px;
    height: 268px;
    object-fit: contain;
    filter: drop-shadow(0 24px 44px rgba(0, 0, 0, 0.78));
  }
  .brand-script {
    font-family: 'LiarScript', cursive;
    font-size: 158px;
    font-weight: 400;
    line-height: 1.16;
    background: linear-gradient(180deg, #fffdf4 8%, #f8e49c 55%, #cf9a24 100%);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    filter: drop-shadow(0 12px 26px rgba(0, 0, 0, 0.75));
    padding: 8px 34px 16px;
    margin-bottom: -14px;
  }
  .brand-tag {
    font-family: 'LiarScript', cursive;
    font-size: 56px;
    color: #dbeafe;
    margin-top: 6px;
    text-shadow: 0 6px 20px rgba(0, 0, 0, 0.8);
  }
  .cta-pill {
    margin-top: 34px;
    padding: 16px 38px;
    border-radius: 999px;
    background: linear-gradient(180deg, rgba(22, 42, 94, 0.92), rgba(8, 15, 38, 0.96));
    border: 2px solid rgba(236, 201, 104, 0.65);
    box-shadow: 0 14px 36px rgba(0, 0, 0, 0.65), inset 0 1px 0 rgba(255, 255, 255, 0.24);
    font-size: 27px;
    font-weight: 700;
    letter-spacing: 0.02em;
    color: #f8e49c;
  }
  /* Right Singers Queue VIP Card Frame (aligned with VDJ VideoSkin XML slots!) */
  .queue-card {
    position: absolute;
    left: 960px;
    top: 230px;
    width: 870px;
    height: 572px;
    border-radius: 26px;
    background: linear-gradient(165deg, rgba(12, 22, 54, 0.84), rgba(5, 10, 26, 0.9));
    border: 2px solid rgba(236, 201, 104, 0.48);
    box-shadow: 0 28px 70px rgba(0, 0, 0, 0.7), inset 0 1px 0 rgba(255, 255, 255, 0.16);
  }
  .queue-header {
    height: 108px;
    padding: 4px 36px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    border-bottom: 1.5px solid rgba(236, 201, 104, 0.34);
    background: linear-gradient(180deg, rgba(37, 99, 235, 0.24), rgba(12, 22, 54, 0.08));
    border-radius: 24px 24px 0 0;
  }
  .queue-header-script {
    font-family: 'LiarScript', cursive;
    font-size: 70px;
    line-height: 1.2;
    background: linear-gradient(180deg, #fffdf4 10%, #f5dc86 65%, #d4a62e 100%);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    padding: 4px 18px 8px 6px;
  }
  .queue-badge {
    padding: 8px 20px;
    border-radius: 999px;
    background: linear-gradient(180deg, #2563eb, #1d4ed8);
    border: 1.5px solid #93c5fd;
    font-size: 20px;
    font-weight: 800;
    color: #fff;
    box-shadow: 0 6px 18px rgba(37, 99, 235, 0.45);
  }
  .sample-rows {
    padding: 20px 28px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .sample-row {
    height: 88px;
    border-radius: 16px;
    background: rgba(15, 27, 64, 0.72);
    border: 1px solid rgba(96, 165, 250, 0.25);
    padding: 12px 20px;
    display: flex;
    align-items: center;
    gap: 18px;
  }
  .sample-num {
    width: 52px; height: 52px; border-radius: 14px;
    background: linear-gradient(180deg, #f5dc86, #c9961f);
    color: #050814; font-size: 26px; font-weight: 900;
    display: grid; place-items: center;
  }
</style>
</head>
<body>
  <div class="stage">
    <div class="beam beam-left"></div>
    <div class="beam beam-center"></div>
    <div class="beam beam-right"></div>
    <div class="bokeh" style="left:110px;top:90px;width:90px;height:90px;background:radial-gradient(circle,rgba(245,220,134,0.34),transparent 70%);"></div>
    <div class="bokeh" style="left:820px;top:140px;width:130px;height:130px;background:radial-gradient(circle,rgba(56,189,248,0.24),transparent 70%);"></div>
    <div class="bokeh" style="left:1720px;top:110px;width:110px;height:110px;background:radial-gradient(circle,rgba(245,220,134,0.28),transparent 70%);"></div>
    <div class="bokeh" style="left:540px;top:760px;width:120px;height:120px;background:radial-gradient(circle,rgba(236,201,104,0.18),transparent 70%);"></div>
    <div class="bokeh" style="left:1560px;top:820px;width:140px;height:140px;background:radial-gradient(circle,rgba(59,130,246,0.22),transparent 70%);"></div>
    <div class="stage-floor"></div>
    <div class="frame-border"></div>

    <div class="brand-col">
      <div class="pick-halo">
        <img src="${pickDataUrl}" class="pick-img" alt="" />
      </div>
      <div class="brand-script">Curzaoke</div>
      <div class="brand-tag">everybody's a star</div>
      <div class="cta-pill">Scan the QR Code to Request Your Song</div>
    </div>

    <div class="queue-card">
      <div class="queue-header">
        <div class="queue-header-script">Singers Up Next</div>
        <div class="queue-badge">Live Stage Queue</div>
      </div>
      ${
        includePreviewSampleSingers
          ? `<div class="sample-rows">
              <div class="sample-row"><div class="sample-num">#1</div><div><div style="font-size:30px;font-weight:800;color:#f8e49c;">Brad — Crazy</div><div style="font-size:21px;color:#93c5fd;">in style of Patsy Cline</div></div></div>
              <div class="sample-row"><div class="sample-num">#2</div><div><div style="font-size:30px;font-weight:800;color:#fff;">Sarah — Mr. Brightside</div><div style="font-size:21px;color:#93c5fd;">in style of The Killers</div></div></div>
              <div class="sample-row"><div class="sample-num">#3</div><div><div style="font-size:30px;font-weight:800;color:#fff;">Dave — Bohemian Rhapsody</div><div style="font-size:21px;color:#93c5fd;">in style of Queen</div></div></div>
            </div>`
          : ''
      }
    </div>
  </div>
</body>
</html>`;
}

async function buildExtendedGfxPro() {
  if (!gfxProDataUrl) {
    console.warn('Default gfx-pro.png not found — skipping extended sprite sheet');
    return;
  }
  // Inspect original dimensions inside Electron and append a 120px 3D Curzaoke Top-Bar sprite strip!
  const probeWin = new BrowserWindow({
    width: 100,
    height: 100,
    show: false,
    webPreferences: { offscreen: true, contextIsolation: true },
  });
  const tmpProbe = path.join(skinStageMetaOutDir, '_probe.html');
  fs.writeFileSync(tmpProbe, `<html><body><img id="i" src="${gfxProDataUrl}" /></body></html>`, 'utf8');
  await probeWin.loadFile(tmpProbe);
  try { fs.unlinkSync(tmpProbe); } catch {}
  const dims = await probeWin.webContents.executeJavaScript(`
    new Promise((resolve) => {
      const img = document.getElementById('i');
      if (img.complete) resolve({ w: img.naturalWidth, h: img.naturalHeight });
      else img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
    });
  `);
  probeWin.destroy();

  const stripH = 128;
  const totalH = dims.h + stripH;
  const baseY = dims.h;

  // Render an HTML canvas that copies the exact original gfx-pro.png at (0,0) and adds 3D Curzaoke sprites at y=baseY!
  const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  @font-face {
    font-family: 'LiarScript';
    src: url('${liarFontDataUrl}') format('truetype');
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: ${dims.w}px; height: ${totalH}px; overflow: hidden; background: transparent; }
  #orig { position: absolute; left: 0; top: 0; width: ${dims.w}px; height: ${dims.h}px; }
  .strip { position: absolute; left: 0; top: ${baseY}px; width: ${dims.w}px; height: ${stripH}px; }

  /* 3D Curzaoke Brand Crest Pill (124x28) at x=10, y=+8 */
  .crest-pill {
    position: absolute;
    left: 10px; top: 8px;
    width: 124px; height: 28px;
    border-radius: 14px;
    background: linear-gradient(180deg, #1b3170 0%, #0d1a42 52%, #07102a 100%);
    border: 1.5px solid #ecc968;
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.38), inset 0 -2px 3px rgba(0,0,0,0.65);
    display: flex; align-items: center; justify-content: center; gap: 5px;
    padding: 0 8px;
  }
  .crest-pill img { width: 19px; height: 19px; object-fit: contain; filter: drop-shadow(0 1px 2px rgba(0,0,0,0.8)); }
  .crest-pill span {
    font-family: 'LiarScript', cursive;
    font-size: 21px;
    line-height: 1;
    color: #f8e49c;
    text-shadow: 0 1px 2px rgba(0,0,0,0.9);
    margin-top: 1px;
  }

  /* 3D Glossy Bevel Button States (each 78x28) */
  .btn3d {
    position: absolute;
    height: 28px;
    border-radius: 8px;
    font-family: 'Segoe UI', system-ui, sans-serif;
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.02em;
    display: flex; align-items: center; justify-content: center;
  }
  .btn-off {
    background: linear-gradient(180deg, #1d3575 0%, #10204d 50%, #091330 100%);
    border: 1px solid #3b63b8;
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.28), inset 0 -2px 2px rgba(0,0,0,0.6);
    color: #e2efff;
    text-shadow: 0 1px 2px rgba(0,0,0,0.8);
  }
  .btn-over {
    background: linear-gradient(180deg, #2a52b8 0%, #1a3785 50%, #0f2259 100%);
    border: 1px solid #60a5fa;
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.42), inset 0 -2px 2px rgba(0,0,0,0.5);
    color: #ffffff;
    text-shadow: 0 1px 2px rgba(0,0,0,0.8);
  }
  .btn-on-gold {
    background: linear-gradient(180deg, #fae396 0%, #d9a72e 52%, #a87912 100%);
    border: 1px solid #fff3c4;
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.7), inset 0 -2px 3px rgba(92,62,4,0.7);
    color: #050814;
  }
  .btn-on-blue {
    background: linear-gradient(180deg, #38bdf8 0%, #2563eb 52%, #1d4ed8 100%);
    border: 1px solid #bae6fd;
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.55), inset 0 -2px 3px rgba(10,25,80,0.7);
    color: #ffffff;
  }
</style>
</head>
<body>
  <img id="orig" src="${gfxProDataUrl}" />
  <div class="strip">
    <!-- Crest Pill: x=10, y=baseY+8, w=124, h=28 -->
    <div class="crest-pill"><img src="${pickDataUrl}" /><span>Curzaoke</span></div>

    <!-- QR Screen (w=74, h=28): OFF at x=150, OVER at x=150 y+36, ON at x=150 y+72 -->
    <div class="btn3d btn-off" style="left:150px;top:8px;width:74px;">QR Screen</div>
    <div class="btn3d btn-over" style="left:150px;top:44px;width:74px;">QR Screen</div>
    <div class="btn3d btn-on-gold" style="left:150px;top:80px;width:74px;">QR Live</div>

    <!-- Karaoke (w=74, h=28): OFF at x=240, OVER at x=240 y+36, DOWN at x=240 y+72 -->
    <div class="btn3d btn-off" style="left:240px;top:8px;width:74px;color:#f5dc86;">Karaoke</div>
    <div class="btn3d btn-over" style="left:240px;top:44px;width:74px;color:#fff;">Karaoke</div>
    <div class="btn3d btn-on-gold" style="left:240px;top:80px;width:74px;">Karaoke</div>

    <!-- Video (w=66, h=28): OFF at x=330, OVER at x=330 y+36, ON at x=330 y+72 -->
    <div class="btn3d btn-off" style="left:330px;top:8px;width:66px;">Video</div>
    <div class="btn3d btn-over" style="left:330px;top:44px;width:66px;">Video</div>
    <div class="btn3d btn-on-blue" style="left:330px;top:80px;width:66px;">Video On</div>
  </div>
</body>
</html>`;

  const outGfx = path.join(skinStageMetaOutDir, 'gfx-pro.png');
  await renderHtmlToFile(html, dims.w, totalH, outGfx, 'png');
  fs.writeFileSync(
    path.join(skinStageMetaOutDir, 'meta.json'),
    JSON.stringify({ origW: dims.w, origH: dims.h, baseY, totalH }, null, 2)
  );
  console.log(`Extended gfx-pro.png (${dims.w}x${dims.h} -> ${dims.w}x${totalH})`);
}

app.on('window-all-closed', (e) => e.preventDefault());

app.whenReady().then(async () => {
  try {
    await renderHtmlToFile(
      buildStageBgHtml(false),
      1920,
      1080,
      path.join(videoSkinOutDir, 'curzaoke-stage-bg.png'),
      'png'
    );
    await renderHtmlToFile(
      buildStageBgHtml(true),
      1920,
      1080,
      path.join(videoSkinOutDir, 'preview.jpg'),
      'jpeg'
    );
    await buildExtendedGfxPro();
  } catch (err) {
    console.error('Asset render error:', err);
    process.exitCode = 1;
  } finally {
    app.quit();
  }
});

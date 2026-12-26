import { app, BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

const projectRoot = path.resolve(process.cwd());
const pickPngPath = path.join(projectRoot, 'public', 'curzaoke-pick.png');
const liarFontPath = path.join(projectRoot, 'src', 'assets', 'LiarScript.ttf');
const defaultGfxProPath = 'C:\\Users\\Bradl\\OneDrive\\Documents\\VirtualDJ\\Skins\\Default\\gfx-pro.png';

const videoSkinOutDir = path.join(projectRoot, 'public', 'vdj-videoskin', 'Curzaoke Karaoke');
const stageLoopOutDir = path.join(projectRoot, 'public', 'vdj-stage-video');
const skinStageMetaOutDir = path.join(projectRoot, 'build', '_curzaoke-skin-assets');

fs.mkdirSync(videoSkinOutDir, { recursive: true });
fs.mkdirSync(stageLoopOutDir, { recursive: true });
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
  const tmpHtml = path.join(
    skinStageMetaOutDir,
    `_tmp_${Date.now()}_${Math.random().toString(36).slice(2)}.html`
  );
  fs.writeFileSync(tmpHtml, html, 'utf8');
  try {
    await win.loadFile(tmpHtml);
    await win.webContents.executeJavaScript('document.fonts.ready.then(() => true)');
    await new Promise((r) => setTimeout(r, 260));
    const img = await win.webContents.capturePage({ x: 0, y: 0, width, height });
    const buf = format === 'jpeg' ? img.toJPEG(90) : img.toPNG();
    fs.writeFileSync(outFile, buf);
    console.log(`Rendered ${outFile} (${Math.round(buf.length / 1024)} KB)`);
  } finally {
    win.destroy();
    try {
      fs.unlinkSync(tmpHtml);
    } catch {}
  }
}

/**
 * Compact 2-Singer Overlay UI PNG (1920x1080 transparent canvas!).
 * Lets the seamless animated Curzaoke Stage Video play LIVE behind it!
 * Only draws the compact frosted gold 2-singer VIP card at x=1130..1850, y=280..626.
 */
function buildTransparentOverlayUiHtml() {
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
    background: transparent;
    font-family: 'Segoe UI', system-ui, sans-serif;
  }
  .queue-card {
    position: absolute;
    left: 1130px;
    top: 280px;
    width: 720px;
    height: 344px;
    border-radius: 24px;
    background: linear-gradient(165deg, rgba(10, 19, 48, 0.84), rgba(4, 8, 22, 0.9));
    border: 2px solid rgba(236, 201, 104, 0.58);
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.72), inset 0 1px 0 rgba(255, 255, 255, 0.18);
  }
  .queue-header {
    height: 86px;
    padding: 0 28px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    border-bottom: 1.5px solid rgba(236, 201, 104, 0.36);
    background: linear-gradient(180deg, rgba(37, 99, 235, 0.28), rgba(10, 19, 48, 0.08));
    border-radius: 22px 22px 0 0;
  }
  .queue-header-script {
    font-family: 'LiarScript', cursive;
    font-size: 56px;
    line-height: 1.18;
    background: linear-gradient(180deg, #fffdf4 10%, #f5dc86 65%, #d4a62e 100%);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    padding: 4px 16px 6px 4px;
  }
  .queue-pill {
    padding: 6px 16px;
    border-radius: 999px;
    background: linear-gradient(180deg, #2563eb, #1d4ed8);
    border: 1px solid #93c5fd;
    color: #fff;
    font-size: 16px;
    font-weight: 800;
  }
</style>
</head>
<body>
  <div class="queue-card">
    <div class="queue-header">
      <div class="queue-header-script">Up Next on Stage</div>
      <div class="queue-pill">Live Queue</div>
    </div>
  </div>
</body>
</html>`;
}

/**
 * Full 1920x1080 Static Preview JPEG (shows animated Curzaoke stage + compact 2-singer card + On My Way timer!).
 */
function buildPreviewHtml() {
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
    width: 1920px; height: 1080px; overflow: hidden;
    background: #040818; font-family: 'Segoe UI', system-ui, sans-serif; color: #fff;
  }
  .stage {
    position: relative; width: 1920px; height: 1080px;
    background:
      radial-gradient(ellipse 68% 58% at 24% 16%, rgba(37, 99, 235, 0.45), transparent 64%),
      radial-gradient(ellipse 62% 55% at 84% 12%, rgba(236, 201, 104, 0.24), transparent 60%),
      radial-gradient(ellipse 52% 46% at 50% 96%, rgba(30, 64, 175, 0.36), transparent 68%),
      linear-gradient(160deg, #040818 0%, #07102a 48%, #030614 100%);
  }
  .brand-col {
    position: absolute; left: 120px; top: 185px; width: 880px;
    display: flex; flex-direction: column; align-items: center; text-align: center;
  }
  .pick-img { width: 270px; height: 270px; object-fit: contain; filter: drop-shadow(0 0 42px rgba(59,130,246,0.65)) drop-shadow(0 20px 38px rgba(0,0,0,0.8)); }
  .brand-script {
    font-family: 'LiarScript', cursive; font-size: 162px; line-height: 1.18;
    background: linear-gradient(180deg, #fffdf4 8%, #f8e49c 55%, #cf9a24 100%);
    -webkit-background-clip: text; -webkit-text-fill-color: transparent;
    padding: 8px 34px 18px; margin-bottom: -16px;
  }
  .brand-tag { font-family: 'LiarScript', cursive; font-size: 56px; color: #dbeafe; }
  .cta-pill {
    margin-top: 32px; padding: 15px 38px; border-radius: 999px;
    background: linear-gradient(180deg, rgba(22, 42, 94, 0.92), rgba(8, 15, 38, 0.96));
    border: 2px solid rgba(236, 201, 104, 0.65); font-size: 26px; font-weight: 700; color: #f8e49c;
  }
  .queue-card {
    position: absolute; left: 1130px; top: 280px; width: 720px; height: 344px; border-radius: 24px;
    background: linear-gradient(165deg, rgba(10, 19, 48, 0.86), rgba(4, 8, 22, 0.92));
    border: 2px solid rgba(236, 201, 104, 0.58);
  }
  .queue-header {
    height: 86px; padding: 0 28px; display: flex; align-items: center; justify-content: space-between;
    border-bottom: 1.5px solid rgba(236, 201, 104, 0.36);
  }
  .queue-header-script {
    font-family: 'LiarScript', cursive; font-size: 56px; line-height: 1.18;
    background: linear-gradient(180deg, #fffdf4 10%, #f5dc86 65%, #d4a62e 100%);
    -webkit-background-clip: text; -webkit-text-fill-color: transparent; padding: 4px 14px;
  }
  .row {
    margin: 18px 24px 0; height: 102px; border-radius: 16px; padding: 14px 20px;
    display: flex; align-items: center; gap: 18px;
  }
  .row-gold { background: rgba(16, 30, 74, 0.92); border: 2px solid #ecc968; }
  .row-blue { background: rgba(12, 22, 54, 0.88); border: 1.5px solid rgba(96, 165, 250, 0.45); }
  .badge {
    width: 112px; height: 52px; border-radius: 12px; display: grid; place-items: center;
    font-size: 18px; font-weight: 900; flex-shrink: 0;
  }
  .coming-pill {
    position: absolute; left: 1130px; top: 648px; width: 720px; height: 76px; border-radius: 18px;
    background: linear-gradient(135deg, rgba(6, 78, 59, 0.92), rgba(10, 24, 52, 0.95));
    border: 2px solid #34d399; display: flex; align-items: center; justify-content: center;
    font-size: 28px; font-weight: 800; color: #a7f3d0;
  }
</style>
</head>
<body>
  <div class="stage">
    <div class="brand-col">
      <img src="${pickDataUrl}" class="pick-img" />
      <div class="brand-script">Curzaoke</div>
      <div class="brand-tag">everybody's a star</div>
      <div class="cta-pill">Scan the QR Code to Request Your Song</div>
    </div>
    <div class="queue-card">
      <div class="queue-header">
        <div class="queue-header-script">Up Next on Stage</div>
      </div>
      <div class="row row-gold">
        <div class="badge" style="background:#ecc968;color:#050814;">STAGE</div>
        <div><div style="font-size:28px;font-weight:800;color:#f8e49c;">Brad — Crazy</div><div style="font-size:20px;color:#93c5fd;">Patsy Cline</div></div>
      </div>
      <div class="row row-blue">
        <div class="badge" style="background:#2563eb;color:#fff;">NEXT</div>
        <div><div style="font-size:26px;font-weight:800;color:#fff;">Sarah — Mr. Brightside</div><div style="font-size:20px;color:#93c5fd;">The Killers</div></div>
      </div>
    </div>
    <div class="coming-pill">On Their Way: Brad  •  0:48</div>
  </div>
</body>
</html>`;
}

/**
 * Renders a mathematically SEAMLESS 10-second 1080p looping Curzaoke Stage Video!
 * Uses real LiarScript.ttf + real curzaoke-pick.png + smooth sweeping sapphire/gold spotlights
 * and drifting bokeh orbs that loop perfectly with ZERO AI warping and ZERO seam!
 */
async function renderSeamlessStageVideo() {
  const win = new BrowserWindow({
    width: 1280,
    height: 720,
    show: false,
    frame: false,
    backgroundColor: '#040818',
    webPreferences: {
      offscreen: false,
      backgroundThrottling: false,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  @font-face {
    font-family: 'LiarScript';
    src: url('${liarFontDataUrl}') format('truetype');
  }
  html, body { margin: 0; padding: 0; background: #040818; overflow: hidden; }
  canvas { display: block; width: 1280px; height: 720px; }
</style>
</head>
<body>
<canvas id="c" width="1920" height="1080"></canvas>
<script>
  const pickImg = new Image();
  pickImg.src = '${pickDataUrl}';

  window.__renderSeamlessLoop = async () => {
    await document.fonts.ready;
    if (!pickImg.complete) {
      await new Promise((r) => { pickImg.onload = r; });
    }

    const canvas = document.getElementById('c');
    const ctx = canvas.getContext('2d');
    const W = 1920, H = 1080;

    // Pick best native MP4 (H.264) codec supported by Electron Chromium, falling back to VP9 WebM
    const candidates = [
      { mime: 'video/mp4;codecs=avc1.640028', ext: 'mp4' },
      { mime: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
      { mime: 'video/mp4', ext: 'mp4' },
      { mime: 'video/webm;codecs=vp9', ext: 'webm' },
      { mime: 'video/webm;codecs=vp8', ext: 'webm' },
    ];
    const picked = candidates.find((c) => MediaRecorder.isTypeSupported(c.mime)) || { mime: 'video/webm', ext: 'webm' };

    const stream = canvas.captureStream(30);
    const recorder = new MediaRecorder(stream, {
      mimeType: picked.mime,
      videoBitsPerSecond: 4_500_000,
    });
    const chunks = [];
    recorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };

    // Deterministic bokeh particles that wrap seamlessly over 1 full cycle!
    const orbs = Array.from({ length: 28 }, (_, i) => ({
      x: ((i * 197.3) % 1920),
      y0: ((i * 139.7) % 1080),
      r: 22 + ((i * 37) % 68),
      gold: i % 2 === 0,
      phase: (i / 28) * Math.PI * 2,
      speedY: (1 + (i % 3)) * 180, // wraps cleanly by H (1080) or multiple
    }));

    function drawFrame(tNorm) {
      const ang = tNorm * Math.PI * 2; // 0 -> 2PI seamlessly!

      // 1. Deep Midnight Sapphire Stage Gradient
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#030716');
      bg.addColorStop(0.5, '#071230');
      bg.addColorStop(1, '#020512');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // 2. Smooth Sweeping Stage Spotlight Beams (pure sin/cos -> 100% seamless loop!)
      const drawBeam = (ox, oy, baseAngle, sweepAmp, phase, colorInner, width) => {
        ctx.save();
        ctx.translate(ox, oy);
        ctx.rotate(baseAngle + Math.sin(ang + phase) * sweepAmp);
        const grad = ctx.createLinearGradient(0, 0, 0, 1450);
        grad.addColorStop(0, colorInner);
        grad.addColorStop(0.55, colorInner.replace(/0\\.\\d+\\)$/, '0.07)'));
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(-width * 0.25, 0);
        ctx.lineTo(width * 0.25, 0);
        ctx.lineTo(width, 1450);
        ctx.lineTo(-width, 1450);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      };

      drawBeam(220, -60, -0.32, 0.14, 0, 'rgba(56, 189, 248, 0.24)', 340);
      drawBeam(920, -80, 0.04, 0.12, 2.1, 'rgba(37, 99, 235, 0.20)', 380);
      drawBeam(1680, -60, 0.34, 0.15, 4.2, 'rgba(245, 220, 134, 0.22)', 350);

      // 3. Drifting Golden & Sapphire Bokeh Particles (seamless modulo wrap!)
      for (const o of orbs) {
        const y = ((o.y0 - tNorm * 1080) % 1080 + 1080) % 1080;
        const x = o.x + Math.sin(ang + o.phase) * 34;
        const alpha = 0.12 + 0.10 * (0.5 + 0.5 * Math.sin(ang * 2 + o.phase));
        const g = ctx.createRadialGradient(x, y, 2, x, y, o.r);
        g.addColorStop(0, o.gold ? \`rgba(248, 228, 156, \${alpha})\` : \`rgba(96, 165, 250, \${alpha})\`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, o.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 4. Stage Floor & Gold Horizon Line
      const floorGrad = ctx.createLinearGradient(0, 860, 0, H);
      floorGrad.addColorStop(0, 'rgba(236, 201, 104, 0.09)');
      floorGrad.addColorStop(0.22, 'rgba(10, 20, 52, 0.72)');
      floorGrad.addColorStop(1, 'rgba(2, 5, 14, 0.96)');
      ctx.fillStyle = floorGrad;
      ctx.fillRect(0, 860, W, 220);
      ctx.strokeStyle = 'rgba(236, 201, 104, 0.28)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 860);
      ctx.lineTo(W, 860);
      ctx.stroke();

      // Subtle Luxury Gold Outer Border
      ctx.strokeStyle = 'rgba(236, 201, 104, 0.22)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(26, 26, W - 52, H - 52, 28);
      ctx.stroke();

      // 5. Left Centerpiece: Gently Breathing Curzaoke Sapphire Pick + Title-Case Liar Script!
      const cx = 540;
      const pulse = 1 + 0.025 * Math.sin(ang);
      const auraR = 235 + 22 * Math.sin(ang);
      const aura = ctx.createRadialGradient(cx, 320, 20, cx, 320, auraR);
      aura.addColorStop(0, 'rgba(37, 99, 235, 0.58)');
      aura.addColorStop(0.55, 'rgba(236, 201, 104, 0.18)');
      aura.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(cx, 320, auraR, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(cx, 316);
      ctx.scale(pulse, pulse);
      ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
      ctx.shadowBlur = 32;
      ctx.shadowOffsetY = 18;
      ctx.drawImage(pickImg, -135, -135, 270, 270);
      ctx.restore();

      // "Curzaoke" in Genuine Title-Case Liar Script (Liquid Gold Gradient + Shimmer Sweep!)
      ctx.save();
      ctx.font = "400 158px 'LiarScript'";
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const shimmerX = cx + Math.sin(ang) * 240;
      const titleGrad = ctx.createLinearGradient(shimmerX - 240, 470, shimmerX + 240, 620);
      titleGrad.addColorStop(0, '#cf9a24');
      titleGrad.addColorStop(0.45, '#fffdf4');
      titleGrad.addColorStop(0.65, '#f8e49c');
      titleGrad.addColorStop(1, '#c8921e');
      ctx.shadowColor = 'rgba(0,0,0,0.78)';
      ctx.shadowBlur = 24;
      ctx.shadowOffsetY = 10;
      ctx.fillStyle = titleGrad;
      ctx.fillText('Curzaoke', cx, 555);
      ctx.restore();

      // "everybody's a star" in Liar Script
      ctx.save();
      ctx.font = "400 56px 'LiarScript'";
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#dbeafe';
      ctx.shadowColor = 'rgba(0,0,0,0.8)';
      ctx.shadowBlur = 16;
      ctx.fillText("everybody's a star", cx, 660);
      ctx.restore();

      // Sleek 3D Gold-Trimmed Pill CTA
      ctx.save();
      const pillW = 600, pillH = 66, pillX = cx - pillW / 2, pillY = 724;
      const pGrad = ctx.createLinearGradient(pillX, pillY, pillX, pillY + pillH);
      pGrad.addColorStop(0, 'rgba(24, 46, 102, 0.92)');
      pGrad.addColorStop(1, 'rgba(8, 15, 38, 0.96)');
      ctx.fillStyle = pGrad;
      ctx.strokeStyle = 'rgba(236, 201, 104, 0.72)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(pillX, pillY, pillW, pillH, 33);
      ctx.fill();
      ctx.stroke();
      ctx.font = "700 26px 'Segoe UI', sans-serif";
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f8e49c';
      ctx.fillText('Scan the QR Code to Request Your Song', cx, pillY + pillH / 2 + 1);
      ctx.restore();
    }

    const totalFrames = 240; // 8 seconds at true 30fps -> mathematically seamless loop!
    recorder.start(250);
    for (let f = 0; f < totalFrames; f++) {
      drawFrame(f / totalFrames);
      await new Promise((r) => setTimeout(r, 33));
    }

    const donePromise = new Promise((resolve) => { recorder.onstop = resolve; });
    recorder.stop();
    await donePromise;

    const blob = new Blob(chunks, { type: picked.mime });
    const ab = await blob.arrayBuffer();
    const bytes = new Uint8Array(ab);
    let bin = '';
    const chunkSz = 32768;
    for (let i = 0; i < bytes.length; i += chunkSz) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSz));
    }
    return { base64: btoa(bin), ext: picked.ext, mime: picked.mime };
  };
</script>
</body>
</html>`;

  const tmpHtml = path.join(skinStageMetaOutDir, '_video_loop.html');
  fs.writeFileSync(tmpHtml, html, 'utf8');
  try {
    await win.loadFile(tmpHtml);
    const res = await win.webContents.executeJavaScript('window.__renderSeamlessLoop()');
    const buf = Buffer.from(res.base64, 'base64');
    const outFile = path.join(stageLoopOutDir, `curzaoke-stage-loop.${res.ext}`);
    fs.writeFileSync(outFile, buf);
    console.log(`Rendered seamless stage video: ${outFile} (${Math.round(buf.length / 1024)} KB, ${res.mime})`);
  } finally {
    win.destroy();
    try {
      fs.unlinkSync(tmpHtml);
    } catch {}
  }
}

async function buildExtendedGfxPro() {
  if (!gfxProDataUrl) {
    console.warn('Default gfx-pro.png not found — skipping extended sprite sheet');
    return;
  }
  const probeWin = new BrowserWindow({
    width: 100,
    height: 100,
    show: false,
    webPreferences: { offscreen: true, contextIsolation: true },
  });
  const tmpProbe = path.join(skinStageMetaOutDir, '_probe.html');
  fs.writeFileSync(tmpProbe, `<html><body><img id="i" src="${gfxProDataUrl}" /></body></html>`, 'utf8');
  await probeWin.loadFile(tmpProbe);
  try {
    fs.unlinkSync(tmpProbe);
  } catch {}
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

  .crest-pill {
    position: absolute; left: 10px; top: 8px; width: 124px; height: 28px; border-radius: 14px;
    background: linear-gradient(180deg, #213d8a 0%, #10204d 52%, #07102a 100%);
    border: 1.5px solid #f5dc86;
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.48), inset 0 -2px 3px rgba(0,0,0,0.7);
    display: flex; align-items: center; justify-content: center; gap: 5px; padding: 0 8px;
  }
  .crest-pill img { width: 19px; height: 19px; object-fit: contain; filter: drop-shadow(0 1px 2px rgba(0,0,0,0.85)); }
  .crest-pill span {
    font-family: 'LiarScript', cursive; font-size: 21px; line-height: 1; color: #f8e49c;
    text-shadow: 0 1px 2px rgba(0,0,0,0.9); margin-top: 1px;
  }
  .btn3d {
    position: absolute; height: 28px; border-radius: 9px;
    font-family: 'Segoe UI', system-ui, sans-serif; font-size: 11px; font-weight: 800;
    letter-spacing: 0.02em; display: flex; align-items: center; justify-content: center;
  }
  .btn-off {
    background: linear-gradient(180deg, #223f8f 0%, #122459 50%, #091330 100%);
    border: 1px solid #4c78db;
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.34), inset 0 -2px 3px rgba(0,0,0,0.68);
    color: #e6f2ff; text-shadow: 0 1px 2px rgba(0,0,0,0.85);
  }
  .btn-over {
    background: linear-gradient(180deg, #3262db 0%, #1d409e 50%, #112661 100%);
    border: 1px solid #93c5fd;
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.48), inset 0 -2px 3px rgba(0,0,0,0.55);
    color: #ffffff; text-shadow: 0 1px 2px rgba(0,0,0,0.85);
  }
  .btn-on-gold {
    background: linear-gradient(180deg, #fff0b3 0%, #dfb036 52%, #a87912 100%);
    border: 1px solid #fff8d6;
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.8), inset 0 -2px 3px rgba(92,62,4,0.72);
    color: #050814;
  }
  .btn-on-blue {
    background: linear-gradient(180deg, #60d5ff 0%, #2563eb 52%, #1d4ed8 100%);
    border: 1px solid #bae6fd;
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.62), inset 0 -2px 3px rgba(10,25,80,0.72);
    color: #ffffff;
  }
</style>
</head>
<body>
  <img id="orig" src="${gfxProDataUrl}" />
  <div class="strip">
    <div class="crest-pill"><img src="${pickDataUrl}" /><span>Curzaoke</span></div>

    <div class="btn3d btn-off" style="left:150px;top:8px;width:74px;">QR Screen</div>
    <div class="btn3d btn-over" style="left:150px;top:44px;width:74px;">QR Screen</div>
    <div class="btn3d btn-on-gold" style="left:150px;top:80px;width:74px;">QR Live</div>

    <div class="btn3d btn-off" style="left:240px;top:8px;width:74px;color:#f8e49c;">Karaoke</div>
    <div class="btn3d btn-over" style="left:240px;top:44px;width:74px;color:#fff;">Karaoke</div>
    <div class="btn3d btn-on-gold" style="left:240px;top:80px;width:74px;">Karaoke</div>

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
    // 1. Transparent compact 2-singer card overlay (lets animated stage video shine live behind it!)
    await renderHtmlToFile(
      buildTransparentOverlayUiHtml(),
      1920,
      1080,
      path.join(videoSkinOutDir, 'curzaoke-overlay-ui.png'),
      'png'
    );
    // 2. Preview JPEG for VirtualDJ VideoSkin chooser
    await renderHtmlToFile(
      buildPreviewHtml(),
      1920,
      1080,
      path.join(videoSkinOutDir, 'preview.jpg'),
      'jpeg'
    );
    // 3. Seamless 8-second looping 1080p Curzaoke Stage Video!
    await renderSeamlessStageVideo();
    // 4. Upgraded 3D Pro skin sprite sheet
    await buildExtendedGfxPro();
  } catch (err) {
    console.error('Asset render error:', err);
    process.exitCode = 1;
  } finally {
    app.quit();
  }
});

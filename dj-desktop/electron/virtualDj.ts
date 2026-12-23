import { app, BrowserWindow, net } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';

export interface VdjQueueTrack {
  id: string;
  singerName: string;
  artist: string;
  songTitle: string;
  filePath: string;
}

function escapeXmlTag(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\r?\n/g, ' ')
    .trim();
}

export function getDefaultVirtualDjDir(): string {
  return path.join(app.getPath('documents'), 'VirtualDJ');
}

export function buildExtVdjLine(item: VdjQueueTrack): string {
  const singer = escapeXmlTag(item.singerName || 'Guest');
  const artist = escapeXmlTag(item.artist || '');
  const title = escapeXmlTag(item.songTitle || '');
  return `#EXTVDJ:<singer>${singer}</singer><artist>${artist}</artist><title>${title}</title><remix>Karaoke</remix>`;
}

/**
 * Writes VirtualDJ's native #EXTVDJ:<singer> playlist so VirtualDJ's Playlists
 * and Karaoke Sideview automatically receive both Singer Name and Song Path.
 */
export async function syncVirtualDjKaraokePlaylist(
  vdjRootDir: string,
  queue: VdjQueueTrack[]
): Promise<{ playlistPath: string; count: number }> {
  const baseDir = vdjRootDir.trim() || getDefaultVirtualDjDir();
  const playlistsDir = path.join(baseDir, 'Playlists');
  await fs.mkdir(playlistsDir, { recursive: true });

  const playlistPath = path.join(playlistsDir, 'Curzaoke Live Queue.m3u');
  const lines: string[] = ['#EXTM3U'];

  for (const item of queue) {
    if (!item.filePath) continue;
    lines.push(buildExtVdjLine(item));
    lines.push(item.filePath);
  }

  await fs.writeFile(playlistPath, `${lines.join('\r\n')}\r\n`, 'utf8');
  return { playlistPath, count: queue.filter((q) => Boolean(q.filePath)).length };
}

/**
 * Generates a single-track .m3u drop file tagged with #EXTVDJ:<singer>...</singer>
 * so dragging a request card into VirtualDJ's Karaoke Sideview imports both
 * the song AND the singer's name in one drag!
 */
export async function createSingleTrackVdjDropFile(
  vdjRootDir: string,
  item: VdjQueueTrack
): Promise<string> {
  const baseDir = vdjRootDir.trim() || getDefaultVirtualDjDir();
  const dropDir = path.join(baseDir, 'Playlists', '_Curzaoke Drop');
  await fs.mkdir(dropDir, { recursive: true });

  const safeId = item.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || String(Date.now());
  const dropPath = path.join(dropDir, `${safeId}.m3u`);
  const content = `#EXTM3U\r\n${buildExtVdjLine(item)}\r\n${item.filePath}\r\n`;
  await fs.writeFile(dropPath, content, 'utf8');
  return dropPath;
}

/**
 * Sends a VDJScript command via VirtualDJ's official Network Control plugin
 * (Settings -> Extensions -> Network Control, default http://127.0.0.1:80).
 */
export async function executeVirtualDjScript(
  networkUrl: string,
  script: string
): Promise<{ ok: boolean; responseText: string }> {
  const base = networkUrl.trim().replace(/\/+$/, '');
  if (!base) {
    throw new Error('Set VirtualDJ Network Control URL in Settings (e.g. http://127.0.0.1:80).');
  }
  const url = `${base}/execute?script=${encodeURIComponent(script)}`;
  const res = await net.fetch(url, { method: 'GET' });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`VirtualDJ returned HTTP ${res.status}: ${text.slice(0, 120)}`);
  }
  return { ok: true, responseText: text };
}

export async function testVirtualDjConnection(
  networkUrl: string
): Promise<{ ok: boolean; version: string }> {
  const base = networkUrl.trim().replace(/\/+$/, '');
  if (!base) throw new Error('VirtualDJ Network Control URL is empty.');
  const res = await net.fetch(`${base}/query?script=get_version`, { method: 'GET' });
  const text = (await res.text()).trim();
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return { ok: true, version: text || 'Connected' };
}

async function renderHtmlToPng(html: string, width: number, height: number, outPath: string): Promise<void> {
  const win = new BrowserWindow({
    width,
    height,
    show: false,
    transparent: true,
    frame: false,
    webPreferences: {
      offscreen: true,
      sandbox: true,
    },
  });

  try {
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    // Give images a brief frame to decode cleanly
    await new Promise((r) => setTimeout(r, 180));
    const image = await win.webContents.capturePage({ x: 0, y: 0, width, height });
    await fs.writeFile(outPath, image.toPNG());
  } finally {
    win.destroy();
  }
}

/**
 * Exports two ready-to-use PNG graphics straight into Documents\VirtualDJ\Curzaoke Overlay\:
 * 1. Curzaoke-QR-Corner.png (360x440) -> Use in VirtualDJ Video Logo / Sampler overlay
 * 2. Curzaoke-QR-Screen-1080p.png (1920x1080) -> Use in VirtualDJ Slideshow / Karaoke Background
 */
export async function exportVirtualDjQrOverlays(params: {
  vdjRootDir: string;
  djName: string;
  guestUrlDisplay: string;
  qrDataUrl: string;
  pin: string;
  pinRequired: boolean;
  logoDataUrl: string;
}): Promise<{ cornerPath: string; screenPath: string; overlayDir: string }> {
  const baseDir = params.vdjRootDir.trim() || getDefaultVirtualDjDir();
  const overlayDir = path.join(baseDir, 'Curzaoke Overlay');
  await fs.mkdir(overlayDir, { recursive: true });

  const cornerPath = path.join(overlayDir, 'Curzaoke-QR-Corner.png');
  const screenPath = path.join(overlayDir, 'Curzaoke-QR-Screen-1080p.png');

  const safeName = escapeXmlTag(params.djName || 'Curzaoke');
  const safeUrl = escapeXmlTag(params.guestUrlDisplay.replace(/^https?:\/\//i, ''));
  const safePin = escapeXmlTag(params.pin || '');
  const pinBadge =
    params.pinRequired && safePin
      ? `<div class="pin">PIN: ${safePin}</div>`
      : `<div class="sub">everybody's a star</div>`;

  const cornerHtml = `<!doctype html>
<html>
<head><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { width: 360px; height: 440px; background: transparent; font-family: 'Segoe UI', sans-serif; display: flex; align-items: center; justify-content: center; }
  .card { width: 344px; height: 424px; border-radius: 26px; background: linear-gradient(155deg, rgba(12, 22, 52, 0.96), rgba(5, 8, 20, 0.96)); border: 3px solid #d4af37; padding: 16px; display: flex; flex-direction: column; align-items: center; justify-content: space-between; text-align: center; box-shadow: 0 14px 32px rgba(0,0,0,0.65); }
  .top { display: flex; align-items: center; gap: 10px; }
  .logo { width: 46px; height: 46px; object-fit: contain; filter: drop-shadow(0 4px 10px rgba(37, 99, 235, 0.7)); }
  .title { font-size: 22px; font-weight: 900; color: #f5dc86; letter-spacing: 0.04em; text-transform: uppercase; }
  .scan { font-size: 13px; font-weight: 800; color: #cbd5f5; letter-spacing: 0.14em; text-transform: uppercase; margin-top: 2px; }
  .qr-box { background: #fff; padding: 10px; border-radius: 16px; border: 3px solid #e5c158; }
  .qr { width: 224px; height: 224px; display: block; }
  .pin { font-size: 22px; font-weight: 900; color: #070a14; background: linear-gradient(135deg, #f3dc85, #c69523); padding: 4px 18px; border-radius: 999px; letter-spacing: 0.14em; }
  .sub { font-size: 14px; font-style: italic; color: #e5c158; font-weight: 600; }
  .url { font-size: 12px; color: #94a3c4; font-weight: 600; }
</style></head>
<body>
  <div class="card">
    <div class="top">
      ${params.logoDataUrl ? `<img class="logo" src="${params.logoDataUrl}" />` : ''}
      <div>
        <div class="title">${safeName}</div>
        <div class="scan">SCAN TO REQUEST</div>
      </div>
    </div>
    <div class="qr-box"><img class="qr" src="${params.qrDataUrl}" /></div>
    ${pinBadge}
    <div class="url">${safeUrl}</div>
  </div>
</body></html>`;

  const screenHtml = `<!doctype html>
<html>
<head><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { width: 1920px; height: 1080px; background: radial-gradient(ellipse 80% 70% at 50% 20%, #152b69 0%, #050814 75%); color: #f8fafc; font-family: 'Segoe UI', sans-serif; display: flex; align-items: center; justify-content: center; gap: 110px; padding: 80px; }
  .left { display: flex; flex-direction: column; align-items: flex-start; max-width: 820px; }
  .logo { width: 250px; height: 250px; object-fit: contain; margin-bottom: 24px; filter: drop-shadow(0 0 42px rgba(59, 130, 246, 0.75)) drop-shadow(0 18px 36px rgba(0,0,0,0.75)); }
  .kicker { font-size: 26px; font-weight: 800; letter-spacing: 0.24em; color: #e5c158; margin-bottom: 12px; }
  h1 { font-size: 98px; font-weight: 900; line-height: 1; color: #fff; margin-bottom: 14px; }
  .tag { font-size: 42px; font-style: italic; color: #f1d67a; margin-bottom: 34px; }
  .cta { font-size: 34px; color: #cbd5f5; line-height: 1.4; }
  .right { display: flex; flex-direction: column; align-items: center; background: rgba(12, 20, 44, 0.88); border: 4px solid #d4af37; border-radius: 40px; padding: 44px; box-shadow: 0 36px 90px rgba(0,0,0,0.65); }
  .qr-box { background: #fff; padding: 24px; border-radius: 28px; border: 5px solid #e5c158; margin-bottom: 28px; }
  .qr { width: 460px; height: 460px; display: block; }
  .pin { font-size: 52px; font-weight: 900; color: #070a14; background: linear-gradient(135deg, #f3dc85, #c69523); padding: 12px 44px; border-radius: 999px; letter-spacing: 0.18em; margin-bottom: 18px; }
  .sub { font-size: 34px; font-weight: 700; color: #e5c158; margin-bottom: 16px; }
  .url { font-size: 30px; color: #94a3c4; font-weight: 700; }
</style></head>
<body>
  <div class="left">
    ${params.logoDataUrl ? `<img class="logo" src="${params.logoDataUrl}" />` : ''}
    <div class="kicker">THE CURZAOKE COLLECTION</div>
    <h1>${safeName}</h1>
    <div class="tag">everybody's a star</div>
    <div class="cta">Point your phone camera at the QR code to search our songbook, preview tracks, and send your karaoke request straight to the booth!</div>
  </div>
  <div class="right">
    <div class="qr-box"><img class="qr" src="${params.qrDataUrl}" /></div>
    ${params.pinRequired && safePin ? `<div class="pin">PIN: ${safePin}</div>` : `<div class="sub">SCAN TO REQUEST</div>`}
    <div class="url">${safeUrl}</div>
  </div>
</body></html>`;

  await Promise.all([
    renderHtmlToPng(cornerHtml, 360, 440, cornerPath),
    renderHtmlToPng(screenHtml, 1920, 1080, screenPath),
  ]);

  return { cornerPath, screenPath, overlayDir };
}

/**
 * 1-Click VirtualDJ Folder Pack Installer:
 * Creates all Curzaoke folders & native #EXTVDJ queue files right inside
 * Documents\VirtualDJ\ so VirtualDJ sees everything natively without any risky C++ DLL plugins.
 */
export async function installVirtualDjFolderPack(vdjRootDir: string): Promise<{
  vdjDir: string;
  requestsDir: string;
  playlistPath: string;
  overlayDir: string;
  guidePath: string;
}> {
  const vdjDir = vdjRootDir.trim() || getDefaultVirtualDjDir();
  const playlistsDir = path.join(vdjDir, 'Playlists');
  const requestsDir = path.join(vdjDir, 'Curzaoke Requests');
  const overlayDir = path.join(vdjDir, 'Curzaoke Overlay');

  await Promise.all([
    fs.mkdir(playlistsDir, { recursive: true }),
    fs.mkdir(requestsDir, { recursive: true }),
    fs.mkdir(overlayDir, { recursive: true }),
  ]);

  const playlistPath = path.join(playlistsDir, 'Curzaoke Live Queue.m3u');
  try {
    await fs.access(playlistPath);
  } catch {
    await fs.writeFile(playlistPath, '#EXTM3U\r\n', 'utf8');
  }

  const guidePath = path.join(vdjDir, 'Curzaoke-VirtualDJ-QuickGuide.txt');
  const guide = [
    '=============================================================',
    '  CURZAOKE COLLECTION — VIRTUALDJ INTEGRATION QUICK GUIDE',
    '=============================================================',
    '',
    '1. KARAOKE QUEUE WITH SINGER NAMES (#EXTVDJ):',
    '   - Inside VirtualDJ, open: Playlists -> Curzaoke Live Queue',
    '   - Every approved song automatically appears here WITH the Singer Name!',
    '   - You can also drag any green "Drag to VDJ Karaoke" pill straight',
    '     into VirtualDJ\'s Karaoke Sideview to import Song + Singer Name.',
    '',
    '2. DOWNLOADED REQUESTS FOLDER:',
    `   - Pin this folder in VirtualDJ's browser: ${requestsDir}`,
    '   - New YouTube karaoke downloads land here ready to play!',
    '',
    '3. LIVE QR CODE ON YOUR KARAOKE TV / VIDEO SCREEN:',
    '   - Option A (Zero VDJ config): Click "Float QR on 2nd Screen (TV)"',
    '     inside Curzaoke -> QR & Gig Controls.',
    '   - Option B (Native VDJ Video Logo): In VirtualDJ go to',
    '     Settings -> Options -> Video -> Video Logo and select:',
    `     ${path.join(overlayDir, 'Curzaoke-QR-Corner.png')}`,
    '   - Option C (Between-Singers Background): Point VirtualDJ Slideshow to:',
    `     ${path.join(overlayDir, 'Curzaoke-QR-Screen-1080p.png')}`,
    '',
    '4. OPTIONAL 1-CLICK "SEND TO VDJ" (VirtualDJ Pro):',
    '   - In VirtualDJ: Settings -> Extensions -> enable "Network Control"',
    '   - Then click "Test VDJ" in Curzaoke Settings!',
    '',
  ].join('\r\n');

  await fs.writeFile(guidePath, guide, 'utf8');
  return { vdjDir, requestsDir, playlistPath, overlayDir, guidePath };
}

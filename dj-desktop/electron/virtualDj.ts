import { app, BrowserWindow, net } from 'electron';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

export interface VdjQueueTrack {
  id: string;
  singerName: string;
  artist: string;
  songTitle: string;
  filePath: string;
  comment?: string;
}

export type VdjQueueTarget = 'karaoke' | 'sidelist' | 'decks';

function escapeXmlTag(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\r?\n/g, ' ')
    .trim();
}

export function getDefaultVirtualDjDir(): string {
  // VirtualDJ 2024-2026 stores data in %LOCALAPPDATA%\VirtualDJ (outside OneDrive!)
  const localAppData =
    process.env.LOCALAPPDATA || path.join(app.getPath('appData'), '..', 'Local');
  const localVdjDir = path.join(localAppData, 'VirtualDJ');
  if (fsSync.existsSync(localVdjDir)) {
    return localVdjDir;
  }
  const docsVdjDir = path.join(app.getPath('documents'), 'VirtualDJ');
  // Avoid OneDrive-locked Documents\VirtualDJ if it's not writable
  try {
    if (fsSync.existsSync(docsVdjDir)) {
      fsSync.accessSync(docsVdjDir, fsSync.constants.W_OK);
      return docsVdjDir;
    }
  } catch {
    return localVdjDir;
  }
  return docsVdjDir;
}

async function ensureWritableDir(preferredDir: string, fallbackSubdir: string): Promise<string> {
  try {
    await fs.mkdir(preferredDir, { recursive: true });
    const probe = path.join(preferredDir, `.curzaoke-write-test-${Date.now()}`);
    await fs.writeFile(probe, 'ok', 'utf8');
    await fs.unlink(probe).catch(() => {});
    return preferredDir;
  } catch {
    const localAppData =
      process.env.LOCALAPPDATA || path.join(app.getPath('appData'), '..', 'Local');
    const localFallback = path.join(localAppData, 'VirtualDJ', fallbackSubdir);
    try {
      await fs.mkdir(localFallback, { recursive: true });
      return localFallback;
    } catch {
      const appFallback = path.join(app.getPath('userData'), 'VirtualDJ', fallbackSubdir);
      await fs.mkdir(appFallback, { recursive: true });
      return appFallback;
    }
  }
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
  const playlistsDir = await ensureWritableDir(path.join(baseDir, 'Playlists'), 'Playlists');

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
  const dropDir = await ensureWritableDir(
    path.join(baseDir, 'Playlists', '_Curzaoke Drop'),
    path.join('Playlists', '_Curzaoke Drop')
  );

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
    throw new Error('Set VirtualDJ Network Control URL in Settings (e.g. http://127.0.0.1:8085).');
  }

  // Prefer POST /execute with raw text/plain body (official VirtualDJ Network Control spec — avoids URL encoding glitches)
  let res = await net.fetch(`${base}/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    body: script,
  });

  // Fallback to GET /execute?script=... for older servers or local simulator
  if (res.status === 404 || res.status === 405) {
    const url = `${base}/execute?script=${encodeURIComponent(script)}`;
    res = await net.fetch(url, { method: 'GET' });
  }

  const text = await res.text();
  if (!res.ok) {
    throw new Error(`VirtualDJ returned HTTP ${res.status}: ${text.slice(0, 120)}`);
  }
  return { ok: true, responseText: text };
}

export async function queryVirtualDjScript(
  networkUrl: string,
  script: string,
  timeoutMs = 1500
): Promise<string> {
  const base = networkUrl.trim().replace(/\/+$/, '');
  if (!base) {
    throw new Error('VirtualDJ Network Control URL is empty.');
  }

  let res = await net.fetch(`${base}/query`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    body: script,
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (res.status === 404 || res.status === 405) {
    res = await net.fetch(`${base}/query?script=${encodeURIComponent(script)}`, {
      method: 'GET',
      signal: AbortSignal.timeout(timeoutMs),
    });
  }

  const text = (await res.text()).trim();
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  // VirtualDJ often returns quoted strings like "C:\path\song.mp4" — unwrap cleanly
  return text.replace(/^"(.*)"$/, '$1').trim();
}

export async function testVirtualDjConnection(
  networkUrl: string
): Promise<{ ok: boolean; version: string }> {
  const text = await queryVirtualDjScript(networkUrl, 'get_version', 2500);
  return { ok: true, version: text || 'Connected' };
}

export interface VdjDeckSnapshot {
  deck: 1 | 2;
  filePath: string;
  singer: string;
  title: string;
  isAudible: boolean;
  position: number;
}

export interface VdjDecksState {
  connected: boolean;
  decks: [VdjDeckSnapshot, VdjDeckSnapshot];
}

function parseVdjBool(val: string): boolean {
  const v = val.trim().toLowerCase();
  return v === 'true' || v === '1' || v === 'yes' || v === 'on';
}

function parseVdjNumber(val: string): number {
  const n = Number.parseFloat(val.replace(/%/g, '').trim());
  if (!Number.isFinite(n)) return 0;
  // Normalize 0..100 percentages down to 0..1 if needed
  return n > 1.05 ? Math.min(1, n / 100) : Math.max(0, n);
}

export async function getVirtualDjDecksState(networkUrl: string): Promise<VdjDecksState> {
  const base = networkUrl.trim().replace(/\/+$/, '');
  const empty: VdjDecksState = {
    connected: false,
    decks: [
      { deck: 1, filePath: '', singer: '', title: '', isAudible: false, position: 0 },
      { deck: 2, filePath: '', singer: '', title: '', isAudible: false, position: 0 },
    ],
  };
  if (!base) return empty;
  try {
    const [
      d1Path,
      d1Singer,
      d1Title,
      d1Audible,
      d1Pos,
      d2Path,
      d2Singer,
      d2Title,
      d2Audible,
      d2Pos,
    ] = await Promise.all([
      queryVirtualDjScript(base, 'deck 1 get_filepath', 1200).catch(() => ''),
      queryVirtualDjScript(base, 'deck 1 get_loaded_song "singer"', 1200).catch(() => ''),
      queryVirtualDjScript(base, 'deck 1 get_loaded_song "title"', 1200).catch(() => ''),
      queryVirtualDjScript(base, 'deck 1 is_audible', 1200).catch(() => 'false'),
      queryVirtualDjScript(base, 'deck 1 get_position', 1200).catch(() => '0'),
      queryVirtualDjScript(base, 'deck 2 get_filepath', 1200).catch(() => ''),
      queryVirtualDjScript(base, 'deck 2 get_loaded_song "singer"', 1200).catch(() => ''),
      queryVirtualDjScript(base, 'deck 2 get_loaded_song "title"', 1200).catch(() => ''),
      queryVirtualDjScript(base, 'deck 2 is_audible', 1200).catch(() => 'false'),
      queryVirtualDjScript(base, 'deck 2 get_position', 1200).catch(() => '0'),
    ]);
    // Verify connection explicitly if both decks are empty
    if (!d1Path && !d2Path) {
      await queryVirtualDjScript(base, 'get_version', 1200);
    }
    return {
      connected: true,
      decks: [
        {
          deck: 1,
          filePath: d1Path,
          singer: d1Singer,
          title: d1Title,
          isAudible: parseVdjBool(d1Audible),
          position: parseVdjNumber(d1Pos),
        },
        {
          deck: 2,
          filePath: d2Path,
          singer: d2Singer,
          title: d2Title,
          isAudible: parseVdjBool(d2Audible),
          position: parseVdjNumber(d2Pos),
        },
      ],
    };
  } catch {
    return empty;
  }
}

async function runVdjBestEffort(networkUrl: string, scripts: string[]): Promise<{ ok: boolean; responseText: string }> {
  let lastRes = { ok: true, responseText: '' };
  let anySucceeded = false;
  let lastErr: unknown = null;
  for (const script of scripts) {
    try {
      lastRes = await executeVirtualDjScript(networkUrl, script);
      anySucceeded = true;
    } catch (err) {
      lastErr = err;
    }
  }
  if (!anySucceeded && lastErr) {
    throw lastErr;
  }
  return lastRes;
}

export async function sendTrackToVirtualDjKaraoke(
  networkUrl: string,
  filePath: string,
  singerName: string,
  comment = '',
  target: VdjQueueTarget = 'karaoke'
): Promise<{ ok: boolean; responseText: string }> {
  if (target === 'decks') {
    return { ok: true, responseText: 'direct-decks-only' };
  }
  const safePath = filePath.replace(/"/g, '').trim();
  const safeSinger = (singerName || 'Guest').replace(/["'\r\n]/g, ' ').replace(/\s+/g, ' ').trim();
  const safeComment = comment.replace(/["'\r\n]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 110);

  const addCmd =
    target === 'sidelist'
      ? `get_text "${safePath}" & param_cast & sidelist_add`
      : `karaoke_add "${safePath}"`;
  const winCmd = target === 'sidelist' ? 'browser_window sidelist' : 'browser_window karaoke';

  // Step 1: Add the actual media file directly to VirtualDJ's Karaoke tab (or Sidelist via param_cast!)
  const res = await executeVirtualDjScript(networkUrl, addCmd);
  // Step 2: Pause briefly so VirtualDJ appends the row, then tag Singer Name + Booth Fairness Comment!
  await new Promise((r) => setTimeout(r, 140));
  const tagCmds = [
    winCmd,
    'browser_scroll bottom',
    `browsed_song "singer" "${safeSinger}"`,
  ];
  if (safeComment) {
    tagCmds.push(`browsed_song "comment" "${safeComment}"`);
  }
  await runVdjBestEffort(networkUrl, tagCmds).catch(() => {});
  return res;
}

export async function updateVirtualDjDeckComment(
  networkUrl: string,
  deck: 1 | 2,
  comment: string,
  singerName?: string
): Promise<{ ok: boolean; responseText: string }> {
  const safeComment = comment.replace(/["'\r\n]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140);
  const cmds: string[] = [`deck ${deck} loaded_song "comment" "${safeComment}"`];
  if (singerName?.trim()) {
    const safeSinger = singerName.replace(/["'\r\n]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
    cmds.push(`deck ${deck} loaded_song "singer" "${safeSinger}"`);
  }
  return runVdjBestEffort(networkUrl, cmds);
}

export async function loadTrackToVirtualDjDeck(
  networkUrl: string,
  deck: 1 | 2,
  filePath: string
): Promise<{ ok: boolean; responseText: string }> {
  const safePath = filePath.replace(/"/g, '').trim();
  return executeVirtualDjScript(networkUrl, `deck ${deck} load "${safePath}"`);
}

export async function toggleVirtualDjMasterVideo(
  networkUrl: string,
  mode: 'toggle' | 'on' | 'off' = 'toggle'
): Promise<{ ok: boolean; responseText: string }> {
  const cmd = mode === 'toggle' ? 'video' : `video ${mode}`;
  return executeVirtualDjScript(networkUrl, cmd);
}

export async function flashVirtualDjTextBanner(
  networkUrl: string,
  message: string,
  options?: { font?: string; scroll?: boolean }
): Promise<{ ok: boolean; responseText: string }> {
  const clean = message.replace(/["'\r\n]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!clean) {
    return runVdjBestEffort(networkUrl, [
      'effect_string "text" 2 ""',
      'deck master effect_string "text" 2 ""',
      'video_fx "text" off',
    ]);
  }
  const cmds: string[] = [
    'video on',
    'video_fx "text" on',
    `effect_string "text" 2 "${clean}"`,
    `deck master effect_string "text" 2 "${clean}"`,
    `video_fx_string "text" 2 "${clean}"`,
  ];
  if (options?.font) {
    const safeFont = options.font.replace(/["'\r\n]/g, '').trim();
    if (safeFont) {
      cmds.push(`effect_string "text" 1 "${safeFont}"`);
      cmds.push(`deck master effect_string "text" 1 "${safeFont}"`);
    }
  }
  if (typeof options?.scroll === 'boolean') {
    const mode = options.scroll ? 'on' : 'off';
    cmds.push(`effect_button "text" 2 ${mode}`);
    cmds.push(`deck master effect_button "text" 2 ${mode}`);
  }
  return runVdjBestEffort(networkUrl, cmds);
}

export async function setVirtualDjQrLogo(
  networkUrl: string,
  enabled: boolean,
  imagePath?: string
): Promise<{ ok: boolean; responseText: string }> {
  if (!enabled) {
    return executeVirtualDjScript(networkUrl, 'setting "videoLogo" 0');
  }
  const cmds: string[] = ['video on'];
  if (imagePath) {
    const safePath = imagePath.replace(/"/g, '').trim();
    cmds.push(`setting "videoLogoImage" "${safePath}"`);
  }
  cmds.push('setting "videoLogo" 1');
  return runVdjBestEffort(networkUrl, cmds);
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

export type VdjOverlayTheme = 'midnight-gold' | 'neon-sapphire' | 'ruby-stage' | 'minimal-dark';
export type VdjBannerFont = 'modern-bold' | 'curzaoke-script' | 'clean-sans' | 'classic-serif';

const OVERLAY_THEME_PALETTES: Record<
  VdjOverlayTheme,
  {
    cardBg: string;
    screenBg: string;
    border: string;
    accent: string;
    accentText: string;
    pinBg: string;
  }
> = {
  'midnight-gold': {
    cardBg: 'linear-gradient(155deg, rgba(12, 22, 52, 0.96), rgba(5, 8, 20, 0.96))',
    screenBg: 'radial-gradient(ellipse 80% 70% at 50% 20%, #152b69 0%, #050814 75%)',
    border: '#d4af37',
    accent: '#f5dc86',
    accentText: '#cbd5f5',
    pinBg: 'linear-gradient(135deg, #f3dc85, #c69523)',
  },
  'neon-sapphire': {
    cardBg: 'linear-gradient(155deg, rgba(10, 26, 68, 0.96), rgba(4, 10, 28, 0.96))',
    screenBg: 'radial-gradient(ellipse 80% 70% at 50% 20%, #1d4ed8 0%, #030712 75%)',
    border: '#38bdf8',
    accent: '#7dd3fc',
    accentText: '#e0f2fe',
    pinBg: 'linear-gradient(135deg, #38bdf8, #2563eb)',
  },
  'ruby-stage': {
    cardBg: 'linear-gradient(155deg, rgba(58, 12, 34, 0.96), rgba(14, 5, 14, 0.96))',
    screenBg: 'radial-gradient(ellipse 80% 70% at 50% 20%, #9f1239 0%, #09040a 75%)',
    border: '#fb7185',
    accent: '#fda4af',
    accentText: '#ffe4e6',
    pinBg: 'linear-gradient(135deg, #fda4af, #e11d48)',
  },
  'minimal-dark': {
    cardBg: 'rgba(9, 11, 18, 0.92)',
    screenBg: 'linear-gradient(135deg, #090b12 0%, #111827 100%)',
    border: 'rgba(255, 255, 255, 0.28)',
    accent: '#ffffff',
    accentText: '#cbd5e1',
    pinBg: 'linear-gradient(135deg, #ffffff, #cbd5e1)',
  },
};

/**
 * Exports two ready-to-use themed PNG graphics straight into Documents\VirtualDJ\Curzaoke Overlay\:
 * 1. Curzaoke-QR-Corner.png (360x440) -> Use in VirtualDJ Video Logo / Slideshow Video FX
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
  theme?: VdjOverlayTheme;
  headline?: string;
  tagline?: string;
  upNext?: string;
}): Promise<{ cornerPath: string; screenPath: string; overlayDir: string }> {
  const baseDir = params.vdjRootDir.trim() || getDefaultVirtualDjDir();
  const overlayDir = await ensureWritableDir(
    path.join(baseDir, 'Curzaoke Overlay'),
    'Curzaoke Overlay'
  );

  const cornerPath = path.join(overlayDir, 'Curzaoke-QR-Corner.png');
  const screenPath = path.join(overlayDir, 'Curzaoke-QR-Screen-1080p.png');

  const pal = OVERLAY_THEME_PALETTES[params.theme ?? 'midnight-gold'] ?? OVERLAY_THEME_PALETTES['midnight-gold'];
  const safeName = escapeXmlTag(params.djName || 'Curzaoke');
  const safeUrl = escapeXmlTag(params.guestUrlDisplay.replace(/^https?:\/\//i, ''));
  const safePin = escapeXmlTag(params.pin || '');
  const safeHeadline = escapeXmlTag((params.headline || 'SCAN TO REQUEST').trim());
  const safeTagline = escapeXmlTag((params.tagline || "everybody's a star").trim());
  const safeUpNext = escapeXmlTag((params.upNext || '').trim());

  const pinBadge =
    params.pinRequired && safePin
      ? `<div class="pin">PIN: ${safePin}</div>`
      : `<div class="sub">${safeTagline}</div>`;

  const cornerHtml = `<!doctype html>
<html>
<head><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { width: 360px; height: 440px; background: transparent; font-family: 'Segoe UI', sans-serif; display: flex; align-items: center; justify-content: center; }
  .card { width: 344px; height: 424px; border-radius: 26px; background: ${pal.cardBg}; border: 3px solid ${pal.border}; padding: 16px; display: flex; flex-direction: column; align-items: center; justify-content: space-between; text-align: center; box-shadow: 0 14px 32px rgba(0,0,0,0.65); }
  .top { display: flex; align-items: center; gap: 10px; }
  .logo { width: 46px; height: 46px; object-fit: contain; filter: drop-shadow(0 4px 10px rgba(37, 99, 235, 0.7)); }
  .title { font-size: 22px; font-weight: 900; color: ${pal.accent}; letter-spacing: 0.04em; text-transform: uppercase; }
  .scan { font-size: 12px; font-weight: 800; color: ${pal.accentText}; letter-spacing: 0.14em; text-transform: uppercase; margin-top: 2px; }
  .qr-box { background: #fff; padding: 10px; border-radius: 16px; border: 3px solid ${pal.border}; }
  .qr { width: 218px; height: 218px; display: block; }
  .pin { font-size: 21px; font-weight: 900; color: #070a14; background: ${pal.pinBg}; padding: 4px 18px; border-radius: 999px; letter-spacing: 0.14em; }
  .sub { font-size: 14px; font-style: italic; color: ${pal.accent}; font-weight: 600; }
  .upnext { font-size: 11px; font-weight: 800; color: #38bdf8; max-width: 300px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .url { font-size: 12px; color: #94a3c4; font-weight: 600; }
</style></head>
<body>
  <div class="card">
    <div class="top">
      ${params.logoDataUrl ? `<img class="logo" src="${params.logoDataUrl}" />` : ''}
      <div>
        <div class="title">${safeName}</div>
        <div class="scan">${safeHeadline}</div>
      </div>
    </div>
    <div class="qr-box"><img class="qr" src="${params.qrDataUrl}" /></div>
    ${pinBadge}
    ${safeUpNext ? `<div class="upnext">Up Next: ${safeUpNext}</div>` : ''}
    <div class="url">${safeUrl}</div>
  </div>
</body></html>`;

  const screenHtml = `<!doctype html>
<html>
<head><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { width: 1920px; height: 1080px; background: ${pal.screenBg}; color: #f8fafc; font-family: 'Segoe UI', sans-serif; display: flex; align-items: center; justify-content: center; gap: 110px; padding: 80px; }
  .left { display: flex; flex-direction: column; align-items: flex-start; max-width: 820px; }
  .logo { width: 250px; height: 250px; object-fit: contain; margin-bottom: 24px; filter: drop-shadow(0 0 42px rgba(59, 130, 246, 0.75)) drop-shadow(0 18px 36px rgba(0,0,0,0.75)); }
  .kicker { font-size: 26px; font-weight: 800; letter-spacing: 0.24em; color: ${pal.accent}; margin-bottom: 12px; text-transform: uppercase; }
  h1 { font-size: 98px; font-weight: 900; line-height: 1; color: #fff; margin-bottom: 14px; }
  .tag { font-size: 42px; font-style: italic; color: ${pal.accent}; margin-bottom: 34px; }
  .cta { font-size: 34px; color: ${pal.accentText}; line-height: 1.4; }
  .right { display: flex; flex-direction: column; align-items: center; background: ${pal.cardBg}; border: 4px solid ${pal.border}; border-radius: 40px; padding: 44px; box-shadow: 0 36px 90px rgba(0,0,0,0.65); }
  .qr-box { background: #fff; padding: 24px; border-radius: 28px; border: 5px solid ${pal.border}; margin-bottom: 28px; }
  .qr { width: 460px; height: 460px; display: block; }
  .pin { font-size: 52px; font-weight: 900; color: #070a14; background: ${pal.pinBg}; padding: 12px 44px; border-radius: 999px; letter-spacing: 0.18em; margin-bottom: 18px; }
  .sub { font-size: 34px; font-weight: 700; color: ${pal.accent}; margin-bottom: 16px; }
  .url { font-size: 30px; color: #94a3c4; font-weight: 700; }
</style></head>
<body>
  <div class="left">
    ${params.logoDataUrl ? `<img class="logo" src="${params.logoDataUrl}" />` : ''}
    <div class="kicker">${safeHeadline}</div>
    <h1>${safeName}</h1>
    <div class="tag">${safeTagline}</div>
    <div class="cta">${
      safeUpNext
        ? `Up Next on Stage: ${safeUpNext}`
        : 'Point your phone camera at the QR code to browse the songbook, preview tracks, and send your request straight to the booth!'
    }</div>
  </div>
  <div class="right">
    <div class="qr-box"><img class="qr" src="${params.qrDataUrl}" /></div>
    ${params.pinRequired && safePin ? `<div class="pin">PIN: ${safePin}</div>` : `<div class="sub">${safeHeadline}</div>`}
    <div class="url">${safeUrl}</div>
  </div>
</body></html>`;

  await Promise.all([
    renderHtmlToPng(cornerHtml, 360, 440, cornerPath),
    renderHtmlToPng(screenHtml, 1920, 1080, screenPath),
  ]);

  return { cornerPath, screenPath, overlayDir };
}

let stageOverlaySwapSlot = 0;

/**
 * Renders a sleek 1920x1080 fully-transparent Broadcast Stage Overlay PNG
 * featuring a compact bottom-of-screen Lower-Third message pill (never covering lyrics!)
 * and/or a compact top-right QR badge, alternating between A/B filenames so VirtualDJ
 * updates the texture directly WITHOUT turning videoLogo off/on (eliminates video blink!).
 */
export async function updateVirtualDjBroadcastOverlay(params: {
  networkUrl: string;
  vdjRootDir: string;
  showQr: boolean;
  bannerText: string;
  theme?: VdjOverlayTheme;
  fontStyle?: VdjBannerFont;
  djName: string;
  guestUrlDisplay: string;
  qrDataUrl?: string;
  pin?: string;
  pinRequired?: boolean;
  headline?: string;
  tagline?: string;
  logoDataUrl?: string;
  liarFontDataUrl?: string;
}): Promise<{ ok: boolean; overlayPath: string; visible: boolean }> {
  const cleanBanner = (params.bannerText || '').replace(/\r?\n/g, ' ').trim().slice(0, 110);
  const showAnything = Boolean(params.showQr || cleanBanner);

  if (!showAnything) {
    await executeVirtualDjScript(params.networkUrl, 'setting "videoLogo" 0');
    return { ok: true, overlayPath: '', visible: false };
  }

  const baseDir = params.vdjRootDir.trim() || getDefaultVirtualDjDir();
  const overlayDir = await ensureWritableDir(
    path.join(baseDir, 'Curzaoke Overlay'),
    'Curzaoke Overlay'
  );
  // Alternate A/B filenames so VirtualDJ detects the new path and hot-swaps the PNG
  // directly without ever needing a distracting videoLogo 0 -> 1 reset blink!
  stageOverlaySwapSlot = stageOverlaySwapSlot === 0 ? 1 : 0;
  const overlayPath = path.join(
    overlayDir,
    stageOverlaySwapSlot === 0 ? 'Curzaoke-Stage-Overlay-A.png' : 'Curzaoke-Stage-Overlay-B.png'
  );

  const pal =
    OVERLAY_THEME_PALETTES[params.theme ?? 'midnight-gold'] ??
    OVERLAY_THEME_PALETTES['midnight-gold'];

  const fontCssMap: Record<VdjBannerFont, { family: string; size: string; weight: number; spacing: string }> = {
    'modern-bold': { family: "'Segoe UI', 'Bahnschrift', system-ui, sans-serif", size: '34px', weight: 800, spacing: '0.02em' },
    'curzaoke-script': { family: "'Liar Script', Georgia, cursive", size: '48px', weight: 400, spacing: '0.01em' },
    'clean-sans': { family: "'Segoe UI', Arial, sans-serif", size: '32px', weight: 600, spacing: '0.03em' },
    'classic-serif': { family: "Georgia, 'Times New Roman', serif", size: '35px', weight: 700, spacing: '0.02em' },
  };
  const chosenFont = fontCssMap[params.fontStyle ?? 'modern-bold'] ?? fontCssMap['modern-bold'];

  const safeName = escapeXmlTag(params.djName || 'Curzaoke');
  const safeHeadline = escapeXmlTag((params.headline || 'SCAN TO SING').trim());
  const safePin = escapeXmlTag(params.pin || '');
  const safeUrl = escapeXmlTag((params.guestUrlDisplay || '').replace(/^https?:\/\//i, ''));
  const safeBanner = escapeXmlTag(cleanBanner);

  const html = `<!doctype html>
<html>
<head><style>
  ${
    params.liarFontDataUrl
      ? `@font-face { font-family: 'Liar Script'; src: url('${params.liarFontDataUrl}') format('truetype'); }`
      : ''
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1920px;
    height: 1080px;
    background: transparent;
    overflow: hidden;
    position: relative;
    font-family: 'Segoe UI', system-ui, sans-serif;
  }
  .qr-corner {
    position: absolute;
    top: 30px;
    right: 34px;
    width: 248px;
    border-radius: 24px;
    background: ${pal.cardBg};
    border: 3px solid ${pal.border};
    padding: 14px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    box-shadow: 0 18px 42px rgba(0, 0, 0, 0.72);
  }
  .qr-head {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .qr-logo {
    width: 34px;
    height: 34px;
    object-fit: contain;
  }
  .qr-brand {
    font-size: 17px;
    font-weight: 900;
    color: ${pal.accent};
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  .qr-sub {
    font-size: 10px;
    font-weight: 800;
    color: ${pal.accentText};
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }
  .qr-box {
    background: #ffffff;
    padding: 8px;
    border-radius: 14px;
    border: 2.5px solid ${pal.border};
  }
  .qr-box img {
    width: 168px;
    height: 168px;
    display: block;
  }
  .qr-pin {
    font-size: 16px;
    font-weight: 900;
    color: #070a14;
    background: ${pal.pinBg};
    padding: 3px 16px;
    border-radius: 999px;
    letter-spacing: 0.14em;
  }
  .qr-url {
    font-size: 11px;
    color: #cbd5e1;
    font-weight: 700;
  }
  .lower-third-wrap {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 28px;
    display: flex;
    justify-content: center;
    pointer-events: none;
  }
  .lower-third {
    max-width: 1620px;
    min-width: 480px;
    padding: 14px 34px;
    border-radius: 999px;
    background: ${pal.cardBg};
    border: 2.5px solid ${pal.border};
    box-shadow: 0 14px 38px rgba(0, 0, 0, 0.78), inset 0 1px 0 rgba(255, 255, 255, 0.16);
    display: inline-flex;
    align-items: center;
    gap: 18px;
  }
  .lt-logo {
    width: 42px;
    height: 42px;
    object-fit: contain;
    flex-shrink: 0;
    filter: drop-shadow(0 0 12px rgba(59, 130, 246, 0.65));
  }
  .lt-badge {
    font-size: 14px;
    font-weight: 900;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: #070a14;
    background: ${pal.pinBg};
    padding: 5px 14px;
    border-radius: 999px;
    flex-shrink: 0;
  }
  .lt-text {
    font-family: ${chosenFont.family};
    font-size: ${chosenFont.size};
    font-weight: ${chosenFont.weight};
    letter-spacing: ${chosenFont.spacing};
    color: #ffffff;
    text-shadow: 0 2px 10px rgba(0, 0, 0, 0.7);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style></head>
<body>
  ${
    params.showQr && params.qrDataUrl
      ? `<div class="qr-corner">
          <div class="qr-head">
            ${params.logoDataUrl ? `<img class="qr-logo" src="${params.logoDataUrl}" />` : ''}
            <div>
              <div class="qr-brand">${safeName}</div>
              <div class="qr-sub">${safeHeadline}</div>
            </div>
          </div>
          <div class="qr-box"><img src="${params.qrDataUrl}" /></div>
          ${params.pinRequired && safePin ? `<div class="qr-pin">PIN: ${safePin}</div>` : ''}
          <div class="qr-url">${safeUrl}</div>
        </div>`
      : ''
  }
  ${
    safeBanner
      ? `<div class="lower-third-wrap">
          <div class="lower-third">
            ${params.logoDataUrl ? `<img class="lt-logo" src="${params.logoDataUrl}" />` : ''}
            <span class="lt-badge">${safeName}</span>
            <span class="lt-text">${safeBanner}</span>
          </div>
        </div>`
      : ''
  }
</body></html>`;

  await renderHtmlToPng(html, 1920, 1080, overlayPath);

  const safePath = overlayPath.replace(/"/g, '').trim();
  // Hot-swap image directly without turning videoLogo OFF first or re-triggering `video on`
  // (prevents VirtualDJ's video screen reset blink!).
  await runVdjBestEffort(params.networkUrl, [
    `setting "videoLogoImage" "${safePath}"`,
    'setting "videoLogoSize" 100',
    'setting "videoLogoPosition" 0',
    'setting "videoLogo" 1',
  ]);

  return { ok: true, overlayPath, visible: true };
}

/**
 * Generates a complete 4-wallpaper 1920x1080 Curzaoke Stage Theme Pack inside
 * %LOCALAPPDATA%\VirtualDJ\Curzaoke Themes\ for VirtualDJ's Karaoke Background / Slideshow!
 */
export async function exportVirtualDjThemePack(params: {
  vdjRootDir: string;
  djName: string;
  venueName?: string;
  guestUrlDisplay: string;
  qrDataUrl: string;
  pin?: string;
  pinRequired?: boolean;
  logoDataUrl?: string;
  liarFontDataUrl?: string;
}): Promise<{ themesDir: string; files: string[] }> {
  const baseDir = params.vdjRootDir.trim() || getDefaultVirtualDjDir();
  const themesDir = await ensureWritableDir(
    path.join(baseDir, 'Curzaoke Themes'),
    'Curzaoke Themes'
  );

  const safeName = escapeXmlTag(params.djName || 'Curzaoke');
  const safeVenue = escapeXmlTag((params.venueName || '').trim());
  const safeUrl = escapeXmlTag((params.guestUrlDisplay || '').replace(/^https?:\/\//i, ''));
  const safePin = escapeXmlTag(params.pin || '');

  const slides: Array<{
    file: string;
    bg: string;
    accent: string;
    border: string;
    kicker: string;
    sub: string;
  }> = [
    {
      file: '01-Curzaoke-Midnight-Gold.png',
      bg: 'radial-gradient(ellipse 85% 65% at 50% 18%, #1e3a8a 0%, #0a1026 52%, #03050d 100%)',
      accent: '#f5dc86',
      border: '#d4af37',
      kicker: safeVenue ? `${safeVenue} • LIVE KARAOKE` : 'LIVE KARAOKE TONIGHT',
      sub: 'Scan the QR code to browse the songbook & send your request straight to the booth!',
    },
    {
      file: '02-Curzaoke-Sapphire-Club.png',
      bg: 'radial-gradient(circle at 22% 20%, rgba(56,189,248,0.34), transparent 45%), radial-gradient(circle at 78% 82%, rgba(37,99,235,0.36), transparent 50%), linear-gradient(135deg, #04091a 0%, #0b1942 50%, #030712 100%)',
      accent: '#7dd3fc',
      border: '#38bdf8',
      kicker: 'STEP UP TO THE MIC',
      sub: 'Preview songs ad-free, find a duet partner, and get buzzed on your phone when it’s your turn!',
    },
    {
      file: '03-Curzaoke-Ruby-VIP.png',
      bg: 'radial-gradient(ellipse 80% 60% at 50% 15%, #9f1239 0%, #2a0717 55%, #090308 100%)',
      accent: '#fda4af',
      border: '#fb7185',
      kicker: 'VIP KARAOKE STAGE',
      sub: 'Don’t see your song? Search YouTube karaoke right inside the Curzaoke app!',
    },
    {
      file: '04-Curzaoke-Minimal-Stage.png',
      bg: 'radial-gradient(circle at 50% 50%, #151c2e 0%, #05070e 100%)',
      accent: '#ffffff',
      border: 'rgba(229, 193, 88, 0.7)',
      kicker: 'EVERYBODY’S A STAR',
      sub: 'Point your phone camera at the QR code — no app store download required.',
    },
  ];

  const outFiles: string[] = [];
  for (const s of slides) {
    const outPath = path.join(themesDir, s.file);
    const html = `<!doctype html>
<html>
<head><style>
  ${
    params.liarFontDataUrl
      ? `@font-face { font-family: 'Liar Script'; src: url('${params.liarFontDataUrl}') format('truetype'); }`
      : ''
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1920px; height: 1080px; background: ${s.bg}; color: #f8fafc;
    font-family: 'Segoe UI', system-ui, sans-serif;
    display: flex; align-items: center; justify-content: space-between;
    padding: 90px 120px; position: relative; overflow: hidden;
  }
  .glow {
    position: absolute; top: -180px; left: 50%; transform: translateX(-50%);
    width: 1200px; height: 480px; border-radius: 50%;
    background: radial-gradient(circle, rgba(236, 201, 104, 0.16), transparent 70%);
    filter: blur(40px);
  }
  .left { position: relative; z-index: 2; max-width: 960px; display: flex; flex-direction: column; gap: 18px; }
  .crest-row { display: flex; align-items: center; gap: 28px; }
  .crest { width: 170px; height: 170px; object-fit: contain; filter: drop-shadow(0 0 38px rgba(59,130,246,0.7)); }
  .script { font-family: 'Liar Script', Georgia, cursive; font-size: 132px; line-height: 0.88; color: ${s.accent}; text-shadow: 0 12px 34px rgba(0,0,0,0.7); }
  .tag { font-family: 'Liar Script', Georgia, cursive; font-size: 52px; color: #dbeafe; margin-top: -8px; }
  .kicker { font-size: 26px; font-weight: 900; letter-spacing: 0.24em; color: ${s.accent}; text-transform: uppercase; margin-top: 12px; }
  .sub { font-size: 34px; color: #e2e8f0; line-height: 1.42; max-width: 840px; }
  .right {
    position: relative; z-index: 2;
    background: rgba(7, 11, 26, 0.9); border: 4px solid ${s.border}; border-radius: 40px;
    padding: 40px; display: flex; flex-direction: column; align-items: center; gap: 20px;
    box-shadow: 0 36px 90px rgba(0,0,0,0.75);
  }
  .qr-wrap { background: #fff; padding: 22px; border-radius: 26px; border: 4px solid ${s.border}; }
  .qr-wrap img { width: 420px; height: 420px; display: block; }
  .pin { font-size: 44px; font-weight: 900; color: #050814; background: linear-gradient(135deg, #f3dc85, #c69523); padding: 10px 40px; border-radius: 999px; letter-spacing: 0.16em; }
  .url { font-size: 28px; color: #cbd5e1; font-weight: 700; }
</style></head>
<body>
  <div class="glow"></div>
  <div class="left">
    <div class="crest-row">
      ${params.logoDataUrl ? `<img class="crest" src="${params.logoDataUrl}" />` : ''}
      <div>
        <div class="script">${safeName}</div>
        <div class="tag">everybody&apos;s a star</div>
      </div>
    </div>
    <div class="kicker">${s.kicker}</div>
    <div class="sub">${s.sub}</div>
  </div>
  <div class="right">
    <div class="qr-wrap"><img src="${params.qrDataUrl}" /></div>
    ${params.pinRequired && safePin ? `<div class="pin">PIN: ${safePin}</div>` : ''}
    <div class="url">${safeUrl}</div>
  </div>
</body></html>`;
    await renderHtmlToPng(html, 1920, 1080, outPath);
    outFiles.push(outPath);
  }

  return { themesDir, files: outFiles };
}

/**
 * Installs the unpacked "Curzaoke Pro" VirtualDJ 2026 skin folder automatically into
 * whichever VirtualDJ Skins folder exists on this PC (NO manual zip extracting!).
 * Automatically removes any older Curzaoke Pro.zip or old Curzaoke Pro folder first!
 */
export async function installCurzaokeVdjProSkin(
  bundledSkinDir: string,
  vdjRootDir: string
): Promise<{ installedPaths: string[]; primaryPath: string }> {
  const localAppData =
    process.env.LOCALAPPDATA || path.join(app.getPath('appData'), '..', 'Local');
  const candidateRoots = Array.from(
    new Set(
      [
        vdjRootDir.trim(),
        path.join(app.getPath('documents'), 'VirtualDJ'),
        path.join(localAppData, 'VirtualDJ'),
      ].filter(Boolean)
    )
  );

  const entries = await fs.readdir(bundledSkinDir, { withFileTypes: true });
  const skinFiles = entries.filter((e) => e.isFile()).map((e) => e.name);

  const copyIntoSkinsDir = async (skinsDir: string): Promise<string> => {
    await fs.mkdir(skinsDir, { recursive: true });
    // Remove old legacy .zip AND old folder so VirtualDJ always loads the newest skin cleanly!
    await fs.rm(path.join(skinsDir, 'Curzaoke Pro.zip'), { force: true }).catch(() => {});
    const targetFolder = path.join(skinsDir, 'Curzaoke Pro');
    await fs.rm(targetFolder, { recursive: true, force: true }).catch(() => {});
    await fs.mkdir(targetFolder, { recursive: true });
    for (const f of skinFiles) {
      await fs.copyFile(path.join(bundledSkinDir, f), path.join(targetFolder, f));
    }
    return path.join(targetFolder, 'Curzaoke Pro.xml');
  };

  const installedPaths: string[] = [];
  for (const root of candidateRoots) {
    if (root !== vdjRootDir.trim() && !fsSync.existsSync(root)) continue;
    try {
      const xmlPath = await copyIntoSkinsDir(path.join(root, 'Skins'));
      installedPaths.push(xmlPath);
    } catch {
      // Skip OneDrive-locked location cleanly
    }
  }

  if (installedPaths.length === 0) {
    const fallbackDir = await ensureWritableDir(
      path.join(localAppData, 'VirtualDJ', 'Skins'),
      'Skins'
    );
    const xmlPath = await copyIntoSkinsDir(fallbackDir);
    installedPaths.push(xmlPath);
  }

  return { installedPaths, primaryPath: installedPaths[0] };
}

/**
 * Installs the native "Curzaoke Karaoke" VirtualDJ VideoSkin (compact 2-singer overlay,
 * live On-My-Way countdown timer, bottom Now Singing pill & zero-blink $curzaoke_banner)
 * directly into VirtualDJ\VideoSkins\Curzaoke Karaoke\ replacing any old version cleanly!
 */
export async function installCurzaokeVdjVideoSkin(
  bundledDir: string,
  vdjRootDir: string
): Promise<{ installedDirs: string[]; primaryDir: string }> {
  const localAppData =
    process.env.LOCALAPPDATA || path.join(app.getPath('appData'), '..', 'Local');
  const candidateRoots = Array.from(
    new Set(
      [
        vdjRootDir.trim(),
        path.join(app.getPath('documents'), 'VirtualDJ'),
        path.join(localAppData, 'VirtualDJ'),
      ].filter(Boolean)
    )
  );

  const bundledEntries = await fs.readdir(bundledDir, { withFileTypes: true });
  const filesToCopy = bundledEntries.filter((e) => e.isFile()).map((e) => e.name);
  const installedDirs: string[] = [];

  for (const root of candidateRoots) {
    if (root !== vdjRootDir.trim() && !fsSync.existsSync(root)) continue;
    try {
      const targetDir = path.join(root, 'VideoSkins', 'Curzaoke Karaoke');
      await fs.rm(targetDir, { recursive: true, force: true }).catch(() => {});
      await fs.mkdir(targetDir, { recursive: true });
      for (const f of filesToCopy) {
        const src = path.join(bundledDir, f);
        if (fsSync.existsSync(src)) {
          await fs.copyFile(src, path.join(targetDir, f));
        }
      }
      installedDirs.push(targetDir);
    } catch {
      // Skip OneDrive-locked location cleanly
    }
  }

  if (installedDirs.length === 0) {
    const fallbackDir = await ensureWritableDir(
      path.join(localAppData, 'VirtualDJ', 'VideoSkins', 'Curzaoke Karaoke'),
      path.join('VideoSkins', 'Curzaoke Karaoke')
    );
    await fs.rm(fallbackDir, { recursive: true, force: true }).catch(() => {});
    await fs.mkdir(fallbackDir, { recursive: true });
    for (const f of filesToCopy) {
      const src = path.join(bundledDir, f);
      if (fsSync.existsSync(src)) {
        await fs.copyFile(src, path.join(fallbackDir, f));
      }
    }
    installedDirs.push(fallbackDir);
  }

  return { installedDirs, primaryDir: installedDirs[0] };
}

/**
 * Installs our seamless 1080p looping Curzaoke Stage Video (curzaoke-stage-loop.mp4)
 * and, if VirtualDJ Network Control is reachable, automatically configures VirtualDJ
 * to play it as the Karaoke Background + activates Curzaoke Karaoke VideoSkin!
 */
export async function installCurzaokeStageLoopVideo(
  bundledVideoDir: string,
  vdjRootDir: string,
  networkUrl?: string
): Promise<{ videoPath: string | null; appliedLive: boolean }> {
  if (!fsSync.existsSync(bundledVideoDir)) {
    return { videoPath: null, appliedLive: false };
  }
  const files = (await fs.readdir(bundledVideoDir)).filter((f) => /\.(mp4|webm)$/i.test(f));
  if (files.length === 0) return { videoPath: null, appliedLive: false };

  const srcVideo = path.join(bundledVideoDir, files[0]);
  const preferredRoot = vdjRootDir.trim() || getDefaultVirtualDjDir();
  const themesDir = await ensureWritableDir(
    path.join(preferredRoot, 'Curzaoke Stage Themes'),
    'Curzaoke Stage Themes'
  );
  const destVideo = path.join(themesDir, files[0]);
  await fs.copyFile(srcVideo, destVideo);

  let appliedLive = false;
  if (networkUrl?.trim()) {
    try {
      const escaped = destVideo.replace(/"/g, '');
      await executeVirtualDjScript(networkUrl, `setting "karaokeBackground" "Image/Video files"`);
      await executeVirtualDjScript(networkUrl, `setting "karaokeBackgroundImage" "${escaped}"`);
      await executeVirtualDjScript(
        networkUrl,
        `setting "karaokeVideoSkin" "Curzaoke Karaoke/:curzaoke-karaoke"`
      );
      appliedLive = true;
    } catch {
      // VirtualDJ may not be open yet — video is still installed cleanly on disk
    }
  }
  return { videoPath: destVideo, appliedLive };
}

/**
 * Sets VirtualDJ's global $curzaoke_banner variable so the Curzaoke Karaoke VideoSkin
 * displays or clears the sleek bottom-of-screen banner at 60fps with ZERO video blink!
 */
export async function setVirtualDjLiveBannerVar(
  networkUrl: string,
  message: string
): Promise<{ ok: boolean; responseText: string }> {
  const clean = message.replace(/["'\r\n]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 110);
  return executeVirtualDjScript(networkUrl, `set "$curzaoke_banner" "${clean}"`);
}

/**
 * Sets VirtualDJ's global $curzaoke_coming variable so the Curzaoke Karaoke VideoSkin
 * shows a live ticking "On Their Way: Brad • 0:54" visual countdown on the TV screen!
 */
export async function setVirtualDjComingTimerVar(
  networkUrl: string,
  message: string
): Promise<{ ok: boolean; responseText: string }> {
  const clean = message.replace(/["'\r\n]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 96);
  return executeVirtualDjScript(networkUrl, `set "$curzaoke_coming" "${clean}"`);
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
  const preferredRoot = vdjRootDir.trim() || getDefaultVirtualDjDir();
  const vdjDir = await ensureWritableDir(preferredRoot, '');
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

import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  net,
  screen,
  session,
  shell,
  Tray,
} from 'electron';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  encodeCatalog,
  type GigClosedPromo,
  type LocalTrack,
  type SongRequestDoc,
  type YouTubeSearchResult,
} from '@karaoke-desk/shared';
import {
  loadDjAdminKey,
  loadLibraryIndex,
  loadSettings,
  saveDjAdminKey,
  saveLibraryIndex,
  saveSettings,
  type DjSettings,
} from './store';
import { scanKaraokeFolders } from './scanner';
import { searchYouTubeKaraoke } from './youtubeSearch';
import {
  getDirectKaraokeStreamUrl,
  prepareKaraokeSnippetForGuest,
  prunePreviewCache,
  runConfigurableSourcingHook,
} from './sourcingHook';
import {
  blockGuestByRequest,
  completeCloudSearch,
  deleteCloudRequest,
  pollCloudBooth,
  publishCatalogToCloud,
  reportSnippetError,
  resetCloudGig,
  unblockGuestById,
  updateCloudGig,
  updateCloudRequest,
  updateGuestBanStatus,
  uploadSnippetToCloud,
} from './cloudClient';
import { KaraokeFolderWatcher } from './folderWatcher';
import { clearFastAudioCache } from './fastAudioPreview';
import {
  exportVirtualDjQrOverlays,
  exportVirtualDjThemePack,
  flashVirtualDjTextBanner,
  getDefaultVirtualDjDir,
  getVirtualDjDecksState,
  installCurzaokeStageLoopVideo,
  installCurzaokeVdjProSkin,
  installCurzaokeVdjVideoSkin,
  installVirtualDjFolderPack,
  setVirtualDjComingTimerVar,
  loadTrackToVirtualDjDeck,
  sendTrackToVirtualDjKaraoke,
  setVirtualDjLiveBannerVar,
  setVirtualDjQrLogo,
  syncVirtualDjKaraokePlaylist,
  testVirtualDjConnection,
  toggleVirtualDjMasterVideo,
  updateVirtualDjBroadcastOverlay,
  updateVirtualDjDeckComment,
  type VdjBannerFont,
  type VdjOverlayTheme,
  type VdjQueueTrack,
} from './virtualDj';
import { checkYtDlpStatus, installManagedYtDlp } from './ytdlpManager';
import { refreshVirtualDjSimulator, startVirtualDjSimulator } from './vdjSimulator';
import { checkForCurzaokeUpdate, downloadAndRunCurzaokeUpdate } from './autoUpdater';

let mainWindow: BrowserWindow | null = null;
let splashWindow: BrowserWindow | null = null;
let tvOverlayWindow: BrowserWindow | null = null;
let dockPillWindow: BrowserWindow | null = null;
let dockToastWindow: BrowserWindow | null = null;
let dockToastTimer: NodeJS.Timeout | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let syncInProgress = false;

let vdjDockActive = false;
let vdjDrawerOpen = false;
let savedNormalBounds: Electron.Rectangle | null = null;
let dockBadgeState = { pendingCount: 0, queueCount: 0 };
let dockDesiredHeight = 440;
const activeSnippetIds = new Set<string>();

let cachedPickDataUrl = '';
let cachedLiarFontDataUrl = '';
let cachedDragIcon: Electron.NativeImage | null = null;

const DRAG_ICON_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABgAAAAYCAYAAADgdz34AAAAWElEQVR42mP8z8DwnwENMNJSwaiBUQNGDRg1YNSAUQNGDRg1YNSAUQPoawD7////GejJw4cP/9PTgP///zPQk0fLglEDRg0YNWDUgFEDRg0YNWDUgFED6GsAAJv5D9u57Y2eAAAAAElFTkSuQmCC';

function getDragIconImage(): Electron.NativeImage {
  if (cachedDragIcon && !cachedDragIcon.isEmpty()) {
    return cachedDragIcon;
  }
  try {
    const img = nativeImage.createFromPath(getAppIconPath());
    if (!img.isEmpty()) {
      cachedDragIcon = img.resize({ width: 32, height: 32, quality: 'good' });
      return cachedDragIcon;
    }
  } catch {
    // fallback below
  }
  cachedDragIcon = nativeImage.createFromDataURL(DRAG_ICON_DATA_URL);
  return cachedDragIcon;
}

function resolveDraggableMediaPath(rawPath: string): string | null {
  if (!rawPath || !rawPath.trim()) return null;
  const normalized = path.resolve(rawPath.trim());
  // VirtualDJ decks pair .mp3 + .cdg automatically when you drop the .mp3
  if (/\.cdg$/i.test(normalized)) {
    const pairedMp3 = normalized.replace(/\.cdg$/i, '.mp3');
    if (fsSync.existsSync(pairedMp3)) {
      return pairedMp3;
    }
  }
  if (fsSync.existsSync(normalized)) {
    return normalized;
  }
  return null;
}

function getAppIconPath(): string {
  const distIcon = path.join(__dirname, '..', 'dist', 'curzaoke-icon.png');
  const publicIcon = path.join(__dirname, '..', 'public', 'curzaoke-icon.png');
  return app.isPackaged ? distIcon : publicIcon;
}

function getPickLogoPath(): string {
  const distPick = path.join(__dirname, '..', 'dist', 'curzaoke-pick.png');
  const publicPick = path.join(__dirname, '..', 'public', 'curzaoke-pick.png');
  return app.isPackaged ? distPick : publicPick;
}

function getLiarFontPath(): string {
  const srcFont = path.join(__dirname, '..', 'src', 'assets', 'LiarScript.ttf');
  const publicFont = path.join(__dirname, '..', 'public', 'LiarScript.ttf');
  return app.isPackaged ? publicFont : srcFont;
}

async function warmBrandAssetCache(): Promise<void> {
  if (!cachedPickDataUrl) {
    try {
      const buf = await fs.readFile(getPickLogoPath());
      cachedPickDataUrl = `data:image/png;base64,${buf.toString('base64')}`;
    } catch {
      try {
        const jpg = await fs.readFile(getAppIconPath());
        cachedPickDataUrl = `data:image/jpeg;base64,${jpg.toString('base64')}`;
      } catch {
        // ignore
      }
    }
  }
  if (!cachedLiarFontDataUrl) {
    const candidates = [
      getLiarFontPath(),
      path.join(__dirname, '..', 'dist', 'LiarScript.ttf'),
      path.join(__dirname, '..', 'src', 'assets', 'LiarScript.ttf'),
    ];
    for (const candidate of candidates) {
      try {
        const fontBuf = await fs.readFile(candidate);
        cachedLiarFontDataUrl = `data:font/ttf;base64,${fontBuf.toString('base64')}`;
        break;
      } catch {
        // try next
      }
    }
  }
  getDragIconImage();
}

async function createSplashWindow(): Promise<void> {
  await warmBrandAssetCache();
  splashWindow = new BrowserWindow({
    width: 500,
    height: 330,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    center: true,
    show: false,
    webPreferences: { sandbox: true },
  });
  splashWindow.setAlwaysOnTop(true, 'screen-saver', 1);
  splashWindow.setVisibleOnAllWorkspaces(true);

  const html = `<!doctype html>
<html>
<head><style>
  ${
    cachedLiarFontDataUrl
      ? `@font-face { font-family: 'Liar Script'; src: url('${cachedLiarFontDataUrl}') format('truetype'); }`
      : ''
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 500px;
    height: 330px;
    background: transparent;
    display: grid;
    place-items: center;
    font-family: 'Segoe UI', system-ui, sans-serif;
    user-select: none;
    overflow: hidden;
  }
  .card {
    position: relative;
    width: 472px;
    height: 302px;
    border-radius: 28px;
    background: linear-gradient(155deg, rgba(11, 18, 42, 0.97), rgba(4, 7, 18, 0.99));
    border: 1.5px solid rgba(236, 201, 104, 0.48);
    box-shadow: 0 28px 64px rgba(0, 0, 0, 0.78), inset 0 1px 0 rgba(255, 255, 255, 0.12);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    overflow: hidden;
    animation: cardIn 0.42s cubic-bezier(0.16, 1, 0.3, 1);
  }
  @keyframes cardIn {
    from { opacity: 0; transform: scale(0.93) translateY(8px); }
    to { opacity: 1; transform: scale(1) translateY(0); }
  }
  .aura {
    position: absolute;
    top: -60px;
    width: 300px;
    height: 220px;
    border-radius: 50%;
    background: radial-gradient(circle, rgba(59, 130, 246, 0.42), rgba(236, 201, 104, 0.2), transparent 72%);
    filter: blur(22px);
    animation: breathe 2.4s ease-in-out infinite;
  }
  @keyframes breathe {
    0%, 100% { transform: scale(1); opacity: 0.85; }
    50% { transform: scale(1.12); opacity: 1; }
  }
  .crest {
    position: relative;
    z-index: 1;
    width: 124px;
    height: 124px;
    object-fit: contain;
    filter: drop-shadow(0 0 26px rgba(59, 130, 246, 0.6)) drop-shadow(0 8px 18px rgba(0,0,0,0.7));
    animation: crestFloat 2.6s ease-in-out infinite;
  }
  @keyframes crestFloat {
    0%, 100% { transform: translateY(0); }
    50% { transform: translateY(-4px); }
  }
  .brand {
    position: relative;
    z-index: 1;
    font-family: 'Liar Script', Georgia, cursive;
    font-size: 52px;
    line-height: 0.92;
    background: linear-gradient(180deg, #ffffff 10%, #f8e59d 64%, #d4a62e 100%);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    padding: 0 8px;
  }
  .tagline {
    position: relative;
    z-index: 1;
    font-family: 'Liar Script', Georgia, cursive;
    font-size: 20px;
    color: #dbeafe;
    margin-top: -6px;
  }
  .bar-wrap {
    position: relative;
    z-index: 1;
    width: 240px;
    height: 4px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.1);
    overflow: hidden;
    margin-top: 8px;
  }
  .bar-fill {
    width: 45%;
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, #38bdf8, #ecc968, #ffffff);
    animation: slideBar 1.2s ease-in-out infinite;
  }
  @keyframes slideBar {
    0% { transform: translateX(-110%); }
    100% { transform: translateX(250%); }
  }
  .status {
    position: relative;
    z-index: 1;
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.05em;
    color: #dbeafe;
    min-height: 18px;
    transition: opacity 0.25s ease;
  }
</style></head>
<body>
  <div class="card">
    <div class="aura"></div>
    ${cachedPickDataUrl ? `<img class="crest" src="${cachedPickDataUrl}" />` : ''}
    <div class="brand">Curzaoke</div>
    <div class="tagline">everybody's a star</div>
    <div class="bar-wrap"><div class="bar-fill"></div></div>
    <div class="status" id="splashMsg">Looking at the stars...</div>
  </div>
  <script>
    const quips = [
      "Looking at the stars...",
      "Checking the mail one more time...",
      "Telling you now before you go...",
      "Waking up Megan...",
      "Falling in love with a girl I'll never know..."
    ];
    for (let i = quips.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [quips[i], quips[j]] = [quips[j], quips[i]];
    }
    const seq = [quips[0], quips[1], "Loading Absolutely Everything"];
    const el = document.getElementById('splashMsg');
    if (el) {
      el.textContent = seq[0];
      let idx = 1;
      const timer = setInterval(() => {
        if (idx >= seq.length) { clearInterval(timer); return; }
        el.style.opacity = '0';
        setTimeout(() => {
          el.textContent = seq[idx++];
          el.style.opacity = '1';
        }, 180);
      }, 820);
    }
  </script>
</body></html>`;

  await splashWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  splashWindow.show();
  splashWindow.moveTop();
  splashWindow.focus();
}

function closeSplashWindow(): void {
  if (splashWindow && !splashWindow.isDestroyed()) {
    splashWindow.destroy();
    splashWindow = null;
  }
}

async function fulfillGuestSnippet(videoId: string): Promise<{ ok: boolean; error?: string }> {
  const cleanId = videoId.trim();
  if (!/^[a-zA-Z0-9_-]{6,15}$/.test(cleanId)) {
    return { ok: false, error: 'Invalid video ID' };
  }
  if (activeSnippetIds.has(cleanId)) {
    return { ok: true };
  }
  activeSnippetIds.add(cleanId);
  try {
    const { buffer, isTrimmed } = await prepareKaraokeSnippetForGuest(cleanId);
    await uploadSnippetToCloud(cleanId, buffer, isTrimmed);
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Snippet preparation failed';
    await reportSnippetError(cleanId, msg).catch(() => {});
    return { ok: false, error: msg };
  } finally {
    activeSnippetIds.delete(cleanId);
  }
}

function positionDrawerAnchoredToPill(): void {
  if (!mainWindow || mainWindow.isDestroyed() || !vdjDockActive) return;
  const pillBounds =
    dockPillWindow && !dockPillWindow.isDestroyed() ? dockPillWindow.getBounds() : null;
  const display = pillBounds
    ? screen.getDisplayMatching(pillBounds)
    : screen.getPrimaryDisplay();
  const work = display.workArea;

  const drawerWidth = 428;
  const maxAvailHeight = Math.max(360, work.height - 24);
  const drawerHeight = Math.max(330, Math.min(maxAvailHeight, Math.round(dockDesiredHeight)));

  let x = work.x + work.width - drawerWidth - 10;
  let y = work.y + 12;

  if (pillBounds) {
    const pillCenterX = pillBounds.x + pillBounds.width / 2;
    const workCenterX = work.x + work.width / 2;
    // Connect the drawer FLUSH directly against the glossy Curzaoke pick emblem!
    if (pillCenterX >= workCenterX) {
      x = pillBounds.x - drawerWidth + 24;
      if (x < work.x + 6) {
        x = work.x + work.width - drawerWidth - 6;
        y = pillBounds.y + pillBounds.height - 16;
      } else {
        y = pillBounds.y + 18;
      }
    } else {
      x = pillBounds.x + pillBounds.width - 24;
      if (x + drawerWidth > work.x + work.width - 6) {
        x = work.x + 6;
        y = pillBounds.y + pillBounds.height - 16;
      } else {
        y = pillBounds.y + 18;
      }
    }
  }

  // Clamp cleanly inside screen workArea so it never overflows off-monitor
  if (y + drawerHeight > work.y + work.height - 8) {
    y = Math.max(work.y + 8, work.y + work.height - drawerHeight - 8);
  }
  x = Math.max(work.x + 6, Math.min(work.x + work.width - drawerWidth - 6, x));

  mainWindow.setBounds({
    x: Math.round(x),
    y: Math.round(y),
    width: drawerWidth,
    height: drawerHeight,
  });
}

function renderDockPillHtml(): string {
  const pending = dockBadgeState.pendingCount;
  const queue = dockBadgeState.queueCount;
  const countText = pending > 0 ? String(pending) : queue > 0 ? String(queue) : '';

  return `<!doctype html>
<html>
<head><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%;
    height: 100%;
    background: transparent;
    font-family: 'Segoe UI', system-ui, sans-serif;
    user-select: none;
    overflow: hidden;
  }
  body {
    display: grid;
    place-items: center;
    padding: 24px;
  }
  .pick-stage {
    position: relative;
    width: 100%;
    height: 100%;
    display: grid;
    place-items: center;
    cursor: pointer;
    transition: transform 0.14s cubic-bezier(0.2, 0.9, 0.3, 1);
  }
  .pick-stage:hover {
    transform: scale(1.04);
  }
  .pick-stage:active {
    transform: scale(0.95);
  }
  .pick-aura {
    position: absolute;
    inset: 10%;
    border-radius: 50%;
    background: radial-gradient(circle, rgba(37, 99, 235, 0.55), rgba(236, 201, 104, 0.18), transparent 72%);
    filter: blur(8px);
    pointer-events: none;
  }
  body.has-pending .pick-aura {
    background: radial-gradient(circle, rgba(245, 158, 11, 0.72), rgba(59, 130, 246, 0.3), transparent 72%);
    animation: auraPulse 1.5s ease-in-out infinite;
  }
  @keyframes auraPulse {
    0%, 100% { transform: scale(0.94); opacity: 0.76; }
    50% { transform: scale(1.16); opacity: 1; }
  }
  .pick-img {
    position: relative;
    z-index: 2;
    width: 92%;
    height: 92%;
    object-fit: contain;
    pointer-events: none;
    filter: drop-shadow(0 6px 14px rgba(0, 0, 0, 0.72));
  }
  .badge {
    position: absolute;
    top: 2%;
    right: 2%;
    z-index: 4;
    min-width: 26px;
    height: 26px;
    padding: 0 7px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 900;
    display: ${countText ? 'grid' : 'none'};
    place-items: center;
    border: 2.5px solid #050814;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.65);
    pointer-events: none;
    background: ${pending > 0 ? 'linear-gradient(135deg, #fbbf24, #ef4444)' : 'linear-gradient(135deg, #f5dc86, #c69422)'};
    color: ${pending > 0 ? '#ffffff' : '#050814'};
  }
  .badge.ring::after {
    content: '';
    position: absolute;
    inset: -5px;
    border-radius: 999px;
    border: 2.5px solid #f59e0b;
    animation: sonar 1.5s ease-out infinite;
  }
  @keyframes sonar {
    0% { transform: scale(0.85); opacity: 0.9; }
    100% { transform: scale(1.75); opacity: 0; }
  }
  /* Invisible corner resize hotspots (avoids Windows DWM titlebar caption leak!) */
  .rz {
    position: fixed;
    width: 18px;
    height: 18px;
    z-index: 9;
  }
  .rz-se { right: 0; bottom: 0; cursor: nwse-resize; }
  .rz-nw { left: 0; top: 0; cursor: nwse-resize; }
  .rz-ne { right: 0; top: 0; cursor: nesw-resize; }
  .rz-sw { left: 0; bottom: 0; cursor: nesw-resize; }
</style></head>
<body class="${pending > 0 ? 'has-pending' : ''}">
  <div class="rz rz-nw" data-corner="nw" title="Drag corner to resize"></div>
  <div class="rz rz-ne" data-corner="ne" title="Drag corner to resize"></div>
  <div class="rz rz-sw" data-corner="sw" title="Drag corner to resize"></div>
  <div class="rz rz-se" data-corner="se" title="Drag corner to resize"></div>
  <div class="pick-stage" id="pickStage" title="Click: Open/Hide Curzaoke • Drag: Move • Drag Corners: Resize • Right-Click: Options">
    <div class="pick-aura"></div>
    ${cachedPickDataUrl ? `<img class="pick-img" src="${cachedPickDataUrl}" />` : ''}
    <div class="badge ${pending > 0 ? 'ring' : ''}" id="badgeEl">${countText}</div>
  </div>
  <script>
    const stage = document.getElementById('pickStage');
    let down = false;
    let dragging = false;
    let resizingCorner = null;
    let startScreenX = 0;
    let startScreenY = 0;
    let startSize = window.innerWidth;
    let offsetX = 0;
    let offsetY = 0;

    document.querySelectorAll('.rz').forEach((el) => {
      el.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        try { el.setPointerCapture(e.pointerId); } catch {}
        resizingCorner = el.dataset.corner;
        startScreenX = e.screenX;
        startScreenY = e.screenY;
        startSize = window.innerWidth;
      });
    });

    stage.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || resizingCorner) return;
      try { stage.setPointerCapture(e.pointerId); } catch {}
      down = true;
      dragging = false;
      startScreenX = e.screenX;
      startScreenY = e.screenY;
      offsetX = e.clientX;
      offsetY = e.clientY;
    });

    window.addEventListener('pointermove', (e) => {
      if (resizingCorner && window.karaokeApi) {
        const dx = e.screenX - startScreenX;
        const dy = e.screenY - startScreenY;
        let delta = 0;
        if (resizingCorner === 'se') delta = Math.max(dx, dy);
        else if (resizingCorner === 'nw') delta = Math.max(-dx, -dy);
        else if (resizingCorner === 'ne') delta = Math.max(dx, -dy);
        else if (resizingCorner === 'sw') delta = Math.max(-dx, dy);
        window.karaokeApi.resizeDockPill(Math.round(startSize + delta), resizingCorner);
        return;
      }
      if (!down) return;
      const dx = Math.abs(e.screenX - startScreenX);
      const dy = Math.abs(e.screenY - startScreenY);
      if (!dragging && (dx > 5 || dy > 5)) {
        dragging = true;
      }
      if (dragging && window.karaokeApi) {
        window.karaokeApi.moveDockPill(Math.round(e.screenX - offsetX), Math.round(e.screenY - offsetY));
      }
    });

    window.addEventListener('pointerup', (e) => {
      if (resizingCorner) {
        resizingCorner = null;
        return;
      }
      if (!down) return;
      down = false;
      if (!dragging && e.button === 0 && window.karaokeApi) {
        window.karaokeApi.toggleVdjDockDrawer();
      }
      dragging = false;
    });

    stage.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (window.karaokeApi) window.karaokeApi.openDockPillMenu();
    });

    window.__updateCurzaokeBadge = (pending, queue) => {
      document.body.classList.toggle('has-pending', pending > 0);
      const el = document.getElementById('badgeEl');
      if (!el) return;
      const txt = pending > 0 ? String(pending) : queue > 0 ? String(queue) : '';
      el.textContent = txt;
      el.style.display = txt ? 'grid' : 'none';
      el.classList.toggle('ring', pending > 0);
      el.style.background = pending > 0
        ? 'linear-gradient(135deg, #fbbf24, #ef4444)'
        : 'linear-gradient(135deg, #f5dc86, #c69422)';
      el.style.color = pending > 0 ? '#ffffff' : '#050814';
    };
  </script>
</body></html>`;
}

function updateDockPillLive(): void {
  if (!dockPillWindow || dockPillWindow.isDestroyed()) return;
  dockPillWindow.webContents
    .executeJavaScript(
      `window.__updateCurzaokeBadge && window.__updateCurzaokeBadge(${dockBadgeState.pendingCount}, ${dockBadgeState.queueCount})`
    )
    .catch(() => {});
}

async function showDockRequestNotification(payload: {
  singerName: string;
  songTitle: string;
  artist?: string;
}): Promise<void> {
  if (!vdjDockActive || !dockPillWindow || dockPillWindow.isDestroyed()) return;
  const pill = dockPillWindow.getBounds();
  const display = screen.getDisplayMatching(pill);
  const work = display.workArea;
  const toastW = 310;
  const toastH = 72;

  const placeLeft = pill.x + pill.width / 2 >= work.x + work.width / 2;
  const x = placeLeft
    ? Math.max(work.x + 8, pill.x - toastW - 8)
    : Math.min(work.x + work.width - toastW - 8, pill.x + pill.width + 8);
  const y = Math.max(work.y + 8, Math.min(work.y + work.height - toastH - 8, pill.y + 8));

  if (!dockToastWindow || dockToastWindow.isDestroyed()) {
    dockToastWindow = new BrowserWindow({
      width: toastW,
      height: toastH,
      x: Math.round(x),
      y: Math.round(y),
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      skipTaskbar: true,
      resizable: false,
      focusable: false,
      hasShadow: false,
      webPreferences: { sandbox: true },
    });
    dockToastWindow.setAlwaysOnTop(true, 'screen-saver');
    dockToastWindow.webContents.on('will-navigate', (e, url) => {
      if (url === 'curzaoke://open-inbox') {
        e.preventDefault();
        if (dockToastWindow && !dockToastWindow.isDestroyed()) dockToastWindow.hide();
        applyVdjDockMode(true, true).catch(() => {});
      }
    });
    dockToastWindow.on('closed', () => {
      dockToastWindow = null;
    });
  } else {
    dockToastWindow.setBounds({ x: Math.round(x), y: Math.round(y), width: toastW, height: toastH });
  }

  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const html = `<!doctype html>
<html><head><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { width: 310px; height: 72px; background: transparent; font-family: 'Segoe UI', system-ui, sans-serif; overflow: hidden; padding: 4px; }
  .toast {
    width: 100%; height: 100%; border-radius: 16px;
    background: linear-gradient(135deg, rgba(13, 22, 52, 0.97), rgba(6, 10, 24, 0.98));
    border: 1.5px solid rgba(245, 158, 11, 0.85);
    box-shadow: 0 10px 26px rgba(0,0,0,0.68), 0 0 18px rgba(245,158,11,0.28);
    padding: 9px 13px; display: flex; flex-direction: column; justify-content: center; gap: 2px;
    cursor: pointer; animation: popIn 0.24s cubic-bezier(0.16, 1, 0.3, 1);
  }
  @keyframes popIn { from { opacity: 0; transform: translateX(12px) scale(0.96); } to { opacity: 1; transform: translateX(0) scale(1); } }
  .kicker { font-size: 10px; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase; color: #fbbf24; }
  .song { font-size: 13px; font-weight: 800; color: #f8fafc; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .sub { font-size: 11px; color: #cbd5f5; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style></head>
<body>
  <div class="toast" onclick="window.location.href='curzaoke://open-inbox'">
    <div class="kicker">🎤 New Curzaoke Request</div>
    <div class="song">${esc(payload.songTitle)}</div>
    <div class="sub">${esc(payload.singerName)}${payload.artist ? ' • ' + esc(payload.artist) : ''}</div>
  </div>
</body></html>`;

  await dockToastWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  dockToastWindow.showInactive();

  if (dockToastTimer) clearTimeout(dockToastTimer);
  dockToastTimer = setTimeout(() => {
    if (dockToastWindow && !dockToastWindow.isDestroyed()) {
      dockToastWindow.hide();
    }
  }, 5500);
}

async function ensureDockPillWindow(): Promise<void> {
  if (dockPillWindow && !dockPillWindow.isDestroyed()) {
    updateDockPillLive();
    if (!dockPillWindow.isVisible()) dockPillWindow.showInactive();
    return;
  }

  await warmBrandAssetCache();
  const primary = screen.getPrimaryDisplay();
  const work = primary.workArea;
  const initialSize = 148;

  // IMPORTANT: Match splashWindow exact Windows composition flags AND keep width >= 140px
  // (Windows 10 SM_CXMINTRACK = 136px — narrower transparent frameless windows trigger DWM's
  // classic white titlebar strip!). Transparent 24px padding keeps the pick visually ~100px.
  dockPillWindow = new BrowserWindow({
    width: initialSize,
    height: initialSize,
    x: work.x + work.width - initialSize + 6,
    y: work.y + 6,
    title: '',
    frame: false,
    thickFrame: false,
    hasShadow: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  dockPillWindow.webContents.on('page-title-updated', (e) => e.preventDefault());
  dockPillWindow.setAlwaysOnTop(true, 'screen-saver', 1);
  dockPillWindow.setVisibleOnAllWorkspaces(true);

  dockPillWindow.on('moved', () => {
    if (vdjDockActive && vdjDrawerOpen) {
      positionDrawerAnchoredToPill();
    }
  });

  dockPillWindow.on('resized', () => {
    if (vdjDockActive && vdjDrawerOpen) {
      positionDrawerAnchoredToPill();
    }
  });

  dockPillWindow.on('closed', () => {
    dockPillWindow = null;
  });

  await dockPillWindow.loadURL(
    `data:text/html;charset=utf-8,${encodeURIComponent(renderDockPillHtml())}`
  );
  dockPillWindow.showInactive();
}

async function applyVdjDockMode(
  active: boolean,
  drawerOpen: boolean
): Promise<{ vdjDockActive: boolean; vdjDrawerOpen: boolean }> {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
  }
  if (!mainWindow) return { vdjDockActive: false, vdjDrawerOpen: false };

  const primary = screen.getPrimaryDisplay();
  const work = primary.workArea;

  if (active) {
    const enteringDock = !vdjDockActive;
    if (enteringDock) {
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      savedNormalBounds = mainWindow.getBounds();
      vdjDockActive = true;
      mainWindow.setMinimumSize(390, 320);
      mainWindow.setAlwaysOnTop(true, 'floating');
    }

    vdjDrawerOpen = drawerOpen;

    // Instant toggle path: if pill already exists, do ZERO HTML reloading!
    if (dockPillWindow && !dockPillWindow.isDestroyed()) {
      if (drawerOpen) {
        positionDrawerAnchoredToPill();
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
      } else {
        mainWindow.hide();
      }
      if (!dockPillWindow.isVisible()) dockPillWindow.showInactive();
    } else {
      await ensureDockPillWindow();
      positionDrawerAnchoredToPill();
      if (drawerOpen) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
      } else {
        mainWindow.hide();
      }
    }
  } else {
    vdjDockActive = false;
    vdjDrawerOpen = false;
    if (dockToastWindow && !dockToastWindow.isDestroyed()) {
      dockToastWindow.destroy();
      dockToastWindow = null;
    }
    if (dockPillWindow && !dockPillWindow.isDestroyed()) {
      dockPillWindow.destroy();
      dockPillWindow = null;
    }
    mainWindow.setAlwaysOnTop(false);
    mainWindow.setMinimumSize(1000, 680);
    if (savedNormalBounds) {
      mainWindow.setBounds(savedNormalBounds);
    } else {
      mainWindow.setBounds({
        x: work.x + Math.max(0, Math.round((work.width - 1320) / 2)),
        y: work.y + Math.max(0, Math.round((work.height - 840) / 2)),
        width: Math.min(1320, work.width - 40),
        height: Math.min(840, work.height - 40),
      });
    }
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }

  mainWindow.webContents.send('dock:modeChanged', { vdjDockActive, vdjDrawerOpen });
  return { vdjDockActive, vdjDrawerOpen };
}

function getAllWatchFolders(settings: DjSettings): string[] {
  const dirs = [...settings.libraryFolders];
  if (settings.watchedRequestsDir.trim()) {
    dirs.push(settings.watchedRequestsDir.trim());
  }
  return Array.from(new Set(dirs.filter(Boolean)));
}

async function runScanAndOptionalPublish(publishToCloud: boolean): Promise<{
  totalTracks: number;
  scannedAt: string;
  published: boolean;
  error?: string;
}> {
  if (syncInProgress) {
    const current = loadLibraryIndex();
    return { totalTracks: current.tracks.length, scannedAt: current.scannedAt, published: false };
  }
  syncInProgress = true;
  try {
    const settings = loadSettings();
    const folders = getAllWatchFolders(settings);
    if (folders.length === 0) {
      return { totalTracks: 0, scannedAt: new Date().toISOString(), published: false };
    }

    const scanRes = await scanKaraokeFolders(folders);
    const scannedAt = new Date().toISOString();
    saveLibraryIndex({ scannedAt, tracks: scanRes.tracks });

    let published = false;
    let publishError: string | undefined;

    if (publishToCloud && settings.cloudAppUrl.trim() && loadDjAdminKey().trim()) {
      try {
        const catalog = encodeCatalog(scanRes.tracks, settings.djName, scannedAt);
        await publishCatalogToCloud(catalog);
        published = true;
      } catch (err) {
        publishError = err instanceof Error ? err.message : 'Auto-publish failed';
      }
    }

    mainWindow?.webContents.send('library:autoSynced', {
      tracks: scanRes.tracks,
      scannedAt,
      published,
      error: publishError,
    });

    return {
      totalTracks: scanRes.tracks.length,
      scannedAt,
      published,
      error: publishError,
    };
  } finally {
    syncInProgress = false;
  }
}

const folderWatcher = new KaraokeFolderWatcher(() => {
  const settings = loadSettings();
  if (settings.autoSyncFolders) {
    runScanAndOptionalPublish(true).catch(() => {});
  }
});

function refreshFolderWatcher(): void {
  const settings = loadSettings();
  if (settings.autoSyncFolders) {
    folderWatcher.watch(getAllWatchFolders(settings));
  } else {
    folderWatcher.stop();
  }
}

function showMainWindow(): void {
  if (!mainWindow) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createTray(): void {
  if (tray) return;
  const img = nativeImage.createFromPath(getAppIconPath()).resize({ width: 20, height: 20 });
  tray = new Tray(img.isEmpty() ? nativeImage.createFromDataURL(DRAG_ICON_DATA_URL) : img);
  tray.setToolTip('Curzaoke Collection — Live Auto-Sync Active');

  const contextMenu = Menu.buildFromTemplate([
    { label: 'Open Curzaoke Collection', click: () => showMainWindow() },
    {
      label: 'Toggle VirtualDJ Floating Dock (Ctrl+Shift+K)',
      click: () => {
        if (!vdjDockActive) {
          applyVdjDockMode(true, true).catch(() => {});
        } else {
          applyVdjDockMode(true, !vdjDrawerOpen).catch(() => {});
        }
      },
    },
    {
      label: 'Scan & Sync Songbook Now',
      click: () => {
        runScanAndOptionalPublish(true).catch(() => {});
      },
    },
    { type: 'separator' },
    {
      label: 'Quit Curzaoke Collection',
      click: () => {
        isQuitting = true;
        folderWatcher.stop();
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
  tray.on('click', () => showMainWindow());
  tray.on('double-click', () => showMainWindow());
}

function createWindow(): void {
  const bootStartedAt = Date.now();
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 1000,
    minHeight: 680,
    frame: false,
    show: false,
    backgroundColor: '#050814',
    title: 'Curzaoke Collection — Virtual DJ Companion',
    icon: getAppIconPath(),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.once('ready-to-show', () => {
    const elapsed = Date.now() - bootStartedAt;
    const minSplashMs = 1050;
    const delay = Math.max(0, minSplashMs - elapsed);
    setTimeout(() => {
      closeSplashWindow();
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.show();
        mainWindow.focus();
      }
    }, delay);
  });

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window:maximizedChanged', true);
  });
  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window:maximizedChanged', false);
  });

  mainWindow.on('close', (event) => {
    const settings = loadSettings();
    if (!isQuitting && settings.minimizeToTray) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpcHandlers(): void {
  ipcMain.handle('settings:get', () => loadSettings());

  ipcMain.handle('settings:save', (_e, partial: Partial<DjSettings>) => {
    const updated = saveSettings(partial);
    refreshFolderWatcher();
    return updated;
  });

  ipcMain.handle('settings:saveDjAdminKey', (_e, key: string) => {
    saveDjAdminKey(key);
    return { hasDjAdminKey: Boolean(loadDjAdminKey()) };
  });

  ipcMain.handle('library:getIndex', () => loadLibraryIndex());

  ipcMain.handle('dialog:pickFolder', async () => {
    const res = await dialog.showOpenDialog({
      properties: ['openDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0];
  });

  ipcMain.handle('dialog:pickCookiesFile', async () => {
    const res = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [{ name: 'Cookies Text File', extensions: ['txt'] }],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0];
  });

  // Built-in 1-Click In-App YouTube Sign-In (exports clean Netscape cookies.txt automatically — zero Firefox/extension needed!)
  ipcMain.handle('youtube:signIn', async () => {
    const ytSession = session.fromPartition('persist:curzaoke_yt');
    const outPath = path.join(app.getPath('userData'), 'youtube-cookies.txt');

    const exportNetscapeCookies = async (): Promise<{ signedIn: boolean; cookieCount: number }> => {
      const cookies = await ytSession.cookies.get({});
      const ytCookies = cookies.filter(
        (c) =>
          c.domain &&
          (c.domain.includes('youtube.com') ||
            c.domain.includes('google.com') ||
            c.domain.includes('youtu.be'))
      );
      const hasAuth = ytCookies.some((c) =>
        ['SAPISID', '__Secure-3PSID', 'SID', 'LOGIN_INFO'].includes(c.name)
      );
      const lines = ['# Netscape HTTP Cookie File', '# Exported automatically by Curzaoke Collection'];
      for (const c of ytCookies) {
        const domain = c.domain?.startsWith('.') ? c.domain : `.${c.domain || 'youtube.com'}`;
        const includeSub = domain.startsWith('.') ? 'TRUE' : 'FALSE';
        const cPath = c.path || '/';
        const secure = c.secure ? 'TRUE' : 'FALSE';
        const exp = c.expirationDate ? Math.floor(c.expirationDate) : Math.floor(Date.now() / 1000) + 31536000;
        lines.push(`${domain}\t${includeSub}\t${cPath}\t${secure}\t${exp}\t${c.name}\t${c.value}`);
      }
      await fs.writeFile(outPath, `${lines.join('\n')}\n`, 'utf8');
      return { signedIn: hasAuth, cookieCount: ytCookies.length };
    };

    return new Promise<{ signedIn: boolean; cookiesPath: string; cookieCount: number }>((resolve) => {
      let finished = false;
      const loginWin = new BrowserWindow({
        width: 520,
        height: 700,
        title: 'Sign Into YouTube — Curzaoke Collection',
        autoHideMenuBar: true,
        backgroundColor: '#0f172a',
        parent: mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined,
        webPreferences: {
          partition: 'persist:curzaoke_yt',
          contextIsolation: true,
          nodeIntegration: false,
        },
      });

      const finish = async () => {
        if (finished) return;
        finished = true;
        try {
          const { signedIn, cookieCount } = await exportNetscapeCookies();
          if (signedIn) {
            saveSettings({ ytCookiesFile: outPath, ytCookiesBrowser: '' });
            clearFastAudioCache();
          }
          resolve({ signedIn, cookiesPath: signedIn ? outPath : '', cookieCount });
        } catch {
          resolve({ signedIn: false, cookiesPath: '', cookieCount: 0 });
        }
      };

      const checkIfLoggedIn = async () => {
        if (finished || loginWin.isDestroyed()) return;
        const url = loginWin.webContents.getURL();
        if (/^https:\/\/(www\.|m\.)?youtube\.com\//i.test(url)) {
          const cookies = await ytSession.cookies.get({ domain: 'youtube.com' });
          const hasAuth = cookies.some((c) =>
            ['SAPISID', '__Secure-3PSID', 'LOGIN_INFO'].includes(c.name)
          );
          if (hasAuth) {
            setTimeout(() => {
              if (!loginWin.isDestroyed()) loginWin.close();
            }, 900);
          }
        }
      };

      loginWin.webContents.on('did-navigate', () => {
        checkIfLoggedIn().catch(() => {});
      });
      loginWin.webContents.on('did-finish-load', () => {
        checkIfLoggedIn().catch(() => {});
      });
      loginWin.on('closed', () => {
        finish().catch(() => {});
      });

      loginWin.loadURL(
        'https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fwww.youtube.com%2F'
      );
    });
  });

  ipcMain.handle('youtube:signOut', async () => {
    const ytSession = session.fromPartition('persist:curzaoke_yt');
    await ytSession.clearStorageData().catch(() => {});
    const outPath = path.join(app.getPath('userData'), 'youtube-cookies.txt');
    await fs.rm(outPath, { force: true }).catch(() => {});
    saveSettings({ ytCookiesFile: '', ytCookiesBrowser: '' });
    clearFastAudioCache();
    return { ok: true };
  });

  ipcMain.handle('dialog:pickTrackFile', async () => {
    const res = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [
        { name: 'Karaoke Files', extensions: ['mp4', 'zip', 'mp3', 'mkv', 'webm', 'avi', 'mov'] },
        { name: 'All Files', extensions: ['*'] },
      ],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0];
  });

  ipcMain.handle('library:scan', async (_e, folders?: string[]) => {
    const settings = loadSettings();
    const targetFolders =
      folders && folders.length > 0 ? folders : getAllWatchFolders(settings);
    const scanRes = await scanKaraokeFolders(targetFolders);
    const scannedAt = new Date().toISOString();
    saveLibraryIndex({ scannedAt, tracks: scanRes.tracks });
    refreshFolderWatcher();
    return { ...scanRes, scannedAt };
  });

  ipcMain.handle('library:exportCatalog', async () => {
    const settings = loadSettings();
    const index = loadLibraryIndex();
    const catalog = encodeCatalog(index.tracks, settings.djName);
    const saveRes = await dialog.showSaveDialog({
      title: 'Export Songbook catalog.json',
      defaultPath: 'catalog.json',
      filters: [{ name: 'JSON File', extensions: ['json'] }],
    });
    if (saveRes.canceled || !saveRes.filePath) return { canceled: true };
    await fs.writeFile(saveRes.filePath, JSON.stringify(catalog), 'utf8');
    return { canceled: false, filePath: saveRes.filePath, totalTracks: catalog.totalTracks };
  });

  ipcMain.handle('library:publishCloud', async () => {
    const settings = loadSettings();
    const index = loadLibraryIndex();
    const catalog = encodeCatalog(index.tracks, settings.djName);
    return publishCatalogToCloud(catalog);
  });

  ipcMain.handle('cloud:poll', () => pollCloudBooth());

  ipcMain.handle(
    'cloud:updateGig',
    (
      _e,
      updates: {
        djName?: string;
        venueName?: string;
        acceptingRequests?: boolean;
        pinRequired?: boolean;
        pin?: string;
        relayOnline?: boolean;
        lastCallMinutes?: number | null;
        lastCallMessage?: string;
        promo?: Partial<GigClosedPromo>;
      }
    ) => updateCloudGig(updates)
  );

  ipcMain.handle(
    'cloud:updateRequest',
    (
      _e,
      requestId: string,
      updates: Partial<
        Pick<
          SongRequestDoc,
          'status' | 'djNote' | 'youtubeUrl' | 'youtubeTitle' | 'inLibrary' | 'trackId'
        >
      >
    ) => updateCloudRequest(requestId, updates)
  );

  ipcMain.handle('cloud:deleteRequest', (_e, requestId: string) => deleteCloudRequest(requestId));

  ipcMain.handle('cloud:resetGig', (_e, options?: { closeRequests?: boolean }) =>
    resetCloudGig(options)
  );

  ipcMain.handle(
    'cloud:blockGuest',
    (_e, requestId: string, options?: { permanent?: boolean; reason?: string }) =>
      blockGuestByRequest(requestId, options)
  );

  ipcMain.handle('cloud:unblockGuest', (_e, blockId: string) => unblockGuestById(blockId));

  ipcMain.handle(
    'cloud:updateGuestBan',
    (_e, blockId: string, updates: { active?: boolean; permanent?: boolean; reason?: string }) =>
      updateGuestBanStatus(blockId, updates)
  );

  ipcMain.handle(
    'cloud:completeSearch',
    (
      _e,
      searchId: string,
      payload: { status: 'done' | 'error'; results?: YouTubeSearchResult[]; error?: string }
    ) => completeCloudSearch(searchId, payload)
  );

  ipcMain.handle('youtube:search', async (_e, query: string, limit = 8) => {
    return searchYouTubeKaraoke(query, limit);
  });

  ipcMain.handle(
    'hook:run',
    async (
      event,
      payload: { requestId: string; url: string; artist: string; title: string }
    ) => {
      const settings = loadSettings();
      return runConfigurableSourcingHook({
        commandTemplate: settings.sourcingCommandTemplate,
        filenamePattern: settings.downloadFilenamePattern,
        outputDir: settings.watchedRequestsDir,
        url: payload.url,
        artist: payload.artist,
        title: payload.title,
        onLog: (line) => {
          event.sender.send('hook:log', { requestId: payload.requestId, line });
        },
      });
    }
  );

  ipcMain.on('drag:start', (event, filePath: string) => {
    const draggablePath = resolveDraggableMediaPath(filePath);
    if (!draggablePath) return;
    event.sender.startDrag({
      file: draggablePath,
      icon: getDragIconImage(),
    });
  });

  ipcMain.handle('shell:revealFile', (_e, filePath: string) => {
    if (filePath) shell.showItemInFolder(filePath);
  });

  ipcMain.handle('shell:openExternal', (_e, url: string) => {
    if (/^https?:\/\//i.test(url)) {
      return shell.openExternal(url);
    }
    return undefined;
  });

  ipcMain.handle('shell:copyText', (_e, text: string) => {
    clipboard.writeText(text);
  });

  ipcMain.handle('library:addSourcedTrack', (_e, track: LocalTrack) => {
    const index = loadLibraryIndex();
    const exists = index.tracks.some((t) => t.filePath.toLowerCase() === track.filePath.toLowerCase());
    if (!exists) {
      index.tracks.push(track);
      saveLibraryIndex({ scannedAt: new Date().toISOString(), tracks: index.tracks });
    }
    return index;
  });

  // VirtualDJ Karaoke Queue M3U sync (#EXTVDJ:<singer>...)
  ipcMain.handle('vdj:syncPlaylist', async (_e, queue: VdjQueueTrack[]) => {
    const settings = loadSettings();
    const res = await syncVirtualDjKaraokePlaylist(settings.vdjDocsDir, queue);
    refreshVirtualDjSimulator(settings.vdjDocsDir).catch(() => {});
    return res;
  });

  // Drag single track directly into VirtualDJ Deck 1/2, Sidelist, or Karaoke Sideview.
  // MUST be 100% synchronous (zero await) so Windows OLE DoDragDrop captures the active mouse drag!
  ipcMain.on('drag:startVdjTrack', (event, item: VdjQueueTrack) => {
    const draggablePath = resolveDraggableMediaPath(item?.filePath || '');
    if (!draggablePath) return;
    event.sender.startDrag({
      file: draggablePath,
      icon: getDragIconImage(),
    });
  });

  // VirtualDJ Network Control HTTP Bridge (VDJ 2023+ Extensions -> Network Control)
  ipcMain.handle('vdj:testConnection', async (_e, customUrl?: string) => {
    const settings = loadSettings();
    return testVirtualDjConnection(customUrl ?? settings.vdjNetworkUrl);
  });

  ipcMain.handle('vdj:sendTrack', async (_e, item: VdjQueueTrack) => {
    const settings = loadSettings();
    const mediaPath = resolveDraggableMediaPath(item.filePath) || path.resolve(item.filePath);
    return sendTrackToVirtualDjKaraoke(
      settings.vdjNetworkUrl,
      mediaPath,
      item.singerName,
      item.comment || '',
      settings.vdjQueueTarget || 'karaoke'
    );
  });

  ipcMain.handle('vdj:loadDeck', async (_e, payload: { deck: 1 | 2; filePath: string }) => {
    const settings = loadSettings();
    const mediaPath = resolveDraggableMediaPath(payload.filePath) || path.resolve(payload.filePath);
    return loadTrackToVirtualDjDeck(settings.vdjNetworkUrl, payload.deck, mediaPath);
  });

  ipcMain.handle(
    'vdj:setDeckComment',
    async (_e, payload: { deck: 1 | 2; comment: string; singerName?: string }) => {
      const settings = loadSettings();
      return updateVirtualDjDeckComment(
        settings.vdjNetworkUrl,
        payload.deck,
        payload.comment,
        payload.singerName
      );
    }
  );

  ipcMain.handle(
    'vdj:exportThemePack',
    async (
      _e,
      payload: {
        djName?: string;
        venueName?: string;
        guestUrlDisplay?: string;
        qrDataUrl: string;
        pin?: string;
        pinRequired?: boolean;
      }
    ) => {
      const settings = loadSettings();
      await warmBrandAssetCache();
      let logoDataUrl = cachedPickDataUrl;
      if (!logoDataUrl) {
        try {
          const buf = await fs.readFile(getAppIconPath());
          logoDataUrl = `data:image/png;base64,${buf.toString('base64')}`;
        } catch {
          // optional
        }
      }
      return exportVirtualDjThemePack({
        vdjRootDir: settings.vdjDocsDir,
        djName: payload.djName || settings.djName,
        venueName: payload.venueName || settings.venueName,
        guestUrlDisplay: payload.guestUrlDisplay || settings.guestPublicUrl,
        qrDataUrl: payload.qrDataUrl,
        pin: payload.pin || '',
        pinRequired: Boolean(payload.pinRequired),
        logoDataUrl,
        liarFontDataUrl: cachedLiarFontDataUrl,
      });
    }
  );

  ipcMain.handle('vdj:toggleVideo', async (_e, mode?: 'toggle' | 'on' | 'off') => {
    const settings = loadSettings();
    return toggleVirtualDjMasterVideo(settings.vdjNetworkUrl, mode || 'toggle');
  });

  ipcMain.handle('vdj:getDefaultDir', () => getDefaultVirtualDjDir());

  // Export live themed QR Overlay PNGs straight into Documents\VirtualDJ\Curzaoke Overlay\
  ipcMain.handle(
    'vdj:exportQrOverlays',
    async (
      _e,
      payload: {
        djName: string;
        guestUrlDisplay: string;
        qrDataUrl: string;
        pin: string;
        pinRequired: boolean;
        theme?: VdjOverlayTheme;
        headline?: string;
        tagline?: string;
        upNext?: string;
      }
    ) => {
      const settings = loadSettings();
      let logoDataUrl = '';
      try {
        const buf = await fs.readFile(getAppIconPath());
        logoDataUrl = `data:image/png;base64,${buf.toString('base64')}`;
      } catch {
        // optional
      }
      const res = await exportVirtualDjQrOverlays({
        vdjRootDir: settings.vdjDocsDir,
        logoDataUrl,
        ...payload,
      });
      refreshVirtualDjSimulator(settings.vdjDocsDir).catch(() => {});
      return res;
    }
  );

  // Trigger VirtualDJ's built-in "text" Video FX via Network Control using effect_string slot 2!
  ipcMain.handle(
    'vdj:flashVideoText',
    async (_e, message: string, options?: { font?: string; scroll?: boolean }) => {
      const settings = loadSettings();
      return flashVirtualDjTextBanner(settings.vdjNetworkUrl, message, options);
    }
  );

  // 1-Click Show/Hide Curzaoke QR Code directly on VirtualDJ's live video output!
  ipcMain.handle(
    'vdj:setQrLogo',
    async (
      _e,
      payload: {
        enabled: boolean;
        djName?: string;
        guestUrlDisplay?: string;
        qrDataUrl?: string;
        pin?: string;
        pinRequired?: boolean;
        theme?: VdjOverlayTheme;
        headline?: string;
        tagline?: string;
        upNext?: string;
      }
    ) => {
      const settings = loadSettings();
      if (!payload.enabled) {
        await setVirtualDjQrLogo(settings.vdjNetworkUrl, false);
        return { ok: true, enabled: false, cornerPath: '' };
      }
      let cornerPath = '';
      if (payload.qrDataUrl) {
        let logoDataUrl = '';
        try {
          const buf = await fs.readFile(getAppIconPath());
          logoDataUrl = `data:image/png;base64,${buf.toString('base64')}`;
        } catch {
          // optional
        }
        const exported = await exportVirtualDjQrOverlays({
          vdjRootDir: settings.vdjDocsDir,
          logoDataUrl,
          djName: payload.djName || settings.djName,
          guestUrlDisplay: payload.guestUrlDisplay || settings.guestPublicUrl,
          qrDataUrl: payload.qrDataUrl,
          pin: payload.pin || '',
          pinRequired: Boolean(payload.pinRequired),
          theme: payload.theme,
          headline: payload.headline,
          tagline: payload.tagline,
          upNext: payload.upNext,
        });
        cornerPath = exported.cornerPath;
      }
      await setVirtualDjQrLogo(settings.vdjNetworkUrl, true, cornerPath || undefined);
      return { ok: true, enabled: true, cornerPath };
    }
  );

  // Unified Broadcast Stage Overlay (sleek bottom-of-screen Lower-Third message + optional top-right QR!)
  ipcMain.handle(
    'vdj:setStageOverlay',
    async (
      _e,
      payload: {
        showQr: boolean;
        bannerText: string;
        theme?: VdjOverlayTheme;
        fontStyle?: VdjBannerFont;
        djName?: string;
        guestUrlDisplay?: string;
        qrDataUrl?: string;
        pin?: string;
        pinRequired?: boolean;
        headline?: string;
        tagline?: string;
      }
    ) => {
      const settings = loadSettings();
      await warmBrandAssetCache();
      let logoDataUrl = cachedPickDataUrl;
      if (!logoDataUrl) {
        try {
          const buf = await fs.readFile(getAppIconPath());
          logoDataUrl = `data:image/png;base64,${buf.toString('base64')}`;
        } catch {
          // optional
        }
      }
      // Also push live text into $curzaoke_banner for ZERO-BLINK 60fps display in the Curzaoke Karaoke VideoSkin!
      setVirtualDjLiveBannerVar(settings.vdjNetworkUrl, payload.bannerText || '').catch(() => {});
      return updateVirtualDjBroadcastOverlay({
        networkUrl: settings.vdjNetworkUrl,
        vdjRootDir: settings.vdjDocsDir,
        showQr: payload.showQr,
        bannerText: payload.bannerText,
        theme: payload.theme,
        fontStyle: payload.fontStyle,
        djName: payload.djName || settings.djName,
        guestUrlDisplay: payload.guestUrlDisplay || settings.guestPublicUrl,
        qrDataUrl: payload.qrDataUrl,
        pin: payload.pin || '',
        pinRequired: Boolean(payload.pinRequired),
        headline: payload.headline,
        tagline: payload.tagline,
        logoDataUrl,
        liarFontDataUrl: cachedLiarFontDataUrl,
      });
    }
  );

  // Poll VirtualDJ Deck 1 & Deck 2 loaded tracks for Hands-Free Auto-Call Singer!
  ipcMain.handle('vdj:getDecksState', async () => {
    const settings = loadSettings();
    return getVirtualDjDecksState(settings.vdjNetworkUrl);
  });

  // Built-in VirtualDJ Test Simulator (lets you test VDJ without owning/installing VirtualDJ!)
  ipcMain.handle('vdj:startSimulator', async () => {
    const settings = loadSettings();
    return startVirtualDjSimulator(settings.vdjDocsDir);
  });

  // 1-Click Install VirtualDJ Folder Pack directly into Documents\VirtualDJ\
  ipcMain.handle('vdj:installFolderPack', async () => {
    const settings = loadSettings();
    const res = await installVirtualDjFolderPack(settings.vdjDocsDir);
    if (!settings.watchedRequestsDir.trim()) {
      saveSettings({ watchedRequestsDir: res.requestsDir });
      refreshFolderWatcher();
    }
    return res;
  });

  // 1-Click Install UNPACKED "Curzaoke • Pro" Skin + Compact 2-Singer VideoSkin + Seamless Stage Loop Video!
  ipcMain.handle('vdj:installProSkin', async () => {
    const settings = loadSettings();
    const distSkinDir = path.join(__dirname, '..', 'dist', 'vdj-skins', 'Curzaoke Pro');
    const pubSkinDir = path.join(__dirname, '..', 'public', 'vdj-skins', 'Curzaoke Pro');
    const bundledSkinDir = app.isPackaged ? distSkinDir : pubSkinDir;

    const distVideoDir = path.join(__dirname, '..', 'dist', 'vdj-videoskin', 'Curzaoke Karaoke');
    const pubVideoDir = path.join(__dirname, '..', 'public', 'vdj-videoskin', 'Curzaoke Karaoke');
    const bundledVideoDir = app.isPackaged ? distVideoDir : pubVideoDir;

    const distLoopDir = path.join(__dirname, '..', 'dist', 'vdj-stage-video');
    const pubLoopDir = path.join(__dirname, '..', 'public', 'vdj-stage-video');
    const bundledLoopDir = app.isPackaged ? distLoopDir : pubLoopDir;

    const [skinRes, videoRes, loopRes] = await Promise.all([
      installCurzaokeVdjProSkin(bundledSkinDir, settings.vdjDocsDir),
      installCurzaokeVdjVideoSkin(bundledVideoDir, settings.vdjDocsDir),
      installCurzaokeStageLoopVideo(bundledLoopDir, settings.vdjDocsDir, settings.vdjNetworkUrl),
    ]);
    return {
      installedPaths: [...skinRes.installedPaths, ...videoRes.installedDirs],
      primaryPath: skinRes.primaryPath,
      videoSkinDir: videoRes.primaryDir,
      stageVideoPath: loopRes.videoPath,
      appliedLive: loopRes.appliedLive,
    };
  });

  ipcMain.handle('vdj:setComingTimer', async (_e, message: string) => {
    const settings = loadSettings();
    if (!settings.vdjNetworkUrl.trim()) return { ok: false };
    try {
      await setVirtualDjComingTimerVar(settings.vdjNetworkUrl, message || '');
      return { ok: true };
    } catch {
      return { ok: false };
    }
  });

  // Automatic yt-dlp.exe detector & 1-click installer
  ipcMain.handle('ytdlp:status', () => checkYtDlpStatus());

  ipcMain.handle('ytdlp:install', async (event) => {
    return installManagedYtDlp((progress) => {
      event.sender.send('ytdlp:progress', progress);
    });
  });

  // Built-in 1-Click GitHub Releases Auto-Updater (for sending future updates effortlessly!)
  ipcMain.handle('updater:check', () => checkForCurzaokeUpdate());

  ipcMain.handle(
    'updater:install',
    async (event, payload: { downloadUrl: string; assetName: string }) => {
      const res = await downloadAndRunCurzaokeUpdate(
        payload.downloadUrl,
        payload.assetName,
        (progress) => {
          event.sender.send('updater:progress', progress);
        }
      );
      // Give the installer a moment to launch, then quit cleanly so it can overwrite files
      setTimeout(() => {
        isQuitting = true;
        folderWatcher.stop();
        app.quit();
      }, 900);
      return res;
    }
  );

  // TubeChop 20s karaoke snippet fulfillment (called on live booth poll)
  ipcMain.handle('snippets:fulfill', (_e, videoId: string) => fulfillGuestSnippet(videoId));

  // Direct ad-free YouTube karaoke video stream URL for DJ Sourcing Drawer preview
  ipcMain.handle('preview:getDirectKaraokeStream', (_e, youtubeUrl: string) =>
    getDirectKaraokeStreamUrl(youtubeUrl)
  );

  // Custom Frameless Window Controls
  ipcMain.handle('window:minimize', () => {
    mainWindow?.minimize();
  });
  ipcMain.handle('window:maximizeToggle', () => {
    if (!mainWindow) return { maximized: false };
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
      return { maximized: false };
    }
    mainWindow.maximize();
    return { maximized: true };
  });
  ipcMain.handle('window:close', () => {
    if (vdjDockActive) {
      applyVdjDockMode(true, false).catch(() => {});
      return;
    }
    mainWindow?.close();
  });
  ipcMain.handle('window:isMaximized', () => ({
    maximized: Boolean(mainWindow?.isMaximized()),
  }));

  // VirtualDJ Floating Docked Companion Mode
  ipcMain.handle('dock:getState', () => ({ vdjDockActive, vdjDrawerOpen }));
  ipcMain.handle('dock:enter', () => applyVdjDockMode(true, true));
  ipcMain.handle('dock:toggleDrawer', () =>
    vdjDockActive ? applyVdjDockMode(true, !vdjDrawerOpen) : applyVdjDockMode(true, true)
  );
  ipcMain.handle('dock:exit', () => applyVdjDockMode(false, false));
  ipcMain.handle(
    'dock:updateBadge',
    async (_e, badge: { pendingCount: number; queueCount: number }) => {
      const changed =
        badge.pendingCount !== dockBadgeState.pendingCount ||
        badge.queueCount !== dockBadgeState.queueCount;
      dockBadgeState = {
        pendingCount: Math.max(0, Number(badge.pendingCount) || 0),
        queueCount: Math.max(0, Number(badge.queueCount) || 0),
      };
      if (changed && vdjDockActive && dockPillWindow && !dockPillWindow.isDestroyed()) {
        updateDockPillLive();
      }
    }
  );
  ipcMain.handle(
    'dock:notifyRequest',
    async (_e, payload: { singerName: string; songTitle: string; artist?: string }) => {
      await showDockRequestNotification(payload);
    }
  );
  ipcMain.on('dock:movePill', (_e, x: number, y: number) => {
    if (!dockPillWindow || dockPillWindow.isDestroyed()) return;
    dockPillWindow.setPosition(Math.round(x), Math.round(y), false);
    if (vdjDockActive && vdjDrawerOpen) {
      positionDrawerAnchoredToPill();
    }
  });
  ipcMain.on('dock:resizePill', (_e, nextSize: number, corner: string) => {
    if (!dockPillWindow || dockPillWindow.isDestroyed()) return;
    // Keep >= 140px so Windows 10 DWM never falls back to a non-client caption strip
    const clamped = Math.max(140, Math.min(240, Math.round(nextSize)));
    const cur = dockPillWindow.getBounds();
    if (clamped === cur.width) return;
    const diff = clamped - cur.width;
    const nextX = corner === 'nw' || corner === 'sw' ? cur.x - diff : cur.x;
    const nextY = corner === 'nw' || corner === 'ne' ? cur.y - diff : cur.y;
    dockPillWindow.setBounds({ x: Math.round(nextX), y: Math.round(nextY), width: clamped, height: clamped });
    if (vdjDockActive && vdjDrawerOpen) {
      positionDrawerAnchoredToPill();
    }
  });
  ipcMain.on('dock:openPillMenu', () => {
    const menu = Menu.buildFromTemplate([
      {
        label: vdjDrawerOpen ? 'Hide Curzaoke Drawer' : 'Open Curzaoke Drawer',
        click: () => {
          applyVdjDockMode(true, !vdjDrawerOpen).catch(() => {});
        },
      },
      {
        label: 'Restore Full Window',
        click: () => {
          applyVdjDockMode(false, false).catch(() => {});
        },
      },
      { type: 'separator' },
      {
        label: 'Quit Curzaoke Collection',
        click: () => {
          isQuitting = true;
          folderWatcher.stop();
          app.quit();
        },
      },
    ]);
    menu.popup();
  });
  ipcMain.handle('dock:setContentHeight', (_e, heightPx: number) => {
    const next = Math.max(330, Math.min(860, Math.round(heightPx)));
    if (Math.abs(next - dockDesiredHeight) < 12) return;
    dockDesiredHeight = next;
    if (vdjDockActive && vdjDrawerOpen) {
      positionDrawerAnchoredToPill();
    }
  });

  // Ad-free 30s audio preview lookup (Deezer primary + iTunes fallback)
  ipcMain.handle('preview:lookup', async (_e, rawTitle: string) => {
    const clean = rawTitle
      .replace(/\|.*$/g, ' ')
      .replace(/\(.*?\)|\[.*?\]/g, ' ')
      .replace(
        /\b(karaoke|with lyrics|lyrics|instrumental|version|official|hd|hq|4k|sing king|karafun|sunfly|zoom|stingray|backing track|key|lower|higher)\b/gi,
        ' '
      )
      .replace(/[•–—-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const q = clean.length >= 2 ? clean : rawTitle;
    try {
      const dz = await net.fetch(`https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=1`);
      if (dz.ok) {
        const dzData = (await dz.json()) as { data?: Array<{ preview?: string }> };
        if (dzData.data?.[0]?.preview) return { previewUrl: dzData.data[0].preview };
      }
    } catch {
      // fallback
    }
    try {
      const it = await net.fetch(
        `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&entity=song&limit=1`
      );
      if (it.ok) {
        const itData = (await it.json()) as { results?: Array<{ previewUrl?: string }> };
        if (itData.results?.[0]?.previewUrl) return { previewUrl: itData.results[0].previewUrl };
      }
    } catch {
      // ignore
    }
    return { previewUrl: null };
  });

  // Floating Always-On-Top 2nd Screen (TV / Projector) QR Overlay Window
  ipcMain.handle(
    'tvOverlay:toggle',
    async (
      _e,
      payload: {
        open?: boolean;
        djName: string;
        guestUrlDisplay: string;
        qrDataUrl: string;
        pin: string;
        pinRequired: boolean;
        upNext?: string;
      }
    ) => {
      if (payload.open === false || (payload.open === undefined && tvOverlayWindow)) {
        if (tvOverlayWindow) {
          tvOverlayWindow.destroy();
          tvOverlayWindow = null;
        }
        return { open: false };
      }

      const displays = screen.getAllDisplays();
      const primary = screen.getPrimaryDisplay();
      const secondary = displays.find((d) => d.id !== primary.id) ?? primary;
      const width = 276;
      const height = 356;
      const x = secondary.bounds.x + secondary.bounds.width - width - 24;
      const y = secondary.bounds.y + 24;

      if (!tvOverlayWindow) {
        tvOverlayWindow = new BrowserWindow({
          width,
          height,
          x,
          y,
          frame: false,
          transparent: true,
          alwaysOnTop: true,
          skipTaskbar: true,
          resizable: false,
          hasShadow: false,
          webPreferences: { sandbox: true },
        });
        tvOverlayWindow.setAlwaysOnTop(true, 'screen-saver');
        tvOverlayWindow.on('closed', () => {
          tvOverlayWindow = null;
        });
      }

      const esc = (s: string) =>
        s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      let logoDataUrl = '';
      try {
        const buf = await fs.readFile(getAppIconPath());
        logoDataUrl = `data:image/png;base64,${buf.toString('base64')}`;
      } catch {
        // ignore
      }

      const html = `<!doctype html>
<html>
<head><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { width: 276px; height: 356px; background: transparent; font-family: 'Segoe UI', sans-serif; -webkit-app-region: drag; user-select: none; overflow: hidden; }
  .card { width: 268px; height: 348px; margin: 4px; border-radius: 20px; background: linear-gradient(155deg, rgba(10, 18, 42, 0.94), rgba(5, 8, 20, 0.96)); border: 2.5px solid #d4af37; padding: 12px; display: flex; flex-direction: column; align-items: center; justify-content: space-between; text-align: center; box-shadow: 0 12px 30px rgba(0,0,0,0.7); }
  .head { display: flex; align-items: center; gap: 8px; }
  .logo { width: 34px; height: 34px; object-fit: contain; filter: drop-shadow(0 3px 8px rgba(37, 99, 235, 0.65)); }
  .name { font-size: 16px; font-weight: 900; color: #f5dc86; letter-spacing: 0.04em; text-transform: uppercase; }
  .scan { font-size: 10px; font-weight: 800; color: #cbd5f5; letter-spacing: 0.14em; }
  .qr-box { background: #fff; padding: 7px; border-radius: 12px; border: 2.5px solid #e5c158; }
  .qr { width: 176px; height: 176px; display: block; }
  .pin { font-size: 17px; font-weight: 900; color: #070a14; background: linear-gradient(135deg, #f3dc85, #c69523); padding: 3px 14px; border-radius: 999px; letter-spacing: 0.14em; }
  .upnext { font-size: 11px; color: #38bdf8; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 240px; }
  .url { font-size: 10px; color: #94a3c4; font-weight: 600; }
</style></head>
<body>
  <div class="card">
    <div class="head">
      ${logoDataUrl ? `<img class="logo" src="${logoDataUrl}" />` : ''}
      <div>
        <div class="name">${esc(payload.djName)}</div>
        <div class="scan">SCAN TO REQUEST</div>
      </div>
    </div>
    <div class="qr-box"><img class="qr" src="${payload.qrDataUrl}" /></div>
    ${payload.pinRequired && payload.pin ? `<div class="pin">PIN: ${esc(payload.pin)}</div>` : ''}
    ${payload.upNext ? `<div class="upnext">Up Next: ${esc(payload.upNext)}</div>` : ''}
    <div class="url">${esc(payload.guestUrlDisplay.replace(/^https?:\/\//i, ''))}</div>
  </div>
</body></html>`;

      await tvOverlayWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
      tvOverlayWindow.showInactive();
      return { open: true, onSecondaryDisplay: secondary.id !== primary.id };
    }
  );
}

// Brand Windows taskbar grouping, jump list & toast identity cleanly
app.setName('Curzaoke Collection');
if (process.platform === 'win32') {
  app.setAppUserModelId('com.curzaoke.collection');
}

// Keep V8 memory lean so VirtualDJ always has maximum headroom for video decks
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=256');
app.commandLine.appendSwitch('disable-renderer-backgrounding', 'false');

// Ensure single instance so clicking the taskbar/desktop shortcut brings up the existing window
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showMainWindow();
  });

  app.whenReady().then(async () => {
    registerIpcHandlers();
    createTray();
    // Boot splash & mainWindow concurrently so Curzaoke opens 3-5x faster!
    createSplashWindow().catch(() => {});
    createWindow();
    refreshFolderWatcher();

    // Register global hotkey Ctrl+Shift+K to toggle VirtualDJ Floating Dock over VDJ!
    globalShortcut.register('CommandOrControl+Shift+K', () => {
      if (!vdjDockActive) {
        applyVdjDockMode(true, true).catch(() => {});
      } else {
        applyVdjDockMode(true, !vdjDrawerOpen).catch(() => {});
      }
    });

    // Auto-sync folders silently on launch if autoSyncFolders is enabled
    const settings = loadSettings();
    if (settings.autoSyncFolders && getAllWatchFolders(settings).length > 0) {
      setTimeout(() => {
        runScanAndOptionalPublish(true).catch(() => {});
      }, 2500);
    }

    // Prune stale preview cache files on startup & every 30 mins to keep disk usage tiny
    prunePreviewCache().catch(() => {});
    setInterval(() => prunePreviewCache().catch(() => {}), 30 * 60 * 1000);

    // Unthrottled main-process keepalive ONLY when main window is hidden/minimized (avoids double-polling!)
    setInterval(async () => {
      if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() && !mainWindow.isMinimized()) {
        return;
      }
      const s = loadSettings();
      if (!s.cloudAppUrl.trim() || !loadDjAdminKey().trim()) return;
      try {
        const poll = await pollCloudBooth();
        for (const item of poll.pendingSearches) {
          searchYouTubeKaraoke(item.query, 6)
            .then((results) => completeCloudSearch(item.id, { status: 'done', results }))
            .catch((err) =>
              completeCloudSearch(item.id, {
                status: 'error',
                error: err instanceof Error ? err.message : 'Search failed',
              })
            );
        }
        for (const snip of poll.pendingSnippets ?? []) {
          fulfillGuestSnippet(snip.videoId).catch(() => {});
        }
      } catch {
        // ignore transient network drop
      }
    }, 15_000);

    app.on('activate', () => {
      showMainWindow();
    });
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
  });

  app.on('before-quit', () => {
    isQuitting = true;
    folderWatcher.stop();
    closeSplashWindow();
    if (dockToastWindow && !dockToastWindow.isDestroyed()) {
      dockToastWindow.destroy();
      dockToastWindow = null;
    }
    if (dockPillWindow && !dockPillWindow.isDestroyed()) {
      dockPillWindow.destroy();
      dockPillWindow = null;
    }
    if (tvOverlayWindow && !tvOverlayWindow.isDestroyed()) {
      tvOverlayWindow.destroy();
      tvOverlayWindow = null;
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && isQuitting) {
      app.quit();
    }
  });
}

import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  net,
  screen,
  shell,
  Tray,
} from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  encodeCatalog,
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
import { runConfigurableSourcingHook } from './sourcingHook';
import {
  blockGuestByRequest,
  completeCloudSearch,
  deleteCloudRequest,
  pollCloudBooth,
  publishCatalogToCloud,
  updateCloudGig,
  updateCloudRequest,
} from './cloudClient';
import { KaraokeFolderWatcher } from './folderWatcher';
import {
  createSingleTrackVdjDropFile,
  executeVirtualDjScript,
  exportVirtualDjQrOverlays,
  getDefaultVirtualDjDir,
  installVirtualDjFolderPack,
  syncVirtualDjKaraokePlaylist,
  testVirtualDjConnection,
  type VdjQueueTrack,
} from './virtualDj';
import { checkYtDlpStatus, installManagedYtDlp } from './ytdlpManager';
import { refreshVirtualDjSimulator, startVirtualDjSimulator } from './vdjSimulator';

let mainWindow: BrowserWindow | null = null;
let tvOverlayWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let syncInProgress = false;

const DRAG_ICON_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABgAAAAYCAYAAADgdz34AAAAWElEQVR42mP8z8DwnwENMNJSwaiBUQNGDRg1YNSAUQNGDRg1YNSAUQPoawD7////GejJw4cP/9PTgP///zPQk0fLglEDRg0YNWDUgFEDRg0YNWDUgFED6GsAAJv5D9u57Y2eAAAAAElFTkSuQmCC';

function getAppIconPath(): string {
  const distIcon = path.join(__dirname, '..', 'dist', 'curzaoke-gold.jpg');
  const publicIcon = path.join(__dirname, '..', 'public', 'curzaoke-gold.jpg');
  return app.isPackaged ? distIcon : publicIcon;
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
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 1000,
    minHeight: 680,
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

  ipcMain.handle('cloud:blockGuest', (_e, requestId: string) => blockGuestByRequest(requestId));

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
    if (!filePath) return;
    const icon = nativeImage.createFromDataURL(DRAG_ICON_DATA_URL);
    event.sender.startDrag({
      file: filePath,
      icon,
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

  // Drag single track WITH Singer Name (#EXTVDJ:<singer>) into VirtualDJ Karaoke Sideview
  ipcMain.on('drag:startVdjTrack', async (event, item: VdjQueueTrack) => {
    if (!item?.filePath) return;
    try {
      const settings = loadSettings();
      const dropPath = await createSingleTrackVdjDropFile(settings.vdjDocsDir, item);
      const icon = nativeImage.createFromDataURL(DRAG_ICON_DATA_URL);
      event.sender.startDrag({ file: dropPath, icon });
    } catch {
      const icon = nativeImage.createFromDataURL(DRAG_ICON_DATA_URL);
      event.sender.startDrag({ file: item.filePath, icon });
    }
  });

  // VirtualDJ Network Control HTTP Bridge (VDJ 2023+ Extensions -> Network Control)
  ipcMain.handle('vdj:testConnection', async (_e, customUrl?: string) => {
    const settings = loadSettings();
    return testVirtualDjConnection(customUrl ?? settings.vdjNetworkUrl);
  });

  ipcMain.handle('vdj:sendTrack', async (_e, item: VdjQueueTrack) => {
    const settings = loadSettings();
    const dropPath = await createSingleTrackVdjDropFile(settings.vdjDocsDir, item);
    // Load the singer-tagged M3U into VirtualDJ's sidelist / karaoke queue via VDJScript
    const escapedPath = dropPath.replace(/'/g, "\\'");
    return executeVirtualDjScript(settings.vdjNetworkUrl, `sidelist_add '${escapedPath}'`);
  });

  ipcMain.handle('vdj:getDefaultDir', () => getDefaultVirtualDjDir());

  // Export live QR Overlay PNGs straight into Documents\VirtualDJ\Curzaoke Overlay\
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
      }
    ) => {
      const settings = loadSettings();
      let logoDataUrl = '';
      try {
        const buf = await fs.readFile(getAppIconPath());
        logoDataUrl = `data:image/jpeg;base64,${buf.toString('base64')}`;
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

  // Automatic yt-dlp.exe detector & 1-click installer
  ipcMain.handle('ytdlp:status', () => checkYtDlpStatus());

  ipcMain.handle('ytdlp:install', async (event) => {
    return installManagedYtDlp((progress) => {
      event.sender.send('ytdlp:progress', progress);
    });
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
        logoDataUrl = `data:image/jpeg;base64,${buf.toString('base64')}`;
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
  .logo { width: 32px; height: 32px; border-radius: 8px; border: 1.5px solid #e5c158; object-fit: cover; }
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

// Ensure single instance so clicking the taskbar/desktop shortcut brings up the existing window
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showMainWindow();
  });

  app.whenReady().then(() => {
    registerIpcHandlers();
    createTray();
    createWindow();
    refreshFolderWatcher();

    // Auto-sync folders silently on launch if autoSyncFolders is enabled
    const settings = loadSettings();
    if (settings.autoSyncFolders && getAllWatchFolders(settings).length > 0) {
      setTimeout(() => {
        runScanAndOptionalPublish(true).catch(() => {});
      }, 2500);
    }

    // Unthrottled main-process keepalive so minimized/tray mode NEVER disconnects the booth relay!
    setInterval(async () => {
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
      } catch {
        // ignore transient network drop
      }
    }, 15_000);

    app.on('activate', () => {
      showMainWindow();
    });
  });

  app.on('before-quit', () => {
    isQuitting = true;
    folderWatcher.stop();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && isQuitting) {
      app.quit();
    }
  });
}

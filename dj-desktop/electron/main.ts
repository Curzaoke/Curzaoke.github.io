import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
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

let mainWindow: BrowserWindow | null = null;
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

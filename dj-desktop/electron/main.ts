import { app, BrowserWindow, clipboard, dialog, ipcMain, nativeImage, shell } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import { encodeCatalog, type LocalTrack, type SongRequestDoc, type YouTubeSearchResult } from '@karaoke-desk/shared';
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
  completeCloudSearch,
  deleteCloudRequest,
  pollCloudBooth,
  publishCatalogToCloud,
  updateCloudGig,
  updateCloudRequest,
} from './cloudClient';

let mainWindow: BrowserWindow | null = null;

// Crisp 24x24 purple music badge PNG used for Windows native drag-and-drop ghost icon
const DRAG_ICON_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABgAAAAYCAYAAADgdz34AAAAWElEQVR42mP8z8DwnwENMNJSwaiBUQNGDRg1YNSAUQNGDRg1YNSAUQPoawD7////GejJw4cP/9PTgP///zPQk0fLglEDRg0YNWDUgFEDRg0YNWDUgFED6GsAAJv5D9u57Y2eAAAAAElFTkSuQmCC';

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 980,
    minHeight: 660,
    backgroundColor: '#080c18',
    title: 'Curzaoke Collection — Virtual DJ Companion',
    icon: path.join(__dirname, '..', 'dist', 'curzaoke-gold.jpg'),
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

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpcHandlers(): void {
  ipcMain.handle('settings:get', () => loadSettings());

  ipcMain.handle('settings:save', (_e, partial: Partial<DjSettings>) => saveSettings(partial));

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
    const targetFolders = folders && folders.length > 0 ? folders : settings.libraryFolders;
    const scanRes = await scanKaraokeFolders(targetFolders);
    const scannedAt = new Date().toISOString();
    saveLibraryIndex({ scannedAt, tracks: scanRes.tracks });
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

  // Native Windows drag-and-drop straight onto Virtual DJ decks or Sidelist!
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

app.whenReady().then(() => {
  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

import { contextBridge, ipcRenderer } from 'electron';
import type {
  BlockedGuestDoc,
  GigClosedPromo,
  GigPublicDoc,
  LocalTrack,
  SongRequestDoc,
  YouTubeSearchResult,
} from '@karaoke-desk/shared';
import type { DjSettings, StoredLibraryIndex } from './store';
import type { ScanResult } from './scanner';
import type { BoothPollResponse } from './cloudClient';
import type { VdjBannerFont, VdjDecksState, VdjOverlayTheme, VdjQueueTrack } from './virtualDj';
import type { YtDlpStatus } from './ytdlpManager';
import type { AppUpdateInfo } from './autoUpdater';

export interface AutoSyncEvent {
  tracks: LocalTrack[];
  scannedAt: string;
  published: boolean;
  error?: string;
}

export interface KaraokeDesktopApi {
  getSettings: () => Promise<DjSettings>;
  saveSettings: (partial: Partial<DjSettings>) => Promise<DjSettings>;
  saveDjAdminKey: (key: string) => Promise<{ hasDjAdminKey: boolean }>;
  getLibraryIndex: () => Promise<StoredLibraryIndex>;
  pickFolder: () => Promise<string | null>;
  pickTrackFile: () => Promise<string | null>;
  pickCookiesFile: () => Promise<string | null>;
  signInYouTube: () => Promise<{ signedIn: boolean; cookiesPath: string; cookieCount: number }>;
  signOutYouTube: () => Promise<{ ok: boolean }>;
  scanLibrary: (folders?: string[]) => Promise<ScanResult & { scannedAt: string }>;
  exportCatalog: () => Promise<{ canceled: boolean; filePath?: string; totalTracks?: number }>;
  publishCloud: () => Promise<{
    ok: boolean;
    totalTracks: number;
    bytes: number;
    updatedAt: string;
  }>;
  pollCloudBooth: () => Promise<BoothPollResponse>;
  updateCloudGig: (updates: {
    djName?: string;
    venueName?: string;
    acceptingRequests?: boolean;
    pinRequired?: boolean;
    pin?: string;
    relayOnline?: boolean;
    lastCallMinutes?: number | null;
    lastCallMessage?: string;
    promo?: Partial<GigClosedPromo>;
  }) => Promise<{
    gig: GigPublicDoc;
    pin: string;
    pushResult?: { subscriptions: number; sent: number; failed: number; lastStatus: number } | null;
  }>;
  updateCloudRequest: (
    requestId: string,
    updates: Partial<
      Pick<
        SongRequestDoc,
        'status' | 'djNote' | 'youtubeUrl' | 'youtubeTitle' | 'inLibrary' | 'trackId'
      >
    >
  ) => Promise<{
    request: SongRequestDoc & { id: string };
    pushResult?: { subscriptions: number; sent: number; failed: number; lastStatus: number } | null;
  }>;
  deleteCloudRequest: (requestId: string) => Promise<{ ok: boolean }>;
  resetCloudGig: (options?: { closeRequests?: boolean }) => Promise<{
    ok: boolean;
    clearedRequests: number;
    gig: GigPublicDoc;
    pin: string;
  }>;
  blockGuestByRequest: (
    requestId: string,
    options?: { permanent?: boolean; reason?: string }
  ) => Promise<{ ok: boolean; blockedGuest?: BlockedGuestDoc }>;
  unblockGuest: (blockId: string) => Promise<{ ok: boolean }>;
  updateGuestBan: (
    blockId: string,
    updates: { active?: boolean; permanent?: boolean; reason?: string }
  ) => Promise<{ ok: boolean; blockedGuest?: BlockedGuestDoc | null }>;
  completeCloudSearch: (
    searchId: string,
    payload: { status: 'done' | 'error'; results?: YouTubeSearchResult[]; error?: string }
  ) => Promise<{ ok: boolean }>;
  searchYouTube: (query: string, limit?: number) => Promise<YouTubeSearchResult[]>;
  runSourcingHook: (payload: {
    requestId: string;
    url: string;
    artist: string;
    title: string;
  }) => Promise<{
    exitCode: number;
    createdFilePath: string | null;
    errorDetail?: string;
    resolvedOutputDir?: string;
  }>;
  onHookLog: (cb: (data: { requestId: string; line: string }) => void) => () => void;
  onAutoSynced: (cb: (data: AutoSyncEvent) => void) => () => void;
  startDrag: (filePath: string) => void;
  startDragVdjTrack: (item: VdjQueueTrack) => void;
  syncVdjPlaylist: (queue: VdjQueueTrack[]) => Promise<{ playlistPath: string; count: number }>;
  testVdjConnection: (customUrl?: string) => Promise<{ ok: boolean; version: string }>;
  sendTrackToVdj: (item: VdjQueueTrack) => Promise<{ ok: boolean; responseText: string }>;
  loadTrackToVdjDeck: (payload: {
    deck: 1 | 2;
    filePath: string;
  }) => Promise<{ ok: boolean; responseText: string }>;
  setVdjDeckComment: (payload: {
    deck: 1 | 2;
    comment: string;
    singerName?: string;
  }) => Promise<{ ok: boolean; responseText: string }>;
  exportVdjThemePack: (payload: {
    djName?: string;
    venueName?: string;
    guestUrlDisplay?: string;
    qrDataUrl: string;
    pin?: string;
    pinRequired?: boolean;
  }) => Promise<{ themesDir: string; files: string[] }>;
  toggleVdjMasterVideo: (
    mode?: 'toggle' | 'on' | 'off'
  ) => Promise<{ ok: boolean; responseText: string }>;
  getDefaultVdjDir: () => Promise<string>;
  exportVdjQrOverlays: (payload: {
    djName: string;
    guestUrlDisplay: string;
    qrDataUrl: string;
    pin: string;
    pinRequired: boolean;
    theme?: VdjOverlayTheme;
    headline?: string;
    tagline?: string;
    upNext?: string;
  }) => Promise<{ cornerPath: string; screenPath: string; overlayDir: string }>;
  flashVdjVideoText: (
    message: string,
    options?: { font?: string; scroll?: boolean }
  ) => Promise<{ ok: boolean; responseText: string }>;
  setVdjQrLogo: (payload: {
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
  }) => Promise<{ ok: boolean; enabled: boolean; cornerPath: string }>;
  setVdjStageOverlay: (payload: {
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
  }) => Promise<{ ok: boolean; overlayPath: string; visible: boolean }>;
  getVdjDecksState: () => Promise<VdjDecksState>;
  startVdjSimulator: () => Promise<{ running: boolean; url: string }>;
  installVdjFolderPack: () => Promise<{
    vdjDir: string;
    requestsDir: string;
    playlistPath: string;
    overlayDir: string;
    guidePath: string;
  }>;
  installVdjProSkin: () => Promise<{
    installedPaths: string[];
    primaryPath: string;
    videoSkinDir?: string;
    stageVideoPath?: string | null;
    appliedLive?: boolean;
  }>;
  setVdjComingTimer: (message: string) => Promise<{ ok: boolean }>;
  getYtDlpStatus: () => Promise<YtDlpStatus>;
  installYtDlp: () => Promise<YtDlpStatus>;
  onYtDlpProgress: (
    cb: (data: { percent: number; receivedMb: number; totalMb: number }) => void
  ) => () => void;
  checkForAppUpdate: () => Promise<AppUpdateInfo>;
  downloadAndInstallAppUpdate: (payload: {
    downloadUrl: string;
    assetName: string;
  }) => Promise<{ installerPath: string }>;
  onAppUpdateProgress: (
    cb: (data: { percent: number; receivedMb: number; totalMb: number }) => void
  ) => () => void;
  lookupAdFreePreview: (rawTitle: string) => Promise<{ previewUrl: string | null }>;
  fulfillSnippet: (videoId: string) => Promise<{ ok: boolean; error?: string }>;
  getDirectKaraokeStream: (
    youtubeUrl: string
  ) => Promise<{ streamUrl: string; title: string; durationSec: number }>;
  getVdjDockState: () => Promise<{ vdjDockActive: boolean; vdjDrawerOpen: boolean }>;
  enterVdjDock: () => Promise<{ vdjDockActive: boolean; vdjDrawerOpen: boolean }>;
  toggleVdjDockDrawer: () => Promise<{ vdjDockActive: boolean; vdjDrawerOpen: boolean }>;
  exitVdjDock: () => Promise<{ vdjDockActive: boolean; vdjDrawerOpen: boolean }>;
  updateVdjDockBadge: (badge: { pendingCount: number; queueCount: number }) => Promise<void>;
  notifyVdjDockRequest: (payload: {
    singerName: string;
    songTitle: string;
    artist?: string;
  }) => Promise<void>;
  moveDockPill: (x: number, y: number) => void;
  resizeDockPill: (size: number, corner: string) => void;
  openDockPillMenu: () => void;
  setDockContentHeight: (heightPx: number) => Promise<void>;
  onVdjDockModeChanged: (
    cb: (state: { vdjDockActive: boolean; vdjDrawerOpen: boolean }) => void
  ) => () => void;
  minimizeWindow: () => Promise<void>;
  toggleMaximizeWindow: () => Promise<{ maximized: boolean }>;
  closeWindow: () => Promise<void>;
  isWindowMaximized: () => Promise<{ maximized: boolean }>;
  onWindowMaximizedChanged: (cb: (maximized: boolean) => void) => () => void;
  toggleTvOverlay: (payload: {
    open?: boolean;
    djName: string;
    guestUrlDisplay: string;
    qrDataUrl: string;
    pin: string;
    pinRequired: boolean;
    upNext?: string;
  }) => Promise<{ open: boolean; onSecondaryDisplay?: boolean }>;
  revealFile: (filePath: string) => Promise<void>;
  openExternal: (url: string) => Promise<void>;
  copyText: (text: string) => Promise<void>;
  addSourcedTrack: (track: LocalTrack) => Promise<StoredLibraryIndex>;
}

const api: KaraokeDesktopApi = {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (partial) => ipcRenderer.invoke('settings:save', partial),
  saveDjAdminKey: (key) => ipcRenderer.invoke('settings:saveDjAdminKey', key),
  getLibraryIndex: () => ipcRenderer.invoke('library:getIndex'),
  pickFolder: () => ipcRenderer.invoke('dialog:pickFolder'),
  pickTrackFile: () => ipcRenderer.invoke('dialog:pickTrackFile'),
  pickCookiesFile: () => ipcRenderer.invoke('dialog:pickCookiesFile'),
  signInYouTube: () => ipcRenderer.invoke('youtube:signIn'),
  signOutYouTube: () => ipcRenderer.invoke('youtube:signOut'),
  scanLibrary: (folders) => ipcRenderer.invoke('library:scan', folders),
  exportCatalog: () => ipcRenderer.invoke('library:exportCatalog'),
  publishCloud: () => ipcRenderer.invoke('library:publishCloud'),
  pollCloudBooth: () => ipcRenderer.invoke('cloud:poll'),
  updateCloudGig: (updates) => ipcRenderer.invoke('cloud:updateGig', updates),
  updateCloudRequest: (requestId, updates) =>
    ipcRenderer.invoke('cloud:updateRequest', requestId, updates),
  deleteCloudRequest: (requestId) => ipcRenderer.invoke('cloud:deleteRequest', requestId),
  resetCloudGig: (options) => ipcRenderer.invoke('cloud:resetGig', options),
  blockGuestByRequest: (requestId, options) =>
    ipcRenderer.invoke('cloud:blockGuest', requestId, options),
  unblockGuest: (blockId) => ipcRenderer.invoke('cloud:unblockGuest', blockId),
  updateGuestBan: (blockId, updates) => ipcRenderer.invoke('cloud:updateGuestBan', blockId, updates),
  completeCloudSearch: (searchId, payload) =>
    ipcRenderer.invoke('cloud:completeSearch', searchId, payload),
  searchYouTube: (query, limit) => ipcRenderer.invoke('youtube:search', query, limit),
  runSourcingHook: (payload) => ipcRenderer.invoke('hook:run', payload),
  onHookLog: (cb) => {
    const listener = (_e: Electron.IpcRendererEvent, data: { requestId: string; line: string }) =>
      cb(data);
    ipcRenderer.on('hook:log', listener);
    return () => ipcRenderer.removeListener('hook:log', listener);
  },
  onAutoSynced: (cb) => {
    const listener = (_e: Electron.IpcRendererEvent, data: AutoSyncEvent) => cb(data);
    ipcRenderer.on('library:autoSynced', listener);
    return () => ipcRenderer.removeListener('library:autoSynced', listener);
  },
  startDrag: (filePath) => ipcRenderer.send('drag:start', filePath),
  startDragVdjTrack: (item) => ipcRenderer.send('drag:startVdjTrack', item),
  syncVdjPlaylist: (queue) => ipcRenderer.invoke('vdj:syncPlaylist', queue),
  testVdjConnection: (customUrl) => ipcRenderer.invoke('vdj:testConnection', customUrl),
  sendTrackToVdj: (item) => ipcRenderer.invoke('vdj:sendTrack', item),
  loadTrackToVdjDeck: (payload) => ipcRenderer.invoke('vdj:loadDeck', payload),
  setVdjDeckComment: (payload) => ipcRenderer.invoke('vdj:setDeckComment', payload),
  exportVdjThemePack: (payload) => ipcRenderer.invoke('vdj:exportThemePack', payload),
  toggleVdjMasterVideo: (mode) => ipcRenderer.invoke('vdj:toggleVideo', mode),
  getDefaultVdjDir: () => ipcRenderer.invoke('vdj:getDefaultDir'),
  exportVdjQrOverlays: (payload) => ipcRenderer.invoke('vdj:exportQrOverlays', payload),
  flashVdjVideoText: (message, options) =>
    ipcRenderer.invoke('vdj:flashVideoText', message, options),
  setVdjQrLogo: (payload) => ipcRenderer.invoke('vdj:setQrLogo', payload),
  setVdjStageOverlay: (payload) => ipcRenderer.invoke('vdj:setStageOverlay', payload),
  getVdjDecksState: () => ipcRenderer.invoke('vdj:getDecksState'),
  startVdjSimulator: () => ipcRenderer.invoke('vdj:startSimulator'),
  installVdjFolderPack: () => ipcRenderer.invoke('vdj:installFolderPack'),
  installVdjProSkin: () => ipcRenderer.invoke('vdj:installProSkin'),
  setVdjComingTimer: (message) => ipcRenderer.invoke('vdj:setComingTimer', message),
  getYtDlpStatus: () => ipcRenderer.invoke('ytdlp:status'),
  installYtDlp: () => ipcRenderer.invoke('ytdlp:install'),
  onYtDlpProgress: (cb) => {
    const listener = (
      _e: Electron.IpcRendererEvent,
      data: { percent: number; receivedMb: number; totalMb: number }
    ) => cb(data);
    ipcRenderer.on('ytdlp:progress', listener);
    return () => ipcRenderer.removeListener('ytdlp:progress', listener);
  },
  checkForAppUpdate: () => ipcRenderer.invoke('updater:check'),
  downloadAndInstallAppUpdate: (payload) => ipcRenderer.invoke('updater:install', payload),
  onAppUpdateProgress: (cb) => {
    const listener = (
      _e: Electron.IpcRendererEvent,
      data: { percent: number; receivedMb: number; totalMb: number }
    ) => cb(data);
    ipcRenderer.on('updater:progress', listener);
    return () => ipcRenderer.removeListener('updater:progress', listener);
  },
  lookupAdFreePreview: (rawTitle) => ipcRenderer.invoke('preview:lookup', rawTitle),
  fulfillSnippet: (videoId) => ipcRenderer.invoke('snippets:fulfill', videoId),
  getDirectKaraokeStream: (youtubeUrl) =>
    ipcRenderer.invoke('preview:getDirectKaraokeStream', youtubeUrl),
  getVdjDockState: () => ipcRenderer.invoke('dock:getState'),
  enterVdjDock: () => ipcRenderer.invoke('dock:enter'),
  toggleVdjDockDrawer: () => ipcRenderer.invoke('dock:toggleDrawer'),
  exitVdjDock: () => ipcRenderer.invoke('dock:exit'),
  updateVdjDockBadge: (badge) => ipcRenderer.invoke('dock:updateBadge', badge),
  notifyVdjDockRequest: (payload) => ipcRenderer.invoke('dock:notifyRequest', payload),
  moveDockPill: (x, y) => ipcRenderer.send('dock:movePill', x, y),
  resizeDockPill: (size, corner) => ipcRenderer.send('dock:resizePill', size, corner),
  openDockPillMenu: () => ipcRenderer.send('dock:openPillMenu'),
  setDockContentHeight: (heightPx) => ipcRenderer.invoke('dock:setContentHeight', heightPx),
  onVdjDockModeChanged: (cb) => {
    const listener = (
      _e: Electron.IpcRendererEvent,
      state: { vdjDockActive: boolean; vdjDrawerOpen: boolean }
    ) => cb(state);
    ipcRenderer.on('dock:modeChanged', listener);
    return () => ipcRenderer.removeListener('dock:modeChanged', listener);
  },
  minimizeWindow: () => ipcRenderer.invoke('window:minimize'),
  toggleMaximizeWindow: () => ipcRenderer.invoke('window:maximizeToggle'),
  closeWindow: () => ipcRenderer.invoke('window:close'),
  isWindowMaximized: () => ipcRenderer.invoke('window:isMaximized'),
  onWindowMaximizedChanged: (cb) => {
    const listener = (_e: Electron.IpcRendererEvent, maximized: boolean) => cb(maximized);
    ipcRenderer.on('window:maximizedChanged', listener);
    return () => ipcRenderer.removeListener('window:maximizedChanged', listener);
  },
  toggleTvOverlay: (payload) => ipcRenderer.invoke('tvOverlay:toggle', payload),
  revealFile: (filePath) => ipcRenderer.invoke('shell:revealFile', filePath),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  copyText: (text) => ipcRenderer.invoke('shell:copyText', text),
  addSourcedTrack: (track) => ipcRenderer.invoke('library:addSourcedTrack', track),
};

contextBridge.exposeInMainWorld('karaokeApi', api);

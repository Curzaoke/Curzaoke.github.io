import type {
  BlockedGuestDoc,
  GigClosedPromo,
  GigPublicDoc,
  LocalTrack,
  SongRequestDoc,
  YouTubeSearchResult,
} from '@karaoke-desk/shared';

export interface DjSettings {
  djName: string;
  venueName: string;
  gigId: string;
  cloudAppUrl: string;
  guestPublicUrl: string;
  libraryFolders: string[];
  watchedRequestsDir: string;
  sourcingCommandTemplate: string;
  downloadFilenamePattern: string;
  playNotificationSound: boolean;
  autoSyncFolders: boolean;
  minimizeToTray: boolean;
  includePinInQr: boolean;
  vdjDocsDir: string;
  vdjNetworkUrl: string;
  vdjAutoCallEnabled: boolean;
  autoNowSingingBanner: boolean;
  vdjQueueTarget: 'karaoke' | 'sidelist' | 'decks';
  autoApproveLibraryHits: boolean;
  smartFairRotation: boolean;
  setupWizardDone: boolean;
  ytCookiesBrowser: '' | 'firefox' | 'edge' | 'chrome' | 'brave';
  ytCookiesFile: string;
  hasDjAdminKey?: boolean;
}

export type VdjOverlayTheme = 'midnight-gold' | 'neon-sapphire' | 'ruby-stage' | 'minimal-dark';
export type VdjBannerFont = 'modern-bold' | 'curzaoke-script' | 'clean-sans' | 'classic-serif';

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

export interface VdjQueueTrack {
  id: string;
  singerName: string;
  artist: string;
  songTitle: string;
  filePath: string;
  comment?: string;
}

export interface YtDlpStatus {
  installed: boolean;
  source: 'bundled' | 'system' | 'none';
  executablePath: string;
  version: string;
  hasFfmpeg: boolean;
}

export interface AppUpdateInfo {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  releaseName: string;
  releaseNotes: string;
  releaseUrl: string;
  downloadUrl: string | null;
  assetName: string | null;
  checkedAt: string;
}

export interface AutoSyncEvent {
  tracks: LocalTrack[];
  scannedAt: string;
  published: boolean;
  error?: string;
}

export interface StoredLibraryIndex {
  scannedAt: string;
  tracks: LocalTrack[];
}

export interface ScanResult {
  tracks: LocalTrack[];
  scannedFolders: number;
  skippedErrors: number;
  durationMs: number;
  formatCounts: Record<string, number>;
  scannedAt: string;
}

export interface DjHostCommand {
  id: string;
  action: string;
  requestId?: string;
  text?: string;
  createdAt: number;
}

export interface BoothPollResponse {
  gig: GigPublicDoc;
  pin: string;
  requests: Array<SongRequestDoc & { id: string }>;
  blockedGuests?: BlockedGuestDoc[];
  pendingSearches: Array<{ id: string; query: string; createdAt: number }>;
  pendingSnippets: Array<{ videoId: string; createdAt: number }>;
  pendingHostCommands?: DjHostCommand[];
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
  scanLibrary: (folders?: string[]) => Promise<ScanResult>;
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

declare global {
  interface Window {
    karaokeApi: KaraokeDesktopApi;
  }
}

export interface ResolvedRequest extends SongRequestDoc {
  id: string;
  localFilePath: string | null;
}

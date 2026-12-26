import { app, safeStorage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { LocalTrack } from '@karaoke-desk/shared';
import {
  DEFAULT_CLOUD_APP_URL,
  DEFAULT_DJ_NAME,
  DEFAULT_GIG_ID,
  DEFAULT_GUEST_PUBLIC_URL,
} from './defaultConfig';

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

interface PersistedSecrets {
  djAdminKeyEnc?: string;
}

const DEFAULT_SETTINGS: DjSettings = {
  djName: DEFAULT_DJ_NAME,
  venueName: '',
  gigId: DEFAULT_GIG_ID,
  cloudAppUrl: DEFAULT_CLOUD_APP_URL,
  guestPublicUrl: DEFAULT_GUEST_PUBLIC_URL,
  libraryFolders: [],
  watchedRequestsDir: '',
  sourcingCommandTemplate:
    'yt-dlp --compat-options no-certifi -f "18/b[ext=mp4]/b" -o "{outputDir}/{safeName}.%(ext)s" "{url}"',
  downloadFilenamePattern: '{artist} - {title} [Karaoke]',
  playNotificationSound: true,
  autoSyncFolders: true,
  minimizeToTray: true,
  includePinInQr: true,
  vdjDocsDir: '',
  vdjNetworkUrl: 'http://127.0.0.1:80',
  vdjAutoCallEnabled: true,
  autoNowSingingBanner: true,
  vdjQueueTarget: 'karaoke',
  autoApproveLibraryHits: false,
  smartFairRotation: true,
  setupWizardDone: false,
  ytCookiesBrowser: '',
  ytCookiesFile: '',
};

function getSettingsPath(): string {
  return path.join(app.getPath('userData'), 'settings.json');
}

function getSecretsPath(): string {
  return path.join(app.getPath('userData'), 'secrets.json');
}

function getLibraryIndexPath(): string {
  return path.join(app.getPath('userData'), 'library-index.json');
}

export function loadSettings(): DjSettings {
  try {
    const raw = fs.readFileSync(getSettingsPath(), 'utf8');
    const parsed = JSON.parse(raw) as Partial<DjSettings>;
    const rawTemplate = parsed.sourcingCommandTemplate?.trim() || '';
    const isLegacyBrokenTemplate =
      !rawTemplate ||
      rawTemplate.includes('android_vr') ||
      rawTemplate.includes('bestvideo[ext=mp4]+bestaudio[ext=m4a]');

    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      sourcingCommandTemplate: isLegacyBrokenTemplate
        ? DEFAULT_SETTINGS.sourcingCommandTemplate
        : rawTemplate,
      cloudAppUrl: parsed.cloudAppUrl?.trim() || DEFAULT_SETTINGS.cloudAppUrl,
      guestPublicUrl: parsed.guestPublicUrl?.trim() || DEFAULT_SETTINGS.guestPublicUrl,
      hasDjAdminKey: Boolean(loadDjAdminKey()),
    };
  } catch {
    return {
      ...DEFAULT_SETTINGS,
      hasDjAdminKey: Boolean(loadDjAdminKey()),
    };
  }
}

export function saveSettings(partial: Partial<DjSettings>): DjSettings {
  const current = loadSettings();
  const next: DjSettings = {
    ...current,
    ...partial,
  };
  const { hasDjAdminKey: _omit, ...toSave } = next;
  fs.mkdirSync(path.dirname(getSettingsPath()), { recursive: true });
  fs.writeFileSync(getSettingsPath(), JSON.stringify(toSave, null, 2), 'utf8');
  return {
    ...toSave,
    hasDjAdminKey: Boolean(loadDjAdminKey()),
  };
}

export function saveDjAdminKey(key: string): void {
  const secretsPath = getSecretsPath();
  fs.mkdirSync(path.dirname(secretsPath), { recursive: true });
  if (!key.trim()) {
    if (fs.existsSync(secretsPath)) fs.unlinkSync(secretsPath);
    return;
  }
  const encrypted = safeStorage.isEncryptionAvailable()
    ? safeStorage.encryptString(key.trim()).toString('base64')
    : Buffer.from(key.trim(), 'utf8').toString('base64');
  const payload: PersistedSecrets = { djAdminKeyEnc: encrypted };
  fs.writeFileSync(secretsPath, JSON.stringify(payload, null, 2), 'utf8');
}

export function loadDjAdminKey(): string {
  try {
    const raw = fs.readFileSync(getSecretsPath(), 'utf8');
    const parsed = JSON.parse(raw) as PersistedSecrets;
    if (!parsed.djAdminKeyEnc) return '';
    const buf = Buffer.from(parsed.djAdminKeyEnc, 'base64');
    return safeStorage.isEncryptionAvailable()
      ? safeStorage.decryptString(buf)
      : buf.toString('utf8');
  } catch {
    return '';
  }
}

export interface StoredLibraryIndex {
  scannedAt: string;
  tracks: LocalTrack[];
}

export function loadLibraryIndex(): StoredLibraryIndex {
  try {
    const raw = fs.readFileSync(getLibraryIndexPath(), 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredLibraryIndex>;
    return {
      scannedAt: typeof parsed.scannedAt === 'string' ? parsed.scannedAt : '',
      tracks: Array.isArray(parsed.tracks) ? parsed.tracks : [],
    };
  } catch {
    return { scannedAt: '', tracks: [] };
  }
}

export function saveLibraryIndex(index: StoredLibraryIndex): void {
  const indexPath = getLibraryIndexPath();
  fs.mkdirSync(path.dirname(indexPath), { recursive: true });
  fs.writeFileSync(indexPath, JSON.stringify(index), 'utf8');
}

import React, { useEffect, useState } from 'react';
import {
  Save,
  FolderOpen,
  KeyRound,
  CheckCircle2,
  Sliders,
  DownloadCloud,
  Loader2,
  MonitorPlay,
  FileAudio2,
  Plus,
  RotateCcw,
  RefreshCw,
  Megaphone,
} from 'lucide-react';
import type { GigClosedPromo, GigPublicDoc } from '@karaoke-desk/shared';
import type { AppUpdateInfo, DjSettings, YtDlpStatus } from '../types';

interface SettingsPageProps {
  settings: DjSettings;
  gig: GigPublicDoc | null;
  cloudConnected: boolean;
  cloudError: string;
  ytdlpStatus: YtDlpStatus | null;
  installingYtdlp: boolean;
  ytdlpProgress: { percent: number; receivedMb: number; totalMb: number } | null;
  appUpdate: AppUpdateInfo | null;
  checkingUpdate: boolean;
  installingUpdate: boolean;
  updateProgress: { percent: number; receivedMb: number; totalMb: number } | null;
  onCheckForUpdate: () => Promise<void>;
  onInstallAppUpdate: () => Promise<void>;
  onInstallYtDlp: () => Promise<void>;
  onLaunchSimulator: () => Promise<void>;
  onExportThemePack: () => Promise<void>;
  onInstallVdjProSkin: () => Promise<void>;
  onOpenSetupWizard: () => void;
  onSaveSettings: (partial: Partial<DjSettings>) => Promise<void>;
  onSavePromo: (promo: Partial<GigClosedPromo>) => Promise<void>;
  onSaveDjAdminKey: (key: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

const FILENAME_PRESETS = [
  { label: 'Artist - Title [Karaoke]', pattern: '{artist} - {title} [Karaoke]' },
  { label: 'Artist - Title', pattern: '{artist} - {title}' },
  { label: 'Title - Artist', pattern: '{title} - {artist}' },
];

const FILENAME_PILLS = [
  { label: '+ Artist', token: '{artist}' },
  { label: '+ Song Title', token: '{title}' },
  { label: '+ -', token: '-' },
  { label: '+ [Karaoke]', token: '[Karaoke]' },
];

export const SettingsPage: React.FC<SettingsPageProps> = ({
  settings,
  gig,
  cloudConnected,
  cloudError,
  ytdlpStatus,
  installingYtdlp,
  ytdlpProgress,
  appUpdate,
  checkingUpdate,
  installingUpdate,
  updateProgress,
  onCheckForUpdate,
  onInstallAppUpdate,
  onInstallYtDlp,
  onLaunchSimulator,
  onExportThemePack,
  onInstallVdjProSkin,
  onOpenSetupWizard,
  onSaveSettings,
  onSavePromo,
  onSaveDjAdminKey,
  onNotify,
}) => {
  const [settingsTab, setSettingsTab] = useState<'booth' | 'vdj' | 'downloads' | 'promo'>('booth');
  const [djName, setDjName] = useState(settings.djName);
  const [djKeyInput, setDjKeyInput] = useState('');
  const [watchedRequestsDir, setWatchedRequestsDir] = useState(settings.watchedRequestsDir);
  const [downloadFilenamePattern, setDownloadFilenamePattern] = useState(
    settings.downloadFilenamePattern || '{artist} - {title} [Karaoke]'
  );
  const [playNotificationSound, setPlayNotificationSound] = useState(
    settings.playNotificationSound
  );
  const [autoSyncFolders, setAutoSyncFolders] = useState(settings.autoSyncFolders);
  const [minimizeToTray, setMinimizeToTray] = useState(settings.minimizeToTray);
  const [vdjDocsDir, setVdjDocsDir] = useState(settings.vdjDocsDir);
  const [vdjNetworkUrl, setVdjNetworkUrl] = useState(settings.vdjNetworkUrl || 'http://127.0.0.1:80');
  const [vdjAutoCallEnabled, setVdjAutoCallEnabled] = useState(
    settings.vdjAutoCallEnabled !== false
  );
  const [autoNowSingingBanner, setAutoNowSingingBanner] = useState(
    settings.autoNowSingingBanner !== false
  );
  const [vdjQueueTarget, setVdjQueueTarget] = useState<'karaoke' | 'sidelist' | 'decks'>(
    settings.vdjQueueTarget || 'karaoke'
  );
  const [autoApproveLibraryHits, setAutoApproveLibraryHits] = useState(
    Boolean(settings.autoApproveLibraryHits)
  );
  const [smartFairRotation, setSmartFairRotation] = useState(
    settings.smartFairRotation !== false
  );
  const [ytCookiesBrowser, setYtCookiesBrowser] = useState<
    '' | 'firefox' | 'edge' | 'chrome' | 'brave'
  >(settings.ytCookiesBrowser || '');
  const [ytCookiesFile, setYtCookiesFile] = useState(settings.ytCookiesFile || '');
  const [vdjTestStatus, setVdjTestStatus] = useState('');
  const [exportingThemes, setExportingThemes] = useState(false);
  const [installingSkin, setInstallingSkin] = useState(false);

  // Closed / Next Show Promo Card state
  const [promoEnabled, setPromoEnabled] = useState(Boolean(gig?.promo?.enabled));
  const [promoNextWhen, setPromoNextWhen] = useState(gig?.promo?.nextWhen ?? '');
  const [promoMessage, setPromoMessage] = useState(gig?.promo?.message ?? '');
  const [promoFacebookUrl, setPromoFacebookUrl] = useState(gig?.promo?.facebookUrl ?? '');
  const [promoInstagramUrl, setPromoInstagramUrl] = useState(gig?.promo?.instagramUrl ?? '');
  const [promoTiktokUrl, setPromoTiktokUrl] = useState(gig?.promo?.tiktokUrl ?? '');
  const [promoBookingUrl, setPromoBookingUrl] = useState(gig?.promo?.bookingUrl ?? '');

  useEffect(() => {
    if (!gig?.promo) return;
    setPromoEnabled(Boolean(gig.promo.enabled));
    setPromoNextWhen(gig.promo.nextWhen ?? '');
    setPromoMessage(gig.promo.message ?? '');
    setPromoFacebookUrl(gig.promo.facebookUrl ?? '');
    setPromoInstagramUrl(gig.promo.instagramUrl ?? '');
    setPromoTiktokUrl(gig.promo.tiktokUrl ?? '');
    setPromoBookingUrl(gig.promo.bookingUrl ?? '');
  }, [
    gig?.promo?.enabled,
    gig?.promo?.nextWhen,
    gig?.promo?.message,
    gig?.promo?.facebookUrl,
    gig?.promo?.instagramUrl,
    gig?.promo?.tiktokUrl,
    gig?.promo?.bookingUrl,
  ]);

  const filenamePreview = (downloadFilenamePattern || '{artist} - {title} [Karaoke]')
    .replace(/\{artist\}/gi, 'Queen')
    .replace(/\{title\}/gi, 'Bohemian Rhapsody')
    .replace(/\s+/g, ' ')
    .trim();

  const appendPillToken = (token: string) => {
    setDownloadFilenamePattern((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return token;
      return `${trimmed} ${token}`;
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings({
      djName: djName.trim() || 'Curzaoke',
      watchedRequestsDir: watchedRequestsDir.trim(),
      downloadFilenamePattern:
        downloadFilenamePattern.trim() || '{artist} - {title} [Karaoke]',
      playNotificationSound,
      autoSyncFolders,
      minimizeToTray,
      vdjDocsDir: vdjDocsDir.trim(),
      vdjNetworkUrl: vdjNetworkUrl.trim(),
      vdjAutoCallEnabled,
      autoNowSingingBanner,
      vdjQueueTarget,
      autoApproveLibraryHits,
      smartFairRotation,
      ytCookiesBrowser,
      ytCookiesFile: ytCookiesFile.trim(),
    });

    if (djKeyInput.trim()) {
      await onSaveDjAdminKey(djKeyInput.trim());
      setDjKeyInput('');
    }
    if (cloudConnected) {
      await onSavePromo({
        enabled: promoEnabled,
        nextWhen: promoNextWhen.trim(),
        message: promoMessage.trim(),
        facebookUrl: promoFacebookUrl.trim(),
        instagramUrl: promoInstagramUrl.trim(),
        tiktokUrl: promoTiktokUrl.trim(),
        bookingUrl: promoBookingUrl.trim(),
      });
    }
    onNotify('Curzaoke settings saved!');
  };

  const handlePickWatchedDir = async () => {
    const dir = await window.karaokeApi.pickFolder();
    if (dir) setWatchedRequestsDir(dir);
  };

  return (
    <div className="page-stack">
      <div className="page-header">
        <div>
          <h1>Booth Settings</h1>
          <p className="muted-sm">
            Organized into 4 clean tabs — no endless scrolling.
          </p>
        </div>
        {cloudConnected ? (
          <span className="pill pill-green">
            <CheckCircle2 size={13} /> Booth Live &amp; Ready
          </span>
        ) : (
          <span className="pill pill-amber">Offline — Enter Passkey</span>
        )}
      </div>

      {cloudError ? <div className="alert alert-red">Connection status: {cloudError}</div> : null}

      <form onSubmit={handleSave} className="stack-md">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div className="settings-tabs" role="tablist">
            <button
              type="button"
              className={`settings-tab-btn ${settingsTab === 'booth' ? 'active' : ''}`}
              onClick={() => setSettingsTab('booth')}
            >
              <Sliders size={14} /> Show &amp; Booth
            </button>
            <button
              type="button"
              className={`settings-tab-btn ${settingsTab === 'vdj' ? 'active' : ''}`}
              onClick={() => setSettingsTab('vdj')}
            >
              <MonitorPlay size={14} /> VirtualDJ &amp; Themes
            </button>
            <button
              type="button"
              className={`settings-tab-btn ${settingsTab === 'downloads' ? 'active' : ''}`}
              onClick={() => setSettingsTab('downloads')}
            >
              <DownloadCloud size={14} /> Downloads &amp; YouTube
            </button>
            <button
              type="button"
              className={`settings-tab-btn ${settingsTab === 'promo' ? 'active' : ''}`}
              onClick={() => setSettingsTab('promo')}
            >
              <Megaphone size={14} /> Promo &amp; Updates
            </button>
          </div>

          <button type="submit" className="btn btn-primary btn-sm">
            <Save size={15} /> Save Settings
          </button>
        </div>

        {settingsTab === 'booth' ? (
          <div className="two-col">
            <div className="panel stack-md">
              <div className="label-inline">
                <Sliders size={17} className="text-accent" />
                <h3 style={{ margin: 0 }}>Show Identity &amp; Passkey</h3>
              </div>

              <label className="field">
                <span>DJ / Show Name</span>
                <input
                  type="text"
                  value={djName}
                  onChange={(e) => setDjName(e.target.value)}
                  placeholder="Curzaoke"
                />
              </label>

              <label className="field">
                <span className="label-inline">
                  <KeyRound size={13} /> DJ Passkey (Saved securely on this PC)
                </span>
                <input
                  type="password"
                  value={djKeyInput}
                  onChange={(e) => setDjKeyInput(e.target.value)}
                  placeholder={
                    settings.hasDjAdminKey
                      ? '•••••••• (Saved — enter new passkey to change)'
                      : 'Paste your Curzaoke DJ Passkey here'
                  }
                />
              </label>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={playNotificationSound}
                  onChange={(e) => setPlayNotificationSound(e.target.checked)}
                />
                <span>Play chime when a new guest request arrives</span>
              </label>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={autoSyncFolders}
                  onChange={(e) => setAutoSyncFolders(e.target.checked)}
                />
                <span>Auto-watch karaoke folders &amp; sync clean filenames live to web app</span>
              </label>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={minimizeToTray}
                  onChange={(e) => setMinimizeToTray(e.target.checked)}
                />
                <span>Keep running in Windows System Tray when closing window</span>
              </label>
            </div>

            <div className="panel stack-md">
              <div className="label-inline">
                <CheckCircle2 size={17} className="text-green" />
                <h3 style={{ margin: 0 }}>Queue &amp; Rotation Automation</h3>
              </div>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={autoApproveLibraryHits}
                  onChange={(e) => setAutoApproveLibraryHits(e.target.checked)}
                />
                <span>
                  <strong>Auto-Approve Library Hits:</strong> Songs already in your local library
                  auto-approve &amp; push straight into VirtualDJ (duets &amp; YouTube requests
                  still wait for you in Inbox).
                </span>
              </label>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={smartFairRotation}
                  onChange={(e) => setSmartFairRotation(e.target.checked)}
                />
                <span>
                  <strong>Smart Fair Rotation (&ldquo;Smart Insert&rdquo;):</strong> Automatically
                  places 1st-time singers ahead of repeat singers tonight &amp; writes song counts
                  into VirtualDJ&apos;s Comment column.
                </span>
              </label>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={vdjAutoCallEnabled}
                  onChange={(e) => setVdjAutoCallEnabled(e.target.checked)}
                />
                <span>
                  <strong>Hands-Free Auto-Call from VirtualDJ:</strong> Instantly buzzes a singer&apos;s
                  phone the moment their song hits Deck A/B, sends instant &ldquo;Up Next!&rdquo;
                  when pre-cued on the free deck, marks Done, and auto-detects no-shows.
                </span>
              </label>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={autoNowSingingBanner}
                  onChange={(e) => setAutoNowSingingBanner(e.target.checked)}
                />
                <span>
                  <strong>Auto &ldquo;Now Singing&rdquo; Bottom Banner (15s Auto-Fade):</strong>{' '}
                  Briefly shows a sleek small bottom banner (&ldquo;Now Singing: Brad — Crazy&rdquo;)
                  on VirtualDJ&apos;s screen when a singer starts, then fades cleanly away so lyrics
                  stay clear.
                </span>
              </label>
            </div>
          </div>
        ) : null}

        {settingsTab === 'vdj' ? (
          <div className="two-col">
            <div className="panel stack-md">
              <div className="label-inline">
                <MonitorPlay size={17} className="text-cyan" />
                <h3 style={{ margin: 0 }}>VirtualDJ Network Control &amp; Routing</h3>
              </div>

              <label className="field">
                <span>VirtualDJ Network Control URL</span>
                <div className="inline-form">
                  <input
                    type="url"
                    value={vdjNetworkUrl}
                    onChange={(e) => setVdjNetworkUrl(e.target.value)}
                    placeholder="http://127.0.0.1:8085"
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={async () => {
                      setVdjTestStatus('Testing…');
                      try {
                        const res = await window.karaokeApi.testVdjConnection(vdjNetworkUrl);
                        setVdjTestStatus(`Connected to VirtualDJ (${res.version})!`);
                      } catch (err) {
                        setVdjTestStatus(
                          `Not connected: ${err instanceof Error ? err.message : 'Failed'}`
                        );
                      }
                    }}
                  >
                    Test
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={onLaunchSimulator}
                  >
                    <MonitorPlay size={14} /> Simulator
                  </button>
                </div>
                {vdjTestStatus ? <span className="muted-xs">{vdjTestStatus}</span> : null}
              </label>

              <label className="field">
                <span>VirtualDJ Queue Target (Works With or Without Karaoke Mode!)</span>
                <select
                  value={vdjQueueTarget}
                  onChange={(e) =>
                    setVdjQueueTarget(e.target.value as 'karaoke' | 'sidelist' | 'decks')
                  }
                >
                  <option value="karaoke">
                    🎤 VirtualDJ Karaoke Mode (Karaoke tab + Singer Name &amp; Live Comments)
                  </option>
                  <option value="sidelist">
                    📋 VirtualDJ Sidelist (Great when NOT using Karaoke Mode!)
                  </option>
                  <option value="decks">
                    💿 Direct Decks Only (Load straight onto Deck A/B from Curzaoke)
                  </option>
                </select>
                <span className="muted-xs">
                  Deck Auto-Call &amp; Live Comments work in all 3 modes — even without Karaoke
                  Mode!
                </span>
              </label>

              <label className="field">
                <span>VirtualDJ Data Folder (Optional)</span>
                <div className="inline-form">
                  <input
                    type="text"
                    value={vdjDocsDir}
                    onChange={(e) => setVdjDocsDir(e.target.value)}
                    placeholder="Auto-detects %LOCALAPPDATA%\VirtualDJ"
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={async () => {
                      const d = await window.karaokeApi.pickFolder();
                      if (d) setVdjDocsDir(d);
                    }}
                  >
                    <FolderOpen size={14} /> Browse
                  </button>
                </div>
              </label>
            </div>

            <div className="panel stack-md">
              <div className="label-inline">
                <FolderOpen size={17} className="text-accent" />
                <h3 style={{ margin: 0 }}>Curzaoke VirtualDJ Theme &amp; Folder Pack</h3>
              </div>

              <div className="control-card">
                <div>
                  <div className="label-inline">
                    <MonitorPlay size={15} className="text-accent" />
                    <strong>Curzaoke • Pro Skin + 2-Singer VideoSkin + Animated Stage Video</strong>
                  </div>
                  <div className="muted-xs">
                    1-click replaces any old skin automatically (no zip extracting!) — installs the
                    unpacked 3D <em>Curzaoke • Pro</em> skin, the compact 2-singer{' '}
                    <em>Curzaoke Karaoke</em> VideoSkin (with live On-My-Way TV timer!), AND our
                    seamless looping Curzaoke Stage Video!
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={installingSkin}
                  onClick={async () => {
                    setInstallingSkin(true);
                    try {
                      await onInstallVdjProSkin();
                    } finally {
                      setInstallingSkin(false);
                    }
                  }}
                >
                  {installingSkin ? <Loader2 size={14} className="spin" /> : null}
                  {installingSkin ? 'Installing…' : '✨ Install All into VDJ'}
                </button>
              </div>

              <div className="control-card">
                <div>
                  <div className="label-inline">
                    <MonitorPlay size={15} className="text-accent" />
                    <strong>Curzaoke 1080p Stage Theme Pack (Auto-Updates with PIN!)</strong>
                  </div>
                  <div className="muted-xs">
                    Generates 4 bespoke Curzaoke Karaoke backgrounds (Midnight Gold, Sapphire Club,
                    Ruby VIP, Minimal Stage) with your live QR &amp; logo. Point VirtualDJ →{' '}
                    <em>Karaoke Options → Background → Image/Video files</em> to this folder!
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={exportingThemes}
                  onClick={async () => {
                    setExportingThemes(true);
                    try {
                      await onExportThemePack();
                    } finally {
                      setExportingThemes(false);
                    }
                  }}
                >
                  {exportingThemes ? <Loader2 size={14} className="spin" /> : null}
                  {exportingThemes ? 'Creating…' : '🎨 Install Theme Pack'}
                </button>
              </div>

              <div className="control-card">
                <div>
                  <div className="label-inline">
                    <FolderOpen size={15} className="text-cyan" />
                    <strong>1-Click VirtualDJ Folder Pack</strong>
                  </div>
                  <div className="muted-xs">
                    Sets up <code>Curzaoke Live Queue.m3u</code>, <code>Curzaoke Requests\</code>,
                    and <code>Curzaoke Overlay\</code> cleanly outside OneDrive.
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={async () => {
                    try {
                      const res = await window.karaokeApi.installVdjFolderPack();
                      setWatchedRequestsDir(res.requestsDir);
                      onNotify(`Installed Curzaoke VirtualDJ Folder Pack into ${res.vdjDir}!`);
                      await window.karaokeApi.revealFile(res.guidePath);
                    } catch (err) {
                      onNotify(err instanceof Error ? err.message : 'Folder pack setup failed.');
                    }
                  }}
                >
                  Install Pack
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {settingsTab === 'downloads' ? (
          <div className="two-col">
            <div className="panel stack-md">
              <div className="label-inline">
                <DownloadCloud size={17} className="text-accent" />
                <h3 style={{ margin: 0 }}>Karaoke Downloader &amp; YouTube Login</h3>
              </div>

              <div className="control-card">
                <div>
                  <div className="label-inline">
                    <DownloadCloud size={15} className="text-accent" />
                    <strong>Karaoke Downloader Helper (yt-dlp)</strong>
                  </div>
                  <div className="muted-xs">
                    {ytdlpStatus?.installed
                      ? `Ready (${ytdlpStatus.version} • Automatic)`
                      : 'Click once to install (~23 MB) for 1-click karaoke track downloads.'}
                  </div>
                </div>
                <button
                  type="button"
                  className={`btn btn-sm ${ytdlpStatus?.installed ? 'btn-secondary' : 'btn-primary'}`}
                  disabled={installingYtdlp}
                  onClick={onInstallYtDlp}
                >
                  {installingYtdlp ? (
                    <>
                      <Loader2 size={14} className="spin" />
                      {ytdlpProgress ? `${ytdlpProgress.percent}%` : 'Installing…'}
                    </>
                  ) : ytdlpStatus?.installed ? (
                    'Update Helper'
                  ) : (
                    'Install Automatically'
                  )}
                </button>
              </div>

              <label className="field">
                <span>Downloads &amp; New Requests Folder</span>
                <div className="inline-form">
                  <input
                    type="text"
                    value={watchedRequestsDir}
                    onChange={(e) => setWatchedRequestsDir(e.target.value)}
                    placeholder="E:\Karaoke"
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handlePickWatchedDir}
                  >
                    <FolderOpen size={14} /> Browse
                  </button>
                </div>
                <span className="muted-xs">
                  Avoid OneDrive folders (Windows blocks downloads there). Local drives like{' '}
                  <code>E:\Karaoke</code> or <code>AppData\Local\VirtualDJ\Curzaoke Requests</code>{' '}
                  work best!
                </span>
              </label>

              <div className="control-card">
                <div>
                  <div className="label-inline">
                    <KeyRound size={15} className="text-accent" />
                    <strong>1-Click In-App YouTube Sign-In (Stops Bot Checks!)</strong>
                  </div>
                  <div className="muted-xs" style={{ marginTop: 3 }}>
                    {ytCookiesFile
                      ? '✅ Signed in! Curzaoke uses your saved session for ad-free karaoke previews & downloads (zero Firefox or cookie files needed).'
                      : 'Sign into any free YouTube account once inside Curzaoke to eliminate "Confirm you\'re not a bot" errors on pub Wi-Fi!'}
                  </div>
                </div>
                <div className="btn-row" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${ytCookiesFile ? 'btn-secondary' : 'btn-primary'}`}
                    onClick={async () => {
                      onNotify('Opening YouTube sign-in window…');
                      const res = await window.karaokeApi.signInYouTube();
                      if (res.signedIn && res.cookiesPath) {
                        setYtCookiesFile(res.cookiesPath);
                        setYtCookiesBrowser('');
                        onNotify(
                          `✅ YouTube signed in (${res.cookieCount} cookies saved)! Previews & downloads will now bypass bot checks.`
                        );
                      } else {
                        onNotify('Sign-in window closed before completing YouTube login.');
                      }
                    }}
                  >
                    {ytCookiesFile ? 'Re-Sign In' : 'Sign Into YouTube'}
                  </button>
                  {ytCookiesFile ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      onClick={async () => {
                        await window.karaokeApi.signOutYouTube();
                        setYtCookiesFile('');
                        onNotify('Signed out of YouTube session.');
                      }}
                    >
                      Sign Out
                    </button>
                  ) : null}
                </div>
              </div>

              <label className="field">
                <span>Advanced Browser / Cookies File Fallback (Optional)</span>
                <div className="inline-form">
                  <select
                    value={ytCookiesBrowser}
                    onChange={(e) =>
                      setYtCookiesBrowser(
                        e.target.value as '' | 'firefox' | 'edge' | 'chrome' | 'brave'
                      )
                    }
                  >
                    <option value="">Off (Use Built-In Android VR + In-App Sign-In)</option>
                    <option value="firefox">Firefox</option>
                    <option value="edge">Microsoft Edge (close Edge first)</option>
                    <option value="chrome">Google Chrome (close Chrome first)</option>
                    <option value="brave">Brave (close Brave first)</option>
                  </select>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={async () => {
                      const f = await window.karaokeApi.pickCookiesFile();
                      if (f) setYtCookiesFile(f);
                    }}
                  >
                    <FolderOpen size={14} /> cookies.txt
                  </button>
                </div>
              </label>
            </div>

            <div className="panel stack-md">
              <div
                className="filename-builder-card"
                style={{ border: 'none', padding: 0, background: 'transparent' }}
              >
                <div className="row-between">
                  <span className="label-inline">
                    <FileAudio2 size={16} className="text-accent" />
                    <strong>Downloaded Track Filename Style</strong>
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs"
                    onClick={() => setDownloadFilenamePattern('')}
                    title="Clear filename pattern"
                  >
                    <RotateCcw size={12} /> Clear
                  </button>
                </div>

                <div className="filename-preview-pill">
                  <span>Preview:</span>
                  <code>{filenamePreview || 'Queen - Bohemian Rhapsody'}.mp4</code>
                </div>

                <div className="pill-builder-row">
                  {FILENAME_PILLS.map((p) => (
                    <button
                      key={p.token}
                      type="button"
                      className="token-pill-btn"
                      onClick={() => appendPillToken(p.token)}
                    >
                      <Plus size={12} /> {p.label.replace(/^\+\s*/, '')}
                    </button>
                  ))}
                </div>

                <input
                  type="text"
                  value={downloadFilenamePattern}
                  onChange={(e) => setDownloadFilenamePattern(e.target.value)}
                  placeholder="{artist} - {title} [Karaoke]"
                />

                <div className="preset-chips">
                  {FILENAME_PRESETS.map((preset) => (
                    <button
                      key={preset.pattern}
                      type="button"
                      className={`chip-btn ${
                        downloadFilenamePattern === preset.pattern ? 'chip-btn-active' : ''
                      }`}
                      onClick={() => setDownloadFilenamePattern(preset.pattern)}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {settingsTab === 'promo' ? (
          <div className="two-col">
            <div className="panel stack-md">
              <div className="label-inline">
                <Megaphone size={17} className="text-accent" />
                <h3 style={{ margin: 0 }}>Closed / Next Show Promo Card</h3>
              </div>
              <p className="muted-xs" style={{ margin: 0 }}>
                When requests are paused or closed for the night, show guests when the next
                Curzaoke show is and link straight to your socials &amp; bookings.
              </p>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={promoEnabled}
                  onChange={(e) => setPromoEnabled(e.target.checked)}
                />
                <span>
                  <strong>Enable Next Show Promo Banner</strong> when requests are closed
                </span>
              </label>

              <label className="field">
                <span>Next Show Date, Time &amp; Venue</span>
                <input
                  type="text"
                  value={promoNextWhen}
                  onChange={(e) => setPromoNextWhen(e.target.value)}
                  placeholder="e.g. Next Friday at 8:00 PM — The Red Lion"
                />
              </label>

              <label className="field">
                <span>Promo Message</span>
                <input
                  type="text"
                  value={promoMessage}
                  onChange={(e) => setPromoMessage(e.target.value)}
                  placeholder="Thanks for singing tonight! Follow Curzaoke for upcoming gigs & bookings."
                />
              </label>

              <div className="two-col" style={{ gap: 10 }}>
                <label className="field">
                  <span>Facebook Link</span>
                  <input
                    type="text"
                    value={promoFacebookUrl}
                    onChange={(e) => setPromoFacebookUrl(e.target.value)}
                    placeholder="facebook.com/curzaoke"
                  />
                </label>
                <label className="field">
                  <span>Instagram Link</span>
                  <input
                    type="text"
                    value={promoInstagramUrl}
                    onChange={(e) => setPromoInstagramUrl(e.target.value)}
                    placeholder="instagram.com/curzaoke"
                  />
                </label>
              </div>

              <div className="two-col" style={{ gap: 10 }}>
                <label className="field">
                  <span>TikTok Link (Optional)</span>
                  <input
                    type="text"
                    value={promoTiktokUrl}
                    onChange={(e) => setPromoTiktokUrl(e.target.value)}
                    placeholder="tiktok.com/@curzaoke"
                  />
                </label>
                <label className="field">
                  <span>Booking / Website Link (Optional)</span>
                  <input
                    type="text"
                    value={promoBookingUrl}
                    onChange={(e) => setPromoBookingUrl(e.target.value)}
                    placeholder="curzaoke.co.uk or mailto:..."
                  />
                </label>
              </div>
            </div>

            <div className="panel stack-md">
              <div className="label-inline">
                <RefreshCw size={17} className="text-cyan" />
                <h3 style={{ margin: 0 }}>Curzaoke App Updates</h3>
              </div>
              <div className="control-card">
                <div>
                  <strong>Software Version</strong>
                  <div className="muted-xs" style={{ marginTop: 3 }}>
                    {appUpdate?.updateAvailable
                      ? `Version ${appUpdate.latestVersion} is ready to install! (Current: v${appUpdate.currentVersion})`
                      : `Installed version: v${appUpdate?.currentVersion || '1.7.0'} • Auto-checks GitHub Releases on startup.`}
                  </div>
                </div>
                {appUpdate?.updateAvailable ? (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={installingUpdate}
                    onClick={onInstallAppUpdate}
                  >
                    {installingUpdate ? (
                      <>
                        <Loader2 size={14} className="spin" />
                        {updateProgress ? `${updateProgress.percent}%` : 'Downloading…'}
                      </>
                    ) : (
                      'Download & Install'
                    )}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={checkingUpdate}
                    onClick={onCheckForUpdate}
                  >
                    {checkingUpdate ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />}
                    {checkingUpdate ? 'Checking…' : 'Check Updates'}
                  </button>
                )}
              </div>
                <div className="control-card">
                  <div>
                    <strong>Mobile Host Remote Link</strong>
                    <div className="muted-xs" style={{ marginTop: 3 }}>
                      Open <code>{settings.guestPublicUrl || 'https://curzaoke.github.io'}?host=1</code>{' '}
                      on your phone or iPad to control Inbox, Decks, QR &amp; Last Call from anywhere
                      in the pub!
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={async () => {
                      const hostUrl = `${(settings.guestPublicUrl || 'https://curzaoke.github.io').replace(/\/+$/, '')}/?host=1`;
                      await window.karaokeApi.copyText(hostUrl);
                      onNotify('Copied Mobile Host Remote link to clipboard!');
                    }}
                  >
                    Copy Host Link
                  </button>
                </div>

                <div className="control-card">
                  <div>
                    <strong>3-Step Laptop Setup Wizard</strong>
                    <div className="muted-xs" style={{ marginTop: 3 }}>
                      Re-open the quick guided setup wizard anytime (great when setting up a new DJ
                      laptop).
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={onOpenSetupWizard}
                  >
                    Run Setup Wizard
                  </button>
                </div>
            </div>
          </div>
        ) : null}
      </form>
    </div>
  );
};

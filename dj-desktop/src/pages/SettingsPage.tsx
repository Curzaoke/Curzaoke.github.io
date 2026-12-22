import React, { useState } from 'react';
import { Save, FolderOpen, KeyRound, CheckCircle2, Cloud, DownloadCloud, Loader2, MonitorPlay } from 'lucide-react';
import type { DjSettings, YtDlpStatus } from '../types';

interface SettingsPageProps {
  settings: DjSettings;
  cloudConnected: boolean;
  cloudError: string;
  ytdlpStatus: YtDlpStatus | null;
  installingYtdlp: boolean;
  ytdlpProgress: { percent: number; receivedMb: number; totalMb: number } | null;
  onInstallYtDlp: () => Promise<void>;
  onLaunchSimulator: () => Promise<void>;
  onSaveSettings: (partial: Partial<DjSettings>) => Promise<void>;
  onSaveDjAdminKey: (key: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

const DEFAULT_YTDLP_TEMPLATE =
  'yt-dlp --compat-options no-certifi --extractor-args "youtube:player_client=android_vr" -f "18/b[ext=mp4]/b" -o "{outputDir}/{safeName}.%(ext)s" "{url}"';

export const SettingsPage: React.FC<SettingsPageProps> = ({
  settings,
  cloudConnected,
  cloudError,
  ytdlpStatus,
  installingYtdlp,
  ytdlpProgress,
  onInstallYtDlp,
  onLaunchSimulator,
  onSaveSettings,
  onSaveDjAdminKey,
  onNotify,
}) => {
  const [djName, setDjName] = useState(settings.djName);
  const [gigId, setGigId] = useState(settings.gigId);
  const [cloudAppUrl, setCloudAppUrl] = useState(settings.cloudAppUrl);
  const [guestPublicUrl, setGuestPublicUrl] = useState(settings.guestPublicUrl);
  const [djKeyInput, setDjKeyInput] = useState('');
  const [watchedRequestsDir, setWatchedRequestsDir] = useState(settings.watchedRequestsDir);
  const [sourcingCommandTemplate, setSourcingCommandTemplate] = useState(
    settings.sourcingCommandTemplate
  );
  const [playNotificationSound, setPlayNotificationSound] = useState(
    settings.playNotificationSound
  );
  const [autoSyncFolders, setAutoSyncFolders] = useState(settings.autoSyncFolders);
  const [minimizeToTray, setMinimizeToTray] = useState(settings.minimizeToTray);
  const [vdjDocsDir, setVdjDocsDir] = useState(settings.vdjDocsDir);
  const [vdjNetworkUrl, setVdjNetworkUrl] = useState(settings.vdjNetworkUrl || 'http://127.0.0.1:80');
  const [vdjTestStatus, setVdjTestStatus] = useState('');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings({
      djName: djName.trim() || 'Curzaoke',
      gigId: gigId.trim() || 'main',
      cloudAppUrl: cloudAppUrl.trim().replace(/\/+$/, ''),
      guestPublicUrl: guestPublicUrl.trim().replace(/\/+$/, ''),
      watchedRequestsDir: watchedRequestsDir.trim(),
      sourcingCommandTemplate: sourcingCommandTemplate.trim(),
      playNotificationSound,
      autoSyncFolders,
      minimizeToTray,
      vdjDocsDir: vdjDocsDir.trim(),
      vdjNetworkUrl: vdjNetworkUrl.trim(),
    });

    if (djKeyInput.trim()) {
      await onSaveDjAdminKey(djKeyInput.trim());
      setDjKeyInput('');
    }
    onNotify('Settings saved.');
  };

  const handlePickWatchedDir = async () => {
    const dir = await window.karaokeApi.pickFolder();
    if (dir) setWatchedRequestsDir(dir);
  };

  return (
    <div className="page-stack">
      <div className="page-header">
        <div>
          <h1>Settings &amp; Integrations</h1>
          <p className="muted-sm">
            Connect to your live Cloudflare Songbook &amp; Request Server, Virtual DJ watched
            folder, and optional local sourcing hook.
          </p>
        </div>
        {cloudConnected ? (
          <span className="pill pill-green">
            <CheckCircle2 size={13} /> Cloud Connected
          </span>
        ) : (
          <span className="pill pill-amber">Not Connected</span>
        )}
      </div>

      {cloudError ? <div className="alert alert-red">Connection status: {cloudError}</div> : null}

      <form onSubmit={handleSave} className="stack-lg">
        <div className="two-col">
          <div className="panel stack-md">
            <div className="label-inline">
              <Cloud size={17} className="text-accent" />
              <h3 style={{ margin: 0 }}>Cloudflare Live Songbook &amp; Requests</h3>
            </div>

            <label className="field">
              <span>DJ / Show Name</span>
              <input
                type="text"
                value={djName}
                onChange={(e) => setDjName(e.target.value)}
                placeholder="e.g. DJ Mike Karaoke"
              />
            </label>

            <label className="field">
              <span>Guest Public QR Link (GitHub Pages)</span>
              <input
                type="url"
                value={guestPublicUrl}
                onChange={(e) => setGuestPublicUrl(e.target.value)}
                placeholder="https://curzaoke.github.io"
              />
            </label>

            <label className="field">
              <span>Cloudflare Backend API URL</span>
              <input
                type="url"
                value={cloudAppUrl}
                onChange={(e) => setCloudAppUrl(e.target.value)}
                placeholder="https://curzaoke.oxtailnightmare.workers.dev"
              />
            </label>

            <label className="field">
              <span className="label-inline">
                <KeyRound size={13} /> DJ Passkey (Encrypted locally with Windows DPAPI)
              </span>
              <input
                type="password"
                value={djKeyInput}
                onChange={(e) => setDjKeyInput(e.target.value)}
                placeholder={
                  settings.hasDjAdminKey
                    ? '•••••••• (Saved securely — enter new passkey to change)'
                    : 'Paste your DJ Passkey here'
                }
              />
            </label>

            <label className="field">
              <span>Gig Room ID (default: main)</span>
              <input
                type="text"
                value={gigId}
                onChange={(e) => setGigId(e.target.value)}
                placeholder="main"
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
              <span>Minimize to Windows System Tray when closing window</span>
            </label>
          </div>

          <div className="panel stack-md">
            <h3>Virtual DJ &amp; Local Sourcing Hook</h3>
            <label className="field">
              <span>Virtual DJ Watched Requests Folder</span>
              <div className="inline-form">
                <input
                  type="text"
                  value={watchedRequestsDir}
                  onChange={(e) => setWatchedRequestsDir(e.target.value)}
                  placeholder="D:\Karaoke\_New Requests"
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
                Pin this folder in Virtual DJ&apos;s browser so newly sourced tracks appear
                instantly.
              </span>
            </label>

            <label className="field">
              <span>VirtualDJ Data Folder (Leave blank for default Documents\VirtualDJ)</span>
              <div className="inline-form">
                <input
                  type="text"
                  value={vdjDocsDir}
                  onChange={(e) => setVdjDocsDir(e.target.value)}
                  placeholder="Default: Documents\VirtualDJ"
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
              <span className="muted-xs">
                Used for automatic <code>Curzaoke Live Queue.m3u</code> (#EXTVDJ singer queue) and
                VirtualDJ Video Overlay PNGs.
              </span>
            </label>

            <label className="field">
              <span>VirtualDJ Network Control URL (Optional 1-Click Send)</span>
              <div className="inline-form">
                <input
                  type="url"
                  value={vdjNetworkUrl}
                  onChange={(e) => setVdjNetworkUrl(e.target.value)}
                  placeholder="http://127.0.0.1:80"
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
                        `Not connected (enable Settings → Extensions → Network Control in VirtualDJ): ${
                          err instanceof Error ? err.message : 'Failed'
                        }`
                      );
                    }
                  }}
                >
                  Test VDJ
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={onLaunchSimulator}
                  title="Opens a simulated VirtualDJ Karaoke Mode window to test everything without owning VirtualDJ"
                >
                  <MonitorPlay size={14} /> Launch Simulator
                </button>
              </div>
              {vdjTestStatus ? <span className="muted-xs">{vdjTestStatus}</span> : null}
            </label>

            <div className="control-card">
              <div>
                <div className="label-inline">
                  <FolderOpen size={15} className="text-cyan" />
                  <strong>1-Click VirtualDJ Folder Pack</strong>
                </div>
                <div className="muted-xs">
                  Creates <code>Playlists\Curzaoke Live Queue.m3u</code>,{' '}
                  <code>Curzaoke Requests\</code>, <code>Curzaoke Overlay\</code>, and a quick guide
                  directly inside <code>Documents\VirtualDJ\</code>.
                </div>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={async () => {
                  try {
                    const res = await window.karaokeApi.installVdjFolderPack();
                    setWatchedRequestsDir(res.requestsDir);
                    onNotify('Installed Curzaoke VirtualDJ Folder Pack into Documents\\VirtualDJ!');
                    await window.karaokeApi.revealFile(res.guidePath);
                  } catch (err) {
                    onNotify(err instanceof Error ? err.message : 'Folder pack setup failed.');
                  }
                }}
              >
                Install into VDJ Folder
              </button>
            </div>

            <div className="control-card">
              <div>
                <div className="label-inline">
                  <DownloadCloud size={15} className="text-accent" />
                  <strong>YouTube Downloader Helper (yt-dlp)</strong>
                </div>
                <div className="muted-xs">
                  {ytdlpStatus?.installed
                    ? `Installed (${ytdlpStatus.version} • ${
                        ytdlpStatus.source === 'bundled' ? 'App Managed' : 'System PATH'
                      })`
                    : 'Not installed yet — click to install automatically (~23 MB) for 1-click song downloads.'}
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
                  'Reinstall / Update'
                ) : (
                  'Install Automatically'
                )}
              </button>
            </div>

            <label className="field">
              <span>Configurable Local Sourcing Command Template (Optional)</span>
              <textarea
                rows={4}
                value={sourcingCommandTemplate}
                onChange={(e) => setSourcingCommandTemplate(e.target.value)}
              />
              <span className="muted-xs">
                Placeholders: <code>{'{url}'}</code>, <code>{'{outputDir}'}</code>,{' '}
                <code>{'{artist}'}</code>, <code>{'{title}'}</code>, <code>{'{safeName}'}</code>.
                <button
                  type="button"
                  className="link-inline"
                  onClick={() => setSourcingCommandTemplate(DEFAULT_YTDLP_TEMPLATE)}
                >
                  Reset to yt-dlp template
                </button>
              </span>
            </label>
          </div>
        </div>

        <div className="row-end">
          <button type="submit" className="btn btn-primary">
            <Save size={16} /> Save Settings
          </button>
        </div>
      </form>
    </div>
  );
};

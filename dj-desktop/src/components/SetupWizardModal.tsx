import React, { useState } from 'react';
import {
  FolderOpen,
  KeyRound,
  MonitorPlay,
  CheckCircle2,
  Sparkles,
  ArrowRight,
  Loader2,
  Palette,
} from 'lucide-react';
import type { DjSettings } from '../types';

interface SetupWizardModalProps {
  settings: DjSettings;
  cloudConnected: boolean;
  trackCount: number;
  onAddFolderAndScan: () => Promise<void>;
  onSavePasskey: (key: string) => Promise<void>;
  onTestVdj: (url: string) => Promise<string>;
  onInstallVdjSkin: () => Promise<void>;
  onComplete: () => Promise<void>;
}

export const SetupWizardModal: React.FC<SetupWizardModalProps> = ({
  settings,
  cloudConnected,
  trackCount,
  onAddFolderAndScan,
  onSavePasskey,
  onTestVdj,
  onInstallVdjSkin,
  onComplete,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [passkey, setPasskey] = useState('');
  const [vdjUrl, setVdjUrl] = useState(settings.vdjNetworkUrl || 'http://127.0.0.1:8085');
  const [vdjMsg, setVdjMsg] = useState('');
  const [busy, setBusy] = useState(false);

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(3, 6, 16, 0.86)',
        backdropFilter: 'blur(12px)',
        display: 'grid',
        placeItems: 'center',
        padding: 20,
      }}
    >
      <div
        className="panel stack-md"
        style={{
          maxWidth: 540,
          width: '100%',
          border: '1.5px solid rgba(236, 201, 104, 0.45)',
          boxShadow: '0 28px 80px rgba(0,0,0,0.8)',
          padding: 26,
        }}
      >
        <div className="row-between">
          <div className="label-inline">
            <img src="./curzaoke-pick.png" alt="" style={{ width: 34, height: 34 }} />
            <div>
              <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Welcome to Curzaoke Collection!</h2>
              <div className="muted-xs">Quick 3-step gig laptop setup — takes under 60 seconds</div>
            </div>
          </div>
          <span className="pill pill-amber">Step {step} of 3</span>
        </div>

        <div style={{ display: 'flex', gap: 6 }}>
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              style={{
                flex: 1,
                height: 4,
                borderRadius: 999,
                background:
                  n <= step ? 'linear-gradient(90deg, #38bdf8, #ecc968)' : 'rgba(255,255,255,0.1)',
              }}
            />
          ))}
        </div>

        {step === 1 ? (
          <div className="stack-md">
            <div className="label-inline">
              <FolderOpen size={18} className="text-accent" />
              <strong>Step 1: Add Your Karaoke Songs Folder</strong>
            </div>
            <p className="muted-sm" style={{ margin: 0 }}>
              Pick the folder (or external hard drive) where your karaoke MP4 / MP3+CDG / ZIP tracks
              live. Curzaoke automatically cleans filenames, groups duplicates, and syncs them to
              your live guest songbook!
            </p>
            <div className="control-card">
              <div>
                <strong>
                  {settings.libraryFolders.length > 0
                    ? `${settings.libraryFolders.length} folder(s) linked • ${trackCount.toLocaleString()} songs`
                    : 'No karaoke folder selected yet'}
                </strong>
                <div className="muted-xs">
                  {settings.libraryFolders[0] || 'Click Browse to select your karaoke drive/folder'}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onAddFolderAndScan();
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {busy ? <Loader2 size={14} className="spin" /> : <FolderOpen size={14} />}
                {busy ? 'Scanning…' : 'Pick & Scan Folder'}
              </button>
            </div>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="stack-md">
            <div className="label-inline">
              <KeyRound size={18} className="text-accent" />
              <strong>Step 2: Connect Your Curzaoke DJ Passkey</strong>
            </div>
            <p className="muted-sm" style={{ margin: 0 }}>
              Paste your private Curzaoke DJ Passkey once—it saves encrypted on this PC and links
              your booth live to <code>curzaoke.github.io</code>.
            </p>
            {settings.hasDjAdminKey || cloudConnected ? (
              <div className="alert alert-green">
                <CheckCircle2 size={15} /> DJ Passkey saved &amp; Booth ready!
              </div>
            ) : null}
            <div className="inline-form">
              <input
                type="password"
                value={passkey}
                onChange={(e) => setPasskey(e.target.value)}
                placeholder={
                  settings.hasDjAdminKey
                    ? '•••••••• (Already saved — leave blank to keep)'
                    : 'Paste your Curzaoke DJ Passkey'
                }
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={busy || !passkey.trim()}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onSavePasskey(passkey.trim());
                    setPasskey('');
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Save Key
              </button>
            </div>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="stack-md">
            <div className="label-inline">
              <MonitorPlay size={18} className="text-cyan" />
              <strong>Step 3: Connect VirtualDJ &amp; Install Curzaoke Pro Skin</strong>
            </div>
            <p className="muted-sm" style={{ margin: 0 }}>
              Connect VirtualDJ&apos;s Network Control plugin for 1-click Karaoke sending &amp;
              hands-free Deck Auto-Call, and optionally install the bespoke{' '}
              <strong>Curzaoke Pro</strong> skin directly into VirtualDJ!
            </p>
            <div className="inline-form">
              <input
                type="url"
                value={vdjUrl}
                onChange={(e) => setVdjUrl(e.target.value)}
                placeholder="http://127.0.0.1:8085"
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const res = await onTestVdj(vdjUrl);
                    setVdjMsg(res);
                  } catch (err) {
                    setVdjMsg(
                      `Not connected: ${err instanceof Error ? err.message : 'Check VDJ Network Control'}`
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Test VDJ
              </button>
            </div>
            {vdjMsg ? <div className="muted-xs">{vdjMsg}</div> : null}

            <div className="control-card">
              <div>
                <div className="label-inline">
                  <Palette size={15} className="text-accent" />
                  <strong>Curzaoke • Pro Skin + Zero-Blink VideoSkin</strong>
                </div>
                <div className="muted-xs">
                  1-click installs both the Midnight Navy &amp; Gold Pro skin AND the zero-blink
                  Karaoke VideoSkin straight into VirtualDJ!
                </div>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onInstallVdjSkin();
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Install Both
              </button>
            </div>
          </div>
        ) : null}

        <div className="row-between" style={{ marginTop: 6 }}>
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={onComplete}
          >
            Skip for now
          </button>
          <div className="btn-row" style={{ gap: 8 }}>
            {step > 1 ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
              >
                Back
              </button>
            ) : null}
            {step < 3 ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
              >
                Next <ArrowRight size={14} />
              </button>
            ) : (
              <button type="button" className="btn btn-primary btn-sm" onClick={onComplete}>
                <Sparkles size={14} /> Ready to Gig!
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

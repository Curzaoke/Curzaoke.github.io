import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, Download, Printer, Radio, Lock, Wifi } from 'lucide-react';
import type { GigPublicDoc } from '@karaoke-desk/shared';
import type { DjSettings } from '../types';

interface QrPageProps {
  settings: DjSettings;
  gig: GigPublicDoc | null;
  currentPin: string;
  isConnected: boolean;
  onUpdateGigControls: (updates: {
    acceptingRequests?: boolean;
    pinRequired?: boolean;
    pin?: string;
    venueName?: string;
    relayOnline?: boolean;
  }) => Promise<void>;
  onNotify: (msg: string) => void;
}

export const QrPage: React.FC<QrPageProps> = ({
  settings,
  gig,
  currentPin,
  isConnected,
  onUpdateGigControls,
  onNotify,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [venueName, setVenueName] = useState(gig?.venueName ?? settings.venueName);
  const [pinInput, setPinInput] = useState(currentPin);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setVenueName(gig?.venueName ?? settings.venueName);
  }, [gig?.venueName, settings.venueName]);

  useEffect(() => {
    setPinInput(currentPin);
  }, [currentPin]);

  const guestUrl = (() => {
    const base = (settings.guestPublicUrl || settings.cloudAppUrl).trim().replace(/\/+$/, '');
    if (!base) return '';
    if (!settings.gigId || settings.gigId === 'main') return base;
    const sep = base.includes('?') ? '&' : '?';
    return `${base}${sep}gig=${encodeURIComponent(settings.gigId)}`;
  })();

  useEffect(() => {
    if (!guestUrl) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(guestUrl, {
      width: 420,
      margin: 2,
      color: { dark: '#0b0d14', light: '#ffffff' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [guestUrl]);

  const handleDownloadPng = () => {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `karaoke-qr-${settings.gigId || 'main'}.png`;
    a.click();
  };

  const handlePrintCard = () => {
    if (!qrDataUrl) return;
    const win = window.open('', '_blank', 'width=640,height=860');
    if (!win) return;
    const pinBlock =
      gig?.pinRequired && pinInput
        ? `<div style="margin-top:16px;font-size:24px;font-weight:800;letter-spacing:4px;color:#b88b1e;">GIG PIN: ${pinInput}</div>`
        : '';
    const logoUrl = new URL('./curzaoke-gold.jpg', window.location.href).href;
    win.document.write(`
      <!doctype html>
      <html>
        <head><title>${settings.djName} — Karaoke QR Table Card</title></head>
        <body style="font-family:system-ui,sans-serif;text-align:center;padding:36px;background:#080c18;color:#f7f8fc;">
          <img src="${logoUrl}" style="width:150px;height:150px;border-radius:24px;border:3px solid #d4af37;margin-bottom:14px;" />
          <h1 style="font-size:38px;margin:0 0 4px;color:#e5c158;">${settings.djName}</h1>
          <div style="font-size:18px;font-style:italic;color:#cbd5e1;margin-bottom:20px;">everybody&apos;s a star</div>
          <p style="font-size:18px;color:#e2e8f0;margin:0 0 24px;">Scan to browse the Curzaoke Collection &amp; request your song!</p>
          <div style="display:inline-block;background:#fff;padding:18px;border-radius:20px;border:4px solid #d4af37;">
            <img src="${qrDataUrl}" style="width:280px;height:280px;display:block;" />
          </div>
          ${pinBlock}
          <p style="margin-top:20px;font-size:15px;color:#9aa7c4;">${guestUrl}</p>
          <script>window.onload = () => window.print();</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  return (
    <div className="page-stack">
      <div className="page-header">
        <div>
          <h1>QR Code &amp; Live Gig Controls</h1>
          <p className="muted-sm">
            Print this permanent QR code for tables/flyers or show it on a screen, and control live
            requests for tonight&apos;s gig.
          </p>
        </div>
      </div>

      <div className="two-col">
        <div className="panel qr-panel">
          <h3>Guest Songbook QR Code</h3>
          {qrDataUrl ? (
            <>
              <div className="qr-frame">
                <img src={qrDataUrl} alt="Guest songbook QR code" />
              </div>
              <div className="mono-path" style={{ textAlign: 'center', marginBottom: 12 }}>
                {guestUrl}
              </div>
              <div className="btn-row wrap" style={{ justifyContent: 'center' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={async () => {
                    await window.karaokeApi.copyText(guestUrl);
                    onNotify('Copied guest URL to clipboard.');
                  }}
                >
                  <Copy size={14} /> Copy URL
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={handleDownloadPng}>
                  <Download size={14} /> Download PNG
                </button>
                <button type="button" className="btn btn-primary btn-sm" onClick={handlePrintCard}>
                  <Printer size={14} /> Print Table Card
                </button>
              </div>
            </>
          ) : (
            <div className="empty-mini">
              Set your <strong>Cloudflare Guest App URL</strong> in Settings to generate your
              permanent QR code.
            </div>
          )}
        </div>

        <div className="panel stack-md">
          <h3>Tonight&apos;s Gig Controls</h3>

          {!isConnected ? (
            <div className="alert alert-amber">
              Enter your <strong>Cloudflare App URL &amp; DJ Passkey</strong> in{' '}
              <strong>Settings</strong> to sync live Gig Controls.
            </div>
          ) : null}

          <div className="control-card">
            <div>
              <div className="label-inline">
                <Radio size={16} className={gig?.acceptingRequests ? 'text-green' : 'text-red'} />
                <strong>Accepting Guest Requests</strong>
              </div>
              <div className="muted-xs">Turn off at last call to stop new requests coming in.</div>
            </div>
            <button
              type="button"
              className={`btn btn-sm ${gig?.acceptingRequests ? 'btn-primary' : 'btn-secondary'}`}
              disabled={!isConnected || saving}
              onClick={async () => {
                setSaving(true);
                try {
                  await onUpdateGigControls({ acceptingRequests: !gig?.acceptingRequests });
                } finally {
                  setSaving(false);
                }
              }}
            >
              {gig?.acceptingRequests ? 'OPEN' : 'PAUSED'}
            </button>
          </div>

          <div className="control-card">
            <div>
              <div className="label-inline">
                <Wifi size={16} className={gig?.relayOnline ? 'text-green' : 'muted-icon'} />
                <strong>Guest YouTube Search Relay</strong>
              </div>
              <div className="muted-xs">
                Lets guests search YouTube karaoke tracks inside the web app via your laptop (no API
                key).
              </div>
            </div>
            <button
              type="button"
              className={`btn btn-sm ${gig?.relayOnline ? 'btn-primary' : 'btn-secondary'}`}
              disabled={!isConnected || saving}
              onClick={async () => {
                setSaving(true);
                try {
                  await onUpdateGigControls({ relayOnline: !gig?.relayOnline });
                } finally {
                  setSaving(false);
                }
              }}
            >
              {gig?.relayOnline ? 'ONLINE' : 'OFF'}
            </button>
          </div>

          <div className="control-card-col">
            <div className="row-between">
              <div>
                <div className="label-inline">
                  <Lock size={15} className="text-amber" />
                  <strong>Require Gig PIN</strong>
                </div>
                <div className="muted-xs">
                  Stops people outside the venue from submitting requests.
                </div>
              </div>
              <button
                type="button"
                className={`btn btn-sm ${gig?.pinRequired ? 'btn-primary' : 'btn-secondary'}`}
                disabled={!isConnected || saving}
                onClick={async () => {
                  setSaving(true);
                  try {
                    const nextPin = pinInput.trim() || '1234';
                    setPinInput(nextPin);
                    await onUpdateGigControls({
                      pinRequired: !gig?.pinRequired,
                      pin: nextPin,
                    });
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                {gig?.pinRequired ? 'PIN ON' : 'PIN OFF'}
              </button>
            </div>

            <div className="inline-form" style={{ marginTop: 10 }}>
              <input
                type="text"
                placeholder="4-digit PIN (e.g. 4829)"
                value={pinInput}
                maxLength={12}
                onChange={(e) => setPinInput(e.target.value)}
                disabled={!isConnected}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={!isConnected || saving}
                onClick={async () => {
                  setSaving(true);
                  try {
                    await onUpdateGigControls({ pin: pinInput.trim() });
                    onNotify('Updated Gig PIN.');
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                Save PIN
              </button>
            </div>
          </div>

          <div className="field">
            <span>Tonight&apos;s Venue Name (Shown on Guest Web App)</span>
            <div className="inline-form">
              <input
                type="text"
                placeholder="e.g. The Red Lion — Friday Karaoke"
                value={venueName}
                onChange={(e) => setVenueName(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  try {
                    await onUpdateGigControls({ venueName: venueName.trim() });
                    onNotify('Updated venue name.');
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                Save
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

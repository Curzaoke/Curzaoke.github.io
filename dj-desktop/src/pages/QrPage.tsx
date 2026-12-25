import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Copy,
  Download,
  Printer,
  Radio,
  Lock,
  Wifi,
  Tv,
  ImageDown,
  Dices,
  CheckCircle2,
  Clock,
  Sparkles,
} from 'lucide-react';
import type { GigPublicDoc } from '@karaoke-desk/shared';
import type { DjSettings, VdjBannerFont, VdjOverlayTheme } from '../types';

interface QrPageProps {
  settings: DjSettings;
  gig: GigPublicDoc | null;
  currentPin: string;
  upNextLabel: string;
  isConnected: boolean;
  onSaveSettings: (partial: Partial<DjSettings>) => Promise<void>;
  onUpdateGigControls: (updates: {
    acceptingRequests?: boolean;
    pinRequired?: boolean;
    pin?: string;
    venueName?: string;
    relayOnline?: boolean;
    lastCallMinutes?: number | null;
    lastCallMessage?: string;
  }) => Promise<void>;
  onResetGig: (closeRequests: boolean) => Promise<void>;
  onNotify: (msg: string) => void;
}

export const QrPage: React.FC<QrPageProps> = ({
  settings,
  gig,
  currentPin,
  upNextLabel,
  isConnected,
  onSaveSettings,
  onUpdateGigControls,
  onResetGig,
  onNotify,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [venueName, setVenueName] = useState(gig?.venueName ?? settings.venueName);
  const [pinInput, setPinInput] = useState(currentPin || '4829');
  const [saving, setSaving] = useState(false);
  const [tvOpen, setTvOpen] = useState(false);
  const [vdjQrVisible, setVdjQrVisible] = useState(false);
  const [togglingVdjQr, setTogglingVdjQr] = useState(false);
  const [lastVdjQrPath, setLastVdjQrPath] = useState('');
  const [exportingVdj, setExportingVdj] = useState(false);
  const [overlayTheme, setOverlayTheme] = useState<VdjOverlayTheme>('midnight-gold');
  const [overlayHeadline, setOverlayHeadline] = useState('SCAN TO REQUEST');
  const [overlayTagline, setOverlayTagline] = useState("everybody's a star");
  const [vdjTextBanner, setVdjTextBanner] = useState('');
  const [vdjTextFont, setVdjTextFont] = useState<VdjBannerFont>('modern-bold');
  const [sendingVdjText, setSendingVdjText] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const activeLastCallEndsAt =
    gig?.lastCallEndsAt && gig.lastCallEndsAt > nowMs ? gig.lastCallEndsAt : null;

  useEffect(() => {
    if (!gig?.lastCallEndsAt) return;
    const iv = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(iv);
  }, [gig?.lastCallEndsAt]);

  const formatCountdown = (msLeft: number) => {
    const totalSec = Math.max(0, Math.floor(msLeft / 1000));
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  useEffect(() => {
    setVenueName(gig?.venueName ?? settings.venueName);
  }, [gig?.venueName, settings.venueName]);

  useEffect(() => {
    if (currentPin) setPinInput(currentPin);
  }, [currentPin]);

  const baseGuestUrl = (settings.guestPublicUrl || settings.cloudAppUrl)
    .trim()
    .replace(/\/+$/, '');

  const activePin = (currentPin || pinInput).trim();
  const embedPin = Boolean(settings.includePinInQr && gig?.pinRequired && activePin);

  const qrTargetUrl = (() => {
    if (!baseGuestUrl) return '';
    const params = new URLSearchParams();
    if (settings.gigId && settings.gigId !== 'main') {
      params.set('gig', settings.gigId);
    }
    if (embedPin) {
      params.set('pin', activePin);
    }
    const qs = params.toString();
    return qs ? `${baseGuestUrl}?${qs}` : baseGuestUrl;
  })();

  useEffect(() => {
    if (!qrTargetUrl) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(qrTargetUrl, {
      width: 480,
      margin: 2,
      color: { dark: '#050814', light: '#ffffff' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [qrTargetUrl]);

  // Keep live 2nd-screen TV overlay refreshed when QR, PIN, or Up Next changes
  useEffect(() => {
    if (!tvOpen || !qrDataUrl) return;
    window.karaokeApi
      .toggleTvOverlay({
        open: true,
        djName: settings.djName,
        guestUrlDisplay: baseGuestUrl,
        qrDataUrl,
        pin: activePin,
        pinRequired: Boolean(gig?.pinRequired),
        upNext: upNextLabel,
      })
      .catch(() => {});
  }, [tvOpen, qrDataUrl, activePin, gig?.pinRequired, upNextLabel, settings.djName, baseGuestUrl]);

  const generateRandomPin = () => {
    const code = String(Math.floor(1000 + Math.random() * 9000));
    setPinInput(code);
    return code;
  };

  const handleTogglePinGate = async () => {
    setSaving(true);
    try {
      const nextRequired = !gig?.pinRequired;
      const pinToUse = pinInput.trim() || generateRandomPin();
      setPinInput(pinToUse);
      await onUpdateGigControls({
        pinRequired: nextRequired,
        pin: pinToUse,
      });
      onNotify(
        nextRequired
          ? `Venue PIN Gate ENABLED (PIN: ${pinToUse}). QR code updated!`
          : 'Venue PIN Gate turned OFF (open access).'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update PIN.');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePinAndActivate = async () => {
    const clean = pinInput.trim();
    if (!clean) {
      onNotify('Enter a PIN (e.g. 4829) or click Random.');
      return;
    }
    setSaving(true);
    try {
      await onUpdateGigControls({ pin: clean, pinRequired: true });
      onNotify(`Saved & activated Venue PIN: ${clean}. QR code now matches!`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save PIN.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleTvOverlay = async () => {
    if (!qrDataUrl) return;
    const res = await window.karaokeApi.toggleTvOverlay({
      open: !tvOpen,
      djName: settings.djName,
      guestUrlDisplay: baseGuestUrl,
      qrDataUrl,
      pin: activePin,
      pinRequired: Boolean(gig?.pinRequired),
      upNext: upNextLabel,
    });
    setTvOpen(res.open);
    if (res.open) {
      onNotify(
        res.onSecondaryDisplay
          ? 'Live QR Overlay opened on your 2nd Screen (TV/Projector)! Drag it to any corner.'
          : 'Live QR Overlay opened (no 2nd display detected—drag it onto your karaoke screen).'
      );
    }
  };

  const handleToggleVdjQrLogo = async () => {
    if (!qrDataUrl) return;
    setTogglingVdjQr(true);
    try {
      const nextEnabled = !vdjQrVisible;
      const res = await window.karaokeApi.setVdjStageOverlay({
        showQr: nextEnabled,
        bannerText: vdjTextBanner.trim(),
        djName: settings.djName,
        guestUrlDisplay: baseGuestUrl,
        qrDataUrl,
        pin: activePin,
        pinRequired: Boolean(gig?.pinRequired),
        theme: overlayTheme,
        fontStyle: vdjTextFont,
        headline: overlayHeadline,
        tagline: overlayTagline,
      });
      setVdjQrVisible(nextEnabled);
      if (res.overlayPath) setLastVdjQrPath(res.overlayPath);
      onNotify(
        nextEnabled
          ? 'QR Code turned ON inside VirtualDJ Video Screen!'
          : 'QR Code hidden on VirtualDJ Video Screen.'
      );
    } catch (err) {
      onNotify(
        err instanceof Error
          ? `Could not toggle VDJ QR (${err.message}). Make sure VirtualDJ Network Control is running.`
          : 'Connect VirtualDJ Network Control in Settings first.'
      );
    } finally {
      setTogglingVdjQr(false);
    }
  };

  const handleExportVdjOverlays = async () => {
    if (!qrDataUrl) return;
    setExportingVdj(true);
    try {
      const res = await window.karaokeApi.exportVdjQrOverlays({
        djName: settings.djName,
        guestUrlDisplay: baseGuestUrl,
        qrDataUrl,
        pin: activePin,
        pinRequired: Boolean(gig?.pinRequired),
        theme: overlayTheme,
        headline: overlayHeadline,
        tagline: overlayTagline,
        upNext: upNextLabel,
      });
      onNotify(
        'Exported Curzaoke-QR-Corner.png & Curzaoke-QR-Screen-1080p.png into Documents\\VirtualDJ\\Curzaoke Overlay!'
      );
      await window.karaokeApi.revealFile(res.cornerPath);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExportingVdj(false);
    }
  };

  const handleDownloadPng = () => {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `curzaoke-qr-${embedPin ? activePin : 'open'}.png`;
    a.click();
  };

  const handlePrintCard = () => {
    if (!qrDataUrl) return;
    const win = window.open('', '_blank', 'width=640,height=860');
    if (!win) return;
    const pinBlock =
      gig?.pinRequired && activePin
        ? `<div style="margin-top:16px;font-size:26px;font-weight:900;letter-spacing:4px;color:#070a14;background:linear-gradient(135deg,#f3dc85,#c69523);display:inline-block;padding:6px 24px;border-radius:999px;">VENUE PIN: ${activePin}</div>`
        : '';
    const logoUrl = new URL('./curzaoke-gold.jpg', window.location.href).href;
    win.document.write(`
      <!doctype html>
      <html>
        <head><title>${settings.djName} — Karaoke QR Table Card</title></head>
        <body style="font-family:system-ui,sans-serif;text-align:center;padding:36px;background:#050814;color:#f8fafc;">
          <img src="${logoUrl}" style="width:148px;height:148px;border-radius:24px;border:3px solid #d4af37;margin-bottom:14px;" />
          <h1 style="font-size:38px;margin:0 0 4px;color:#e5c158;">${settings.djName}</h1>
          <div style="font-size:18px;font-style:italic;color:#cbd5e1;margin-bottom:18px;">everybody&apos;s a star</div>
          <p style="font-size:18px;color:#e2e8f0;margin:0 0 22px;">Scan to browse the Curzaoke Collection &amp; request your song!</p>
          <div style="display:inline-block;background:#fff;padding:18px;border-radius:20px;border:4px solid #d4af37;">
            <img src="${qrDataUrl}" style="width:280px;height:280px;display:block;" />
          </div>
          <div>${pinBlock}</div>
          <p style="margin-top:18px;font-size:15px;color:#94a3c4;">${baseGuestUrl}</p>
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
          <h1>QR Code, Venue PIN &amp; Karaoke Screen Overlay</h1>
          <p className="muted-sm">
            Display the live QR code (with tonight&apos;s PIN built in!) directly on your VirtualDJ
            video screen or 2nd TV display.
          </p>
        </div>
      </div>

      <div className="two-col">
        <div className="panel qr-panel">
          <div className="row-between" style={{ width: '100%', marginBottom: 8 }}>
            <h3 style={{ margin: 0 }}>Live Venue QR Code</h3>
            {embedPin ? (
              <span className="pill pill-green">
                <CheckCircle2 size={12} /> PIN {activePin} Embedded
              </span>
            ) : (
              <span className="pill pill-muted">Standard Link</span>
            )}
          </div>

          {qrDataUrl ? (
            <>
              <div className="qr-frame">
                <img src={qrDataUrl} alt="Guest songbook QR code" />
              </div>
              <div className="mono-path" style={{ textAlign: 'center', marginBottom: 12 }}>
                {qrTargetUrl}
              </div>

              <div className="btn-row wrap" style={{ justifyContent: 'center', marginBottom: 12 }}>
                <button
                  type="button"
                  className={`btn btn-sm ${vdjQrVisible ? 'btn-danger' : 'btn-primary'}`}
                  disabled={togglingVdjQr}
                  onClick={handleToggleVdjQrLogo}
                  title="Renders your themed QR PNG and turns VirtualDJ's Video Logo overlay ON/OFF in 1 click"
                >
                  <Sparkles size={15} />
                  {togglingVdjQr
                    ? 'Updating VDJ…'
                    : vdjQrVisible
                      ? 'Hide QR on VDJ Screen'
                      : 'Show QR on VDJ Screen'}
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${tvOpen ? 'btn-danger' : 'btn-secondary'}`}
                  onClick={handleToggleTvOverlay}
                >
                  <Tv size={15} />
                  {tvOpen ? 'Hide 2nd Screen TV Overlay' : 'Float QR on 2nd Screen'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={exportingVdj}
                  onClick={handleExportVdjOverlays}
                  title="Saves Curzaoke-QR-Corner.png (for VirtualDJ Video Logo) & 1080p Slideshow PNG"
                >
                  <ImageDown size={15} />
                  {exportingVdj ? 'Exporting…' : 'Export PNGs'}
                </button>
              </div>

              <div className="btn-row wrap" style={{ justifyContent: 'center' }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  onClick={async () => {
                    await window.karaokeApi.copyText(qrTargetUrl);
                    onNotify('Copied guest link to clipboard.');
                  }}
                >
                  <Copy size={13} /> Copy Link
                </button>
                <button type="button" className="btn btn-ghost btn-xs" onClick={handleDownloadPng}>
                  <Download size={13} /> Save QR PNG
                </button>
                <button type="button" className="btn btn-ghost btn-xs" onClick={handlePrintCard}>
                  <Printer size={13} /> Print Table Card
                </button>
              </div>

              {lastVdjQrPath ? (
                <div className="muted-xs" style={{ marginTop: 10, textAlign: 'center', lineHeight: 1.5 }}>
                  <strong>QR Image Saved:</strong> <code>{lastVdjQrPath}</code>{' '}
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs"
                    style={{ marginLeft: 4 }}
                    onClick={async () => {
                      await window.karaokeApi.copyText(lastVdjQrPath);
                      onNotify('Copied QR overlay image path!');
                    }}
                  >
                    Copy Path
                  </button>
                  <br />
                  <em>
                    First time only: if VirtualDJ shows its default logo, paste this path once into
                    VDJ Settings → Options → <code>videoLogoImage</code>, then 1-click Show/Hide
                    works forever!
                  </em>
                </div>
              ) : (
                <div className="muted-xs" style={{ marginTop: 12, textAlign: 'center', lineHeight: 1.5 }}>
                  <strong>1-Click VDJ QR:</strong> Click <strong>Show QR on VDJ Screen</strong>{' '}
                  above to push your themed QR badge straight to VirtualDJ&apos;s Video Logo layer.
                </div>
              )}

              <div className="control-card-col" style={{ width: '100%', marginTop: 14 }}>
                <div className="label-inline" style={{ marginBottom: 6 }}>
                  <Sparkles size={14} className="text-accent" />
                  <strong>Customize VirtualDJ Video Overlay</strong>
                </div>
                <div className="preset-chips" style={{ marginBottom: 8 }}>
                  {(
                    [
                      { id: 'midnight-gold', label: 'Midnight Gold' },
                      { id: 'neon-sapphire', label: 'Neon Sapphire' },
                      { id: 'ruby-stage', label: 'Ruby Stage' },
                      { id: 'minimal-dark', label: 'Minimal Dark' },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={`chip-btn ${overlayTheme === t.id ? 'chip-btn-active' : ''}`}
                      onClick={() => setOverlayTheme(t.id)}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <div className="inline-form" style={{ marginBottom: 8 }}>
                  <input
                    type="text"
                    value={overlayHeadline}
                    onChange={(e) => setOverlayHeadline(e.target.value)}
                    placeholder="Headline (e.g. SCAN TO REQUEST)"
                    maxLength={40}
                  />
                  <input
                    type="text"
                    value={overlayTagline}
                    onChange={(e) => setOverlayTagline(e.target.value)}
                    placeholder="Tagline (e.g. everybody's a star)"
                    maxLength={50}
                  />
                </div>
                <div className="inline-form" style={{ marginBottom: 8 }}>
                  <input
                    type="text"
                    value={vdjTextBanner}
                    onChange={(e) => setVdjTextBanner(e.target.value)}
                    placeholder="Bottom-screen banner (e.g. Up Next: Sarah!)"
                    maxLength={100}
                  />
                  <select
                    value={vdjTextFont}
                    onChange={(e) => setVdjTextFont(e.target.value as VdjBannerFont)}
                    aria-label="VDJ Banner Font"
                    style={{ maxWidth: 145 }}
                  >
                    <option value="modern-bold">Modern Bold</option>
                    <option value="curzaoke-script">Curzaoke Script</option>
                    <option value="clean-sans">Clean Sans</option>
                    <option value="classic-serif">Classic Serif</option>
                  </select>
                </div>
                <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <span className="muted-xs">
                    Sleek bottom-of-screen lower-third (never covers lyrics!)
                  </span>
                  <div className="btn-row" style={{ gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-xs"
                      disabled={sendingVdjText || !vdjTextBanner.trim()}
                      onClick={async () => {
                        setSendingVdjText(true);
                        try {
                          const res = await window.karaokeApi.setVdjStageOverlay({
                            showQr: vdjQrVisible,
                            bannerText: vdjTextBanner.trim(),
                            theme: overlayTheme,
                            fontStyle: vdjTextFont,
                            djName: settings.djName,
                            guestUrlDisplay: baseGuestUrl,
                            qrDataUrl,
                            pin: activePin,
                            pinRequired: Boolean(gig?.pinRequired),
                            headline: overlayHeadline,
                            tagline: overlayTagline,
                          });
                          if (res.overlayPath) setLastVdjQrPath(res.overlayPath);
                          onNotify(
                            `📺 Shown "${vdjTextBanner.trim()}" on VirtualDJ bottom banner!`
                          );
                        } catch (err) {
                          onNotify(
                            err instanceof Error
                              ? `VDJ Network Control not connected (${err.message})`
                              : 'Connect Network Control in VDJ Extensions first.'
                          );
                        } finally {
                          setSendingVdjText(false);
                        }
                      }}
                    >
                      Send to VDJ Screen
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      disabled={sendingVdjText}
                      onClick={async () => {
                        setSendingVdjText(true);
                        try {
                          setVdjTextBanner('');
                          await window.karaokeApi.setVdjStageOverlay({
                            showQr: vdjQrVisible,
                            bannerText: '',
                            theme: overlayTheme,
                            fontStyle: vdjTextFont,
                            djName: settings.djName,
                            guestUrlDisplay: baseGuestUrl,
                            qrDataUrl,
                            pin: activePin,
                            pinRequired: Boolean(gig?.pinRequired),
                            headline: overlayHeadline,
                            tagline: overlayTagline,
                          });
                          onNotify('Cleared VirtualDJ bottom banner.');
                        } catch {
                          // ignore
                        } finally {
                          setSendingVdjText(false);
                        }
                      }}
                    >
                      Clear
                    </button>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="empty-mini">
              Set your <strong>Guest Public URL</strong> in Settings to generate your QR code.
            </div>
          )}
        </div>

        <div className="panel stack-md">
          <h3>Tonight&apos;s Gig &amp; PIN Gate Controls</h3>

          {!isConnected ? (
            <div className="alert alert-amber">
              Enter your <strong>DJ Passkey</strong> in <strong>Settings</strong> first so changes
              sync live to <code>{baseGuestUrl || 'your web app'}</code>.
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

          <div className="control-card-col">
            <div className="row-between">
              <div>
                <div className="label-inline">
                  <Clock size={15} className="text-amber" />
                  <strong>Last Orders / Last Call Alert</strong>
                </div>
                <div className="muted-xs">
                  {activeLastCallEndsAt
                    ? `Live countdown on all guest phones — auto-pauses requests in ${formatCountdown(
                        activeLastCallEndsAt - nowMs
                      )}!`
                    : 'Broadcast a push alert & countdown timer to the pub before automatically closing requests.'}
                </div>
              </div>
              {activeLastCallEndsAt ? (
                <span className="pill pill-amber">
                  ⏰ {formatCountdown(activeLastCallEndsAt - nowMs)} left
                </span>
              ) : null}
            </div>
            <div className="btn-row wrap" style={{ marginTop: 10 }}>
              {[15, 30, 45].map((mins) => (
                <button
                  key={mins}
                  type="button"
                  className="btn btn-secondary btn-xs"
                  disabled={!isConnected || saving}
                  onClick={async () => {
                    setSaving(true);
                    try {
                      await onUpdateGigControls({ lastCallMinutes: mins });
                    } finally {
                      setSaving(false);
                    }
                  }}
                >
                  ⏰ Last {mins} Mins
                </button>
              ))}
              {activeLastCallEndsAt ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-xs text-red"
                  disabled={!isConnected || saving}
                  onClick={async () => {
                    setSaving(true);
                    try {
                      await onUpdateGigControls({ lastCallMinutes: null });
                    } finally {
                      setSaving(false);
                    }
                  }}
                >
                  Cancel Last Call
                </button>
              ) : null}
            </div>
          </div>

          <div className="control-card">
            <div>
              <div className="label-inline">
                <Wifi size={16} className={gig?.relayOnline ? 'text-green' : 'muted-icon'} />
                <strong>Guest YouTube Search &amp; Preview Relay</strong>
              </div>
              <div className="muted-xs">
                Lets guests search &amp; preview YouTube karaoke tracks inside the web app.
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
                  <strong>Venue PIN Gate (Required to Open App)</strong>
                </div>
                <div className="muted-xs">
                  Locks the web app behind tonight&apos;s PIN so only people at the venue can open
                  it.
                </div>
              </div>
              <button
                type="button"
                className={`btn btn-sm ${gig?.pinRequired ? 'btn-primary' : 'btn-secondary'}`}
                disabled={!isConnected || saving}
                onClick={handleTogglePinGate}
              >
                {gig?.pinRequired ? `PIN ON (${activePin})` : 'PIN OFF'}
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
                title="Generate random 4-digit PIN"
                onClick={generateRandomPin}
                disabled={!isConnected}
              >
                <Dices size={14} />
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={!isConnected || saving}
                onClick={handleSavePinAndActivate}
              >
                Activate PIN
              </button>
            </div>

            <label className="checkbox-row" style={{ marginTop: 10 }}>
              <input
                type="checkbox"
                checked={settings.includePinInQr}
                onChange={(e) => onSaveSettings({ includePinInQr: e.target.checked })}
              />
              <span>Embed tonight&apos;s PIN inside the QR code (auto-unlocks when scanned!)</span>
            </label>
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

          <div className="control-card-col" style={{ borderColor: 'rgba(248, 113, 113, 0.28)' }}>
            <div className="row-between">
              <div>
                <div className="label-inline">
                  <Sparkles size={15} className="text-amber" />
                  <strong>End of Night Reset (Auto-Resets Daily at 12:00 PM)</strong>
                </div>
                <div className="muted-xs" style={{ marginTop: 3 }}>
                  Queue &amp; Tonight-Only bans automatically reset clean at <strong>12:00 PM noon</strong>{' '}
                  the next day (safe for late nights past midnight!). Or reset right now at closing
                  time — Perma-Bans stay active.
                </div>
              </div>
            </div>
            <div className="btn-row wrap" style={{ marginTop: 10 }}>
              {confirmReset ? (
                <>
                  <button
                    type="button"
                    className="btn btn-danger btn-xs"
                    disabled={!isConnected || resetting}
                    onClick={async () => {
                      setResetting(true);
                      try {
                        await onResetGig(true);
                        setConfirmReset(false);
                      } finally {
                        setResetting(false);
                      }
                    }}
                  >
                    {resetting ? 'Resetting…' : 'Confirm: Clear Queue & Close Show'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-xs"
                    disabled={!isConnected || resetting}
                    onClick={async () => {
                      setResetting(true);
                      try {
                        await onResetGig(false);
                        setConfirmReset(false);
                      } finally {
                        setResetting(false);
                      }
                    }}
                  >
                    Clear Queue Only (Stay Open)
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs"
                    onClick={() => setConfirmReset(false)}
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={!isConnected}
                  onClick={() => setConfirmReset(true)}
                >
                  🌙 End of Night / Reset Gig Now
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

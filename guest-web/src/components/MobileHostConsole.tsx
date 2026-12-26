import React, { useEffect, useMemo, useState } from 'react';
import {
  Inbox,
  ListMusic,
  Sliders,
  CheckCircle2,
  XCircle,
  BellRing,
  Zap,
  UserX,
  Disc3,
  QrCode,
  Tv,
  Radio,
  Lock,
  LogOut,
  Clock,
  Send,
  ShieldBan,
  Sparkles,
  Check,
  X,
} from 'lucide-react';
import type { GigPublicDoc, SongRequestDoc } from '@karaoke-desk/shared';
import { getApiBaseUrl } from '../lib/api';

interface MobileHostConsoleProps {
  gigId: string;
  onExitHostMode: () => void;
}

interface HostPollData {
  gig: GigPublicDoc;
  pin: string;
  requests: Array<SongRequestDoc & { id: string }>;
}

const HOST_KEY_STORAGE = 'curzaoke_mobile_host_key';

export const MobileHostConsole: React.FC<MobileHostConsoleProps> = ({
  gigId,
  onExitHostMode,
}) => {
  const [passkey, setPasskey] = useState(() => localStorage.getItem(HOST_KEY_STORAGE) || '');
  const [keyInput, setKeyInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [data, setData] = useState<HostPollData | null>(null);
  const [tab, setTab] = useState<'inbox' | 'queue' | 'controls'>('inbox');
  const [toast, setToast] = useState('');
  const [bannerText, setBannerText] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [fabOpen, setFabOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const apiBase = getApiBaseUrl();

  const flashToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 3200);
  };

  const hostFetch = async <T,>(path: string, init?: RequestInit): Promise<T> => {
    const sep = path.includes('?') ? '&' : '?';
    const url = `${apiBase}${path}${sep}gig=${encodeURIComponent(gigId)}`;
    const res = await fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${passkey}`,
        ...(init?.headers ?? {}),
      },
    });
    if (res.status === 401) {
      throw new Error('INVALID_KEY');
    }
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((json as { error?: string }).error || `Request failed (${res.status})`);
    }
    return json as T;
  };

  useEffect(() => {
    if (!passkey) return;
    let cancelled = false;

    const poll = async () => {
      try {
        const res = await hostFetch<HostPollData>('/api/dj/poll?peek=1');
        if (cancelled) return;
        setData(res);
        setAuthError('');
      } catch (err) {
        if (cancelled) return;
        if (err instanceof Error && err.message === 'INVALID_KEY') {
          localStorage.removeItem(HOST_KEY_STORAGE);
          setPasskey('');
          setData(null);
          setAuthError('Invalid DJ Passkey — please check and try again.');
        }
      }
    };

    poll();
    const iv = window.setInterval(poll, 2200);
    return () => {
      cancelled = true;
      window.clearInterval(iv);
    };
  }, [passkey, gigId]);

  const sendVdjCommand = async (action: string, extra?: { requestId?: string; text?: string }) => {
    await hostFetch('/api/dj/command', {
      method: 'POST',
      body: JSON.stringify({ action, ...extra }),
    });
  };

  const updateRequest = async (
    requestId: string,
    updates: Partial<Pick<SongRequestDoc, 'status' | 'djNote'>>
  ) => {
    setBusyId(requestId);
    try {
      await hostFetch(`/api/requests/${encodeURIComponent(requestId)}`, {
        method: 'PATCH',
        body: JSON.stringify(updates),
      });
      const fresh = await hostFetch<HostPollData>('/api/dj/poll?peek=1');
      setData(fresh);
    } finally {
      setBusyId(null);
    }
  };

  const pending = useMemo(
    () => (data?.requests ?? []).filter((r) => r.status === 'pending'),
    [data?.requests]
  );

  const activeQueue = useMemo(() => {
    const all = data?.requests ?? [];
    const playing = all.filter((r) => r.status === 'playing');
    const approved = all.filter((r) => r.status === 'approved');
    return [...playing, ...approved];
  }, [data?.requests]);

  if (!passkey) {
    return (
      <div className="pin-gate-shell">
        <div className="pin-gate-card">
          <div className="pin-logo-wrap">
            <img src="./curzaoke-pick.png" alt="Curzaoke" className="pin-logo" />
          </div>
          <h1 className="brand-title-lg" style={{ marginBottom: 4 }}>
            Curzaoke Host
          </h1>
          <p className="muted-text" style={{ marginBottom: 18 }}>
            Remote Booth Controller — control your laptop &amp; VirtualDJ from anywhere in the pub.
          </p>
          {authError ? (
            <div className="toast-banner" style={{ position: 'static', marginBottom: 12 }}>
              {authError}
            </div>
          ) : null}
          <form
            className="stack-md"
            onSubmit={(e) => {
              e.preventDefault();
              const clean = keyInput.trim();
              if (!clean) return;
              localStorage.setItem(HOST_KEY_STORAGE, clean);
              setPasskey(clean);
              setKeyInput('');
            }}
          >
            <input
              type="password"
              className="text-input"
              placeholder="Enter your Curzaoke DJ Passkey"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              autoFocus
            />
            <button type="submit" className="btn btn-primary btn-full">
              <Lock size={15} /> Unlock Host Remote
            </button>
          </form>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ marginTop: 14 }}
            onClick={onExitHostMode}
          >
            Back to Guest Songbook
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell" style={{ paddingBottom: 92 }}>
      <header className="hero-header" style={{ paddingBottom: 14 }}>
        <div className="hero-inner">
          <div className="row-between" style={{ width: '100%' }}>
            <div className="label-inline">
              <img src="./curzaoke-pick.png" alt="" style={{ width: 34, height: 34 }} />
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontWeight: 900, fontSize: '1.05rem', color: '#f5dc86' }}>
                  Curzaoke Host Remote
                </div>
                <div className="muted-text" style={{ fontSize: '0.72rem' }}>
                  {data?.gig?.relayOnline ? '🟢 Booth Laptop Online' : '🟠 Connecting to Booth…'}
                  {data?.gig?.pinRequired && data?.pin ? ` • PIN ${data.pin}` : ''}
                </div>
              </div>
            </div>
            <div className="btn-row" style={{ gap: 6 }}>
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={onExitHostMode}
                title="Switch to Guest Songbook view"
              >
                Guest View
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={() => {
                  localStorage.removeItem(HOST_KEY_STORAGE);
                  setPasskey('');
                  setData(null);
                }}
                title="Sign out of Host Remote"
              >
                <LogOut size={14} />
              </button>
            </div>
          </div>
        </div>
      </header>

      <nav className="tab-bar tab-bar-touch" aria-label="Host Controls">
        <button
          type="button"
          className={`tab-btn ${tab === 'inbox' ? 'active' : ''}`}
          onClick={() => setTab('inbox')}
        >
          <Inbox size={16} />
          <span>Inbox</span>
          {pending.length > 0 ? <span className="tab-badge">{pending.length}</span> : null}
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'queue' ? 'active' : ''}`}
          onClick={() => setTab('queue')}
        >
          <ListMusic size={16} />
          <span>Queue</span>
          {activeQueue.length > 0 ? <span className="tab-badge">{activeQueue.length}</span> : null}
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'controls' ? 'active' : ''}`}
          onClick={() => setTab('controls')}
        >
          <Sliders size={16} />
          <span>Stage</span>
        </button>
      </nav>

      <main className="main-content">
        {tab === 'inbox' ? (
          <div className="stack-md">
            {pending.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', padding: 32 }}>
                <Sparkles size={28} style={{ color: '#f5dc86', marginBottom: 8 }} />
                <div style={{ fontWeight: 800 }}>Inbox is Clear!</div>
                <p className="muted-text" style={{ marginTop: 4 }}>
                  New guest requests pop in here automatically.
                </p>
              </div>
            ) : (
              pending.map((req) => (
                <div key={req.id} className="card stack-sm">
                  <div className="row-between">
                    <span className={`pill ${req.inLibrary ? 'pill-green' : 'pill-amber'}`}>
                      {req.inLibrary ? 'In Library' : 'YouTube / New'}
                    </span>
                    {req.seekingDuet ? (
                      <span className="pill pill-cyan">
                        {req.duetPartnerName ? `🤝 w/ ${req.duetPartnerName}` : '🤝 Needs Duet'}
                      </span>
                    ) : null}
                  </div>
                  <div className="req-song-title">{req.songTitle}</div>
                  <div className="req-song-sub">
                    <span>{req.artist || 'Requested Track'}</span>
                    <span>• Singer: <strong>{req.singerName}</strong></span>
                  </div>
                  {req.notes ? (
                    <div className="muted-text" style={{ fontSize: '0.8rem' }}>
                      &ldquo;{req.notes}&rdquo;
                    </div>
                  ) : null}
                  <div className="btn-row" style={{ gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busyId === req.id}
                      onClick={async () => {
                        await updateRequest(req.id, { status: 'approved', djNote: '' });
                        await sendVdjCommand('send_to_vdj', { requestId: req.id }).catch(() => {});
                        flashToast(`✅ Approved & sent "${req.songTitle}" to VirtualDJ!`);
                      }}
                    >
                      <CheckCircle2 size={14} /> Approve → VDJ
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={busyId === req.id}
                      onClick={async () => {
                        await updateRequest(req.id, {
                          status: 'declined',
                          djNote: 'Not available tonight — please pick another!',
                        });
                        flashToast(`Declined "${req.songTitle}".`);
                      }}
                    >
                      <XCircle size={14} /> Decline
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      disabled={busyId === req.id}
                      onClick={async () => {
                        await hostFetch('/api/guests/block', {
                          method: 'POST',
                          body: JSON.stringify({
                            requestId: req.id,
                            permanent: false,
                            reason: 'Paused from Host Remote',
                          }),
                        });
                        flashToast(`🌙 Blocked ${req.singerName} for tonight.`);
                      }}
                    >
                      <ShieldBan size={13} /> Block
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        ) : null}

        {tab === 'queue' ? (
          <div className="stack-md">
            <button
              type="button"
              className="btn btn-primary btn-full"
              disabled={activeQueue.filter((r) => r.status === 'approved').length === 0}
              onClick={async () => {
                await sendVdjCommand('load_free_deck');
                flashToast('💿 Told VirtualDJ laptop to load next singer on Free Deck!');
              }}
            >
              <Disc3 size={16} /> Load Next Singer on Free Deck (VDJ)
            </button>

            {activeQueue.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', padding: 32 }}>
                <div style={{ fontWeight: 800 }}>No Singers in Queue Yet</div>
                <p className="muted-text" style={{ marginTop: 4 }}>
                  Approve requests from Inbox to see them here.
                </p>
              </div>
            ) : (
              activeQueue.map((req, i) => (
                <div
                  key={req.id}
                  className={`card stack-sm ${req.status === 'playing' ? 'card-playing' : ''}`}
                >
                  <div className="row-between">
                    <span className={`pill ${req.status === 'playing' ? 'pill-cyan' : 'pill-green'}`}>
                      {req.status === 'playing' ? '🎤 On Stage' : `#${i + 1} Ready`}
                    </span>
                    {req.djNote?.startsWith('ON_MY_WAY::') ? (
                      <span className="pill pill-green">🚶 On Their Way!</span>
                    ) : req.djNote?.startsWith('NEED_MIN::') ? (
                      <span className="pill pill-amber">⏰ Needs 1 Min</span>
                    ) : null}
                  </div>
                  <div className="req-song-title">{req.songTitle}</div>
                  <div className="req-song-sub">
                    <span>{req.artist || 'Karaoke'}</span>
                    <span>• <strong>{req.singerName}</strong></span>
                  </div>
                  <div className="btn-row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-xs"
                      onClick={async () => {
                        await sendVdjCommand('load_deck_1', { requestId: req.id });
                        flashToast(`💿 Loading "${req.songTitle}" on Deck A!`);
                      }}
                    >
                      <Disc3 size={12} /> Deck A
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-xs"
                      onClick={async () => {
                        await sendVdjCommand('load_deck_2', { requestId: req.id });
                        flashToast(`💿 Loading "${req.songTitle}" on Deck B!`);
                      }}
                    >
                      <Disc3 size={12} /> Deck B
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-xs"
                      disabled={busyId === req.id}
                      onClick={async () => {
                        await updateRequest(req.id, {
                          status: 'playing',
                          djNote: `STAGE_CALL::${Date.now()}::It's your turn on stage!`,
                        });
                        flashToast(`🎤 Buzzed ${req.singerName}'s phone!`);
                      }}
                    >
                      <BellRing size={12} /> Call
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-xs"
                      disabled={busyId === req.id}
                      onClick={async () => {
                        await updateRequest(req.id, {
                          djNote: `UP_NEXT::You are coming up next!`,
                        });
                        flashToast(`⚡ Sent Up Next to ${req.singerName}!`);
                      }}
                    >
                      <Zap size={12} /> Up Next
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      disabled={busyId === req.id}
                      onClick={async () => {
                        await updateRequest(req.id, {
                          status: 'declined',
                          djNote: 'MISSED_STAGE::Missed turn on stage.',
                        });
                        flashToast(`Marked ${req.singerName} Missed Stage.`);
                      }}
                    >
                      <UserX size={12} /> Missed
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-xs"
                      disabled={busyId === req.id}
                      onClick={async () => {
                        await updateRequest(req.id, { status: 'done' });
                        flashToast(`✅ Marked ${req.singerName} Done.`);
                      }}
                    >
                      <Check size={12} /> Done
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        ) : null}

        {tab === 'controls' ? (
          <div className="stack-md">
            <div className="card stack-sm">
              <div className="row-between">
                <div className="label-inline">
                  <Radio size={16} />
                  <strong>Guest Requests</strong>
                </div>
                <button
                  type="button"
                  className={`btn btn-sm ${
                    data?.gig?.acceptingRequests ? 'btn-primary' : 'btn-secondary'
                  }`}
                  onClick={async () => {
                    const next = !data?.gig?.acceptingRequests;
                    await hostFetch('/api/gig', {
                      method: 'PATCH',
                      body: JSON.stringify({ acceptingRequests: next }),
                    });
                    flashToast(next ? '🟢 Requests OPEN!' : '⏸️ Requests PAUSED.');
                  }}
                >
                  {data?.gig?.acceptingRequests ? 'OPEN' : 'PAUSED'}
                </button>
              </div>
            </div>

            <div className="card stack-sm">
              <div className="label-inline">
                <Tv size={16} />
                <strong>VirtualDJ TV Screen Remote</strong>
              </div>
              <div className="btn-row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={async () => {
                    await sendVdjCommand('toggle_qr');
                    flashToast('📱 Toggled QR Code on VirtualDJ TV screen!');
                  }}
                >
                  <QrCode size={14} /> Toggle QR on VDJ
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={async () => {
                    await sendVdjCommand('toggle_video');
                    flashToast('📺 Toggled VirtualDJ Master Video!');
                  }}
                >
                  <Tv size={14} /> Video ON/OFF
                </button>
              </div>
              <div className="btn-row" style={{ gap: 6, marginTop: 6 }}>
                <input
                  type="text"
                  className="text-input"
                  placeholder="Flash bottom banner on TV screen…"
                  value={bannerText}
                  onChange={(e) => setBannerText(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!bannerText.trim()}
                  onClick={async () => {
                    await sendVdjCommand('flash_banner', { text: bannerText.trim() });
                    flashToast(`📺 Flashed "${bannerText.trim()}" on VDJ screen!`);
                  }}
                >
                  <Send size={14} />
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={async () => {
                    setBannerText('');
                    await sendVdjCommand('clear_banner');
                    flashToast('Cleared TV banner.');
                  }}
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="card stack-sm">
              <div className="label-inline">
                <Clock size={16} />
                <strong>Last Orders Countdown</strong>
              </div>
              <div className="btn-row" style={{ gap: 8, flexWrap: 'wrap' }}>
                {[15, 30, 45].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={async () => {
                      await hostFetch('/api/gig', {
                        method: 'PATCH',
                        body: JSON.stringify({ lastCallMinutes: mins }),
                      });
                      flashToast(`⏰ Last Call (${mins} mins) live on all guest phones!`);
                    }}
                  >
                    Last {mins}m
                  </button>
                ))}
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={async () => {
                    await hostFetch('/api/gig', {
                      method: 'PATCH',
                      body: JSON.stringify({ lastCallMinutes: null }),
                    });
                    flashToast('Cleared Last Call timer.');
                  }}
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="card stack-sm">
              <strong>🌙 End of Night Reset</strong>
              <p className="muted-text" style={{ margin: 0, fontSize: '0.78rem' }}>
                Clears tonight&apos;s queue &amp; Tonight-Only bans (Perma-Bans stay active).
              </p>
              {confirmReset ? (
                <div className="btn-row" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={async () => {
                      await hostFetch('/api/gig/reset', {
                        method: 'POST',
                        body: JSON.stringify({ closeRequests: true }),
                      });
                      setConfirmReset(false);
                      flashToast('🌙 Show closed & queue cleared!');
                    }}
                  >
                    Confirm Reset &amp; Close
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setConfirmReset(false)}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setConfirmReset(true)}
                >
                  Reset Gig Now
                </button>
              )}
            </div>
          </div>
        ) : null}
      </main>

      {/* Floating Curzaoke Pick Quick-Action Button (Mobile Host Dock!) */}
      <div
        style={{
          position: 'fixed',
          right: 16,
          bottom: 18,
          zIndex: 90,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-end',
          gap: 8,
        }}
      >
        {fabOpen ? (
          <div
            className="card stack-sm"
            style={{
              padding: 12,
              minWidth: 205,
              borderColor: 'rgba(236, 201, 104, 0.5)',
              boxShadow: '0 18px 46px rgba(0,0,0,0.8)',
            }}
          >
            <button
              type="button"
              className="btn btn-primary btn-sm btn-full"
              onClick={async () => {
                setFabOpen(false);
                await sendVdjCommand('load_free_deck');
                flashToast('💿 Loading next singer on Free Deck!');
              }}
            >
              <Disc3 size={14} /> Load Free Deck
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm btn-full"
              onClick={async () => {
                setFabOpen(false);
                await sendVdjCommand('toggle_qr');
                flashToast('📱 Toggled QR on VDJ!');
              }}
            >
              <QrCode size={14} /> Toggle VDJ QR
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm btn-full"
              onClick={async () => {
                setFabOpen(false);
                await hostFetch('/api/gig', {
                  method: 'PATCH',
                  body: JSON.stringify({ lastCallMinutes: 15 }),
                });
                flashToast('⏰ Last 15m Alert Sent!');
              }}
            >
              <Clock size={14} /> Last 15 Mins
            </button>
          </div>
        ) : null}

        <button
          type="button"
          onClick={() => setFabOpen((v) => !v)}
          aria-label="Curzaoke Quick Booth Actions"
          style={{
            width: 60,
            height: 60,
            borderRadius: '50%',
            border: '2px solid rgba(236, 201, 104, 0.7)',
            background: 'radial-gradient(circle at 30% 30%, #1d4ed8, #070c1f)',
            boxShadow: '0 10px 30px rgba(0,0,0,0.75)',
            display: 'grid',
            placeItems: 'center',
            cursor: 'pointer',
            position: 'relative',
          }}
        >
          {fabOpen ? (
            <X size={24} color="#f5dc86" />
          ) : (
            <img src="./curzaoke-pick.png" alt="Host" style={{ width: 40, height: 40 }} />
          )}
          {pending.length > 0 && !fabOpen ? (
            <span
              style={{
                position: 'absolute',
                top: -4,
                right: -4,
                minWidth: 22,
                height: 22,
                borderRadius: 999,
                background: 'linear-gradient(135deg, #fbbf24, #ef4444)',
                color: '#fff',
                fontSize: 11,
                fontWeight: 900,
                display: 'grid',
                placeItems: 'center',
                border: '2px solid #050814',
              }}
            >
              {pending.length}
            </span>
          ) : null}
        </button>
      </div>

      {toast ? <div className="toast-banner">{toast}</div> : null}
    </div>
  );
};

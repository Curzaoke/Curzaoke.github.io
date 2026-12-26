import React, { useEffect, useMemo, useState } from 'react';
import {
  Inbox,
  ListMusic,
  Sliders,
  Search,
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
  ShieldCheck,
  Sparkles,
  Check,
  X,
  Plus,
  Dices,
  Smartphone,
  Mic2,
  Users,
} from 'lucide-react';
import {
  normalizeForSearch,
  type BlockedGuestDoc,
  type PublicTrack,
  type GigPublicDoc,
  type SongRequestDoc,
} from '@karaoke-desk/shared';
import { fetchCatalog, getApiBaseUrl } from '../lib/api';

interface MobileHostConsoleProps {
  gigId: string;
  onExitHostMode: () => void;
}

interface HostPollData {
  gig: GigPublicDoc;
  pin: string;
  requests: Array<SongRequestDoc & { id: string }>;
  blockedGuests?: BlockedGuestDoc[];
}

const HOST_KEY_STORAGE = 'curzaoke_mobile_host_key';
const ANDROID_APK_URL =
  'https://github.com/Curzaoke/Curzaoke.github.io/releases/latest/download/Curzaoke-Host-Android.apk';

const QUICK_STAGE_BANNERS = [
  { label: 'Scan QR to Sing', text: 'Scan the QR code to pick your karaoke song!' },
  { label: 'Last Orders', text: 'Last orders for karaoke requests soon — get yours in!' },
  { label: 'Big Applause', text: 'Make some noise for our singers tonight!' },
  { label: 'Duet Wanted', text: 'Check the app — someone is looking for a duet partner!' },
];

export const MobileHostConsole: React.FC<MobileHostConsoleProps> = ({
  gigId,
  onExitHostMode,
}) => {
  const [passkey, setPasskey] = useState(() => localStorage.getItem(HOST_KEY_STORAGE) || '');
  const [keyInput, setKeyInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [data, setData] = useState<HostPollData | null>(null);
  const [tab, setTab] = useState<'inbox' | 'queue' | 'walkup' | 'controls'>('inbox');
  const [toast, setToast] = useState('');
  const [bannerText, setBannerText] = useState('');
  const [pinDraft, setPinDraft] = useState('');
  const [pinSynced, setPinSynced] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [fabOpen, setFabOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  // Walk-up songbook search state
  const [catalog, setCatalog] = useState<PublicTrack[]>([]);
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [walkupQuery, setWalkupQuery] = useState('');
  const [walkupSinger, setWalkupSinger] = useState('');
  const [walkupBusy, setWalkupBusy] = useState(false);

  const apiBase = getApiBaseUrl();
  const isNativeAndroidHost = useMemo(
    () =>
      typeof navigator !== 'undefined' &&
      /CurzaokeHostAndroid/i.test(navigator.userAgent || ''),
    []
  );
  const isAndroidBrowser = useMemo(
    () =>
      !isNativeAndroidHost &&
      typeof navigator !== 'undefined' &&
      /Android/i.test(navigator.userAgent || ''),
    [isNativeAndroidHost]
  );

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
    // Sync passkey to native Android Host background service so bubble badge & request notifications work even when minimized!
    try {
      const bridge = (
        window as unknown as {
          CurzaokeAndroidHost?: {
            saveConfig?: (apiBase: string, gigId: string, passkey: string) => void;
            clearConfig?: () => void;
          };
        }
      ).CurzaokeAndroidHost;
      if (passkey) {
        bridge?.saveConfig?.(apiBase, gigId, passkey);
      } else {
        bridge?.clearConfig?.();
      }
    } catch {
      // ignore
    }
    if (!passkey) return;
    let cancelled = false;

    const poll = async () => {
      try {
        const res = await hostFetch<HostPollData>('/api/dj/poll?peek=1');
        if (cancelled) return;
        setData(res);
        setAuthError('');
        if (!pinSynced && res.pin) {
          setPinDraft(res.pin);
          setPinSynced(true);
        }
        // Notify Android Host Wrapper (if running inside our APK) of live pending count for the floating bubble badge!
        try {
          const pendingCnt = res.requests.filter((r) => r.status === 'pending').length;
          const bridge = (
            window as unknown as {
              CurzaokeAndroidHost?: { updateBadge?: (count: number) => void };
            }
          ).CurzaokeAndroidHost;
          bridge?.updateBadge?.(pendingCnt);
        } catch {
          // ignore
        }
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
    const iv = window.setInterval(poll, 1800);
    return () => {
      cancelled = true;
      window.clearInterval(iv);
    };
  }, [passkey, gigId, pinSynced]);

  // Load songbook catalog when Walk-Up tab is opened
  useEffect(() => {
    if (!passkey || catalogLoaded) return;
    if (tab !== 'walkup') return;
    fetchCatalog(gigId)
      .then((cat) => {
        setCatalog(cat.tracks ?? []);
        setCatalogLoaded(true);
      })
      .catch(() => setCatalogLoaded(true));
  }, [passkey, tab, catalogLoaded, gigId]);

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

  const completedCount = useMemo(
    () => (data?.requests ?? []).filter((r) => r.status === 'done').length,
    [data?.requests]
  );

  const activeBans = useMemo(
    () => (data?.blockedGuests ?? []).filter((b) => b.active),
    [data?.blockedGuests]
  );

  // Singer rotation fairness counts tonight
  const singerCompletedMap = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const r of data?.requests ?? []) {
      if (r.status === 'done' || r.status === 'playing') {
        const key = r.singerName.trim().toLowerCase();
        counts[key] = (counts[key] ?? 0) + 1;
      }
    }
    return counts;
  }, [data?.requests]);

  const getFairnessTag = (singerName: string) => {
    const n = singerCompletedMap[singerName.trim().toLowerCase()] ?? 0;
    if (n <= 0) return { label: '1st Song', cls: 'host-fair-first' };
    return { label: `Sang ${n}x`, cls: 'host-fair-repeat' };
  };

  // Filtered songbook tracks for Walk-Up tab
  const filteredCatalog = useMemo(() => {
    const q = normalizeForSearch(walkupQuery);
    if (!q || q.length < 2) return catalog.slice(0, 18);
    const words = q.split(' ').filter(Boolean);
    const matches: PublicTrack[] = [];
    for (const t of catalog) {
      const hay = normalizeForSearch(`${t.artist} ${t.title}`);
      if (words.every((w) => hay.includes(w))) {
        matches.push(t);
        if (matches.length >= 25) break;
      }
    }
    return matches;
  }, [catalog, walkupQuery]);

  const handleAddWalkup = async (track: PublicTrack) => {
    const singer = walkupSinger.trim();
    if (singer.length < 2) {
      flashToast('Enter the singer’s name first!');
      return;
    }
    setWalkupBusy(true);
    try {
      const created = await hostFetch<{ request?: { id: string } }>('/api/requests', {
        method: 'POST',
        body: JSON.stringify({
          guestUid: 'dj_mobile_host',
          singerName: singer,
          songTitle: track.title,
          artist: track.artist,
          trackId: track.id,
          brand: track.brand || '',
          inLibrary: true,
          notes: 'Walk-up added from Host Phone',
          autoApprove: true,
        }),
      });
      if (created.request?.id) {
        await sendVdjCommand('send_to_vdj', { requestId: created.request.id }).catch(() => {});
      }
      setWalkupSinger('');
      setWalkupQuery('');
      flashToast(`Queued "${track.title}" for ${singer} & sent to VirtualDJ!`);
      setTab('queue');
    } catch (err) {
      flashToast(err instanceof Error ? err.message : 'Could not queue walk-up.');
    } finally {
      setWalkupBusy(false);
    }
  };

  const handleToggleFloatingBubble = () => {
    try {
      const bridge = (
        window as unknown as {
          CurzaokeAndroidHost?: { openBubbleSettings?: () => void };
        }
      ).CurzaokeAndroidHost;
      if (bridge?.openBubbleSettings) {
        bridge.openBubbleSettings();
        return;
      }
    } catch {
      // ignore
    }
    window.open(ANDROID_APK_URL, '_blank', 'noopener,noreferrer');
  };

  if (!passkey) {
    return (
      <div className="host-login-shell">
        <div className="host-login-card">
          <div className="host-crest-hero">
            <div className="host-crest-glow" />
            <img src="./curzaoke-pick.png" alt="Curzaoke" className="host-crest-img" />
          </div>
          <div className="host-script-logo">Curzaoke</div>
          <div className="host-script-sub">Host Remote Controller</div>
          <p className="host-login-desc">
            Control VirtualDJ decks, live requests, QR overlays, and walk-up singers from anywhere
            in the room.
          </p>
          {authError ? <div className="host-error-pill">{authError}</div> : null}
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
              className="host-input"
              placeholder="Enter Curzaoke DJ Passkey"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              autoFocus
            />
            <button type="submit" className="host-btn-3d host-btn-gold host-btn-full">
              <Lock size={16} /> Unlock Booth Remote
            </button>
          </form>
          <button
            type="button"
            className="host-link-btn"
            style={{ marginTop: 16 }}
            onClick={onExitHostMode}
          >
            Return to Guest Songbook
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="host-shell">
      {/* Premium Glass VIP Top Header */}
      <header className="host-topbar">
        <div className="host-topbar-brand">
          <img src="./curzaoke-pick.png" alt="Curzaoke" className="host-topbar-pick" />
          <div>
            <div className="host-topbar-title-row">
              <span className="host-script-inline">Curzaoke</span>
              <span className="host-role-pill">Host</span>
            </div>
            <div className="host-live-meta">
              <span className={`host-dot ${data?.gig?.relayOnline ? 'online' : ''}`} />
              <span>{data?.gig?.relayOnline ? 'Booth Connected' : 'Connecting…'}</span>
              {data?.gig?.pinRequired && data?.pin ? (
                <span className="host-pin-tag">PIN {data.pin}</span>
              ) : null}
            </div>
          </div>
        </div>

        <div className="host-topbar-actions">
          {isNativeAndroidHost ? (
            <button
              type="button"
              className="host-icon-btn"
              title="Floating Curzaoke Pick Bubble"
              onClick={handleToggleFloatingBubble}
            >
              <Smartphone size={16} />
            </button>
          ) : null}
          <button
            type="button"
            className="host-icon-btn"
            title="Lock Host Remote"
            onClick={() => {
              localStorage.removeItem(HOST_KEY_STORAGE);
              setPasskey('');
              setData(null);
            }}
          >
            <LogOut size={16} />
          </button>
        </div>
      </header>

      {/* Live Booth KPI Ribbon */}
      <div className="host-kpi-grid">
        <button
          type="button"
          className={`host-kpi-card ${tab === 'inbox' ? 'active' : ''}`}
          onClick={() => setTab('inbox')}
        >
          <span className="host-kpi-label">Inbox</span>
          <strong className={pending.length > 0 ? 'host-kpi-amber' : ''}>{pending.length}</strong>
        </button>
        <button
          type="button"
          className={`host-kpi-card ${tab === 'queue' ? 'active' : ''}`}
          onClick={() => setTab('queue')}
        >
          <span className="host-kpi-label">In Queue</span>
          <strong className="host-kpi-cyan">{activeQueue.length}</strong>
        </button>
        <div className="host-kpi-card">
          <span className="host-kpi-label">Sung</span>
          <strong className="host-kpi-green">{completedCount}</strong>
        </div>
        <button
          type="button"
          className="host-kpi-card"
          onClick={async () => {
            await sendVdjCommand('toggle_qr');
            flashToast('Toggled QR overlay on VirtualDJ TV screen!');
          }}
        >
          <span className="host-kpi-label">TV QR</span>
          <strong className="host-kpi-gold">Toggle</strong>
        </button>
      </div>

      {/* Android Floating Bubble App Callout (Shown in Android Browser only!) */}
      {isAndroidBrowser ? (
        <div className="host-apk-banner">
          <div style={{ flex: 1 }}>
            <strong>Want the Floating Curzaoke Pick on Android?</strong>
            <div className="muted-text" style={{ fontSize: '0.76rem', marginTop: 2 }}>
              Install the native Curzaoke Host Android app for a Messenger-style floating bubble
              over any app.
            </div>
          </div>
          <a
            href={ANDROID_APK_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="host-btn-3d host-btn-gold host-btn-xs"
            style={{ textDecoration: 'none' }}
          >
            <Smartphone size={13} /> Get APK
          </a>
        </div>
      ) : null}

      {/* Adaptive Workspace */}
      <main className="host-main">
        {tab === 'inbox' ? (
          <div className="host-grid">
            {pending.length === 0 ? (
              <div className="host-empty-card">
                <Sparkles size={30} color="#f5dc86" />
                <h3>Inbox is All Clear</h3>
                <p>New karaoke requests from guests will appear here live.</p>
                <button
                  type="button"
                  className="host-btn-3d host-btn-blue host-btn-sm"
                  onClick={() => setTab('walkup')}
                >
                  <Plus size={14} /> Add Walk-Up Singer
                </button>
              </div>
            ) : (
              pending.map((req) => {
                const fair = getFairnessTag(req.singerName);
                const waitingDuet = Boolean(req.seekingDuet && !req.duetPartnerName);
                return (
                  <div key={req.id} className="host-card">
                    <div className="host-card-top">
                      <div className="host-pill-row">
                        <span className={`host-chip ${req.inLibrary ? 'chip-green' : 'chip-amber'}`}>
                          {req.inLibrary ? 'In Library' : 'YouTube / New'}
                        </span>
                        <span className={`host-chip ${fair.cls}`}>{fair.label}</span>
                        {req.seekingDuet ? (
                          <span className="host-chip chip-cyan">
                            <Users size={11} />{' '}
                            {req.duetPartnerName ? `w/ ${req.duetPartnerName}` : 'Needs Duet'}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="host-song-title">{req.songTitle}</div>
                    <div className="host-song-meta">
                      <span>{req.artist || 'Requested Track'}</span>
                      <span className="host-singer-pill">
                        <Mic2 size={12} /> {req.singerName}
                      </span>
                    </div>

                    {req.notes ? <div className="host-note-box">&ldquo;{req.notes}&rdquo;</div> : null}

                    <div className="host-action-bar">
                      <button
                        type="button"
                        className="host-btn-3d host-btn-gold host-btn-sm"
                        disabled={busyId === req.id}
                        onClick={async () => {
                          await updateRequest(req.id, {
                            status: 'approved',
                            djNote: waitingDuet ? 'HOST_DUET::The DJ is joining you for the duet!' : '',
                          });
                          await sendVdjCommand('send_to_vdj', { requestId: req.id }).catch(() => {});
                          flashToast(
                            waitingDuet
                              ? `Approved as Host Duet & sent "${req.songTitle}" to VirtualDJ!`
                              : `Approved & sent "${req.songTitle}" to VirtualDJ!`
                          );
                        }}
                      >
                        <CheckCircle2 size={14} />{' '}
                        {waitingDuet ? 'Host Duet → VDJ' : 'Approve → VDJ'}
                      </button>
                      <button
                        type="button"
                        className="host-btn-3d host-btn-dark host-btn-sm"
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
                        className="host-btn-3d host-btn-danger host-btn-xs"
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
                          flashToast(`Blocked ${req.singerName} for tonight.`);
                        }}
                      >
                        <ShieldBan size={13} /> Block
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        ) : null}

        {tab === 'queue' ? (
          <div className="stack-md">
            <button
              type="button"
              className="host-btn-3d host-btn-gold host-btn-full"
              disabled={activeQueue.filter((r) => r.status === 'approved').length === 0}
              onClick={async () => {
                await sendVdjCommand('load_free_deck');
                flashToast('Sent Load Free Deck command to VirtualDJ!');
              }}
            >
              <Disc3 size={17} /> Load Next Singer on Free Deck (VDJ)
            </button>

            <div className="host-grid">
              {activeQueue.length === 0 ? (
                <div className="host-empty-card">
                  <ListMusic size={30} color="#60a5fa" />
                  <h3>Stage Queue is Empty</h3>
                  <p>Approve requests in Inbox or add a walk-up singer to build tonight’s lineup.</p>
                </div>
              ) : (
                activeQueue.map((req, i) => {
                  const fair = getFairnessTag(req.singerName);
                  return (
                    <div
                      key={req.id}
                      className={`host-card ${req.status === 'playing' ? 'host-card-live' : ''}`}
                    >
                      <div className="host-card-top">
                        <div className="host-pill-row">
                          <span
                            className={`host-chip ${
                              req.status === 'playing' ? 'chip-gold' : 'chip-blue'
                            }`}
                          >
                            {req.status === 'playing' ? 'On Stage' : `#${i + 1} Ready`}
                          </span>
                          <span className={`host-chip ${fair.cls}`}>{fair.label}</span>
                          {req.djNote?.startsWith('ON_MY_WAY::') ? (
                            <span className="host-chip chip-green">On Their Way</span>
                          ) : req.djNote?.startsWith('NEED_MIN::') ? (
                            <span className="host-chip chip-amber">Needs 1 Min</span>
                          ) : null}
                        </div>
                      </div>

                      <div className="host-song-title">{req.songTitle}</div>
                      <div className="host-song-meta">
                        <span>{req.artist || 'Karaoke'}</span>
                        <span className="host-singer-pill">
                          <Mic2 size={12} />{' '}
                          {req.duetPartnerName
                            ? `${req.singerName} & ${req.duetPartnerName}`
                            : req.singerName}
                        </span>
                      </div>

                      <div className="host-action-bar">
                        <button
                          type="button"
                          className="host-btn-3d host-btn-blue host-btn-xs"
                          onClick={async () => {
                            await sendVdjCommand('load_deck_1', { requestId: req.id });
                            flashToast(`Loading "${req.songTitle}" on Deck A!`);
                          }}
                        >
                          <Disc3 size={12} /> Deck A
                        </button>
                        <button
                          type="button"
                          className="host-btn-3d host-btn-gold host-btn-xs"
                          onClick={async () => {
                            await sendVdjCommand('load_deck_2', { requestId: req.id });
                            flashToast(`Loading "${req.songTitle}" on Deck B!`);
                          }}
                        >
                          <Disc3 size={12} /> Deck B
                        </button>
                        <button
                          type="button"
                          className="host-btn-3d host-btn-dark host-btn-xs"
                          disabled={busyId === req.id}
                          onClick={async () => {
                            await updateRequest(req.id, {
                              status: 'playing',
                              djNote: `STAGE_CALL::${Date.now()}::It's your turn on stage!`,
                            });
                            flashToast(`Called ${req.singerName} to the stage!`);
                          }}
                        >
                          <BellRing size={12} /> Call
                        </button>
                        <button
                          type="button"
                          className="host-btn-3d host-btn-dark host-btn-xs"
                          disabled={busyId === req.id}
                          onClick={async () => {
                            await updateRequest(req.id, {
                              djNote: `UP_NEXT::You are up next — head near the stage!`,
                            });
                            flashToast(`Sent instant Up Next to ${req.singerName}!`);
                          }}
                        >
                          <Zap size={12} /> Up Next
                        </button>
                        <button
                          type="button"
                          className="host-btn-3d host-btn-dark host-btn-xs"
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
                          className="host-btn-3d host-btn-green host-btn-xs"
                          disabled={busyId === req.id}
                          onClick={async () => {
                            await updateRequest(req.id, { status: 'done' });
                            flashToast(`Marked ${req.singerName} Done!`);
                          }}
                        >
                          <Check size={12} /> Done
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : null}

        {tab === 'walkup' ? (
          <div className="stack-md">
            <div className="host-card stack-sm">
              <div className="host-section-head">
                <Plus size={16} color="#f5dc86" />
                <strong>Add Walk-Up Singer Straight to VirtualDJ</strong>
              </div>
              <input
                type="text"
                className="host-input"
                placeholder="Singer's Name (e.g. Brian)"
                value={walkupSinger}
                onChange={(e) => setWalkupSinger(e.target.value)}
              />
              <div style={{ position: 'relative' }}>
                <Search
                  size={15}
                  style={{
                    position: 'absolute',
                    left: 14,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: '#93a3c7',
                    pointerEvents: 'none',
                  }}
                />
                <input
                  type="search"
                  className="host-input"
                  style={{ paddingLeft: 40 }}
                  placeholder={`Search ${catalog.length.toLocaleString()} Curzaoke songs…`}
                  value={walkupQuery}
                  onChange={(e) => setWalkupQuery(e.target.value)}
                />
              </div>
            </div>

            <div className="host-grid">
              {filteredCatalog.map((track) => (
                <div key={track.id} className="host-card host-walkup-row">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="host-song-title" style={{ fontSize: '0.96rem' }}>
                      {track.title}
                    </div>
                    <div className="muted-text" style={{ fontSize: '0.8rem' }}>
                      {track.artist}
                      {track.brand ? ` • ${track.brand}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="host-btn-3d host-btn-gold host-btn-xs"
                    disabled={walkupBusy}
                    onClick={() => handleAddWalkup(track)}
                  >
                    <Plus size={13} /> Queue
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {tab === 'controls' ? (
          <div className="host-grid">
            {/* Show Status & Venue PIN Card */}
            <div className="host-card stack-sm">
              <div className="row-between">
                <div className="host-section-head">
                  <Radio size={16} color="#38bdf8" />
                  <strong>Guest Requests</strong>
                </div>
                <button
                  type="button"
                  className={`host-btn-3d host-btn-sm ${
                    data?.gig?.acceptingRequests ? 'host-btn-green' : 'host-btn-dark'
                  }`}
                  onClick={async () => {
                    const next = !data?.gig?.acceptingRequests;
                    await hostFetch('/api/gig', {
                      method: 'PATCH',
                      body: JSON.stringify({ acceptingRequests: next }),
                    });
                    flashToast(next ? 'Requests OPEN!' : 'Requests PAUSED.');
                  }}
                >
                  {data?.gig?.acceptingRequests ? 'OPEN' : 'PAUSED'}
                </button>
              </div>

              <div className="host-divider" />

              <div className="row-between">
                <div className="host-section-head">
                  <Lock size={15} color="#f5dc86" />
                  <strong>Venue PIN Gate</strong>
                </div>
                <button
                  type="button"
                  className={`host-btn-3d host-btn-xs ${
                    data?.gig?.pinRequired ? 'host-btn-gold' : 'host-btn-dark'
                  }`}
                  onClick={async () => {
                    const next = !data?.gig?.pinRequired;
                    await hostFetch('/api/gig', {
                      method: 'PATCH',
                      body: JSON.stringify({ pinRequired: next }),
                    });
                    flashToast(next ? 'Venue PIN Gate turned ON!' : 'Venue PIN Gate turned OFF.');
                  }}
                >
                  {data?.gig?.pinRequired ? `PIN ON (${data.pin})` : 'PIN OFF'}
                </button>
              </div>

              <div className="host-inline-row">
                <input
                  type="text"
                  className="host-input"
                  value={pinDraft}
                  onChange={(e) => setPinDraft(e.target.value.slice(0, 8))}
                  placeholder="4-digit PIN"
                />
                <button
                  type="button"
                  className="host-btn-3d host-btn-dark host-btn-sm"
                  title="Random PIN"
                  onClick={() => setPinDraft(String(Math.floor(1000 + Math.random() * 9000)))}
                >
                  <Dices size={15} />
                </button>
                <button
                  type="button"
                  className="host-btn-3d host-btn-blue host-btn-sm"
                  disabled={!pinDraft.trim()}
                  onClick={async () => {
                    await hostFetch('/api/gig', {
                      method: 'PATCH',
                      body: JSON.stringify({ pin: pinDraft.trim(), pinRequired: true }),
                    });
                    flashToast(`Updated tonight's Venue PIN to ${pinDraft.trim()}!`);
                  }}
                >
                  Save PIN
                </button>
              </div>
            </div>

            {/* VirtualDJ TV Screen Remote */}
            <div className="host-card stack-sm">
              <div className="host-section-head">
                <Tv size={16} color="#f5dc86" />
                <strong>VirtualDJ TV Screen Remote</strong>
              </div>
              <div className="host-action-bar">
                <button
                  type="button"
                  className="host-btn-3d host-btn-gold host-btn-sm"
                  onClick={async () => {
                    await sendVdjCommand('toggle_qr');
                    flashToast('Toggled QR Code on VirtualDJ TV screen!');
                  }}
                >
                  <QrCode size={14} /> Toggle QR
                </button>
                <button
                  type="button"
                  className="host-btn-3d host-btn-blue host-btn-sm"
                  onClick={async () => {
                    await sendVdjCommand('toggle_video');
                    flashToast('Toggled VirtualDJ Master Video!');
                  }}
                >
                  <Tv size={14} /> Video On/Off
                </button>
              </div>

              <div className="host-preset-row">
                {QUICK_STAGE_BANNERS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    className="host-preset-chip"
                    onClick={async () => {
                      setBannerText(p.text);
                      await sendVdjCommand('flash_banner', { text: p.text });
                      flashToast(`Flashed "${p.label}" on TV screen!`);
                    }}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <div className="host-inline-row">
                <input
                  type="text"
                  className="host-input"
                  placeholder="Custom TV bottom banner…"
                  value={bannerText}
                  onChange={(e) => setBannerText(e.target.value)}
                />
                <button
                  type="button"
                  className="host-btn-3d host-btn-gold host-btn-sm"
                  disabled={!bannerText.trim()}
                  onClick={async () => {
                    await sendVdjCommand('flash_banner', { text: bannerText.trim() });
                    flashToast('Flashed custom banner on TV screen!');
                  }}
                >
                  <Send size={14} />
                </button>
                <button
                  type="button"
                  className="host-btn-3d host-btn-dark host-btn-sm"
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

            {/* Last Orders Countdown */}
            <div className="host-card stack-sm">
              <div className="host-section-head">
                <Clock size={16} color="#f5dc86" />
                <strong>Last Orders Countdown</strong>
              </div>
              <div className="host-action-bar">
                {[15, 30, 45].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    className="host-btn-3d host-btn-blue host-btn-sm"
                    onClick={async () => {
                      await hostFetch('/api/gig', {
                        method: 'PATCH',
                        body: JSON.stringify({ lastCallMinutes: mins }),
                      });
                      flashToast(`Last Call (${mins} mins) pushed to all guest phones!`);
                    }}
                  >
                    Last {mins}m
                  </button>
                ))}
                <button
                  type="button"
                  className="host-btn-3d host-btn-dark host-btn-sm"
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

            {/* Blocked Guests Manager + End of Night Reset */}
            <div className="host-card stack-sm">
              <div className="host-section-head">
                <ShieldBan size={16} color="#fb7185" />
                <strong>Blocked Devices ({activeBans.length})</strong>
              </div>
              {activeBans.length === 0 ? (
                <div className="muted-text" style={{ fontSize: '0.8rem' }}>
                  No guests are currently blocked.
                </div>
              ) : (
                <div className="stack-xs">
                  {activeBans.slice(0, 6).map((b) => (
                    <div key={b.id} className="row-between" style={{ gap: 8 }}>
                      <span style={{ fontSize: '0.84rem', fontWeight: 700 }}>
                        {b.label} {b.permanent ? '(Perma)' : '(Tonight)'}
                      </span>
                      <button
                        type="button"
                        className="host-btn-3d host-btn-green host-btn-xs"
                        onClick={async () => {
                          await hostFetch(`/api/guests/block/${encodeURIComponent(b.id)}`, {
                            method: 'DELETE',
                          });
                          flashToast(`Unblocked ${b.label}!`);
                        }}
                      >
                        <ShieldCheck size={12} /> Unblock
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="host-divider" />

              <strong>End of Night Reset</strong>
              <p className="muted-text" style={{ margin: 0, fontSize: '0.78rem' }}>
                Clears tonight&apos;s queue &amp; Tonight-Only bans (Perma-Bans stay active).
              </p>
              {confirmReset ? (
                <div className="host-action-bar">
                  <button
                    type="button"
                    className="host-btn-3d host-btn-danger host-btn-sm"
                    onClick={async () => {
                      await hostFetch('/api/gig/reset', {
                        method: 'POST',
                        body: JSON.stringify({ closeRequests: true }),
                      });
                      setConfirmReset(false);
                      flashToast('Show closed & queue cleared!');
                    }}
                  >
                    Confirm Reset &amp; Close
                  </button>
                  <button
                    type="button"
                    className="host-btn-3d host-btn-dark host-btn-sm"
                    onClick={() => setConfirmReset(false)}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="host-btn-3d host-btn-dark host-btn-sm"
                  onClick={() => setConfirmReset(true)}
                >
                  Reset Gig Now
                </button>
              )}
            </div>
          </div>
        ) : null}
      </main>

      {/* Adaptive Bottom Navigation Dock */}
      <nav className="host-bottom-nav" aria-label="Host Controls">
        <button
          type="button"
          className={`host-nav-btn ${tab === 'inbox' ? 'active' : ''}`}
          onClick={() => setTab('inbox')}
        >
          <Inbox size={19} />
          <span>Inbox</span>
          {pending.length > 0 ? <em className="host-nav-dot">{pending.length}</em> : null}
        </button>
        <button
          type="button"
          className={`host-nav-btn ${tab === 'queue' ? 'active' : ''}`}
          onClick={() => setTab('queue')}
        >
          <ListMusic size={19} />
          <span>Queue</span>
          {activeQueue.length > 0 ? (
            <em className="host-nav-dot host-nav-dot-blue">{activeQueue.length}</em>
          ) : null}
        </button>
        <button
          type="button"
          className={`host-nav-btn ${tab === 'walkup' ? 'active' : ''}`}
          onClick={() => setTab('walkup')}
        >
          <Plus size={19} />
          <span>Walk-Up</span>
        </button>
        <button
          type="button"
          className={`host-nav-btn ${tab === 'controls' ? 'active' : ''}`}
          onClick={() => setTab('controls')}
        >
          <Sliders size={19} />
          <span>Stage</span>
        </button>
      </nav>

      {/* 3D Floating Curzaoke Pick Quick-Action Dock */}
      <div className="host-fab-wrap">
        {fabOpen ? (
          <div className="host-fab-menu">
            <button
              type="button"
              className="host-btn-3d host-btn-gold host-btn-sm host-btn-full"
              onClick={async () => {
                setFabOpen(false);
                await sendVdjCommand('load_free_deck');
                flashToast('Loading next singer on Free Deck!');
              }}
            >
              <Disc3 size={14} /> Load Free Deck
            </button>
            <button
              type="button"
              className="host-btn-3d host-btn-blue host-btn-sm host-btn-full"
              onClick={async () => {
                setFabOpen(false);
                await sendVdjCommand('toggle_qr');
                flashToast('Toggled QR on VirtualDJ!');
              }}
            >
              <QrCode size={14} /> Toggle VDJ QR
            </button>
            <button
              type="button"
              className="host-btn-3d host-btn-dark host-btn-sm host-btn-full"
              onClick={() => {
                setFabOpen(false);
                setTab('walkup');
              }}
            >
              <Plus size={14} /> Add Walk-Up
            </button>
            <button
              type="button"
              className="host-btn-3d host-btn-dark host-btn-sm host-btn-full"
              onClick={async () => {
                setFabOpen(false);
                await hostFetch('/api/gig', {
                  method: 'PATCH',
                  body: JSON.stringify({ lastCallMinutes: 15 }),
                });
                flashToast('Last 15 Mins Alert Sent!');
              }}
            >
              <Clock size={14} /> Last 15 Mins
            </button>
          </div>
        ) : null}

        <button
          type="button"
          className="host-fab-pick"
          onClick={() => setFabOpen((v) => !v)}
          aria-label="Curzaoke Quick Booth Actions"
        >
          {fabOpen ? (
            <X size={24} color="#f8e49c" />
          ) : (
            <img src="./curzaoke-pick.png" alt="Curzaoke Host" />
          )}
          {pending.length > 0 && !fabOpen ? (
            <span className="host-fab-badge">{pending.length}</span>
          ) : null}
        </button>
      </div>

      {toast ? <div className="host-toast">{toast}</div> : null}
    </div>
  );
};

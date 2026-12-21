import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Mic2,
  Search,
  Sparkles,
  ListMusic,
  X,
  CheckCircle2,
  AlertCircle,
  Lock,
  Loader2,
  ArrowRight,
} from 'lucide-react';
import type { GigPublicDoc, PublicTrack, SongRequestDoc } from '@karaoke-desk/shared';
import { buildSearchIndex, searchTracks } from './lib/search';
import {
  cancelPendingRequest,
  fetchCatalog,
  fetchGigStatus,
  fetchMyRequests,
  getGigIdFromUrl,
  getOrCreateGuestUid,
  submitSongRequest,
  verifyGigPin,
} from './lib/api';
import { RequestModal } from './components/RequestModal';
import { MissingRequest } from './components/MissingRequest';
import { MyRequests } from './components/MyRequests';

type Tab = 'library' | 'new' | 'mine';

function readPinFromUrl(): string {
  const params = new URLSearchParams(window.location.search);
  return params.get('pin')?.trim() ?? '';
}

export const App: React.FC = () => {
  const gigId = useMemo(() => getGigIdFromUrl(), []);
  const guestUid = useMemo(() => getOrCreateGuestUid(), []);
  const [tab, setTab] = useState<Tab>('library');

  // Songbook catalog state
  const [djName, setDjName] = useState('Curzaoke');
  const [tracks, setTracks] = useState<PublicTrack[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState('');

  // Search state
  const [query, setQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(50);

  // Live gig & guest requests
  const [gig, setGig] = useState<GigPublicDoc | null>(null);
  const [apiOnline, setApiOnline] = useState(true);
  const [myRequests, setMyRequests] = useState<SongRequestDoc[]>([]);
  const [toast, setToast] = useState('');

  // VIP PIN Gate state
  const [pinVerified, setPinVerified] = useState(false);
  const [pinChecking, setPinChecking] = useState(true);
  const [pinGateInput, setPinGateInput] = useState('');
  const [pinGateError, setPinGateError] = useState('');
  const [savedPin, setSavedPin] = useState(() => sessionStorage.getItem('kd_gig_pin') ?? '');

  // Modal state
  const [selectedTrack, setSelectedTrack] = useState<PublicTrack | null>(null);
  const [customDraft, setCustomDraft] = useState<{
    artist: string;
    title: string;
    youtubeUrl: string;
    youtubeTitle: string;
  } | null>(null);

  const [savedSingerName, setSavedSingerName] = useState(
    () => localStorage.getItem('kd_singer_name') ?? ''
  );

  // Load songbook catalog (KV live catalog with static fallback)
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const decoded = await fetchCatalog(gigId);
        if (!active) return;
        setTracks(decoded.tracks);
        setDjName(decoded.djName);
      } catch (err) {
        if (!active) return;
        setCatalogError(
          err instanceof Error ? err.message : 'Could not load songbook catalog.'
        );
      } finally {
        if (active) setCatalogLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [gigId]);

  const refreshLiveState = useCallback(async () => {
    try {
      const [g, reqs] = await Promise.all([
        fetchGigStatus(gigId),
        fetchMyRequests(gigId, guestUid),
      ]);
      setApiOnline(true);
      setGig(g);
      if (g.djName) setDjName(g.djName);
      setMyRequests(reqs);

      if (!g.pinRequired) {
        setPinVerified(true);
        setPinChecking(false);
        return;
      }

      // Check URL ?pin=XXXX (embedded in venue QR code!) or sessionStorage PIN
      const urlPin = readPinFromUrl();
      const candidatePin = urlPin || sessionStorage.getItem('kd_gig_pin') || '';
      if (candidatePin) {
        const ok = await verifyGigPin(gigId, candidatePin);
        if (ok) {
          sessionStorage.setItem('kd_gig_pin', candidatePin);
          setSavedPin(candidatePin);
          setPinVerified(true);
          // Strip ?pin= from address bar cleanly so screenshots don't expose it unnecessarily
          if (urlPin) {
            const cleanUrl = new URL(window.location.href);
            cleanUrl.searchParams.delete('pin');
            window.history.replaceState({}, '', cleanUrl.toString());
          }
        } else {
          sessionStorage.removeItem('kd_gig_pin');
          setSavedPin('');
          setPinVerified(false);
        }
      } else {
        setPinVerified(false);
      }
      setPinChecking(false);
    } catch {
      setApiOnline(false);
      setPinChecking(false);
    }
  }, [gigId, guestUid]);

  // Poll live gig status & guest's own requests while tab is visible
  useEffect(() => {
    refreshLiveState();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshLiveState();
      }
    }, 5000);
    return () => window.clearInterval(timer);
  }, [refreshLiveState]);

  const handlePinGateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = pinGateInput.trim();
    if (!code) return;
    setPinGateError('');
    setPinChecking(true);
    try {
      const ok = await verifyGigPin(gigId, code);
      if (ok) {
        sessionStorage.setItem('kd_gig_pin', code);
        setSavedPin(code);
        setPinVerified(true);
        setPinGateInput('');
      } else {
        setPinGateError('Incorrect Gig PIN — check the karaoke screen or ask the DJ!');
      }
    } catch {
      setPinGateError('Could not verify PIN right now. Please try again.');
    } finally {
      setPinChecking(false);
    }
  };

  const searchIndex = useMemo(() => buildSearchIndex(tracks), [tracks]);
  const filteredTracks = useMemo(
    () => searchTracks(searchIndex, query, visibleCount),
    [searchIndex, query, visibleCount]
  );

  const acceptingRequests = gig?.acceptingRequests ?? true;
  const pinRequired = gig?.pinRequired ?? false;
  const relayOnline = gig?.relayOnline ?? false;

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 3600);
  };

  const handleRequestSubmit = async (payload: {
    singerName: string;
    artist: string;
    songTitle: string;
    trackId: string | null;
    brand: string;
    inLibrary: boolean;
    youtubeUrl: string;
    youtubeTitle: string;
    notes: string;
    pin: string;
  }) => {
    localStorage.setItem('kd_singer_name', payload.singerName);
    setSavedSingerName(payload.singerName);
    const effectivePin = payload.pin || savedPin;
    if (effectivePin) {
      sessionStorage.setItem('kd_gig_pin', effectivePin);
      setSavedPin(effectivePin);
    }

    const created = await submitSongRequest(gigId, {
      guestUid,
      ...payload,
      pin: effectivePin,
    });
    setMyRequests((prev) => [created, ...prev]);
    showToast(`Sent "${payload.songTitle}" to the DJ for approval!`);
    setTab('mine');
  };

  const handleCancelRequest = async (id: string) => {
    await cancelPendingRequest(gigId, id, guestUid);
    setMyRequests((prev) => prev.filter((r) => r.id !== id));
    showToast('Request cancelled.');
  };

  const activePendingOrApproved = myRequests.filter(
    (r) => r.status === 'pending' || r.status === 'approved' || r.status === 'playing'
  ).length;

  // VIP Venue PIN Gate Screen (blocks non-venue visitors when DJ enables Gig PIN!)
  if (pinRequired && !pinVerified) {
    return (
      <div className="pin-gate-shell">
        <div className="pin-gate-card">
          <div className="hero-glow" aria-hidden="true" />
          <div className="pin-gate-inner">
            <div className="logo-ring" style={{ margin: '0 auto 14px' }}>
              <img src="./curzaoke-gold.jpg" alt="Curzaoke" className="brand-logo-img" />
            </div>
            <div className="brand-kicker">THE CURZAOKE COLLECTION</div>
            <h1 className="brand-title" style={{ fontSize: '1.8rem' }}>
              {djName}
            </h1>
            <div className="brand-tagline">everybody&apos;s a star</div>

            <div className="pin-gate-divider" />

            <div className="pin-gate-prompt">
              <Lock size={16} className="text-gold" />
              <span>Enter Tonight&apos;s Venue PIN</span>
            </div>
            <p className="muted-text" style={{ marginBottom: 16 }}>
              Look at the karaoke screen for tonight&apos;s PIN or scan the live QR code at the
              venue to unlock instant song requests.
            </p>

            <form onSubmit={handlePinGateSubmit} className="stack-md">
              <input
                type="text"
                inputMode="numeric"
                className="pin-code-input"
                placeholder="• • • •"
                value={pinGateInput}
                onChange={(e) => setPinGateInput(e.target.value)}
                maxLength={12}
                autoFocus
              />
              {pinGateError ? <div className="alert-banner alert-red">{pinGateError}</div> : null}
              <button
                type="submit"
                className="btn btn-primary btn-full"
                disabled={pinChecking || !pinGateInput.trim()}
              >
                {pinChecking ? (
                  <Loader2 size={16} className="spin" />
                ) : (
                  <>
                    Unlock Songbook <ArrowRight size={16} />
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="hero-header">
        <div className="hero-glow" aria-hidden="true" />
        <div className="hero-inner">
          <div className="brand-row">
            <div className="logo-ring">
              <img src="./curzaoke-gold.jpg" alt="Curzaoke" className="brand-logo-img" />
            </div>
            <div className="brand-copy">
              <div className="brand-kicker">THE CURZAOKE COLLECTION</div>
              <h1 className="brand-title">{djName}</h1>
              <div className="brand-tagline">everybody&apos;s a star</div>
            </div>
          </div>

          <div className="hero-meta-bar">
            <div className="hero-stat">
              <Mic2 size={13} className="text-gold" />
              <span>
                {gig?.venueName ? `${gig.venueName} • ` : ''}
                <strong>{tracks.length.toLocaleString()}</strong> tracks ready
              </span>
            </div>

            {!apiOnline ? (
              <span className="pill pill-amber">Reconnecting…</span>
            ) : acceptingRequests ? (
              <span className="pill pill-live">
                <span className="live-dot" /> Requests Live
              </span>
            ) : (
              <span className="pill pill-red">
                <AlertCircle size={12} /> Requests Paused
              </span>
            )}
          </div>
        </div>
      </header>

      <nav className="tab-bar" aria-label="Primary">
        <button
          type="button"
          className={`tab-btn ${tab === 'library' ? 'active' : ''}`}
          onClick={() => setTab('library')}
        >
          <Search size={16} /> Songbook
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'new' ? 'active' : ''}`}
          onClick={() => setTab('new')}
        >
          <Sparkles size={16} /> Request New
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'mine' ? 'active' : ''}`}
          onClick={() => setTab('mine')}
        >
          <ListMusic size={16} /> My Requests
          {activePendingOrApproved > 0 ? (
            <span className="badge">{activePendingOrApproved}</span>
          ) : null}
        </button>
      </nav>

      <main className="main-content view-transition" key={tab}>
        {tab === 'library' ? (
          <div className="stack-md">
            <div className="search-box search-box-lg">
              <Search size={18} className="search-icon" />
              <input
                type="search"
                placeholder="Search artist or song title…"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setVisibleCount(50);
                }}
              />
              {query ? (
                <button
                  type="button"
                  className="clear-btn"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                >
                  <X size={16} />
                </button>
              ) : null}
            </div>

            {catalogLoading ? (
              <div className="empty-state">Loading Curzaoke Collection…</div>
            ) : catalogError ? (
              <div className="alert-banner alert-red">Could not load songbook: {catalogError}</div>
            ) : filteredTracks.length === 0 ? (
              <div className="empty-state">
                <Sparkles size={34} className="text-amber" />
                <h3>Not in the songbook yet!</h3>
                <p className="muted-text">
                  No match for &ldquo;{query}&rdquo;. You can still search &amp; preview a karaoke
                  version on YouTube for the DJ!
                </p>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setTab('new')}
                >
                  <Sparkles size={16} /> Request &ldquo;{query}&rdquo;
                </button>
              </div>
            ) : (
              <>
                <div className="results-meta">
                  <span>
                    {query
                      ? `Showing ${filteredTracks.length} match${filteredTracks.length === 1 ? '' : 'es'}`
                      : `Browsing ${tracks.length.toLocaleString()} songs`}
                  </span>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => setTab('new')}
                  >
                    Song missing? Request new →
                  </button>
                </div>

                <div className="track-list">
                  {filteredTracks.map((track) => (
                    <div key={track.id} className="track-row">
                      <div className="track-info">
                        <div className="track-title">{track.title}</div>
                        <div className="track-artist">
                          {track.artist}
                          {track.brand ? <span className="brand-chip">{track.brand}</span> : null}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => {
                          setCustomDraft(null);
                          setSelectedTrack(track);
                        }}
                        disabled={!acceptingRequests}
                      >
                        Request
                      </button>
                    </div>
                  ))}
                </div>

                {filteredTracks.length >= visibleCount && tracks.length > visibleCount ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-full"
                    onClick={() => setVisibleCount((c) => c + 60)}
                  >
                    Load more songs
                  </button>
                ) : null}
              </>
            )}
          </div>
        ) : null}

        {tab === 'new' ? (
          <MissingRequest
            gigId={gigId}
            guestUid={guestUid}
            relayOnline={relayOnline}
            acceptingRequests={acceptingRequests}
            initialQuery={query}
            onPickDraft={(draft) => {
              setSelectedTrack(null);
              setCustomDraft(draft);
            }}
          />
        ) : null}

        {tab === 'mine' ? (
          <MyRequests requests={myRequests} onCancel={handleCancelRequest} />
        ) : null}
      </main>

      {toast ? (
        <div className="toast">
          <CheckCircle2 size={16} />
          <span>{toast}</span>
        </div>
      ) : null}

      <RequestModal
        track={selectedTrack}
        customDraft={customDraft}
        pinRequired={pinRequired && !pinVerified}
        acceptingRequests={acceptingRequests}
        initialSingerName={savedSingerName}
        initialPin={savedPin}
        onClose={() => {
          setSelectedTrack(null);
          setCustomDraft(null);
        }}
        onSubmit={handleRequestSubmit}
      />
    </div>
  );
};

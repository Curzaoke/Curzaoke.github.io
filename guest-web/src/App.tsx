import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  Play,
  Square,
  Volume2,
} from 'lucide-react';
import type { GigPublicDoc, PublicTrack, SongRequestDoc } from '@karaoke-desk/shared';
import { buildSearchIndex, searchTracks } from './lib/search';
import {
  cancelPendingRequest,
  fetchAdFreePreview,
  fetchCatalog,
  fetchGigStatus,
  fetchMyRequests,
  getGigIdFromUrl,
  getOrCreateGuestUid,
  submitSongRequest,
  verifyGigPin,
} from './lib/api';
import { CurzaokeMark } from './components/CurzaokeMark';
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

  // Ad-free Songbook preview player
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [previewTrack, setPreviewTrack] = useState<{
    id: string;
    title: string;
    artist: string;
    artworkUrl?: string;
  } | null>(null);
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);
  const [previewProgress, setPreviewProgress] = useState(0);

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

  const stopSongbookPreview = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
    }
    setPreviewTrack(null);
    setLoadingPreviewId(null);
    setPreviewProgress(0);
  };

  useEffect(() => () => stopSongbookPreview(), []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const decoded = await fetchCatalog(gigId);
        if (!active) return;
        setTracks(decoded.tracks);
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
      setMyRequests(reqs);

      if (!g.pinRequired) {
        setPinVerified(true);
        setPinChecking(false);
        return;
      }

      const urlPin = readPinFromUrl();
      const candidatePin = urlPin || sessionStorage.getItem('kd_gig_pin') || '';
      if (candidatePin) {
        const ok = await verifyGigPin(gigId, candidatePin);
        if (ok) {
          sessionStorage.setItem('kd_gig_pin', candidatePin);
          setSavedPin(candidatePin);
          setPinVerified(true);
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

  useEffect(() => {
    refreshLiveState();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshLiveState();
      }
    }, 5000);
    return () => window.clearInterval(timer);
  }, [refreshLiveState]);

  const handleToggleSongbookPreview = async (track: PublicTrack) => {
    if (previewTrack?.id === track.id) {
      stopSongbookPreview();
      return;
    }
    stopSongbookPreview();
    setLoadingPreviewId(track.id);
    try {
      const res = await fetchAdFreePreview(gigId, `${track.artist} ${track.title}`);
      if (!res.previewUrl) {
        showToast('No 30s audio preview available for this track.');
        setLoadingPreviewId(null);
        return;
      }
      const audio = new Audio(res.previewUrl);
      audioRef.current = audio;
      audio.ontimeupdate = () => {
        if (audio.duration > 0) {
          setPreviewProgress(Math.min(100, (audio.currentTime / audio.duration) * 100));
        }
      };
      audio.onended = () => stopSongbookPreview();
      await audio.play();
      setPreviewTrack({
        id: track.id,
        title: track.title,
        artist: track.artist,
        artworkUrl: res.artworkUrl,
      });
    } catch {
      showToast('Could not play audio preview.');
    } finally {
      setLoadingPreviewId(null);
    }
  };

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
        setPinGateError('Incorrect Venue PIN — check the karaoke screen or ask the DJ!');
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
    stopSongbookPreview();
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
    showToast(`Sent "${payload.songTitle}" to Curzaoke!`);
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

  // VIP Venue PIN Gate Screen
  if (pinRequired && !pinVerified) {
    return (
      <div className="pin-gate-shell">
        <div className="pin-gate-card">
          <div className="stage-spotlight" aria-hidden="true" />
          <div className="pin-gate-inner">
            <CurzaokeMark size="lg" />

            <div className="pin-gate-divider" />

            <div className="pin-gate-prompt">
              <Lock size={15} className="text-gold" />
              <span>Tonight&apos;s Venue PIN</span>
            </div>
            <p className="muted-text" style={{ marginBottom: 18 }}>
              Enter the PIN shown on the karaoke screen—or scan the live venue QR code to walk
              straight in.
            </p>

            <form onSubmit={handlePinGateSubmit} className="stack-md" style={{ width: '100%' }}>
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
                    Enter Curzaoke Collection <ArrowRight size={16} />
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
        <div className="stage-spotlight" aria-hidden="true" />
        <div className="hero-inner">
          <CurzaokeMark
            size="md"
            subtitle={gig?.venueName ? gig.venueName : 'THE CURZAOKE COLLECTION'}
          />

          <div className="hero-meta-bar">
            <div className="hero-stat">
              <Mic2 size={13} className="text-gold" />
              <span>
                <strong>{tracks.length.toLocaleString()}</strong> songs ready to sing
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
          onClick={() => {
            setTab('library');
          }}
        >
          <Search size={15} /> Songbook
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'new' ? 'active' : ''}`}
          onClick={() => {
            stopSongbookPreview();
            setTab('new');
          }}
        >
          <Sparkles size={15} /> Request New
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'mine' ? 'active' : ''}`}
          onClick={() => {
            stopSongbookPreview();
            setTab('mine');
          }}
        >
          <ListMusic size={15} /> My Queue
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
                  <X size={15} />
                </button>
              ) : null}
            </div>

            {catalogLoading ? (
              <div className="empty-state">Loading the Curzaoke Collection…</div>
            ) : catalogError ? (
              <div className="alert-banner alert-red">Could not load songbook: {catalogError}</div>
            ) : filteredTracks.length === 0 ? (
              <div className="empty-state">
                <Sparkles size={34} className="text-gold" />
                <h3>Not in the songbook yet!</h3>
                <p className="muted-text">
                  No match for &ldquo;{query}&rdquo;. Search &amp; preview any track ad-free and
                  send it straight to the DJ!
                </p>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setTab('new')}
                >
                  <Sparkles size={15} /> Find &ldquo;{query}&rdquo;
                </button>
              </div>
            ) : (
              <>
                <div className="results-meta">
                  <span>
                    {query
                      ? `${filteredTracks.length} match${filteredTracks.length === 1 ? '' : 'es'}`
                      : `${tracks.length.toLocaleString()} songs in collection`}
                  </span>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => setTab('new')}
                  >
                    Can&apos;t see your song? Request it →
                  </button>
                </div>

                <div className="track-list">
                  {filteredTracks.map((track) => {
                    const isPlaying = previewTrack?.id === track.id;
                    const isLoading = loadingPreviewId === track.id;
                    return (
                      <div
                        key={track.id}
                        className={`track-row ${isPlaying ? 'track-row-playing' : ''}`}
                      >
                        <button
                          type="button"
                          className={`play-circle ${isPlaying ? 'playing' : ''}`}
                          onClick={() => handleToggleSongbookPreview(track)}
                          disabled={isLoading}
                          aria-label={isPlaying ? 'Stop preview' : 'Play 30s ad-free preview'}
                          title="30s ad-free preview"
                        >
                          {isLoading ? (
                            <Loader2 size={14} className="spin" />
                          ) : isPlaying ? (
                            <Square size={12} fill="currentColor" />
                          ) : (
                            <Play size={13} fill="currentColor" style={{ marginLeft: 2 }} />
                          )}
                        </button>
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
                          Sing
                        </button>
                      </div>
                    );
                  })}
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

      {/* Sleek Floating Ad-Free Mini Player */}
      {previewTrack ? (
        <div className="mini-player">
          <div className="mini-player-top">
            {previewTrack.artworkUrl ? (
              <img src={previewTrack.artworkUrl} alt="" className="mini-art" />
            ) : (
              <div className="mini-art mini-art-fallback">
                <Volume2 size={16} />
              </div>
            )}
            <div className="mini-copy">
              <div className="mini-title">{previewTrack.title}</div>
              <div className="mini-sub">{previewTrack.artist} • 30s Ad-Free Preview</div>
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={stopSongbookPreview}
              aria-label="Stop preview"
            >
              <X size={16} />
            </button>
          </div>
          <div className="audio-progress-track">
            <div className="audio-progress-fill" style={{ width: `${previewProgress}%` }} />
          </div>
        </div>
      ) : null}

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

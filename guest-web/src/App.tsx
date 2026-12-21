import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Mic2,
  Search,
  Sparkles,
  ListMusic,
  X,
  CheckCircle2,
  AlertCircle,
  Radio,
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
} from './lib/api';
import { RequestModal } from './components/RequestModal';
import { MissingRequest } from './components/MissingRequest';
import { MyRequests } from './components/MyRequests';

type Tab = 'library' | 'new' | 'mine';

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
  const [savedPin, setSavedPin] = useState(() => sessionStorage.getItem('kd_gig_pin') ?? '');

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
    } catch {
      setApiOnline(false);
    }
  }, [gigId, guestUid]);

  // Poll live gig status & guest's own requests while tab is visible
  useEffect(() => {
    refreshLiveState();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshLiveState();
      }
    }, 4500);
    return () => window.clearInterval(timer);
  }, [refreshLiveState]);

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
    if (payload.pin) {
      sessionStorage.setItem('kd_gig_pin', payload.pin);
      setSavedPin(payload.pin);
    }

    const created = await submitSongRequest(gigId, {
      guestUid,
      ...payload,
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
              <div className="empty-state">Loading DJ songbook…</div>
            ) : catalogError ? (
              <div className="alert-banner alert-red">Could not load songbook: {catalogError}</div>
            ) : filteredTracks.length === 0 ? (
              <div className="empty-state">
                <Sparkles size={34} className="text-amber" />
                <h3>Not in the songbook yet!</h3>
                <p className="muted-text">
                  No match for &ldquo;{query}&rdquo;. You can still request it and find a karaoke
                  version on YouTube for the DJ.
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
        pinRequired={pinRequired}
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

import React, { useEffect, useRef, useState } from 'react';
import {
  Search,
  Youtube,
  ExternalLink,
  Sparkles,
  Loader2,
  Music2,
  Play,
  Square,
  RotateCcw,
  Film,
  Info,
} from 'lucide-react';
import { cleanYouTubeKaraokeTitle, type YouTubeSearchResult } from '@karaoke-desk/shared';
import { requestKaraokeSnippet, searchYouTubeKaraokeHybrid } from '../lib/api';

interface MissingRequestProps {
  gigId: string;
  guestUid: string;
  relayOnline: boolean;
  acceptingRequests: boolean;
  initialQuery?: string;
  onPickDraft: (draft: {
    artist: string;
    title: string;
    youtubeUrl: string;
    youtubeTitle: string;
    isManual?: boolean;
  }) => void;
}

export const MissingRequest: React.FC<MissingRequestProps> = ({
  gigId,
  guestUid,
  relayOnline,
  acceptingRequests,
  initialQuery = '',
  onPickDraft,
}) => {
  const [ytQuery, setYtQuery] = useState(initialQuery);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [results, setResults] = useState<YouTubeSearchResult[]>([]);

  // TubeChop-style 20s ad-free karaoke video snippet player state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [playingVideoId, setPlayingVideoId] = useState<string | null>(null);
  const [snippetUrl, setSnippetUrl] = useState<string | null>(null);
  const [snippetIsTrimmed, setSnippetIsTrimmed] = useState(false);
  const [snippetStartSec, setSnippetStartSec] = useState(0);
  const [snippetElapsed, setSnippetElapsed] = useState(0);
  const [snippetEnded, setSnippetEnded] = useState(false);
  const [needsTapToPlay, setNeedsTapToPlay] = useState(false);
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);
  const [previewNotice, setPreviewNotice] = useState('');

  const SNIPPET_SECONDS = 20;

  const [manualArtist, setManualArtist] = useState('');
  const [manualTitle, setManualTitle] = useState(initialQuery);
  const [manualUrl, setManualUrl] = useState('');

  const stopPreview = () => {
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.removeAttribute('src');
      videoRef.current.load();
    }
    setPlayingVideoId(null);
    setSnippetUrl(null);
    setSnippetIsTrimmed(false);
    setSnippetStartSec(0);
    setSnippetElapsed(0);
    setSnippetEnded(false);
    setNeedsTapToPlay(false);
    setLoadingPreviewId(null);
  };

  useEffect(() => {
    return () => {
      stopPreview();
    };
  }, []);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ytQuery.trim()) return;
    stopPreview();
    setSearching(true);
    setSearchError('');
    setPreviewNotice('');
    try {
      const matches = await searchYouTubeKaraokeHybrid(
        gigId,
        guestUid,
        ytQuery.trim(),
        relayOnline
      );
      setResults(matches);
      if (matches.length === 0) {
        setSearchError(
          'No karaoke matches found — try different keywords or submit your song manually below.'
        );
      }
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setSearching(false);
    }
  };

  const handleToggleKaraokeClip = async (item: YouTubeSearchResult) => {
    setPreviewNotice('');
    if (playingVideoId === item.videoId) {
      stopPreview();
      return;
    }

    stopPreview();
    setLoadingPreviewId(item.videoId);
    try {
      const clip = await requestKaraokeSnippet(gigId, item.videoId);
      setSnippetUrl(clip.streamUrl);
      setSnippetIsTrimmed(clip.isTrimmed);
      setSnippetStartSec(clip.isTrimmed ? 0 : 30);
      setSnippetElapsed(0);
      setSnippetEnded(false);
      setPlayingVideoId(item.videoId);
    } catch (err) {
      setPreviewNotice(
        err instanceof Error
          ? err.message
          : 'Could not load 20s karaoke clip — tap the YouTube icon or tap Request!'
      );
    } finally {
      setLoadingPreviewId(null);
    }
  };

  const handleReplayClip = () => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = snippetStartSec;
    setSnippetElapsed(0);
    setSnippetEnded(false);
    v.play().catch(() => {});
  };

  const handleSelectYouTubeResult = (item: YouTubeSearchResult) => {
    stopPreview();
    const { artist, title } = cleanYouTubeKaraokeTitle(item.title, item.channel);

    onPickDraft({
      artist,
      title: title || item.title,
      youtubeUrl: item.url,
      youtubeTitle: item.title,
      isManual: false,
    });
  };

  const handleManualContinue = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualTitle.trim()) return;
    stopPreview();
    onPickDraft({
      artist: manualArtist.trim(),
      title: manualTitle.trim(),
      youtubeUrl: manualUrl.trim(),
      youtubeTitle: '',
      isManual: true,
    });
  };

  const openExternalYouTube = () => {
    const q = encodeURIComponent(`${manualArtist} ${manualTitle || ytQuery} karaoke`.trim());
    window.open(`https://www.youtube.com/results?search_query=${q}`, '_blank', 'noopener');
  };

  return (
    <div className="stack-lg">
      <div className="card">
        <div className="card-header">
          <div className="card-title-icon">
            <Youtube size={18} className="text-rose" />
            <h2>Find &amp; Preview Any Karaoke Song</h2>
          </div>
          <span className="pill pill-live">
            <span className="live-dot" /> 24/7 Search Ready
          </span>
        </div>

        <p className="muted-text">
          Search for any karaoke track not yet in the collection. Tap <strong>20s Clip</strong> to
          watch an <strong>ad-free 20-second snippet</strong> of the actual karaoke video, then tap{' '}
          <strong>Request</strong> to send it straight to the DJ booth!
        </p>

        <form onSubmit={handleSearch} className="inline-search">
          <div className="search-box">
            <Search size={17} className="search-icon" />
            <input
              type="text"
              placeholder="e.g. Chappell Roan Pink Pony Club"
              value={ytQuery}
              onChange={(e) => setYtQuery(e.target.value)}
              maxLength={120}
            />
          </div>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={searching || !ytQuery.trim() || !acceptingRequests}
          >
            {searching ? <Loader2 size={16} className="spin" /> : 'Search'}
          </button>
        </form>

        {searchError ? <div className="alert-banner alert-amber" style={{ marginTop: 10 }}>{searchError}</div> : null}
        {previewNotice ? <div className="alert-banner alert-amber" style={{ marginTop: 10 }}>{previewNotice}</div> : null}

        {results.length > 0 ? (
          <div className="yt-results">
            {results.map((item) => {
              const isPlaying = playingVideoId === item.videoId;
              const isLoadingPreview = loadingPreviewId === item.videoId;
              return (
                <div key={item.videoId} className="yt-card-wrap">
                  <div className="yt-card">
                    {item.thumbnail ? (
                      <img src={item.thumbnail} alt="" className="yt-thumb" loading="lazy" />
                    ) : (
                      <div className="yt-thumb yt-thumb-placeholder">
                        <Music2 size={20} />
                      </div>
                    )}
                    <div className="yt-info">
                      <div className="yt-title">{item.title}</div>
                      <div className="yt-meta">
                        <span>{item.channel}</span>
                        {item.duration ? <span>• {item.duration}</span> : null}
                      </div>
                    </div>
                    <div className="yt-btn-group">
                      <button
                        type="button"
                        className={`btn btn-xs ${isPlaying ? 'btn-secondary' : 'btn-ghost'}`}
                        onClick={() => handleToggleKaraokeClip(item)}
                        disabled={isLoadingPreview}
                        title="Watch 20-second ad-free karaoke video snippet"
                      >
                        {isLoadingPreview ? (
                          <Loader2 size={12} className="spin" />
                        ) : isPlaying ? (
                          <Square size={12} />
                        ) : (
                          <Play size={12} />
                        )}
                        {isLoadingPreview ? 'Clipping…' : isPlaying ? 'Stop' : '20s Clip'}
                      </button>
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-xs btn-ghost"
                        title="Open full video on YouTube"
                        style={{ textDecoration: 'none' }}
                      >
                        <ExternalLink size={12} />
                      </a>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => handleSelectYouTubeResult(item)}
                        disabled={!acceptingRequests}
                      >
                        Request
                      </button>
                    </div>
                  </div>

                  {isLoadingPreview ? (
                    <div className="tubechop-loading">
                      <Loader2 size={14} className="spin text-gold" />
                      <span>Preparing ad-free 20s karaoke video snippet from the DJ booth… (~4s)</span>
                    </div>
                  ) : null}

                  {isPlaying && snippetUrl ? (
                    <div className="tubechop-box">
                      <video
                        ref={videoRef}
                        src={snippetUrl}
                        className="tubechop-video"
                        playsInline
                        autoPlay
                        controls={false}
                        onLoadedMetadata={(e) => {
                          const v = e.currentTarget;
                          const start = !snippetIsTrimmed && v.duration > 42 ? 30 : 0;
                          setSnippetStartSec(start);
                          v.currentTime = start;
                          v.play()
                            .then(() => setNeedsTapToPlay(false))
                            .catch(() => setNeedsTapToPlay(true));
                        }}
                        onPlay={() => setNeedsTapToPlay(false)}
                        onTimeUpdate={(e) => {
                          const v = e.currentTarget;
                          const elapsed = Math.max(0, v.currentTime - snippetStartSec);
                          if (elapsed >= SNIPPET_SECONDS) {
                            v.pause();
                            setSnippetElapsed(SNIPPET_SECONDS);
                            setSnippetEnded(true);
                          } else {
                            setSnippetElapsed(elapsed);
                          }
                        }}
                        onEnded={() => {
                          setSnippetElapsed(SNIPPET_SECONDS);
                          setSnippetEnded(true);
                        }}
                      />
                      <div className="tubechop-bar">
                        <div className="tubechop-meta">
                          <span className="label-inline">
                            <Film size={13} className="text-gold" />
                            Ad-Free Karaoke Clip • {Math.floor(snippetElapsed)}s / {SNIPPET_SECONDS}s
                          </span>
                          <div className="tubechop-actions">
                            {needsTapToPlay ? (
                              <button
                                type="button"
                                className="btn btn-xs btn-primary"
                                onClick={handleReplayClip}
                              >
                                <Play size={12} /> Tap to Play
                              </button>
                            ) : null}
                            {snippetEnded ? (
                              <button
                                type="button"
                                className="btn btn-xs btn-secondary"
                                onClick={handleReplayClip}
                              >
                                <RotateCcw size={12} /> Replay 20s
                              </button>
                            ) : null}
                            <button
                              type="button"
                              className="btn btn-xs btn-primary"
                              disabled={!acceptingRequests}
                              onClick={() => handleSelectYouTubeResult(item)}
                            >
                              Request This
                            </button>
                          </div>
                        </div>
                        <div className="audio-progress-track">
                          <div
                            className="audio-progress-fill"
                            style={{
                              width: `${Math.min(100, (snippetElapsed / SNIPPET_SECONDS) * 100)}%`,
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : null}
      </div>

      <div className="card">
        <div className="card-header">
          <div className="card-title-icon">
            <Sparkles size={18} className="text-amber" />
            <h2>Manual Song Request</h2>
          </div>
        </div>

        <div className="manual-disclaimer">
          <Info size={16} className="text-gold" style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Future Curzaoke Request Notice:</strong> The DJ will do their best to hunt down
            a clean karaoke track for your request, but there&apos;s{' '}
            <strong>no guarantee</strong> — and manual requests are sourced for the{' '}
            <strong>next Curzaoke night, not tonight&apos;s show</strong>.
          </div>
        </div>

        <form onSubmit={handleManualContinue} className="stack-md">
          <label className="field">
            <span>Artist</span>
            <input
              type="text"
              placeholder="e.g. Taylor Swift"
              value={manualArtist}
              onChange={(e) => setManualArtist(e.target.value)}
              maxLength={160}
            />
          </label>

          <label className="field">
            <span>Song Title *</span>
            <input
              type="text"
              placeholder="e.g. Cruel Summer"
              value={manualTitle}
              onChange={(e) => setManualTitle(e.target.value)}
              maxLength={160}
              required
            />
          </label>

          <label className="field">
            <span>YouTube Karaoke Link (Optional)</span>
            <input
              type="url"
              placeholder="https://www.youtube.com/watch?v=..."
              value={manualUrl}
              onChange={(e) => setManualUrl(e.target.value)}
              maxLength={300}
            />
          </label>

          <div className="row-between">
            <button type="button" className="btn btn-ghost btn-sm" onClick={openExternalYouTube}>
              <ExternalLink size={14} /> Find on YouTube
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={!manualTitle.trim() || !acceptingRequests}
            >
              Continue to Request
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

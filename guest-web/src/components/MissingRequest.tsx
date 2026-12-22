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
  Volume2,
} from 'lucide-react';
import type { YouTubeSearchResult } from '@karaoke-desk/shared';
import { fetchAdFreePreview, searchYouTubeKaraokeHybrid } from '../lib/api';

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

  // Ad-free native HTML5 audio preview state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playingVideoId, setPlayingVideoId] = useState<string | null>(null);
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);
  const [previewProgress, setPreviewProgress] = useState(0);
  const [previewNotice, setPreviewNotice] = useState('');

  const [manualArtist, setManualArtist] = useState('');
  const [manualTitle, setManualTitle] = useState(initialQuery);
  const [manualUrl, setManualUrl] = useState('');

  const stopPreview = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
    }
    setPlayingVideoId(null);
    setLoadingPreviewId(null);
    setPreviewProgress(0);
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

  const handleToggleAdFreePreview = async (item: YouTubeSearchResult) => {
    setPreviewNotice('');
    if (playingVideoId === item.videoId) {
      stopPreview();
      return;
    }

    stopPreview();
    setLoadingPreviewId(item.videoId);
    try {
      const preview = await fetchAdFreePreview(gigId, item.title);
      if (!preview.previewUrl) {
        setPreviewNotice(
          'No ad-free audio clip found for this exact title — tap the YouTube icon to view it directly.'
        );
        setLoadingPreviewId(null);
        return;
      }

      const audio = new Audio(preview.previewUrl);
      audioRef.current = audio;
      audio.ontimeupdate = () => {
        if (audio.duration > 0) {
          setPreviewProgress(Math.min(100, (audio.currentTime / audio.duration) * 100));
        }
      };
      audio.onended = () => {
        setPlayingVideoId(null);
        setPreviewProgress(0);
      };
      audio.onerror = () => {
        setPlayingVideoId(null);
        setLoadingPreviewId(null);
      };

      await audio.play();
      setPlayingVideoId(item.videoId);
    } catch {
      setPreviewNotice('Could not play audio preview on this device.');
    } finally {
      setLoadingPreviewId(null);
    }
  };

  const handleSelectYouTubeResult = (item: YouTubeSearchResult) => {
    stopPreview();
    const cleaned = item.title
      .replace(/\(?\b(karaoke|with lyrics|instrumental|hd|hq|official)\b\)?/gi, '')
      .replace(/\[[^\]]*\]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const parts = cleaned.split(/\s+[-–—]\s+/);
    const artist = parts.length >= 2 ? parts[0].trim() : '';
    const title = parts.length >= 2 ? parts.slice(1).join(' - ').trim() : cleaned || item.title;

    onPickDraft({
      artist,
      title,
      youtubeUrl: item.url,
      youtubeTitle: item.title,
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
          Search for any song not yet in the collection. Tap <strong>Preview</strong> for an instant
          30-second <strong>ad-free</strong> song preview, then tap <strong>Request</strong> to send
          the exact karaoke link straight to the DJ!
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
                        onClick={() => handleToggleAdFreePreview(item)}
                        disabled={isLoadingPreview}
                        title="Play 30-second ad-free audio preview"
                      >
                        {isLoadingPreview ? (
                          <Loader2 size={12} className="spin" />
                        ) : isPlaying ? (
                          <Square size={12} />
                        ) : (
                          <Play size={12} />
                        )}
                        {isPlaying ? 'Stop' : 'Preview'}
                      </button>
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-xs btn-ghost"
                        title="Open video on YouTube"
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

                  {isPlaying ? (
                    <div className="audio-preview-bar">
                      <div className="audio-preview-meta">
                        <Volume2 size={13} className="text-gold" />
                        <span>Playing 30s ad-free preview…</span>
                      </div>
                      <div className="audio-progress-track">
                        <div
                          className="audio-progress-fill"
                          style={{ width: `${previewProgress}%` }}
                        />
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

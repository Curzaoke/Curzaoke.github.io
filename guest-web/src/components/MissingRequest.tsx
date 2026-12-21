import React, { useState } from 'react';
import {
  Search,
  Youtube,
  ExternalLink,
  Sparkles,
  Loader2,
  Music2,
  Play,
  Square,
} from 'lucide-react';
import type { YouTubeSearchResult } from '@karaoke-desk/shared';
import { searchYouTubeViaRelay } from '../lib/api';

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
  const [previewVideoId, setPreviewVideoId] = useState<string | null>(null);

  const [manualArtist, setManualArtist] = useState('');
  const [manualTitle, setManualTitle] = useState(initialQuery);
  const [manualUrl, setManualUrl] = useState('');

  const handleRelaySearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ytQuery.trim()) return;
    setSearching(true);
    setSearchError('');
    setPreviewVideoId(null);
    try {
      const matches = await searchYouTubeViaRelay(gigId, guestUid, ytQuery.trim());
      setResults(matches);
      if (matches.length === 0) {
        setSearchError('No karaoke versions found — try different keywords or submit manually below.');
      }
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setSearching(false);
    }
  };

  const handleSelectYouTubeResult = (item: YouTubeSearchResult) => {
    setPreviewVideoId(null);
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
    onPickDraft({
      artist: manualArtist.trim(),
      title: manualTitle.trim(),
      youtubeUrl: manualUrl.trim(),
      youtubeTitle: '',
    });
  };

  const openExternalYouTube = () => {
    const q = encodeURIComponent(
      `${manualArtist} ${manualTitle || ytQuery} karaoke`.trim()
    );
    window.open(`https://www.youtube.com/results?search_query=${q}`, '_blank', 'noopener');
  };

  return (
    <div className="stack-lg">
      <div className="card">
        <div className="card-header">
          <div className="card-title-icon">
            <Youtube size={18} className="text-rose" />
            <h2>Find &amp; Preview Karaoke on YouTube</h2>
          </div>
          <span className={`pill ${relayOnline ? 'pill-green' : 'pill-muted'}`}>
            {relayOnline ? 'Live Search Online' : 'Manual Mode'}
          </span>
        </div>

        <p className="muted-text">
          Can&apos;t see your song in the Curzaoke Collection? Search below, tap{' '}
          <strong>Preview</strong> to listen for a few seconds and make sure it&apos;s the right
          track, then tap <strong>Request</strong>!
        </p>

        {relayOnline ? (
          <>
            <form onSubmit={handleRelaySearch} className="inline-search">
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

            {searchError ? <div className="alert-banner alert-amber">{searchError}</div> : null}

            {results.length > 0 ? (
              <div className="yt-results">
                {results.map((item) => {
                  const isPreviewing = previewVideoId === item.videoId;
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
                            className={`btn btn-xs ${isPreviewing ? 'btn-secondary' : 'btn-ghost'}`}
                            onClick={() =>
                              setPreviewVideoId(isPreviewing ? null : item.videoId)
                            }
                            title="Listen to a quick preview"
                          >
                            {isPreviewing ? <Square size={12} /> : <Play size={12} />}
                            {isPreviewing ? 'Stop' : 'Preview'}
                          </button>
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

                      {isPreviewing ? (
                        <div className="yt-preview-box">
                          <iframe
                            src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(
                              item.videoId
                            )}?autoplay=1&start=20&rel=0&modestbranding=1`}
                            title={`Preview: ${item.title}`}
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                          />
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : null}
          </>
        ) : (
          <div className="relay-offline-box">
            <span>
              Live in-app YouTube search activates automatically while the DJ&apos;s laptop is
              connected. You can still search YouTube or type your request below!
            </span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={openExternalYouTube}>
              <ExternalLink size={14} /> Search YouTube
            </button>
          </div>
        )}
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

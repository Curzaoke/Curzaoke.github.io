import React, { useMemo, useRef, useState } from 'react';
import {
  Search,
  Youtube,
  DownloadCloud,
  Play,
  Square,
  RotateCcw,
  Volume2,
  GripVertical,
  Send,
  FolderOpen,
  ExternalLink,
  Loader2,
  CheckCircle2,
  UserPlus,
  Disc3,
} from 'lucide-react';
import {
  cleanYouTubeKaraokeTitle,
  groupDuplicateTracks,
  normalizeForSearch,
  type GroupedTrack,
  type LocalTrack,
  type YouTubeSearchResult,
} from '@karaoke-desk/shared';

interface DjSearchPageProps {
  tracks: LocalTrack[];
  hasCommandTemplate: boolean;
  onDownloadComplete: (meta: {
    artist: string;
    title: string;
    filePath: string;
    youtubeUrl: string;
    singerName?: string;
  }) => Promise<void>;
  onAddLocalToQueue: (track: LocalTrack, singerName: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

export const DjSearchPage: React.FC<DjSearchPageProps> = ({
  tracks,
  hasCommandTemplate,
  onDownloadComplete,
  onAddLocalToQueue,
  onNotify,
}) => {
  const [query, setQuery] = useState('');
  const [walkupSinger, setWalkupSinger] = useState('');
  const [ytSearching, setYtSearching] = useState(false);
  const [ytResults, setYtResults] = useState<YouTubeSearchResult[]>([]);
  const [ytError, setYtError] = useState('');

  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadedPathById, setDownloadedPathById] = useState<Record<string, string>>({});

  // Fast ad-free 20s karaoke audio preview
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [previewStreamUrl, setPreviewStreamUrl] = useState<string | null>(null);
  const [previewStartSec, setPreviewStartSec] = useState(30);
  const [previewElapsed, setPreviewElapsed] = useState(0);
  const [previewEnded, setPreviewEnded] = useState(false);
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const SNIPPET_SECONDS = 20;

  const stopPreview = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
    }
    setPreviewId(null);
    setPreviewStreamUrl(null);
    setPreviewElapsed(0);
    setPreviewEnded(false);
    setLoadingPreviewId(null);
  };

  const groupedTracks = useMemo(() => groupDuplicateTracks(tracks), [tracks]);

  const localMatches = useMemo(() => {
    const q = normalizeForSearch(query);
    if (q.length < 2) return [] as GroupedTrack<LocalTrack>[];
    const tokens = q.split(' ').filter(Boolean);
    const out: GroupedTrack<LocalTrack>[] = [];
    for (const g of groupedTracks) {
      const hay = normalizeForSearch(
        `${g.primary.artist} ${g.primary.title} ${g.brands.join(' ')}`
      );
      if (tokens.every((tok) => hay.includes(tok))) {
        out.push(g);
        if (out.length >= 12) break;
      }
    }
    return out;
  }, [groupedTracks, query]);

  const handleSearchYouTube = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    stopPreview();
    setYtSearching(true);
    setYtError('');
    try {
      const res = await window.karaokeApi.searchYouTube(query.trim(), 8);
      setYtResults(res);
      if (res.length === 0) {
        setYtError('No karaoke matches found — try different keywords.');
      }
    } catch (err) {
      setYtError(err instanceof Error ? err.message : 'YouTube search failed.');
    } finally {
      setYtSearching(false);
    }
  };

  const handleTogglePreview = async (item: YouTubeSearchResult) => {
    if (previewId === item.videoId) {
      stopPreview();
      return;
    }
    stopPreview();
    setLoadingPreviewId(item.videoId);
    setYtError('');
    try {
      const res = await window.karaokeApi.getDirectKaraokeStream(item.url);
      setPreviewStartSec(res.durationSec > 45 ? 14 : 0);
      setPreviewStreamUrl(res.streamUrl);
      setPreviewId(item.videoId);
      setPreviewElapsed(0);
      setPreviewEnded(false);
    } catch (err) {
      // Graceful fallback: if YouTube asks to sign in / bot-check, play the instant ad-free song sample instead!
      const msg = err instanceof Error ? err.message : '';
      try {
        const cleaned = cleanYouTubeKaraokeTitle(item.title, item.channel);
        const q = `${cleaned.artist} ${cleaned.title}`.trim() || item.title;
        const fallback = await window.karaokeApi.lookupAdFreePreview(q);
        if (fallback.previewUrl) {
          setPreviewStartSec(0);
          setPreviewStreamUrl(fallback.previewUrl);
          setPreviewId(item.videoId);
          setPreviewElapsed(0);
          setPreviewEnded(false);
          if (/sign in|bot|login/i.test(msg)) {
            onNotify(
              'Playing ad-free song sample (YouTube asked for sign-in — set YouTube Sign-In Helper in Settings for direct karaoke clips).'
            );
          }
          return;
        }
      } catch {
        // show error below
      }
      setYtError(
        /sign in|bot|login/i.test(msg)
          ? 'YouTube asked to sign in to confirm you are not a bot — choose Firefox (or a cookies.txt file) in Settings → YouTube Sign-In Helper.'
          : msg || 'Could not preview video — check yt-dlp in Settings.'
      );
    } finally {
      setLoadingPreviewId(null);
    }
  };

  const handleDownload = async (item: YouTubeSearchResult) => {
    if (!hasCommandTemplate) {
      onNotify('Install yt-dlp automatically in Settings first.');
      return;
    }
    const cleaned = cleanYouTubeKaraokeTitle(item.title, item.channel);
    setDownloadingId(item.videoId);
    setYtError('');
    onNotify(`Downloading "${cleaned.title}" for VirtualDJ…`);
    try {
      const res = await window.karaokeApi.runSourcingHook({
        requestId: `dj_search_${item.videoId}`,
        url: item.url,
        artist: cleaned.artist || 'Karaoke',
        title: cleaned.title || item.title,
      });
      if (res.exitCode === 0 && res.createdFilePath) {
        setDownloadedPathById((prev) => ({ ...prev, [item.videoId]: res.createdFilePath! }));
        await onDownloadComplete({
          artist: cleaned.artist || 'Unknown Artist',
          title: cleaned.title || item.title,
          filePath: res.createdFilePath,
          youtubeUrl: item.url,
          singerName: walkupSinger.trim() || undefined,
        });
      } else {
        setYtError(
          res.errorDetail
            ? res.errorDetail
            : `Download exited with code ${res.exitCode}. Check yt-dlp status & download folder in Settings.`
        );
      }
    } catch (err) {
      setYtError(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="page-stack">
      <div className="page-header">
        <div>
          <h1>DJ Song Search &amp; Quick Download</h1>
          <p className="muted-sm">
            Search your own karaoke library AND YouTube karaoke in one place — preview ad-free,
            download straight into VirtualDJ, or queue walk-up singers in seconds.
          </p>
        </div>
      </div>

      <div className="card">
        <form onSubmit={handleSearchYouTube} className="stack-md">
          <div className="inline-form">
            <div className="search-input">
              <Search size={16} className="search-icon" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Type artist or song title (e.g. Sweet Caroline, Ed Sheeran Azizam)…"
                autoFocus
              />
            </div>
            <button type="submit" className="btn btn-primary btn-sm" disabled={ytSearching || !query.trim()}>
              {ytSearching ? <Loader2 size={14} className="spin" /> : <Youtube size={14} />}
              {ytSearching ? 'Searching…' : 'Search YouTube'}
            </button>
          </div>

          <div className="inline-form" style={{ maxWidth: 420 }}>
            <div className="search-input">
              <UserPlus size={14} className="search-icon" />
              <input
                type="text"
                value={walkupSinger}
                onChange={(e) => setWalkupSinger(e.target.value)}
                placeholder="Optional: Singer name (to auto-add to Queue)"
              />
            </div>
          </div>
        </form>
      </div>

      {localMatches.length > 0 ? (
        <div className="card stack-md">
          <div className="row-between">
            <span className="label-inline">
              <Disc3 size={16} className="text-green" />
              <strong>Already in Your Local Library ({localMatches.length})</strong>
            </span>
          </div>
          <div className="library-table">
            {localMatches.map((grp) => {
              const track = grp.primary;
              return (
                <div key={grp.key} className="library-row">
                  <div className="library-main">
                    <div className="library-title">{track.title}</div>
                    <div className="library-sub">
                      <span>{track.artist}</span>
                      {grp.variants.length > 1 ? (
                        <span
                          className="brand-chip"
                          title={grp.brands.join(', ') || `${grp.variants.length} copies`}
                        >
                          {grp.variants.length} versions
                        </span>
                      ) : track.brand ? (
                        <span className="brand-chip">{track.brand}</span>
                      ) : null}
                      <span className="pill pill-muted">{track.format.toUpperCase()}</span>
                    </div>
                  </div>
                  <div className="btn-row">
                    <div
                      className="drag-pill"
                      draggable
                      onDragStart={(e) => {
                        e.preventDefault();
                        window.karaokeApi.startDragVdjTrack({
                          id: track.id,
                          singerName: walkupSinger.trim() || 'DJ Pick',
                          artist: track.artist,
                          songTitle: track.title,
                          filePath: track.filePath,
                        });
                      }}
                      title="Drag straight into VirtualDJ!"
                    >
                      <GripVertical size={13} /> Drag to VDJ
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-xs"
                      onClick={() => onAddLocalToQueue(track, walkupSinger.trim() || 'Walk-Up Singer')}
                    >
                      <Send size={12} /> Queue
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {ytError ? <div className="alert alert-red">{ytError}</div> : null}

      {ytResults.length > 0 ? (
        <div className="card stack-md">
          <div className="row-between">
            <span className="label-inline">
              <Youtube size={16} className="text-rose" />
              <strong>YouTube Karaoke Results ({ytResults.length})</strong>
            </span>
          </div>

          <div className="yt-list">
            {ytResults.map((item) => {
              const cleaned = cleanYouTubeKaraokeTitle(item.title, item.channel);
              const isPrev = previewId === item.videoId;
              const isLoadPrev = loadingPreviewId === item.videoId;
              const isDownloading = downloadingId === item.videoId;
              const savedPath = downloadedPathById[item.videoId];

              return (
                <div key={item.videoId} className="stack-md" style={{ gap: 6 }}>
                  <div className="yt-row">
                    {item.thumbnail ? <img src={item.thumbnail} alt="" className="yt-thumb" /> : null}
                    <div className="yt-body">
                      <div className="yt-title">
                        {cleaned.title}
                        {cleaned.artist ? ` — ${cleaned.artist}` : ''}
                      </div>
                      <div className="muted-xs">
                        {item.channel} {item.duration ? `• ${item.duration}` : ''}
                      </div>
                    </div>
                    <div className="yt-actions">
                      <button
                        type="button"
                        className={`btn btn-xs ${isPrev ? 'btn-primary' : 'btn-secondary'}`}
                        disabled={isLoadPrev}
                        onClick={() => handleTogglePreview(item)}
                        title="20s ad-free karaoke preview"
                      >
                        {isLoadPrev ? (
                          <Loader2 size={12} className="spin" />
                        ) : isPrev ? (
                          <Square size={12} />
                        ) : (
                          <Play size={12} />
                        )}
                        {isPrev ? 'Stop' : '20s'}
                      </button>

                      {savedPath ? (
                        <>
                          <div
                            className="drag-pill"
                            draggable
                            onDragStart={(e) => {
                              e.preventDefault();
                              window.karaokeApi.startDragVdjTrack({
                                id: item.videoId,
                                singerName: walkupSinger.trim() || 'DJ Pick',
                                artist: cleaned.artist || 'Karaoke',
                                songTitle: cleaned.title || item.title,
                                filePath: savedPath,
                              });
                            }}
                          >
                            <CheckCircle2 size={12} /> Drag to VDJ
                          </div>
                          <button
                            type="button"
                            className="icon-btn"
                            title="Reveal file"
                            onClick={() => window.karaokeApi.revealFile(savedPath)}
                          >
                            <FolderOpen size={14} />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-primary btn-xs"
                          disabled={isDownloading}
                          onClick={() => handleDownload(item)}
                        >
                          {isDownloading ? (
                            <Loader2 size={12} className="spin" />
                          ) : (
                            <DownloadCloud size={12} />
                          )}
                          {isDownloading ? 'Saving…' : 'Download'}
                        </button>
                      )}

                      <button
                        type="button"
                        className="btn btn-secondary btn-xs"
                        onClick={() => window.karaokeApi.openExternal(item.url)}
                        title="Open on YouTube"
                      >
                        <ExternalLink size={12} />
                      </button>
                    </div>
                  </div>

                  {isPrev && previewStreamUrl ? (
                    <div className="tubechop-box">
                      <audio
                        ref={audioRef}
                        src={previewStreamUrl}
                        autoPlay
                        onLoadedMetadata={(e) => {
                          const a = e.currentTarget;
                          const start = a.duration > 35 ? previewStartSec : 0;
                          setPreviewStartSec(start);
                          try {
                            a.currentTime = start;
                          } catch {
                            // ignore seek before ready
                          }
                          a.play().catch(() => {});
                        }}
                        onTimeUpdate={(e) => {
                          const a = e.currentTarget;
                          const elapsed = Math.max(0, a.currentTime - previewStartSec);
                          if (elapsed >= SNIPPET_SECONDS) {
                            a.pause();
                            setPreviewElapsed(SNIPPET_SECONDS);
                            setPreviewEnded(true);
                          } else {
                            setPreviewElapsed(elapsed);
                          }
                        }}
                        onError={() => {
                          setYtError('Could not stream audio — try clicking again or open on YouTube.');
                          stopPreview();
                        }}
                      />
                      <div className="tubechop-bar">
                        <div className="tubechop-meta">
                          <span className="label-inline">
                            <Volume2 size={13} className="text-accent" />
                            Fast Karaoke Audio • {Math.floor(previewElapsed)}s / {SNIPPET_SECONDS}s
                          </span>
                          <div className="btn-row">
                            {previewEnded ? (
                              <button
                                type="button"
                                className="btn btn-secondary btn-xs"
                                onClick={() => {
                                  const a = audioRef.current;
                                  if (!a) return;
                                  a.currentTime = previewStartSec;
                                  setPreviewElapsed(0);
                                  setPreviewEnded(false);
                                  a.play().catch(() => {});
                                }}
                              >
                                <RotateCcw size={11} /> Replay
                              </button>
                            ) : null}
                            <button
                              type="button"
                              className="btn btn-primary btn-xs"
                              disabled={isDownloading}
                              onClick={() => handleDownload(item)}
                            >
                              <DownloadCloud size={11} /> Download for VDJ
                            </button>
                          </div>
                        </div>
                        <div className="tubechop-track">
                          <div
                            className="tubechop-fill"
                            style={{
                              width: `${Math.min(100, (previewElapsed / SNIPPET_SECONDS) * 100)}%`,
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
        </div>
      ) : null}
    </div>
  );
};

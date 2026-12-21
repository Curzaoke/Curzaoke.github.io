import React, { useEffect, useState } from 'react';
import {
  X,
  Search,
  ExternalLink,
  Terminal,
  FolderOpen,
  CheckCircle2,
  GripVertical,
  Loader2,
  ShoppingBag,
  Youtube,
  Play,
  Square,
} from 'lucide-react';
import type { YouTubeSearchResult } from '@karaoke-desk/shared';
import type { ResolvedRequest } from '../types';

interface SourcingDrawerProps {
  request: ResolvedRequest | null;
  watchedRequestsDir: string;
  hasCommandTemplate: boolean;
  onClose: () => void;
  onAttachLocalFile: (request: ResolvedRequest, filePath: string, youtubeUrl?: string) => Promise<void>;
  onApprove: (request: ResolvedRequest) => Promise<void>;
}

export const SourcingDrawer: React.FC<SourcingDrawerProps> = ({
  request,
  watchedRequestsDir,
  hasCommandTemplate,
  onClose,
  onAttachLocalFile,
  onApprove,
}) => {
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<YouTubeSearchResult[]>([]);
  const [searchError, setSearchError] = useState('');

  const [runningHook, setRunningHook] = useState(false);
  const [hookLogs, setHookLogs] = useState('');
  const [hookError, setHookError] = useState('');
  const [previewVideoId, setPreviewVideoId] = useState<string | null>(null);

  useEffect(() => {
    if (!request) return;
    const defaultQuery = `${request.artist} ${request.songTitle}`.trim();
    setQuery(defaultQuery);
    setResults([]);
    setSearchError('');
    setHookLogs('');
    setHookError('');

    // Auto-run YouTube search when drawer opens for faster DJ booth workflow
    if (defaultQuery.length >= 2) {
      setSearching(true);
      window.karaokeApi
        .searchYouTube(defaultQuery, 8)
        .then((res) => setResults(res))
        .catch((err) => setSearchError(err instanceof Error ? err.message : 'Search failed'))
        .finally(() => setSearching(false));
    }
  }, [request?.id]);

  useEffect(() => {
    if (!request) return;
    return window.karaokeApi.onHookLog(({ requestId, line }) => {
      if (requestId === request.id) {
        setHookLogs((prev) => (prev + line).slice(-6000));
      }
    });
  }, [request?.id]);

  if (!request) return null;

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setSearching(true);
    setSearchError('');
    try {
      const res = await window.karaokeApi.searchYouTube(query.trim(), 8);
      setResults(res);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setSearching(false);
    }
  };

  const handleRunHook = async (url: string) => {
    setRunningHook(true);
    setHookError('');
    setHookLogs('');
    try {
      const res = await window.karaokeApi.runSourcingHook({
        requestId: request.id,
        url,
        artist: request.artist,
        title: request.songTitle,
      });
      if (res.exitCode !== 0) {
        setHookError(`Local hook exited with code ${res.exitCode}. Check output below.`);
      } else if (res.createdFilePath) {
        await onAttachLocalFile(request, res.createdFilePath, url);
      } else {
        setHookError(
          'Command finished, but no new file was detected in the Watched Requests Folder. Use "Attach Local File" below if it saved elsewhere.'
        );
      }
    } catch (err) {
      setHookError(err instanceof Error ? err.message : 'Hook failed to run.');
    } finally {
      setRunningHook(false);
    }
  };

  const handlePickExistingFile = async () => {
    const filePath = await window.karaokeApi.pickTrackFile();
    if (filePath) {
      await onAttachLocalFile(request, filePath, request.youtubeUrl || undefined);
    }
  };

  const storeQuery = encodeURIComponent(`${request.artist} ${request.songTitle}`.trim());

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="drawer" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div>
            <h2>Source Missing Track</h2>
            <p className="muted-sm">
              <strong>{request.songTitle}</strong>
              {request.artist ? ` — ${request.artist}` : ''} (Singer: {request.singerName})
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="drawer-body stack-md">
          {request.localFilePath ? (
            <div className="ready-banner">
              <div className="ready-banner-top">
                <span className="pill pill-green">
                  <CheckCircle2 size={13} /> Local File Ready
                </span>
                <div
                  className="drag-pill"
                  draggable
                  onDragStart={(e) => {
                    e.preventDefault();
                    window.karaokeApi.startDrag(request.localFilePath!);
                  }}
                >
                  <GripVertical size={14} /> Drag to Virtual DJ
                </div>
              </div>
              <div className="mono-path">{request.localFilePath}</div>
              <div className="btn-row">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => window.karaokeApi.revealFile(request.localFilePath!)}
                >
                  <FolderOpen size={14} /> Reveal in Explorer
                </button>
                {request.status === 'pending' ? (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={async () => {
                      await onApprove(request);
                      onClose();
                    }}
                  >
                    <CheckCircle2 size={14} /> Approve into Queue
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}

          {request.youtubeUrl ? (
            <div className="card-subtle">
              <div className="row-between">
                <span className="label-inline">
                  <Youtube size={15} className="text-rose" />
                  <strong>Guest-Suggested YouTube Link</strong>
                </span>
                <div className="btn-row">
                  <button
                    type="button"
                    className="btn btn-secondary btn-xs"
                    onClick={() => window.karaokeApi.openExternal(request.youtubeUrl)}
                  >
                    <ExternalLink size={13} /> Preview
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-xs"
                    disabled={runningHook || !hasCommandTemplate || !watchedRequestsDir}
                    onClick={() => handleRunHook(request.youtubeUrl)}
                  >
                    <Terminal size={13} /> Run Local Hook
                  </button>
                </div>
              </div>
              <div className="muted-xs" style={{ marginTop: 6 }}>
                {request.youtubeTitle || request.youtubeUrl}
              </div>
            </div>
          ) : null}

          <div className="card-subtle">
            <div className="row-between" style={{ marginBottom: 8 }}>
              <span className="label-inline">
                <ShoppingBag size={14} className="text-cyan" />
                <strong>Commercial Karaoke Stores &amp; Manual File</strong>
              </span>
            </div>
            <div className="btn-row wrap">
              <button
                type="button"
                className="btn btn-secondary btn-xs"
                onClick={() =>
                  window.karaokeApi.openExternal(
                    `https://www.karaoke-version.com/karaoke_video/search.html?query=${storeQuery}`
                  )
                }
              >
                <ExternalLink size={13} /> Karaoke Version
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-xs"
                onClick={() =>
                  window.karaokeApi.openExternal(
                    `https://www.sunflykaraoke.com/catalogsearch/result/?q=${storeQuery}`
                  )
                }
              >
                <ExternalLink size={13} /> Sunfly Karaoke
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-xs"
                onClick={handlePickExistingFile}
              >
                <FolderOpen size={13} /> Attach Local File…
              </button>
            </div>
          </div>

          <form onSubmit={handleSearch} className="inline-form">
            <div className="search-input">
              <Search size={15} className="search-icon" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search YouTube karaoke tracks…"
              />
            </div>
            <button type="submit" className="btn btn-primary btn-sm" disabled={searching}>
              {searching ? <Loader2 size={14} className="spin" /> : 'Search'}
            </button>
          </form>

          {!watchedRequestsDir ? (
            <div className="alert alert-amber">
              Set a <strong>Virtual DJ Watched Requests Folder</strong> in Settings to enable the
              configurable local sourcing hook.
            </div>
          ) : null}

          {searchError ? <div className="alert alert-red">{searchError}</div> : null}
          {hookError ? <div className="alert alert-red">{hookError}</div> : null}

          {hookLogs || runningHook ? (
            <div className="terminal-box">
              <div className="terminal-header">
                <Terminal size={13} />
                <span>{runningHook ? 'Running configured local hook…' : 'Local Hook Output'}</span>
              </div>
              <pre>{hookLogs || 'Starting…'}</pre>
            </div>
          ) : null}

          <div className="yt-list">
            {searching && results.length === 0 ? (
              <div className="empty-mini">Searching YouTube karaoke…</div>
            ) : null}

            {results.map((item) => {
              const isPreviewing = previewVideoId === item.videoId;
              return (
                <div key={item.videoId} className="stack-md" style={{ gap: 6 }}>
                  <div className="yt-row">
                    {item.thumbnail ? (
                      <img src={item.thumbnail} alt="" className="yt-thumb" />
                    ) : null}
                    <div className="yt-body">
                      <div className="yt-title">{item.title}</div>
                      <div className="muted-xs">
                        {item.channel} {item.duration ? `• ${item.duration}` : ''}
                      </div>
                    </div>
                    <div className="yt-actions">
                      <button
                        type="button"
                        className="btn btn-secondary btn-xs"
                        onClick={() => setPreviewVideoId(isPreviewing ? null : item.videoId)}
                        title="Listen to inline preview (starts 20s in)"
                      >
                        {isPreviewing ? <Square size={12} /> : <Play size={12} />}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-xs"
                        onClick={() => window.karaokeApi.openExternal(item.url)}
                        title="Open on YouTube"
                      >
                        <ExternalLink size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-xs"
                        disabled={runningHook || !hasCommandTemplate || !watchedRequestsDir}
                        onClick={() => handleRunHook(item.url)}
                        title="Run configured local sourcing hook into Virtual DJ folder"
                      >
                        <Terminal size={13} /> Save
                      </button>
                    </div>
                  </div>
                  {isPreviewing ? (
                    <div
                      style={{
                        borderRadius: 10,
                        overflow: 'hidden',
                        border: '1px solid rgba(229,193,88,0.35)',
                        aspectRatio: '16 / 9',
                        background: '#000',
                      }}
                    >
                      <iframe
                        src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(
                          item.videoId
                        )}?autoplay=1&start=20&rel=0&modestbranding=1`}
                        title={`Preview: ${item.title}`}
                        style={{ width: '100%', height: '100%', border: 0 }}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      />
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </aside>
    </div>
  );
};

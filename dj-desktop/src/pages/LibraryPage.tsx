import React, { useMemo, useState } from 'react';
import {
  FolderPlus,
  Trash2,
  RefreshCw,
  UploadCloud,
  Download,
  Search,
  GripVertical,
  FolderOpen,
  Disc3,
  ChevronDown,
  ChevronUp,
  Layers,
} from 'lucide-react';
import {
  groupDuplicateTracks,
  normalizeForSearch,
  type GroupedTrack,
  type LocalTrack,
} from '@karaoke-desk/shared';
import type { DjSettings } from '../types';

interface LibraryPageProps {
  settings: DjSettings;
  tracks: LocalTrack[];
  scannedAt: string;
  onUpdateFolders: (folders: string[]) => Promise<void>;
  onScan: () => Promise<void>;
  onPublishCloud: () => Promise<void>;
  onExportLocal: () => Promise<void>;
  scanning: boolean;
  publishing: boolean;
}

export const LibraryPage: React.FC<LibraryPageProps> = ({
  settings,
  tracks,
  scannedAt,
  onUpdateFolders,
  onScan,
  onPublishCloud,
  onExportLocal,
  scanning,
  publishing,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [limit, setLimit] = useState(80);
  const [groupDuplicates, setGroupDuplicates] = useState(true);
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});

  const groupedAll = useMemo(() => groupDuplicateTracks(tracks), [tracks]);

  const formatCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const t of tracks) {
      counts[t.format] = (counts[t.format] ?? 0) + 1;
    }
    return counts;
  }, [tracks]);

  const filteredGroups = useMemo(() => {
    if (!groupDuplicates) return [] as GroupedTrack<LocalTrack>[];
    const q = normalizeForSearch(searchQuery);
    if (!q) return groupedAll.slice(0, limit);
    const tokens = q.split(' ').filter(Boolean);
    const matches: GroupedTrack<LocalTrack>[] = [];
    for (let i = 0; i < groupedAll.length; i++) {
      const g = groupedAll[i];
      const hay = normalizeForSearch(
        `${g.primary.artist} ${g.primary.title} ${g.brands.join(' ')} ${g.primary.discId}`
      );
      if (tokens.every((tok) => hay.includes(tok))) {
        matches.push(g);
        if (matches.length >= limit) break;
      }
    }
    return matches;
  }, [groupedAll, groupDuplicates, searchQuery, limit]);

  const filtered = useMemo(() => {
    if (groupDuplicates) return [] as LocalTrack[];
    const q = normalizeForSearch(searchQuery);
    if (!q) return tracks.slice(0, limit);
    const tokens = q.split(' ').filter(Boolean);
    const matches: LocalTrack[] = [];
    for (let i = 0; i < tracks.length; i++) {
      const t = tracks[i];
      const hay = normalizeForSearch(`${t.artist} ${t.title} ${t.brand} ${t.discId}`);
      if (tokens.every((tok) => hay.includes(tok))) {
        matches.push(t);
        if (matches.length >= limit) break;
      }
    }
    return matches;
  }, [tracks, groupDuplicates, searchQuery, limit]);

  const toggleExpand = (key: string) => {
    setExpandedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleAddFolder = async () => {
    const picked = await window.karaokeApi.pickFolder();
    if (!picked) return;
    if (settings.libraryFolders.includes(picked)) return;
    await onUpdateFolders([...settings.libraryFolders, picked]);
  };

  const handleRemoveFolder = async (folder: string) => {
    await onUpdateFolders(settings.libraryFolders.filter((f) => f !== folder));
  };

  return (
    <div className="page-stack">
      <div className="page-header">
        <div>
          <h1>Karaoke Library &amp; Songbook Publisher</h1>
          <p className="muted-sm">
            Scan your local karaoke folders (.zip, .mp3+.cdg pairs, .mp4/.mkv), search instantly,
            drag straight to Virtual DJ, and publish live to Cloudflare in 1 click.
          </p>
        </div>
        <div className="btn-row">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onExportLocal}
            disabled={tracks.length === 0}
          >
            <Download size={15} /> Export JSON
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={onPublishCloud}
            disabled={publishing || tracks.length === 0}
          >
            <UploadCloud size={15} />
            {publishing ? 'Publishing…' : 'Publish Songbook Live'}
          </button>
        </div>
      </div>

      <div className="two-col">
        <div className="panel">
          <div className="row-between" style={{ marginBottom: 10 }}>
            <h3>Scanned Karaoke Folders</h3>
            <div className="btn-row">
              <button type="button" className="btn btn-secondary btn-xs" onClick={handleAddFolder}>
                <FolderPlus size={14} /> Add Folder
              </button>
              <button
                type="button"
                className="btn btn-primary btn-xs"
                onClick={onScan}
                disabled={scanning || settings.libraryFolders.length === 0}
              >
                <RefreshCw size={14} className={scanning ? 'spin' : ''} />
                {scanning ? 'Scanning…' : 'Scan Now'}
              </button>
            </div>
          </div>

          {settings.libraryFolders.length === 0 ? (
            <div className="muted-sm">
              No folders added yet. Click <strong>Add Folder</strong> to select where your karaoke
              tracks live.
            </div>
          ) : (
            <div className="folder-list">
              {settings.libraryFolders.map((folder) => (
                <div key={folder} className="folder-item">
                  <span className="mono-path">{folder}</span>
                  <button
                    type="button"
                    className="icon-btn text-red"
                    onClick={() => handleRemoveFolder(folder)}
                    title="Remove folder"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="panel">
          <h3>Library Stats</h3>
          <div className="stats-grid">
            <div className="stat-box">
              <div className="stat-num">{groupedAll.length.toLocaleString()}</div>
              <div className="stat-label">Unique Songs</div>
            </div>
            <div className="stat-box">
              <div className="stat-num">{tracks.length.toLocaleString()}</div>
              <div className="stat-label">Total Files</div>
            </div>
            <div className="stat-box">
              <div className="stat-num">{(formatCounts['mp3+cdg'] ?? 0).toLocaleString()}</div>
              <div className="stat-label">MP3+CDG Pairs</div>
            </div>
            <div className="stat-box">
              <div className="stat-num">
                {(
                  (formatCounts['zip'] ?? 0) +
                  (formatCounts['mp4'] ?? 0) +
                  (formatCounts['mkv'] ?? 0) +
                  (formatCounts['webm'] ?? 0) +
                  (formatCounts['avi'] ?? 0) +
                  (formatCounts['mov'] ?? 0)
                ).toLocaleString()}
              </div>
              <div className="stat-label">ZIP / Video</div>
            </div>
          </div>
          <div className="muted-xs" style={{ marginTop: 10 }}>
            {scannedAt
              ? `Last scanned: ${new Date(scannedAt).toLocaleString()}`
              : 'Not scanned yet.'}
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="row-between" style={{ marginBottom: 12, gap: 12, flexWrap: 'wrap' }}>
          <div className="search-input" style={{ maxWidth: 420 }}>
            <Search size={15} className="search-icon" />
            <input
              type="search"
              placeholder="Quick-search your own tracks (artist, title, disc ID, brand)…"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setLimit(80);
              }}
            />
          </div>
          <div className="btn-row" style={{ gap: 8 }}>
            <div className="segmented">
              <button
                type="button"
                className={groupDuplicates ? 'active' : ''}
                onClick={() => setGroupDuplicates(true)}
                title="Bunch duplicate karaoke provider copies into 1 clean expandable row"
              >
                <Layers size={12} style={{ marginRight: 4 }} />
                Grouped ({groupedAll.length.toLocaleString()})
              </button>
              <button
                type="button"
                className={!groupDuplicates ? 'active' : ''}
                onClick={() => setGroupDuplicates(false)}
              >
                All Files ({tracks.length.toLocaleString()})
              </button>
            </div>
          </div>
        </div>

        {(groupDuplicates ? filteredGroups.length : filtered.length) === 0 ? (
          <div className="empty-mini">
            <Disc3 size={24} className="muted-icon" />
            <span>
              {tracks.length === 0
                ? 'Scan a karaoke folder above to populate your local catalog.'
                : `No local tracks match "${searchQuery}".`}
            </span>
          </div>
        ) : groupDuplicates ? (
          <div className="library-table">
            {filteredGroups.map((g) => {
              const t = g.primary;
              const isExpanded = Boolean(expandedKeys[g.key]);
              const hasMultiple = g.variants.length > 1;
              return (
                <div key={g.key} className="stack-sm" style={{ gap: 4 }}>
                  <div className="library-row">
                    <div className="library-main">
                      <div className="library-title">{t.title}</div>
                      <div className="library-sub">
                        <span>{t.artist}</span>
                        {hasMultiple ? (
                          <button
                            type="button"
                            className="btn btn-secondary btn-xs"
                            style={{ padding: '2px 8px', fontSize: '0.7rem' }}
                            onClick={() => toggleExpand(g.key)}
                            title="Expand all karaoke provider versions for this song"
                          >
                            {g.variants.length} versions{' '}
                            {isExpanded ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
                          </button>
                        ) : (
                          <>
                            {t.brand ? <span className="brand-chip">{t.brand}</span> : null}
                            {t.discId ? <span className="brand-chip">{t.discId}</span> : null}
                            <span className="brand-chip">{t.format}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="btn-row">
                      <div
                        className="drag-pill"
                        draggable
                        onDragStart={(e) => {
                          e.preventDefault();
                          window.karaokeApi.startDrag(t.filePath);
                        }}
                        title={`Drag best copy (${t.brand || t.format}) straight into Virtual DJ`}
                      >
                        <GripVertical size={14} /> Drag to VDJ
                      </div>
                      <button
                        type="button"
                        className="icon-btn"
                        title="Reveal in Explorer"
                        onClick={() => window.karaokeApi.revealFile(t.filePath)}
                      >
                        <FolderOpen size={14} />
                      </button>
                    </div>
                  </div>

                  {hasMultiple && isExpanded ? (
                    <div
                      className="stack-sm"
                      style={{
                        gap: 4,
                        paddingLeft: 20,
                        borderLeft: '2px solid rgba(236, 201, 104, 0.3)',
                        marginBottom: 4,
                      }}
                    >
                      {g.variants.map((v) => (
                        <div key={v.id} className="library-row" style={{ padding: '7px 10px' }}>
                          <div className="library-main">
                            <div className="library-sub">
                              <strong>{v.brand || 'Karaoke Track'}</strong>
                              {v.discId ? <span className="brand-chip">{v.discId}</span> : null}
                              <span className="brand-chip">{v.format}</span>
                            </div>
                          </div>
                          <div className="btn-row">
                            <div
                              className="drag-pill"
                              draggable
                              onDragStart={(e) => {
                                e.preventDefault();
                                window.karaokeApi.startDrag(v.filePath);
                              }}
                              title="Drag this exact provider version into Virtual DJ"
                            >
                              <GripVertical size={13} /> Drag
                            </div>
                            <button
                              type="button"
                              className="icon-btn"
                              title="Reveal in Explorer"
                              onClick={() => window.karaokeApi.revealFile(v.filePath)}
                            >
                              <FolderOpen size={13} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="library-table">
            {filtered.map((t) => (
              <div key={t.id} className="library-row">
                <div className="library-main">
                  <div className="library-title">{t.title}</div>
                  <div className="library-sub">
                    <span>{t.artist}</span>
                    {t.brand ? <span className="brand-chip">{t.brand}</span> : null}
                    {t.discId ? <span className="brand-chip">{t.discId}</span> : null}
                    <span className="brand-chip">{t.format}</span>
                  </div>
                </div>
                <div className="btn-row">
                  <div
                    className="drag-pill"
                    draggable
                    onDragStart={(e) => {
                      e.preventDefault();
                      window.karaokeApi.startDrag(t.filePath);
                    }}
                    title="Drag directly onto Virtual DJ deck or Sidelist"
                  >
                    <GripVertical size={14} /> Drag to VDJ
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Reveal in Explorer"
                    onClick={() => window.karaokeApi.revealFile(t.filePath)}
                  >
                    <FolderOpen size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {(groupDuplicates
          ? filteredGroups.length >= limit && groupedAll.length > limit
          : filtered.length >= limit && tracks.length > limit) ? (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ marginTop: 12 }}
            onClick={() => setLimit((n) => n + 100)}
          >
            Load more tracks
          </button>
        ) : null}
      </div>
    </div>
  );
};

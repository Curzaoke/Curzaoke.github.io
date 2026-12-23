import React, { useEffect, useState } from 'react';
import {
  GripVertical,
  Check,
  FolderOpen,
  Copy,
  Sparkles,
  Trash2,
  Mic2,
  ListMusic,
  Send,
  RefreshCw,
  MonitorPlay,
  BellRing,
  Zap,
  UserX,
  ShieldBan,
  ShieldCheck,
  Timer,
  Ban,
  Moon,
} from 'lucide-react';
import type { BlockedGuestDoc } from '@karaoke-desk/shared';
import type { ResolvedRequest } from '../types';

interface QueuePageProps {
  activeQueue: ResolvedRequest[];
  historyRequests: ResolvedRequest[];
  blockedGuests: BlockedGuestDoc[];
  onSetStatus: (req: ResolvedRequest, status: 'playing' | 'done' | 'approved') => Promise<void>;
  onNotifyUpNext: (req: ResolvedRequest) => Promise<void>;
  onCallSinger: (req: ResolvedRequest) => Promise<void>;
  onMissedStage: (req: ResolvedRequest) => Promise<void>;
  onBlockGuest: (
    req: ResolvedRequest,
    options?: { permanent?: boolean; reason?: string }
  ) => Promise<void>;
  onUnblockGuest: (entry: BlockedGuestDoc) => Promise<void>;
  onUpdateGuestBan: (
    entry: BlockedGuestDoc,
    updates: { active?: boolean; permanent?: boolean; reason?: string }
  ) => Promise<void>;
  onDelete: (req: ResolvedRequest) => Promise<void>;
  onOpenSourcing: (req: ResolvedRequest) => void;
  onSyncVdjPlaylist: () => Promise<void>;
  onSendToVdj: (req: ResolvedRequest) => Promise<void>;
  onLaunchSimulator: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export const QueuePage: React.FC<QueuePageProps> = ({
  activeQueue,
  historyRequests,
  blockedGuests,
  onSetStatus,
  onNotifyUpNext,
  onCallSinger,
  onMissedStage,
  onBlockGuest,
  onUnblockGuest,
  onUpdateGuestBan,
  onDelete,
  onOpenSourcing,
  onSyncVdjPlaylist,
  onSendToVdj,
  onLaunchSimulator,
  onNotify,
}) => {
  const [viewMode, setViewMode] = useState<'active' | 'history' | 'blocked'>('active');
  const [confirmBlockId, setConfirmBlockId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const showHistory = viewMode === 'history';
  const activeBlockedCount = blockedGuests.filter((b) => b.active).length;

  const hasLiveTimer = activeQueue.some(
    (r) =>
      r.status === 'playing' ||
      Boolean(r.djNote?.startsWith('ON_MY_WAY::')) ||
      Boolean(r.djNote?.startsWith('NEED_MIN::'))
  );

  useEffect(() => {
    if (!hasLiveTimer) return;
    const iv = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(iv);
  }, [hasLiveTimer]);

  const formatSec = (totalSec: number) => {
    const s = Math.max(0, Math.floor(totalSec));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${m}:${String(rem).padStart(2, '0')}`;
  };

  const getStageTimerBadge = (req: ResolvedRequest) => {
    if (showHistory) return null;
    const nmMatch = req.djNote?.match(/^NEED_MIN::(\d+)::/);
    if (nmMatch) {
      const startedAt = Number(nmMatch[1]);
      const elapsedSec = Math.max(0, (nowMs - startedAt) / 1000);
      const remaining = Math.max(0, 60 - elapsedSec);
      return (
        <span className={`pill timer-pill ${remaining <= 0 ? 'pill-red' : 'pill-amber'}`}>
          <Timer size={11} />{' '}
          {remaining <= 0 ? '1 Min Elapsed — Ready?' : `⏰ Needs 1 Min • ${formatSec(remaining)}`}
        </span>
      );
    }

    const owMatch = req.djNote?.match(/^ON_MY_WAY::(\d+)::/);
    if (owMatch) {
      const startedAt = Number(owMatch[1]);
      const elapsedSec = Math.max(0, (nowMs - startedAt) / 1000);
      const remaining = Math.max(0, 60 - elapsedSec);
      if (remaining <= 0) {
        return (
          <span className="pill pill-red timer-pill">
            <Timer size={11} /> 60s Elapsed — Missed Stage?
          </span>
        );
      }
      return (
        <span className={`pill timer-pill ${remaining <= 15 ? 'pill-amber' : 'pill-on-way'}`}>
          <Timer size={11} /> 🚶 On Their Way! • {formatSec(remaining)}
        </span>
      );
    }

    const callMatch = req.djNote?.match(/^STAGE_CALL::(\d+)::/);
    if (callMatch || req.status === 'playing') {
      const calledAt = callMatch ? Number(callMatch[1]) : req.updatedAt;
      const waitedSec = Math.max(0, (nowMs - calledAt) / 1000);
      return (
        <span className={`pill timer-pill ${waitedSec >= 45 ? 'pill-amber' : 'pill-cyan'}`}>
          <Timer size={11} /> Waiting on stage • {formatSec(waitedSec)}
        </span>
      );
    }
    return null;
  };

  const list = showHistory ? historyRequests : activeQueue;

  return (
    <div className="page-stack">
      <div className="page-header">
        <div>
          <h1>Approved Queue &amp; VirtualDJ Karaoke Sync</h1>
          <p className="muted-sm">
            Drag any <strong>Ready</strong> track straight into VirtualDJ&apos;s{' '}
            <strong>Karaoke Sideview</strong> (includes Singer Name via <code>#EXTVDJ</code>!) or
            open <em>Playlists → Curzaoke Live Queue</em> in VirtualDJ.
          </p>
        </div>

        <div className="btn-row wrap">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onLaunchSimulator}
            title="Test VirtualDJ Karaoke Mode & Video Overlay live without installing VirtualDJ"
          >
            <MonitorPlay size={14} /> VirtualDJ Test Simulator
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onSyncVdjPlaylist}
            title="Writes Documents\VirtualDJ\Playlists\Curzaoke Live Queue.m3u with singer names"
          >
            <RefreshCw size={14} /> Sync VDJ Queue
          </button>
          <div className="segmented">
            <button
              type="button"
              className={viewMode === 'active' ? 'active' : ''}
              onClick={() => setViewMode('active')}
            >
              Active Queue ({activeQueue.length})
            </button>
            <button
              type="button"
              className={viewMode === 'history' ? 'active' : ''}
              onClick={() => setViewMode('history')}
            >
              History ({historyRequests.length})
            </button>
            <button
              type="button"
              className={viewMode === 'blocked' ? 'active' : ''}
              onClick={() => setViewMode('blocked')}
            >
              Blocked ({activeBlockedCount})
            </button>
          </div>
        </div>
      </div>

      {viewMode === 'blocked' ? (
        blockedGuests.length === 0 ? (
          <div className="empty-card">
            <ShieldCheck size={34} className="muted-icon" />
            <h3>No Blocked Devices Yet</h3>
            <p className="muted-sm">
              If someone wastes stage time or abuses the mic, block them for Tonight or issue a
              Perma-Ban from Inbox, Queue, or History — full block history &amp; 1-click Unblock live
              right here.
            </p>
          </div>
        ) : (
          <div className="queue-list">
            {blockedGuests.map((entry) => (
              <div
                key={entry.id}
                className={`queue-row ${entry.active && entry.permanent ? 'queue-row-permaban' : ''}`}
              >
                <div className="queue-order">
                  {entry.active ? (entry.permanent ? '🚫' : '🌙') : '✓'}
                </div>

                <div className="queue-info">
                  <div className="queue-title-row">
                    <span className="queue-song">{entry.label}</span>
                    {entry.active && entry.permanent ? (
                      <span className="pill pill-red">
                        <Ban size={11} /> PERMA-BAN
                      </span>
                    ) : entry.active ? (
                      <span className="pill pill-amber">
                        <Moon size={11} /> Blocked Tonight (14h)
                      </span>
                    ) : entry.expired ? (
                      <span className="pill pill-muted">Expired (Previous Night)</span>
                    ) : (
                      <span className="pill pill-green">
                        <ShieldCheck size={11} /> Unblocked
                      </span>
                    )}
                  </div>
                  <div className="queue-sub">
                    <span>{entry.reason || 'Blocked by DJ'}</span>
                    <span>
                      • Blocked{' '}
                      {new Date(entry.createdAt).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    {!entry.active && entry.unblockedAt ? (
                      <span>
                        • Unblocked{' '}
                        {new Date(entry.unblockedAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="queue-controls">
                  {entry.active ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-primary btn-xs"
                        onClick={() => onUnblockGuest(entry)}
                        title="Allow this person's device to send requests again"
                      >
                        <ShieldCheck size={13} /> Unblock
                      </button>
                      {!entry.permanent ? (
                        <button
                          type="button"
                          className="btn btn-danger btn-xs"
                          onClick={() => onUpdateGuestBan(entry, { permanent: true, active: true })}
                          title="Upgrade from Tonight-Only to Permanent Ban across all future gigs"
                        >
                          <Ban size={13} /> Make Perma-Ban
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-secondary btn-xs"
                          onClick={() => onUpdateGuestBan(entry, { permanent: false, active: true })}
                          title="Downgrade to Tonight-Only (14h)"
                        >
                          <Moon size={13} /> Tonight Only
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="btn btn-secondary btn-xs"
                        onClick={() =>
                          onUpdateGuestBan(entry, {
                            active: true,
                            permanent: false,
                            reason: 'Re-blocked for tonight',
                          })
                        }
                      >
                        <Moon size={13} /> Block Tonight
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-xs"
                        onClick={() =>
                          onUpdateGuestBan(entry, {
                            active: true,
                            permanent: true,
                            reason: 'Repeat offender — Perma-Banned',
                          })
                        }
                      >
                        <Ban size={13} /> Perma-Ban
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )
      ) : list.length === 0 ? (
        <div className="empty-card">
          <ListMusic size={34} className="muted-icon" />
          <h3>{showHistory ? 'No Completed or Declined Requests Yet' : 'Approved Queue is Empty'}</h3>
          <p className="muted-sm">
            {showHistory
              ? 'Finished songs and declined requests appear here.'
              : 'Approve incoming requests from the Inbox to build your singer queue.'}
          </p>
        </div>
      ) : (
        <div className="queue-list">
          {list.map((req, idx) => {
            const isPlaying = req.status === 'playing';
            const hasLocal = Boolean(req.localFilePath);

            return (
              <div
                key={req.id}
                className={`queue-row ${isPlaying ? 'queue-row-playing' : ''}`}
              >
                <div className="queue-order">{showHistory ? '•' : `#${idx + 1}`}</div>

                <div className="queue-info">
                  <div className="queue-title-row">
                    <span className="queue-song">{req.songTitle}</span>
                    {isPlaying ? (
                      <span className="pill pill-cyan">
                        <Mic2 size={11} /> Now Singing
                      </span>
                    ) : null}
                    {req.seekingDuet ? (
                      <span className={`pill ${req.duetPartnerName ? 'pill-green' : 'pill-amber'}`}>
                        {req.duetPartnerName
                          ? `🤝 Duet: ${req.duetPartnerName}`
                          : `🤝 Needs ${
                              req.duetPreference === 'male'
                                ? 'Male Part'
                                : req.duetPreference === 'female'
                                  ? 'Female Part'
                                  : 'Duet Partner'
                            }`}
                      </span>
                    ) : null}
                    {getStageTimerBadge(req)}
                    {req.status === 'declined' ? (
                      <span
                        className={`pill ${
                          req.djNote?.startsWith('MISSED_STAGE::') ? 'pill-amber' : 'pill-red'
                        }`}
                      >
                        {req.djNote?.startsWith('MISSED_STAGE::') ? 'Missed Stage' : 'Declined'}
                      </span>
                    ) : null}
                    {req.status === 'done' ? (
                      <span className="pill pill-muted">Done</span>
                    ) : null}
                  </div>
                  <div className="queue-sub">
                    <span>{req.artist || 'Unknown Artist'}</span>
                    <span>• Singer: <strong>{req.singerName}</strong></span>
                    {req.notes ? <span>• &ldquo;{req.notes}&rdquo;</span> : null}
                  </div>
                  {req.djNote ? (
                    <div className="muted-xs" style={{ marginTop: 4 }}>
                      DJ Note: {req.djNote.replace(/^(MISSED_STAGE|UP_NEXT|ON_MY_WAY|NEED_MIN|STAGE_CALL)::(?:\d+::)?/, '')}
                    </div>
                  ) : null}
                </div>

                <div className="queue-controls">
                  {hasLocal ? (
                    <>
                      <div
                        className="drag-pill"
                        draggable
                        onDragStart={(e) => {
                          e.preventDefault();
                          window.karaokeApi.startDragVdjTrack({
                            id: req.id,
                            singerName: req.singerName,
                            artist: req.artist,
                            songTitle: req.songTitle,
                            filePath: req.localFilePath!,
                          });
                        }}
                        title="Drag into VirtualDJ Karaoke Sideview (carries Singer Name + Song!)"
                      >
                        <GripVertical size={14} /> Drag to VDJ Karaoke
                      </div>
                      {!showHistory ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-xs"
                          onClick={() => onSendToVdj(req)}
                          title="Send straight to VirtualDJ via Network Control plugin"
                        >
                          <Send size={12} /> Send to VDJ
                        </button>
                      ) : null}
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-amber btn-xs"
                      onClick={() => onOpenSourcing(req)}
                    >
                      <Sparkles size={13} /> Source Track
                    </button>
                  )}

                  {hasLocal ? (
                    <>
                      <button
                        type="button"
                        className="icon-btn"
                        title="Reveal file in Windows Explorer"
                        onClick={() => window.karaokeApi.revealFile(req.localFilePath!)}
                      >
                        <FolderOpen size={15} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        title="Copy full file path"
                        onClick={async () => {
                          await window.karaokeApi.copyText(req.localFilePath!);
                          onNotify('Copied file path to clipboard.');
                        }}
                      >
                        <Copy size={15} />
                      </button>
                    </>
                  ) : null}

                  {!showHistory ? (
                    <>
                      {!isPlaying ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-xs"
                          onClick={() => onNotifyUpNext(req)}
                          title="Send a Heads-Up push notification: You're Up Next!"
                        >
                          <Zap size={13} /> Up Next Alert
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="btn btn-amber btn-xs"
                        onClick={() => onCallSinger(req)}
                        title="Send a Stage Call push notification: It's Your Turn to Sing!"
                      >
                        <BellRing size={13} /> {isPlaying ? 'Buzz Again' : 'Call to Stage'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-xs"
                        onClick={() => onMissedStage(req)}
                        title="Singer didn't show up on stage — lets them tap Re-Request on their phone"
                      >
                        <UserX size={13} /> Missed Stage
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-xs"
                        onClick={() => onSetStatus(req, 'done')}
                      >
                        <Check size={13} /> Done
                      </button>
                      {confirmBlockId === req.id ? (
                        <div className="btn-row" style={{ gap: 5 }}>
                          <button
                            type="button"
                            className="btn btn-amber btn-xs"
                            onClick={() => {
                              onBlockGuest(req, { permanent: false });
                              setConfirmBlockId(null);
                            }}
                          >
                            <Moon size={12} /> Tonight
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-xs"
                            onClick={() => {
                              onBlockGuest(req, { permanent: true });
                              setConfirmBlockId(null);
                            }}
                          >
                            <Ban size={12} /> Perma-Ban
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-xs"
                            onClick={() => setConfirmBlockId(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="icon-btn text-red"
                          title="Block this singer's device (Tonight or Perma-Ban)"
                          onClick={() => setConfirmBlockId(req.id)}
                        >
                          <ShieldBan size={15} />
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      {confirmBlockId === req.id ? (
                        <div className="btn-row" style={{ gap: 5 }}>
                          <button
                            type="button"
                            className="btn btn-amber btn-xs"
                            onClick={() => {
                              onBlockGuest(req, { permanent: false });
                              setConfirmBlockId(null);
                            }}
                          >
                            <Moon size={12} /> Tonight
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-xs"
                            onClick={() => {
                              onBlockGuest(req, { permanent: true });
                              setConfirmBlockId(null);
                            }}
                          >
                            <Ban size={12} /> Perma-Ban
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-xs"
                            onClick={() => setConfirmBlockId(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-secondary btn-xs text-red"
                          title="Block this singer's device (Tonight or Perma-Ban)"
                          onClick={() => setConfirmBlockId(req.id)}
                        >
                          <ShieldBan size={13} /> Block Device
                        </button>
                      )}
                      <button
                        type="button"
                        className="icon-btn text-red"
                        title="Remove from history"
                        onClick={() => onDelete(req)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

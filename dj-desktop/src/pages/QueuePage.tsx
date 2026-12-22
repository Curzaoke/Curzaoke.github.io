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
  Timer,
} from 'lucide-react';
import type { ResolvedRequest } from '../types';

interface QueuePageProps {
  activeQueue: ResolvedRequest[];
  historyRequests: ResolvedRequest[];
  onSetStatus: (req: ResolvedRequest, status: 'playing' | 'done' | 'approved') => Promise<void>;
  onNotifyUpNext: (req: ResolvedRequest) => Promise<void>;
  onCallSinger: (req: ResolvedRequest) => Promise<void>;
  onMissedStage: (req: ResolvedRequest) => Promise<void>;
  onBlockGuest: (req: ResolvedRequest) => Promise<void>;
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
  onSetStatus,
  onNotifyUpNext,
  onCallSinger,
  onMissedStage,
  onBlockGuest,
  onDelete,
  onOpenSourcing,
  onSyncVdjPlaylist,
  onSendToVdj,
  onLaunchSimulator,
  onNotify,
}) => {
  const [showHistory, setShowHistory] = useState(false);
  const [confirmBlockId, setConfirmBlockId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const hasLiveTimer = activeQueue.some(
    (r) => r.status === 'playing' || Boolean(r.djNote?.startsWith('ON_MY_WAY::'))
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
            className={!showHistory ? 'active' : ''}
            onClick={() => setShowHistory(false)}
          >
            Active Queue ({activeQueue.length})
          </button>
          <button
            type="button"
            className={showHistory ? 'active' : ''}
            onClick={() => setShowHistory(true)}
          >
            History ({historyRequests.length})
          </button>
        </div>
        </div>
      </div>

      {list.length === 0 ? (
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
                      DJ Note: {req.djNote.replace(/^(MISSED_STAGE|UP_NEXT|ON_MY_WAY|STAGE_CALL)::(?:\d+::)?/, '')}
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
                        <button
                          type="button"
                          className="btn btn-danger btn-xs"
                          onClick={() => {
                            onBlockGuest(req);
                            setConfirmBlockId(null);
                          }}
                        >
                          <ShieldBan size={13} /> Confirm Block
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="icon-btn text-red"
                          title="Block this singer's phone & IP for tonight"
                          onClick={() => setConfirmBlockId(req.id)}
                        >
                          <ShieldBan size={15} />
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      {confirmBlockId === req.id ? (
                        <>
                          <button
                            type="button"
                            className="btn btn-danger btn-xs"
                            onClick={() => {
                              onBlockGuest(req);
                              setConfirmBlockId(null);
                            }}
                          >
                            <ShieldBan size={13} /> Block {req.singerName}
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-xs"
                            onClick={() => setConfirmBlockId(null)}
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-secondary btn-xs text-red"
                          title="Block this singer's device & IP for tonight (even after their song finished)"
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

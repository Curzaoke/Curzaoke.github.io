import React, { useState } from 'react';
import {
  GripVertical,
  Play,
  Check,
  FolderOpen,
  Copy,
  Sparkles,
  Trash2,
  Mic2,
  ListMusic,
} from 'lucide-react';
import type { ResolvedRequest } from '../types';

interface QueuePageProps {
  activeQueue: ResolvedRequest[];
  historyRequests: ResolvedRequest[];
  onSetStatus: (req: ResolvedRequest, status: 'playing' | 'done' | 'approved') => Promise<void>;
  onDelete: (req: ResolvedRequest) => Promise<void>;
  onOpenSourcing: (req: ResolvedRequest) => void;
  onNotify: (msg: string) => void;
}

export const QueuePage: React.FC<QueuePageProps> = ({
  activeQueue,
  historyRequests,
  onSetStatus,
  onDelete,
  onOpenSourcing,
  onNotify,
}) => {
  const [showHistory, setShowHistory] = useState(false);

  const list = showHistory ? historyRequests : activeQueue;

  return (
    <div className="page-stack">
      <div className="page-header">
        <div>
          <h1>Approved Queue &amp; Virtual DJ Deck Hand-Off</h1>
          <p className="muted-sm">
            Drag any <strong>Ready</strong> track straight onto a Virtual DJ deck or Sidelist.
          </p>
        </div>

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
                    {req.status === 'declined' ? (
                      <span className="pill pill-red">Declined</span>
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
                      DJ Note: {req.djNote}
                    </div>
                  ) : null}
                </div>

                <div className="queue-controls">
                  {hasLocal ? (
                    <div
                      className="drag-pill"
                      draggable
                      onDragStart={(e) => {
                        e.preventDefault();
                        window.karaokeApi.startDrag(req.localFilePath!);
                      }}
                      title="Drag onto Virtual DJ deck or Sidelist"
                    >
                      <GripVertical size={14} /> Drag to VDJ
                    </div>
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
                          onClick={() => onSetStatus(req, 'playing')}
                        >
                          <Play size={13} /> Now Singing
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="btn btn-primary btn-xs"
                        onClick={() => onSetStatus(req, 'done')}
                      >
                        <Check size={13} /> Done
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="icon-btn text-red"
                      title="Remove from history"
                      onClick={() => onDelete(req)}
                    >
                      <Trash2 size={15} />
                    </button>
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

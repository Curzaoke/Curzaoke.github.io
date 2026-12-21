import React from 'react';
import { Clock, CheckCircle2, XCircle, Mic2, Trash2, Sparkles } from 'lucide-react';
import type { SongRequestDoc } from '@karaoke-desk/shared';

interface MyRequestsProps {
  requests: SongRequestDoc[];
  onCancel: (requestId: string) => Promise<void>;
}

const STATUS_META: Record<
  SongRequestDoc['status'],
  { label: string; className: string; icon: React.ReactNode }
> = {
  pending: {
    label: 'Waiting for DJ Review',
    className: 'pill-amber',
    icon: <Clock size={13} />,
  },
  approved: {
    label: 'Approved — In Queue!',
    className: 'pill-green',
    icon: <CheckCircle2 size={13} />,
  },
  playing: {
    label: 'Up Now — Get Ready!',
    className: 'pill-cyan',
    icon: (
      <span className="eq-bars" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    ),
  },
  done: {
    label: 'Completed',
    className: 'pill-muted',
    icon: <CheckCircle2 size={13} />,
  },
  declined: {
    label: 'Declined',
    className: 'pill-red',
    icon: <XCircle size={13} />,
  },
};

export const MyRequests: React.FC<MyRequestsProps> = ({ requests, onCancel }) => {
  if (requests.length === 0) {
    return (
      <div className="empty-state">
        <Mic2 size={36} className="muted-icon" />
        <h3>No Requests Yet</h3>
        <p className="muted-text">
          Search the songbook or request a new track—your live approval status will appear right here.
        </p>
      </div>
    );
  }

  return (
    <div className="stack-md">
      {requests.map((req) => {
        const meta = STATUS_META[req.status] ?? STATUS_META.pending;
        return (
          <div key={req.id} className="card request-status-card">
            <div className="row-between">
              <span className={`pill ${meta.className}`}>
                {meta.icon}
                {meta.label}
              </span>
              {req.status === 'pending' && req.id ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  onClick={() => onCancel(req.id!)}
                >
                  <Trash2 size={13} /> Cancel
                </button>
              ) : null}
            </div>

            <div className="req-song-title">{req.songTitle}</div>
            <div className="req-song-sub">
              <span>{req.artist || 'Requested Track'}</span>
              <span>• Singer: {req.singerName}</span>
            </div>

            {!req.inLibrary ? (
              <div className="req-tag-row">
                <span className="pill pill-muted">
                  <Sparkles size={11} /> New Track (DJ Sourcing)
                </span>
              </div>
            ) : null}

            {req.djNote ? (
              <div className="dj-note-box">
                <strong>DJ Note:</strong> {req.djNote}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
};

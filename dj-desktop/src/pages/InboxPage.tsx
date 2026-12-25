import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Sparkles,
  GripVertical,
  Youtube,
  Mic2,
  Plus,
  Clock,
  FolderOpen,
  ShieldBan,
  DownloadCloud,
  Loader2,
  Scale,
  Star,
  Flame,
} from 'lucide-react';
import type { ResolvedRequest } from '../types';

export interface SingerFairnessInfo {
  sungOrQueuedTonight: number;
  completedTonight: number;
}

interface InboxPageProps {
  pendingRequests: ResolvedRequest[];
  singerFairness: Record<string, SingerFairnessInfo>;
  isConnected: boolean;
  vdjLiveConnected: boolean;
  autoApproveLibraryHits: boolean;
  onToggleAutoApprove: () => Promise<void>;
  downloadingReqId: string | null;
  onApprove: (req: ResolvedRequest, options?: { forceHostDuet?: boolean }) => Promise<void>;
  onDecline: (req: ResolvedRequest, reason: string) => Promise<void>;
  onBlockGuest: (
    req: ResolvedRequest,
    options?: { permanent?: boolean; reason?: string }
  ) => Promise<void>;
  onQuickDownload: (req: ResolvedRequest) => Promise<void>;
  onOpenSourcing: (req: ResolvedRequest) => void;
  onAddTestRequest: () => void;
}

const DECLINE_PRESETS = [
  'Already sung tonight',
  'No clean karaoke track available',
  'Queue full for tonight — try next gig!',
];

export const InboxPage: React.FC<InboxPageProps> = ({
  pendingRequests,
  singerFairness,
  isConnected,
  vdjLiveConnected,
  autoApproveLibraryHits,
  onToggleAutoApprove,
  downloadingReqId,
  onApprove,
  onDecline,
  onBlockGuest,
  onQuickDownload,
  onOpenSourcing,
  onAddTestRequest,
}) => {
  const [decliningId, setDecliningId] = useState<string | null>(null);
  const [customReason, setCustomReason] = useState('');
  const [sortFairFirst, setSortFairFirst] = useState(true);

  const getFairness = (req: ResolvedRequest): SingerFairnessInfo => {
    if (req.guestUid && req.guestUid !== 'dj_booth' && req.guestUid !== 'local_tester') {
      const byUid = singerFairness[`uid:${req.guestUid}`];
      if (byUid) return byUid;
    }
    const key = req.singerName.trim().toLowerCase();
    return singerFairness[key] ?? { sungOrQueuedTonight: 0, completedTonight: 0 };
  };

  const orderedRequests = useMemo(() => {
    if (!sortFairFirst) return pendingRequests;
    return [...pendingRequests].sort((a, b) => {
      const fa = getFairness(a).sungOrQueuedTonight;
      const fb = getFairness(b).sungOrQueuedTonight;
      if (fa !== fb) return fa - fb;
      return a.createdAt - b.createdAt;
    });
  }, [pendingRequests, singerFairness, sortFairFirst]);

  return (
    <div className="page-stack">
      <div className="page-header">
        <div>
          <h1>Pending Requests (Approval Gate)</h1>
          <p className="muted-sm">
            Review incoming singer requests here before they join your live queue.
          </p>
        </div>
        <div className="btn-row wrap">
          <button
            type="button"
            className={`btn btn-sm ${autoApproveLibraryHits ? 'btn-primary' : 'btn-secondary'}`}
            onClick={onToggleAutoApprove}
            title="When ON, incoming songs already in your local library auto-approve and push straight to VirtualDJ!"
          >
            <CheckCircle2 size={14} /> Auto-Approve Library:{' '}
            {autoApproveLibraryHits ? 'ON' : 'OFF'}
          </button>
          {pendingRequests.length > 1 ? (
            <button
              type="button"
              className={`btn btn-sm ${sortFairFirst ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setSortFairFirst((v) => !v)}
              title="Prioritize first-time singers tonight over repeat singers"
            >
              <Scale size={14} /> {sortFairFirst ? 'Fair Rotation: ON' : 'Arrival Order'}
            </button>
          ) : null}
          {!isConnected ? (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onAddTestRequest}>
              <Plus size={15} /> Add Local Test Request
            </button>
          ) : null}
        </div>
      </div>

      {pendingRequests.length === 0 ? (
        <div className="empty-card">
          <Clock size={34} className="muted-icon" />
          <h3>Inbox is Clear</h3>
          <p className="muted-sm">
            {isConnected
              ? 'Waiting for guests to scan your QR code and submit karaoke requests.'
              : 'Enter your DJ Passkey in Settings to receive live guest requests, or click "Add Local Test Request" to test sourcing & Virtual DJ drag-and-drop right now.'}
          </p>
        </div>
      ) : (
        <div className="request-grid">
          {orderedRequests.map((req) => {
            const hasLocal = Boolean(req.localFilePath);
            const isDeclining = decliningId === req.id;
            const fairness = getFairness(req);

            return (
              <div key={req.id} className="request-card">
                <div className="request-card-top">
                  <div className="badge-row">
                    {fairness.sungOrQueuedTonight === 0 ? (
                      <span
                        className="pill pill-fair-first"
                        title="First song tonight — hasn't sung or been queued yet!"
                      >
                        <Star size={11} /> 1st Song Tonight
                      </span>
                    ) : fairness.sungOrQueuedTonight === 1 ? (
                      <span
                        className="pill pill-fair-repeat"
                        title="Already has 1 song sung or queued tonight"
                      >
                        <Mic2 size={11} /> 2nd Song Tonight
                      </span>
                    ) : (
                      <span
                        className="pill pill-fair-frequent"
                        title={`Already sung or queued ${fairness.sungOrQueuedTonight} times tonight`}
                      >
                        <Flame size={11} /> {fairness.sungOrQueuedTonight}x Tonight
                      </span>
                    )}
                    {hasLocal ? (
                      <span className="pill pill-green">
                        <CheckCircle2 size={12} /> {req.inLibrary ? 'In Library' : 'Sourced & Ready'}
                      </span>
                    ) : (
                      <span className="pill pill-amber">
                        <Sparkles size={12} /> Needs Sourcing
                      </span>
                    )}
                    {req.youtubeUrl ? (
                      <span className="pill pill-rose">
                        <Youtube size={12} /> YouTube Linked
                      </span>
                    ) : null}
                    {req.seekingDuet ? (
                      <span className={`pill ${req.duetPartnerName ? 'pill-green' : 'pill-cyan'}`}>
                        {req.duetPartnerName
                          ? `🤝 Duet Matched: ${req.duetPartnerName}`
                          : `🤝 Seeking ${
                              req.duetPreference === 'male'
                                ? 'Male Part'
                                : req.duetPreference === 'female'
                                  ? 'Female Part'
                                  : 'Duet Partner'
                            }`}
                      </span>
                    ) : null}
                  </div>
                  <span className="time-label">
                    {new Date(req.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>

                <div className="request-song">{req.songTitle}</div>
                <div className="request-meta">
                  <span>{req.artist || 'Unknown Artist'}</span>
                  {req.brand ? <span className="brand-chip">{req.brand}</span> : null}
                </div>

                <div className="singer-row">
                  <Mic2 size={14} className="text-accent" />
                  <strong>
                    {req.duetPartnerName
                      ? `${req.singerName} & ${req.duetPartnerName}`
                      : req.singerName}
                  </strong>
                  {req.notes ? <span className="note-chip">&ldquo;{req.notes}&rdquo;</span> : null}
                </div>

                {req.seekingDuet && !req.duetPartnerName ? (
                  <div
                    className="muted-xs"
                    style={{
                      marginTop: 6,
                      padding: '6px 10px',
                      borderRadius: 8,
                      background: 'rgba(56, 189, 248, 0.1)',
                      border: '1px solid rgba(56, 189, 248, 0.28)',
                      color: '#bae6fd',
                    }}
                  >
                    🤝 Held until a{' '}
                    {req.duetPreference === 'male'
                      ? 'male'
                      : req.duetPreference === 'female'
                        ? 'female'
                        : 'duet'}{' '}
                    partner joins — once matched, it auto-pushes straight to VirtualDJ! (Or click{' '}
                    <strong>Queue Myself (Host Duet)</strong> below.)
                  </div>
                ) : null}

                {hasLocal ? (
                  <div className="local-file-strip">
                    <div
                      className="drag-pill"
                      draggable
                      onDragStart={(e) => {
                        e.preventDefault();
                        window.karaokeApi.startDrag(req.localFilePath!);
                      }}
                      title="Drag straight onto a Virtual DJ deck or Sidelist"
                    >
                      <GripVertical size={14} /> Drag to Virtual DJ
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      onClick={() => window.karaokeApi.revealFile(req.localFilePath!)}
                    >
                      <FolderOpen size={13} /> Folder
                    </button>
                  </div>
                ) : null}

                {isDeclining ? (
                  <div className="decline-box">
                    <div className="muted-xs" style={{ marginBottom: 6 }}>
                      Optional note shown to the guest:
                    </div>
                    <div className="preset-chips">
                      {DECLINE_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          className="chip-btn"
                          onClick={() => {
                            onDecline(req, preset);
                            setDecliningId(null);
                            setCustomReason('');
                          }}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                    <div className="inline-form" style={{ marginTop: 8 }}>
                      <input
                        type="text"
                        placeholder="Or type custom reason…"
                        value={customReason}
                        onChange={(e) => setCustomReason(e.target.value)}
                      />
                      <button
                        type="button"
                        className="btn btn-danger btn-xs"
                        onClick={() => {
                          onDecline(req, customReason.trim());
                          setDecliningId(null);
                          setCustomReason('');
                        }}
                      >
                        Decline
                      </button>
                      <button
                        type="button"
                        className="btn btn-amber btn-xs"
                        title="Pause this device for tonight (auto-resets next gig; unblock anytime)"
                        onClick={() => {
                          onBlockGuest(req, { permanent: false, reason: customReason.trim() });
                          setDecliningId(null);
                          setCustomReason('');
                        }}
                      >
                        <ShieldBan size={13} /> Block Tonight
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-xs"
                        title="Permanently ban this device & IP from all Curzaoke gigs"
                        onClick={() => {
                          onBlockGuest(req, { permanent: true, reason: customReason.trim() });
                          setDecliningId(null);
                          setCustomReason('');
                        }}
                      >
                        🚫 Perma-Ban
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        onClick={() => setDecliningId(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="request-actions">
                    {req.seekingDuet && !req.duetPartnerName ? (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => onApprove(req, { forceHostDuet: true })}
                        title="Override duet hold and push straight into the queue (e.g. Host singing duet with them!)"
                      >
                        <CheckCircle2 size={15} /> Queue Myself (Host Duet)
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => onApprove(req)}
                        title={
                          hasLocal && vdjLiveConnected
                            ? 'Approves and pushes straight into VirtualDJ Karaoke Queue!'
                            : 'Approve request into queue'
                        }
                      >
                        <CheckCircle2 size={15} />{' '}
                        {hasLocal && vdjLiveConnected ? 'Approve → VDJ' : 'Approve'}
                      </button>
                    )}
                    {!hasLocal && req.youtubeUrl ? (
                      <button
                        type="button"
                        className="btn btn-amber btn-sm"
                        disabled={downloadingReqId === req.id}
                        onClick={() => onQuickDownload(req)}
                        title="Downloads YouTube karaoke MP4 and auto-approves into VirtualDJ!"
                      >
                        {downloadingReqId === req.id ? (
                          <>
                            <Loader2 size={14} className="spin" /> Downloading…
                          </>
                        ) : (
                          <>
                            <DownloadCloud size={15} />{' '}
                            {req.seekingDuet && !req.duetPartnerName
                              ? 'Pre-Download Track'
                              : vdjLiveConnected
                                ? 'Download & Queue → VDJ'
                                : 'Download for VDJ'}
                          </>
                        )}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => onOpenSourcing(req)}
                    >
                      <Sparkles size={15} /> {hasLocal ? 'Change Track' : 'Source / Search'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm text-red"
                      onClick={() => {
                        setDecliningId(req.id);
                        setCustomReason('');
                      }}
                    >
                      <XCircle size={15} /> Decline
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

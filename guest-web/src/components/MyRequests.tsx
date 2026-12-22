import React from 'react';
import {
  Clock,
  CheckCircle2,
  XCircle,
  Mic2,
  Trash2,
  Sparkles,
  Bell,
  BellRing,
  BellOff,
  RotateCcw,
  Smartphone,
} from 'lucide-react';
import type { SongRequestDoc } from '@karaoke-desk/shared';

interface MyRequestsProps {
  requests: SongRequestDoc[];
  acceptingRequests: boolean;
  stageAlertsEnabled: boolean;
  pushSubscribed: boolean;
  canInstallPwa: boolean;
  isIosSafariBrowser: boolean;
  browserNotifPermission: NotificationPermission | 'unsupported';
  onEnableStageAlerts: () => Promise<void>;
  onDisableStageAlerts: () => void;
  onInstallPwa: () => Promise<void>;
  onCancel: (requestId: string) => Promise<void>;
  onReRequest: (req: SongRequestDoc) => Promise<void>;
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

export const MyRequests: React.FC<MyRequestsProps> = ({
  requests,
  acceptingRequests,
  stageAlertsEnabled,
  pushSubscribed,
  canInstallPwa,
  isIosSafariBrowser,
  browserNotifPermission,
  onEnableStageAlerts,
  onDisableStageAlerts,
  onInstallPwa,
  onCancel,
  onReRequest,
}) => {
  const alertCard = (
    <div className="stack-md">
      <div className={`stage-alert-banner ${stageAlertsEnabled ? 'active' : ''}`}>
        <div className="stage-alert-copy">
          <div className="label-inline">
            {stageAlertsEnabled ? (
              <BellRing size={16} className="text-gold" />
            ) : (
              <Bell size={16} className="muted-icon" />
            )}
            <strong>
              {pushSubscribed
                ? 'Lock-Screen Push Alerts Active!'
                : stageAlertsEnabled
                  ? 'Stage Turn Alerts Active'
                  : 'Get Notified When It’s Your Turn'}
            </strong>
          </div>
          <div className="muted-text" style={{ margin: '3px 0 0', fontSize: '0.79rem' }}>
            {pushSubscribed
              ? 'Even if your phone is locked or you’re in another app, we’ll buzz your lock screen when you’re Up Next or called to the mic!'
              : stageAlertsEnabled && browserNotifPermission === 'granted'
                ? 'Tap Notify Me to activate background push alerts, or keep this page open for live chime + vibration alerts.'
                : isIosSafariBrowser
                  ? 'iPhone tip: tap Share → “Add to Home Screen” to install Curzaoke and get real lock-screen alerts!'
                  : 'Turn on alerts so your phone buzzes when it’s your turn on stage — even if you’re away from your browser.'}
          </div>
        </div>
        {pushSubscribed ? (
          <button
            type="button"
            className="btn btn-xs btn-secondary"
            onClick={onDisableStageAlerts}
          >
            <BellOff size={13} /> Mute
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-xs btn-primary"
            onClick={onEnableStageAlerts}
          >
            <BellRing size={13} /> Notify Me
          </button>
        )}
      </div>

      {canInstallPwa ? (
        <button type="button" className="pwa-install-banner" onClick={onInstallPwa}>
          <Smartphone size={17} className="text-gold" />
          <div>
            <strong>Add Curzaoke App to Your Home Screen</strong>
            <span>Instant 1-tap access &amp; background lock-screen stage alerts</span>
          </div>
        </button>
      ) : null}
    </div>
  );

  if (requests.length === 0) {
    return (
      <div className="stack-md">
        {alertCard}
        <div className="empty-state">
          <Mic2 size={36} className="muted-icon" />
          <h3>No Requests Yet</h3>
          <p className="muted-text">
            Search the songbook or request a new track—your live approval status and queue spot will
            appear right here.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="stack-md">
      {alertCard}
      {requests.map((req) => {
        const isOnMyWay = Boolean(req.djNote?.startsWith('ON_MY_WAY::'));
        const isMissedStage =
          req.status === 'declined' && Boolean(req.djNote?.startsWith('MISSED_STAGE::'));
        const isExplicitUpNext =
          req.status === 'approved' && Boolean(req.djNote?.startsWith('UP_NEXT::'));
        const meta = isOnMyWay
          ? {
              label: 'On Your Way to Stage!',
              className: 'pill-green',
              icon: <CheckCircle2 size={13} />,
            }
          : isMissedStage
            ? {
                label: 'Missed Your Turn on Stage',
                className: 'pill-amber',
                icon: <Clock size={13} />,
              }
            : isExplicitUpNext
              ? {
                  label: 'Up Next — Get Ready!',
                  className: 'pill-amber',
                  icon: <BellRing size={13} />,
                }
              : (STATUS_META[req.status] ?? STATUS_META.pending);
        const cleanDjNote =
          req.djNote?.replace(/^(MISSED_STAGE|UP_NEXT|ON_MY_WAY|STAGE_CALL)::(?:\d+::)?/, '') ?? '';
        const pos = req.queuePosition;
        return (
          <div
            key={req.id}
            className={`card request-status-card ${req.status === 'playing' ? 'card-playing' : ''}`}
          >
            <div className="row-between">
              <div className="label-inline" style={{ flexWrap: 'wrap', gap: 6 }}>
                <span className={`pill ${meta.className}`}>
                  {meta.icon}
                  {meta.label}
                </span>
                {req.status === 'approved' && typeof pos === 'number' && pos >= 1 ? (
                  <span className={`queue-pos-chip ${isExplicitUpNext ? 'up-next' : ''}`}>
                    {isExplicitUpNext ? '⚡ UP NEXT — HEAD NEAR STAGE!' : `In Queue (#${pos})`}
                  </span>
                ) : null}
              </div>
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

            {cleanDjNote ? (
              <div className="dj-note-box">
                <strong>DJ Note:</strong> {cleanDjNote}
              </div>
            ) : null}

            {isMissedStage ? (
              <div style={{ marginTop: 8 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-full"
                  disabled={!acceptingRequests}
                  onClick={() => onReRequest(req)}
                >
                  <RotateCcw size={15} /> Re-Request This Song
                </button>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
};

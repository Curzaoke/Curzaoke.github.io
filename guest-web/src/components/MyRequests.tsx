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
  isStandalonePwa: boolean;
  isMobileBrowser: boolean;
  pwaInstalledOnDevice: boolean;
  isIosSafariBrowser: boolean;
  browserNotifPermission: NotificationPermission | 'unsupported';
  onEnableStageAlerts: () => Promise<void>;
  onDisableStageAlerts: () => void;
  onSendTestAlert: () => Promise<void>;
  onInstallPwa: () => Promise<void>;
  onCancel: (requestId: string) => Promise<void>;
  onChangeSong: (requestId: string) => Promise<void>;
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
  isStandalonePwa,
  isMobileBrowser,
  pwaInstalledOnDevice,
  isIosSafariBrowser,
  browserNotifPermission,
  onEnableStageAlerts,
  onDisableStageAlerts,
  onSendTestAlert,
  onInstallPwa,
  onCancel,
  onChangeSong,
  onReRequest,
}) => {
  const alertCard = (
    <div className="stack-md">
      {isMobileBrowser && !isStandalonePwa ? (
        <div className="pwa-redirect-card">
          <div className="pwa-redirect-top">
            <img src="./curzaoke-pick.png" alt="" className="pwa-redirect-icon" />
            <div>
              <strong>
                {pwaInstalledOnDevice
                  ? 'Open Your Installed Curzaoke App!'
                  : isIosSafariBrowser
                    ? 'Add Curzaoke to Home Screen for Alerts'
                    : 'Install Curzaoke App for Lock-Screen Alerts'}
              </strong>
              <p className="muted-text" style={{ margin: '3px 0 0', fontSize: '0.78rem' }}>
                {pwaInstalledOnDevice
                  ? 'Phone browsers mute website alerts — tap the blue Curzaoke pick icon on your Home Screen so your stage pop-ups & quick replies buzz cleanly!'
                  : isIosSafariBrowser
                    ? 'iPhone Safari only allows stage push alerts inside the Home Screen app: tap Share (⬆️) → “Add to Home Screen” → open the Curzaoke icon!'
                    : 'Mobile browser tabs don’t show lock-screen stage alerts reliably. Install the lightweight Curzaoke app (takes 2 seconds, zero app store!) and open it from your Home Screen.'}
              </p>
            </div>
          </div>
          {canInstallPwa ? (
            <button type="button" className="btn btn-primary btn-full btn-sm" onClick={onInstallPwa}>
              <Smartphone size={15} /> Install Curzaoke App (1 Tap)
            </button>
          ) : null}
        </div>
      ) : null}

      <div className={`stage-alert-banner ${pushSubscribed ? 'active' : ''}`}>
        <div className="stage-alert-copy">
          <div className="label-inline">
            {pushSubscribed || stageAlertsEnabled ? (
              <BellRing size={16} className="text-gold" />
            ) : (
              <Bell size={16} className="muted-icon" />
            )}
            <strong>
              {pushSubscribed
                ? 'Lock-Screen Stage Alerts Active!'
                : isIosSafariBrowser
                  ? 'Stage Alerts Need Home Screen App'
                  : stageAlertsEnabled
                    ? 'Enable Lock-Screen Stage Alerts'
                    : 'Get Notified When It’s Your Turn'}
            </strong>
          </div>
          <div className="muted-text" style={{ margin: '3px 0 0', fontSize: '0.79rem' }}>
            {pushSubscribed
              ? 'We’ll buzz your screen with instant “On My Way!” & “Need 1 Min!” quick-reply buttons when the DJ calls you!'
              : isIosSafariBrowser
                ? 'Follow the 2-step guide above, then tap Notify Me inside the Curzaoke Home Screen app.'
                : browserNotifPermission === 'denied'
                  ? 'Notifications are blocked in your phone settings — allow notifications for Curzaoke to get stage buzzes.'
                  : 'Tap Notify Me so your phone pops up a heads-up alert with quick replies when it’s your turn to sing.'}
          </div>
        </div>
        {isIosSafariBrowser ? null : pushSubscribed ? (
          <div className="label-inline" style={{ gap: 6 }}>
            <button
              type="button"
              className="btn btn-xs btn-secondary"
              onClick={onSendTestAlert}
              title="Send a test alert to your phone right now"
            >
              Test
            </button>
            <button
              type="button"
              className="btn btn-xs btn-secondary"
              onClick={onDisableStageAlerts}
            >
              <BellOff size={13} /> Mute
            </button>
          </div>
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
        const isNeedMinute = Boolean(req.djNote?.startsWith('NEED_MIN::'));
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
          : isNeedMinute
            ? {
                label: 'Told DJ — Need 1 Min!',
                className: 'pill-amber',
                icon: <Clock size={13} />,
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
          req.djNote?.replace(/^(MISSED_STAGE|UP_NEXT|ON_MY_WAY|NEED_MIN|STAGE_CALL)::(?:\d+::)?/, '') ?? '';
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
                {req.status === 'approved' && isExplicitUpNext ? (
                  <span className="queue-pos-chip up-next">
                    ⚡ UP NEXT — HEAD NEAR STAGE!
                  </span>
                ) : null}
              </div>
              {(req.status === 'pending' || req.status === 'approved') && req.id ? (
                <div className="btn-row" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-xs"
                    onClick={() => onChangeSong(req.id!)}
                    title="Cancel this pick and choose a different song"
                  >
                    <RotateCcw size={12} /> Change Song
                  </button>
                  {req.status === 'pending' ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      onClick={() => onCancel(req.id!)}
                    >
                      <Trash2 size={13} /> Cancel
                    </button>
                  ) : null}
                </div>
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

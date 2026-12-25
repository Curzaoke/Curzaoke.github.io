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
  BellRing,
  Zap,
  UserX,
  ShieldBan,
  ShieldCheck,
  Timer,
  Ban,
  Moon,
  Tv,
  QrCode,
  Type,
  Disc3,
  Radio,
} from 'lucide-react';
import { normalizeForSearch, type BlockedGuestDoc, type LocalTrack } from '@karaoke-desk/shared';
import type { ResolvedRequest, VdjBannerFont, VdjOverlayTheme } from '../types';

interface QueuePageProps {
  tracks: LocalTrack[];
  activeQueue: ResolvedRequest[];
  historyRequests: ResolvedRequest[];
  blockedGuests: BlockedGuestDoc[];
  vdjLiveConnected: boolean;
  vdjAutoCallEnabled: boolean;
  vdjQueueTarget: 'karaoke' | 'sidelist' | 'decks';
  vdjQrVisible: boolean;
  vdjBannerText: string;
  vdjOverlayTheme: VdjOverlayTheme;
  vdjBannerFont: VdjBannerFont;
  pendingGraceCall: { reqId: string; singerName: string; deckLetter: 'A' | 'B'; secondsLeft: number } | null;
  onCancelGraceCall: () => void;
  onChangeVdjQueueTarget: (target: 'karaoke' | 'sidelist' | 'decks') => Promise<void>;
  onLoadNextFreeDeck: () => Promise<void>;
  onSwapTrack: (req: ResolvedRequest, replacement: LocalTrack) => Promise<void>;
  onToggleVdjAutoCall: () => Promise<void>;
  onToggleVdjQr: () => Promise<void>;
  onSendVdjBanner: (
    text: string,
    opts?: { theme?: VdjOverlayTheme; fontStyle?: VdjBannerFont }
  ) => Promise<void>;
  onToggleVdjVideo: () => Promise<void>;
  onLoadToVdjDeck: (req: ResolvedRequest, deck: 1 | 2) => Promise<void>;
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
  onNotify: (msg: string) => void;
}

export const QueuePage: React.FC<QueuePageProps> = ({
  tracks,
  activeQueue,
  historyRequests,
  blockedGuests,
  vdjLiveConnected,
  vdjAutoCallEnabled,
  vdjQueueTarget,
  vdjQrVisible,
  vdjBannerText,
  vdjOverlayTheme,
  vdjBannerFont,
  pendingGraceCall,
  onCancelGraceCall,
  onChangeVdjQueueTarget,
  onLoadNextFreeDeck,
  onSwapTrack,
  onToggleVdjAutoCall,
  onToggleVdjQr,
  onSendVdjBanner,
  onToggleVdjVideo,
  onLoadToVdjDeck,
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
  onNotify,
}) => {
  const [viewMode, setViewMode] = useState<'active' | 'history' | 'blocked'>('active');
  const [confirmBlockId, setConfirmBlockId] = useState<string | null>(null);
  const [swapReqId, setSwapReqId] = useState<string | null>(null);
  const [swapQuery, setSwapQuery] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [vdjTextOpen, setVdjTextOpen] = useState(true);
  const [vdjText, setVdjText] = useState(vdjBannerText);
  const [vdjFont, setVdjFont] = useState<VdjBannerFont>(vdjBannerFont);
  const [vdjTheme, setVdjTheme] = useState<VdjOverlayTheme>(vdjOverlayTheme);
  const [sendingText, setSendingText] = useState(false);
  const [togglingQr, setTogglingQr] = useState(false);

  const nextWaitingSinger = activeQueue.find((r) => r.status === 'approved');

  const handleFlashText = async (
    msg: string,
    overrideOpts?: { theme?: VdjOverlayTheme; fontStyle?: VdjBannerFont }
  ) => {
    setSendingText(true);
    try {
      await onSendVdjBanner(msg, {
        theme: overrideOpts?.theme ?? vdjTheme,
        fontStyle: overrideOpts?.fontStyle ?? vdjFont,
      });
    } finally {
      setSendingText(false);
    }
  };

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
            onClick={onSyncVdjPlaylist}
            title="Syncs Curzaoke Live Queue.m3u with singer names"
          >
            <RefreshCw size={14} /> Sync Queue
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

      <div className="vdj-stage-bar">
        <div className="vdj-stage-top">
          <span className="vdj-stage-status">
            <span className={`status-dot ${vdjLiveConnected ? 'online' : ''}`} />
            <strong>VirtualDJ</strong>
            <span className="muted-xs">{vdjLiveConnected ? 'Connected' : 'Standby'}</span>
          </span>
          <div className="btn-row wrap" style={{ gap: 6 }}>
            <button
              type="button"
              className="btn btn-primary btn-xs"
              onClick={onLoadNextFreeDeck}
              disabled={!activeQueue.some((r) => r.status === 'approved' && r.localFilePath)}
              title="Safely loads the next waiting singer onto whichever deck (A or B) is NOT currently playing — zero accidental cutoffs!"
            >
              <Disc3 size={12} /> Load Free Deck
            </button>
            <select
              value={vdjQueueTarget}
              onChange={(e) =>
                onChangeVdjQueueTarget(e.target.value as 'karaoke' | 'sidelist' | 'decks')
              }
              aria-label="VirtualDJ Queue Target"
              className="vdj-mini-select"
              title="Choose where Curzaoke sends approved songs in VirtualDJ (works even without Karaoke Mode!)"
            >
              <option value="karaoke">🎤 Karaoke Tab</option>
              <option value="sidelist">📋 Sidelist</option>
              <option value="decks">💿 Decks Only</option>
            </select>
            <button
              type="button"
              className={`btn btn-xs ${vdjQrVisible ? 'btn-danger' : 'btn-secondary'}`}
              disabled={togglingQr}
              onClick={async () => {
                setTogglingQr(true);
                try {
                  await onToggleVdjQr();
                } finally {
                  setTogglingQr(false);
                }
              }}
              title="Toggle your Curzaoke QR Code directly on VirtualDJ's Video Screen"
            >
              <QrCode size={12} /> {togglingQr ? '…' : vdjQrVisible ? 'Hide QR' : 'QR on VDJ'}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-xs"
              onClick={onToggleVdjVideo}
              title="Activate / Toggle VirtualDJ Master Video output"
            >
              <Tv size={12} /> Video
            </button>
            <button
              type="button"
              className={`btn btn-xs ${vdjAutoCallEnabled ? 'btn-primary' : 'btn-secondary'}`}
              onClick={onToggleVdjAutoCall}
              title="Auto-Call Singer when you load their song onto Deck A or B in VirtualDJ (6s accidental-drag grace window!)"
            >
              <Radio size={12} /> Auto-Call {vdjAutoCallEnabled ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              className={`btn btn-xs ${vdjTextOpen ? 'btn-secondary' : 'btn-ghost'}`}
              onClick={() => setVdjTextOpen((v) => !v)}
              title="Show or hide Live VDJ Screen Text Box"
            >
              <Type size={12} /> Banner
            </button>
          </div>
        </div>

        {pendingGraceCall ? (
          <div
            className="row-between"
            style={{
              padding: '6px 10px',
              borderRadius: 9,
              background: 'rgba(245, 158, 11, 0.14)',
              border: '1px solid rgba(245, 158, 11, 0.4)',
              fontSize: '0.78rem',
            }}
          >
            <span>
              ⏳ Deck {pendingGraceCall.deckLetter} loaded — calling{' '}
              <strong>{pendingGraceCall.singerName}</strong> in {pendingGraceCall.secondsLeft}s…
              (swap track if accidental!)
            </span>
            <button
              type="button"
              className="btn btn-danger btn-xs"
              onClick={onCancelGraceCall}
            >
              Cancel Alert
            </button>
          </div>
        ) : null}

        {vdjTextOpen ? (
          <div className="vdj-stage-text-panel">
            <div className="inline-form" style={{ gap: 6 }}>
              <input
                type="text"
                value={vdjText}
                onChange={(e) => setVdjText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && vdjText.trim() && !sendingText) {
                    e.preventDefault();
                    handleFlashText(vdjText.trim());
                  }
                }}
                placeholder="Live message for VDJ TV screen (e.g. Up Next: Brad!)…"
                maxLength={100}
              />
              <button
                type="button"
                className="btn btn-primary btn-xs"
                disabled={sendingText || !vdjText.trim()}
                onClick={() => handleFlashText(vdjText.trim())}
              >
                Send
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                disabled={sendingText}
                onClick={() => {
                  setVdjText('');
                  handleFlashText('');
                }}
              >
                Clear
              </button>
            </div>
            <div className="vdj-stage-presets">
              {nextWaitingSinger ? (
                <button
                  type="button"
                  className="chip-btn"
                  disabled={sendingText}
                  onClick={() => {
                    const m = `UP NEXT: ${nextWaitingSinger.singerName} — ${nextWaitingSinger.songTitle}`;
                    setVdjText(m);
                    handleFlashText(m);
                  }}
                >
                  🎤 Up Next: {nextWaitingSinger.singerName}
                </button>
              ) : null}
              <button
                type="button"
                className="chip-btn"
                disabled={sendingText}
                onClick={() => {
                  const m = 'SCAN THE QR CODE TO REQUEST A SONG!';
                  setVdjText(m);
                  handleFlashText(m);
                }}
              >
                📱 Scan QR
              </button>
              <button
                type="button"
                className="chip-btn"
                disabled={sendingText}
                onClick={() => {
                  const m = 'LAST ORDERS FOR KARAOKE REQUESTS!';
                  setVdjText(m);
                  handleFlashText(m);
                }}
              >
                ⏰ Last Orders
              </button>
              <select
                value={vdjFont}
                onChange={(e) => {
                  const next = e.target.value as VdjBannerFont;
                  setVdjFont(next);
                  if (vdjText.trim()) handleFlashText(vdjText.trim(), { fontStyle: next });
                }}
                aria-label="Banner Font Style"
                className="vdj-mini-select"
              >
                <option value="modern-bold">Modern Bold</option>
                <option value="curzaoke-script">Curzaoke Script</option>
                <option value="clean-sans">Clean Sans</option>
                <option value="classic-serif">Classic Serif</option>
              </select>
              <select
                value={vdjTheme}
                onChange={(e) => {
                  const next = e.target.value as VdjOverlayTheme;
                  setVdjTheme(next);
                  if (vdjText.trim()) handleFlashText(vdjText.trim(), { theme: next });
                }}
                aria-label="Banner Theme"
                className="vdj-mini-select"
              >
                <option value="midnight-gold">Midnight Gold</option>
                <option value="neon-sapphire">Neon Sapphire</option>
                <option value="ruby-stage">Ruby Stage</option>
                <option value="minimal-dark">Minimal Dark</option>
              </select>
            </div>
          </div>
        ) : null}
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
                        title="Drag straight onto a VirtualDJ Deck, Sidelist, or Karaoke Queue!"
                      >
                        <GripVertical size={14} /> Drag to VDJ
                      </div>
                      {!showHistory ? (
                        <>
                          <button
                            type="button"
                            className="btn btn-primary btn-xs"
                            onClick={() => onSendToVdj(req)}
                            title="Add song + singer name directly into VirtualDJ's Karaoke queue"
                          >
                            <Send size={12} /> Send to Karaoke
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-xs"
                            onClick={() => onLoadToVdjDeck(req, 1)}
                            title="Load directly onto VirtualDJ Deck A (and auto-call singer if Auto-Call is ON)"
                          >
                            <Disc3 size={12} /> Deck A
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-xs"
                            onClick={() => onLoadToVdjDeck(req, 2)}
                            title="Load directly onto VirtualDJ Deck B (and auto-call singer if Auto-Call is ON)"
                          >
                            <Disc3 size={12} /> Deck B
                          </button>
                        </>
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
                        className="btn btn-secondary btn-xs"
                        onClick={() => {
                          if (swapReqId === req.id) {
                            setSwapReqId(null);
                            setSwapQuery('');
                          } else {
                            setSwapReqId(req.id);
                            setSwapQuery('');
                          }
                        }}
                        title="Swap to a different karaoke version or completely different song right on the deck (no Missed Stage!)"
                      >
                        <RefreshCw size={12} /> Swap Track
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
                {swapReqId === req.id && !showHistory ? (
                  <div className="swap-drawer">
                    <div className="row-between">
                      <strong style={{ fontSize: '0.8rem' }}>
                        🔄 Instant Track Swap for {req.singerName}
                      </strong>
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        onClick={() => {
                          setSwapReqId(null);
                          setSwapQuery('');
                        }}
                      >
                        Close
                      </button>
                    </div>
                    <input
                      type="text"
                      value={swapQuery}
                      onChange={(e) => setSwapQuery(e.target.value)}
                      placeholder="Search any replacement song or pick another version below…"
                      style={{
                        width: '100%',
                        padding: '7px 10px',
                        borderRadius: 8,
                        border: '1px solid rgba(255,255,255,0.14)',
                        background: 'rgba(11,17,34,0.9)',
                        color: 'var(--text)',
                        fontSize: '0.8rem',
                      }}
                    />
                    {(() => {
                      const q = normalizeForSearch(swapQuery);
                      const sameTitleNorm = normalizeForSearch(req.songTitle);
                      const matches = tracks
                        .filter((t) => {
                          if (
                            req.localFilePath &&
                            t.filePath.toLowerCase() === req.localFilePath.toLowerCase()
                          ) {
                            return false;
                          }
                          if (q.length >= 2) {
                            const hay = normalizeForSearch(`${t.artist} ${t.title} ${t.brand}`);
                            return q.split(' ').every((tok) => hay.includes(tok));
                          }
                          return (
                            sameTitleNorm.length >= 2 &&
                            normalizeForSearch(t.title).includes(sameTitleNorm)
                          );
                        })
                        .slice(0, 6);

                      if (matches.length === 0) {
                        return (
                          <div className="muted-xs">
                            {q.length >= 2
                              ? 'No library matches — try different keywords.'
                              : 'No alternate version of this exact song found — type any song name above to swap!'}
                          </div>
                        );
                      }

                      return matches.map((t) => (
                        <div key={t.id} className="swap-option-row">
                          <div style={{ minWidth: 0 }}>
                            <strong style={{ display: 'block' }}>{t.title}</strong>
                            <span className="muted-xs">
                              {t.artist} {t.brand ? `• ${t.brand}` : ''}
                            </span>
                          </div>
                          <button
                            type="button"
                            className="btn btn-primary btn-xs"
                            onClick={async () => {
                              await onSwapTrack(req, t);
                              setSwapReqId(null);
                              setSwapQuery('');
                            }}
                          >
                            Swap &amp; Load
                          </button>
                        </div>
                      ));
                    })()}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

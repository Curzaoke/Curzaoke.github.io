import React, { useState } from 'react';
import { Mic2, X, Lock, Sparkles, Send, Info } from 'lucide-react';
import { moderateGuestSubmission, type PublicTrack } from '@karaoke-desk/shared';

interface RequestModalProps {
  track: PublicTrack | null;
  customDraft?: {
    artist: string;
    title: string;
    youtubeUrl: string;
    youtubeTitle: string;
    isManual?: boolean;
  } | null;
  pinRequired: boolean;
  acceptingRequests: boolean;
  initialSingerName: string;
  singerNameLocked?: boolean;
  initialPin: string;
  onClose: () => void;
  onSubmit: (payload: {
    singerName: string;
    artist: string;
    songTitle: string;
    trackId: string | null;
    brand: string;
    inLibrary: boolean;
    youtubeUrl: string;
    youtubeTitle: string;
    notes: string;
    pin: string;
  }) => Promise<void>;
}

export const RequestModal: React.FC<RequestModalProps> = ({
  track,
  customDraft,
  pinRequired,
  acceptingRequests,
  initialSingerName,
  singerNameLocked = false,
  initialPin,
  onClose,
  onSubmit,
}) => {
  const [singerName, setSingerName] = useState(initialSingerName);
  const [notes, setNotes] = useState('');
  const [pin, setPin] = useState(initialPin);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!track && !customDraft) return null;

  const effectiveName = (singerNameLocked && initialSingerName ? initialSingerName : singerName).trim();
  const isLibrary = Boolean(track);
  const artist = track ? track.artist : customDraft?.artist ?? '';
  const songTitle = track ? track.title : customDraft?.title ?? '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveName) {
      setError('Please enter your singer name.');
      return;
    }
    if (pinRequired && !pin.trim()) {
      setError('Please enter tonight’s Gig PIN (ask the DJ or check the screen).');
      return;
    }
    const mod = moderateGuestSubmission({
      singerName: effectiveName,
      songTitle,
      artist,
      notes: notes.trim(),
      inLibrary: isLibrary,
    });
    if (!mod.allowed) {
      setError(mod.reason || 'Please keep names and notes clean and respectful.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await onSubmit({
        singerName: effectiveName,
        artist,
        songTitle,
        trackId: track?.id ?? null,
        brand: track?.brand ?? '',
        inLibrary: isLibrary,
        youtubeUrl: customDraft?.youtubeUrl ?? '',
        youtubeTitle: customDraft?.youtubeTitle ?? '',
        notes: notes.trim(),
        pin: pin.trim(),
      });
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not send request.';
      if (msg.toLowerCase().includes('permission')) {
        setError(
          pinRequired
            ? 'Request rejected — check the Gig PIN or confirm requests are open.'
            : 'Requests are currently paused by the DJ.'
        );
      } else {
        setError(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-row">
            <span className={`pill ${isLibrary ? 'pill-green' : 'pill-amber'}`}>
              {isLibrary ? (
                <>
                  <Mic2 size={13} /> In DJ Library
                </>
              ) : (
                <>
                  <Sparkles size={13} /> New Song Request
                </>
              )}
            </span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <div className="modal-song-card">
          <div className="modal-song-title">{songTitle}</div>
          <div className="modal-song-artist">
            {artist || 'Requested Track'}
            {track?.brand ? <span className="brand-chip">{track.brand}</span> : null}
          </div>
          {customDraft?.youtubeUrl ? (
            <div className="modal-yt-ref">Linked YouTube Karaoke track attached</div>
          ) : null}
        </div>

        {customDraft?.isManual ? (
          <div className="manual-disclaimer" style={{ marginBottom: 14 }}>
            <Info size={15} className="text-gold" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              Manual requests are not guaranteed — the DJ will try to find a karaoke version for the{' '}
              <strong>next Curzaoke night, not tonight</strong>.
            </div>
          </div>
        ) : null}

        {!acceptingRequests ? (
          <div className="alert-banner alert-amber">
            Requests are currently paused by the DJ. Check back shortly!
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="stack-md">
          {singerNameLocked && initialSingerName ? (
            <div className="locked-name-chip">
              <Lock size={14} className="text-gold" />
              <div>
                <strong>Singing as: {initialSingerName}</strong>
                <span>Locked to this phone tonight for fair queue rotation</span>
              </div>
            </div>
          ) : (
            <label className="field">
              <span>Your Stage Name (Locked for Tonight) *</span>
              <input
                type="text"
                placeholder="e.g. Sarah, or Brad"
                value={singerName}
                onChange={(e) => setSingerName(e.target.value)}
                maxLength={60}
                autoFocus
                required
              />
            </label>
          )}

          <label className="field">
            <span>Optional Note for the DJ (Duet partner, key change…)</span>
            <input
              type="text"
              placeholder="e.g. Duet with Tom, key down 1, birthday!"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={200}
            />
          </label>

          {pinRequired ? (
            <label className="field">
              <span className="label-inline">
                <Lock size={13} /> Tonight&apos;s Gig PIN *
              </span>
              <input
                type="text"
                inputMode="numeric"
                placeholder="Enter PIN from the DJ screen"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                maxLength={12}
                required
              />
            </label>
          ) : null}

          {error ? <div className="alert-banner alert-red">{error}</div> : null}

          <button
            type="submit"
            className="btn btn-primary btn-full"
            disabled={submitting || !acceptingRequests}
          >
            <Send size={16} />
            {submitting ? 'Sending to DJ…' : 'Send Request to DJ'}
          </button>
        </form>
      </div>
    </div>
  );
};

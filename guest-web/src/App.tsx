import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Mic2,
  Search,
  Sparkles,
  ListMusic,
  X,
  CheckCircle2,
  AlertCircle,
  Lock,
  Loader2,
  ArrowRight,
  Play,
  Square,
  Volume2,
  BellRing,
  Dices,
  ArrowLeft,
  Smartphone,
  UserCheck,
  Clock,
  Users,
  ExternalLink,
} from 'lucide-react';
import {
  groupDuplicateTracks,
  type DuetPreference,
  type GigPublicDoc,
  type GroupedTrack,
  type OpenDuetCall,
  type PublicTrack,
  type SongRequestDoc,
} from '@karaoke-desk/shared';
import { buildSearchIndex, searchTracks } from './lib/search';
import {
  categorizeTrack,
  filterTracksByVocal,
  inferTrackVocalStyle,
  ROULETTE_CROWD_FALLBACKS,
  SONG_CATEGORIES,
  type RouletteVocalFilter,
} from './lib/categories';
import {
  cancelPendingRequest,
  claimDuetPartner,
  fetchAdFreePreview,
  fetchCatalog,
  fetchGigStatus,
  fetchLockedStageName,
  fetchMyRequests,
  fetchVapidPublicKey,
  getGigIdFromUrl,
  getOrCreateGuestUid,
  lockStageName,
  sendOnMyWayAck,
  sendTestWebPush,
  submitSongRequest,
  subscribeWebPush,
  unsubscribeWebPush,
  verifyGigPin,
  type GuestStageReply,
} from './lib/api';
import { CurzaokeMark } from './components/CurzaokeMark';
import { RequestModal } from './components/RequestModal';
import { MissingRequest } from './components/MissingRequest';
import { MyRequests } from './components/MyRequests';

type Tab = 'library' | 'new' | 'mine';

function readPinFromUrl(): string {
  const params = new URLSearchParams(window.location.search);
  return params.get('pin')?.trim() ?? '';
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/**
 * Signature Curzaoke "Spotlight Showtime" Fanfare (~0.75s):
 * A punchy, bright, unmistakably musical double-sparkle + soaring major-9th stage chord
 * designed to sound completely distinct from WhatsApp/text/email pings in a noisy pub!
 */
function playStageCallChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    // Subtle master limiter feel via gentle gain envelope
    const playTone = (
      freq: number,
      startOffset: number,
      dur: number,
      type: OscillatorType,
      peak: number
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0008, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(peak, now + startOffset + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + startOffset + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + dur + 0.02);
    };

    // Quick exciting "da-da-DAAA!" ascending pub spotlight sting (E5 -> G5 -> C6 + shimmering E6/G6)
    playTone(659.25, 0.0, 0.14, 'triangle', 0.22); // E5
    playTone(1318.5, 0.0, 0.11, 'sine', 0.08);     // E6 sparkle

    playTone(783.99, 0.11, 0.14, 'triangle', 0.24); // G5
    playTone(1567.98, 0.11, 0.11, 'sine', 0.09);    // G6 sparkle

    playTone(987.77, 0.22, 0.12, 'triangle', 0.18); // B5 lead-in

    // Big bright showtime finale chord (C6 + E6 + G6)
    playTone(1046.5, 0.30, 0.44, 'triangle', 0.28); // C6
    playTone(1318.51, 0.31, 0.42, 'sine', 0.16);    // E6
    playTone(1567.98, 0.32, 0.40, 'sine', 0.13);    // G6
    playTone(523.25, 0.30, 0.42, 'sine', 0.14);     // Warm C5 body
  } catch {
    // ignore autoplay restriction
  }
}

export const App: React.FC = () => {
  const gigId = useMemo(() => getGigIdFromUrl(), []);
  const guestUid = useMemo(() => getOrCreateGuestUid(), []);
  const [tab, setTab] = useState<Tab>('library');

  // Songbook catalog state
  const [tracks, setTracks] = useState<PublicTrack[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState('');

  // Search & Category Browse state
  const [query, setQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(50);
  const [rouletteVocal, setRouletteVocal] = useState<RouletteVocalFilter>('any');
  const [rouletteTrack, setRouletteTrack] = useState<(PublicTrack & { isSuggestion?: boolean }) | null>(null);
  const [spinningRoulette, setSpinningRoulette] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [claimingDuetId, setClaimingDuetId] = useState<string | null>(null);
  const [showPostInstallModal, setShowPostInstallModal] = useState(false);

  // Live gig & guest requests
  const [gig, setGig] = useState<GigPublicDoc | null>(null);
  const [apiOnline, setApiOnline] = useState(true);
  const [myRequests, setMyRequests] = useState<SongRequestDoc[]>([]);
  const [toast, setToast] = useState('');

  // Ad-free Songbook preview player
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [previewTrack, setPreviewTrack] = useState<{
    id: string;
    title: string;
    artist: string;
    artworkUrl?: string;
  } | null>(null);
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);
  const [previewProgress, setPreviewProgress] = useState(0);

  // VIP PIN Gate state
  const [pinVerified, setPinVerified] = useState(false);
  const [pinChecking, setPinChecking] = useState(true);
  const [pinGateInput, setPinGateInput] = useState('');
  const [pinGateError, setPinGateError] = useState('');
  const [savedPin, setSavedPin] = useState(() => sessionStorage.getItem('kd_gig_pin') ?? '');

  // Modal state
  const [selectedTrack, setSelectedTrack] = useState<PublicTrack | null>(null);
  const [customDraft, setCustomDraft] = useState<{
    artist: string;
    title: string;
    youtubeUrl: string;
    youtubeTitle: string;
    isManual?: boolean;
  } | null>(null);

  // Singer Turn-to-Sing Notification State
  const [stageAlertsEnabled, setStageAlertsEnabled] = useState<boolean>(
    () => localStorage.getItem('kd_stage_alerts') !== '0'
  );
  const [browserNotifPermission, setBrowserNotifPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => (typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'));
  const [stageCallModal, setStageCallModal] = useState<{
    requestId: string;
    mode: 'now' | 'next';
    singerName: string;
    songTitle: string;
    artist: string;
    djNote?: string;
  } | null>(null);
  const [sendingOnMyWayId, setSendingOnMyWayId] = useState<string | null>(null);
  const [bubbleExpanded, setBubbleExpanded] = useState(false);
  const alertedSignatures = useRef<Set<string>>(new Set());
  const firstRequestFetchDone = useRef(false);

  const [savedSingerName, setSavedSingerName] = useState(
    () => localStorage.getItem('kd_singer_name') ?? ''
  );
  const [lockedStageName, setLockedStageName] = useState<string | null>(null);
  const [profileChecked, setProfileChecked] = useState(false);
  const [stageNameDraft, setStageNameDraft] = useState(
    () => localStorage.getItem('kd_singer_name') ?? ''
  );
  const [stageNameError, setStageNameError] = useState('');
  const [lockingName, setLockingName] = useState(false);

  // PWA Install, Standalone Detection & Background Web Push State
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [deferredInstallPrompt, setDeferredInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [pwaInstalledOnDevice, setPwaInstalledOnDevice] = useState<boolean>(
    () => localStorage.getItem('kd_pwa_installed') === '1'
  );
  const isStandalonePwa = useMemo(() => {
    return (
      window.matchMedia?.('(display-mode: standalone)').matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true
    );
  }, []);
  const isMobileBrowser = useMemo(() => {
    return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  }, []);
  const isIosSafariBrowser = useMemo(() => {
    const isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent);
    return isIos && !isStandalonePwa;
  }, [isStandalonePwa]);

  const stopSongbookPreview = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
    }
    setPreviewTrack(null);
    setLoadingPreviewId(null);
    setPreviewProgress(0);
  };

  useEffect(() => () => stopSongbookPreview(), []);

  // Register PWA Service Worker, handle Install Prompt & notification deep-link
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('tab') === 'mine') {
      setTab('mine');
    }

    if (isStandalonePwa) {
      localStorage.setItem('kd_pwa_installed', '1');
      setPwaInstalledOnDevice(true);
    }

    // Check if the Curzaoke PWA is already installed on Android Chrome
    const navWithApps = navigator as Navigator & {
      getInstalledRelatedApps?: () => Promise<Array<{ id?: string; platform?: string }>>;
    };
    navWithApps
      .getInstalledRelatedApps?.()
      .then((apps) => {
        if (Array.isArray(apps) && apps.length > 0) {
          localStorage.setItem('kd_pwa_installed', '1');
          setPwaInstalledOnDevice(true);
        }
      })
      .catch(() => {});

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      localStorage.setItem('kd_pwa_installed', '1');
      setPwaInstalledOnDevice(true);
      setDeferredInstallPrompt(null);
      setShowPostInstallModal(true);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('./sw.js')
        .then(async (reg) => {
          const existing = await reg.pushManager?.getSubscription().catch(() => null);
          if (existing) setPushSubscribed(true);
        })
        .catch(() => {});

      const onSwMessage = (event: MessageEvent) => {
        if (event.data?.type === 'OPEN_MY_QUEUE') {
          setTab('mine');
        }
      };
      navigator.serviceWorker.addEventListener('message', onSwMessage);
      return () => {
        window.removeEventListener('beforeinstallprompt', onBeforeInstall);
        window.removeEventListener('appinstalled', onAppInstalled);
        navigator.serviceWorker.removeEventListener('message', onSwMessage);
      };
    }
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, [isStandalonePwa]);

  // Load device's server-locked Stage Name for tonight's gig
  useEffect(() => {
    fetchLockedStageName(gigId, guestUid)
      .then((locked) => {
        if (locked) {
          setLockedStageName(locked);
          setSavedSingerName(locked);
          localStorage.setItem('kd_singer_name', locked);
        }
      })
      .finally(() => setProfileChecked(true));
  }, [gigId, guestUid]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const decoded = await fetchCatalog(gigId);
        if (!active) return;
        setTracks(decoded.tracks);
      } catch (err) {
        if (!active) return;
        setCatalogError(
          err instanceof Error ? err.message : 'Could not load songbook catalog.'
        );
      } finally {
        if (active) setCatalogLoading(false);
      }
    })();
return () => {
      active = false;
    };
  }, [gigId]);

  const refreshLiveState = useCallback(async () => {
    try {
      const [g, reqs] = await Promise.all([
        fetchGigStatus(gigId),
        fetchMyRequests(gigId, guestUid),
      ]);
      setApiOnline(true);
      setGig(g);
      setMyRequests(reqs);

      // Fire Singer Turn-to-Sing Alerts ONLY when DJ explicitly triggers "Call to Stage" or "Up Next Alert"!
      // Plain "Approve" into the queue NEVER falsely flashes "You're up!"
      if (stageAlertsEnabled) {
        for (const r of reqs) {
          if (!r.id) continue;
          const alreadyReplied =
            Boolean(r.djNote?.startsWith('ON_MY_WAY::')) ||
            Boolean(r.djNote?.startsWith('NEED_MIN::'));
          if (alreadyReplied) continue;
          const isNow = r.status === 'playing';
          const isExplicitUpNext =
            r.status === 'approved' && Boolean(r.djNote?.startsWith('UP_NEXT::'));
          const callSig = isNow
            ? `now:${r.id}:${r.djNote || ''}`
            : isExplicitUpNext
              ? `next:${r.id}:${r.djNote || ''}`
              : '';

          if (callSig && !alertedSignatures.current.has(callSig)) {
            alertedSignatures.current.add(callSig);
            if (firstRequestFetchDone.current || isNow || isExplicitUpNext) {
              playStageCallChime();
              setBubbleExpanded(true);
              try {
                navigator.vibrate?.([300, 100, 300, 100, 500]);
              } catch {
                // ignore
              }
              setStageCallModal({
                requestId: r.id,
                mode: isNow ? 'now' : 'next',
                singerName: r.singerName,
                songTitle: r.songTitle,
                artist: r.artist,
                djNote: r.djNote?.replace(/^(UP_NEXT|STAGE_CALL)::(?:\d+::)?/, ''),
              });
              if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
                try {
                  new Notification(
                    isNow
                      ? `Curzaoke — Your turn on stage, ${r.singerName}`
                      : `Curzaoke — You're up next, ${r.singerName}`,
                    {
                      body: `"${r.songTitle}"${r.artist ? ' by ' + r.artist : ''} — head towards the Curzaoke stage.`,
                      icon: './icon-maskable-512.png',
                      tag: 'curzaoke-stage-alert',
                    }
                  );
                } catch {
                  // ignore
                }
              }
            }
          }
        }
      }
      firstRequestFetchDone.current = true;

      if (!g.pinRequired) {
        setPinVerified(true);
        setPinChecking(false);
        return;
      }

      const urlPin = readPinFromUrl();
      const candidatePin = urlPin || sessionStorage.getItem('kd_gig_pin') || '';
      if (candidatePin) {
        const ok = await verifyGigPin(gigId, candidatePin);
        if (ok) {
          sessionStorage.setItem('kd_gig_pin', candidatePin);
          setSavedPin(candidatePin);
          setPinVerified(true);
          if (urlPin) {
            const cleanUrl = new URL(window.location.href);
            cleanUrl.searchParams.delete('pin');
            window.history.replaceState({}, '', cleanUrl.toString());
          }
        } else {
          sessionStorage.removeItem('kd_gig_pin');
          setSavedPin('');
          setPinVerified(false);
        }
      } else {
        setPinVerified(false);
      }
      setPinChecking(false);
    } catch {
      setApiOnline(false);
      setPinChecking(false);
    }
  }, [gigId, guestUid, stageAlertsEnabled]);

  const handleEnableStageAlerts = async () => {
    setStageAlertsEnabled(true);
    localStorage.setItem('kd_stage_alerts', '1');
    playStageCallChime();

    if (typeof Notification === 'undefined') {
      showToast('In-app stage alerts active! Keep Curzaoke open for chime & vibration.');
      return;
    }

    try {
      const perm = await Notification.requestPermission();
      setBrowserNotifPermission(perm);

      if (perm !== 'granted') {
        showToast('Notifications were blocked — allow notifications in browser settings for lock-screen alerts.');
        return;
      }

      if ('serviceWorker' in navigator && 'PushManager' in window) {
        const reg = await navigator.serviceWorker.ready;
        const vapidKey = await fetchVapidPublicKey(gigId);
        if (!vapidKey) {
          showToast('Stage alerts enabled (in-app mode).');
          return;
        }

        const keyBytes = urlBase64ToUint8Array(vapidKey).buffer as ArrayBuffer;
        let sub = await reg.pushManager.getSubscription();
        // Always refresh if an old VAPID key subscription exists!
        if (sub) {
          try {
            await sub.unsubscribe();
          } catch {
            // ignore
          }
        }
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes,
        });

        await subscribeWebPush(gigId, guestUid, sub.toJSON());
        setPushSubscribed(true);
        try {
          navigator.vibrate?.([120, 60, 120, 60, 320]);
        } catch {
          // ignore
        }
        showToast('✅ Stage alerts ON! You’ll hear this Curzaoke chime & feel a buzz when it’s your turn.');
        return;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/push service|registration failed|abort/i.test(msg)) {
        showToast(
          'Browser blocked background push (tip: on Brave enable "Google services for push", or use Chrome/iPhone Home Screen!).'
        );
        return;
      }
    }
    showToast('Stage alerts enabled! Keep Curzaoke open for instant alerts.');
  };

  const handleDisableStageAlerts = () => {
    setStageAlertsEnabled(false);
    setPushSubscribed(false);
    localStorage.setItem('kd_stage_alerts', '0');
    unsubscribeWebPush(gigId, guestUid).catch(() => {});
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then((reg) => reg.pushManager?.getSubscription())
        .then((sub) => sub?.unsubscribe())
        .catch(() => {});
    }
    showToast('Stage alerts muted.');
  };

  const handleSendTestAlert = async () => {
    playStageCallChime();
    try {
      navigator.vibrate?.([220, 80, 220]);
    } catch {
      // ignore
    }
    const res = await sendTestWebPush(gigId, guestUid);
    if (res.ok) {
      showToast('✅ Test stage alert sent! Look at your notification bar.');
    } else {
      showToast('Could not deliver test push — tap Notify Me inside the installed Curzaoke app.');
    }
  };

  const handleInstallPwa = async () => {
    if (!deferredInstallPrompt) return;
    await deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      localStorage.setItem('kd_pwa_installed', '1');
      setPwaInstalledOnDevice(true);
      setDeferredInstallPrompt(null);
      setShowPostInstallModal(true);
    }
  };

  const handleLaunchInstalledApp = () => {
    const target = new URL(window.location.href);
    target.searchParams.set('uid', guestUid);
    const activeName = lockedStageName || savedSingerName;
    if (activeName) target.searchParams.set('name', activeName);
    target.searchParams.set('tab', 'mine');
    // On Android Chrome with launch_handler + capture_links, opening a fresh same-origin URL
    // triggers Chrome's native "Open in Curzaoke" app handoff!
    window.open(target.toString(), '_blank', 'noopener');
    showToast('Tap the blue Curzaoke pick on your Home Screen if it didn’t jump straight in!');
  };

  const handleLockStageNameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = stageNameDraft.trim();
    if (name.length < 2) {
      setStageNameError('Please enter your stage name (at least 2 letters).');
      return;
    }
    setStageNameError('');
    setLockingName(true);
    try {
      const confirmed = await lockStageName(gigId, guestUid, name);
      setLockedStageName(confirmed);
      setSavedSingerName(confirmed);
      localStorage.setItem('kd_singer_name', confirmed);
      showToast(`Welcome to Curzaoke, ${confirmed}!`);
    } catch (err) {
      setStageNameError(err instanceof Error ? err.message : 'Could not set stage name.');
    } finally {
      setLockingName(false);
    }
  };

  useEffect(() => {
    refreshLiveState();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshLiveState();
      }
    }, 5000);
return () => window.clearInterval(timer);
  }, [refreshLiveState]);

  const handleToggleSongbookPreview = async (track: PublicTrack) => {
    if (previewTrack?.id === track.id) {
      stopSongbookPreview();
      return;
    }
    stopSongbookPreview();
    setLoadingPreviewId(track.id);
    try {
      const res = await fetchAdFreePreview(
        gigId,
        `${track.artist} ${track.title}`,
        track.artist,
        track.title
      );
      if (!res.previewUrl) {
        showToast('No 30s audio preview available for this track.');
        setLoadingPreviewId(null);
        return;
      }
      const audio = new Audio(res.previewUrl);
      audioRef.current = audio;
      audio.ontimeupdate = () => {
        if (audio.duration > 0) {
          setPreviewProgress(Math.min(100, (audio.currentTime / audio.duration) * 100));
        }
      };
      audio.onended = () => stopSongbookPreview();
      await audio.play();
      setPreviewTrack({
        id: track.id,
        title: track.title,
        artist: track.artist,
        artworkUrl: res.artworkUrl,
      });
    } catch {
      showToast('Could not play audio preview.');
    } finally {
      setLoadingPreviewId(null);
    }
  };

  const handlePinGateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = pinGateInput.trim();
    if (!code) return;
    setPinGateError('');
    setPinChecking(true);
    try {
      const ok = await verifyGigPin(gigId, code);
      if (ok) {
        sessionStorage.setItem('kd_gig_pin', code);
        setSavedPin(code);
        setPinVerified(true);
        setPinGateInput('');
      } else {
        setPinGateError('Incorrect Venue PIN — check the karaoke screen or ask the DJ!');
      }
    } catch {
      setPinGateError('Could not verify PIN right now. Please try again.');
    } finally {
      setPinChecking(false);
    }
  };

  // Group duplicate karaoke provider copies (Sunfly, Zoom, Sound Choice, KaraFun, etc.)
  // into 1 clean row per unique song AND precompute category/vocal buckets in ONE fast O(N) pass!
  const {
    uniqueTracks,
    groupByTrackId,
    tracksByCategory,
    categoryCounts,
  } = useMemo(() => {
    const groups = groupDuplicateTracks(tracks);
    const unique: PublicTrack[] = new Array(groups.length);
    const byId = new Map<string, GroupedTrack<PublicTrack>>();
    const catMap: Record<string, PublicTrack[]> = {};
    const counts: Record<string, number> = {};
    for (const c of SONG_CATEGORIES) {
      catMap[c.id] = [];
      counts[c.id] = 0;
    }

    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      unique[i] = g.primary;
      byId.set(g.primary.id, g);
      const cats = categorizeTrack(g.primary);
      for (let j = 0; j < cats.length; j++) {
        const cid = cats[j];
        if (catMap[cid]) {
          catMap[cid].push(g.primary);
          counts[cid] += 1;
        }
      }
    }

    return {
      uniqueTracks: unique,
      groupByTrackId: byId,
      tracksByCategory: catMap,
      categoryCounts: counts,
    };
  }, [tracks]);

  const categoryTracks = useMemo(
    () => (selectedCategoryId ? tracksByCategory[selectedCategoryId] ?? [] : uniqueTracks),
    [uniqueTracks, tracksByCategory, selectedCategoryId]
  );
  const searchIndex = useMemo(() => buildSearchIndex(categoryTracks), [categoryTracks]);
  const filteredTracks = useMemo(
    () => searchTracks(searchIndex, query, visibleCount),
    [searchIndex, query, visibleCount]
  );

  const selectedCategory = useMemo(
    () => SONG_CATEGORIES.find((c) => c.id === selectedCategoryId) ?? null,
    [selectedCategoryId]
  );

  const vocalCounts = useMemo(() => {
    const basePool = categoryTracks.length > 0 ? categoryTracks : uniqueTracks;
    let male = 0;
    let female = 0;
    let duet = 0;
    for (let i = 0; i < basePool.length; i++) {
      const v = inferTrackVocalStyle(basePool[i]);
      if (v === 'male') male += 1;
      else if (v === 'female') female += 1;
      else if (v === 'duet') duet += 1;
    }
    return { male, female, duet };
  }, [categoryTracks, uniqueTracks]);

  const handleSpinRoulette = (overrideVocal?: RouletteVocalFilter) => {
    const vocalMode = overrideVocal ?? rouletteVocal;
    const basePool = categoryTracks.length > 0 ? categoryTracks : uniqueTracks;
    const filtered = filterTracksByVocal(basePool, vocalMode);

    // NEVER silently show a male track under "Female" (or vice versa)!
    // If the DJ's current songbook has 0 matches for that voice, spin curated Crowd Ideas
    // that jump straight into Find Any Song to request it!
    const pool: Array<PublicTrack & { isSuggestion?: boolean }> =
      filtered.tracks.length > 0
        ? filtered.tracks
        : vocalMode !== 'any'
          ? ROULETTE_CROWD_FALLBACKS[vocalMode].map((s, idx) => ({
              id: `suggest_${vocalMode}_${idx}`,
              artist: s.artist,
              title: s.title,
              brand: '',
              isSuggestion: true,
            }))
          : basePool;

    if (pool.length === 0) {
      setTab('new');
      return;
    }
    setSpinningRoulette(true);
    let ticks = 0;
    const iv = window.setInterval(() => {
      const pick = pool[Math.floor(Math.random() * pool.length)];
      setRouletteTrack(pick);
      ticks += 1;
      if (ticks >= 9) {
        window.clearInterval(iv);
        setSpinningRoulette(false);
      }
    }, 85);
  };

  useEffect(() => {
    if (!gig?.lastCallEndsAt) return;
    const iv = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(iv);
  }, [gig?.lastCallEndsAt]);

  const activeLastCallLeftMs =
    gig?.lastCallEndsAt && gig.lastCallEndsAt > nowMs ? gig.lastCallEndsAt - nowMs : 0;

  const formatCountdown = (ms: number) => {
    const s = Math.max(0, Math.floor(ms / 1000));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${m}:${String(rem).padStart(2, '0')}`;
  };

  const myRequestIds = useMemo(() => new Set(myRequests.map((r) => r.id).filter(Boolean)), [myRequests]);
  const visibleOpenDuets = useMemo(
    () => (gig?.openDuets ?? []).filter((d) => !myRequestIds.has(d.requestId)),
    [gig?.openDuets, myRequestIds]
  );

  const handleClaimDuet = async (duet: OpenDuetCall) => {
    const myName = (lockedStageName || savedSingerName).trim();
    if (!myName) {
      showToast('Set your stage name first to join a duet!');
      return;
    }
    setClaimingDuetId(duet.requestId);
    try {
      const res = await claimDuetPartner(gigId, duet.requestId, guestUid, myName);
      showToast(
        `🎉 You teamed up with ${duet.singerName} for "${duet.songTitle}"! (${res.combinedSinger || myName})`
      );
      refreshLiveState();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Someone else already claimed that duet!');
    } finally {
      setClaimingDuetId(null);
    }
  };

  const acceptingRequests = gig?.acceptingRequests ?? true;
  const pinRequired = gig?.pinRequired ?? false;
  const relayOnline = gig?.relayOnline ?? false;

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 3600);
  };

  const handleRequestSubmit = async (payload: {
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
    seekingDuet?: boolean;
    duetPreference?: DuetPreference;
  }) => {
    stopSongbookPreview();
    localStorage.setItem('kd_singer_name', payload.singerName);
    setSavedSingerName(payload.singerName);
    const effectivePin = payload.pin || savedPin;
    if (effectivePin) {
      sessionStorage.setItem('kd_gig_pin', effectivePin);
      setSavedPin(effectivePin);
    }

    const created = await submitSongRequest(gigId, {
      guestUid,
      ...payload,
      pin: effectivePin,
    });
    if (created.singerName) {
      setLockedStageName(created.singerName);
      setSavedSingerName(created.singerName);
      localStorage.setItem('kd_singer_name', created.singerName);
    }
    setMyRequests((prev) => [created, ...prev]);
    showToast(`Sent "${payload.songTitle}" to Curzaoke!`);
    setTab('mine');
  };

  const handleCancelRequest = async (id: string) => {
    await cancelPendingRequest(gigId, id, guestUid);
    setMyRequests((prev) => prev.filter((r) => r.id !== id));
    showToast('Request cancelled.');
  };

  const handleStageQuickReply = async (requestId: string, reply: GuestStageReply = 'on_my_way') => {
    if (!requestId) return;
    setSendingOnMyWayId(requestId);
    try {
      const updated = await sendOnMyWayAck(gigId, requestId, guestUid, reply);
      if (updated) {
        setMyRequests((prev) => prev.map((r) => (r.id === requestId ? updated : r)));
      }
      setStageCallModal(null);
      setBubbleExpanded(false);
      if (reply === 'need_minute') {
        showToast('⏰ Told the DJ you need 1 minute — grab your drink & head over!');
      } else if (reply === 'skip') {
        showToast('Turn skipped — you can tap Re-Request in My Queue whenever you’re ready!');
      } else {
        showToast('🚶 DJ Notified — Your 60s stage timer has started! Head to the mic!');
      }
    } finally {
      setSendingOnMyWayId(null);
    }
  };

  const activeStageCallReq = useMemo(
    () =>
      myRequests.find(
        (r) =>
          r.status === 'playing' ||
          (r.status === 'approved' && Boolean(r.djNote?.startsWith('UP_NEXT::')))
      ) ?? null,
    [myRequests]
  );

  const bubbleRequest = useMemo(
    () =>
      activeStageCallReq ??
      myRequests.find((r) => r.status === 'approved' || r.status === 'pending') ??
      null,
    [activeStageCallReq, myRequests]
  );

  const handleReRequest = async (req: SongRequestDoc) => {
    try {
      const created = await submitSongRequest(gigId, {
        guestUid,
        singerName: req.singerName,
        songTitle: req.songTitle,
        artist: req.artist,
        trackId: req.trackId,
        brand: req.brand,
        inLibrary: req.inLibrary,
        youtubeUrl: req.youtubeUrl,
        youtubeTitle: req.youtubeTitle,
        notes: req.notes || 'Re-requested after missing stage',
        pin: savedPin,
      });
      setMyRequests((prev) => [created, ...prev]);
      showToast(`Re-requested "${req.songTitle}" — back in the DJ inbox!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not re-request song right now.');
    }
  };

  const activePendingOrApproved = myRequests.filter(
    (r) => r.status === 'pending' || r.status === 'approved' || r.status === 'playing'
  ).length;

  // VIP Venue PIN Gate Screen
  if (pinRequired && !pinVerified) {
return (
      <div className="pin-gate-shell">
        <div className="pin-gate-card">
          <div className="stage-spotlight" aria-hidden="true" />
          <div className="pin-gate-inner">
            <CurzaokeMark size="lg" />

            <div className="pin-gate-divider" />

            <div className="pin-gate-prompt">
              <Lock size={15} className="text-gold" />
              <span>Tonight&apos;s Venue PIN</span>
            </div>
            <p className="muted-text" style={{ marginBottom: 18 }}>
              Enter the PIN shown on the karaoke screen—or scan the live venue QR code to walk
              straight in.
            </p>

            <form onSubmit={handlePinGateSubmit} className="stack-md" style={{ width: '100%' }}>
              <input
                type="text"
                inputMode="numeric"
                className="pin-code-input"
                placeholder="• • • •"
                value={pinGateInput}
                onChange={(e) => setPinGateInput(e.target.value)}
                maxLength={12}
                autoFocus
              />
              {pinGateError ? <div className="alert-banner alert-red">{pinGateError}</div> : null}
              <button
                type="submit"
                className="btn btn-primary btn-full"
                disabled={pinChecking || !pinGateInput.trim()}
              >
                {pinChecking ? (
                  <Loader2 size={16} className="spin" />
                ) : (
                  <>
                    Enter Curzaoke Collection <ArrowRight size={16} />
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  // First-Visit Stage Name Lock Gate (Stops fake / multiple names to keep rotation fair!)
  if (profileChecked && apiOnline && !lockedStageName) {
    return (
      <div className="pin-gate-shell">
        <div className="pin-gate-card">
          <div className="stage-spotlight" aria-hidden="true" />
          <div className="pin-gate-inner">
            <CurzaokeMark
              size="lg"
              subtitle={gig?.venueName ? gig.venueName : 'THE CURZAOKE COLLECTION'}
            />

            <div className="pin-gate-divider" />

            <div className="pin-gate-prompt">
              <UserCheck size={16} className="text-gold" />
              <span>Set Your Stage Name</span>
            </div>
            <p className="muted-text" style={{ marginBottom: 16 }}>
              Enter the name you want the DJ to call you up by tonight. It stays locked to your
              phone so everyone gets a fair turn on the mic!
            </p>

            <form
              onSubmit={handleLockStageNameSubmit}
              className="stack-md"
              style={{ width: '100%' }}
            >
              <input
                type="text"
                className="stage-name-input"
                placeholder="e.g. Sarah, or Brad"
                value={stageNameDraft}
                onChange={(e) => setStageNameDraft(e.target.value)}
                maxLength={40}
                autoFocus
                required
              />
              {stageNameError ? (
                <div className="alert-banner alert-red">{stageNameError}</div>
              ) : null}
              <button
                type="submit"
                className="btn btn-primary btn-full"
                disabled={lockingName || stageNameDraft.trim().length < 2}
              >
                {lockingName ? (
                  <Loader2 size={16} className="spin" />
                ) : (
                  <>
                    Enter Songbook <ArrowRight size={16} />
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      {/* Unmissable Floating Heads-Up Stage Toast Banner across ALL tabs */}
      {activeStageCallReq && !stageCallModal ? (
        <div
          className={`stage-heads-up-toast ${
            activeStageCallReq.djNote?.startsWith('ON_MY_WAY::') ? 'on-way' : ''
          }`}
        >
          <div className="heads-up-copy">
            <div className="heads-up-kicker">
              {activeStageCallReq.djNote?.startsWith('ON_MY_WAY::')
                ? '🚶 DJ KNOWS YOU’RE COMING!'
                : activeStageCallReq.status === 'playing'
                  ? '🎤 IT’S YOUR TURN ON STAGE!'
                  : '⚡ GET READY — YOU’RE UP NEXT!'}
            </div>
            <div className="heads-up-song">
              {activeStageCallReq.songTitle}
              {activeStageCallReq.artist ? ` — ${activeStageCallReq.artist}` : ''}
            </div>
          </div>
          {activeStageCallReq.djNote?.startsWith('ON_MY_WAY::') ? (
            <span className="pill pill-green">
              <CheckCircle2 size={13} /> Head to Mic
            </span>
          ) : activeStageCallReq.djNote?.startsWith('NEED_MIN::') ? (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={sendingOnMyWayId === activeStageCallReq.id}
              onClick={() => handleStageQuickReply(activeStageCallReq.id!, 'on_my_way')}
            >
              <Mic2 size={14} /> Ready Now!
            </button>
          ) : activeStageCallReq.id ? (
            <div className="heads-up-actions">
              <button
                type="button"
                className="btn btn-primary btn-xs"
                disabled={sendingOnMyWayId === activeStageCallReq.id}
                onClick={() => handleStageQuickReply(activeStageCallReq.id!, 'on_my_way')}
              >
                🎤 On My Way!
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-xs"
                disabled={sendingOnMyWayId === activeStageCallReq.id}
                onClick={() => handleStageQuickReply(activeStageCallReq.id!, 'need_minute')}
              >
                ⏰ 1 Min
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      <header className="hero-header hero-centered">
        <div className="stage-spotlight" aria-hidden="true" />
        <div className="hero-inner hero-inner-centered">
          <CurzaokeMark
            size="lg"
            subtitle={gig?.venueName ? gig.venueName : 'THE CURZAOKE COLLECTION'}
          />

          <div className="hero-meta-bar hero-meta-centered">
            <div className="hero-stat">
              <Mic2 size={14} className="text-gold" />
              <span>
                <strong>{uniqueTracks.length.toLocaleString()}</strong> songs ready to sing
              </span>
            </div>

            {!apiOnline ? (
              <span className="pill pill-amber">Reconnecting…</span>
            ) : acceptingRequests ? (
              <span className="pill pill-live">
                <span className="live-dot" /> Requests Live
              </span>
            ) : (
              <span className="pill pill-red">
                <AlertCircle size={12} /> Requests Paused
              </span>
            )}
          </div>

          {isMobileBrowser && !isStandalonePwa ? (
            deferredInstallPrompt ? (
              <button type="button" className="pwa-install-pill" onClick={handleInstallPwa}>
                <Smartphone size={14} /> Install Curzaoke App (1 Tap — Unlocks Stage Alerts)
              </button>
            ) : pwaInstalledOnDevice ? (
              <div className="pwa-installed-hint">
                <Smartphone size={14} className="text-gold" />
                <span>
                  <strong>Curzaoke App Installed!</strong> Open it from your Home Screen so
                  lock-screen stage alerts buzz cleanly.
                </span>
              </div>
            ) : null
          ) : null}

          {!acceptingRequests && gig?.promo?.enabled ? (
            <div className="closed-promo-card">
              <div className="closed-promo-kicker">✨ SEE YOU AT THE NEXT CURZAOKE!</div>
              {gig.promo.nextWhen ? (
                <div className="closed-promo-when">{gig.promo.nextWhen}</div>
              ) : null}
              <p className="closed-promo-msg">
                {gig.promo.message ||
                  'Requests are closed for tonight — thank you for singing with Curzaoke! Follow us below for our next show & bookings.'}
              </p>
              {(gig.promo.facebookUrl ||
                gig.promo.instagramUrl ||
                gig.promo.tiktokUrl ||
                gig.promo.bookingUrl) ? (
                <div className="promo-social-row">
                  {gig.promo.facebookUrl ? (
                    <a
                      href={gig.promo.facebookUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="promo-social-btn"
                    >
                      Facebook <ExternalLink size={12} />
                    </a>
                  ) : null}
                  {gig.promo.instagramUrl ? (
                    <a
                      href={gig.promo.instagramUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="promo-social-btn"
                    >
                      Instagram <ExternalLink size={12} />
                    </a>
                  ) : null}
                  {gig.promo.tiktokUrl ? (
                    <a
                      href={gig.promo.tiktokUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="promo-social-btn"
                    >
                      TikTok <ExternalLink size={12} />
                    </a>
                  ) : null}
                  {gig.promo.bookingUrl ? (
                    <a
                      href={gig.promo.bookingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="promo-social-btn promo-social-gold"
                    >
                      Book Curzaoke <ExternalLink size={12} />
                    </a>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {activeLastCallLeftMs > 0 ? (
            <div className="last-call-banner">
              <Clock size={16} className="text-gold" />
              <div>
                <strong>⏰ LAST ORDERS FOR REQUESTS!</strong>
                <span>
                  {gig?.lastCallMessage || 'Get your final song in before closing!'} •{' '}
                  <strong>{formatCountdown(activeLastCallLeftMs)}</strong> left
                </span>
              </div>
            </div>
          ) : null}

          {visibleOpenDuets.length > 0 ? (
            <div className="duet-callout-stack">
              {visibleOpenDuets.slice(0, 2).map((duet) => {
                const wantLabel =
                  duet.duetPreference === 'male'
                    ? 'Male Part'
                    : duet.duetPreference === 'female'
                      ? 'Female Part'
                      : 'Duet Partner';
                return (
                  <div key={duet.requestId} className="duet-callout-banner">
                    <div className="duet-callout-copy">
                      <div className="duet-callout-kicker">
                        <Users size={12} /> DUET PARTNER WANTED • {wantLabel.toUpperCase()}
                      </div>
                      <div className="duet-callout-text">
                        <strong>{duet.singerName}</strong> needs a {wantLabel} for{' '}
                        <strong>“{duet.songTitle}”</strong>
                        {duet.artist ? ` (${duet.artist})` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary btn-xs"
                      disabled={claimingDuetId === duet.requestId}
                      onClick={() => handleClaimDuet(duet)}
                    >
                      {claimingDuetId === duet.requestId ? 'Joining…' : "🎤 I'll Sing It!"}
                    </button>
                  </div>
                );
              })}
            </div>
          ) : null}

          {gig && (gig.nowSinging || (gig.queueCount ?? 0) > 0) ? (
            <div className="live-stage-ticker">
              <span className="eq-bars text-gold" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <div className="live-ticker-text">
                {gig.nowSinging ? (
                  <>
                    <strong>On Stage:</strong> {gig.nowSinging.singerName} —{' '}
                    {gig.nowSinging.songTitle}
                  </>
                ) : (
                  <>
                    <strong>Live Queue:</strong> {gig.queueCount} singer
                    {gig.queueCount === 1 ? '' : 's'} lined up
                  </>
                )}
              </div>
              {gig.nowSinging && (gig.queueCount ?? 0) > 1 ? (
                <span className="ticker-count">{gig.queueCount} queued</span>
              ) : null}
            </div>
          ) : null}
        </div>
      </header>

      <nav className="tab-bar tab-bar-touch" aria-label="Primary">
        <button
          type="button"
          className={`tab-btn ${tab === 'library' ? 'active' : ''}`}
          onClick={() => {
            setTab('library');
          }}
        >
          <Search size={17} /> Songbook
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'new' ? 'active' : ''}`}
          onClick={() => {
            stopSongbookPreview();
            setTab('new');
          }}
        >
          <Sparkles size={17} /> Find Any Song
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'mine' ? 'active' : ''}`}
          onClick={() => {
            stopSongbookPreview();
            setTab('mine');
          }}
        >
          <ListMusic size={17} /> My Queue
          {activePendingOrApproved > 0 ? (
            <span className="badge">{activePendingOrApproved}</span>
          ) : null}
        </button>
      </nav>

      <main className="main-content view-transition" key={tab}>
        {tab === 'library' ? (
          <div className="stack-md">
            <div className="search-box search-box-lg search-box-touch">
              <Search size={20} className="search-icon" />
              <input
                type="search"
                placeholder={
                  selectedCategory
                    ? `Search inside ${selectedCategory.label}…`
                    : 'Type a song or artist to sing…'
                }
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setVisibleCount(50);
                }}
              />
              {query ? (
                <button
                  type="button"
                  className="clear-btn"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                >
                  <X size={16} />
                </button>
              ) : null}
            </div>

            {/* Fun Pub Roulette (with Vocal Filter so Brian doesn't land on Spice Girls!) + Categories */}
            {!query && !selectedCategory ? (
              <>
                <div className="roulette-wrap">
                  <button
                    type="button"
                    className="roulette-cta"
                    onClick={() => handleSpinRoulette()}
                    disabled={spinningRoulette || tracks.length === 0}
                  >
                    <span className="roulette-icon-ring">
                      <Dices size={22} className={spinningRoulette ? 'spin' : ''} />
                    </span>
                    <div className="roulette-copy">
                      <strong>Can&apos;t Decide? Spin Me a Song!</strong>
                      <span>
                        {rouletteVocal === 'male'
                          ? 'Spinning Male Vocal crowd-pleasers only'
                          : rouletteVocal === 'female'
                            ? 'Spinning Female Vocal crowd-pleasers only'
                            : rouletteVocal === 'duet'
                              ? 'Spinning Duets & Party bangers only'
                              : 'Tap for an instant crowd-pleaser from the Curzaoke book'}
                      </span>
                    </div>
                    <ArrowRight size={18} className="text-gold" />
                  </button>

                  <div className="roulette-vocal-bar" role="group" aria-label="Voice filter for roulette">
                    {(
                      [
                        { id: 'any', label: '🎲 Any' },
                        { id: 'male', label: `🎸 Male${vocalCounts.male > 0 ? ` (${vocalCounts.male})` : ''}` },
                        { id: 'female', label: `✨ Female${vocalCounts.female > 0 ? ` (${vocalCounts.female})` : ''}` },
                        { id: 'duet', label: `🎤 Duet${vocalCounts.duet > 0 ? ` (${vocalCounts.duet})` : ''}` },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`vocal-filter-pill ${rouletteVocal === opt.id ? 'active' : ''}`}
                        onClick={() => {
                          setRouletteVocal(opt.id);
                          if (rouletteTrack) handleSpinRoulette(opt.id);
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {rouletteTrack ? (
                  <div className={`roulette-result ${spinningRoulette ? 'spinning' : ''}`}>
                    <div className="roulette-result-kicker">
                      🎲{' '}
                      {spinningRoulette
                        ? 'Spinning the Songbook…'
                        : rouletteTrack.isSuggestion
                          ? '✨ Crowd Suggestion (Not in book yet — tap Find & Request!)'
                          : 'Your Destiny Track!'}
                    </div>
                    <div className="roulette-result-song">{rouletteTrack.title}</div>
                    <div className="roulette-result-artist">{rouletteTrack.artist}</div>
                    {!spinningRoulette ? (
                      <div className="roulette-result-actions">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleSpinRoulette()}
                        >
                          <Dices size={14} /> Spin Again
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleToggleSongbookPreview(rouletteTrack)}
                        >
                          <Play size={14} /> Hear It
                        </button>
                        {rouletteTrack.isSuggestion ? (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => {
                              setQuery(`${rouletteTrack.artist} ${rouletteTrack.title}`);
                              setTab('new');
                            }}
                          >
                            <Sparkles size={14} /> Find &amp; Request!
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={!acceptingRequests}
                            onClick={() => {
                              setCustomDraft(null);
                              setSelectedTrack(rouletteTrack);
                            }}
                          >
                            Sing This!
                          </button>
                        )}
                      </div>
                    ) : null}
                  </div>
                ) : null}

                <div className="section-label-row">
                  <span>Browse by Vibe</span>
                  <span className="muted-xs">Tap a card to explore</span>
                </div>

                <div className="category-grid">
                  {SONG_CATEGORIES.map((cat) => {
                    const count = categoryCounts[cat.id] ?? 0;
return (
                      <button
                        key={cat.id}
                        type="button"
                        className="category-card"
                        onClick={() => {
                          setSelectedCategoryId(cat.id);
                          setVisibleCount(60);
                        }}
                      >
                        <img src={cat.image} alt="" className="category-bg" loading="lazy" />
                        <div className="category-scrim" />
                        <div className="category-content">
                          <div className="category-title">{cat.label}</div>
                          <div className="category-sub">{cat.tagline}</div>
                          {count > 0 ? (
                            <span className="category-count">{count} in book</span>
                          ) : null}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
            ) : null}

            {selectedCategory ? (
              <div className="active-category-bar">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setSelectedCategoryId(null);
                    setQuery('');
                  }}
                >
                  <ArrowLeft size={15} /> All Vibes
                </button>
                <div className="active-category-title">
                  <strong>{selectedCategory.label}</strong>
                  <span>{selectedCategory.tagline}</span>
                </div>
              </div>
            ) : null}

            {catalogLoading ? (
              <div className="empty-state">Loading the Curzaoke Collection…</div>
            ) : catalogError ? (
              <div className="alert-banner alert-red">Could not load songbook: {catalogError}</div>
            ) : filteredTracks.length === 0 ? (
              <div className="empty-state">
                <Sparkles size={34} className="text-gold" />
                <h3>
                  {selectedCategory
                    ? `No ${selectedCategory.label} in the book yet!`
                    : 'Not in the songbook yet!'}
                </h3>
                <p className="muted-text">
                  {query
                    ? `No match for “${query}”. Tap below to find it on YouTube and send it straight to the DJ!`
                    : 'Tap any crowd favorite below to find & request it straight to the booth!'}
                </p>

                {selectedCategory ? (
                  <div className="idea-chips">
                    {selectedCategory.crowdIdeas.map((idea) => (
                      <button
                        key={idea.title}
                        type="button"
                        className="idea-chip"
                        onClick={() => {
                          setQuery(`${idea.artist} ${idea.title}`);
                          setTab('new');
                        }}
                      >
                        🎤 {idea.title} — <span>{idea.artist}</span>
                      </button>
                    ))}
                  </div>
                ) : null}

                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setTab('new')}
                >
                  <Sparkles size={15} /> {query ? `Find “${query}”` : 'Find Any Song'}
                </button>
              </div>
            ) : (
              <>
                <div className="results-meta">
                  <span>
                    {query
                      ? `${filteredTracks.length} match${filteredTracks.length === 1 ? '' : 'es'}`
                      : selectedCategory
                        ? `${categoryTracks.length} ${selectedCategory.label} track${
                            categoryTracks.length === 1 ? '' : 's'
                          }`
                        : `${uniqueTracks.length.toLocaleString()} unique songs in collection`}
                  </span>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => setTab('new')}
                  >
                    Can&apos;t see your song? Request it →
                  </button>
                </div>

                <div className="track-list">
                  {filteredTracks.map((track) => {
                    const isPlaying = previewTrack?.id === track.id;
                    const isLoading = loadingPreviewId === track.id;
                    const grp = groupByTrackId.get(track.id);
                    const versionCount = grp?.variants.length ?? 1;
                    return (
                      <div
                        key={track.id}
                        className={`track-row track-row-touch ${isPlaying ? 'track-row-playing' : ''}`}
                      >
                        <button
                          type="button"
                          className={`play-circle play-circle-lg ${isPlaying ? 'playing' : ''}`}
                          onClick={() => handleToggleSongbookPreview(track)}
                          disabled={isLoading}
                          aria-label={isPlaying ? 'Stop preview' : 'Play 30s ad-free preview'}
                          title="Instant 30s ad-free preview"
                        >
                          {isLoading ? (
                            <Loader2 size={16} className="spin" />
                          ) : isPlaying ? (
                            <Square size={14} fill="currentColor" />
                          ) : (
                            <Play size={15} fill="currentColor" style={{ marginLeft: 2 }} />
                          )}
                        </button>
                        <div className="track-info">
                          <div className="track-title">{track.title}</div>
                          <div className="track-artist">
                            {track.artist}
                            {versionCount > 1 ? (
                              <span
                                className="brand-chip"
                                title={
                                  grp?.brands.length
                                    ? `Available versions: ${grp.brands.join(', ')}`
                                    : `${versionCount} karaoke versions in library`
                                }
                              >
                                {versionCount} versions
                              </span>
                            ) : track.brand ? (
                              <span className="brand-chip">{track.brand}</span>
                            ) : null}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-primary btn-sing-touch"
                          onClick={() => {
                            setCustomDraft(null);
                            setSelectedTrack(track);
                          }}
                          disabled={!acceptingRequests}
                        >
                          Sing!
                        </button>
                      </div>
                    );
                  })}
                </div>

                {selectedCategory && selectedCategory.crowdIdeas.length > 0 ? (
                  <div className="card stack-md" style={{ marginTop: 6 }}>
                    <div className="muted-text" style={{ margin: 0 }}>
                      Want more <strong>{selectedCategory.label}</strong>? Tap a crowd-pleaser to
                      request it:
                    </div>
                    <div className="idea-chips">
                      {selectedCategory.crowdIdeas.map((idea) => (
                        <button
                          key={idea.title}
                          type="button"
                          className="idea-chip"
                          onClick={() => {
                            setQuery(`${idea.artist} ${idea.title}`);
                            setTab('new');
                          }}
                        >
                          ✨ {idea.title} — <span>{idea.artist}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}

                {filteredTracks.length >= visibleCount && categoryTracks.length > visibleCount ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-full"
                    onClick={() => setVisibleCount((c) => c + 60)}
                  >
                    Load more songs
                  </button>
                ) : null}
              </>
            )}
          </div>
        ) : null}

        {tab === 'new' ? (
          <MissingRequest
            gigId={gigId}
            guestUid={guestUid}
            relayOnline={relayOnline}
            acceptingRequests={acceptingRequests}
            initialQuery={query}
            onPickDraft={(draft) => {
              setSelectedTrack(null);
              setCustomDraft(draft);
            }}
          />
        ) : null}

        {tab === 'mine' ? (
          <MyRequests
            requests={myRequests}
            acceptingRequests={acceptingRequests}
            stageAlertsEnabled={stageAlertsEnabled}
            pushSubscribed={pushSubscribed}
            canInstallPwa={Boolean(deferredInstallPrompt)}
            isStandalonePwa={isStandalonePwa}
            isMobileBrowser={isMobileBrowser}
            pwaInstalledOnDevice={pwaInstalledOnDevice}
            isIosSafariBrowser={isIosSafariBrowser}
            browserNotifPermission={browserNotifPermission}
            onEnableStageAlerts={handleEnableStageAlerts}
            onDisableStageAlerts={handleDisableStageAlerts}
            onSendTestAlert={handleSendTestAlert}
            onInstallPwa={handleInstallPwa}
            onCancel={handleCancelRequest}
            onReRequest={handleReRequest}
          />
        ) : null}
      </main>

      {gig?.promo &&
      (gig.promo.facebookUrl ||
        gig.promo.instagramUrl ||
        gig.promo.tiktokUrl ||
        gig.promo.bookingUrl) ? (
        <footer className="footer-socials">
          <span>Follow Curzaoke:</span>
          <div className="promo-social-row" style={{ justifyContent: 'center' }}>
            {gig.promo.facebookUrl ? (
              <a
                href={gig.promo.facebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="promo-social-btn"
              >
                Facebook
              </a>
            ) : null}
            {gig.promo.instagramUrl ? (
              <a
                href={gig.promo.instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="promo-social-btn"
              >
                Instagram
              </a>
            ) : null}
            {gig.promo.tiktokUrl ? (
              <a
                href={gig.promo.tiktokUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="promo-social-btn"
              >
                TikTok
              </a>
            ) : null}
            {gig.promo.bookingUrl ? (
              <a
                href={gig.promo.bookingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="promo-social-btn promo-social-gold"
              >
                Bookings
              </a>
            ) : null}
          </div>
        </footer>
      ) : null}

      {/* Sleek Floating Ad-Free Mini Player */}
      {previewTrack ? (
        <div className="mini-player">
          <div className="mini-player-top">
            {previewTrack.artworkUrl ? (
              <img src={previewTrack.artworkUrl} alt="" className="mini-art" />
            ) : (
              <div className="mini-art mini-art-fallback">
                <Volume2 size={16} />
              </div>
            )}
            <div className="mini-copy">
              <div className="mini-title">{previewTrack.title}</div>
              <div className="mini-sub">{previewTrack.artist} • 30s Ad-Free Preview</div>
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={stopSongbookPreview}
              aria-label="Stop preview"
            >
              <X size={16} />
            </button>
          </div>
          <div className="audio-progress-track">
            <div className="audio-progress-fill" style={{ width: `${previewProgress}%` }} />
          </div>
        </div>
      ) : null}

      {/* Messenger-Style Floating Stage Chat Head Bubble + Instant Quick Replies */}
      {bubbleRequest && !stageCallModal ? (
        <div className={`messenger-dock ${previewTrack ? 'above-mini-player' : ''}`}>
          {bubbleExpanded ? (
            <div className="messenger-popover">
              <div className="messenger-popover-head">
                <div className="label-inline">
                  <img src="./curzaoke-pick.png" alt="" className="messenger-mini-avatar" />
                  <div>
                    <strong>Curzaoke Booth</strong>
                    <span className="messenger-sub">
                      {activeStageCallReq
                        ? activeStageCallReq.status === 'playing'
                          ? '🎤 You’re ON STAGE NOW!'
                          : '⚡ You’re UP NEXT!'
                        : bubbleRequest.status === 'approved'
                          ? `In Queue${
                              typeof bubbleRequest.queuePosition === 'number'
                                ? ` (#${bubbleRequest.queuePosition})`
                                : ''
                            }`
                          : 'Waiting for DJ review'}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setBubbleExpanded(false)}
                  aria-label="Minimize bubble"
                >
                  <X size={15} />
                </button>
              </div>

              <div className="messenger-chat-bubble">
                {activeStageCallReq
                  ? activeStageCallReq.djNote?.startsWith('ON_MY_WAY::')
                    ? `Awesome! The DJ knows you’re heading to the mic for “${activeStageCallReq.songTitle}”.`
                    : activeStageCallReq.djNote?.startsWith('NEED_MIN::')
                      ? `No rush — the DJ knows you need 1 min for “${activeStageCallReq.songTitle}”. Tap below when you’re walking up!`
                      : `🎤 Time to shine! “${activeStageCallReq.songTitle}” is ready on the Curzaoke stage — tap a quick reply below!`
                  : `Your track “${bubbleRequest.songTitle}” is ${
                      bubbleRequest.status === 'approved'
                        ? 'approved in the live queue!'
                        : 'waiting in the DJ inbox.'
                    }`}
              </div>

              {activeStageCallReq && activeStageCallReq.id ? (
                <div className="messenger-quick-replies">
                  <button
                    type="button"
                    className="btn btn-primary btn-xs"
                    disabled={sendingOnMyWayId === activeStageCallReq.id}
                    onClick={() => handleStageQuickReply(activeStageCallReq.id!, 'on_my_way')}
                  >
                    🎤 On My Way!
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-xs"
                    disabled={sendingOnMyWayId === activeStageCallReq.id}
                    onClick={() => handleStageQuickReply(activeStageCallReq.id!, 'need_minute')}
                  >
                    ⏰ Need 1 Min
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs"
                    disabled={sendingOnMyWayId === activeStageCallReq.id}
                    onClick={() => handleStageQuickReply(activeStageCallReq.id!, 'skip')}
                  >
                    Skip Me
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-secondary btn-xs btn-full"
                  onClick={() => {
                    setBubbleExpanded(false);
                    setTab('mine');
                  }}
                >
                  View My Queue &amp; Alerts
                </button>
              )}
            </div>
          ) : null}

          <button
            type="button"
            className={`messenger-head-btn ${activeStageCallReq ? 'urgent' : ''}`}
            onClick={() => setBubbleExpanded((v) => !v)}
            aria-label="Open Curzaoke stage bubble"
            title="Curzaoke Stage Status & Quick Reply"
          >
            <img src="./curzaoke-pick.png" alt="" className="messenger-head-img" />
            <span className={`messenger-head-badge ${activeStageCallReq ? 'urgent' : ''}`}>
              {activeStageCallReq
                ? '!'
                : typeof bubbleRequest.queuePosition === 'number' && bubbleRequest.queuePosition > 0
                  ? `#${bubbleRequest.queuePosition}`
                  : '♪'}
            </span>
          </button>
        </div>
      ) : null}

      {stageCallModal ? (
        <div className="stage-call-overlay" onClick={() => setStageCallModal(null)}>
          <div className="stage-call-card" onClick={(e) => e.stopPropagation()}>
            <div className="stage-spotlight" aria-hidden="true" />
            <div className="stage-call-icon">
              <BellRing size={32} />
            </div>
            <div className="stage-call-kicker">
              {stageCallModal.mode === 'now'
                ? 'IT’S YOUR TIME TO SING!'
                : 'GET READY — YOU’RE UP NEXT!'}
            </div>
            <h2 className="stage-call-singer">{stageCallModal.singerName}</h2>
            <div className="stage-call-song">
              <strong>{stageCallModal.songTitle}</strong>
              {stageCallModal.artist ? <span>{stageCallModal.artist}</span> : null}
            </div>
            <p className="muted-text" style={{ marginBottom: 16 }}>
              {stageCallModal.mode === 'now'
                ? 'Head up to the Curzaoke stage right now — tap a quick reply so the DJ sees you!'
                : 'You are #1 next in line! Finish your drink and tap below to let the DJ know.'}
            </p>
            <div className="stack-sm">
              <button
                type="button"
                className="btn btn-primary btn-full"
                disabled={sendingOnMyWayId === stageCallModal.requestId}
                onClick={() => handleStageQuickReply(stageCallModal.requestId, 'on_my_way')}
              >
                <Mic2 size={16} />
                {sendingOnMyWayId === stageCallModal.requestId
                  ? 'Telling the DJ…'
                  : '🎤 On My Way to the Mic!'}
              </button>
              <div className="stage-quick-row">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ flex: 1 }}
                  disabled={sendingOnMyWayId === stageCallModal.requestId}
                  onClick={() => handleStageQuickReply(stageCallModal.requestId, 'need_minute')}
                >
                  ⏰ Need 1 Min
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={sendingOnMyWayId === stageCallModal.requestId}
                  onClick={() => handleStageQuickReply(stageCallModal.requestId, 'skip')}
                >
                  Skip My Turn
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Smooth Post-Install PWA Handoff Modal */}
      {showPostInstallModal ? (
        <div className="stage-call-overlay" onClick={() => setShowPostInstallModal(false)}>
          <div className="stage-call-card" onClick={(e) => e.stopPropagation()}>
            <div className="stage-spotlight" aria-hidden="true" />
            <img src="./curzaoke-pick.png" alt="Curzaoke" className="post-install-crest" />
            <div className="stage-call-kicker">APP ADDED TO YOUR HOME SCREEN!</div>
            <h2 className="stage-call-singer" style={{ fontSize: '1.35rem' }}>
              Switch Into the Curzaoke App
            </h2>
            <p className="muted-text" style={{ marginBottom: 16 }}>
              Your stage name &amp; queue are ready! Open the blue <strong>Curzaoke</strong> pick
              icon on your Home Screen (or tap below) so lock-screen stage alerts buzz properly.
            </p>
            <div className="stack-sm">
              <button
                type="button"
                className="btn btn-primary btn-full"
                onClick={handleLaunchInstalledApp}
              >
                <ExternalLink size={16} /> Open Curzaoke App Now
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm btn-full"
                onClick={() => setShowPostInstallModal(false)}
              >
                Stay Here for Now
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {toast ? (
        <div className="toast">
          <CheckCircle2 size={16} />
          <span>{toast}</span>
        </div>
      ) : null}

      <RequestModal
        track={selectedTrack}
        customDraft={customDraft}
        pinRequired={pinRequired && !pinVerified}
        acceptingRequests={acceptingRequests}
        initialSingerName={lockedStageName || savedSingerName}
        singerNameLocked={Boolean(lockedStageName)}
        initialPin={savedPin}
        onClose={() => {
          setSelectedTrack(null);
          setCustomDraft(null);
        }}
        onSubmit={handleRequestSubmit}
      />
    </div>
  );
};

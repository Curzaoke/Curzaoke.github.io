import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Inbox,
  ListMusic,
  Search,
  FolderSearch,
  QrCode,
  Settings as SettingsIcon,
  Mic2,
  Radio,
  CheckCircle2,
  DownloadCloud,
  Loader2,
  X,
  PanelRight,
  Maximize2,
  Minimize2,
  Minus,
  Square,
  Copy as RestoreIcon,
} from 'lucide-react';
import {
  cleanYouTubeKaraokeTitle,
  extensionToFormat,
  makeTrackId,
  normalizeForSearch,
  type BlockedGuestDoc,
  type GigClosedPromo,
  type GigPublicDoc,
  type LocalTrack,
  type SongRequestDoc,
} from '@karaoke-desk/shared';
import type {
  AppUpdateInfo,
  DjHostCommand,
  DjSettings,
  ResolvedRequest,
  VdjBannerFont,
  VdjOverlayTheme,
  YtDlpStatus,
} from './types';
import { playNewRequestChime } from './lib/sound';
import { InboxPage, type SingerFairnessInfo } from './pages/InboxPage';
import { QueuePage } from './pages/QueuePage';
import { DjSearchPage } from './pages/DjSearchPage';
import { LibraryPage } from './pages/LibraryPage';
import { QrPage } from './pages/QrPage';
import { SettingsPage } from './pages/SettingsPage';
import { SourcingDrawer } from './components/SourcingDrawer';
import { SetupWizardModal } from './components/SetupWizardModal';

type NavTab = 'inbox' | 'queue' | 'search' | 'library' | 'qr' | 'settings';

export const App: React.FC = () => {
  const [nav, setNav] = useState<NavTab>('inbox');
  const [settings, setSettings] = useState<DjSettings | null>(null);
  const [tracks, setTracks] = useState<LocalTrack[]>([]);
  const [scannedAt, setScannedAt] = useState('');

  // Cloudflare live booth state
  const [cloudConnected, setCloudConnected] = useState(false);
  const [cloudError, setCloudError] = useState('');
  const [gig, setGig] = useState<GigPublicDoc | null>(null);
  const [currentPin, setCurrentPin] = useState('');
  const [remoteRequests, setRemoteRequests] = useState<Array<SongRequestDoc & { id: string }>>([]);
  const [blockedGuests, setBlockedGuests] = useState<BlockedGuestDoc[]>([]);

  // Local offline test requests (when Cloud URL / DJ Passkey is not connected yet)
  const [localTestRequests, setLocalTestRequests] = useState<Array<SongRequestDoc & { id: string }>>(
    []
  );

  // Map of requestId -> freshly sourced local filePath
  const [sourcedFileByReq, setSourcedFileByReq] = useState<Record<string, string>>({});

  // UI state
  const [sourcingRequestId, setSourcingRequestId] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [toast, setToast] = useState('');
  const [ytdlpStatus, setYtdlpStatus] = useState<YtDlpStatus | null>(null);
  const [installingYtdlp, setInstallingYtdlp] = useState(false);
  const [ytdlpProgress, setYtdlpProgress] = useState<{ percent: number; receivedMb: number; totalMb: number } | null>(null);
  const [dismissedSetupBanner, setDismissedSetupBanner] = useState(false);
  const [appUpdate, setAppUpdate] = useState<AppUpdateInfo | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const [updateProgress, setUpdateProgress] = useState<{ percent: number; receivedMb: number; totalMb: number } | null>(null);
  const [dismissedUpdateBanner, setDismissedUpdateBanner] = useState(false);
  const [downloadingReqId, setDownloadingReqId] = useState<string | null>(null);
  const [vdjDockActive, setVdjDockActive] = useState(false);
  const [vdjLiveConnected, setVdjLiveConnected] = useState(false);
  const [vdjQrVisible, setVdjQrVisible] = useState(false);
  const [vdjBannerText, setVdjBannerText] = useState('');
  const [vdjOverlayTheme, setVdjOverlayTheme] = useState<VdjOverlayTheme>('midnight-gold');
  const [vdjBannerFont, setVdjBannerFont] = useState<VdjBannerFont>('modern-bold');
  const [isMaximized, setIsMaximized] = useState(false);
  const [showSetupWizard, setShowSetupWizard] = useState(false);
  const vdjQrVisibleRef = useRef(false);
  const autoBannerTimerRef = useRef<number | null>(null);
  const comingTimerRef = useRef<number | null>(null);
  const handledHostCmdIdsRef = useRef<Set<string>>(new Set());
  const hostCmdExecRef = useRef<(cmds: DjHostCommand[]) => void>(() => {});
  const deckTrackersRef = useRef<{
    1: {
      filePath: string;
      reqId: string | null;
      singerName: string;
      songTitle: string;
      everPlayed: boolean;
      peakPosition: number;
      lastPosition: number;
      isMoving: boolean;
      stageCalled: boolean;
      stageCalledAt: number;
      upNextSent: boolean;
    };
    2: {
      filePath: string;
      reqId: string | null;
      singerName: string;
      songTitle: string;
      everPlayed: boolean;
      peakPosition: number;
      lastPosition: number;
      isMoving: boolean;
      stageCalled: boolean;
      stageCalledAt: number;
      upNextSent: boolean;
    };
  } | null>(null);
  const [pendingGraceCall, setPendingGraceCall] = useState<{
    reqId: string;
    singerName: string;
    deckLetter: 'A' | 'B';
    secondsLeft: number;
  } | null>(null);
  const graceTimerRef = useRef<{
    timeoutId: number;
    intervalId: number;
    reqId: string;
    deck: 1 | 2;
  } | null>(null);
  const autoCalledIdsRef = useRef<Set<string>>(new Set());
  const autoApprovedIdsRef = useRef<Set<string>>(new Set());
  const autoPushedDuetIdsRef = useRef<Set<string>>(new Set());
  const knownDuetPartnerIdsRef = useRef<Set<string>>(new Set());
  const duetWatchSeededRef = useRef(false);
  const activeQueueRef = useRef<ResolvedRequest[]>([]);

  const knownPendingIds = useRef<Set<string>>(new Set());
  const knownOnMyWaySigs = useRef<Set<string>>(new Set());
  const firstPollCompleted = useRef(false);
  const activeSearchIds = useRef<Set<string>>(new Set());
  const activeSnippetIds = useRef<Set<string>>(new Set());

  const clearComingStageTimer = () => {
    if (comingTimerRef.current) {
      window.clearInterval(comingTimerRef.current);
      comingTimerRef.current = null;
    }
    window.karaokeApi.setVdjComingTimer('').catch(() => {});
  };

  const startComingStageTimer = (singerName: string, isNeedMin: boolean) => {
    if (comingTimerRef.current) {
      window.clearInterval(comingTimerRef.current);
      comingTimerRef.current = null;
    }
    if (isNeedMin) {
      window.karaokeApi
        .setVdjComingTimer(`Need 1 Min: ${singerName} — heading over soon!`)
        .catch(() => {});
      let left = 45;
      comingTimerRef.current = window.setInterval(() => {
        left -= 1;
        if (left <= 0) {
          clearComingStageTimer();
        }
      }, 1000);
      return;
    }
    let secondsLeft = 60;
    const pushTick = () => {
      const mm = Math.floor(secondsLeft / 60);
      const ss = String(secondsLeft % 60).padStart(2, '0');
      window.karaokeApi
        .setVdjComingTimer(`On Their Way: ${singerName}  •  ${mm}:${ss}`)
        .catch(() => {});
    };
    pushTick();
    comingTimerRef.current = window.setInterval(() => {
      secondsLeft -= 1;
      if (secondsLeft <= 0) {
        clearComingStageTimer();
      } else {
        pushTick();
      }
    }, 1000);
  };

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 3800);
  };

  // Load persisted settings, local library index, VDJ Dock, & window state IMMEDIATELY on boot
  // (never block first paint on yt-dlp or GitHub update checks!)
  useEffect(() => {
    (async () => {
      const [loadedSettings, loadedIndex, dockState, maxState] = await Promise.all([
        window.karaokeApi.getSettings(),
        window.karaokeApi.getLibraryIndex(),
        window.karaokeApi.getVdjDockState(),
        window.karaokeApi.isWindowMaximized(),
      ]);
      setSettings(loadedSettings);
      setTracks(loadedIndex.tracks);
      setScannedAt(loadedIndex.scannedAt);
      setVdjDockActive(dockState.vdjDockActive);
      setIsMaximized(maxState.maximized);
      if (
        !loadedSettings.setupWizardDone &&
        (!loadedSettings.hasDjAdminKey || loadedSettings.libraryFolders.length === 0)
      ) {
        setShowSetupWizard(true);
      }

      // Background non-blocking checks after UI is already visible
      window.karaokeApi
        .getYtDlpStatus()
        .then((dlp) => setYtdlpStatus(dlp))
        .catch(() => {});
      window.karaokeApi
        .checkForAppUpdate()
        .then((info) => setAppUpdate(info))
        .catch(() => {});
    })();
    const unsubProg = window.karaokeApi.onYtDlpProgress((prog) => setYtdlpProgress(prog));
    const unsubUpdProg = window.karaokeApi.onAppUpdateProgress((prog) => setUpdateProgress(prog));
    const unsubDock = window.karaokeApi.onVdjDockModeChanged((s) =>
      setVdjDockActive(s.vdjDockActive)
    );
    const unsubMax = window.karaokeApi.onWindowMaximizedChanged((m) => setIsMaximized(m));
    return () => {
      unsubProg();
      unsubUpdProg();
      unsubDock();
      unsubMax();
    };
  }, []);

  // Subscribe to background folder auto-sync updates
  useEffect(() => {
    return window.karaokeApi.onAutoSynced((evt) => {
      setTracks(evt.tracks);
      setScannedAt(evt.scannedAt);
      if (evt.published) {
        notify(`Auto-synced ${evt.tracks.length.toLocaleString()} songs live to Curzaoke!`);
      }
    });
  }, []);

  const canConnectCloud = Boolean(settings?.cloudAppUrl.trim() && settings?.hasDjAdminKey);

  // Live Cloudflare polling loop (syncs gig, incoming requests, AND guest YouTube search relay)
  useEffect(() => {
    if (!canConnectCloud || !settings) {
      setCloudConnected(false);
      setCloudError('');
      setGig(null);
      setRemoteRequests([]);
      firstPollCompleted.current = false;
      return;
    }

    let cancelled = false;

    const runPoll = async () => {
      try {
        const data = await window.karaokeApi.pollCloudBooth();
        if (cancelled) return;
        setCloudConnected(true);
        setCloudError('');
        setGig(data.gig);
        setCurrentPin(data.pin);
        setRemoteRequests(data.requests);
        if (Array.isArray(data.blockedGuests)) {
          setBlockedGuests(data.blockedGuests);
        }

        const pendingNow = data.requests.filter((r) => r.status === 'pending');
        if (firstPollCompleted.current) {
          const freshReqs = pendingNow.filter((r) => !knownPendingIds.current.has(r.id));
          if (freshReqs.length > 0) {
            if (settings.playNotificationSound) playNewRequestChime();
            const newest = freshReqs[freshReqs.length - 1];
            const display =
              newest.youtubeUrl || /karaoke|sing king|karafun|\|/i.test(newest.songTitle)
                ? cleanYouTubeKaraokeTitle(newest.songTitle)
                : { artist: newest.artist, title: newest.songTitle };
            window.karaokeApi
              .notifyVdjDockRequest({
                singerName: newest.singerName,
                songTitle: display.title || newest.songTitle,
                artist: newest.artist || display.artist,
              })
              .catch(() => {});
          }
        }
        knownPendingIds.current = new Set(pendingNow.map((r) => r.id));

        // Detect when a singer taps "On My Way!" or "Need 1 Min!" on their phone -> bounce right back to DJ!
        const guestRepliesNow = data.requests.filter(
          (r) => r.djNote?.startsWith('ON_MY_WAY::') || r.djNote?.startsWith('NEED_MIN::')
        );
        if (firstPollCompleted.current) {
          for (const gr of guestRepliesNow) {
            const sig = `${gr.id}:${gr.djNote}`;
            if (!knownOnMyWaySigs.current.has(sig)) {
              if (settings.playNotificationSound) playNewRequestChime();
              const isNeedMin = gr.djNote?.startsWith('NEED_MIN::');
              notify(
                isNeedMin
                  ? `⏰ ${gr.singerName} tapped "Need 1 Min!" — grabbing drink / heading over soon`
                  : `🚶 ${gr.singerName} tapped "On My Way!" — 60s stage timer started!`
              );
              window.karaokeApi
                .notifyVdjDockRequest({
                  singerName: isNeedMin
                    ? `⏰ NEEDS 1 MIN: ${gr.singerName}`
                    : `🚶 ON THEIR WAY: ${gr.singerName}`,
                  songTitle: gr.songTitle,
                  artist: isNeedMin
                    ? 'Quick reply: 1 minute!'
                    : 'Heading to the mic (60s timer)',
                })
                .catch(() => {});

              // LIVE VDJ COMMENT MESSAGE BOARD + LIVE ON-SCREEN TV COUNTDOWN TIMER!
              if (settings.vdjNetworkUrl?.trim()) {
                startComingStageTimer(gr.singerName, Boolean(isNeedMin));
              }
              if (settings.vdjNetworkUrl?.trim() && deckTrackersRef.current) {
                const timeTag = new Date().toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                });
                const liveStatusText = isNeedMin
                  ? `⏰ NEEDS 1 MIN (${timeTag}) • ${gr.singerName}`
                  : `🚶 ON MY WAY (${timeTag}) • ${gr.singerName}`;
                for (const dNum of [1, 2] as const) {
                  const slot = deckTrackersRef.current[dNum];
                  if (
                    slot.reqId === gr.id ||
                    (slot.singerName &&
                      slot.singerName.toLowerCase() === gr.singerName.toLowerCase())
                  ) {
                    window.karaokeApi
                      .setVdjDeckComment({
                        deck: dNum,
                        comment: liveStatusText,
                        singerName: gr.singerName,
                      })
                      .catch(() => {});
                  }
                }
              }
            }
          }
        }
        knownOnMyWaySigs.current = new Set(guestRepliesNow.map((r) => `${r.id}:${r.djNote}`));
        firstPollCompleted.current = true;

        // Fulfill any pending Guest YouTube Search Relay queries in the background
        for (const item of data.pendingSearches) {
          if (activeSearchIds.current.has(item.id)) continue;
          activeSearchIds.current.add(item.id);
          window.karaokeApi
            .searchYouTube(item.query, 6)
            .then((results) =>
              window.karaokeApi.completeCloudSearch(item.id, { status: 'done', results })
            )
            .catch((err) =>
              window.karaokeApi.completeCloudSearch(item.id, {
                status: 'error',
                error: err instanceof Error ? err.message : 'Search failed',
              })
            )
            .finally(() => {
              activeSearchIds.current.delete(item.id);
            });
        }

        // Fulfill any pending Guest TubeChop 20s Karaoke Video Snippets in the background
        for (const snip of data.pendingSnippets ?? []) {
          if (activeSnippetIds.current.has(snip.videoId)) continue;
          activeSnippetIds.current.add(snip.videoId);
          window.karaokeApi
            .fulfillSnippet(snip.videoId)
            .catch(() => {})
            .finally(() => {
              activeSnippetIds.current.delete(snip.videoId);
            });
        }

        // Execute any queued Mobile Host Remote commands (Phone -> Cloudflare -> Laptop -> VirtualDJ!)
        if (data.pendingHostCommands && data.pendingHostCommands.length > 0) {
          const freshCmds = data.pendingHostCommands.filter(
            (c) => !handledHostCmdIdsRef.current.has(c.id)
          );
          if (freshCmds.length > 0) {
            for (const c of freshCmds) handledHostCmdIdsRef.current.add(c.id);
            window.setTimeout(() => {
              hostCmdExecRef.current(freshCmds);
            }, 80);
          }
        }
      } catch (err) {
        if (cancelled) return;
        setCloudConnected(false);
        setCloudError(err instanceof Error ? err.message : 'Cloud connection error');
      }
    };

    // Enable search relay & sync DJ name on initial connect
    window.karaokeApi
      .updateCloudGig({ djName: settings.djName, relayOnline: true })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) runPoll();
      });

    const interval = window.setInterval(runPoll, 1300);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [canConnectCloud, settings?.cloudAppUrl, settings?.gigId, settings?.hasDjAdminKey]);

  const trackById = useMemo(() => {
    const map = new Map<string, LocalTrack>();
    for (const t of tracks) map.set(t.id, t);
    return map;
  }, [tracks]);

  const trackByNormalized = useMemo(() => {
    const map = new Map<string, LocalTrack>();
    for (const t of tracks) {
      map.set(`${normalizeForSearch(t.artist)}|${normalizeForSearch(t.title)}`, t);
    }
    return map;
  }, [tracks]);

  const activeSourceRequests = cloudConnected ? remoteRequests : localTestRequests;

  const resolvedRequests: ResolvedRequest[] = useMemo(() => {
    return activeSourceRequests.map((req) => {
      // Automatically clean any legacy or messy YouTube karaoke titles in Inbox & Queue
      const looksMessy =
        !req.inLibrary &&
        (Boolean(req.youtubeUrl) ||
          /(\bkaraoke\b|\bsing\s*king\b|\bkarafun\b|\bwith\s+lyrics\b|\|)/i.test(req.songTitle));
      const parsed = looksMessy ? cleanYouTubeKaraokeTitle(req.songTitle) : null;
      const cleanTitle = parsed?.title || req.songTitle;
      const cleanArtist = req.artist || parsed?.artist || '';

      let localFilePath: string | null = sourcedFileByReq[req.id] ?? null;
      if (!localFilePath && req.trackId) {
        localFilePath = trackById.get(req.trackId)?.filePath ?? null;
      }
      if (!localFilePath) {
        const key = `${normalizeForSearch(cleanArtist)}|${normalizeForSearch(cleanTitle)}`;
        localFilePath = trackByNormalized.get(key)?.filePath ?? null;
      }
      return {
        ...req,
        songTitle: cleanTitle,
        artist: cleanArtist,
        localFilePath,
      };
    });
  }, [activeSourceRequests, sourcedFileByReq, trackById, trackByNormalized]);

  const pendingRequests = useMemo(
    () => resolvedRequests.filter((r) => r.status === 'pending'),
    [resolvedRequests]
  );

  // Rotation Fairness Indicator: count songs per device (guestUid) AND singer name tonight!
  const singerFairness = useMemo(() => {
    const map: Record<string, SingerFairnessInfo> = {};
    const addCount = (key: string, r: ResolvedRequest) => {
      if (!key) return;
      if (!map[key]) {
        map[key] = { sungOrQueuedTonight: 0, completedTonight: 0 };
      }
      if (r.status === 'done' || r.status === 'playing' || r.status === 'approved') {
        map[key].sungOrQueuedTonight += 1;
      }
      if (r.status === 'done' || r.status === 'playing') {
        map[key].completedTonight += 1;
      }
    };
    for (const r of resolvedRequests) {
      addCount(r.singerName.trim().toLowerCase(), r);
      if (r.guestUid && r.guestUid !== 'dj_booth' && r.guestUid !== 'local_tester') {
        addCount(`uid:${r.guestUid}`, r);
      }
    }
    return map;
  }, [resolvedRequests]);

  const getFairnessForReq = (req: ResolvedRequest): SingerFairnessInfo => {
    if (req.guestUid && req.guestUid !== 'dj_booth' && req.guestUid !== 'local_tester') {
      const byUid = singerFairness[`uid:${req.guestUid}`];
      if (byUid) return byUid;
    }
    return (
      singerFairness[req.singerName.trim().toLowerCase()] ?? {
        sungOrQueuedTonight: 0,
        completedTonight: 0,
      }
    );
  };

  const buildVdjBoothComment = (req: ResolvedRequest): string => {
    const fair = getFairnessForReq(req);
    const prevCount = fair.completedTonight;
    const countLabel =
      prevCount <= 0
        ? '1st song tonight'
        : prevCount === 1
          ? 'Sang 1x tonight'
          : `Sang ${prevCount}x tonight`;
    const parts = [countLabel];
    if (req.duetPartnerName) parts.push(`Duet w/ ${req.duetPartnerName}`);
    if (req.notes?.trim()) parts.push(req.notes.trim().slice(0, 50));
    return parts.join(' • ');
  };

  const activeQueue = useMemo(() => {
    const playing = resolvedRequests.filter((r) => r.status === 'playing');
    const approved = resolvedRequests.filter((r) => r.status === 'approved');
    if (settings?.smartFairRotation !== false) {
      approved.sort((a, b) => {
        const fa = getFairnessForReq(a).completedTonight;
        const fb = getFairnessForReq(b).completedTonight;
        if (fa !== fb) return fa - fb;
        return a.createdAt - b.createdAt;
      });
    }
    return [...playing, ...approved];
  }, [resolvedRequests, singerFairness, settings?.smartFairRotation]);

  const historyRequests = useMemo(
    () =>
      resolvedRequests
        .filter((r) => r.status === 'done' || r.status === 'declined')
        .sort((a, b) => b.updatedAt - a.updatedAt),
    [resolvedRequests]
  );

  const activeSourcingRequest = useMemo(
    () => resolvedRequests.find((r) => r.id === sourcingRequestId) ?? null,
    [resolvedRequests, sourcingRequestId]
  );

  // Automatically keep Documents\VirtualDJ\Playlists\Curzaoke Live Queue.m3u synced with Singer Names!
  useEffect(() => {
    const readyItems = activeQueue
      .filter((r) => Boolean(r.localFilePath))
      .map((r) => ({
        id: r.id,
        singerName: r.singerName,
        artist: r.artist,
        songTitle: r.songTitle,
        filePath: r.localFilePath!,
      }));
    window.karaokeApi.syncVdjPlaylist(readyItems).catch(() => {});
  }, [activeQueue]);

  // Keep the Floating VirtualDJ Dock Pill badge updated live
  useEffect(() => {
    window.karaokeApi
      .updateVdjDockBadge({
        pendingCount: pendingRequests.length,
        queueCount: activeQueue.length,
      })
      .catch(() => {});
  }, [pendingRequests.length, activeQueue.length]);

  // Adapt the Docked Drawer height automatically to match active content (compact for 0-2 requests!)
  useEffect(() => {
    if (!vdjDockActive) return;
    let targetHeight = 620;
    if (sourcingRequestId) {
      targetHeight = 760;
    } else if (nav === 'inbox') {
      if (pendingRequests.length === 0) targetHeight = 380;
      else if (pendingRequests.length === 1) targetHeight = 460;
      else if (pendingRequests.length === 2) targetHeight = 610;
      else targetHeight = 760;
    } else if (nav === 'queue') {
      if (activeQueue.length === 0) targetHeight = 470;
      else if (activeQueue.length <= 2) targetHeight = 620;
      else targetHeight = 760;
    } else if (nav === 'search') {
      targetHeight = 680;
    } else {
      targetHeight = 720;
    }
    window.karaokeApi.setDockContentHeight(targetHeight).catch(() => {});
  }, [vdjDockActive, nav, pendingRequests.length, activeQueue.length, sourcingRequestId]);

  const handleSyncVdjPlaylist = async () => {
    const readyItems = activeQueue
      .filter((r) => Boolean(r.localFilePath))
      .map((r) => ({
        id: r.id,
        singerName: r.singerName,
        artist: r.artist,
        songTitle: r.songTitle,
        filePath: r.localFilePath!,
      }));
    const res = await window.karaokeApi.syncVdjPlaylist(readyItems);
    notify(`Synced ${res.count} singer track(s) to VirtualDJ → Curzaoke Live Queue.m3u!`);
  };

  const handleSendToVdj = async (req: ResolvedRequest) => {
    if (!req.localFilePath) return;
    try {
      await window.karaokeApi.sendTrackToVdj({
        id: req.id,
        singerName: req.duetPartnerName
          ? `${req.singerName} & ${req.duetPartnerName}`
          : req.singerName,
        artist: req.artist,
        songTitle: req.songTitle,
        filePath: req.localFilePath,
        comment: buildVdjBoothComment(req),
      });
      const targetLabel =
        settings?.vdjQueueTarget === 'sidelist'
          ? 'VirtualDJ Sidelist'
          : settings?.vdjQueueTarget === 'decks'
            ? 'Curzaoke Queue (Direct Decks mode)'
            : 'VirtualDJ Karaoke Queue';
      notify(`🎤 Sent "${req.songTitle}" (${req.singerName}) to ${targetLabel}!`);
    } catch (err) {
      notify(
        err instanceof Error
          ? `${err.message} — or drag the green "Drag to VDJ" pill straight onto a deck!`
          : 'Could not reach VirtualDJ Network Control.'
      );
    }
  };

  const upNextLabel = useMemo(() => {
    const next = activeQueue[0];
    if (!next) return '';
    return `${next.singerName} — ${next.songTitle}`;
  }, [activeQueue]);

  const handleCheckForUpdate = async () => {
    setCheckingUpdate(true);
    try {
      const info = await window.karaokeApi.checkForAppUpdate();
      setAppUpdate(info);
      setDismissedUpdateBanner(false);
      if (info.updateAvailable) {
        notify(`✨ Curzaoke v${info.latestVersion} is ready! Click Download & Install.`);
      } else {
        notify(`You're already on the latest version (v${info.currentVersion})!`);
      }
    } catch {
      notify('Could not check for updates right now.');
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleInstallAppUpdate = async () => {
    if (!appUpdate?.downloadUrl || !appUpdate.assetName) return;
    setInstallingUpdate(true);
    setUpdateProgress({ percent: 0, receivedMb: 0, totalMb: 85 });
    notify(`Downloading Curzaoke v${appUpdate.latestVersion}…`);
    try {
      await window.karaokeApi.downloadAndInstallAppUpdate({
        downloadUrl: appUpdate.downloadUrl,
        assetName: appUpdate.assetName,
      });
      notify('Installer launching — Curzaoke will close briefly to apply the update!');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update download failed.');
      setInstallingUpdate(false);
      setUpdateProgress(null);
    }
  };

  const handleInstallYtDlp = async () => {
    setInstallingYtdlp(true);
    setYtdlpProgress({ percent: 0, receivedMb: 0, totalMb: 23 });
    try {
      const status = await window.karaokeApi.installYtDlp();
      setYtdlpStatus(status);
      notify(`yt-dlp (${status.version}) installed automatically! 1-click downloads are ready.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'yt-dlp install failed.');
    } finally {
      setInstallingYtdlp(false);
      setYtdlpProgress(null);
    }
  };

  const handleQuickDownloadFromInbox = async (req: ResolvedRequest) => {
    if (!req.youtubeUrl) {
      setSourcingRequestId(req.id);
      return;
    }
    if (ytdlpStatus && !ytdlpStatus.installed) {
      notify('Click "Install yt-dlp Automatically" in the banner above first!');
      return;
    }
    setDownloadingReqId(req.id);
    notify(`Downloading "${req.songTitle}" for VirtualDJ…`);
    try {
      const res = await window.karaokeApi.runSourcingHook({
        requestId: req.id,
        url: req.youtubeUrl,
        artist: req.artist,
        title: req.songTitle,
      });
      if (res.exitCode === 0 && res.createdFilePath) {
        await handleAttachLocalFile(req, res.createdFilePath, req.youtubeUrl);
        // Smooth 1-click flow: unless held waiting for a duet partner, auto-approve & push to VirtualDJ!
        const waitingForPartner = Boolean(req.seekingDuet && !req.duetPartnerName);
        if (!waitingForPartner && req.status === 'pending') {
          await handleApprove({ ...req, localFilePath: res.createdFilePath });
        } else if (waitingForPartner) {
          notify(
            `✅ Pre-downloaded "${req.songTitle}" — held until ${req.singerName} gets a duet partner!`
          );
        }
      } else {
        notify('Download finished without a detected file — opening Sourcing Drawer for details.');
        setSourcingRequestId(req.id);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Download failed.');
      setSourcingRequestId(req.id);
    } finally {
      setDownloadingReqId(null);
    }
  };

  const handleLaunchVdjSimulator = async () => {
    try {
      const res = await window.karaokeApi.startVdjSimulator();
      await handleSaveSettings({ vdjNetworkUrl: res.url });
      notify(`VirtualDJ Simulator started at ${res.url}! Try clicking "Send to VDJ" on any song.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not launch simulator.');
    }
  };

  const handleSaveSettings = async (partial: Partial<DjSettings>) => {
    const updated = await window.karaokeApi.saveSettings(partial);
    setSettings(updated);
    if (cloudConnected && partial.djName) {
      await window.karaokeApi.updateCloudGig({ djName: updated.djName }).catch(() => {});
    }
  };

  const handleSaveDjAdminKey = async (key: string) => {
    const res = await window.karaokeApi.saveDjAdminKey(key);
    setSettings((prev) => (prev ? { ...prev, hasDjAdminKey: res.hasDjAdminKey } : prev));
  };

  const handleScan = async () => {
    if (!settings) return;
    setScanning(true);
    try {
      const res = await window.karaokeApi.scanLibrary(settings.libraryFolders);
      setTracks(res.tracks);
      setScannedAt(res.scannedAt);
      notify(
        `Scanned ${res.tracks.length.toLocaleString()} karaoke tracks in ${(res.durationMs / 1000).toFixed(1)}s.`
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Scan failed.');
    } finally {
      setScanning(false);
    }
  };

  const handlePublishCloud = async () => {
    setPublishing(true);
    try {
      const res = await window.karaokeApi.publishCloud();
      notify(
        `Published ${res.totalTracks.toLocaleString()} songs live to Cloudflare (${Math.round(
          res.bytes / 1024
        )} KB)!`
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Publish failed.');
    } finally {
      setPublishing(false);
    }
  };

  const handleExportLocal = async () => {
    const res = await window.karaokeApi.exportCatalog();
    if (!res.canceled) {
      notify(`Exported ${res.totalTracks?.toLocaleString() ?? 0} tracks to ${res.filePath}`);
    }
  };

  const mutateRequest = async (
    req: ResolvedRequest,
    updates: Partial<
      Pick<SongRequestDoc, 'status' | 'djNote' | 'youtubeUrl' | 'youtubeTitle' | 'inLibrary' | 'trackId'>
    >
  ) => {
    if (cloudConnected) {
      const res = await window.karaokeApi.updateCloudRequest(req.id, updates);
      if (res.request) {
        setRemoteRequests((prev) => prev.map((r) => (r.id === req.id ? res.request : r)));
      }
      return res.pushResult ?? null;
    } else {
      setLocalTestRequests((prev) =>
        prev.map((r) => (r.id === req.id ? { ...r, ...updates, updatedAt: Date.now() } : r))
      );
      return null;
    }
  };

  const handleApprove = async (
    req: ResolvedRequest,
    options?: { forceHostDuet?: boolean }
  ) => {
    const isHostDuet = Boolean(options?.forceHostDuet && req.seekingDuet && !req.duetPartnerName);
    const singerLabel = req.duetPartnerName
      ? `${req.singerName} & ${req.duetPartnerName}`
      : isHostDuet
        ? `${req.singerName} + Host`
        : req.singerName;

    await mutateRequest(req, {
      status: 'approved',
      djNote: isHostDuet ? 'HOST_DUET::The DJ is joining you for the duet!' : '',
    });

    // Smooth workflow: approving a ready track automatically pushes it straight into VirtualDJ (Karaoke or Sidelist) with booth notes!
    if (
      req.localFilePath &&
      settings?.vdjNetworkUrl?.trim() &&
      settings.vdjQueueTarget !== 'decks'
    ) {
      try {
        await window.karaokeApi.sendTrackToVdj({
          id: req.id,
          singerName: singerLabel,
          artist: req.artist,
          songTitle: req.songTitle,
          filePath: req.localFilePath,
          comment: buildVdjBoothComment(req),
        });
        const dest = settings.vdjQueueTarget === 'sidelist' ? 'VirtualDJ Sidelist' : 'VirtualDJ Karaoke';
        notify(`✅ Approved & pushed "${req.songTitle}" (${singerLabel}) to ${dest}!`);
        return;
      } catch {
        // VirtualDJ may not be open right now — still approved in Curzaoke Queue cleanly
      }
    }
    notify(`Approved "${req.songTitle}" for ${singerLabel}.`);
  };

  const handleDecline = async (req: ResolvedRequest, reason: string) => {
    await mutateRequest(req, { status: 'declined', djNote: reason });
    notify(`Declined "${req.songTitle}".`);
  };

  const handleBlockGuest = async (
    req: ResolvedRequest,
    options?: { permanent?: boolean; reason?: string }
  ) => {
    const permanent = Boolean(options?.permanent);
    const reason =
      options?.reason?.trim() ||
      (req.djNote?.startsWith('ON_MY_WAY::')
        ? 'No-show after tapping On My Way'
        : permanent
          ? 'Permanently banned by DJ'
          : 'Paused for tonight by DJ');

    if (cloudConnected) {
      const res = await window.karaokeApi.blockGuestByRequest(req.id, { permanent, reason });
      if (res.blockedGuest) {
        setBlockedGuests((prev) => [res.blockedGuest!, ...prev]);
      }
      setRemoteRequests((prev) =>
        prev.map((r) =>
          r.guestUid === req.guestUid &&
          (r.status === 'pending' || r.status === 'approved' || r.status === 'playing')
            ? {
                ...r,
                status: 'declined',
                djNote: permanent ? 'Permanently banned by DJ' : 'Blocked by DJ for tonight',
              }
            : r
        )
      );
    } else {
      setLocalTestRequests((prev) => prev.filter((r) => r.id !== req.id));
    }
    notify(
      permanent
        ? `🚫 Permanently banned ${req.singerName}'s device & IP!`
        : `🌙 Blocked ${req.singerName}'s device for tonight (you can unblock anytime in Queue → Blocked).`
    );
  };

  const handleUnblockGuest = async (entry: BlockedGuestDoc) => {
    if (!cloudConnected) return;
    await window.karaokeApi.unblockGuest(entry.id);
    setBlockedGuests((prev) =>
      prev.map((b) =>
        b.id === entry.id || (entry.guestUid && b.guestUid === entry.guestUid)
          ? { ...b, active: false, unblockedAt: Date.now() }
          : b
      )
    );
    notify(`✅ Unblocked ${entry.label} — they can request songs again!`);
  };

  const handleUpdateGuestBan = async (
    entry: BlockedGuestDoc,
    updates: { active?: boolean; permanent?: boolean; reason?: string }
  ) => {
    if (!cloudConnected) return;
    const res = await window.karaokeApi.updateGuestBan(entry.id, updates);
    if (res.blockedGuest) {
      setBlockedGuests((prev) =>
        prev.map((b) => (b.id === entry.id ? res.blockedGuest! : b))
      );
    }
    if (updates.permanent === true) {
      notify(`🚫 Upgraded ${entry.label} to a Permanent Ban.`);
    } else if (updates.permanent === false) {
      notify(`🌙 Switched ${entry.label} to a Tonight-Only ban.`);
    } else if (updates.active === true) {
      notify(`🔒 Re-blocked ${entry.label}.`);
    }
  };

  const handleDeleteRequest = async (req: ResolvedRequest) => {
    if (cloudConnected) {
      await window.karaokeApi.deleteCloudRequest(req.id);
      setRemoteRequests((prev) => prev.filter((r) => r.id !== req.id));
    } else {
      setLocalTestRequests((prev) => prev.filter((r) => r.id !== req.id));
    }
  };

  const handleAttachLocalFile = async (
    req: ResolvedRequest,
    filePath: string,
    youtubeUrl?: string
  ) => {
    setSourcedFileByReq((prev) => ({ ...prev, [req.id]: filePath }));
    const ext = filePath.slice(filePath.lastIndexOf('.')).toLowerCase();
    const newTrack: LocalTrack = {
      id: makeTrackId(req.artist || 'Karaoke', req.songTitle, '', filePath),
      artist: req.artist || 'Unknown Artist',
      title: req.songTitle,
      brand: 'Sourced',
      discId: '',
      format: extensionToFormat(ext),
      filePath,
      fileSizeBytes: 0,
      modifiedAt: Date.now(),
    };
    const updatedIdx = await window.karaokeApi.addSourcedTrack(newTrack);
    setTracks(updatedIdx.tracks);

    await mutateRequest(req, {
      inLibrary: true,
      trackId: newTrack.id,
      ...(youtubeUrl ? { youtubeUrl } : {}),
    });

    const waitingDuet = Boolean(req.seekingDuet && !req.duetPartnerName);
    if (req.status === 'approved' && !waitingDuet && settings?.vdjNetworkUrl?.trim()) {
      const singerLabel = req.duetPartnerName
        ? `${req.singerName} & ${req.duetPartnerName}`
        : req.singerName;
      try {
        await window.karaokeApi.sendTrackToVdj({
          id: req.id,
          singerName: singerLabel,
          artist: req.artist,
          songTitle: req.songTitle,
          filePath,
        });
        notify(`✅ Track linked & pushed "${req.songTitle}" (${singerLabel}) straight to VirtualDJ Karaoke!`);
        return;
      } catch {
        // fallback toast below
      }
    }
    notify('Local track linked & ready for VirtualDJ!');
  };

  const handleAddTestRequest = () => {
    const sampleSongs = [
      { artist: 'Chappell Roan', title: 'Pink Pony Club', singer: 'Hannah', inLib: false },
      { artist: 'Queen', title: 'Bohemian Rhapsody', singer: 'Dave', inLib: true },
      { artist: 'The Killers', title: 'Mr. Brightside', singer: 'Sarah & Tom', inLib: false },
    ];
    const pick = sampleSongs[localTestRequests.length % sampleSongs.length];
    const matched = tracks.find(
      (t) =>
        normalizeForSearch(t.title) === normalizeForSearch(pick.title) ||
        (pick.inLib && tracks.length > 0)
    );

    const req: SongRequestDoc & { id: string } = {
      id: `local_${Date.now()}`,
      guestUid: 'local_tester',
      singerName: pick.singer,
      songTitle: matched ? matched.title : pick.title,
      artist: matched ? matched.artist : pick.artist,
      trackId: matched ? matched.id : null,
      brand: matched ? matched.brand : '',
      inLibrary: Boolean(matched),
      youtubeUrl: '',
      youtubeTitle: '',
      notes: 'Sample test request',
      pin: '',
      status: 'pending',
      djNote: '',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    setLocalTestRequests((prev) => [...prev, req]);
    if (settings?.playNotificationSound) playNewRequestChime();
  };

  const handleUpdateGigControls = async (updates: {
    acceptingRequests?: boolean;
    pinRequired?: boolean;
    pin?: string;
    venueName?: string;
    relayOnline?: boolean;
    lastCallMinutes?: number | null;
    lastCallMessage?: string;
    promo?: Partial<GigClosedPromo>;
  }) => {
    if (!settings) return;
    if (updates.venueName !== undefined) {
      await handleSaveSettings({ venueName: updates.venueName });
    }
    if (!cloudConnected) return;
    const res = await window.karaokeApi.updateCloudGig(updates);
    setGig(res.gig);
    setCurrentPin(res.pin);
    // Auto-PIN Theme Pack Refresh: whenever PIN changes, silently regenerate all 4 VirtualDJ 1080p Stage Wallpapers!
    if (updates.pin !== undefined || updates.pinRequired !== undefined) {
      handleExportThemePack({
        silent: true,
        pinOverride: res.pin,
        pinRequiredOverride: Boolean(res.gig.pinRequired),
      }).catch(() => {});
    }
    if (updates.lastCallMinutes && updates.lastCallMinutes > 0) {
      const sent = res.pushResult?.sent ?? 0;
      notify(
        sent > 0
          ? `⏰ Last Call (${updates.lastCallMinutes}m) live & pushed to ${sent} guest phone${sent === 1 ? '' : 's'}!`
          : `⏰ Last Call (${updates.lastCallMinutes}m) countdown is now live on all guest screens!`
      );
    } else if (updates.lastCallMinutes === null) {
      notify('Cleared Last Call countdown.');
    }
  };

  const handleNotifyUpNext = async (req: ResolvedRequest) => {
    const pushRes = await mutateRequest(req, {
      djNote: `UP_NEXT::Heads up (${new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })}) — You're up next! Head near the stage.`,
    });
    if (pushRes && pushRes.sent > 0) {
      notify(`⚡ Lock-screen "Up Next" push delivered to ${req.singerName}'s phone!`);
    } else {
      notify(
        `⚡ Sent "Up Next" alert to ${req.singerName}'s screen (they haven't tapped Notify Me for lock-screen push yet).`
      );
    }
  };

  const handleCallSinger = async (req: ResolvedRequest) => {
    const pushRes = await mutateRequest(req, {
      status: 'playing',
      djNote: `STAGE_CALL::${Date.now()}::🎤 It's your turn! Head up to the mic!`,
    });
    // Auto "Now Singing" bottom banner (15s auto-fade, zero-blink via alternating files & VideoSkin $curzaoke_banner!)
    if (settings?.autoNowSingingBanner !== false && vdjLiveConnected) {
      const singerLabel = req.duetPartnerName
        ? `${req.singerName} & ${req.duetPartnerName}`
        : req.singerName;
      const bannerMsg = `🎤 Now Singing: ${singerLabel} — ${req.songTitle}`;
      if (autoBannerTimerRef.current) {
        window.clearTimeout(autoBannerTimerRef.current);
        autoBannerTimerRef.current = null;
      }
      pushBroadcastStageOverlay({
        showQr: vdjQrVisibleRef.current,
        bannerText: bannerMsg,
      }).catch(() => {});
      autoBannerTimerRef.current = window.setTimeout(() => {
        autoBannerTimerRef.current = null;
        pushBroadcastStageOverlay({
          showQr: vdjQrVisibleRef.current,
          bannerText: '',
        }).catch(() => {});
      }, 15_000);
    }
    if (pushRes && pushRes.sent > 0) {
      notify(`🎤 Lock-screen Stage Call delivered to ${req.singerName}'s phone!`);
    } else {
      notify(
        `🎤 Stage Call sent to ${req.singerName}'s screen (lock-screen push activates once they tap "Notify Me").`
      );
    }
  };

  const handleMissedStage = async (req: ResolvedRequest) => {
    await mutateRequest(req, {
      status: 'declined',
      djNote:
        'MISSED_STAGE::You missed your turn on stage! Still want to sing? Tap Re-Request below to rejoin the queue.',
    });
    notify(`Marked ${req.singerName} as Missed Stage (they can re-request from their phone).`);
  };

  const handleLoadToVdjDeck = async (req: ResolvedRequest, deck: 1 | 2) => {
    if (!req.localFilePath) {
      notify('Source or link a local karaoke file first.');
      return;
    }
    try {
      await window.karaokeApi.loadTrackToVdjDeck({ deck, filePath: req.localFilePath });
      // Also write live Singer + Booth Fairness note straight into VirtualDJ's Deck Comment box!
      window.karaokeApi
        .setVdjDeckComment({
          deck,
          comment: buildVdjBoothComment(req),
          singerName: req.duetPartnerName
            ? `${req.singerName} & ${req.duetPartnerName}`
            : req.singerName,
        })
        .catch(() => {});
      const deckLetter = deck === 1 ? 'A' : 'B';
      const otherDeck: 1 | 2 = deck === 1 ? 2 : 1;
      const otherPlaying = Boolean(deckTrackersRef.current?.[otherDeck]?.isMoving);

      if (settings?.vdjAutoCallEnabled !== false && req.status === 'approved') {
        if (otherPlaying) {
          // Other deck is singing right now — send "Up Next!" instead of "On Now!", Deck Watcher will auto-call when other deck finishes!
          if (!req.djNote?.startsWith('UP_NEXT::')) {
            await handleNotifyUpNext(req).catch(() => {});
          }
          notify(
            `⚡ Pre-cued "${req.songTitle}" on Deck ${deckLetter} — sent "Up Next!" to ${req.singerName} (waiting for Deck ${otherDeck === 1 ? 'A' : 'B'} to finish).`
          );
        } else {
          autoCalledIdsRef.current.add(req.id);
          await handleCallSinger(req).catch(() => {});
          notify(`💿 Loaded "${req.songTitle}" on Deck ${deckLetter} & buzzed ${req.singerName}!`);
        }
      } else {
        notify(`💿 Loaded "${req.songTitle}" directly onto VirtualDJ Deck ${deckLetter}!`);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not load deck in VirtualDJ.');
    }
  };

  const handleToggleVdjVideo = async () => {
    try {
      await window.karaokeApi.toggleVdjMasterVideo('toggle');
      notify('📺 Toggled VirtualDJ Master Video output!');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'VirtualDJ Network Control not connected.');
    }
  };

  const handleLoadNextFreeDeck = async () => {
    const nextReq = activeQueue.find((r) => r.status === 'approved' && Boolean(r.localFilePath));
    if (!nextReq) {
      notify('No ready waiting singers in the queue yet.');
      return;
    }
    const d1Busy = Boolean(deckTrackersRef.current?.[1]?.isMoving);
    const d2Busy = Boolean(deckTrackersRef.current?.[2]?.isMoving);
    let targetDeck: 1 | 2 = 1;
    if (d1Busy && !d2Busy) targetDeck = 2;
    else if (!d1Busy && d2Busy) targetDeck = 1;
    else if (!d1Busy && !d2Busy) {
      // Both idle: prefer empty deck, otherwise Deck A
      targetDeck = !deckTrackersRef.current?.[1]?.filePath
        ? 1
        : !deckTrackersRef.current?.[2]?.filePath
          ? 2
          : 1;
    } else {
      notify('Both Deck A and Deck B are currently playing — wait for one to finish!');
      return;
    }
    await handleLoadToVdjDeck(nextReq, targetDeck);
  };

  const handleSwapTrack = async (req: ResolvedRequest, replacement: LocalTrack) => {
    setSourcedFileByReq((prev) => ({ ...prev, [req.id]: replacement.filePath }));
    await mutateRequest(req, {
      inLibrary: true,
      trackId: replacement.id,
      djNote: `SWAPPED::Switched to "${replacement.title}" (${replacement.brand || 'Alternate version'})`,
    }).catch(() => {});

    let targetDeck: 1 | 2 | null = null;
    if (deckTrackersRef.current) {
      if (deckTrackersRef.current[1].reqId === req.id) targetDeck = 1;
      else if (deckTrackersRef.current[2].reqId === req.id) targetDeck = 2;
      else if (req.status === 'playing') {
        targetDeck = !deckTrackersRef.current[1].isMoving ? 1 : 2;
      }
    }

    if (targetDeck && settings?.vdjNetworkUrl?.trim()) {
      if (deckTrackersRef.current) {
        deckTrackersRef.current[targetDeck].filePath = replacement.filePath
          .trim()
          .toLowerCase()
          .replace(/\//g, '\\');
        deckTrackersRef.current[targetDeck].songTitle = replacement.title;
      }
      await window.karaokeApi
        .loadTrackToVdjDeck({ deck: targetDeck, filePath: replacement.filePath })
        .catch(() => {});
      await window.karaokeApi
        .setVdjDeckComment({
          deck: targetDeck,
          comment: `🔄 SWAPPED TRACK • ${buildVdjBoothComment(req)}`,
          singerName: req.singerName,
        })
        .catch(() => {});
      notify(
        `🔄 Swapped ${req.singerName} to "${replacement.title}" straight onto Deck ${
          targetDeck === 1 ? 'A' : 'B'
        }!`
      );
      return;
    }

    notify(`🔄 Swapped ${req.singerName} to "${replacement.title}"!`);
  };

  const handleExportThemePack = async (opts?: {
    silent?: boolean;
    pinOverride?: string;
    pinRequiredOverride?: boolean;
  }) => {
    if (!settings) return;
    try {
      const activePin = opts?.pinOverride ?? currentPin;
      const activePinRequired = opts?.pinRequiredOverride ?? Boolean(gig?.pinRequired);
      const baseGuestUrl = (settings.guestPublicUrl || settings.cloudAppUrl)
        .trim()
        .replace(/\/+$/, '');
      const params = new URLSearchParams();
      if (settings.gigId && settings.gigId !== 'main') params.set('gig', settings.gigId);
      if (settings.includePinInQr && activePinRequired && activePin) params.set('pin', activePin);
      const qs = params.toString();
      const targetUrl = qs ? `${baseGuestUrl}?${qs}` : baseGuestUrl;
      const qrDataUrl = await QRCode.toDataURL(targetUrl || 'https://curzaoke.github.io', {
        width: 480,
        margin: 2,
        color: { dark: '#050814', light: '#ffffff' },
      });
      const res = await window.karaokeApi.exportVdjThemePack({
        djName: settings.djName,
        venueName: gig?.venueName || settings.venueName,
        guestUrlDisplay: baseGuestUrl || 'curzaoke.github.io',
        qrDataUrl,
        pin: activePin,
        pinRequired: activePinRequired,
      });
      if (!opts?.silent) {
        notify(
          `🎨 Installed 4 Curzaoke 1080p Stage Themes into ${res.themesDir}! Point VirtualDJ Karaoke Background to this folder.`
        );
        if (res.files[0]) {
          await window.karaokeApi.revealFile(res.files[0]);
        }
      }
    } catch (err) {
      if (!opts?.silent) {
        notify(err instanceof Error ? err.message : 'Could not export VirtualDJ Theme Pack.');
      }
    }
  };

  const handleInstallVdjProSkin = async () => {
    try {
      const res = await window.karaokeApi.installVdjProSkin();
      notify(
        res.appliedLive
          ? `✨ Installed & activated Curzaoke • Pro Skin + Compact 2-Singer VideoSkin + Seamless Stage Loop Video in VirtualDJ!`
          : `✨ Installed unpacked Curzaoke • Pro Skin + Compact 2-Singer VideoSkin + Seamless Stage Video (no zip extracting!) — restart VirtualDJ to see it!`
      );
      if (res.primaryPath) {
        await window.karaokeApi.revealFile(res.primaryPath);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not install Curzaoke VirtualDJ Skin.');
    }
  };

  const handleResetGig = async (closeRequests: boolean) => {
    if (!cloudConnected) return;
    try {
      const res = await window.karaokeApi.resetCloudGig({ closeRequests });
      setGig(res.gig);
      setCurrentPin(res.pin);
      setRemoteRequests([]);
      autoCalledIdsRef.current.clear();
      autoApprovedIdsRef.current.clear();
      autoPushedDuetIdsRef.current.clear();
      knownDuetPartnerIdsRef.current.clear();
      notify(
        closeRequests
          ? `🌙 Night wrapped! Cleared ${res.clearedRequests} request(s), reset Tonight bans & closed show (Perma-Bans kept).`
          : `✨ Cleared ${res.clearedRequests} request(s) & Tonight bans — ready for a fresh set!`
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not reset gig.');
    }
  };

  const cancelPendingGraceCall = () => {
    if (graceTimerRef.current) {
      window.clearTimeout(graceTimerRef.current.timeoutId);
      window.clearInterval(graceTimerRef.current.intervalId);
      graceTimerRef.current = null;
    }
    setPendingGraceCall(null);
  };

  const pushBroadcastStageOverlay = async (opts: {
    showQr: boolean;
    bannerText: string;
    theme?: VdjOverlayTheme;
    fontStyle?: VdjBannerFont;
  }) => {
    if (!settings) return;
    const theme = opts.theme ?? vdjOverlayTheme;
    const fontStyle = opts.fontStyle ?? vdjBannerFont;
    let qrDataUrl = '';
    const baseGuestUrl = (settings.guestPublicUrl || settings.cloudAppUrl)
      .trim()
      .replace(/\/+$/, '');
    if (opts.showQr && baseGuestUrl) {
      const params = new URLSearchParams();
      if (settings.gigId && settings.gigId !== 'main') params.set('gig', settings.gigId);
      if (settings.includePinInQr && gig?.pinRequired && currentPin) params.set('pin', currentPin);
      const qs = params.toString();
      const targetUrl = qs ? `${baseGuestUrl}?${qs}` : baseGuestUrl;
      qrDataUrl = await QRCode.toDataURL(targetUrl, {
        width: 480,
        margin: 2,
        color: { dark: '#050814', light: '#ffffff' },
      });
    }
    await window.karaokeApi.setVdjStageOverlay({
      showQr: opts.showQr,
      bannerText: opts.bannerText,
      theme,
      fontStyle,
      djName: settings.djName,
      guestUrlDisplay: baseGuestUrl,
      qrDataUrl,
      pin: currentPin,
      pinRequired: Boolean(gig?.pinRequired),
    });
    setVdjQrVisible(opts.showQr);
    vdjQrVisibleRef.current = opts.showQr;
    setVdjBannerText(opts.bannerText);
    setVdjOverlayTheme(theme);
    setVdjBannerFont(fontStyle);
  };

  const handleQuickToggleVdjQr = async () => {
    try {
      const nextEnabled = !vdjQrVisible;
      await pushBroadcastStageOverlay({
        showQr: nextEnabled,
        bannerText: vdjBannerText,
      });
      notify(
        nextEnabled
          ? '📱 Curzaoke QR Code turned ON in VirtualDJ Video Screen!'
          : '📱 QR Code hidden on VirtualDJ Video Screen.'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not toggle VirtualDJ QR overlay.');
    }
  };

  const handleSendVdjBanner = async (
    text: string,
    opts?: { theme?: VdjOverlayTheme; fontStyle?: VdjBannerFont }
  ) => {
    try {
      const clean = text.trim();
      await pushBroadcastStageOverlay({
        showQr: vdjQrVisible,
        bannerText: clean,
        theme: opts?.theme,
        fontStyle: opts?.fontStyle,
      });
      notify(
        clean
          ? `📺 Shown "${clean}" on VirtualDJ bottom banner!`
          : '📺 Cleared VirtualDJ bottom banner.'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update VirtualDJ screen banner.');
    }
  };

  // Auto-Queue Matched Duets:
  // Duet requests stay held in Inbox until a partner taps "I'll Sing With Them!" on their phone.
  // The instant a partner joins, auto-approve & push straight into VirtualDJ Karaoke Queue!
  useEffect(() => {
    if (!duetWatchSeededRef.current) {
      if (resolvedRequests.length > 0 || cloudConnected) {
        for (const r of resolvedRequests) {
          if (r.seekingDuet && r.duetPartnerName) {
            knownDuetPartnerIdsRef.current.add(r.id);
          }
        }
        duetWatchSeededRef.current = true;
      }
      return;
    }

    for (const r of resolvedRequests) {
      if (
        r.seekingDuet &&
        r.duetPartnerName &&
        !knownDuetPartnerIdsRef.current.has(r.id) &&
        !autoPushedDuetIdsRef.current.has(r.id)
      ) {
        knownDuetPartnerIdsRef.current.add(r.id);
        autoPushedDuetIdsRef.current.add(r.id);
        if (r.status === 'pending') {
          handleApprove(r).catch(() => {});
          notify(
            `🤝 Duet matched! ${r.duetPartnerName} joined ${r.singerName} — auto-queued into VirtualDJ!`
          );
        }
      }
    }
  }, [resolvedRequests, cloudConnected]);

  // Auto-Approve Library Hits (Zero-Touch Booth Mode):
  // When enabled, incoming pending requests already in the local library (and not waiting for a duet partner)
  // are automatically approved & pushed straight into VirtualDJ!
  useEffect(() => {
    if (!settings?.autoApproveLibraryHits) return;
    for (const r of pendingRequests) {
      if (autoApprovedIdsRef.current.has(r.id)) continue;
      const waitingForDuet = Boolean(r.seekingDuet && !r.duetPartnerName);
      if (r.localFilePath && !waitingForDuet) {
        autoApprovedIdsRef.current.add(r.id);
        handleApprove(r).catch(() => {});
      }
    }
  }, [pendingRequests, settings?.autoApproveLibraryHits]);

  // Keep activeQueueRef fresh for the VirtualDJ Dual-Deck Intelligence without restarting its interval
  useEffect(() => {
    activeQueueRef.current = activeQueue;
  }, [activeQueue]);

  // Smart Dual-Deck VirtualDJ Stage Intelligence:
  // - Load onto Deck A when Deck B is idle -> "It's Your Turn!"
  // - Pre-cue on Deck B while Deck A is playing -> "Up Next!" (waits for Deck A to finish!)
  // - When Deck A finishes (or Deck B starts playing) -> marks Deck A Done & calls Deck B to stage!
  // - If DJ replaces a called singer's track BEFORE playing it (No-Show!) -> sends Missed Stage alert!
  useEffect(() => {
    if (!settings?.vdjNetworkUrl?.trim()) {
      setVdjLiveConnected(false);
      deckTrackersRef.current = null;
      return;
    }

    const normPath = (p: string) => p.trim().toLowerCase().replace(/\//g, '\\');
    const pathStem = (p: string) => {
      const file = normPath(p).split('\\').pop() || '';
      return file.replace(/\.[^.]+$/, '');
    };
    const pathsMatch = (a: string, b: string) => {
      if (!a || !b) return false;
      const na = normPath(a);
      const nb = normPath(b);
      if (na === nb) return true;
      const sa = pathStem(na);
      const sb = pathStem(nb);
      return Boolean(sa && sb && sa === sb);
    };

    const matchQueueRequest = (
      deckInfo: { filePath: string; singer: string; title: string },
      queueSnapshot: ResolvedRequest[],
      excludeReqId?: string | null
    ): ResolvedRequest | null => {
      if (!deckInfo.filePath) return null;
      const deckNormTitle = normalizeForSearch(deckInfo.title || '');
      const candidates = queueSnapshot.filter((r) => {
        if (r.id === excludeReqId) return false;
        if (r.status !== 'approved' && r.status !== 'playing') return false;
        if (r.localFilePath && pathsMatch(r.localFilePath, deckInfo.filePath)) return true;
        if (deckNormTitle && deckNormTitle.length >= 3) {
          const reqNormTitle = normalizeForSearch(r.songTitle);
          if (
            reqNormTitle &&
            (deckNormTitle === reqNormTitle || deckNormTitle.includes(reqNormTitle))
          ) {
            return true;
          }
        }
        return false;
      });
      if (candidates.length === 0) return null;
      const vdjSingerLower = deckInfo.singer.trim().toLowerCase();
      return (
        (vdjSingerLower &&
          candidates.find((c) => c.singerName.trim().toLowerCase() === vdjSingerLower)) ||
        candidates.find((c) => c.status === 'approved') ||
        candidates[0]
      );
    };

    let cancelled = false;

    const pollVdjDecks = async () => {
      try {
        const state = await window.karaokeApi.getVdjDecksState();
        if (cancelled) return;
        setVdjLiveConnected(state.connected);
        if (!state.connected) {
          deckTrackersRef.current = null;
          return;
        }

        const d1 = state.decks[0];
        const d2 = state.decks[1];
        const n1 = normPath(d1.filePath);
        const n2 = normPath(d2.filePath);

        // First poll after connect: seed current decks so we never fire false notifications on startup
        if (!deckTrackersRef.current) {
          deckTrackersRef.current = {
            1: {
              filePath: n1,
              reqId: null,
              singerName: d1.singer,
              songTitle: d1.title,
              everPlayed: d1.isAudible || d1.position >= 0.03,
              peakPosition: d1.position,
              lastPosition: d1.position,
              isMoving: d1.isAudible,
              stageCalled: false,
              stageCalledAt: 0,
              upNextSent: false,
            },
            2: {
              filePath: n2,
              reqId: null,
              singerName: d2.singer,
              songTitle: d2.title,
              everPlayed: d2.isAudible || d2.position >= 0.03,
              peakPosition: d2.position,
              lastPosition: d2.position,
              isMoving: d2.isAudible,
              stageCalled: false,
              stageCalledAt: 0,
              upNextSent: false,
            },
          };
          return;
        }

        const trackers = deckTrackersRef.current;
        const queueSnapshot = activeQueueRef.current;
        const autoOn = settings.vdjAutoCallEnabled !== false;

        // First update live playback motion on unchanged decks
        const deckSnapMap = { 1: d1, 2: d2 } as const;
        const deckNormMap = { 1: n1, 2: n2 } as const;

        for (const num of [1, 2] as const) {
          const snap = deckSnapMap[num];
          const slot = trackers[num];
          if (deckNormMap[num] === slot.filePath && slot.filePath) {
            const moving = snap.isAudible || snap.position > slot.lastPosition + 0.002;
            slot.isMoving = moving;
            if (moving || snap.position >= 0.03) {
              slot.everPlayed = true;
            }
            if (snap.position > slot.peakPosition) {
              slot.peakPosition = snap.position;
            }
            slot.lastPosition = snap.position;
          }
        }

        // Process deck track replacements / new loads
        for (const num of [1, 2] as const) {
          const otherNum: 1 | 2 = num === 1 ? 2 : 1;
          const deckLetter = num === 1 ? 'A' : 'B';
          const otherLetter = otherNum === 1 ? 'A' : 'B';
          const snap = deckSnapMap[num];
          const currPath = deckNormMap[num];
          const slot = trackers[num];
          const otherSlot = trackers[otherNum];

          if (currPath !== slot.filePath) {
            // If an accidental-drag grace timer was running on THIS deck, cancel it silently!
            if (graceTimerRef.current && graceTimerRef.current.deck === num) {
              cancelPendingGraceCall();
            }

            // 1. Check what happened to the PREVIOUS singer on this deck!
            if (autoOn && slot.reqId && slot.reqId !== otherSlot.reqId) {
              const prevReq = queueSnapshot.find((r) => r.id === slot.reqId);
              if (prevReq && (prevReq.status === 'playing' || prevReq.status === 'approved')) {
                if (slot.everPlayed || slot.peakPosition >= 0.05) {
                  await mutateRequest(prevReq, { status: 'done' }).catch(() => {});
                  notify(`✅ ${prevReq.singerName} finished on Deck ${deckLetter} — marked Done!`);
                } else if (slot.stageCalled) {
                  const waitedMs = slot.stageCalledAt ? Date.now() - slot.stageCalledAt : 60_000;
                  if (waitedMs >= 45_000) {
                    // Called 45s+ ago and replaced BEFORE playing -> real No-Show!
                    await handleMissedStage(prevReq).catch(() => {});
                    notify(
                      `⏭️ ${prevReq.singerName} replaced after ${Math.round(waitedMs / 1000)}s — sent Missed Stage alert!`
                    );
                  } else {
                    // Swapped within 45s -> accidental deck drop! Quietly return them to Approved queue!
                    autoCalledIdsRef.current.delete(prevReq.id);
                    await mutateRequest(prevReq, { status: 'approved', djNote: '' }).catch(() => {});
                    notify(
                      `↩️ Swapped Deck ${deckLetter} quickly — kept ${prevReq.singerName} safely in queue (no Missed Stage sent).`
                    );
                  }
                }
              }
            }

            // 2. Match the NEW track loaded onto this deck
            const matched = matchQueueRequest(snap, queueSnapshot, otherSlot.reqId);
            const alreadyPlaying =
              matched?.status === 'playing' || (matched ? autoCalledIdsRef.current.has(matched.id) : false);
            const nextSlot = {
              filePath: currPath,
              reqId: matched?.id ?? null,
              singerName: matched?.singerName ?? snap.singer,
              songTitle: matched?.songTitle ?? snap.title,
              everPlayed: snap.isAudible || snap.position >= 0.03,
              peakPosition: snap.position,
              lastPosition: snap.position,
              isMoving: snap.isAudible,
              stageCalled: alreadyPlaying,
              stageCalledAt: alreadyPlaying ? Date.now() : 0,
              upNextSent: Boolean(matched?.djNote?.startsWith('UP_NEXT::')),
            };
            trackers[num] = nextSlot;

            // Keep VirtualDJ's Deck Comment updated as a live booth message board whenever a singer loads!
            if (matched && settings.vdjNetworkUrl?.trim()) {
              window.karaokeApi
                .setVdjDeckComment({
                  deck: num,
                  comment: buildVdjBoothComment(matched),
                  singerName: matched.duetPartnerName
                    ? `${matched.singerName} & ${matched.duetPartnerName}`
                    : matched.singerName,
                })
                .catch(() => {});
            }

            if (autoOn && matched && !nextSlot.stageCalled) {
              const otherDeckPlaying =
                otherSlot.isMoving || deckSnapMap[otherNum].isAudible;
              if (otherDeckPlaying && !nextSlot.isMoving) {
                // Other deck is currently singing -> INSTANT "Up Next!" alert (no delay!)
                if (!nextSlot.upNextSent) {
                  nextSlot.upNextSent = true;
                  await handleNotifyUpNext(matched).catch(() => {});
                }
                notify(
                  `⚡ Deck ${deckLetter} pre-cued → Sent instant "Up Next!" to ${matched.singerName} (waiting for Deck ${otherLetter} to finish)`
                );
              } else {
                // Idle deck OR already playing -> INSTANT Stage Call (no 6-second wait!)
                nextSlot.stageCalled = true;
                nextSlot.stageCalledAt = Date.now();
                autoCalledIdsRef.current.add(matched.id);
                await handleCallSinger(matched).catch(() => {});
                notify(
                  `🎤 Deck ${deckLetter} loaded → Instantly called ${matched.singerName} to the stage!`
                );
              }
            }
          }
        }

        // Process playback transitions (song started on pre-cued deck OR song finished!)
        if (autoOn) {
          for (const num of [1, 2] as const) {
            const otherNum: 1 | 2 = num === 1 ? 2 : 1;
            const deckLetter = num === 1 ? 'A' : 'B';
            const otherLetter = otherNum === 1 ? 'A' : 'B';
            const slot = trackers[num];
            const otherSlot = trackers[otherNum];
            const snap = deckSnapMap[num];

            // A) If a pre-cued deck starts playing -> clear On-My-Way countdown & buzz immediately!
            if (slot.isMoving && comingTimerRef.current) {
              clearComingStageTimer();
            }
            if (slot.isMoving && slot.reqId && !slot.stageCalled) {
              if (graceTimerRef.current && graceTimerRef.current.deck === num) {
                cancelPendingGraceCall();
              }
              const req = queueSnapshot.find((r) => r.id === slot.reqId);
              if (req && req.status === 'approved') {
                slot.stageCalled = true;
                slot.stageCalledAt = Date.now();
                autoCalledIdsRef.current.add(req.id);
                await handleCallSinger(req).catch(() => {});
                notify(`🎤 Deck ${deckLetter} started → Called ${req.singerName} to the stage!`);
              }
              // Mark the other deck Done if it already finished playing and stopped
              if (otherSlot.reqId && otherSlot.everPlayed && !otherSlot.isMoving) {
                const otherReq = queueSnapshot.find((r) => r.id === otherSlot.reqId);
                if (otherReq && otherReq.status === 'playing') {
                  await mutateRequest(otherReq, { status: 'done' }).catch(() => {});
                }
              }
            }

            // B) If this deck FINISHED its song (played past 72% and now stopped/near end) ->
            //    mark Done AND immediately call whoever is locked & loaded on the other deck!
            const finishedSong =
              slot.everPlayed &&
              slot.peakPosition >= 0.72 &&
              !slot.isMoving &&
              !snap.isAudible &&
              (snap.position >= 0.94 || snap.position <= 0.02);

            if (finishedSong && slot.reqId) {
              const doneReq = queueSnapshot.find((r) => r.id === slot.reqId);
              if (doneReq && doneReq.status === 'playing') {
                await mutateRequest(doneReq, { status: 'done' }).catch(() => {});
                // Check if next singer is already pre-cued on the other deck!
                if (otherSlot.reqId && !otherSlot.stageCalled) {
                  const nextReq = queueSnapshot.find((r) => r.id === otherSlot.reqId);
                  if (nextReq && nextReq.status === 'approved') {
                    otherSlot.stageCalled = true;
                    otherSlot.stageCalledAt = Date.now();
                    autoCalledIdsRef.current.add(nextReq.id);
                    await handleCallSinger(nextReq).catch(() => {});
                    notify(
                      `🎤 Deck ${deckLetter} finished → Marked ${doneReq.singerName} Done & Called ${nextReq.singerName} (Deck ${otherLetter}) to stage!`
                    );
                    continue;
                  }
                }
                notify(`✅ ${doneReq.singerName} finished on Deck ${deckLetter} — marked Done!`);
              }
            }
          }
        }
      } catch {
        if (!cancelled) setVdjLiveConnected(false);
      }
    };

    pollVdjDecks();
    const iv = window.setInterval(pollVdjDecks, 750);
    return () => {
      cancelled = true;
      window.clearInterval(iv);
    };
  }, [settings?.vdjNetworkUrl, settings?.vdjAutoCallEnabled, cloudConnected]);

  const handleDjSearchDownloadComplete = async (meta: {
    artist: string;
    title: string;
    filePath: string;
    youtubeUrl: string;
    singerName?: string;
  }) => {
    const ext = meta.filePath.slice(meta.filePath.lastIndexOf('.')).toLowerCase();
    const newTrack: LocalTrack = {
      id: makeTrackId(meta.artist || 'Karaoke', meta.title, '', meta.filePath),
      artist: meta.artist || 'Unknown Artist',
      title: meta.title,
      brand: 'Sourced',
      discId: '',
      format: extensionToFormat(ext),
      filePath: meta.filePath,
      fileSizeBytes: 0,
      modifiedAt: Date.now(),
    };
    const updatedIdx = await window.karaokeApi.addSourcedTrack(newTrack);
    setTracks(updatedIdx.tracks);

    if (meta.singerName) {
      const localReq: SongRequestDoc & { id: string } = {
        id: `dj_walkup_${Date.now()}`,
        guestUid: 'dj_booth',
        singerName: meta.singerName,
        songTitle: meta.title,
        artist: meta.artist,
        trackId: newTrack.id,
        brand: 'Sourced',
        inLibrary: true,
        youtubeUrl: meta.youtubeUrl,
        youtubeTitle: '',
        notes: 'Added by DJ',
        pin: '',
        status: 'approved',
        djNote: '',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      setSourcedFileByReq((prev) => ({ ...prev, [localReq.id]: meta.filePath }));
      setLocalTestRequests((prev) => [...prev, localReq]);
      if (settings?.vdjNetworkUrl?.trim()) {
        try {
          await window.karaokeApi.sendTrackToVdj({
            id: localReq.id,
            singerName: meta.singerName,
            artist: meta.artist,
            songTitle: meta.title,
            filePath: meta.filePath,
          });
          notify(`🎤 Saved "${meta.title}" & sent (${meta.singerName}) straight to VirtualDJ Karaoke!`);
          return;
        } catch {
          // fallback toast
        }
      }
      notify(`Saved "${meta.title}" & queued for ${meta.singerName}!`);
    } else {
      notify(`Saved "${meta.title}" straight into your VirtualDJ folder!`);
    }
  };

  const handleAddLocalToQueue = async (track: LocalTrack, singerName: string) => {
    const localReq: SongRequestDoc & { id: string } = {
      id: `dj_walkup_${Date.now()}`,
      guestUid: 'dj_booth',
      singerName,
      songTitle: track.title,
      artist: track.artist,
      trackId: track.id,
      brand: track.brand,
      inLibrary: true,
      youtubeUrl: '',
      youtubeTitle: '',
      notes: 'Walk-up added by DJ',
      pin: '',
      status: 'approved',
      djNote: '',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    setSourcedFileByReq((prev) => ({ ...prev, [localReq.id]: track.filePath }));
    setLocalTestRequests((prev) => [...prev, localReq]);
    notify(`Queued "${track.title}" for ${singerName}!`);
  };

  // Keep Mobile Host Remote command executor fresh every render (no stale closures!)
  hostCmdExecRef.current = (cmds: DjHostCommand[]) => {
    for (const cmd of cmds) {
      if (cmd.action === 'send_to_vdj' && cmd.requestId) {
        const target = resolvedRequests.find((r) => r.id === cmd.requestId);
        if (target?.localFilePath) {
          handleSendToVdj(target).catch(() => {});
        }
      } else if (cmd.action === 'load_free_deck') {
        handleLoadNextFreeDeck().catch(() => {});
      } else if (cmd.action === 'load_deck_1' && cmd.requestId) {
        const target = resolvedRequests.find((r) => r.id === cmd.requestId);
        if (target) handleLoadToVdjDeck(target, 1).catch(() => {});
      } else if (cmd.action === 'load_deck_2' && cmd.requestId) {
        const target = resolvedRequests.find((r) => r.id === cmd.requestId);
        if (target) handleLoadToVdjDeck(target, 2).catch(() => {});
      } else if (cmd.action === 'toggle_qr') {
        handleQuickToggleVdjQr().catch(() => {});
      } else if (cmd.action === 'toggle_video') {
        handleToggleVdjVideo().catch(() => {});
      } else if (cmd.action === 'flash_banner') {
        handleSendVdjBanner(cmd.text || '').catch(() => {});
      } else if (cmd.action === 'clear_banner') {
        handleSendVdjBanner('').catch(() => {});
      }
    }
  };

  if (!settings) {
    return <div className="boot-screen">Loading Curzaoke Collection…</div>;
  }

  return (
    <div className={`window-frame ${vdjDockActive ? 'is-docked' : ''}`}>
      <header className="adaptive-titlebar">
        <div className="titlebar-drag">
          <img src="./curzaoke-pick.png" alt="" className="titlebar-crest" />
          <span className="titlebar-title">
            {vdjDockActive ? 'Curzaoke Dock' : 'Curzaoke Collection'}{' '}
            <span style={{ opacity: 0.55, fontSize: '0.72em', fontWeight: 600 }}>v1.7.0</span>
          </span>
          {!vdjDockActive ? (
            <>
              <span className={`titlebar-pill ${cloudConnected ? 'live' : ''}`}>
                <span className={`status-dot ${cloudConnected ? 'online' : ''}`} />
                {cloudConnected ? 'Booth Live' : 'Offline'}
              </span>
              {vdjLiveConnected ? (
                <button
                  type="button"
                  className={`titlebar-pill ${settings?.vdjAutoCallEnabled !== false ? 'live' : ''}`}
                  style={{ cursor: 'pointer', WebkitAppRegion: 'no-drag' } as React.CSSProperties}
                  title="Hands-Free VirtualDJ Auto-Call: Double-click any karaoke song in VDJ to auto-call that singer to the stage! Click to toggle."
                  onClick={() =>
                    handleSaveSettings({
                      vdjAutoCallEnabled: settings?.vdjAutoCallEnabled === false,
                    })
                  }
                >
                  <span
                    className={`status-dot ${settings?.vdjAutoCallEnabled !== false ? 'online' : ''}`}
                  />
                  {settings?.vdjAutoCallEnabled !== false
                    ? 'VDJ Auto-Call ON'
                    : 'VDJ Auto-Call OFF'}
                </button>
              ) : null}
            </>
          ) : (
            <span
              className={`status-dot ${cloudConnected ? 'online' : ''}`}
              title={cloudConnected ? 'Cloud Booth Live' : 'Offline'}
            />
          )}
        </div>

        <div className="titlebar-controls">
          <button
            type="button"
            className={`titlebar-btn titlebar-dock-btn ${vdjDockActive ? 'active' : ''}`}
            title={
              vdjDockActive
                ? 'Exit VirtualDJ Dock Mode (Restore Full Window)'
                : 'Dock Over VirtualDJ (Ctrl+Shift+K)'
            }
            onClick={() =>
              vdjDockActive
                ? window.karaokeApi.exitVdjDock()
                : window.karaokeApi.enterVdjDock()
            }
          >
            <PanelRight size={13} />
            <span>{vdjDockActive ? 'Full' : 'VDJ Dock'}</span>
          </button>

          {vdjDockActive ? (
            <button
              type="button"
              className="titlebar-btn"
              title="Collapse into Floating Crest (Ctrl+Shift+K)"
              onClick={() => window.karaokeApi.toggleVdjDockDrawer()}
            >
              <Minimize2 size={13} />
            </button>
          ) : (
            <>
              <button
                type="button"
                className="titlebar-btn"
                title="Minimize"
                onClick={() => window.karaokeApi.minimizeWindow()}
              >
                <Minus size={14} />
              </button>
              <button
                type="button"
                className="titlebar-btn"
                title={isMaximized ? 'Restore' : 'Maximize'}
                onClick={async () => {
                  const res = await window.karaokeApi.toggleMaximizeWindow();
                  setIsMaximized(res.maximized);
                }}
              >
                {isMaximized ? <RestoreIcon size={12} /> : <Square size={12} />}
              </button>
            </>
          )}

          <button
            type="button"
            className="titlebar-btn titlebar-close"
            title={vdjDockActive ? 'Hide Drawer' : 'Close (Minimize to Tray)'}
            onClick={() => window.karaokeApi.closeWindow()}
          >
            <X size={14} />
          </button>
        </div>
      </header>

      <div className={`desktop-shell ${vdjDockActive ? 'vdj-dock-mode' : ''}`}>
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="sidebar-emblem-wrap">
            <div className="sidebar-emblem-glow" aria-hidden="true" />
            <img src="./curzaoke-pick.png" alt="Curzaoke" className="sidebar-emblem-svg" />
          </div>
          <div>
            <div className="brand-script-name">Curzaoke</div>
            <div className="brand-script-tag">everybody&apos;s a star</div>
          </div>
        </div>

        <nav className="sidebar-nav">
          <button
            type="button"
            className={`nav-item ${nav === 'inbox' ? 'active' : ''}`}
            onClick={() => setNav('inbox')}
            title="Requests Inbox"
          >
            <Inbox size={17} />
            <span>Requests Inbox</span>
            {pendingRequests.length > 0 ? (
              <span className="nav-badge nav-badge-amber">{pendingRequests.length}</span>
            ) : null}
          </button>

          <button
            type="button"
            className={`nav-item ${nav === 'queue' ? 'active' : ''}`}
            onClick={() => setNav('queue')}
            title="Approved Queue"
          >
            <ListMusic size={17} />
            <span>Approved Queue</span>
            {activeQueue.length > 0 ? (
              <span className="nav-badge">{activeQueue.length}</span>
            ) : null}
          </button>

          <button
            type="button"
            className={`nav-item ${nav === 'search' ? 'active' : ''}`}
            onClick={() => setNav('search')}
            title="Find Songs (Library + YouTube)"
          >
            <Search size={17} />
            <span>Find Songs</span>
          </button>

          <button
            type="button"
            className={`nav-item ${nav === 'library' ? 'active' : ''}`}
            onClick={() => setNav('library')}
            title="Library & Folder Scan"
          >
            <FolderSearch size={17} />
            <span>Library &amp; Scan</span>
          </button>

          <button
            type="button"
            className={`nav-item ${nav === 'qr' ? 'active' : ''}`}
            onClick={() => setNav('qr')}
            title="QR & Gig Controls"
          >
            <QrCode size={17} />
            <span>QR &amp; Gig Controls</span>
          </button>

          <button
            type="button"
            className={`nav-item ${nav === 'settings' ? 'active' : ''}`}
            onClick={() => setNav('settings')}
            title="Settings"
          >
            <SettingsIcon size={17} />
            <span>Settings</span>
          </button>
        </nav>

        <div className="sidebar-footer">
          <button
            type="button"
            className="vdj-dock-launch-btn"
            onClick={() =>
              vdjDockActive
                ? window.karaokeApi.exitVdjDock()
                : window.karaokeApi.enterVdjDock()
            }
            title="Float Curzaoke right over VirtualDJ (Global Hotkey: Ctrl+Shift+K)"
          >
            <PanelRight size={16} />
            <span>{vdjDockActive ? 'Exit VDJ Dock' : 'Dock Over VirtualDJ'}</span>
            <kbd className="hotkey-kbd">Ctrl+Shift+K</kbd>
          </button>

          <div className="status-card">
            <div className="label-inline">
              <span className={`status-dot ${cloudConnected ? 'online' : ''}`} />
              <strong>{cloudConnected ? 'Cloud Live' : 'Offline Mode'}</strong>
            </div>
            <div className="muted-xs">
              {cloudError
                ? cloudError
                : `${tracks.length.toLocaleString()} tracks • ${
                    settings.autoSyncFolders ? 'Auto-Sync ON' : 'Manual Sync'
                  }`}
            </div>
          </div>
        </div>
      </aside>

      <main className="workspace">
        <div className="booth-kpi-ribbon">
          <div className="kpi-chip">
            <span className="kpi-label">Pending</span>
            <strong className={pendingRequests.length > 0 ? 'text-amber' : ''}>
              {pendingRequests.length}
            </strong>
          </div>
          <div className="kpi-chip">
            <span className="kpi-label">Approved Queue</span>
            <strong className="text-cyan">{activeQueue.length}</strong>
          </div>
          <div className="kpi-chip">
            <span className="kpi-label">Collection</span>
            <strong>{tracks.length.toLocaleString()}</strong>
          </div>
          <div className="kpi-chip">
            <span className="kpi-label">Downloader</span>
            <strong className={ytdlpStatus?.installed ? 'text-green' : 'text-amber'}>
              {ytdlpStatus?.installed ? 'yt-dlp Ready' : 'Setup Needed'}
            </strong>
          </div>
          <div className="kpi-chip">
            <span className="kpi-label">Booth Status</span>
            <strong className={cloudConnected ? 'text-green' : ''}>
              {cloudConnected ? 'Live & Synced' : 'Offline'}
            </strong>
          </div>
        </div>

        {appUpdate?.updateAvailable && !dismissedUpdateBanner ? (
          <div className="setup-banner">
            <div className="setup-banner-copy">
              <div className="label-inline">
                <DownloadCloud size={17} className="text-accent" />
                <strong>
                  New Curzaoke Update Available: v{appUpdate.latestVersion}
                </strong>
              </div>
              <div className="muted-xs" style={{ marginTop: 3 }}>
                {appUpdate.releaseNotes ||
                  'Click below to automatically download and run the latest Curzaoke Collection installer.'}
              </div>
              {installingUpdate && updateProgress ? (
                <div className="progress-bar-wrap">
                  <div
                    className="progress-bar-fill"
                    style={{ width: `${updateProgress.percent}%` }}
                  />
                </div>
              ) : null}
            </div>
            <div className="btn-row">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={installingUpdate}
                onClick={handleInstallAppUpdate}
              >
                {installingUpdate ? (
                  <>
                    <Loader2 size={14} className="spin" />
                    {updateProgress ? `${updateProgress.percent}%` : 'Downloading…'}
                  </>
                ) : (
                  <>
                    <DownloadCloud size={14} /> Download &amp; Install
                  </>
                )}
              </button>
              <button
                type="button"
                className="icon-btn"
                title="Remind me later"
                onClick={() => setDismissedUpdateBanner(true)}
              >
                <X size={14} />
              </button>
            </div>
          </div>
        ) : null}

        {ytdlpStatus && !ytdlpStatus.installed && !dismissedSetupBanner ? (
          <div className="setup-banner">
            <div className="setup-banner-copy">
              <div className="label-inline">
                <DownloadCloud size={17} className="text-accent" />
                <strong>Optional 1-Click Setup: Install YouTube Karaoke Downloader (yt-dlp)</strong>
              </div>
              <div className="muted-xs" style={{ marginTop: 3 }}>
                To automatically download guests&apos; YouTube song requests straight into VirtualDJ
                Karaoke Mode, install the free <code>yt-dlp</code> helper (~23 MB, automatic—no
                terminal needed).
              </div>
              {installingYtdlp && ytdlpProgress ? (
                <div className="progress-bar-wrap">
                  <div
                    className="progress-bar-fill"
                    style={{ width: `${ytdlpProgress.percent}%` }}
                  />
                </div>
              ) : null}
            </div>
            <div className="btn-row">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={installingYtdlp}
                onClick={handleInstallYtDlp}
              >
                {installingYtdlp ? (
                  <>
                    <Loader2 size={14} className="spin" />
                    {ytdlpProgress ? `${ytdlpProgress.percent}%` : 'Installing…'}
                  </>
                ) : (
                  <>
                    <DownloadCloud size={14} /> Install Automatically
                  </>
                )}
              </button>
              <button
                type="button"
                className="icon-btn"
                title="Dismiss for now (always available in Settings)"
                onClick={() => setDismissedSetupBanner(true)}
              >
                <X size={14} />
              </button>
            </div>
          </div>
        ) : null}

        <div className="view-transition" key={nav}>
          {nav === 'inbox' ? (
            <InboxPage
              pendingRequests={pendingRequests}
              singerFairness={singerFairness}
              isConnected={cloudConnected}
              vdjLiveConnected={vdjLiveConnected}
              autoApproveLibraryHits={Boolean(settings.autoApproveLibraryHits)}
              onToggleAutoApprove={() =>
                handleSaveSettings({ autoApproveLibraryHits: !settings.autoApproveLibraryHits })
              }
              downloadingReqId={downloadingReqId}
              onApprove={handleApprove}
              onDecline={handleDecline}
              onBlockGuest={handleBlockGuest}
              onQuickDownload={handleQuickDownloadFromInbox}
              onOpenSourcing={(req) => setSourcingRequestId(req.id)}
              onAddTestRequest={handleAddTestRequest}
            />
          ) : null}

          {nav === 'queue' ? (
            <QueuePage
              tracks={tracks}
              activeQueue={activeQueue}
              historyRequests={historyRequests}
              blockedGuests={blockedGuests}
              vdjLiveConnected={vdjLiveConnected}
              vdjAutoCallEnabled={settings.vdjAutoCallEnabled !== false}
              vdjQueueTarget={settings.vdjQueueTarget || 'karaoke'}
              vdjQrVisible={vdjQrVisible}
              vdjBannerText={vdjBannerText}
              vdjOverlayTheme={vdjOverlayTheme}
              vdjBannerFont={vdjBannerFont}
              pendingGraceCall={pendingGraceCall}
              onCancelGraceCall={() => {
                cancelPendingGraceCall();
                notify('Cancelled stage alert (safe to swap deck track!).');
              }}
              onChangeVdjQueueTarget={(target) => handleSaveSettings({ vdjQueueTarget: target })}
              onLoadNextFreeDeck={handleLoadNextFreeDeck}
              onSwapTrack={handleSwapTrack}
              onToggleVdjAutoCall={() =>
                handleSaveSettings({ vdjAutoCallEnabled: settings.vdjAutoCallEnabled === false })
              }
              onToggleVdjQr={handleQuickToggleVdjQr}
              onSendVdjBanner={handleSendVdjBanner}
              onToggleVdjVideo={handleToggleVdjVideo}
              onLoadToVdjDeck={handleLoadToVdjDeck}
              onSetStatus={(req, status) => mutateRequest(req, { status }).then(() => {})}
              onNotifyUpNext={handleNotifyUpNext}
              onCallSinger={handleCallSinger}
              onMissedStage={handleMissedStage}
              onBlockGuest={handleBlockGuest}
              onUnblockGuest={handleUnblockGuest}
              onUpdateGuestBan={handleUpdateGuestBan}
              onDelete={handleDeleteRequest}
              onOpenSourcing={(req) => setSourcingRequestId(req.id)}
              onSyncVdjPlaylist={handleSyncVdjPlaylist}
              onSendToVdj={handleSendToVdj}
              onNotify={notify}
            />
          ) : null}

          {nav === 'search' ? (
            <DjSearchPage
              tracks={tracks}
              hasCommandTemplate={Boolean(settings.sourcingCommandTemplate.trim())}
              onDownloadComplete={handleDjSearchDownloadComplete}
              onAddLocalToQueue={handleAddLocalToQueue}
              onNotify={notify}
            />
          ) : null}

          {nav === 'library' ? (
            <LibraryPage
              settings={settings}
              tracks={tracks}
              scannedAt={scannedAt}
              onUpdateFolders={(folders) => handleSaveSettings({ libraryFolders: folders })}
              onScan={handleScan}
              onPublishCloud={handlePublishCloud}
              onExportLocal={handleExportLocal}
              scanning={scanning}
              publishing={publishing}
            />
          ) : null}

          {nav === 'qr' ? (
            <QrPage
              settings={settings}
              gig={gig}
              currentPin={currentPin}
              upNextLabel={upNextLabel}
              isConnected={cloudConnected}
              onSaveSettings={handleSaveSettings}
              onUpdateGigControls={handleUpdateGigControls}
              onResetGig={handleResetGig}
              onNotify={notify}
            />
          ) : null}

          {nav === 'settings' ? (
            <SettingsPage
              settings={settings}
              gig={gig}
              cloudConnected={cloudConnected}
              cloudError={cloudError}
              ytdlpStatus={ytdlpStatus}
              installingYtdlp={installingYtdlp}
              ytdlpProgress={ytdlpProgress}
              appUpdate={appUpdate}
              checkingUpdate={checkingUpdate}
              installingUpdate={installingUpdate}
              updateProgress={updateProgress}
              onCheckForUpdate={handleCheckForUpdate}
              onInstallAppUpdate={handleInstallAppUpdate}
              onInstallYtDlp={handleInstallYtDlp}
              onLaunchSimulator={handleLaunchVdjSimulator}
              onExportThemePack={handleExportThemePack}
              onInstallVdjProSkin={handleInstallVdjProSkin}
              onOpenSetupWizard={() => setShowSetupWizard(true)}
              onSaveSettings={handleSaveSettings}
              onSavePromo={(promo) => handleUpdateGigControls({ promo })}
              onSaveDjAdminKey={handleSaveDjAdminKey}
              onNotify={notify}
            />
          ) : null}
        </div>
      </main>

      <SourcingDrawer
        request={activeSourcingRequest}
        watchedRequestsDir={settings.watchedRequestsDir}
        hasCommandTemplate={Boolean(settings.sourcingCommandTemplate.trim())}
        onClose={() => setSourcingRequestId(null)}
        onAttachLocalFile={handleAttachLocalFile}
        onApprove={handleApprove}
      />

      {showSetupWizard ? (
        <SetupWizardModal
          settings={settings}
          cloudConnected={cloudConnected}
          trackCount={tracks.length}
          onAddFolderAndScan={async () => {
            const folder = await window.karaokeApi.pickFolder();
            if (!folder) return;
            const nextFolders = Array.from(new Set([...settings.libraryFolders, folder]));
            await handleSaveSettings({ libraryFolders: nextFolders });
            const res = await window.karaokeApi.scanLibrary(nextFolders);
            setTracks(res.tracks);
            setScannedAt(res.scannedAt);
            notify(`Scanned ${res.tracks.length.toLocaleString()} karaoke tracks!`);
          }}
          onSavePasskey={async (key) => {
            await handleSaveDjAdminKey(key);
            notify('DJ Passkey saved securely — connecting to Curzaoke cloud…');
          }}
          onTestVdj={async (url) => {
            await handleSaveSettings({ vdjNetworkUrl: url });
            const res = await window.karaokeApi.testVdjConnection(url);
            return `Connected to VirtualDJ (${res.version})!`;
          }}
          onInstallVdjSkin={handleInstallVdjProSkin}
          onComplete={async () => {
            await handleSaveSettings({ setupWizardDone: true });
            setShowSetupWizard(false);
            notify('🎉 All set! Your Curzaoke booth is ready to rock.');
          }}
        />
      ) : null}

      {toast ? (
        <div className="toast">
          <CheckCircle2 size={15} />
          <span>{toast}</span>
        </div>
      ) : null}
    </div>
    </div>
  );
};

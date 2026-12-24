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
import type { AppUpdateInfo, DjSettings, ResolvedRequest, YtDlpStatus } from './types';
import { playNewRequestChime } from './lib/sound';
import { InboxPage, type SingerFairnessInfo } from './pages/InboxPage';
import { QueuePage } from './pages/QueuePage';
import { DjSearchPage } from './pages/DjSearchPage';
import { LibraryPage } from './pages/LibraryPage';
import { QrPage } from './pages/QrPage';
import { SettingsPage } from './pages/SettingsPage';
import { SourcingDrawer } from './components/SourcingDrawer';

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
  const [isMaximized, setIsMaximized] = useState(false);
  const prevVdjDeckPathsRef = useRef<{ 1: string; 2: string } | null>(null);
  const autoCalledIdsRef = useRef<Set<string>>(new Set());
  const activeQueueRef = useRef<ResolvedRequest[]>([]);

  const knownPendingIds = useRef<Set<string>>(new Set());
  const knownOnMyWaySigs = useRef<Set<string>>(new Set());
  const firstPollCompleted = useRef(false);
  const activeSearchIds = useRef<Set<string>>(new Set());
  const activeSnippetIds = useRef<Set<string>>(new Set());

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

  const activeQueue = useMemo(() => {
    const playing = resolvedRequests.filter((r) => r.status === 'playing');
    const approved = resolvedRequests.filter((r) => r.status === 'approved');
    return [...playing, ...approved];
  }, [resolvedRequests]);

  const historyRequests = useMemo(
    () =>
      resolvedRequests
        .filter((r) => r.status === 'done' || r.status === 'declined')
        .sort((a, b) => b.updatedAt - a.updatedAt),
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
        singerName: req.singerName,
        artist: req.artist,
        songTitle: req.songTitle,
        filePath: req.localFilePath,
      });
      notify(`🎤 Sent "${req.songTitle}" (${req.singerName}) straight to VirtualDJ Karaoke Queue!`);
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

  const handleApprove = async (req: ResolvedRequest) => {
    await mutateRequest(req, { status: 'approved', djNote: '' });
    notify(`Approved "${req.songTitle}" for ${req.singerName}.`);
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
    notify('Local track linked & ready to drag into Virtual DJ!');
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
      const deckLetter = deck === 1 ? 'A' : 'B';
      if (settings?.vdjAutoCallEnabled !== false && req.status === 'approved') {
        autoCalledIdsRef.current.add(req.id);
        await handleCallSinger(req).catch(() => {});
        const nextUp = activeQueue.find(
          (r) =>
            r.status === 'approved' &&
            r.id !== req.id &&
            !autoCalledIdsRef.current.has(r.id) &&
            !r.djNote?.startsWith('UP_NEXT::')
        );
        if (nextUp) {
          await handleNotifyUpNext(nextUp).catch(() => {});
        }
        notify(`💿 Loaded "${req.songTitle}" on Deck ${deckLetter} & buzzed ${req.singerName}!`);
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

  const handleQuickToggleVdjQr = async () => {
    if (!settings) return;
    try {
      const nextEnabled = !vdjQrVisible;
      if (!nextEnabled) {
        await window.karaokeApi.setVdjQrLogo({ enabled: false });
        setVdjQrVisible(false);
        notify('📱 QR Code hidden on VirtualDJ Video Screen.');
        return;
      }
      const baseGuestUrl = (settings.guestPublicUrl || settings.cloudAppUrl)
        .trim()
        .replace(/\/+$/, '');
      const params = new URLSearchParams();
      if (settings.gigId && settings.gigId !== 'main') params.set('gig', settings.gigId);
      if (settings.includePinInQr && gig?.pinRequired && currentPin) params.set('pin', currentPin);
      const qs = params.toString();
      const targetUrl = qs ? `${baseGuestUrl}?${qs}` : baseGuestUrl;
      const qrDataUrl = await QRCode.toDataURL(targetUrl, {
        width: 480,
        margin: 2,
        color: { dark: '#050814', light: '#ffffff' },
      });
      await window.karaokeApi.setVdjQrLogo({
        enabled: true,
        djName: settings.djName,
        guestUrlDisplay: baseGuestUrl,
        qrDataUrl,
        pin: currentPin,
        pinRequired: Boolean(gig?.pinRequired),
        upNext: upNextLabel,
      });
      setVdjQrVisible(true);
      notify('📱 Curzaoke QR Code turned ON in VirtualDJ Video Screen!');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not toggle VirtualDJ QR overlay.');
    }
  };

  // Keep activeQueueRef fresh for the VirtualDJ Deck Watcher without restarting its interval
  useEffect(() => {
    activeQueueRef.current = activeQueue;
  }, [activeQueue]);

  // Hands-Free VirtualDJ Deck Watcher:
  // When the DJ double-clicks / loads a singer's track onto Deck 1 or Deck 2 in VirtualDJ,
  // Curzaoke automatically sends "It's Your Turn!" to that singer, "Up Next!" to the next singer,
  // and marks the previous playing song Done!
  useEffect(() => {
    if (!settings?.vdjNetworkUrl?.trim()) {
      setVdjLiveConnected(false);
      prevVdjDeckPathsRef.current = null;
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

    let cancelled = false;

    const pollVdjDecks = async () => {
      try {
        const state = await window.karaokeApi.getVdjDecksState();
        if (cancelled) return;
        setVdjLiveConnected(state.connected);
        if (!state.connected) {
          prevVdjDeckPathsRef.current = null;
          return;
        }

        const d1 = state.decks[0];
        const d2 = state.decks[1];
        const curr = { 1: normPath(d1.filePath), 2: normPath(d2.filePath) };

        // First poll after connect: seed current decks so we never fire false notifications on startup
        if (!prevVdjDeckPathsRef.current) {
          prevVdjDeckPathsRef.current = curr;
          return;
        }

        const prev = prevVdjDeckPathsRef.current;
        prevVdjDeckPathsRef.current = curr;

        if (settings.vdjAutoCallEnabled === false) return;

        const changedDecks: Array<{ deck: 1 | 2; filePath: string; singer: string; title: string }> = [];
        if (curr[1] && curr[1] !== prev[1]) changedDecks.push(d1);
        if (curr[2] && curr[2] !== prev[2]) changedDecks.push(d2);

        if (changedDecks.length === 0) return;

        const queueSnapshot = activeQueueRef.current;

        for (const deckInfo of changedDecks) {
          const deckNormTitle = normalizeForSearch(deckInfo.title || '');
          const candidates = queueSnapshot.filter((r) => {
            if (r.status !== 'approved' || autoCalledIdsRef.current.has(r.id)) return false;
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
          if (candidates.length === 0) continue;

          // If two singers queued the same song, prefer the one whose name matches VirtualDJ's singer tag
          const vdjSingerLower = deckInfo.singer.trim().toLowerCase();
          const matchedReq =
            (vdjSingerLower &&
              candidates.find((c) => c.singerName.trim().toLowerCase() === vdjSingerLower)) ||
            candidates[0];

          autoCalledIdsRef.current.add(matchedReq.id);

          // 1. Automatically mark any previous "Now Singing" track as Done if it's no longer on Deck 1 or 2
          const prevPlaying = queueSnapshot.filter(
            (r) =>
              r.status === 'playing' &&
              r.id !== matchedReq.id &&
              (!r.localFilePath ||
                (!pathsMatch(r.localFilePath, d1.filePath) &&
                  !pathsMatch(r.localFilePath, d2.filePath)))
          );
          for (const doneReq of prevPlaying) {
            await mutateRequest(doneReq, { status: 'done' }).catch(() => {});
          }

          // 2. Automatically call the newly loaded singer to the stage!
          await handleCallSinger(matchedReq).catch(() => {});
          notify(
            `🎧 VDJ Deck ${deckInfo.deck} loaded → Auto-called ${matchedReq.singerName} to the stage!`
          );

          // 3. Automatically send "Up Next!" heads-up to the next approved singer waiting behind them
          const nextUp = queueSnapshot.find(
            (r) =>
              r.status === 'approved' &&
              r.id !== matchedReq.id &&
              !autoCalledIdsRef.current.has(r.id) &&
              !r.djNote?.startsWith('UP_NEXT::')
          );
          if (nextUp) {
            await handleNotifyUpNext(nextUp).catch(() => {});
          }
        }
      } catch {
        if (!cancelled) setVdjLiveConnected(false);
      }
    };

    pollVdjDecks();
    const iv = window.setInterval(pollVdjDecks, 2500);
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
            <span style={{ opacity: 0.55, fontSize: '0.72em', fontWeight: 600 }}>v1.1.0</span>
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
              activeQueue={activeQueue}
              historyRequests={historyRequests}
              blockedGuests={blockedGuests}
              vdjLiveConnected={vdjLiveConnected}
              vdjAutoCallEnabled={settings.vdjAutoCallEnabled !== false}
              vdjQrVisible={vdjQrVisible}
              onToggleVdjAutoCall={() =>
                handleSaveSettings({ vdjAutoCallEnabled: settings.vdjAutoCallEnabled === false })
              }
              onToggleVdjQr={handleQuickToggleVdjQr}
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

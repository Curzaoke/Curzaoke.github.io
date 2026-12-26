import {
  decodeCatalog,
  type DecodedCatalog,
  type DuetPreference,
  type GigPublicDoc,
  type SongRequestDoc,
  type YouTubeSearchResult,
} from '@karaoke-desk/shared';

const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() || '').replace(
  /\/+$/,
  ''
);

export function getApiBaseUrl(): string {
  return API_BASE;
}

export function getGigIdFromUrl(): string {
  const params = new URLSearchParams(window.location.search);
  const fromQuery = params.get('gig')?.trim();
  if (fromQuery && /^[a-zA-Z0-9_-]{1,40}$/.test(fromQuery)) {
    return fromQuery;
  }
  return (import.meta.env.VITE_DEFAULT_GIG_ID as string | undefined)?.trim() || 'main';
}

export function getOrCreateGuestUid(): string {
  // Seamless browser -> installed PWA handoff: import ?uid=...&name=... once if provided
  try {
    const url = new URL(window.location.href);
    const handoffUid = url.searchParams.get('uid')?.trim();
    const handoffName = url.searchParams.get('name')?.trim();
    let dirty = false;
    if (handoffUid && /^[a-zA-Z0-9_-]{8,128}$/.test(handoffUid)) {
      localStorage.setItem('kd_guest_uid', handoffUid);
      url.searchParams.delete('uid');
      dirty = true;
    }
    if (handoffName && handoffName.length >= 2) {
      localStorage.setItem('kd_singer_name', handoffName.slice(0, 60));
      url.searchParams.delete('name');
      dirty = true;
    }
    if (dirty) {
      window.history.replaceState({}, '', url.toString());
    }
  } catch {
    // ignore
  }

  const existing = localStorage.getItem('kd_guest_uid');
  if (existing && existing.length >= 8) return existing;
  const fresh =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `guest_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  localStorage.setItem('kd_guest_uid', fresh);
  return fresh;
}

function apiUrl(path: string, gigId: string, extraParams?: Record<string, string>): string {
  const params = new URLSearchParams({ gig: gigId, ...extraParams });
  return `${API_BASE}${path}?${params.toString()}`;
}

export async function fetchCatalog(gigId: string): Promise<DecodedCatalog> {
  // Prefer the live DJ-published KV catalog from the Cloudflare Worker
  try {
    const liveRes = await fetch(apiUrl('/api/catalog', gigId, { v: String(Date.now()) }));
    if (liveRes.ok) {
      const raw = await liveRes.json();
      return decodeCatalog(raw);
    }
  } catch {
    // fall through to bundled static demo catalog
  }

  const fallbackRes = await fetch(`./catalog.json?v=${Date.now()}`);
  if (!fallbackRes.ok) {
    throw new Error(`Could not load songbook (HTTP ${fallbackRes.status})`);
  }
  return decodeCatalog(await fallbackRes.json());
}

export async function fetchGigStatus(gigId: string): Promise<GigPublicDoc> {
  const res = await fetch(apiUrl('/api/gig', gigId));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as { gig: GigPublicDoc };
  return data.gig;
}

export async function verifyGigPin(gigId: string, pin: string): Promise<boolean> {
  const res = await fetch(apiUrl('/api/gig/verify-pin', gigId), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin: pin.trim() }),
  });
  const data = (await res.json().catch(() => ({}))) as { valid?: boolean };
  return Boolean(res.ok && data.valid);
}

export async function fetchMyRequests(
  gigId: string,
  guestUid: string
): Promise<SongRequestDoc[]> {
  const res = await fetch(apiUrl('/api/requests', gigId), {
    headers: { 'X-Guest-Uid': guestUid },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as { requests: SongRequestDoc[] };
  return data.requests ?? [];
}

export interface SubmitRequestInput {
  guestUid: string;
  singerName: string;
  songTitle: string;
  artist: string;
  trackId: string | null;
  brand: string;
  inLibrary: boolean;
  youtubeUrl: string;
  youtubeTitle: string;
  notes: string;
  pin: string;
  seekingDuet?: boolean;
  duetPreference?: DuetPreference;
}

export async function submitSongRequest(
  gigId: string,
  input: SubmitRequestInput
): Promise<SongRequestDoc> {
  const res = await fetch(apiUrl('/api/requests', gigId), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Guest-Uid': input.guestUid,
    },
    body: JSON.stringify(input),
  });

  const data = (await res.json().catch(() => ({}))) as {
    request?: SongRequestDoc;
    error?: string;
  };
  if (!res.ok || !data.request) {
    throw new Error(data.error || `Could not submit request (HTTP ${res.status})`);
  }
  return data.request;
}

export type GuestStageReply = 'on_my_way' | 'need_minute' | 'skip';

export async function sendOnMyWayAck(
  gigId: string,
  requestId: string,
  guestUid: string,
  reply: GuestStageReply = 'on_my_way'
): Promise<SongRequestDoc | null> {
  const res = await fetch(
    apiUrl(`/api/requests/${encodeURIComponent(requestId)}/on-my-way`, gigId),
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Guest-Uid': guestUid,
      },
      body: JSON.stringify({ reply }),
    }
  );
  if (!res.ok) return null;
  const data = (await res.json().catch(() => ({}))) as { request?: SongRequestDoc };
  return data.request ?? null;
}

export async function claimDuetPartner(
  gigId: string,
  requestId: string,
  guestUid: string,
  partnerName: string
): Promise<{ ok: boolean; combinedSinger?: string }> {
  const res = await fetch(
    apiUrl(`/api/requests/${encodeURIComponent(requestId)}/claim-duet`, gigId),
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Guest-Uid': guestUid,
      },
      body: JSON.stringify({ partnerName }),
    }
  );
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    combinedSinger?: string;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Could not join duet.');
  }
  return { ok: true, combinedSinger: data.combinedSinger };
}

export async function cancelPendingRequest(
  gigId: string,
  requestId: string,
  guestUid: string
): Promise<void> {
  const res = await fetch(apiUrl(`/api/requests/${encodeURIComponent(requestId)}`, gigId), {
    method: 'DELETE',
    headers: { 'X-Guest-Uid': guestUid },
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || 'Could not cancel request.');
  }
}

export interface AudioPreviewResult {
  previewUrl: string | null;
  trackName?: string;
  artistName?: string;
  artworkUrl?: string;
}

export async function fetchAdFreePreview(
  gigId: string,
  query: string,
  artist?: string,
  title?: string
): Promise<AudioPreviewResult> {
  const params: Record<string, string> = { q: query.trim() };
  if (artist?.trim()) params.artist = artist.trim();
  if (title?.trim()) params.title = title.trim();
  const res = await fetch(apiUrl('/api/preview', gigId, params));
  if (!res.ok) return { previewUrl: null };
  return (await res.json()) as AudioPreviewResult;
}

export interface KaraokeSnippetResult {
  streamUrl: string;
  isTrimmed: boolean;
}

function resolveApiUrl(pathOrUrl: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  return `${API_BASE}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`;
}

/**
 * TubeChop-style 20-second Ad-Free Karaoke Video Snippet!
 * 1. Requests the videoId snippet from the Cloudflare Worker.
 * 2. If already cached in Cloudflare KV, returns instantaneously (0ms wait).
 * 3. Otherwise the DJ's laptop prepares & uploads the clean MP4 clip in ~3–6s.
 */
export async function requestKaraokeSnippet(
  gigId: string,
  videoId: string,
  timeoutMs = 35_000
): Promise<KaraokeSnippetResult> {
  const reqRes = await fetch(apiUrl('/api/snippets/request', gigId), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ videoId }),
  });
  const reqData = (await reqRes.json().catch(() => ({}))) as {
    status?: string;
    streamUrl?: string;
    isTrimmed?: boolean;
    error?: string;
  };
  if (!reqRes.ok) {
    throw new Error(reqData.error || 'Could not request karaoke video clip.');
  }
  if (reqData.status === 'ready' && reqData.streamUrl) {
    return {
      streamUrl: resolveApiUrl(reqData.streamUrl),
      isTrimmed: Boolean(reqData.isTrimmed),
    };
  }

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise((r) => window.setTimeout(r, 350));
    const statusRes = await fetch(
      apiUrl(`/api/snippets/status/${encodeURIComponent(videoId)}`, gigId)
    );
    if (!statusRes.ok) continue;
    const statusData = (await statusRes.json().catch(() => ({}))) as {
      status?: string;
      streamUrl?: string;
      isTrimmed?: boolean;
      error?: string;
    };
    if (statusData.status === 'ready' && statusData.streamUrl) {
      return {
        streamUrl: resolveApiUrl(statusData.streamUrl),
        isTrimmed: Boolean(statusData.isTrimmed),
      };
    }
    if (statusData.status === 'error') {
      throw new Error(statusData.error || 'Could not prepare karaoke video clip.');
    }
  }

  throw new Error(
    'DJ booth laptop is currently offline or busy — tap the YouTube icon or tap Request to send it straight to the DJ!'
  );
}

/**
 * Primary 24/7 YouTube Karaoke search directly via Cloudflare Worker,
 * with automatic fallback to the DJ's running laptop relay if ever needed.
 */
export async function fetchLockedStageName(
  gigId: string,
  guestUid: string
): Promise<string | null> {
  const res = await fetch(apiUrl('/api/profile', gigId), {
    headers: { 'X-Guest-Uid': guestUid },
  });
  if (!res.ok) return null;
  const data = (await res.json().catch(() => ({}))) as { lockedName?: string | null };
  return data.lockedName ?? null;
}

export async function lockStageName(
  gigId: string,
  guestUid: string,
  singerName: string
): Promise<string> {
  const res = await fetch(apiUrl('/api/profile', gigId), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Guest-Uid': guestUid,
    },
    body: JSON.stringify({ singerName: singerName.trim() }),
  });
  const data = (await res.json().catch(() => ({}))) as { lockedName?: string; error?: string };
  if (!res.ok || !data.lockedName) {
    throw new Error(data.error || 'Could not save stage name.');
  }
  return data.lockedName;
}

export async function fetchVapidPublicKey(gigId: string): Promise<string> {
  const res = await fetch(apiUrl('/api/push/vapid-key', gigId));
  if (!res.ok) return '';
  const data = (await res.json().catch(() => ({}))) as { publicKey?: string };
  return data.publicKey || '';
}

export async function subscribeWebPush(
  gigId: string,
  guestUid: string,
  subscription: PushSubscriptionJSON
): Promise<void> {
  const res = await fetch(apiUrl('/api/push/subscribe', gigId), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Guest-Uid': guestUid,
    },
    body: JSON.stringify(subscription),
  });
  if (!res.ok) {
    throw new Error('Could not register push alerts.');
  }
}

export async function unsubscribeWebPush(gigId: string, guestUid: string): Promise<void> {
  await fetch(apiUrl('/api/push/subscribe', gigId), {
    method: 'DELETE',
    headers: { 'X-Guest-Uid': guestUid },
  }).catch(() => {});
}

export async function sendTestWebPush(
  gigId: string,
  guestUid: string
): Promise<{ ok: boolean; pushResult?: { sent: number; failed: number; lastStatus: number } }> {
  const res = await fetch(apiUrl('/api/push/test', gigId), {
    method: 'POST',
    headers: { 'X-Guest-Uid': guestUid },
  });
  return (await res.json().catch(() => ({ ok: false }))) as {
    ok: boolean;
    pushResult?: { sent: number; failed: number; lastStatus: number };
  };
}

export async function searchYouTubeKaraokeHybrid(
  gigId: string,
  guestUid: string,
  query: string,
  relayOnline: boolean
): Promise<YouTubeSearchResult[]> {
  // 1. Try fast 24/7 Cloudflare Edge search first (never disconnects!)
  try {
    const directRes = await fetch(apiUrl('/api/youtube/search', gigId, { q: query.trim() }));
    if (directRes.ok) {
      const data = (await directRes.json()) as { results?: YouTubeSearchResult[] };
      if (Array.isArray(data.results) && data.results.length > 0) {
        return data.results;
      }
    } else if (directRes.status === 400) {
      const errData = (await directRes.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error || 'Search blocked.');
    }
  } catch (err) {
    if (err instanceof Error && err.message.toLowerCase().includes('blocked')) {
      throw err;
    }
  }

  // 2. Fallback to DJ laptop relay if online
  if (relayOnline) {
    return searchYouTubeViaRelay(gigId, guestUid, query);
  }
  return [];
}

export async function searchYouTubeViaRelay(
  gigId: string,
  guestUid: string,
  query: string,
  timeoutMs = 13_000
): Promise<YouTubeSearchResult[]> {
  const createRes = await fetch(apiUrl('/api/searches', gigId), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Guest-Uid': guestUid,
    },
    body: JSON.stringify({ guestUid, query: query.trim() }),
  });

  const created = (await createRes.json().catch(() => ({}))) as {
    id?: string;
    error?: string;
  };
  if (!createRes.ok || !created.id) {
    throw new Error(created.error || 'Live YouTube search is currently unavailable.');
  }

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise((r) => window.setTimeout(r, 650));
    const pollRes = await fetch(apiUrl(`/api/searches/${encodeURIComponent(created.id)}`, gigId), {
      headers: { 'X-Guest-Uid': guestUid },
    });
    if (!pollRes.ok) continue;
    const pollData = (await pollRes.json()) as {
      status: string;
      results?: YouTubeSearchResult[];
      error?: string;
    };
    if (pollData.status === 'done') {
      return pollData.results ?? [];
    }
    if (pollData.status === 'error') {
      throw new Error(pollData.error || 'Search failed.');
    }
  }

  throw new Error('DJ search relay timed out. You can still submit the song manually below!');
}

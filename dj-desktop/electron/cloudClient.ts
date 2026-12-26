import { net } from 'electron';
import type {
  BlockedGuestDoc,
  CompactCatalogFile,
  GigClosedPromo,
  GigPublicDoc,
  SongRequestDoc,
  YouTubeSearchResult,
} from '@karaoke-desk/shared';
import { loadDjAdminKey, loadSettings } from './store';

export interface DjHostCommand {
  id: string;
  action: string;
  requestId?: string;
  text?: string;
  createdAt: number;
}

export interface BoothPollResponse {
  gig: GigPublicDoc;
  pin: string;
  requests: Array<SongRequestDoc & { id: string }>;
  blockedGuests?: BlockedGuestDoc[];
  pendingSearches: Array<{ id: string; query: string; createdAt: number }>;
  pendingSnippets: Array<{ videoId: string; createdAt: number }>;
  pendingHostCommands?: DjHostCommand[];
}

function getCloudConfig(): { baseUrl: string; gigId: string; adminKey: string } {
  const settings = loadSettings();
  const baseUrl = settings.cloudAppUrl.trim().replace(/\/+$/, '');
  const gigId = settings.gigId.trim() || 'main';
  const adminKey = loadDjAdminKey().trim();
  if (!baseUrl) {
    throw new Error('Set your Cloudflare App URL in Settings first.');
  }
  if (!adminKey) {
    throw new Error('Enter your DJ Passkey in Settings first.');
  }
  return { baseUrl, gigId, adminKey };
}

function buildUrl(baseUrl: string, path: string, gigId: string): string {
  const sep = path.includes('?') ? '&' : '?';
  return `${baseUrl}${path}${sep}gig=${encodeURIComponent(gigId)}`;
}

async function cloudRequest<T>(
  path: string,
  init: { method?: string; body?: string; contentType?: string } = {}
): Promise<T> {
  const { baseUrl, gigId, adminKey } = getCloudConfig();
  const res = await net.fetch(buildUrl(baseUrl, path, gigId), {
    method: init.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${adminKey}`,
      ...(init.body ? { 'Content-Type': init.contentType ?? 'application/json' } : {}),
    },
    ...(init.body ? { body: init.body } : {}),
  });

  const text = await res.text();
  let parsed: unknown = {};
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { error: text };
  }

  if (!res.ok) {
    const errMsg =
      typeof (parsed as { error?: unknown }).error === 'string'
        ? (parsed as { error: string }).error
        : `HTTP ${res.status}`;
    throw new Error(errMsg);
  }

  return parsed as T;
}

export async function pollCloudBooth(): Promise<BoothPollResponse> {
  return cloudRequest<BoothPollResponse>('/api/dj/poll');
}

export async function publishCatalogToCloud(catalog: CompactCatalogFile): Promise<{
  ok: boolean;
  totalTracks: number;
  bytes: number;
  updatedAt: string;
}> {
  return cloudRequest('/api/catalog', {
    method: 'PUT',
    body: JSON.stringify(catalog),
  });
}

export async function updateCloudGig(updates: {
  djName?: string;
  venueName?: string;
  acceptingRequests?: boolean;
  pinRequired?: boolean;
  pin?: string;
  relayOnline?: boolean;
  lastCallMinutes?: number | null;
  lastCallMessage?: string;
  promo?: Partial<GigClosedPromo>;
}): Promise<{ gig: GigPublicDoc; pin: string; pushResult?: PushDispatchResult | null }> {
  return cloudRequest('/api/gig', {
    method: 'PUT',
    body: JSON.stringify(updates),
  });
}

export interface PushDispatchResult {
  subscriptions: number;
  sent: number;
  failed: number;
  lastStatus: number;
}

export async function updateCloudRequest(
  requestId: string,
  updates: Partial<
    Pick<
      SongRequestDoc,
      'status' | 'djNote' | 'youtubeUrl' | 'youtubeTitle' | 'inLibrary' | 'trackId'
    >
  >
): Promise<{ request: SongRequestDoc & { id: string }; pushResult?: PushDispatchResult | null }> {
  return cloudRequest(`/api/requests/${encodeURIComponent(requestId)}`, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });
}

export async function deleteCloudRequest(requestId: string): Promise<{ ok: boolean }> {
  return cloudRequest(`/api/requests/${encodeURIComponent(requestId)}`, {
    method: 'DELETE',
  });
}

export async function completeCloudSearch(
  searchId: string,
  payload: { status: 'done' | 'error'; results?: YouTubeSearchResult[]; error?: string }
): Promise<{ ok: boolean }> {
  return cloudRequest(`/api/searches/${encodeURIComponent(searchId)}/complete`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function blockGuestByRequest(
  requestId: string,
  options?: { permanent?: boolean; reason?: string }
): Promise<{ ok: boolean; blockedGuest?: BlockedGuestDoc }> {
  return cloudRequest('/api/guests/block', {
    method: 'POST',
    body: JSON.stringify({
      requestId,
      permanent: Boolean(options?.permanent),
      reason: options?.reason ?? '',
    }),
  });
}

export async function unblockGuestById(blockId: string): Promise<{ ok: boolean }> {
  return cloudRequest('/api/guests/unblock', {
    method: 'POST',
    body: JSON.stringify({ blockId }),
  });
}

export async function updateGuestBanStatus(
  blockId: string,
  updates: { active?: boolean; permanent?: boolean; reason?: string }
): Promise<{ ok: boolean; blockedGuest?: BlockedGuestDoc | null }> {
  return cloudRequest('/api/guests/ban-status', {
    method: 'POST',
    body: JSON.stringify({ blockId, ...updates }),
  });
}

export async function uploadSnippetToCloud(
  videoId: string,
  buffer: Buffer,
  isTrimmed: boolean
): Promise<{ ok: boolean; bytes: number }> {
  const { baseUrl, gigId, adminKey } = getCloudConfig();
  const res = await net.fetch(
    buildUrl(baseUrl, `/api/snippets/${encodeURIComponent(videoId)}`, gigId),
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${adminKey}`,
        'Content-Type': 'video/mp4',
        'X-Clip-Trimmed': isTrimmed ? '1' : '0',
      },
      body: new Uint8Array(buffer),
    }
  );
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Snippet upload failed (${res.status}): ${txt.slice(0, 120)}`);
  }
  return (await res.json()) as { ok: boolean; bytes: number };
}

export async function reportSnippetError(videoId: string, error: string): Promise<void> {
  await cloudRequest(`/api/snippets/${encodeURIComponent(videoId)}/error`, {
    method: 'POST',
    body: JSON.stringify({ error }),
  });
}

export async function resetCloudGig(options?: { closeRequests?: boolean }): Promise<{
  ok: boolean;
  clearedRequests: number;
  gig: GigPublicDoc;
  pin: string;
}> {
  return cloudRequest('/api/gig/reset', {
    method: 'POST',
    body: JSON.stringify({ closeRequests: Boolean(options?.closeRequests) }),
  });
}

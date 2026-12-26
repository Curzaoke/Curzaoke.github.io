import {
  moderateGuestSubmission,
  moderateSearchQuery,
  normalizeForSearch,
  type BlockedGuestDoc,
  type DuetPreference,
  type GigClosedPromo,
  type GigPublicDoc,
  type OpenDuetCall,
  type RequestStatus,
  type SongRequestDoc,
  type YouTubeSearchResult,
} from '@karaoke-desk/shared';
import { sendWebPushNotification, type WebPushPayload } from './webPush';

interface WorkerEnv {
  DB: D1Database;
  CATALOG_KV: KVNamespace;
  DJ_ADMIN_KEY: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_JWK?: string;
}

const DEFAULT_VAPID_PUBLIC_KEY =
  'BB7Hj3Z2rVjzceCorsU8V8aOgxal0880rGaUhSBUV6utNDQPJsT1NUtPZrtUda38GtwpwaZh_J-fA-54Udb1cXo';

const EDGE_ANDROID_VER = '20.10.38';
const EDGE_ANDROID_UA = `com.google.android.youtube/${EDGE_ANDROID_VER} (Linux; U; Android 11) gzip`;

async function tryEdgeDirectKaraokeAudio(videoId: string): Promise<ArrayBuffer | null> {
  try {
    const res = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': EDGE_ANDROID_UA,
        'X-YouTube-Client-Name': '3',
        'X-YouTube-Client-Version': EDGE_ANDROID_VER,
      },
      body: JSON.stringify({
        videoId,
        contentCheckOk: true,
        racyCheckOk: true,
        context: {
          client: {
            clientName: 'ANDROID',
            clientVersion: EDGE_ANDROID_VER,
            androidSdkVersion: 30,
            hl: 'en',
            gl: 'GB',
          },
        },
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      playabilityStatus?: { status?: string };
      streamingData?: {
        adaptiveFormats?: Array<{ itag?: number; url?: string; mimeType?: string }>;
        formats?: Array<{ itag?: number; url?: string }>;
      };
    };
    if (data.playabilityStatus?.status !== 'OK') return null;
    const af = data.streamingData?.adaptiveFormats ?? [];
    const picked =
      af.find((f) => f.itag === 139 && f.url) ??
      af.find((f) => f.itag === 140 && f.url) ??
      af.find((f) => f.mimeType?.startsWith('audio/mp4') && f.url) ??
      (data.streamingData?.formats ?? []).find((f) => f.itag === 18 && f.url);
    if (!picked?.url) return null;

    // Crucial: YouTube Android itag 139 requires an explicit HTTP Range header (otherwise returns 403!)
    const audioRes = await fetch(picked.url, {
      headers: {
        'User-Agent': EDGE_ANDROID_UA,
        Range: 'bytes=0-360447',
      },
    });
    if (!audioRes.ok) return null;
    const ab = await audioRes.arrayBuffer();
    if (ab.byteLength < 15_000 || ab.byteLength > 10 * 1024 * 1024) return null;
    return ab;
  } catch {
    return null;
  }
}

interface PushDispatchSummary {
  subscriptions: number;
  sent: number;
  failed: number;
  lastStatus: number;
  errorDetail?: string;
}

async function notifyGuestWebPush(
  env: WorkerEnv,
  gigId: string,
  guestUid: string,
  payload: WebPushPayload
): Promise<PushDispatchSummary> {
  const pubKey = env.VAPID_PUBLIC_KEY || DEFAULT_VAPID_PUBLIC_KEY;
  const privJwk = env.VAPID_PRIVATE_JWK || '';
  if (!pubKey || !privJwk || !guestUid) {
    return { subscriptions: 0, sent: 0, failed: 0, lastStatus: 0 };
  }

  try {
    const subs = await env.DB.prepare(
      `SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE gig_id = ? AND guest_uid = ? LIMIT 10`
    )
      .bind(gigId, guestUid)
      .all<{ id: string; endpoint: string; p256dh: string; auth: string }>();

    const rows = subs.results ?? [];
    let sent = 0;
    let failed = 0;
    let lastStatus = 0;
    let errorDetail: string | undefined;

    for (const sub of rows) {
      const res = await sendWebPushNotification(sub, payload, pubKey, privJwk);
      lastStatus = res.status;
      if (res.ok) {
        sent += 1;
      } else {
        failed += 1;
        errorDetail = res.errorDetail;
        if (res.gone) {
          await env.DB.prepare(`DELETE FROM push_subscriptions WHERE id = ?`).bind(sub.id).run();
        }
      }
    }
    return { subscriptions: rows.length, sent, failed, lastStatus, errorDetail };
  } catch (err) {
    return {
      subscriptions: 0,
      sent: 0,
      failed: 1,
      lastStatus: 0,
      errorDetail: err instanceof Error ? err.message : 'Push error',
    };
  }
}

async function broadcastRoomWebPush(
  env: WorkerEnv,
  gigId: string,
  payload: WebPushPayload,
  excludeGuestUid?: string
): Promise<PushDispatchSummary> {
  const pubKey = env.VAPID_PUBLIC_KEY || DEFAULT_VAPID_PUBLIC_KEY;
  const privJwk = env.VAPID_PRIVATE_JWK || '';
  if (!pubKey || !privJwk) {
    return { subscriptions: 0, sent: 0, failed: 0, lastStatus: 0 };
  }

  try {
    const subs = excludeGuestUid
      ? await env.DB.prepare(
          `SELECT id, endpoint, p256dh, auth FROM push_subscriptions
           WHERE gig_id = ? AND guest_uid != ? ORDER BY created_at DESC LIMIT 60`
        )
          .bind(gigId, excludeGuestUid)
          .all<{ id: string; endpoint: string; p256dh: string; auth: string }>()
      : await env.DB.prepare(
          `SELECT id, endpoint, p256dh, auth FROM push_subscriptions
           WHERE gig_id = ? ORDER BY created_at DESC LIMIT 60`
        )
          .bind(gigId)
          .all<{ id: string; endpoint: string; p256dh: string; auth: string }>();

    const rows = subs.results ?? [];
    let sent = 0;
    let failed = 0;
    let lastStatus = 0;
    let errorDetail: string | undefined;

    await Promise.all(
      rows.map(async (sub) => {
        const res = await sendWebPushNotification(sub, payload, pubKey, privJwk);
        lastStatus = res.status;
        if (res.ok) {
          sent += 1;
        } else {
          failed += 1;
          errorDetail = res.errorDetail;
          if (res.gone) {
            await env.DB.prepare(`DELETE FROM push_subscriptions WHERE id = ?`).bind(sub.id).run();
          }
        }
      })
    );
    return { subscriptions: rows.length, sent, failed, lastStatus, errorDetail };
  } catch (err) {
    return {
      subscriptions: 0,
      sent: 0,
      failed: 1,
      lastStatus: 0,
      errorDetail: err instanceof Error ? err.message : 'Broadcast error',
    };
  }
}

interface GigRow {
  gig_id: string;
  dj_name: string;
  venue_name: string;
  accepting_requests: number;
  pin_required: number;
  pin: string;
  relay_online: number;
  relay_last_seen: number;
  catalog_updated_at: string;
  last_call_ends_at?: number;
  last_call_message?: string;
  promo_enabled?: number;
  promo_next_when?: string;
  promo_message?: string;
  promo_facebook_url?: string;
  promo_instagram_url?: string;
  promo_tiktok_url?: string;
  promo_booking_url?: string;
  updated_at: number;
}

interface RequestRow {
  id: string;
  gig_id: string;
  guest_uid: string;
  ip_hash?: string;
  singer_name: string;
  song_title: string;
  artist: string;
  track_id: string | null;
  brand: string;
  in_library: number;
  youtube_url: string;
  youtube_title: string;
  notes: string;
  status: string;
  dj_note: string;
  seeking_duet?: number;
  duet_preference?: string;
  duet_partner_name?: string;
  duet_partner_uid?: string;
  created_at: number;
  updated_at: number;
}

interface SearchRow {
  id: string;
  gig_id: string;
  guest_uid: string;
  query: string;
  status: string;
  results_json: string;
  error: string;
  created_at: number;
  updated_at: number;
}

interface SnippetRow {
  video_id: string;
  gig_id: string;
  status: string;
  is_trimmed: number;
  error: string;
  created_at: number;
  updated_at: number;
}

interface BlockedGuestRow {
  id: string;
  gig_id: string;
  guest_uid: string;
  ip_hash: string;
  label: string;
  reason?: string;
  permanent?: number;
  active?: number;
  created_at: number;
  unblocked_at?: number | null;
}

const TONIGHT_BAN_MS = 14 * 60 * 60 * 1000; // Tonight-only bans auto-expire after 14 hours

function toBlockedGuestDoc(row: BlockedGuestRow, now = Date.now()): BlockedGuestDoc {
  const permanent = Number(row.permanent ?? 0) === 1;
  const rawActive = row.active === undefined ? true : Number(row.active) === 1;
  const expired = !permanent && rawActive && now - row.created_at >= TONIGHT_BAN_MS;
  return {
    id: row.id,
    guestUid: row.guest_uid,
    label: row.label || 'Guest Device',
    reason: row.reason || '',
    permanent,
    active: rawActive && !expired,
    createdAt: row.created_at,
    unblockedAt: row.unblocked_at ?? null,
    expired,
  };
}

const VALID_STATUSES = new Set<RequestStatus>([
  'pending',
  'approved',
  'playing',
  'done',
  'declined',
]);

const RELAY_TTL_MS = 90_000;
const MAX_CATALOG_BYTES = 20 * 1024 * 1024; // 20 MiB
const MAX_SNIPPET_BYTES = 18 * 1024 * 1024; // 18 MiB KV video snippet cap
const SNIPPET_TTL_SECONDS = 3600; // Auto-expire cached preview clips after 1 hour
const VALID_VIDEO_ID_RX = /^[a-zA-Z0-9_-]{6,16}$/;
const REQUEST_COOLDOWN_MS = 45_000; // 45s between requests per guest/IP
const MAX_ACTIVE_REQUESTS_PER_GUEST = 3; // Max 3 pending/approved songs per guest

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Guest-Uid, X-Clip-Trimmed, Range',
  'Access-Control-Expose-Headers': 'Content-Range, Accept-Ranges, Content-Length',
};

function jsonResponse(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function sanitizeGigId(raw: string | null): string {
  const val = (raw ?? 'main').trim();
  if (/^[a-zA-Z0-9_-]{1,40}$/.test(val)) return val;
  return 'main';
}

function normalizeYouTubeUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw
    .trim()
    .replace(/^https:\/\/m\.youtube\.com\//i, 'https://www.youtube.com/');
  if (!trimmed) return '';
  if (/^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//i.test(trimmed)) {
    return trimmed.slice(0, 300);
  }
  return '';
}

async function hashClientIp(request: Request, salt: string): Promise<string> {
  const ip =
    request.headers.get('CF-Connecting-IP') ??
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ??
    '';
  if (!ip) return '';
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`${salt}:${ip}`)
  );
  return Array.from(new Uint8Array(digest))
    .slice(0, 12)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function timingSafeStringEqual(provided: string, expected: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(provided)),
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
  ]);
  return crypto.subtle.timingSafeEqual(a, b);
}

async function isDjAuthorized(request: Request, env: WorkerEnv): Promise<boolean> {
  if (!env.DJ_ADMIN_KEY || env.DJ_ADMIN_KEY.trim().length < 8) return false;
  const authHeader = request.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) return false;
  const token = authHeader.slice(7).trim();
  if (!token) return false;
  return timingSafeStringEqual(token, env.DJ_ADMIN_KEY.trim());
}

/**
 * Computes the most recent 12:00 PM (Noon UTC) cutoff.
 * A gig running Friday 8 PM -> Saturday 2 AM stays strictly AFTER Friday 12:00 PM,
 * then automatically resets clean once Saturday 12:00 PM passes!
 */
function getMostRecentNoonUtcMs(nowMs: number): number {
  const d = new Date(nowMs);
  const todayNoon = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12, 0, 0, 0);
  return nowMs >= todayNoon ? todayNoon : todayNoon - 24 * 60 * 60 * 1000;
}

async function maybeAutoResetAfterNoon(db: D1Database, gigId: string, nowMs: number): Promise<void> {
  const cutoff = getMostRecentNoonUtcMs(nowMs);
  try {
    const del = await db
      .prepare(`DELETE FROM requests WHERE gig_id = ? AND created_at < ?`)
      .bind(gigId, cutoff)
      .run();
    const deletedCount = Number((del.meta as { changes?: number } | undefined)?.changes ?? 0);
    if (deletedCount > 0) {
      await db
        .prepare(
          `UPDATE blocked_guests SET active = 0, unblocked_at = ?
           WHERE gig_id = ? AND active = 1 AND permanent = 0 AND created_at < ?`
        )
        .bind(nowMs, gigId, cutoff)
        .run()
        .catch(() => {});
      await db
        .prepare(
          `UPDATE gigs SET last_call_ends_at = 0, last_call_message = '', updated_at = ?
           WHERE gig_id = ? AND last_call_ends_at > 0 AND last_call_ends_at < ?`
        )
        .bind(nowMs, gigId, nowMs)
        .run()
        .catch(() => {});
    }
  } catch {
    // non-fatal
  }
}

async function ensureGigRow(db: D1Database, gigId: string): Promise<GigRow> {
  const existing = await db
    .prepare('SELECT * FROM gigs WHERE gig_id = ?')
    .bind(gigId)
    .first<GigRow>();
  if (existing) return existing;

  const now = Date.now();
  await db
    .prepare(
      `INSERT OR IGNORE INTO gigs
       (gig_id, dj_name, venue_name, accepting_requests, pin_required, pin, relay_online, relay_last_seen, catalog_updated_at, updated_at)
       VALUES (?, 'Curzaoke', '', 1, 0, '', 0, 0, '', ?)`
    )
    .bind(gigId, now)
    .run();

  return (
    (await db.prepare('SELECT * FROM gigs WHERE gig_id = ?').bind(gigId).first<GigRow>()) ?? {
      gig_id: gigId,
      dj_name: 'Curzaoke',
      venue_name: '',
      accepting_requests: 1,
      pin_required: 0,
      pin: '',
      relay_online: 0,
      relay_last_seen: 0,
      catalog_updated_at: '',
      updated_at: now,
    }
  );
}

function sanitizeExternalLink(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().slice(0, 260);
  if (!trimmed) return '';
  if (/^(https?:\/\/|mailto:|tel:)/i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(trimmed)) return `https://${trimmed}`;
  return '';
}

function toPublicGig(row: GigRow): GigPublicDoc {
  const now = Date.now();
  const relayFresh = row.relay_online === 1 && now - row.relay_last_seen <= RELAY_TTL_MS;
  const lastCallEndsAt = Number(row.last_call_ends_at ?? 0) || null;
  const lastCallExpired = Boolean(lastCallEndsAt && now >= lastCallEndsAt);
  const promo: GigClosedPromo = {
    enabled: Number(row.promo_enabled ?? 0) === 1,
    nextWhen: row.promo_next_when || '',
    message: row.promo_message || '',
    facebookUrl: row.promo_facebook_url || '',
    instagramUrl: row.promo_instagram_url || '',
    tiktokUrl: row.promo_tiktok_url || '',
    bookingUrl: row.promo_booking_url || '',
  };
  return {
    djUid: 'dj',
    djName: row.dj_name,
    venueName: row.venue_name,
    acceptingRequests: row.accepting_requests === 1 && !lastCallExpired,
    pinRequired: row.pin_required === 1,
    relayOnline: relayFresh,
    catalogUpdatedAt: row.catalog_updated_at,
    lastCallEndsAt: lastCallExpired ? null : lastCallEndsAt,
    lastCallMessage: lastCallExpired ? '' : row.last_call_message || '',
    promo,
    updatedAt: row.updated_at,
  };
}

function normalizeDuetPreference(raw: unknown): DuetPreference {
  if (raw === 'male' || raw === 'female') return raw;
  return 'any';
}

function toRequestDoc(row: RequestRow): SongRequestDoc & { id: string } {
  return {
    id: row.id,
    guestUid: row.guest_uid,
    singerName: row.singer_name,
    songTitle: row.song_title,
    artist: row.artist,
    trackId: row.track_id,
    brand: row.brand,
    inLibrary: row.in_library === 1,
    youtubeUrl: row.youtube_url,
    youtubeTitle: row.youtube_title,
    notes: row.notes,
    pin: '',
    status: (VALID_STATUSES.has(row.status as RequestStatus)
      ? row.status
      : 'pending') as RequestStatus,
    djNote: row.dj_note,
    seekingDuet: Number(row.seeking_duet ?? 0) === 1,
    duetPreference: normalizeDuetPreference(row.duet_preference),
    duetPartnerName: row.duet_partner_name || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function readJsonBody<T>(request: Request, maxBytes = 64 * 1024): Promise<T> {
  const contentLength = Number(request.headers.get('Content-Length') ?? '0');
  if (contentLength > maxBytes) {
    throw new Error('Payload too large');
  }
  const text = await request.text();
  if (text.length > maxBytes) {
    throw new Error('Payload too large');
  }
  return JSON.parse(text) as T;
}

interface RawYtVideoRenderer {
  videoId?: string;
  title?: { runs?: Array<{ text?: string }>; simpleText?: string };
  ownerText?: { runs?: Array<{ text?: string }> };
  longBylineText?: { runs?: Array<{ text?: string }> };
  lengthText?: { simpleText?: string };
  thumbnail?: { thumbnails?: Array<{ url?: string }> };
}

function extractYtRenderers(node: unknown, out: RawYtVideoRenderer[]): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) {
      extractYtRenderers(item, out);
      if (out.length >= 16) return;
    }
    return;
  }
  const obj = node as Record<string, unknown>;
  if (obj.videoRenderer && typeof obj.videoRenderer === 'object') {
    out.push(obj.videoRenderer as RawYtVideoRenderer);
    if (out.length >= 16) return;
  }
  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object') {
      extractYtRenderers(val, out);
      if (out.length >= 16) return;
    }
  }
}

function parseYtInitialData(html: string): unknown | null {
  const markers = ['var ytInitialData = ', 'window["ytInitialData"] = ', 'ytInitialData = '];
  for (const marker of markers) {
    const idx = html.indexOf(marker);
    if (idx === -1) continue;
    const start = html.indexOf('{', idx + marker.length);
    if (start === -1) continue;
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = start; i < html.length; i++) {
      const ch = html[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') inStr = true;
      else if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          try {
            return JSON.parse(html.slice(start, i + 1));
          } catch {
            break;
          }
        }
      }
    }
  }
  return null;
}

async function searchYouTubeDirectly(rawQuery: string, limit = 8): Promise<YouTubeSearchResult[]> {
  const q = /\bkaraoke\b/i.test(rawQuery) ? rawQuery : `${rawQuery} karaoke`;
  const res = await fetch(
    `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&hl=en&gl=GB`,
    {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
        'Accept-Language': 'en-GB,en;q=0.9',
      },
    }
  );
  if (!res.ok) return [];
  const html = await res.text();
  const data = parseYtInitialData(html);
  if (!data) return [];

  const renderers: RawYtVideoRenderer[] = [];
  extractYtRenderers(data, renderers);

  const hints = ['karaoke', 'sing king', 'karafun', 'stingray', 'sunfly', 'zoom karaoke'];
  const seen = new Set<string>();
  const scored: Array<YouTubeSearchResult & { _s: number }> = [];

  for (const r of renderers) {
    const videoId = r.videoId?.trim();
    if (!videoId || seen.has(videoId)) continue;
    seen.add(videoId);
    const title = r.title?.runs?.map((x) => x.text ?? '').join('') || r.title?.simpleText || '';
    if (!title) continue;
    const channel = r.ownerText?.runs?.[0]?.text || r.longBylineText?.runs?.[0]?.text || '';
    const duration = r.lengthText?.simpleText || '';
    const thumbs = r.thumbnail?.thumbnails ?? [];
    const thumbnail =
      thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

    const tl = title.toLowerCase();
    const cl = channel.toLowerCase();
    let score = 0;
    if (tl.includes('karaoke')) score += 5;
    if (tl.includes('lyrics')) score += 2;
    if (hints.some((h) => cl.includes(h))) score += 4;

    scored.push({
      videoId,
      title,
      channel,
      duration,
      thumbnail,
      url: `https://www.youtube.com/watch?v=${videoId}`,
      _s: score,
    });
  }

  scored.sort((a, b) => b._s - a._s);
  return scored.slice(0, limit).map(({ _s: _omit, ...item }) => item);
}

export default {
  async fetch(request: Request, env: WorkerEnv, _ctx: ExecutionContext): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const path = url.pathname;
    const gigId = sanitizeGigId(url.searchParams.get('gig'));

    if (!path.startsWith('/api/')) {
      return jsonResponse({ error: 'Not found' }, 404);
    }

    try {
      // 1. Health check
      if (path === '/api/health' && request.method === 'GET') {
        return jsonResponse({ ok: true, service: 'curzaoke-collection' });
      }

      // 1b. Direct 24/7 YouTube Karaoke Search (never disconnects even if DJ laptop is asleep!)
      if (path === '/api/youtube/search' && request.method === 'GET') {
        const q = (url.searchParams.get('q') ?? '').trim().slice(0, 120);
        if (q.length < 2) {
          return jsonResponse({ error: 'Query must be at least 2 characters.' }, 400);
        }
        const mod = moderateSearchQuery(q);
        if (!mod.allowed) {
          return jsonResponse({ error: mod.reason || 'Search blocked.' }, 400);
        }
        const results = await searchYouTubeDirectly(q, 8);
        return jsonResponse(
          { results },
          200,
          { 'Cache-Control': 'public, max-age=120' }
        );
      }

      // 1c. Pinpoint-Accurate Ad-Free 30-Second Audio Preview Lookup (Scored Deezer + Scored iTunes)
      if (path === '/api/preview' && request.method === 'GET') {
        const rawArtist = (url.searchParams.get('artist') ?? '').trim().slice(0, 80);
        const rawTitle = (url.searchParams.get('title') ?? '').trim().slice(0, 100);
        const raw = (url.searchParams.get('q') ?? `${rawArtist} ${rawTitle}`).trim().slice(0, 140);
        if (raw.length < 2) {
          return jsonResponse({ previewUrl: null });
        }

        const stripNoise = (s: string) =>
          s
            .replace(/\|.*$/g, ' ')
            .replace(/\(.*?\)|\[.*?\]/g, ' ')
            .replace(
              /\b(karaoke|with lyrics|lyrics|instrumental|version|official|hd|hq|4k|sing king|karafun|sunfly|zoom|stingray|backing track|key|lower|higher|acoustic|male|female|duet|on screen)\b/gi,
              ' '
            )
            .replace(/[•–—-]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();

        const cleanArtist = stripNoise(rawArtist);
        const cleanTitle = stripNoise(rawTitle);
        const normArtist = normalizeForSearch(cleanArtist);
        const normTitle = normalizeForSearch(cleanTitle);
        const queryTerm = stripNoise(raw) || raw;

        const scoreHit = (candArtist: string, candTitle: string): number => {
          const ca = normalizeForSearch(candArtist);
          const ct = normalizeForSearch(candTitle);
          let score = 0;
          if (normTitle) {
            if (ct === normTitle) score += 60;
            else if (ct.startsWith(normTitle) || normTitle.startsWith(ct)) score += 38;
            else if (ct.includes(normTitle)) score += 22;
            else {
              const words = normTitle.split(' ').filter((w) => w.length > 2);
              const hits = words.filter((w) => ct.includes(w)).length;
              score += words.length > 0 ? Math.round((hits / words.length) * 24) : 0;
            }
          }
          if (normArtist) {
            if (ca === normArtist) score += 60;
            else if (ca.includes(normArtist) || normArtist.includes(ca)) score += 42;
            else {
              const words = normArtist.split(' ').filter((w) => w.length > 2);
              const hits = words.filter((w) => ca.includes(w)).length;
              score += words.length > 0 ? Math.round((hits / words.length) * 24) : 0;
            }
          }
          if (/\b(karaoke|tribute|cover|made famous|in the style|ringtone|lullaby)\b/i.test(`${candArtist} ${candTitle}`)) {
            score -= 50;
          }
          if (/\b(remix|sped up|slowed|nightcore|8d)\b/i.test(candTitle) && !/remix/i.test(rawTitle)) {
            score -= 22;
          }
          return score;
        };

        const deezerQueries =
          cleanArtist && cleanTitle
            ? [`artist:"${cleanArtist}" track:"${cleanTitle}"`, `${cleanArtist} ${cleanTitle}`]
            : [queryTerm];

        for (const dq of deezerQueries) {
          try {
            const dzRes = await fetch(
              `https://api.deezer.com/search?q=${encodeURIComponent(dq)}&limit=6`
            );
            if (dzRes.ok) {
              const dzData = (await dzRes.json()) as {
                data?: Array<{
                  preview?: string;
                  title?: string;
                  artist?: { name?: string };
                  album?: { cover_medium?: string };
                }>;
              };
              const list = (dzData.data ?? []).filter((d) => Boolean(d.preview));
              if (list.length > 0) {
                list.sort(
                  (a, b) =>
                    scoreHit(b.artist?.name ?? '', b.title ?? '') -
                    scoreHit(a.artist?.name ?? '', a.title ?? '')
                );
                const hit = list[0];
                if (!normArtist || !normTitle || scoreHit(hit.artist?.name ?? '', hit.title ?? '') >= 35) {
                  return jsonResponse(
                    {
                      previewUrl: hit.preview,
                      trackName: hit.title ?? '',
                      artistName: hit.artist?.name ?? '',
                      artworkUrl: hit.album?.cover_medium ?? '',
                      source: 'deezer',
                    },
                    200,
                    { 'Cache-Control': 'public, max-age=1800' }
                  );
                }
              }
            }
          } catch {
            // fall through
          }
        }

        // Fallback: Apple iTunes Search API (scored top 6)
        try {
          const itunesRes = await fetch(
            `https://itunes.apple.com/search?term=${encodeURIComponent(
              queryTerm
            )}&media=music&entity=song&limit=6`
          );
          if (itunesRes.ok) {
            const data = (await itunesRes.json()) as {
              results?: Array<{
                previewUrl?: string;
                trackName?: string;
                artistName?: string;
                artworkUrl100?: string;
              }>;
            };
            const list = (data.results ?? []).filter((d) => Boolean(d.previewUrl));
            if (list.length > 0) {
              list.sort(
                (a, b) =>
                  scoreHit(b.artistName ?? '', b.trackName ?? '') -
                  scoreHit(a.artistName ?? '', a.trackName ?? '')
              );
              const hit = list[0];
              return jsonResponse(
                {
                  previewUrl: hit.previewUrl,
                  trackName: hit.trackName ?? '',
                  artistName: hit.artistName ?? '',
                  artworkUrl: hit.artworkUrl100 ?? '',
                  source: 'itunes',
                },
                200,
                { 'Cache-Control': 'public, max-age=3600' }
              );
            }
          }
        } catch {
          // ignore
        }

        return jsonResponse({ previewUrl: null });
      }

      // 2. Public Gig Metadata (GET) & DJ Gig Update (PUT)
      if (path === '/api/gig/verify-pin' && request.method === 'POST') {
        const row = await ensureGigRow(env.DB, gigId);
        if (row.pin_required !== 1) {
          return jsonResponse({ valid: true, pinRequired: false });
        }
        const body = await readJsonBody<{ pin?: string }>(request);
        const submitted = typeof body.pin === 'string' ? body.pin.trim() : '';
        const valid =
          Boolean(submitted) &&
          Boolean(row.pin) &&
          (await timingSafeStringEqual(submitted, row.pin));
        return jsonResponse({ valid, pinRequired: true }, valid ? 200 : 403);
      }

      if (path === '/api/gig') {
        if (request.method === 'GET') {
          await maybeAutoResetAfterNoon(env.DB, gigId, Date.now());
          const [row, stageRow, countRow, duetRows] = await Promise.all([
            ensureGigRow(env.DB, gigId),
            env.DB.prepare(
              `SELECT singer_name, song_title, artist FROM requests
               WHERE gig_id = ? AND status = 'playing'
               ORDER BY updated_at DESC LIMIT 1`
            )
              .bind(gigId)
              .first<{ singer_name: string; song_title: string; artist: string }>(),
            env.DB.prepare(
              `SELECT COUNT(*) as c FROM requests WHERE gig_id = ? AND status IN ('approved', 'playing')`
            )
              .bind(gigId)
              .first<{ c: number }>(),
            env.DB.prepare(
              `SELECT id, singer_name, song_title, artist, duet_preference, created_at FROM requests
               WHERE gig_id = ? AND seeking_duet = 1 AND duet_partner_name = '' AND status IN ('pending', 'approved')
               ORDER BY created_at DESC LIMIT 6`
            )
              .bind(gigId)
              .all<{
                id: string;
                singer_name: string;
                song_title: string;
                artist: string;
                duet_preference: string;
                created_at: number;
              }>()
              .catch(() => ({ results: [] })),
          ]);

          const now = Date.now();
          if (
            Number(row.last_call_ends_at ?? 0) > 0 &&
            now >= Number(row.last_call_ends_at ?? 0) &&
            row.accepting_requests === 1
          ) {
            await env.DB.prepare(
              `UPDATE gigs SET accepting_requests = 0, last_call_ends_at = 0, last_call_message = '', updated_at = ? WHERE gig_id = ?`
            )
              .bind(now, gigId)
              .run()
              .catch(() => {});
            row.accepting_requests = 0;
            row.last_call_ends_at = 0;
            row.last_call_message = '';
          }

          const openDuets: OpenDuetCall[] = (duetRows.results ?? []).map((d) => ({
            requestId: d.id,
            singerName: d.singer_name,
            songTitle: d.song_title,
            artist: d.artist,
            duetPreference: normalizeDuetPreference(d.duet_preference),
            createdAt: d.created_at,
          }));

          return jsonResponse({
            gig: {
              ...toPublicGig(row),
              nowSinging: stageRow
                ? {
                    singerName: stageRow.singer_name,
                    songTitle: stageRow.song_title,
                    artist: stageRow.artist,
                  }
                : null,
              queueCount: Number(countRow?.c ?? 0),
              openDuets,
            },
          });
        }

        if (request.method === 'PUT') {
          if (!(await isDjAuthorized(request, env))) {
            return jsonResponse({ error: 'Unauthorized' }, 401);
          }
          const current = await ensureGigRow(env.DB, gigId);
          const body = await readJsonBody<{
            djName?: string;
            venueName?: string;
            acceptingRequests?: boolean;
            pinRequired?: boolean;
            pin?: string;
            relayOnline?: boolean;
            lastCallMinutes?: number | null;
            lastCallMessage?: string;
            promo?: Partial<GigClosedPromo>;
          }>(request);

          const now = Date.now();
          const djName =
            typeof body.djName === 'string' && body.djName.trim()
              ? body.djName.trim().slice(0, 80)
              : current.dj_name;
          const venueName =
            typeof body.venueName === 'string'
              ? body.venueName.trim().slice(0, 100)
              : current.venue_name;
          let acceptingRequests =
            typeof body.acceptingRequests === 'boolean'
              ? body.acceptingRequests
                ? 1
                : 0
              : current.accepting_requests;
          const pinRequired =
            typeof body.pinRequired === 'boolean'
              ? body.pinRequired
                ? 1
                : 0
              : current.pin_required;
          const pin =
            typeof body.pin === 'string' ? body.pin.trim().slice(0, 12) : current.pin;
          const relayOnline =
            typeof body.relayOnline === 'boolean'
              ? body.relayOnline
                ? 1
                : 0
              : current.relay_online;

          let lastCallEndsAt = Number(current.last_call_ends_at ?? 0);
          let lastCallMessage = current.last_call_message ?? '';
          let lastCallBroadcastMins = 0;

          if (body.lastCallMinutes !== undefined) {
            if (body.lastCallMinutes === null || body.lastCallMinutes <= 0) {
              lastCallEndsAt = 0;
              lastCallMessage = '';
            } else {
              const mins = Math.max(5, Math.min(120, Math.round(body.lastCallMinutes)));
              lastCallEndsAt = now + mins * 60_000;
              lastCallMessage =
                (body.lastCallMessage ?? '').trim().slice(0, 120) ||
                `Last ${mins} mins to get your karaoke requests in!`;
              acceptingRequests = 1;
              lastCallBroadcastMins = mins;
            }
          }

          const promoEnabled =
            typeof body.promo?.enabled === 'boolean'
              ? body.promo.enabled
                ? 1
                : 0
              : Number(current.promo_enabled ?? 0);
          const promoNextWhen =
            typeof body.promo?.nextWhen === 'string'
              ? body.promo.nextWhen.trim().slice(0, 120)
              : current.promo_next_when ?? '';
          const promoMessage =
            typeof body.promo?.message === 'string'
              ? body.promo.message.trim().slice(0, 260)
              : current.promo_message ?? '';
          const promoFacebookUrl =
            body.promo?.facebookUrl !== undefined
              ? sanitizeExternalLink(body.promo.facebookUrl)
              : current.promo_facebook_url ?? '';
          const promoInstagramUrl =
            body.promo?.instagramUrl !== undefined
              ? sanitizeExternalLink(body.promo.instagramUrl)
              : current.promo_instagram_url ?? '';
          const promoTiktokUrl =
            body.promo?.tiktokUrl !== undefined
              ? sanitizeExternalLink(body.promo.tiktokUrl)
              : current.promo_tiktok_url ?? '';
          const promoBookingUrl =
            body.promo?.bookingUrl !== undefined
              ? sanitizeExternalLink(body.promo.bookingUrl)
              : current.promo_booking_url ?? '';

          await env.DB.prepare(
            `UPDATE gigs
             SET dj_name = ?, venue_name = ?, accepting_requests = ?, pin_required = ?,
                 pin = ?, relay_online = ?, relay_last_seen = ?, last_call_ends_at = ?,
                 last_call_message = ?, promo_enabled = ?, promo_next_when = ?,
                 promo_message = ?, promo_facebook_url = ?, promo_instagram_url = ?,
                 promo_tiktok_url = ?, promo_booking_url = ?, updated_at = ?
             WHERE gig_id = ?`
          )
            .bind(
              djName,
              venueName,
              acceptingRequests,
              pinRequired,
              pin,
              relayOnline,
              relayOnline === 1 ? now : current.relay_last_seen,
              lastCallEndsAt,
              lastCallMessage,
              promoEnabled,
              promoNextWhen,
              promoMessage,
              promoFacebookUrl,
              promoInstagramUrl,
              promoTiktokUrl,
              promoBookingUrl,
              now,
              gigId
            )
            .run();

          let pushResult: PushDispatchSummary | null = null;
          if (lastCallBroadcastMins > 0) {
            pushResult = await broadcastRoomWebPush(env, gigId, {
              title: `${djName} — Last ${lastCallBroadcastMins} mins for requests`,
              body: `Karaoke requests close in ${lastCallBroadcastMins} minutes. Tap to pick your final song.`,
              tag: 'curzaoke-last-call',
              url: './',
              mode: 'last_call',
            });
          }

          const updated = await ensureGigRow(env.DB, gigId);
          console.log(
            JSON.stringify({
              message: 'gig updated',
              gigId,
              acceptingRequests,
              pinRequired,
              lastCallBroadcastMins,
            })
          );
          return jsonResponse({ gig: toPublicGig(updated), pin: updated.pin, pushResult });
        }
      }

      // 2b. 1-Click End of Night / Reset Gig (clears tonight's queue & tonight-only bans; keeps Perma-Bans!)
      if (path === '/api/gig/reset' && request.method === 'POST') {
        if (!(await isDjAuthorized(request, env))) {
          return jsonResponse({ error: 'Unauthorized' }, 401);
        }
        const body = await readJsonBody<{ closeRequests?: boolean }>(request);
        const now = Date.now();
        await ensureGigRow(env.DB, gigId);

        const delRes = await env.DB.prepare(`DELETE FROM requests WHERE gig_id = ?`)
          .bind(gigId)
          .run();
        const clearedRequests = Number(
          (delRes.meta as { changes?: number } | undefined)?.changes ?? 0
        );

        await env.DB.prepare(
          `UPDATE blocked_guests SET active = 0, unblocked_at = ?
           WHERE gig_id = ? AND active = 1 AND permanent = 0`
        )
          .bind(now, gigId)
          .run()
          .catch(() => {});

        if (body.closeRequests) {
          await env.DB.prepare(
            `UPDATE gigs SET accepting_requests = 0, last_call_ends_at = 0, last_call_message = '', updated_at = ? WHERE gig_id = ?`
          )
            .bind(now, gigId)
            .run();
        } else {
          await env.DB.prepare(
            `UPDATE gigs SET last_call_ends_at = 0, last_call_message = '', updated_at = ? WHERE gig_id = ?`
          )
            .bind(now, gigId)
            .run();
        }

        const updatedGig = await ensureGigRow(env.DB, gigId);
        return jsonResponse({
          ok: true,
          clearedRequests,
          gig: toPublicGig(updatedGig),
          pin: updatedGig.pin,
        });
      }

      // 3. Catalog (GET from KV, PUT by DJ)
      if (path === '/api/catalog') {
        const kvKey = `catalog:${gigId}`;
        if (request.method === 'GET') {
          const cached = await env.CATALOG_KV.get(kvKey, 'stream');
          if (!cached) {
            return jsonResponse({ error: 'No published catalog yet' }, 404);
          }
          return new Response(cached, {
            status: 200,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'public, max-age=15',
              ...CORS_HEADERS,
            },
          });
        }

        if (request.method === 'PUT') {
          if (!(await isDjAuthorized(request, env))) {
            return jsonResponse({ error: 'Unauthorized' }, 401);
          }
          const contentLength = Number(request.headers.get('Content-Length') ?? '0');
          if (contentLength > MAX_CATALOG_BYTES) {
            return jsonResponse({ error: 'Catalog exceeds 20 MB limit' }, 413);
          }
          const rawBody = await request.text();
          if (rawBody.length > MAX_CATALOG_BYTES) {
            return jsonResponse({ error: 'Catalog exceeds 20 MB limit' }, 413);
          }
          const parsed = JSON.parse(rawBody) as {
            version?: number;
            djName?: string;
            updatedAt?: string;
            totalTracks?: number;
            tracks?: unknown[];
          };
          if (parsed.version !== 1 || !Array.isArray(parsed.tracks)) {
            return jsonResponse({ error: 'Invalid catalog JSON structure' }, 400);
          }

          await env.CATALOG_KV.put(kvKey, rawBody);
          await ensureGigRow(env.DB, gigId);
          const updatedAt = parsed.updatedAt || new Date().toISOString();
          const djName =
            typeof parsed.djName === 'string' && parsed.djName.trim()
              ? parsed.djName.trim().slice(0, 80)
              : 'Curzaoke';

          await env.DB.prepare(
            `UPDATE gigs SET catalog_updated_at = ?, dj_name = ?, updated_at = ? WHERE gig_id = ?`
          )
            .bind(updatedAt, djName, Date.now(), gigId)
            .run();

          console.log(
            JSON.stringify({
              message: 'catalog published',
              gigId,
              totalTracks: parsed.tracks.length,
              bytes: rawBody.length,
            })
          );
          return jsonResponse({
            ok: true,
            totalTracks: parsed.tracks.length,
            bytes: rawBody.length,
            updatedAt,
          });
        }
      }

      // 4. Combined DJ Booth Poll Endpoint
      if (path === '/api/dj/poll' && request.method === 'GET') {
        if (!(await isDjAuthorized(request, env))) {
          return jsonResponse({ error: 'Unauthorized' }, 401);
        }
        const now = Date.now();
        await ensureGigRow(env.DB, gigId);
        await maybeAutoResetAfterNoon(env.DB, gigId, now);
        await env.DB.prepare(`UPDATE gigs SET relay_last_seen = ? WHERE gig_id = ?`)
          .bind(now, gigId)
          .run();

        const [gigRow, reqRows, searchRows, snippetRows, blockedRows, hostCmdRaw] = await Promise.all([
          ensureGigRow(env.DB, gigId),
          env.DB.prepare(
            `SELECT * FROM requests WHERE gig_id = ? ORDER BY created_at ASC LIMIT 300`
          )
            .bind(gigId)
            .all<RequestRow>(),
          env.DB.prepare(
            `SELECT * FROM searches WHERE gig_id = ? AND status = 'pending' AND created_at > ? ORDER BY created_at ASC LIMIT 10`
          )
            .bind(gigId, now - 30_000)
            .all<SearchRow>(),
          env.DB.prepare(
            `SELECT * FROM snippet_requests WHERE gig_id = ? AND status = 'pending' AND created_at > ? ORDER BY created_at ASC LIMIT 5`
          )
            .bind(gigId, now - 45_000)
            .all<SnippetRow>(),
          env.DB.prepare(
            `SELECT * FROM blocked_guests WHERE gig_id = ? ORDER BY active DESC, permanent DESC, created_at DESC LIMIT 150`
          )
            .bind(gigId)
            .all<BlockedGuestRow>()
            .catch(() => ({ results: [] as BlockedGuestRow[] })),
          env.CATALOG_KV.get(`djcmd:${gigId}`).catch(() => null),
        ]);

        let pendingHostCommands: Array<{
          id: string;
          action: string;
          requestId?: string;
          text?: string;
          createdAt: number;
        }> = [];
        if (hostCmdRaw) {
          try {
            const parsed = JSON.parse(hostCmdRaw);
            if (Array.isArray(parsed)) pendingHostCommands = parsed;
          } catch {
            // ignore
          }
          // Only clear commands when called by the desktop booth (Mobile Host passes ?peek=1 so it never steals commands!)
          if (url.searchParams.get('peek') !== '1' && pendingHostCommands.length > 0) {
            await env.CATALOG_KV.delete(`djcmd:${gigId}`).catch(() => {});
          }
        }

        return jsonResponse({
          gig: toPublicGig(gigRow),
          pin: gigRow.pin,
          requests: (reqRows.results ?? []).map(toRequestDoc),
          blockedGuests: (blockedRows.results ?? []).map((b) => toBlockedGuestDoc(b, now)),
          pendingSearches: (searchRows.results ?? []).map((s) => ({
            id: s.id,
            query: s.query,
            createdAt: s.created_at,
          })),
          pendingSnippets: (snippetRows.results ?? []).map((sn) => ({
            videoId: sn.video_id,
            createdAt: sn.created_at,
          })),
          pendingHostCommands,
        });
      }

      // 4a. Mobile Host Remote Command Relay (Phone -> Cloudflare KV -> Laptop Desktop -> VirtualDJ!)
      if (path === '/api/dj/command' && request.method === 'POST') {
        if (!(await isDjAuthorized(request, env))) {
          return jsonResponse({ error: 'Unauthorized' }, 401);
        }
        const body = await readJsonBody<{
          action?: string;
          requestId?: string;
          text?: string;
        }>(request);
        const action = String(body.action || '').trim().slice(0, 40);
        if (!action) {
          return jsonResponse({ error: 'action is required' }, 400);
        }
        const cmd = {
          id: crypto.randomUUID(),
          action,
          requestId: body.requestId ? String(body.requestId).slice(0, 80) : undefined,
          text: typeof body.text === 'string' ? body.text.slice(0, 120) : undefined,
          createdAt: Date.now(),
        };
        let queue: Array<typeof cmd> = [];
        const existingRaw = await env.CATALOG_KV.get(`djcmd:${gigId}`).catch(() => null);
        if (existingRaw) {
          try {
            const parsed = JSON.parse(existingRaw);
            if (Array.isArray(parsed)) queue = parsed.slice(-15);
          } catch {
            // ignore
          }
        }
        queue.push(cmd);
        await env.CATALOG_KV.put(`djcmd:${gigId}`, JSON.stringify(queue), { expirationTtl: 90 });
        return jsonResponse({ ok: true, command: cmd });
      }

      // 4b. TubeChop-Style Ad-Free Karaoke Video Snippet API (1-hour KV cache + HTTP 206 Range streaming)
      if (path === '/api/snippets/request' && request.method === 'POST') {
        const body = await readJsonBody<{ videoId?: string }>(request);
        const videoId = (body.videoId ?? '').trim();
        if (!VALID_VIDEO_ID_RX.test(videoId)) {
          return jsonResponse({ error: 'Invalid videoId' }, 400);
        }

        // Fast path 1: already cached in Cloudflare KV!
        const kvMeta = await env.CATALOG_KV.getWithMetadata<{ isTrimmed?: boolean }>(
          `snippet:${videoId}`,
          'arrayBuffer'
        );
        if (kvMeta.value) {
          return jsonResponse({
            videoId,
            status: 'ready',
            isTrimmed: Boolean(kvMeta.metadata?.isTrimmed),
            streamUrl: `/api/snippets/${encodeURIComponent(videoId)}`,
          });
        }

        // Fast path 2: try Cloudflare Edge direct Android audio extraction (~0.4s, zero laptop wait!)
        const edgeAudio = await tryEdgeDirectKaraokeAudio(videoId);
        if (edgeAudio) {
          await env.CATALOG_KV.put(`snippet:${videoId}`, edgeAudio, {
            expirationTtl: SNIPPET_TTL_SECONDS,
            metadata: { isTrimmed: false, uploadedAt: Date.now(), source: 'edge' },
          });
          return jsonResponse({
            videoId,
            status: 'ready',
            isTrimmed: false,
            streamUrl: `/api/snippets/${encodeURIComponent(videoId)}`,
          });
        }

        const gig = await ensureGigRow(env.DB, gigId);
        const relayFresh = gig.relay_online === 1 && Date.now() - gig.relay_last_seen <= RELAY_TTL_MS;
        if (!relayFresh) {
          return jsonResponse(
            { error: 'DJ booth app is currently offline—tap the YouTube icon to view directly.' },
            503
          );
        }

        const now = Date.now();
        await env.DB.prepare(
          `INSERT INTO snippet_requests (video_id, gig_id, status, is_trimmed, error, created_at, updated_at)
           VALUES (?, ?, 'pending', 0, '', ?, ?)
           ON CONFLICT(video_id) DO UPDATE SET
             gig_id = excluded.gig_id,
             status = 'pending',
             error = '',
             created_at = excluded.created_at,
             updated_at = excluded.updated_at`
        )
          .bind(videoId, gigId, now, now)
          .run();

        return jsonResponse({ videoId, status: 'pending' }, 202);
      }

      const snippetStatusMatch = path.match(/^\/api\/snippets\/status\/([a-zA-Z0-9_-]{6,16})$/);
      if (snippetStatusMatch && request.method === 'GET') {
        const videoId = snippetStatusMatch[1];
        const row = await env.DB.prepare(
          `SELECT * FROM snippet_requests WHERE video_id = ?`
        )
          .bind(videoId)
          .first<SnippetRow>();

        if (!row) {
          return jsonResponse({ videoId, status: 'not_found' }, 404);
        }
        return jsonResponse({
          videoId,
          status: row.status,
          isTrimmed: row.is_trimmed === 1,
          error: row.error,
          streamUrl: row.status === 'ready' ? `/api/snippets/${encodeURIComponent(videoId)}` : null,
        });
      }

      const snippetErrorMatch = path.match(/^\/api\/snippets\/([a-zA-Z0-9_-]{6,16})\/error$/);
      if (snippetErrorMatch && request.method === 'POST') {
        if (!(await isDjAuthorized(request, env))) {
          return jsonResponse({ error: 'Unauthorized' }, 401);
        }
        const videoId = snippetErrorMatch[1];
        const body = await readJsonBody<{ error?: string }>(request);
        await env.DB.prepare(
          `UPDATE snippet_requests SET status = 'error', error = ?, updated_at = ? WHERE video_id = ?`
        )
          .bind((body.error ?? 'Preview unavailable').slice(0, 200), Date.now(), videoId)
          .run();
        return jsonResponse({ ok: true });
      }

      const snippetMediaMatch = path.match(/^\/api\/snippets\/([a-zA-Z0-9_-]{6,16})$/);
      if (snippetMediaMatch) {
        const videoId = snippetMediaMatch[1];

        if (request.method === 'PUT') {
          if (!(await isDjAuthorized(request, env))) {
            return jsonResponse({ error: 'Unauthorized' }, 401);
          }
          const contentLength = Number(request.headers.get('Content-Length') ?? '0');
          if (contentLength > MAX_SNIPPET_BYTES) {
            return jsonResponse({ error: 'Snippet exceeds 18 MB cap' }, 413);
          }
          const buf = await request.arrayBuffer();
          if (buf.byteLength === 0 || buf.byteLength > MAX_SNIPPET_BYTES) {
            return jsonResponse({ error: 'Invalid snippet size' }, 400);
          }
          const isTrimmed = request.headers.get('X-Clip-Trimmed') === '1';
          await env.CATALOG_KV.put(`snippet:${videoId}`, buf, {
            expirationTtl: SNIPPET_TTL_SECONDS,
            metadata: { isTrimmed },
          });

          const now = Date.now();
          await env.DB.prepare(
            `INSERT INTO snippet_requests (video_id, gig_id, status, is_trimmed, error, created_at, updated_at)
             VALUES (?, ?, 'ready', ?, '', ?, ?)
             ON CONFLICT(video_id) DO UPDATE SET
               status = 'ready',
               is_trimmed = excluded.is_trimmed,
               error = '',
               updated_at = excluded.updated_at`
          )
            .bind(videoId, gigId, isTrimmed ? 1 : 0, now, now)
            .run();

          return jsonResponse({ ok: true, bytes: buf.byteLength, isTrimmed });
        }

        if (request.method === 'GET') {
          const data = await env.CATALOG_KV.get(`snippet:${videoId}`, 'arrayBuffer');
          if (!data) {
            return jsonResponse({ error: 'Snippet expired or not ready' }, 404);
          }
          const total = data.byteLength;
          const rangeHeader = request.headers.get('Range');

          if (rangeHeader) {
            const match = rangeHeader.match(/bytes=(\d*)-(\d*)/);
            if (match) {
              const start = match[1] ? Number(match[1]) : 0;
              const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
              if (start >= total || start > end) {
                return new Response(null, {
                  status: 416,
                  headers: { 'Content-Range': `bytes */${total}`, ...CORS_HEADERS },
                });
              }
              const chunk = data.slice(start, end + 1);
              return new Response(chunk, {
                status: 206,
                headers: {
                  'Content-Type': 'audio/mp4',
                  'Content-Range': `bytes ${start}-${end}/${total}`,
                  'Content-Length': String(chunk.byteLength),
                  'Accept-Ranges': 'bytes',
                  'Cache-Control': 'public, max-age=1800',
                  ...CORS_HEADERS,
                },
              });
            }
          }

          return new Response(data, {
            status: 200,
            headers: {
              'Content-Type': 'audio/mp4',
              'Content-Length': String(total),
              'Accept-Ranges': 'bytes',
              'Cache-Control': 'public, max-age=1800',
              ...CORS_HEADERS,
            },
          });
        }
      }

      // 4c. PWA Web Push Subscription Endpoints
      if (path === '/api/push/vapid-key' && request.method === 'GET') {
        return jsonResponse({
          publicKey: env.VAPID_PUBLIC_KEY || DEFAULT_VAPID_PUBLIC_KEY,
        });
      }

      if (path === '/api/push/subscribe') {
        const guestUid = (
          request.headers.get('X-Guest-Uid') ??
          url.searchParams.get('guestUid') ??
          ''
        ).trim();
        if (!guestUid || guestUid.length > 128) {
          return jsonResponse({ error: 'Missing guestUid' }, 400);
        }

        if (request.method === 'POST') {
          const body = await readJsonBody<{
            endpoint?: string;
            keys?: { p256dh?: string; auth?: string };
          }>(request);
          const endpoint = (body.endpoint ?? '').trim();
          const p256dh = (body.keys?.p256dh ?? '').trim();
          const auth = (body.keys?.auth ?? '').trim();
          if (!/^https:\/\//i.test(endpoint) || !p256dh || !auth) {
            return jsonResponse({ error: 'Invalid push subscription' }, 400);
          }

          const now = Date.now();
          await env.DB.prepare(
            `INSERT INTO push_subscriptions (id, gig_id, guest_uid, endpoint, p256dh, auth, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(endpoint) DO UPDATE SET
               gig_id = excluded.gig_id,
               guest_uid = excluded.guest_uid,
               p256dh = excluded.p256dh,
               auth = excluded.auth,
               created_at = excluded.created_at`
          )
            .bind(crypto.randomUUID(), gigId, guestUid, endpoint, p256dh, auth, now)
            .run();

          return jsonResponse({ ok: true });
        }

        if (request.method === 'DELETE') {
          await env.DB.prepare(
            `DELETE FROM push_subscriptions WHERE gig_id = ? AND guest_uid = ?`
          )
            .bind(gigId, guestUid)
            .run();
          return jsonResponse({ ok: true });
        }
      }

      if (path === '/api/push/test' && request.method === 'POST') {
        const guestUid = (
          request.headers.get('X-Guest-Uid') ??
          url.searchParams.get('guestUid') ??
          ''
        ).trim();
        if (!guestUid) return jsonResponse({ error: 'Missing guestUid' }, 400);
        const pushResult = await notifyGuestWebPush(env, gigId, guestUid, {
          title: 'Curzaoke — Stage alerts active',
          body: 'You will get a buzz right here when it is your turn to sing.',
          tag: 'curzaoke-stage-alert',
          url: './?tab=mine',
          mode: 'test',
        });
        return jsonResponse({ ok: pushResult.sent > 0, pushResult });
      }

      // 4d. Locked Stage Name Profile Per Device (Stops fake / multiple names for fair rotation!)
      if (path === '/api/profile') {
        const guestUid = (
          request.headers.get('X-Guest-Uid') ??
          url.searchParams.get('guestUid') ??
          ''
        ).trim();
        if (!guestUid || guestUid.length > 128) {
          return jsonResponse({ error: 'Missing guestUid' }, 400);
        }

        if (request.method === 'GET') {
          const row = await env.DB.prepare(
            `SELECT singer_name FROM guest_profiles WHERE gig_id = ? AND guest_uid = ?`
          )
            .bind(gigId, guestUid)
            .first<{ singer_name: string }>();
          return jsonResponse({ lockedName: row?.singer_name ?? null });
        }

        if (request.method === 'POST') {
          const existing = await env.DB.prepare(
            `SELECT singer_name FROM guest_profiles WHERE gig_id = ? AND guest_uid = ?`
          )
            .bind(gigId, guestUid)
            .first<{ singer_name: string }>();
          if (existing?.singer_name) {
            return jsonResponse({ lockedName: existing.singer_name, alreadyLocked: true });
          }

          const body = await readJsonBody<{ singerName?: string }>(request);
          const candidate = (body.singerName ?? '').trim().slice(0, 60);
          if (candidate.length < 2) {
            return jsonResponse({ error: 'Please enter your stage name (at least 2 letters).' }, 400);
          }

          const mod = moderateGuestSubmission({
            singerName: candidate,
            songTitle: 'Check',
            artist: 'Check',
            notes: '',
            inLibrary: true,
          });
          if (!mod.allowed) {
            return jsonResponse({ error: mod.reason || 'Please use a clean stage name.' }, 400);
          }

          const ipHash = await hashClientIp(request, gigId);
          await env.DB.prepare(
            `INSERT INTO guest_profiles (gig_id, guest_uid, ip_hash, singer_name, created_at)
             VALUES (?, ?, ?, ?, ?)`
          )
            .bind(gigId, guestUid, ipHash, candidate, Date.now())
            .run();

          return jsonResponse({ lockedName: candidate, alreadyLocked: false }, 201);
        }
      }

      // 5. DJ Device Moderation: Block (Tonight or Perma-Ban), Unblock, Ban History & Status Update
      if (path === '/api/guests/blocked' && request.method === 'GET') {
        if (!(await isDjAuthorized(request, env))) {
          return jsonResponse({ error: 'Unauthorized' }, 401);
        }
        const now = Date.now();
        const rows = await env.DB.prepare(
          `SELECT * FROM blocked_guests WHERE gig_id = ? ORDER BY active DESC, permanent DESC, created_at DESC LIMIT 150`
        )
          .bind(gigId)
          .all<BlockedGuestRow>();
        return jsonResponse({
          blockedGuests: (rows.results ?? []).map((r) => toBlockedGuestDoc(r, now)),
        });
      }

      if (path === '/api/guests/block' && request.method === 'POST') {
        if (!(await isDjAuthorized(request, env))) {
          return jsonResponse({ error: 'Unauthorized' }, 401);
        }
        const body = await readJsonBody<{
          requestId?: string;
          permanent?: boolean;
          reason?: string;
        }>(request);
        if (!body.requestId) {
          return jsonResponse({ error: 'requestId required' }, 400);
        }

        const reqRow = await env.DB.prepare(
          `SELECT * FROM requests WHERE id = ? AND gig_id = ?`
        )
          .bind(body.requestId, gigId)
          .first<RequestRow>();

        if (!reqRow) {
          return jsonResponse({ error: 'Request not found' }, 404);
        }

        const now = Date.now();
        const permanent = body.permanent ? 1 : 0;
        const reason =
          (body.reason ?? '').trim().slice(0, 140) ||
          (permanent ? 'Permanently banned by DJ' : 'Paused by DJ for tonight');
        const blockId = crypto.randomUUID();

        await env.DB.prepare(
          `INSERT INTO blocked_guests (id, gig_id, guest_uid, ip_hash, label, created_at, permanent, reason, active, unblocked_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, NULL)`
        )
          .bind(
            blockId,
            gigId,
            reqRow.guest_uid,
            reqRow.ip_hash ?? '',
            reqRow.singer_name.slice(0, 60),
            now,
            permanent,
            reason
          )
          .run();

        // Automatically remove all pending, approved, AND playing requests from this device/IP
        const declineNote = permanent ? 'Permanently banned by DJ' : 'Blocked by DJ for tonight';
        if (reqRow.ip_hash) {
          await env.DB.prepare(
            `UPDATE requests SET status = 'declined', dj_note = ?, updated_at = ?
             WHERE gig_id = ? AND status IN ('pending', 'approved', 'playing') AND (guest_uid = ? OR ip_hash = ?)`
          )
            .bind(declineNote, now, gigId, reqRow.guest_uid, reqRow.ip_hash)
            .run();
        } else {
          await env.DB.prepare(
            `UPDATE requests SET status = 'declined', dj_note = ?, updated_at = ?
             WHERE gig_id = ? AND status IN ('pending', 'approved', 'playing') AND guest_uid = ?`
          )
            .bind(declineNote, now, gigId, reqRow.guest_uid)
            .run();
        }

        console.log(
          JSON.stringify({ message: 'guest blocked', gigId, requestId: body.requestId, permanent })
        );
        return jsonResponse({
          ok: true,
          blockedGuest: toBlockedGuestDoc(
            {
              id: blockId,
              gig_id: gigId,
              guest_uid: reqRow.guest_uid,
              ip_hash: reqRow.ip_hash ?? '',
              label: reqRow.singer_name.slice(0, 60),
              reason,
              permanent,
              active: 1,
              created_at: now,
              unblocked_at: null,
            },
            now
          ),
        });
      }

      if (path === '/api/guests/unblock' && request.method === 'POST') {
        if (!(await isDjAuthorized(request, env))) {
          return jsonResponse({ error: 'Unauthorized' }, 401);
        }
        const body = await readJsonBody<{ blockId?: string }>(request);
        if (!body.blockId) {
          return jsonResponse({ error: 'blockId required' }, 400);
        }
        const existing = await env.DB.prepare(
          `SELECT * FROM blocked_guests WHERE id = ? AND gig_id = ?`
        )
          .bind(body.blockId, gigId)
          .first<BlockedGuestRow>();
        if (!existing) {
          return jsonResponse({ error: 'Block record not found' }, 404);
        }

        const now = Date.now();
        // Unblock this entry AND any duplicate active entries for the same device/IP
        if (existing.ip_hash) {
          await env.DB.prepare(
            `UPDATE blocked_guests SET active = 0, unblocked_at = ?
             WHERE gig_id = ? AND active = 1 AND (id = ? OR guest_uid = ? OR ip_hash = ?)`
          )
            .bind(now, gigId, existing.id, existing.guest_uid, existing.ip_hash)
            .run();
        } else {
          await env.DB.prepare(
            `UPDATE blocked_guests SET active = 0, unblocked_at = ?
             WHERE gig_id = ? AND active = 1 AND (id = ? OR guest_uid = ?)`
          )
            .bind(now, gigId, existing.id, existing.guest_uid)
            .run();
        }
        return jsonResponse({ ok: true });
      }

      if (path === '/api/guests/ban-status' && request.method === 'POST') {
        if (!(await isDjAuthorized(request, env))) {
          return jsonResponse({ error: 'Unauthorized' }, 401);
        }
        const body = await readJsonBody<{
          blockId?: string;
          active?: boolean;
          permanent?: boolean;
          reason?: string;
        }>(request);
        if (!body.blockId) {
          return jsonResponse({ error: 'blockId required' }, 400);
        }
        const existing = await env.DB.prepare(
          `SELECT * FROM blocked_guests WHERE id = ? AND gig_id = ?`
        )
          .bind(body.blockId, gigId)
          .first<BlockedGuestRow>();
        if (!existing) {
          return jsonResponse({ error: 'Block record not found' }, 404);
        }

        const now = Date.now();
        const nextActive =
          typeof body.active === 'boolean' ? (body.active ? 1 : 0) : Number(existing.active ?? 1);
        const nextPerm =
          typeof body.permanent === 'boolean'
            ? body.permanent
              ? 1
              : 0
            : Number(existing.permanent ?? 0);
        const nextReason =
          typeof body.reason === 'string' && body.reason.trim()
            ? body.reason.trim().slice(0, 140)
            : existing.reason || '';
        const nextCreatedAt = nextActive === 1 && Number(existing.active ?? 1) === 0 ? now : existing.created_at;
        const nextUnblockedAt = nextActive === 0 ? now : null;

        await env.DB.prepare(
          `UPDATE blocked_guests
           SET active = ?, permanent = ?, reason = ?, created_at = ?, unblocked_at = ?
           WHERE id = ? AND gig_id = ?`
        )
          .bind(nextActive, nextPerm, nextReason, nextCreatedAt, nextUnblockedAt, existing.id, gigId)
          .run();

        const updated = await env.DB.prepare(
          `SELECT * FROM blocked_guests WHERE id = ? AND gig_id = ?`
        )
          .bind(existing.id, gigId)
          .first<BlockedGuestRow>();

        return jsonResponse({
          ok: true,
          blockedGuest: updated ? toBlockedGuestDoc(updated, now) : null,
        });
      }

      // 6. Guest & DJ Song Requests (with Anti-Troll Moderation + Rate Limiting + Deduplication)
      if (path === '/api/requests') {
        if (request.method === 'GET') {
          const isDj = await isDjAuthorized(request, env);
          if (isDj) {
            const rows = await env.DB.prepare(
              `SELECT * FROM requests WHERE gig_id = ? ORDER BY created_at ASC LIMIT 300`
            )
              .bind(gigId)
              .all<RequestRow>();
            return jsonResponse({ requests: (rows.results ?? []).map(toRequestDoc) });
          }

          const guestUid = (
            request.headers.get('X-Guest-Uid') ??
            url.searchParams.get('guestUid') ??
            ''
          ).trim();
          if (!guestUid || guestUid.length > 128) {
            return jsonResponse({ error: 'Missing guestUid' }, 400);
          }

          const [rows, queueRows] = await Promise.all([
            env.DB.prepare(
              `SELECT * FROM requests WHERE gig_id = ? AND guest_uid = ? ORDER BY created_at DESC LIMIT 50`
            )
              .bind(gigId, guestUid)
              .all<RequestRow>(),
            env.DB.prepare(
              `SELECT id, status FROM requests
               WHERE gig_id = ? AND status IN ('playing', 'approved')
               ORDER BY CASE WHEN status = 'playing' THEN 0 ELSE 1 END, created_at ASC`
            )
              .bind(gigId)
              .all<{ id: string; status: string }>(),
          ]);

          const posById = new Map<string, number>();
          let nextApprovedPos = 1;
          for (const q of queueRows.results ?? []) {
            if (q.status === 'playing') {
              posById.set(q.id, 0);
            } else {
              posById.set(q.id, nextApprovedPos++);
            }
          }

          const requests = (rows.results ?? []).map((row) => ({
            ...toRequestDoc(row),
            queuePosition: posById.has(row.id) ? posById.get(row.id)! : null,
          }));
          return jsonResponse({ requests });
        }

        if (request.method === 'POST') {
          const gig = await ensureGigRow(env.DB, gigId);
          const isDj = await isDjAuthorized(request, env);

          const lastCallCutoff =
            Number(gig.last_call_ends_at ?? 0) > 0 && Date.now() >= Number(gig.last_call_ends_at ?? 0);
          if (!isDj && (gig.accepting_requests !== 1 || lastCallCutoff)) {
            return jsonResponse(
              {
                error: lastCallCutoff
                  ? 'Last orders for karaoke requests has now closed for tonight!'
                  : 'Requests are currently paused by the DJ.',
              },
              403
            );
          }

          const body = await readJsonBody<{
            guestUid?: string;
            singerName?: string;
            songTitle?: string;
            artist?: string;
            trackId?: string | null;
            brand?: string;
            inLibrary?: boolean;
            youtubeUrl?: string;
            youtubeTitle?: string;
            notes?: string;
            pin?: string;
            seekingDuet?: boolean;
            duetPreference?: DuetPreference;
          }>(request);

          if (!isDj && gig.pin_required === 1) {
            const submittedPin = typeof body.pin === 'string' ? body.pin.trim() : '';
            if (!submittedPin || !gig.pin || !(await timingSafeStringEqual(submittedPin, gig.pin))) {
              return jsonResponse({ error: 'Invalid Gig PIN. Ask the DJ or check the screen.' }, 403);
            }
          }

          const guestUid = (body.guestUid ?? request.headers.get('X-Guest-Uid') ?? '').trim().slice(0, 128);
          const singerName = (body.singerName ?? '').trim().slice(0, 60);
          const songTitle = (body.songTitle ?? '').trim().slice(0, 160);
          const artist = (body.artist ?? '').trim().slice(0, 160);
          const notes = (body.notes ?? '').trim().slice(0, 200);
          const inLibrary = Boolean(body.inLibrary);

          if (!guestUid || !singerName || !songTitle) {
            return jsonResponse({ error: 'Singer name and song title are required.' }, 400);
          }

          const ipHash = await hashClientIp(request, `${gigId}:${env.DJ_ADMIN_KEY.slice(0, 8)}`);

          if (!isDj) {
            // A. Content moderation (slurs, profanity, prank names)
            const mod = moderateGuestSubmission({
              singerName,
              songTitle,
              artist,
              notes,
              inLibrary,
            });
            if (!mod.allowed) {
              console.log(JSON.stringify({ message: 'request blocked by moderation', gigId }));
              return jsonResponse({ error: mod.reason || 'Request rejected by content filter.' }, 400);
            }

            // B. Check DJ ban list (active permanent bans OR tonight-only bans within 14h)
            const nowBanCheck = Date.now();
            const banRow = ipHash
              ? await env.DB.prepare(
                  `SELECT id, permanent, created_at FROM blocked_guests
                   WHERE gig_id = ? AND active = 1 AND (guest_uid = ? OR ip_hash = ?)
                   ORDER BY permanent DESC, created_at DESC LIMIT 1`
                )
                  .bind(gigId, guestUid, ipHash)
                  .first<{ id: string; permanent?: number; created_at: number }>()
              : await env.DB.prepare(
                  `SELECT id, permanent, created_at FROM blocked_guests
                   WHERE gig_id = ? AND active = 1 AND guest_uid = ?
                   ORDER BY permanent DESC, created_at DESC LIMIT 1`
                )
                  .bind(gigId, guestUid)
                  .first<{ id: string; permanent?: number; created_at: number }>();

            if (banRow) {
              const isPermanent = Number(banRow.permanent ?? 0) === 1;
              if (isPermanent || nowBanCheck - banRow.created_at < TONIGHT_BAN_MS) {
                return jsonResponse(
                  {
                    error: isPermanent
                      ? 'This device has been permanently blocked from Curzaoke requests.'
                      : 'Your device has been paused from sending requests tonight. Speak to the DJ if this was a mistake.',
                  },
                  403
                );
              }
            }

            // C. Per-guest/IP cooldown (45s) & active request cap (3 active)
            const nowCheck = Date.now();
            const recentRow = ipHash
              ? await env.DB.prepare(
                  `SELECT created_at FROM requests
                   WHERE gig_id = ? AND (guest_uid = ? OR ip_hash = ?)
                   ORDER BY created_at DESC LIMIT 1`
                )
                  .bind(gigId, guestUid, ipHash)
                  .first<{ created_at: number }>()
              : await env.DB.prepare(
                  `SELECT created_at FROM requests
                   WHERE gig_id = ? AND guest_uid = ?
                   ORDER BY created_at DESC LIMIT 1`
                )
                  .bind(gigId, guestUid)
                  .first<{ created_at: number }>();

            if (recentRow && nowCheck - recentRow.created_at < REQUEST_COOLDOWN_MS) {
              const waitSec = Math.ceil((REQUEST_COOLDOWN_MS - (nowCheck - recentRow.created_at)) / 1000);
              return jsonResponse(
                { error: `Easy tiger! Please wait ${waitSec}s before sending another request.` },
                429
              );
            }

            const activeCountRow = ipHash
              ? await env.DB.prepare(
                  `SELECT COUNT(*) AS cnt FROM requests
                   WHERE gig_id = ? AND status IN ('pending', 'approved')
                   AND (guest_uid = ? OR ip_hash = ?)`
                )
                  .bind(gigId, guestUid, ipHash)
                  .first<{ cnt: number }>()
              : await env.DB.prepare(
                  `SELECT COUNT(*) AS cnt FROM requests
                   WHERE gig_id = ? AND status IN ('pending', 'approved')
                   AND guest_uid = ?`
                )
                  .bind(gigId, guestUid)
                  .first<{ cnt: number }>();

            if ((activeCountRow?.cnt ?? 0) >= MAX_ACTIVE_REQUESTS_PER_GUEST) {
              return jsonResponse(
                {
                  error: `You already have ${MAX_ACTIVE_REQUESTS_PER_GUEST} songs waiting in the queue. Wait for one to finish before requesting another!`,
                },
                429
              );
            }

            // D. Duplicate active song check
            const activeSongs = await env.DB.prepare(
              `SELECT song_title, artist FROM requests
               WHERE gig_id = ? AND status IN ('pending', 'approved', 'playing') LIMIT 100`
            )
              .bind(gigId)
              .all<{ song_title: string; artist: string }>();

            const targetNorm = `${normalizeForSearch(artist)}|${normalizeForSearch(songTitle)}`;
            const isDup = (activeSongs.results ?? []).some(
              (r) => `${normalizeForSearch(r.artist)}|${normalizeForSearch(r.song_title)}` === targetNorm
            );
            if (isDup) {
              return jsonResponse(
                { error: 'That song is already in tonight’s queue—pick another banger!' },
                409
              );
            }
          }

          // Server-side Stage Name Lock: enforce locked stage name per device for fair rotation!
          let effectiveSingerName = singerName;
          if (!isDj) {
            const profileRow = await env.DB.prepare(
              `SELECT singer_name FROM guest_profiles WHERE gig_id = ? AND guest_uid = ?`
            )
              .bind(gigId, guestUid)
              .first<{ singer_name: string }>();
            if (profileRow?.singer_name) {
              effectiveSingerName = profileRow.singer_name;
            } else {
              await env.DB.prepare(
                `INSERT OR IGNORE INTO guest_profiles (gig_id, guest_uid, ip_hash, singer_name, created_at)
                 VALUES (?, ?, ?, ?, ?)`
              )
                .bind(gigId, guestUid, ipHash, singerName, Date.now())
                .run();
            }
          }

          const id = crypto.randomUUID();
          const now = Date.now();
          const trackId =
            typeof body.trackId === 'string' && body.trackId.trim()
              ? body.trackId.trim().slice(0, 64)
              : null;
          const brand = (body.brand ?? '').trim().slice(0, 60);
          const youtubeUrl = normalizeYouTubeUrl(body.youtubeUrl);
          const youtubeTitle = (body.youtubeTitle ?? '').trim().slice(0, 200);
          const seekingDuet = Boolean(body.seekingDuet);
          const duetPreference = normalizeDuetPreference(body.duetPreference);

          const initialStatus = isDj && body.autoApprove ? 'approved' : 'pending';

          await env.DB.prepare(
            `INSERT INTO requests
             (id, gig_id, guest_uid, ip_hash, singer_name, song_title, artist, track_id, brand, in_library,
              youtube_url, youtube_title, notes, status, dj_note, seeking_duet, duet_preference,
              duet_partner_name, duet_partner_uid, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, '', '', ?, ?)`
          )
            .bind(
              id,
              gigId,
              guestUid,
              ipHash,
              effectiveSingerName,
              songTitle,
              artist,
              trackId,
              brand,
              inLibrary ? 1 : 0,
              youtubeUrl,
              youtubeTitle,
              notes,
              initialStatus,
              seekingDuet ? 1 : 0,
              duetPreference,
              now,
              now
            )
            .run();

          if (seekingDuet) {
            const prefLabel =
              duetPreference === 'male'
                ? 'Male Part'
                : duetPreference === 'female'
                  ? 'Female Part'
                  : 'Duet Partner';
            await broadcastRoomWebPush(
              env,
              gigId,
              {
                title: `${gig.dj_name} — Duet partner wanted`,
                body: `${effectiveSingerName} is looking for a ${prefLabel} to sing "${songTitle}"${
                  artist ? ` by ${artist}` : ''
                }. Tap to join in.`,
                tag: 'curzaoke-duet-call',
                url: './',
                mode: 'duet',
                requestId: id,
                gigId,
              },
              guestUid
            );
          }

          console.log(
            JSON.stringify({ message: 'request created', gigId, requestId: id, inLibrary, seekingDuet })
          );

          return jsonResponse(
            {
              request: {
                id,
                guestUid,
                singerName: effectiveSingerName,
                songTitle,
                artist,
                trackId,
                brand,
                inLibrary,
                youtubeUrl,
                youtubeTitle,
                notes,
                pin: '',
                status: 'pending',
                djNote: '',
                seekingDuet,
                duetPreference,
                duetPartnerName: '',
                createdAt: now,
                updatedAt: now,
              } satisfies SongRequestDoc & { id: string },
            },
            201
          );
        }
      }

      // 7a. Claim an Open Duet Partner Spot ("I'll Sing It!")
      const claimDuetMatch = path.match(/^\/api\/requests\/([a-zA-Z0-9_-]{1,64})\/claim-duet$/);
      if (claimDuetMatch && request.method === 'POST') {
        const requestId = claimDuetMatch[1];
        const guestUid = (
          request.headers.get('X-Guest-Uid') ??
          url.searchParams.get('guestUid') ??
          ''
        ).trim();
        if (!guestUid) {
          return jsonResponse({ error: 'Unauthorized' }, 401);
        }

        const existing = await env.DB.prepare(
          `SELECT * FROM requests WHERE id = ? AND gig_id = ?`
        )
          .bind(requestId, gigId)
          .first<RequestRow>();

        if (!existing || Number(existing.seeking_duet ?? 0) !== 1) {
          return jsonResponse({ error: 'This duet call is no longer open.' }, 404);
        }
        if (existing.duet_partner_name) {
          return jsonResponse(
            { error: `${existing.duet_partner_name} already claimed this duet!` },
            409
          );
        }
        if (existing.guest_uid === guestUid) {
          return jsonResponse({ error: 'You cannot volunteer for your own duet call!' }, 400);
        }

        const ipHash = await hashClientIp(request, `${gigId}:${env.DJ_ADMIN_KEY.slice(0, 8)}`);
        const now = Date.now();
        const banRow = ipHash
          ? await env.DB.prepare(
              `SELECT id, permanent, created_at FROM blocked_guests
               WHERE gig_id = ? AND active = 1 AND (guest_uid = ? OR ip_hash = ?)
               ORDER BY permanent DESC, created_at DESC LIMIT 1`
            )
              .bind(gigId, guestUid, ipHash)
              .first<{ id: string; permanent?: number; created_at: number }>()
          : await env.DB.prepare(
              `SELECT id, permanent, created_at FROM blocked_guests
               WHERE gig_id = ? AND active = 1 AND guest_uid = ?
               ORDER BY permanent DESC, created_at DESC LIMIT 1`
            )
              .bind(gigId, guestUid)
              .first<{ id: string; permanent?: number; created_at: number }>();

        if (banRow && (Number(banRow.permanent ?? 0) === 1 || now - banRow.created_at < TONIGHT_BAN_MS)) {
          return jsonResponse({ error: 'Your device is currently paused from requests.' }, 403);
        }

        const body = await readJsonBody<{ partnerName?: string }>(request).catch(() => ({
          partnerName: '',
        }));
        const profileRow = await env.DB.prepare(
          `SELECT singer_name FROM guest_profiles WHERE gig_id = ? AND guest_uid = ?`
        )
          .bind(gigId, guestUid)
          .first<{ singer_name: string }>();

        const partnerName = (profileRow?.singer_name || body.partnerName || '').trim().slice(0, 50);
        if (partnerName.length < 2) {
          return jsonResponse({ error: 'Set your stage name first to volunteer!' }, 400);
        }

        const combinedSinger = `${existing.singer_name} & ${partnerName}`.slice(0, 80);
        await env.DB.prepare(
          `UPDATE requests
           SET singer_name = ?, duet_partner_name = ?, duet_partner_uid = ?, updated_at = ?
           WHERE id = ? AND gig_id = ? AND duet_partner_name = ''`
        )
          .bind(combinedSinger, partnerName, guestUid, now, requestId, gigId)
          .run();

        // Notify the original requester that they've got a duet partner!
        await notifyGuestWebPush(env, gigId, existing.guest_uid, {
          title: 'Curzaoke — Duet partner found',
          body: `${partnerName} teamed up with you to sing "${existing.song_title}".`,
          tag: 'curzaoke-stage-alert',
          url: './?tab=mine',
          mode: 'duet_matched',
          requestId,
          gigId,
        });

        const updated = await env.DB.prepare(`SELECT * FROM requests WHERE id = ? AND gig_id = ?`)
          .bind(requestId, gigId)
          .first<RequestRow>();

        return jsonResponse({
          ok: true,
          partnerName,
          combinedSinger,
          request: updated ? toRequestDoc(updated) : null,
        });
      }

      // 7. Single Request Update / Delete / Guest Quick-Reply Bounce-Back ("On My Way!", "Need 1 Min!", "Skip Me")
      const onMyWayMatch = path.match(/^\/api\/requests\/([a-zA-Z0-9_-]{1,64})\/on-my-way$/);
      if (onMyWayMatch && request.method === 'POST') {
        const requestId = onMyWayMatch[1];
        const guestUid = (
          request.headers.get('X-Guest-Uid') ??
          url.searchParams.get('guestUid') ??
          ''
        ).trim();
        if (!guestUid) {
          return jsonResponse({ error: 'Unauthorized' }, 401);
        }

        const existing = await env.DB.prepare(
          `SELECT * FROM requests WHERE id = ? AND gig_id = ? AND guest_uid = ?`
        )
          .bind(requestId, gigId, guestUid)
          .first<RequestRow>();
        if (!existing) {
          return jsonResponse({ error: 'Request not found' }, 404);
        }

        let reply: 'on_my_way' | 'need_minute' | 'skip' = 'on_my_way';
        try {
          const text = await request.text();
          if (text.trim()) {
            const parsed = JSON.parse(text) as { reply?: string };
            if (parsed.reply === 'need_minute' || parsed.reply === 'skip') {
              reply = parsed.reply;
            }
          }
        } catch {
          // empty or non-JSON body defaults to on_my_way
        }

        const now = Date.now();
        if (reply === 'skip') {
          const note =
            'MISSED_STAGE::You asked to skip this turn! Still want to sing later? Tap Re-Request below.';
          await env.DB.prepare(
            `UPDATE requests SET status = 'declined', dj_note = ?, updated_at = ? WHERE id = ? AND gig_id = ?`
          )
            .bind(note, now, requestId, gigId)
            .run();
        } else if (reply === 'need_minute') {
          const note = `NEED_MIN::${now}::⏰ Just grabbing my drink — 1 minute!`;
          await env.DB.prepare(
            `UPDATE requests SET dj_note = ?, updated_at = ? WHERE id = ? AND gig_id = ?`
          )
            .bind(note, now, requestId, gigId)
            .run();
        } else {
          const note = `ON_MY_WAY::${now}::🚶 On my way to the stage!`;
          await env.DB.prepare(
            `UPDATE requests SET dj_note = ?, updated_at = ? WHERE id = ? AND gig_id = ?`
          )
            .bind(note, now, requestId, gigId)
            .run();
        }

        const updated = await env.DB.prepare(
          `SELECT * FROM requests WHERE id = ? AND gig_id = ?`
        )
          .bind(requestId, gigId)
          .first<RequestRow>();

        return jsonResponse({ ok: true, reply, request: updated ? toRequestDoc(updated) : null });
      }

      const reqMatch = path.match(/^\/api\/requests\/([a-zA-Z0-9_-]{1,64})$/);
      if (reqMatch) {
        const requestId = reqMatch[1];

        if (request.method === 'PATCH') {
          if (!(await isDjAuthorized(request, env))) {
            return jsonResponse({ error: 'Unauthorized' }, 401);
          }
          const existing = await env.DB.prepare(
            `SELECT * FROM requests WHERE id = ? AND gig_id = ?`
          )
            .bind(requestId, gigId)
            .first<RequestRow>();
          if (!existing) {
            return jsonResponse({ error: 'Request not found' }, 404);
          }

          const body = await readJsonBody<{
            status?: RequestStatus;
            djNote?: string;
            youtubeUrl?: string;
            youtubeTitle?: string;
            inLibrary?: boolean;
            trackId?: string | null;
          }>(request);

          const status =
            body.status && VALID_STATUSES.has(body.status) ? body.status : existing.status;
          const djNote =
            typeof body.djNote === 'string' ? body.djNote.trim().slice(0, 200) : existing.dj_note;
          const youtubeUrl =
            body.youtubeUrl !== undefined
              ? normalizeYouTubeUrl(body.youtubeUrl)
              : existing.youtube_url;
          const youtubeTitle =
            typeof body.youtubeTitle === 'string'
              ? body.youtubeTitle.trim().slice(0, 200)
              : existing.youtube_title;
          const inLibrary =
            typeof body.inLibrary === 'boolean'
              ? body.inLibrary
                ? 1
                : 0
              : existing.in_library;
          const trackId =
            body.trackId !== undefined
              ? body.trackId
                ? String(body.trackId).slice(0, 64)
                : null
              : existing.track_id;
          const now = Date.now();

          await env.DB.prepare(
            `UPDATE requests
             SET status = ?, dj_note = ?, youtube_url = ?, youtube_title = ?,
                 in_library = ?, track_id = ?, updated_at = ?
             WHERE id = ? AND gig_id = ?`
          )
            .bind(status, djNote, youtubeUrl, youtubeTitle, inLibrary, trackId, now, requestId, gigId)
            .run();

          const updated = await env.DB.prepare(
            `SELECT * FROM requests WHERE id = ? AND gig_id = ?`
          )
            .bind(requestId, gigId)
            .first<RequestRow>();

          // Fire real background Web Push ONLY on explicit DJ Stage Call / Up Next / Missed Stage!
          // Clean sentence-case phrasing + steady tag prevents Android Chrome's anti-spam heuristic.
          let pushResult: PushDispatchSummary | null = null;
          if (updated) {
            if (status === 'playing' && (existing.status !== 'playing' || djNote !== existing.dj_note)) {
              pushResult = await notifyGuestWebPush(env, gigId, updated.guest_uid, {
                title: 'Curzaoke',
                body: `${updated.singer_name}, you are up on stage with "${updated.song_title}".`,
                tag: `curzaoke-${updated.id}-now`,
                url: './?tab=mine',
                mode: 'now',
                requestId: updated.id,
                gigId,
                guestUid: updated.guest_uid,
                apiBase: url.origin,
              });
            } else if (
              djNote.startsWith('UP_NEXT::') &&
              djNote !== existing.dj_note
            ) {
              pushResult = await notifyGuestWebPush(env, gigId, updated.guest_uid, {
                title: 'Curzaoke',
                body: `${updated.singer_name}, "${updated.song_title}" is coming up next.`,
                tag: `curzaoke-${updated.id}-next`,
                url: './?tab=mine',
                mode: 'next',
                requestId: updated.id,
                gigId,
                guestUid: updated.guest_uid,
                apiBase: url.origin,
              });
            } else if (
              djNote.startsWith('MISSED_STAGE::') &&
              !existing.dj_note.startsWith('MISSED_STAGE::')
            ) {
              pushResult = await notifyGuestWebPush(env, gigId, updated.guest_uid, {
                title: 'Curzaoke',
                body: `${updated.singer_name}, we moved past "${updated.song_title}" for now.`,
                tag: `curzaoke-${updated.id}-missed`,
                url: './?tab=mine',
                mode: 'missed',
                requestId: updated.id,
                gigId,
                guestUid: updated.guest_uid,
                apiBase: url.origin,
              });
            }
          }

          return jsonResponse({ request: updated ? toRequestDoc(updated) : null, pushResult });
        }

        if (request.method === 'DELETE') {
          const isDj = await isDjAuthorized(request, env);
          if (isDj) {
            await env.DB.prepare(`DELETE FROM requests WHERE id = ? AND gig_id = ?`)
              .bind(requestId, gigId)
              .run();
            return jsonResponse({ ok: true });
          }

          const guestUid = (
            request.headers.get('X-Guest-Uid') ??
            url.searchParams.get('guestUid') ??
            ''
          ).trim();
          if (!guestUid) {
            return jsonResponse({ error: 'Unauthorized' }, 401);
          }

          const res = await env.DB.prepare(
            `DELETE FROM requests WHERE id = ? AND gig_id = ? AND guest_uid = ? AND status IN ('pending', 'approved')`
          )
            .bind(requestId, gigId, guestUid)
            .run();

          if ((res.meta?.changes ?? 0) === 0) {
            return jsonResponse({ error: 'Cannot cancel request (not pending or not owner)' }, 403);
          }
          return jsonResponse({ ok: true });
        }
      }

      // 8. Guest YouTube Search Relay (with moderation check)
      if (path === '/api/searches' && request.method === 'POST') {
        const gig = await ensureGigRow(env.DB, gigId);
        const relayFresh = gig.relay_online === 1 && Date.now() - gig.relay_last_seen <= RELAY_TTL_MS;
        if (!relayFresh || gig.accepting_requests !== 1) {
          return jsonResponse({ error: 'Live YouTube search relay is currently offline.' }, 503);
        }

        const body = await readJsonBody<{ guestUid?: string; query?: string }>(request);
        const guestUid = (body.guestUid ?? request.headers.get('X-Guest-Uid') ?? '').trim().slice(0, 128);
        const searchQuery = (body.query ?? '').trim().slice(0, 120);
        if (!guestUid || searchQuery.length < 2) {
          return jsonResponse({ error: 'Query must be at least 2 characters.' }, 400);
        }

        const mod = moderateSearchQuery(searchQuery);
        if (!mod.allowed) {
          return jsonResponse({ error: mod.reason || 'Search blocked.' }, 400);
        }

        const id = crypto.randomUUID();
        const now = Date.now();
        await env.DB.prepare(
          `INSERT INTO searches (id, gig_id, guest_uid, query, status, results_json, error, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'pending', '[]', '', ?, ?)`
        )
          .bind(id, gigId, guestUid, searchQuery, now, now)
          .run();

        return jsonResponse({ id, status: 'pending' }, 201);
      }

      const searchCompleteMatch = path.match(/^\/api\/searches\/([a-zA-Z0-9_-]{1,64})\/complete$/);
      if (searchCompleteMatch && request.method === 'POST') {
        if (!(await isDjAuthorized(request, env))) {
          return jsonResponse({ error: 'Unauthorized' }, 401);
        }
        const searchId = searchCompleteMatch[1];
        const body = await readJsonBody<{
          status?: 'done' | 'error';
          results?: YouTubeSearchResult[];
          error?: string;
        }>(request);

        const status = body.status === 'error' ? 'error' : 'done';
        const results = Array.isArray(body.results) ? body.results.slice(0, 8) : [];
        const errorText = typeof body.error === 'string' ? body.error.slice(0, 200) : '';

        await env.DB.prepare(
          `UPDATE searches SET status = ?, results_json = ?, error = ?, updated_at = ?
           WHERE id = ? AND gig_id = ?`
        )
          .bind(status, JSON.stringify(results), errorText, Date.now(), searchId, gigId)
          .run();

        return jsonResponse({ ok: true });
      }

      const searchGetMatch = path.match(/^\/api\/searches\/([a-zA-Z0-9_-]{1,64})$/);
      if (searchGetMatch && request.method === 'GET') {
        const searchId = searchGetMatch[1];
        const guestUid = (
          request.headers.get('X-Guest-Uid') ??
          url.searchParams.get('guestUid') ??
          ''
        ).trim();
        const row = await env.DB.prepare(
          `SELECT * FROM searches WHERE id = ? AND gig_id = ? AND guest_uid = ?`
        )
          .bind(searchId, gigId, guestUid)
          .first<SearchRow>();

        if (!row) {
          return jsonResponse({ error: 'Search not found' }, 404);
        }
        return jsonResponse({
          id: row.id,
          status: row.status,
          results: JSON.parse(row.results_json) as YouTubeSearchResult[],
          error: row.error,
        });
      }

      return jsonResponse({ error: 'Not found' }, 404);
    } catch (err) {
      console.error(
        JSON.stringify({
          message: 'worker unhandled error',
          path,
          method: request.method,
          error: err instanceof Error ? err.message : String(err),
        })
      );
      return jsonResponse({ error: 'Internal server error' }, 500);
    }
  },
} satisfies ExportedHandler<WorkerEnv>;

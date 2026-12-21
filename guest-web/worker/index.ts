import type {
  GigPublicDoc,
  RequestStatus,
  SongRequestDoc,
  YouTubeSearchResult,
} from '@karaoke-desk/shared';

interface WorkerEnv {
  DB: D1Database;
  CATALOG_KV: KVNamespace;
  DJ_ADMIN_KEY: string;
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
  updated_at: number;
}

interface RequestRow {
  id: string;
  gig_id: string;
  guest_uid: string;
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

const VALID_STATUSES = new Set<RequestStatus>([
  'pending',
  'approved',
  'playing',
  'done',
  'declined',
]);

const RELAY_TTL_MS = 25_000;
const MAX_CATALOG_BYTES = 20 * 1024 * 1024; // 20 MiB

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Guest-Uid',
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

/**
 * Constant-time secret/PIN comparison using SHA-256 digests to avoid timing
 * or length side-channels.
 */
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

function toPublicGig(row: GigRow): GigPublicDoc {
  const relayFresh = row.relay_online === 1 && Date.now() - row.relay_last_seen <= RELAY_TTL_MS;
  return {
    djUid: 'dj',
    djName: row.dj_name,
    venueName: row.venue_name,
    acceptingRequests: row.accepting_requests === 1,
    pinRequired: row.pin_required === 1,
    relayOnline: relayFresh,
    catalogUpdatedAt: row.catalog_updated_at,
    updatedAt: row.updated_at,
  };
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

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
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

      // 2. Public Gig Metadata (GET) & DJ Gig Update (PUT)
      if (path === '/api/gig') {
        if (request.method === 'GET') {
          const row = await ensureGigRow(env.DB, gigId);
          return jsonResponse({ gig: toPublicGig(row) });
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
          const acceptingRequests =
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

          await env.DB.prepare(
            `UPDATE gigs
             SET dj_name = ?, venue_name = ?, accepting_requests = ?, pin_required = ?,
                 pin = ?, relay_online = ?, relay_last_seen = ?, updated_at = ?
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
              now,
              gigId
            )
            .run();

          const updated = await ensureGigRow(env.DB, gigId);
          console.log(JSON.stringify({ message: 'gig updated', gigId, acceptingRequests, pinRequired }));
          return jsonResponse({ gig: toPublicGig(updated), pin: updated.pin });
        }
      }

      // 3. Catalog (GET from KV with static fallback hint, PUT by DJ)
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
              'Cache-Control': 'public, max-age=20',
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
          // Validate basic catalog structure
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
          const djName = typeof parsed.djName === 'string' && parsed.djName.trim()
            ? parsed.djName.trim().slice(0, 80)
            : 'Karaoke Desk';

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

      // 4. Combined DJ Booth Poll Endpoint (1 request syncs gig + requests + pending searches + heartbeat)
      if (path === '/api/dj/poll' && request.method === 'GET') {
        if (!(await isDjAuthorized(request, env))) {
          return jsonResponse({ error: 'Unauthorized' }, 401);
        }
        const now = Date.now();
        await ensureGigRow(env.DB, gigId);
        // Update DJ heartbeat so guests know the YouTube Search Relay is live
        await env.DB.prepare(
          `UPDATE gigs SET relay_last_seen = ? WHERE gig_id = ?`
        )
          .bind(now, gigId)
          .run();

        const [gigRow, reqRows, searchRows] = await Promise.all([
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
        ]);

        return jsonResponse({
          gig: toPublicGig(gigRow),
          pin: gigRow.pin,
          requests: (reqRows.results ?? []).map(toRequestDoc),
          pendingSearches: (searchRows.results ?? []).map((s) => ({
            id: s.id,
            query: s.query,
            createdAt: s.created_at,
          })),
        });
      }

      // 5. Guest & DJ Song Requests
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

          const rows = await env.DB.prepare(
            `SELECT * FROM requests WHERE gig_id = ? AND guest_uid = ? ORDER BY created_at DESC LIMIT 50`
          )
            .bind(gigId, guestUid)
            .all<RequestRow>();
          return jsonResponse({ requests: (rows.results ?? []).map(toRequestDoc) });
        }

        if (request.method === 'POST') {
          const gig = await ensureGigRow(env.DB, gigId);
          const isDj = await isDjAuthorized(request, env);

          if (!isDj && gig.accepting_requests !== 1) {
            return jsonResponse({ error: 'Requests are currently paused by the DJ.' }, 403);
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
          if (!guestUid || !singerName || !songTitle) {
            return jsonResponse({ error: 'guestUid, singerName, and songTitle are required.' }, 400);
          }

          const id = crypto.randomUUID();
          const now = Date.now();
          const artist = (body.artist ?? '').trim().slice(0, 160);
          const trackId =
            typeof body.trackId === 'string' && body.trackId.trim()
              ? body.trackId.trim().slice(0, 64)
              : null;
          const brand = (body.brand ?? '').trim().slice(0, 60);
          const inLibrary = body.inLibrary ? 1 : 0;
          const youtubeUrl = normalizeYouTubeUrl(body.youtubeUrl);
          const youtubeTitle = (body.youtubeTitle ?? '').trim().slice(0, 200);
          const notes = (body.notes ?? '').trim().slice(0, 200);

          await env.DB.prepare(
            `INSERT INTO requests
             (id, gig_id, guest_uid, singer_name, song_title, artist, track_id, brand, in_library,
              youtube_url, youtube_title, notes, status, dj_note, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', '', ?, ?)`
          )
            .bind(
              id,
              gigId,
              guestUid,
              singerName,
              songTitle,
              artist,
              trackId,
              brand,
              inLibrary,
              youtubeUrl,
              youtubeTitle,
              notes,
              now,
              now
            )
            .run();

          console.log(JSON.stringify({ message: 'request created', gigId, requestId: id, inLibrary: Boolean(inLibrary) }));

          return jsonResponse(
            {
              request: {
                id,
                guestUid,
                singerName,
                songTitle,
                artist,
                trackId,
                brand,
                inLibrary: Boolean(inLibrary),
                youtubeUrl,
                youtubeTitle,
                notes,
                pin: '',
                status: 'pending',
                djNote: '',
                createdAt: now,
                updatedAt: now,
              } satisfies SongRequestDoc & { id: string },
            },
            201
          );
        }
      }

      // 6. Single Request Update (DJ only) or Delete (DJ or Guest canceling own pending request)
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

          return jsonResponse({ request: updated ? toRequestDoc(updated) : null });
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
            `DELETE FROM requests WHERE id = ? AND gig_id = ? AND guest_uid = ? AND status = 'pending'`
          )
            .bind(requestId, gigId, guestUid)
            .run();

          if ((res.meta?.changes ?? 0) === 0) {
            return jsonResponse({ error: 'Cannot cancel request (not pending or not owner)' }, 403);
          }
          return jsonResponse({ ok: true });
        }
      }

      // 7. Guest YouTube Search Relay (create search, poll result, DJ fulfill)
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

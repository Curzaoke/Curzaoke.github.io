import http from 'node:http';
import fs from 'node:fs';
import { net } from 'electron';
import { loadSettings } from './store';

interface InnerTubeClientProfile {
  name: string;
  clientName: string;
  clientVersion: string;
  headerClientName: string;
  userAgent: string;
  extraClientFields: Record<string, unknown>;
}

// Cascade of InnerTube clients: ANDROID_VR & IOS bypass YouTube's 2025/2026 PO-token & bot check cleanly!
const INNERTUBE_PROFILES: InnerTubeClientProfile[] = [
  {
    name: 'ANDROID_VR',
    clientName: 'ANDROID_VR',
    clientVersion: '1.60.19',
    headerClientName: '28',
    userAgent:
      'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
    extraClientFields: {
      deviceMake: 'Oculus',
      deviceModel: 'Quest 3',
      osName: 'Android',
      osVersion: '12L',
      androidSdkVersion: 32,
    },
  },
  {
    name: 'IOS',
    clientName: 'IOS',
    clientVersion: '20.10.4',
    headerClientName: '5',
    userAgent:
      'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)',
    extraClientFields: {
      deviceMake: 'Apple',
      deviceModel: 'iPhone16,2',
      osName: 'iPhone',
      osVersion: '18.3.2.22D82',
    },
  },
  {
    name: 'ANDROID',
    clientName: 'ANDROID',
    clientVersion: '20.10.38',
    headerClientName: '3',
    userAgent: 'com.google.android.youtube/20.10.38 (Linux; U; Android 11) gzip',
    extraClientFields: {
      androidSdkVersion: 30,
    },
  },
];

function readOptionalYouTubeCookieHeader(): string {
  try {
    const s = loadSettings();
    const filePath = s.ytCookiesFile?.trim();
    if (!filePath || !fs.existsSync(filePath)) return '';
    const raw = fs.readFileSync(filePath, 'utf8');
    const pairs: string[] = [];
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const cols = trimmed.split('\t');
      if (cols.length >= 7) {
        const domain = cols[0].toLowerCase();
        if (domain.includes('youtube.com') || domain.includes('google.com')) {
          pairs.push(`${cols[5]}=${cols[6]}`);
        }
      }
    }
    return pairs.join('; ');
  } catch {
    return '';
  }
}

export interface FastKaraokeAudioMeta {
  videoId: string;
  audioUrl: string;
  mimeType: string;
  contentLength: number;
  durationSec: number;
  title: string;
  userAgent: string;
}

const metaCache = new Map<string, { meta: FastKaraokeAudioMeta; expiresAt: number }>();
const audioBufferCache = new Map<
  string,
  { buffer: Buffer; mimeType: string; expiresAt: number }
>();

let previewServer: http.Server | null = null;
let previewServerPort = 0;

export function clearFastAudioCache(): void {
  metaCache.clear();
  audioBufferCache.clear();
}

export function extractVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  const m =
    trimmed.match(/[?&]v=([a-zA-Z0-9_-]{6,16})/) ??
    trimmed.match(/youtu\.be\/([a-zA-Z0-9_-]{6,16})/) ??
    trimmed.match(/shorts\/([a-zA-Z0-9_-]{6,16})/);
  return m ? m[1] : null;
}

async function tryProfileResolve(
  videoId: string,
  profile: InnerTubeClientProfile,
  cookieHeader: string
): Promise<FastKaraokeAudioMeta> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'User-Agent': profile.userAgent,
    'X-YouTube-Client-Name': profile.headerClientName,
    'X-YouTube-Client-Version': profile.clientVersion,
  };
  if (cookieHeader) {
    headers.Cookie = cookieHeader;
  }

  const res = await net.fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      videoId,
      contentCheckOk: true,
      racyCheckOk: true,
      context: {
        client: {
          clientName: profile.clientName,
          clientVersion: profile.clientVersion,
          hl: 'en',
          gl: 'GB',
          ...profile.extraClientFields,
        },
      },
    }),
  });

  if (!res.ok) {
    throw new Error(`${profile.name} HTTP ${res.status}`);
  }

  const data = (await res.json()) as {
    playabilityStatus?: { status?: string; reason?: string };
    videoDetails?: { title?: string; lengthSeconds?: string };
    streamingData?: {
      adaptiveFormats?: Array<{
        itag?: number;
        url?: string;
        mimeType?: string;
        contentLength?: string;
      }>;
      formats?: Array<{
        itag?: number;
        url?: string;
        mimeType?: string;
        contentLength?: string;
      }>;
    };
  };

  if (data.playabilityStatus?.status !== 'OK') {
    throw new Error(data.playabilityStatus?.reason || `${profile.name} unavailable`);
  }

  const adaptive = data.streamingData?.adaptiveFormats ?? [];
  const combined = data.streamingData?.formats ?? [];

  // Prefer lightweight M4A audio-only (itag 139 = ~48kbps tiny, 140 = ~128kbps crisp), fallback to 18
  const picked =
    adaptive.find((f) => f.itag === 139 && f.url) ??
    adaptive.find((f) => f.itag === 140 && f.url) ??
    adaptive.find((f) => f.mimeType?.startsWith('audio/mp4') && f.url) ??
    combined.find((f) => f.itag === 18 && f.url) ??
    combined.find((f) => Boolean(f.url));

  if (!picked?.url) {
    throw new Error(`${profile.name}: no direct audio stream`);
  }

  return {
    videoId,
    audioUrl: picked.url,
    mimeType: picked.mimeType?.split(';')[0] || 'audio/mp4',
    contentLength: Number(picked.contentLength) || 0,
    durationSec: Number(data.videoDetails?.lengthSeconds) || 180,
    title: data.videoDetails?.title || '',
    userAgent: profile.userAgent,
  };
}

/**
 * Pure-JS YouTube InnerTube audio resolver (~0.3–0.6 seconds!).
 * Cascades ANDROID_VR -> IOS -> ANDROID (with optional saved YouTube session cookies)
 * to avoid "Sign in to confirm you're not a bot" errors on karaoke audio previews!
 */
export async function resolveFastKaraokeAudio(
  videoIdOrUrl: string
): Promise<FastKaraokeAudioMeta> {
  const videoId = extractVideoId(videoIdOrUrl);
  if (!videoId) {
    throw new Error('Invalid YouTube video URL or ID');
  }

  const cached = metaCache.get(videoId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.meta;
  }

  const cookieHeader = readOptionalYouTubeCookieHeader();
  let lastErr: Error | null = null;

  for (const profile of INNERTUBE_PROFILES) {
    try {
      const meta = await tryProfileResolve(videoId, profile, cookieHeader);
      metaCache.set(videoId, {
        meta,
        expiresAt: Date.now() + 20 * 60 * 1000,
      });
      return meta;
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
    }
  }

  throw lastErr ?? new Error('Could not resolve karaoke audio stream');
}

/**
 * Fetches ONLY the first ~350 KB (~55s of 48kbps M4A audio, including MP4 init header)
 * using an explicit bounded HTTP Range header (matching client User-Agent to avoid 403!).
 */
export async function fetchFastKaraokeAudioBuffer(videoId: string): Promise<{
  buffer: Buffer;
  mimeType: string;
}> {
  const cached = audioBufferCache.get(videoId);
  if (cached && cached.expiresAt > Date.now()) {
    return { buffer: cached.buffer, mimeType: cached.mimeType };
  }

  const meta = await resolveFastKaraokeAudio(videoId);
  const sliceEnd = meta.contentLength > 0 ? Math.min(meta.contentLength - 1, 360_447) : 360_447;
  const res = await net.fetch(meta.audioUrl, {
    headers: {
      'User-Agent': meta.userAgent,
      Range: `bytes=0-${sliceEnd}`,
    },
  });
  if (!res.ok) {
    metaCache.delete(videoId);
    const freshMeta = await resolveFastKaraokeAudio(videoId);
    const retryEnd =
      freshMeta.contentLength > 0 ? Math.min(freshMeta.contentLength - 1, 360_447) : 360_447;
    const retryRes = await net.fetch(freshMeta.audioUrl, {
      headers: {
        'User-Agent': freshMeta.userAgent,
        Range: `bytes=0-${retryEnd}`,
      },
    });
    if (!retryRes.ok) {
      throw new Error(`Audio slice failed (HTTP ${retryRes.status})`);
    }
    const retryBuf = Buffer.from(await retryRes.arrayBuffer());
    cacheAudioBuffer(videoId, retryBuf, freshMeta.mimeType);
    return { buffer: retryBuf, mimeType: freshMeta.mimeType };
  }

  const buffer = Buffer.from(await res.arrayBuffer());
  cacheAudioBuffer(videoId, buffer, meta.mimeType);
  return { buffer, mimeType: meta.mimeType };
}

function cacheAudioBuffer(videoId: string, buffer: Buffer, mimeType: string): void {
  if (audioBufferCache.size >= 25) {
    const oldestKey = audioBufferCache.keys().next().value;
    if (oldestKey) audioBufferCache.delete(oldestKey);
  }
  audioBufferCache.set(videoId, {
    buffer,
    mimeType,
    expiresAt: Date.now() + 15 * 60 * 1000,
  });
}

export async function ensureLocalAudioPreviewServer(): Promise<number> {
  if (previewServer && previewServerPort > 0) return previewServerPort;

  return new Promise<number>((resolve, reject) => {
    previewServer = http.createServer(async (req, res) => {
      try {
        const parsed = new URL(req.url || '/', 'http://127.0.0.1');
        if (parsed.pathname !== '/preview') {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        const vid = parsed.searchParams.get('v') || '';
        const { buffer, mimeType } = await fetchFastKaraokeAudioBuffer(vid);
        const total = buffer.byteLength;
        const rangeHeader = req.headers.range;

        if (rangeHeader) {
          const m = rangeHeader.match(/bytes=(\d*)-(\d*)/);
          if (m) {
            const start = m[1] ? Number(m[1]) : 0;
            const end = m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
            if (start >= total || start > end) {
              res.writeHead(416, {
                'Content-Range': `bytes */${total}`,
                'Access-Control-Allow-Origin': '*',
              });
              res.end();
              return;
            }
            const chunk = buffer.subarray(start, end + 1);
            res.writeHead(206, {
              'Content-Type': mimeType || 'audio/mp4',
              'Content-Range': `bytes ${start}-${end}/${total}`,
              'Content-Length': String(chunk.byteLength),
              'Accept-Ranges': 'bytes',
              'Cache-Control': 'no-store',
              'Access-Control-Allow-Origin': '*',
            });
            res.end(chunk);
            return;
          }
        }

        res.writeHead(200, {
          'Content-Type': mimeType || 'audio/mp4',
          'Content-Length': String(total),
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-store',
          'Access-Control-Allow-Origin': '*',
        });
        res.end(buffer);
      } catch (err) {
        res.writeHead(502, { 'Content-Type': 'text/plain', 'Access-Control-Allow-Origin': '*' });
        res.end(err instanceof Error ? err.message : 'Preview unavailable');
      }
    });

    previewServer.on('error', reject);
    previewServer.listen(0, '127.0.0.1', () => {
      const addr = previewServer?.address();
      if (addr && typeof addr === 'object') {
        previewServerPort = addr.port;
        resolve(previewServerPort);
      } else {
        reject(new Error('Could not bind local audio preview port'));
      }
    });
  });
}

export async function getLocalProxyKaraokeAudioUrl(youtubeUrl: string): Promise<{
  streamUrl: string;
  title: string;
  durationSec: number;
}> {
  const meta = await resolveFastKaraokeAudio(youtubeUrl);
  await fetchFastKaraokeAudioBuffer(meta.videoId);
  const port = await ensureLocalAudioPreviewServer();
  return {
    streamUrl: `http://127.0.0.1:${port}/preview?v=${encodeURIComponent(meta.videoId)}&t=${Date.now()}`,
    title: meta.title,
    durationSec: meta.durationSec,
  };
}

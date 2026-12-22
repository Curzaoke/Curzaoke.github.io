import http from 'node:http';
import { net } from 'electron';

const ANDROID_CLIENT_VERSION = '20.10.38';
const ANDROID_UA = `com.google.android.youtube/${ANDROID_CLIENT_VERSION} (Linux; U; Android 11) gzip`;

export interface FastKaraokeAudioMeta {
  videoId: string;
  audioUrl: string;
  mimeType: string;
  contentLength: number;
  durationSec: number;
  title: string;
}

const metaCache = new Map<string, { meta: FastKaraokeAudioMeta; expiresAt: number }>();
const audioBufferCache = new Map<
  string,
  { buffer: Buffer; mimeType: string; expiresAt: number }
>();

let previewServer: http.Server | null = null;
let previewServerPort = 0;

export function extractVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  const m =
    trimmed.match(/[?&]v=([a-zA-Z0-9_-]{6,16})/) ??
    trimmed.match(/youtu\.be\/([a-zA-Z0-9_-]{6,16})/) ??
    trimmed.match(/shorts\/([a-zA-Z0-9_-]{6,16})/);
  return m ? m[1] : null;
}

/**
 * Pure-JS YouTube Android InnerTube audio resolver (~0.3–0.6 seconds!).
 * Zero yt-dlp cold start, zero PyInstaller unpacking, zero JS runtime!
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

  const res = await net.fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': ANDROID_UA,
      'X-YouTube-Client-Name': '3',
      'X-YouTube-Client-Version': ANDROID_CLIENT_VERSION,
    },
    body: JSON.stringify({
      videoId,
      contentCheckOk: true,
      racyCheckOk: true,
      context: {
        client: {
          clientName: 'ANDROID',
          clientVersion: ANDROID_CLIENT_VERSION,
          androidSdkVersion: 30,
          hl: 'en',
          gl: 'GB',
        },
      },
    }),
  });

  if (!res.ok) {
    throw new Error(`YouTube player HTTP ${res.status}`);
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
    throw new Error(data.playabilityStatus?.reason || 'YouTube track unavailable');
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
    throw new Error('No direct audio stream available for this video');
  }

  const meta: FastKaraokeAudioMeta = {
    videoId,
    audioUrl: picked.url,
    mimeType: picked.mimeType?.split(';')[0] || 'audio/mp4',
    contentLength: Number(picked.contentLength) || 0,
    durationSec: Number(data.videoDetails?.lengthSeconds) || 180,
    title: data.videoDetails?.title || '',
  };

  metaCache.set(videoId, {
    meta,
    expiresAt: Date.now() + 20 * 60 * 1000,
  });
  return meta;
}

/**
 * Fetches ONLY the first ~350 KB (~55s of 48kbps M4A audio, including MP4 init header)
 * using an explicit bounded HTTP Range header (required by YouTube Android itag 139 to avoid 403!).
 * Cached in memory for 15 mins (max 25 tracks) so local <audio> seeking is 0ms and never hits 403!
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
      'User-Agent': ANDROID_UA,
      Range: `bytes=0-${sliceEnd}`,
    },
  });
  if (!res.ok) {
    // Retry once after invalidating cached signed URL in case it expired
    metaCache.delete(videoId);
    const freshMeta = await resolveFastKaraokeAudio(videoId);
    const retryEnd =
      freshMeta.contentLength > 0 ? Math.min(freshMeta.contentLength - 1, 360_447) : 360_447;
    const retryRes = await net.fetch(freshMeta.audioUrl, {
      headers: {
        'User-Agent': ANDROID_UA,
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

/**
 * Local loopback streaming server inside Electron main process.
 * Serves HTTP 206/200 directly from the bounded 350 KB in-memory M4A buffer
 * so Chromium's open-ended `Range: bytes=0-` NEVER hits YouTube with a 403!
 */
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
        res.writeHead(502, { 'Content-Type': 'text/plain' });
        res.end(err instanceof Error ? err.message : 'Preview stream error');
      }
    });

    previewServer.on('error', reject);
    previewServer.listen(0, '127.0.0.1', () => {
      const addr = previewServer?.address();
      if (addr && typeof addr === 'object') {
        previewServerPort = addr.port;
        resolve(previewServerPort);
      } else {
        reject(new Error('Could not bind local audio preview server'));
      }
    });
  });
}

export async function getLocalProxyKaraokeAudioUrl(youtubeUrl: string): Promise<{
  streamUrl: string;
  title: string;
  durationSec: number;
}> {
  const videoId = extractVideoId(youtubeUrl);
  if (!videoId) {
    throw new Error('Invalid YouTube URL');
  }
  // Pre-fetch the 350 KB bounded M4A buffer right now so <audio> playback starts in 0ms!
  const [port, meta] = await Promise.all([
    ensureLocalAudioPreviewServer(),
    resolveFastKaraokeAudio(videoId),
    fetchFastKaraokeAudioBuffer(videoId),
  ]);
  return {
    streamUrl: `http://127.0.0.1:${port}/preview?v=${encodeURIComponent(meta.videoId)}&t=${Date.now()}`,
    title: meta.title,
    durationSec: meta.durationSec,
  };
}

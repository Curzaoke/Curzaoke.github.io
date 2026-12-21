import { net } from 'electron';
import type { YouTubeSearchResult } from '@karaoke-desk/shared';

const KARAOKE_CHANNEL_HINTS = [
  'karaoke',
  'sing king',
  'karafun',
  'stingray',
  'sunfly',
  'cc karaoke',
  'zoom karaoke',
  'karaoke version',
];

function scoreKaraokeRelevance(title: string, channel: string): number {
  const t = title.toLowerCase();
  const c = channel.toLowerCase();
  let score = 0;
  if (t.includes('karaoke')) score += 5;
  if (t.includes('lyrics')) score += 2;
  if (t.includes('instrumental')) score += 1;
  if (KARAOKE_CHANNEL_HINTS.some((hint) => c.includes(hint))) score += 4;
  return score;
}

interface RawVideoRenderer {
  videoId?: string;
  title?: { runs?: Array<{ text?: string }>; simpleText?: string };
  ownerText?: { runs?: Array<{ text?: string }> };
  longBylineText?: { runs?: Array<{ text?: string }> };
  lengthText?: { simpleText?: string };
  thumbnail?: { thumbnails?: Array<{ url?: string }> };
}

function extractVideoRenderers(node: unknown, out: RawVideoRenderer[]): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) {
      extractVideoRenderers(item, out);
      if (out.length >= 20) return;
    }
    return;
  }
  const obj = node as Record<string, unknown>;
  if (obj.videoRenderer && typeof obj.videoRenderer === 'object') {
    out.push(obj.videoRenderer as RawVideoRenderer);
    if (out.length >= 20) return;
  }
  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object') {
      extractVideoRenderers(val, out);
      if (out.length >= 20) return;
    }
  }
}

function extractInitialDataJson(html: string): unknown | null {
  const markers = [
    'var ytInitialData = ',
    'window["ytInitialData"] = ',
    'ytInitialData = ',
  ];

  for (const marker of markers) {
    const startIdx = html.indexOf(marker);
    if (startIdx === -1) continue;
    const jsonStart = html.indexOf('{', startIdx + marker.length);
    if (jsonStart === -1) continue;

    // Walk balanced braces while respecting JSON strings
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = jsonStart; i < html.length; i++) {
      const ch = html[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === '{') {
        depth++;
      } else if (ch === '}') {
        depth--;
        if (depth === 0) {
          const slice = html.slice(jsonStart, i + 1);
          try {
            return JSON.parse(slice);
          } catch {
            break;
          }
        }
      }
    }
  }
  return null;
}

/**
 * Zero-dependency YouTube karaoke search using Electron's native net.fetch.
 * No cheerio, no dynamic require issues in packaged .exe builds, and respects
 * Windows OS TLS certificates & proxy settings natively.
 */
export async function searchYouTubeKaraoke(
  rawQuery: string,
  limit = 8
): Promise<YouTubeSearchResult[]> {
  const trimmed = rawQuery.trim();
  if (trimmed.length < 2) return [];

  const queryWithKaraoke = /\bkaraoke\b/i.test(trimmed) ? trimmed : `${trimmed} karaoke`;
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(queryWithKaraoke)}&hl=en&gl=GB`;

  const res = await net.fetch(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
      'Accept-Language': 'en-GB,en;q=0.9',
    },
  });

  if (!res.ok) {
    throw new Error(`YouTube search returned HTTP ${res.status}`);
  }

  const html = await res.text();
  const initialData = extractInitialDataJson(html);
  if (!initialData) {
    return [];
  }

  const renderers: RawVideoRenderer[] = [];
  extractVideoRenderers(initialData, renderers);

  const seen = new Set<string>();
  const mapped: Array<YouTubeSearchResult & { _score: number }> = [];

  for (const r of renderers) {
    const videoId = r.videoId?.trim();
    if (!videoId || seen.has(videoId)) continue;
    seen.add(videoId);

    const title =
      r.title?.runs?.map((x) => x.text ?? '').join('') || r.title?.simpleText || '';
    const channel =
      r.ownerText?.runs?.[0]?.text || r.longBylineText?.runs?.[0]?.text || '';
    const duration = r.lengthText?.simpleText || '';
    const thumbs = r.thumbnail?.thumbnails ?? [];
    const thumbnail = thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

    if (!title) continue;

    mapped.push({
      videoId,
      title,
      channel,
      duration,
      thumbnail,
      url: `https://www.youtube.com/watch?v=${videoId}`,
      _score: scoreKaraokeRelevance(title, channel),
    });
  }

  mapped.sort((a, b) => b._score - a._score);
  return mapped.slice(0, limit).map(({ _score: _omit, ...item }) => item);
}

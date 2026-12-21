import ytSearch from 'yt-search';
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

export async function searchYouTubeKaraoke(
  rawQuery: string,
  limit = 8
): Promise<YouTubeSearchResult[]> {
  const trimmed = rawQuery.trim();
  if (trimmed.length < 2) return [];

  const queryWithKaraoke = /\bkaraoke\b/i.test(trimmed) ? trimmed : `${trimmed} karaoke`;
  const res = await ytSearch(queryWithKaraoke);
  const videos = (res.videos ?? []).slice(0, 16);

  const mapped: Array<YouTubeSearchResult & { _score: number }> = videos
    .filter((v) => v.videoId && v.url)
    .map((v) => ({
      videoId: v.videoId,
      title: v.title ?? '',
      channel: v.author?.name ?? '',
      duration: v.timestamp ?? '',
      thumbnail: v.thumbnail ?? '',
      url: v.url,
      _score: scoreKaraokeRelevance(v.title ?? '', v.author?.name ?? ''),
    }));

  mapped.sort((a, b) => b._score - a._score);

  return mapped.slice(0, limit).map(({ _score: _ignore, ...item }) => item);
}

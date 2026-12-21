import type { PublicTrack } from '@karaoke-desk/shared';
import { normalizeForSearch } from '@karaoke-desk/shared';

export interface IndexedTrack {
  track: PublicTrack;
  artistNorm: string;
  titleNorm: string;
  combined: string;
}

export function buildSearchIndex(tracks: PublicTrack[]): IndexedTrack[] {
  return tracks.map((track) => {
    const artistNorm = normalizeForSearch(track.artist);
    const titleNorm = normalizeForSearch(track.title);
    return {
      track,
      artistNorm,
      titleNorm,
      combined: `${artistNorm} ${titleNorm}`.trim(),
    };
  });
}

/**
 * Lightweight 1-edit fuzzy matcher for words >= 4 chars so minor pub-lighting
 * typos like "bohemain" or "brightsde" still match.
 */
function isWithinOneEdit(token: string, word: string): boolean {
  const lenDiff = Math.abs(token.length - word.length);
  if (lenDiff > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < token.length && j < word.length) {
    if (token[i] === word[j]) {
      i++;
      j++;
      continue;
    }
    edits++;
    if (edits > 1) return false;
    if (token.length > word.length) {
      i++;
    } else if (word.length > token.length) {
      j++;
    } else {
      i++;
      j++;
    }
  }
  return true;
}

function tokenMatches(token: string, combined: string, words: string[]): number {
  if (combined.includes(token)) {
    // Prefix of any word gets a stronger score
    if (words.some((w) => w.startsWith(token))) return 3;
    return 2;
  }
  if (token.length >= 4) {
    if (words.some((w) => w.length >= 4 && isWithinOneEdit(token, w))) {
      return 1;
    }
  }
  return 0;
}

export function searchTracks(
  index: IndexedTrack[],
  rawQuery: string,
  limit = 60
): PublicTrack[] {
  const query = normalizeForSearch(rawQuery);
  if (!query) {
    return index.slice(0, limit).map((item) => item.track);
  }

  const tokens = query.split(' ').filter(Boolean);
  const scored: Array<{ track: PublicTrack; score: number }> = [];

  for (let i = 0; i < index.length; i++) {
    const item = index[i];
    let score = 0;
    let matchedAll = true;
    let words: string[] | null = null;

    for (let t = 0; t < tokens.length; t++) {
      const token = tokens[t];
      // Fast path: direct substring check before splitting words
      if (item.combined.includes(token)) {
        if (item.titleNorm.startsWith(token) || item.artistNorm.startsWith(token)) {
          score += 5;
        } else {
          score += 3;
        }
        continue;
      }
      if (token.length < 4) {
        matchedAll = false;
        break;
      }
      if (!words) words = item.combined.split(' ');
      const m = tokenMatches(token, item.combined, words);
      if (m === 0) {
        matchedAll = false;
        break;
      }
      score += m;
    }

    if (!matchedAll) continue;

    // Exact phrase boost
    if (item.titleNorm === query || item.artistNorm === query) {
      score += 20;
    } else if (item.titleNorm.includes(query) || item.artistNorm.includes(query)) {
      score += 8;
    }

    scored.push({ track: item.track, score });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.track.artist.localeCompare(b.track.artist) || a.track.title.localeCompare(b.track.title);
  });

  return scored.slice(0, limit).map((s) => s.track);
}

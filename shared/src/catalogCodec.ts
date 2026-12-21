import type {
  CompactCatalogFile,
  CompactTrackTuple,
  DecodedCatalog,
  LocalTrack,
  PublicTrack,
} from './types.js';

export function encodeCatalog(
  tracks: Array<Pick<LocalTrack | PublicTrack, 'id' | 'artist' | 'title' | 'brand'>>,
  djName: string,
  updatedAt = new Date().toISOString()
): CompactCatalogFile {
  const sorted = [...tracks].sort((a, b) => {
    const artistCmp = a.artist.localeCompare(b.artist, undefined, { sensitivity: 'base' });
    if (artistCmp !== 0) return artistCmp;
    return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
  });

  const tuples: CompactTrackTuple[] = sorted.map((t) => [
    t.id,
    t.artist,
    t.title,
    t.brand ?? '',
  ]);

  return {
    version: 1,
    djName,
    updatedAt,
    totalTracks: tuples.length,
    tracks: tuples,
  };
}

export function decodeCatalog(raw: unknown): DecodedCatalog {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid catalog payload');
  }
  const data = raw as Partial<CompactCatalogFile>;
  if (data.version !== 1 || !Array.isArray(data.tracks)) {
    throw new Error('Unsupported catalog format or version');
  }

  const tracks: PublicTrack[] = [];
  for (const row of data.tracks) {
    if (!Array.isArray(row) || row.length < 3) continue;
    tracks.push({
      id: String(row[0] ?? ''),
      artist: String(row[1] ?? ''),
      title: String(row[2] ?? ''),
      brand: String(row[3] ?? ''),
    });
  }

  return {
    version: 1,
    djName: typeof data.djName === 'string' && data.djName.trim() ? data.djName : 'Karaoke Desk',
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : '',
    totalTracks: tracks.length,
    tracks,
  };
}

/**
 * Normalizes text for fast, accent- and punctuation-insensitive search.
 */
export function normalizeForSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

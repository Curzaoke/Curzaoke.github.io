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

export interface GroupedTrack<T extends PublicTrack = PublicTrack> {
  key: string;
  primary: T;
  variants: T[];
  brands: string[];
}

const PREFERRED_BRAND_ORDER = [
  'sunfly',
  'zoom',
  'sound choice',
  'karaoke version',
  'karafun',
  'sing king',
  'stingray',
  'chartbuster',
  'pop hits monthly',
  'pioneer',
];

function scoreTrackVariant<T extends PublicTrack>(track: T): number {
  let score = 0;
  const maybeFormat = (track as Partial<LocalTrack>).format;
  if (maybeFormat === 'mp4' || maybeFormat === 'mkv') score += 20;
  else if (maybeFormat === 'mp3+cdg' || maybeFormat === 'zip') score += 12;

  const b = normalizeForSearch(track.brand || '');
  if (b) {
    score += 4;
    const idx = PREFERRED_BRAND_ORDER.findIndex((p) => b.includes(p));
    if (idx !== -1) score += 25 - idx;
  }
  // Prefer cleaner title without extra clutter brackets
  if (!/[\[\(].*[\]\)]/.test(track.title)) score += 3;
  return score;
}

/**
 * Generates a canonical artist+title key that collapses duplicates from
 * different karaoke providers (Sunfly, Zoom, Sound Choice, KaraFun, etc.)
 * and leading "The " artist differences into one clean song entry.
 */
export function makeSongGroupKey(artist: string, title: string): string {
  const cleanArtist = normalizeForSearch(artist).replace(/^the\s+/, '');
  const cleanTitle = normalizeForSearch(
    title
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(
        /\((?:karaoke|vocal|vocals|instrumental|with\s+lyrics|lyrics|hd|hq|4k|w\s*vocals|no\s*vocals|backing\s*track|multiplex|guide|version)[^)]*\)/gi,
        ' '
      )
  );
  return `${cleanArtist}|${cleanTitle}`;
}

/**
 * Bunches duplicate copies of the same song across different karaoke providers
 * into a single grouped entry while keeping every provider variant accessible.
 */
export function groupDuplicateTracks<T extends PublicTrack>(tracks: T[]): GroupedTrack<T>[] {
  const map = new Map<string, T[]>();
  for (let i = 0; i < tracks.length; i++) {
    const t = tracks[i];
    const key = makeSongGroupKey(t.artist, t.title);
    const list = map.get(key);
    if (list) {
      list.push(t);
    } else {
      map.set(key, [t]);
    }
  }

  const groups: GroupedTrack<T>[] = [];
  for (const [key, variants] of map.entries()) {
    if (variants.length > 1) {
      variants.sort((a, b) => scoreTrackVariant(b) - scoreTrackVariant(a));
    }
    const brandSet = new Set<string>();
    for (const v of variants) {
      const b = v.brand?.trim();
      if (b) brandSet.add(b);
    }
    groups.push({
      key,
      primary: variants[0],
      variants,
      brands: Array.from(brandSet),
    });
  }

  groups.sort((a, b) => {
    const ac = a.primary.artist.localeCompare(b.primary.artist, undefined, { sensitivity: 'base' });
    if (ac !== 0) return ac;
    return a.primary.title.localeCompare(b.primary.title, undefined, { sensitivity: 'base' });
  });

  return groups;
}

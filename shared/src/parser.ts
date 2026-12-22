import type { TrackFormat } from './types.js';

export interface ParsedTrackMeta {
  artist: string;
  title: string;
  brand: string;
  discId: string;
}

const KNOWN_BRAND_PREFIXES: Record<string, string> = {
  SC: 'Sound Choice',
  SF: 'Sunfly',
  CB: 'Chartbuster',
  DK: 'DK Karaoke',
  KV: 'Karaoke Version',
  KF: 'KaraFun',
  ZOOM: 'Zoom',
  ZM: 'Zoom',
  PHM: 'Pop Hits Monthly',
  THM: 'Top Hits Monthly',
  LG: 'Legends',
  MM: 'Music Maestro',
  PI: 'Pioneer',
  PR: 'Pro Burn',
  SBI: 'SBI Karaoke',
  MRH: 'MRH Karaoke',
  SGB: 'Singing Machine',
  KAR: 'Karaoke',
  EKP: 'Easy Karaoke',
  SYB: 'Sybersound',
};

/**
 * Matches common karaoke disc/track catalog codes such as:
 * SC8123-04, SF123-01, CB60123-12, ZOOM-045, KV1234, ZMP012-03
 */
const DISC_ID_REGEX = /^([A-Z]{2,5}\d{2,6}(?:[-_]\d{1,3})?)$/i;

/**
 * Matches trailing tags like [Sunfly], (Karaoke Version), [KV], (Official Karaoke)
 */
const TRAILING_TAG_REGEX = /\s*(?:\[([^\]]+)\]|\(([^)]+)\))\s*$/;

const NOISE_TAGS = new Set([
  'karaoke',
  'karaoke version',
  'instrumental',
  'with lyrics',
  'lyrics',
  'hd',
  'hq',
  '4k',
  '1080p',
  '720p',
  'cdg',
  'mp3+g',
  'mp3g',
  'official',
  'official karaoke',
  'backing track',
]);

export function cleanSegment(value: string): string {
  return value
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function inferBrandFromDiscId(discId: string): string {
  const match = discId.toUpperCase().match(/^([A-Z]{2,5})\d/);
  if (!match) return '';
  const prefix = match[1];
  return KNOWN_BRAND_PREFIXES[prefix] ?? prefix;
}

/**
 * Strips known karaoke noise tags (e.g. "[Karaoke]", "(HD)") while capturing
 * recognizable brand tags (e.g. "[Sunfly]", "[KV]").
 */
function extractTrailingTags(input: string): { cleaned: string; brand: string } {
  let working = input.trim();
  let brand = '';

  for (let i = 0; i < 4; i++) {
    const match = working.match(TRAILING_TAG_REGEX);
    if (!match) break;
    const rawTag = cleanSegment(match[1] ?? match[2] ?? '');
    const lower = rawTag.toLowerCase();

    if (NOISE_TAGS.has(lower)) {
      if (lower === 'karaoke version' && !brand) {
        brand = 'Karaoke Version';
      }
      working = working.slice(0, match.index).trim();
      continue;
    }

    const upper = rawTag.toUpperCase();
    if (KNOWN_BRAND_PREFIXES[upper]) {
      if (!brand) brand = KNOWN_BRAND_PREFIXES[upper];
      working = working.slice(0, match.index).trim();
      continue;
    }

    // Check if the tag matches a known brand name directly
    const matchedBrand = Object.values(KNOWN_BRAND_PREFIXES).find(
      (b) => b.toLowerCase() === lower
    );
    if (matchedBrand) {
      if (!brand) brand = matchedBrand;
      working = working.slice(0, match.index).trim();
      continue;
    }

    // If it's a bracketed tag like [CustomBrand], treat it as brand; keep parenthetical song subtitles like (Acoustic)
    if (match[1] && rawTag.length <= 28) {
      if (!brand) brand = rawTag;
      working = working.slice(0, match.index).trim();
      continue;
    }

    break;
  }

  return { cleaned: working, brand };
}

/**
 * Parses a karaoke filename (without extension) and optional parent folder name
 * into structured { artist, title, brand, discId }.
 */
export function parseKaraokeFilename(
  baseName: string,
  parentFolderName = ''
): ParsedTrackMeta {
  const { cleaned: rawCleaned, brand: tagBrand } = extractTrailingTags(baseName);
  // Also repair any previously-downloaded files containing leftover "(Karaoke Version)" fragments like "Version) On Screen"
  const cleaned = rawCleaned
    .replace(/\bversion\)\s*(?:lyrics\s*)?(?:on\s*screen)?/gi, '')
    .replace(/\(\s*\)|\[\s*\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  let discId = '';
  let brand = tagBrand;

  // Split on standard " - " delimiter (also handles en-dash / em-dash)
  const parts = cleaned
    .split(/\s+[-–—]\s+/)
    .map(cleanSegment)
    .filter(Boolean);

  if (parts.length >= 3) {
    // Pattern A: "SC8123-04 - Artist - Title"
    if (DISC_ID_REGEX.test(parts[0])) {
      discId = parts[0].toUpperCase();
      if (!brand) brand = inferBrandFromDiscId(discId);
      return {
        artist: parts[1],
        title: parts.slice(2).join(' - '),
        brand,
        discId,
      };
    }

    // Pattern B: "Artist - Title - SC8123-04"
    const last = parts[parts.length - 1];
    if (DISC_ID_REGEX.test(last)) {
      discId = last.toUpperCase();
      if (!brand) brand = inferBrandFromDiscId(discId);
      return {
        artist: parts[0],
        title: parts.slice(1, -1).join(' - '),
        brand,
        discId,
      };
    }

    // Pattern C: "Artist - Title - Brand/Subtitle"
    return {
      artist: parts[0],
      title: parts.slice(1).join(' - '),
      brand,
      discId,
    };
  }

  if (parts.length === 2) {
    // Check if part 0 starts with a disc ID separated by space: "SC8123-04 Artist - Title"
    const leadingDisc = parts[0].match(/^([A-Z]{2,5}\d{2,6}(?:[-_]\d{1,3})?)\s+(.+)$/i);
    if (leadingDisc) {
      discId = leadingDisc[1].toUpperCase();
      if (!brand) brand = inferBrandFromDiscId(discId);
      return {
        artist: cleanSegment(leadingDisc[2]),
        title: parts[1],
        brand,
        discId,
      };
    }

    // If part 0 is purely a disc ID: "SC8123-04 - Title"
    if (DISC_ID_REGEX.test(parts[0])) {
      discId = parts[0].toUpperCase();
      if (!brand) brand = inferBrandFromDiscId(discId);
      return {
        artist: cleanSegment(parentFolderName) || 'Unknown Artist',
        title: parts[1],
        brand,
        discId,
      };
    }

    return {
      artist: parts[0],
      title: parts[1],
      brand,
      discId,
    };
  }

  // Fallback when there is no " - " separator:
  // Try "Artist_Title" or parent folder as artist
  const single = parts[0] ?? cleanSegment(cleaned);
  const parentClean = cleanSegment(parentFolderName);
  const genericFolders = new Set([
    'karaoke',
    'songs',
    'tracks',
    'music',
    'downloads',
    '_new requests',
    'new requests',
    'requests',
    'cdg',
    'mp4',
    'zip',
  ]);

  const artistFromFolder =
    parentClean && !genericFolders.has(parentClean.toLowerCase())
      ? parentClean
      : 'Unknown Artist';

  return {
    artist: artistFromFolder,
    title: single || baseName,
    brand,
    discId,
  };
}

const KNOWN_YT_KARAOKE_CHANNELS_RX =
  /\b(sing\s*king|karafun|zoom\s*karaoke|sunfly|stingray|cc\s*karaoke|mr\s*entertainer|lucky\s*voice|party\s*tyme|karaoke\s*version|karaoke\s*songs|pro\s*karaoke|backing\s*tracks?|official\s*karaoke|karaoke\s*channel)\b/i;

const PAREN_NOISE_RX =
  /\b(karaoke|lyrics?|instrumental|backing\s*track|in\s+the\s+style\s+of|official|audio|video|hd|hq|4k|1080p|720p|higher\s*key|lower\s*key|male\s*key|female\s*key|key\s*[+-]?\d+|no\s+guide|with\s+vocals|guide\s+melody|piano\s*karaoke|acoustic\s*karaoke|sing\s*king|karafun|sunfly|zoom|stingray|version)\b/i;

/**
 * Cleans messy YouTube karaoke video titles (e.g.
 * "Queen - Bohemian Rhapsody (Karaoke Version) | Sing King" or
 * "Pink Pony Club (Karaoke with Lyrics) by Chappell Roan") into clean
 * { artist, title } fields for the DJ queue & VirtualDJ playlist.
 */
export function cleanYouTubeKaraokeTitle(
  rawTitle: string,
  channel = ''
): { artist: string; title: string } {
  let working = rawTitle
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\u200b/g, '')
    .trim();

  // 1. Strip everything after pipe `|`, bullet `•`, or `//` (typically "| Sing King Karaoke", "| Lower Key", etc.)
  working = working.split(/\s*(?:\||•|\/\/)\s*/)[0]?.trim() ?? working;

  // 2. Strip leading prefixes like "Karaoke:", "Karaoke -", "Sing King -"
  working = working.replace(/^(?:karaoke|sing\s*king|karafun)\s*[:\-–—]\s*/i, '').trim();

  // 3. Remove parenthetical & bracketed karaoke noise tags while keeping legit song subtitles like "(Acoustic)" or "(Duet)"
  working = working.replace(/\s*[\(\[【（]([^\)\]】）]*)[\)\]】）]\s*/g, (full, inner: string) => {
    const cleanInner = inner.trim();
    if (!cleanInner) return ' ';
    if (PAREN_NOISE_RX.test(cleanInner)) return ' ';
    return ` (${cleanInner}) `;
  });

  // 4. Remove trailing unparenthesized channel / karaoke noise segments after dashes
  const rawSegments = working
    .split(/\s+[-–—]\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const channelLower = channel.trim().toLowerCase();
  const filteredSegments = rawSegments.filter((seg) => {
    const lower = seg.toLowerCase();
    if (channelLower && (lower === channelLower || channelLower.includes(lower))) {
      return false;
    }
    if (
      /^(karaoke(\s+version)?|with\s+lyrics|lyrics|instrumental|official\s+karaoke|hd|hq|4k)$/i.test(
        seg
      )
    ) {
      return false;
    }
    if (KNOWN_YT_KARAOKE_CHANNELS_RX.test(seg) && seg.length <= 36) {
      return false;
    }
    return true;
  });

  const stripLooseNoise = (s: string): string =>
    s
      .replace(/\b(karaoke\s+version|karaoke\s+with\s+lyrics|with\s+lyrics|official\s+karaoke|karaoke)\b/gi, '')
      .replace(/\(\s*\)|\[\s*\]/g, '')
      .replace(/^[\s\-–—:]+|[\s\-–—:]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();

  if (filteredSegments.length >= 2) {
    const first = stripLooseNoise(filteredSegments[0]);
    const rest = stripLooseNoise(filteredSegments.slice(1).join(' - '));
    // Handle "Title - Artist (Karaoke)" vs standard "Artist - Title"
    if (first && rest) {
      return { artist: first, title: rest };
    }
    const fallback = first || rest;
    return { artist: '', title: fallback || rawTitle.trim() };
  }

  const single = stripLooseNoise(filteredSegments[0] ?? working);

  // 5. Handle "Song Title by Artist" (common on YouTube karaoke uploads)
  const byMatch = single.match(/^(.+?)\s+by\s+(.+)$/i);
  if (byMatch) {
    const title = stripLooseNoise(byMatch[1]);
    const artist = stripLooseNoise(byMatch[2]);
    if (title && artist) {
      return { artist, title };
    }
  }

  // 6. Handle "Artist: Song Title"
  const colonMatch = single.match(/^([^:]{2,45}):\s+(.{2,})$/);
  if (colonMatch) {
    return {
      artist: stripLooseNoise(colonMatch[1]),
      title: stripLooseNoise(colonMatch[2]),
    };
  }

  return {
    artist: '',
    title: single || rawTitle.trim(),
  };
}

/**
 * Generates a deterministic, URL-safe short ID from normalized track attributes.
 */
export function makeTrackId(artist: string, title: string, discId: string, relKey: string): string {
  const input = `${artist.toLowerCase()}|${title.toLowerCase()}|${discId.toLowerCase()}|${relKey.toLowerCase()}`;
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const combined = 4294967296 * (2097151 & h2) + (h1 >>> 0);
  return combined.toString(36);
}

export const SUPPORTED_KARAOKE_EXTENSIONS = new Set([
  '.mp3',
  '.cdg',
  '.zip',
  '.mp4',
  '.mkv',
  '.webm',
  '.avi',
  '.mov',
]);

export function extensionToFormat(ext: string): TrackFormat {
  switch (ext.toLowerCase()) {
    case '.zip':
      return 'zip';
    case '.mp4':
      return 'mp4';
    case '.mkv':
      return 'mkv';
    case '.webm':
      return 'webm';
    case '.avi':
      return 'avi';
    case '.mov':
      return 'mov';
    case '.mp3':
    case '.cdg':
      return 'mp3+cdg';
    default:
      return 'other';
  }
}

export interface RawScannedFile {
  fullPath: string;
  dirPath: string;
  parentFolderName: string;
  baseName: string;
  ext: string;
  sizeBytes: number;
  modifiedAt: number;
}

export interface DeduplicatedEntry {
  format: TrackFormat;
  filePath: string;
  companionPath?: string;
  baseName: string;
  parentFolderName: string;
  sizeBytes: number;
  modifiedAt: number;
}

/**
 * Pairs .mp3 + .cdg files sharing the same directory + basename into a single
 * mp3+cdg karaoke entry, ignores orphan .cdg files without audio, and passes
 * through .zip and video karaoke files.
 */
export function deduplicateKaraokeFiles(files: RawScannedFile[]): DeduplicatedEntry[] {
  const byDirAndBase = new Map<string, RawScannedFile[]>();

  for (const f of files) {
    const ext = f.ext.toLowerCase();
    if (!SUPPORTED_KARAOKE_EXTENSIONS.has(ext)) continue;
    const key = `${f.dirPath.toLowerCase()}::${f.baseName.toLowerCase()}`;
    const list = byDirAndBase.get(key) ?? [];
    list.push({ ...f, ext });
    byDirAndBase.set(key, list);
  }

  const results: DeduplicatedEntry[] = [];

  for (const group of byDirAndBase.values()) {
    const mp3 = group.find((f) => f.ext === '.mp3');
    const cdg = group.find((f) => f.ext === '.cdg');

    // Only treat .mp3 as karaoke if paired with a matching .cdg file
    if (mp3 && cdg) {
      results.push({
        format: 'mp3+cdg',
        filePath: mp3.fullPath,
        companionPath: cdg.fullPath,
        baseName: mp3.baseName,
        parentFolderName: mp3.parentFolderName,
        sizeBytes: mp3.sizeBytes + cdg.sizeBytes,
        modifiedAt: Math.max(mp3.modifiedAt, cdg.modifiedAt),
      });
    }

    // Include .zip and video formats independently
    for (const f of group) {
      if (f.ext === '.mp3' || f.ext === '.cdg') continue;
      results.push({
        format: extensionToFormat(f.ext),
        filePath: f.fullPath,
        baseName: f.baseName,
        parentFolderName: f.parentFolderName,
        sizeBytes: f.sizeBytes,
        modifiedAt: f.modifiedAt,
      });
    }
  }

  return results;
}

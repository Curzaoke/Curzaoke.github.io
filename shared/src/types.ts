export type TrackFormat = 'mp3+cdg' | 'zip' | 'mp4' | 'mkv' | 'webm' | 'avi' | 'mov' | 'other';

/**
 * Full track record stored ONLY on the DJ's local machine.
 * Never publish filePath or companionPath to GitHub Pages or Firestore.
 */
export interface LocalTrack {
  id: string;
  artist: string;
  title: string;
  brand: string;
  discId: string;
  format: TrackFormat;
  /** Primary file to drag into Virtual DJ (.mp3 for mp3+cdg, .zip, or video file). */
  filePath: string;
  /** Companion .cdg path when format === 'mp3+cdg'. */
  companionPath?: string;
  fileSizeBytes: number;
  modifiedAt: number;
}

/**
 * Public songbook entry published to GitHub Pages (catalog.json).
 */
export interface PublicTrack {
  id: string;
  artist: string;
  title: string;
  brand: string;
}

/**
 * Compact tuple wire format for catalog.json: [id, artist, title, brand].
 * Keeps 30,000+ songs tiny (<400 KB gzipped).
 */
export type CompactTrackTuple = [string, string, string, string];

export interface CompactCatalogFile {
  version: 1;
  djName: string;
  updatedAt: string;
  totalTracks: number;
  tracks: CompactTrackTuple[];
}

export interface DecodedCatalog {
  version: 1;
  djName: string;
  updatedAt: string;
  totalTracks: number;
  tracks: PublicTrack[];
}

export type RequestStatus = 'pending' | 'approved' | 'playing' | 'done' | 'declined';

/**
 * Firestore document: gigs/{gigId}
 * Publicly readable by guests; writable only by the gig's DJ owner.
 */
export type DuetPreference = 'any' | 'male' | 'female';

export interface OpenDuetCall {
  requestId: string;
  singerName: string;
  songTitle: string;
  artist: string;
  duetPreference: DuetPreference;
  createdAt: number;
}

export interface GigClosedPromo {
  enabled: boolean;
  nextWhen: string;
  message: string;
  facebookUrl: string;
  instagramUrl: string;
  tiktokUrl: string;
  bookingUrl: string;
}

export interface GigPublicDoc {
  djUid: string;
  djName: string;
  venueName: string;
  acceptingRequests: boolean;
  pinRequired: boolean;
  relayOnline: boolean;
  catalogUpdatedAt: string;
  updatedAt: number;
  nowSinging?: { singerName: string; songTitle: string; artist: string } | null;
  queueCount?: number;
  lastCallEndsAt?: number | null;
  lastCallMessage?: string;
  openDuets?: OpenDuetCall[];
  promo?: GigClosedPromo;
}

/**
 * Firestore document: gigs/{gigId}/private/config
 * Readable & writable ONLY by the DJ owner (never readable by guests).
 * Verified server-side in Firestore Security Rules on request creation.
 */
export interface GigPrivateConfigDoc {
  djUid: string;
  pin: string;
  updatedAt: number;
}

/**
 * Firestore document: gigs/{gigId}/requests/{requestId}
 */
export interface SongRequestDoc {
  id?: string;
  guestUid: string;
  singerName: string;
  songTitle: string;
  artist: string;
  trackId: string | null;
  brand: string;
  inLibrary: boolean;
  youtubeUrl: string;
  youtubeTitle: string;
  notes: string;
  pin: string;
  status: RequestStatus;
  djNote: string;
  /** 0 = Now Singing, 1 = Up Next, 2+ = position in approved queue; null if not queued. */
  queuePosition?: number | null;
  seekingDuet?: boolean;
  duetPreference?: DuetPreference;
  duetPartnerName?: string;
  createdAt: number;
  updatedAt: number;
}

export interface YouTubeSearchResult {
  videoId: string;
  title: string;
  channel: string;
  duration: string;
  thumbnail: string;
  url: string;
}

export type SearchRelayStatus = 'pending' | 'done' | 'error';

/**
 * Firestore document: gigs/{gigId}/searches/{searchId}
 * Allows guests on static GitHub Pages to search YouTube karaoke via the DJ's
 * running Electron desktop app with zero YouTube API key limits.
 */
export interface SearchRelayDoc {
  id?: string;
  guestUid: string;
  query: string;
  status: SearchRelayStatus;
  results: YouTubeSearchResult[];
  error: string;
  createdAt: number;
  updatedAt: number;
}

export interface BlockedGuestDoc {
  id: string;
  guestUid: string;
  label: string;
  reason: string;
  permanent: boolean;
  active: boolean;
  createdAt: number;
  unblockedAt: number | null;
  expired?: boolean;
}

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
}

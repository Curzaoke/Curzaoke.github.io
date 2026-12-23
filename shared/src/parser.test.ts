import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseKaraokeFilename,
  cleanYouTubeKaraokeTitle,
  deduplicateKaraokeFiles,
  encodeCatalog,
  decodeCatalog,
  normalizeForSearch,
  makeTrackId,
  moderateGuestSubmission,
  groupDuplicateTracks,
} from './index.js';

test('parses standard DiscID - Artist - Title format', () => {
  const res = parseKaraokeFilename('SC8123-04 - Queen - Bohemian Rhapsody');
  assert.equal(res.discId, 'SC8123-04');
  assert.equal(res.brand, 'Sound Choice');
  assert.equal(res.artist, 'Queen');
  assert.equal(res.title, 'Bohemian Rhapsody');
});

test('parses Artist - Title [Brand] and strips karaoke noise tags', () => {
  const res = parseKaraokeFilename('Whitney Houston - I Will Always Love You [Sunfly] (HD)');
  assert.equal(res.artist, 'Whitney Houston');
  assert.equal(res.title, 'I Will Always Love You');
  assert.equal(res.brand, 'Sunfly');
});

test('parses Artist - Title - DiscID format', () => {
  const res = parseKaraokeFilename('Fleetwood Mac - Dreams - SF104-02');
  assert.equal(res.artist, 'Fleetwood Mac');
  assert.equal(res.title, 'Dreams');
  assert.equal(res.discId, 'SF104-02');
  assert.equal(res.brand, 'Sunfly');
});

test('preserves meaningful song parentheticals while stripping karaoke tag', () => {
  const res = parseKaraokeFilename('Adele - Hello (Acoustic) [Karaoke]');
  assert.equal(res.artist, 'Adele');
  assert.equal(res.title, 'Hello (Acoustic)');
});

test('falls back to parent folder name for Artist when no separator exists', () => {
  const res = parseKaraokeFilename('Mr Brightside', 'The Killers');
  assert.equal(res.artist, 'The Killers');
  assert.equal(res.title, 'Mr Brightside');
});

test('deduplicates mp3+cdg pairs and ignores standalone mp3 or orphan cdg', () => {
  const entries = deduplicateKaraokeFiles([
    {
      fullPath: 'D:\\Karaoke\\Queen - Don\'t Stop Me Now.mp3',
      dirPath: 'D:\\Karaoke',
      parentFolderName: 'Karaoke',
      baseName: "Queen - Don't Stop Me Now",
      ext: '.mp3',
      sizeBytes: 4_000_000,
      modifiedAt: 1000,
    },
    {
      fullPath: 'D:\\Karaoke\\Queen - Don\'t Stop Me Now.cdg',
      dirPath: 'D:\\Karaoke',
      parentFolderName: 'Karaoke',
      baseName: "Queen - Don't Stop Me Now",
      ext: '.cdg',
      sizeBytes: 1_200_000,
      modifiedAt: 1005,
    },
    {
      fullPath: 'D:\\Karaoke\\Regular Song Not Karaoke.mp3',
      dirPath: 'D:\\Karaoke',
      parentFolderName: 'Karaoke',
      baseName: 'Regular Song Not Karaoke',
      ext: '.mp3',
      sizeBytes: 3_000_000,
      modifiedAt: 1000,
    },
    {
      fullPath: 'D:\\Karaoke\\Orphan.cdg',
      dirPath: 'D:\\Karaoke',
      parentFolderName: 'Karaoke',
      baseName: 'Orphan',
      ext: '.cdg',
      sizeBytes: 500_000,
      modifiedAt: 1000,
    },
    {
      fullPath: 'D:\\Karaoke\\ABBA - Dancing Queen.zip',
      dirPath: 'D:\\Karaoke',
      parentFolderName: 'Karaoke',
      baseName: 'ABBA - Dancing Queen',
      ext: '.zip',
      sizeBytes: 5_000_000,
      modifiedAt: 2000,
    },
    {
      fullPath: 'D:\\Karaoke\\Journey - Don\'t Stop Believin.mp4',
      dirPath: 'D:\\Karaoke',
      parentFolderName: 'Karaoke',
      baseName: "Journey - Don't Stop Believin",
      ext: '.mp4',
      sizeBytes: 25_000_000,
      modifiedAt: 3000,
    },
  ]);

  assert.equal(entries.length, 3);
  const cdgEntry = entries.find((e) => e.format === 'mp3+cdg');
  assert.ok(cdgEntry);
  assert.equal(cdgEntry.filePath.endsWith('.mp3'), true);
  assert.equal(cdgEntry.companionPath?.endsWith('.cdg'), true);
  assert.equal(cdgEntry.sizeBytes, 5_200_000);
});

test('encodes and decodes large compact catalog cleanly', () => {
  const tracks = Array.from({ length: 5000 }, (_, i) => ({
    id: makeTrackId(`Artist ${i}`, `Song ${i}`, '', `path/${i}`),
    artist: `Artist ${i}`,
    title: `Song ${i}`,
    brand: i % 2 === 0 ? 'Sunfly' : '',
  }));

  const encoded = encodeCatalog(tracks, 'DJ Mike Karaoke', '2026-12-21T17:00:00Z');
  const json = JSON.stringify(encoded);
  const decoded = decodeCatalog(JSON.parse(json));

  assert.equal(decoded.djName, 'DJ Mike Karaoke');
  assert.equal(decoded.totalTracks, 5000);
  assert.equal(decoded.tracks.length, 5000);
});

test('normalizes accents and punctuation for search', () => {
  assert.equal(normalizeForSearch("Beyoncé - Crazy In Love (Feat. Jay-Z)!"), 'beyonce crazy in love feat jay z');
});

test('moderation blocks severe slurs, leetspeak bypasses, and classic prank names', () => {
  assert.equal(
    moderateGuestSubmission({
      singerName: 'N1gg3r',
      songTitle: 'Wonderwall',
      artist: 'Oasis',
      notes: '',
      inLibrary: true,
    }).allowed,
    false
  );
  assert.equal(
    moderateGuestSubmission({
      singerName: 'Mike Oxlong',
      songTitle: 'Sweet Caroline',
      artist: 'Neil Diamond',
      notes: '',
      inLibrary: true,
    }).allowed,
    false
  );
  assert.equal(
    moderateGuestSubmission({
      singerName: 'Nick Gurr',
      songTitle: 'Dancing Queen',
      artist: 'ABBA',
      notes: '',
      inLibrary: true,
    }).allowed,
    false
  );
  assert.equal(
    moderateGuestSubmission({
      singerName: 'Sarah & Tom',
      songTitle: 'Mr. Brightside',
      artist: 'The Killers',
      notes: 'Key down 1 please!',
      inLibrary: true,
    }).allowed,
    true
  );
});

test('cleanYouTubeKaraokeTitle strips karaoke channel clutter and parses Artist - Title cleanly', () => {
  assert.deepEqual(
    cleanYouTubeKaraokeTitle(
      'Queen - Bohemian Rhapsody (Karaoke Version) | Sing King',
      'Sing King'
    ),
    { artist: 'Queen', title: 'Bohemian Rhapsody' }
  );
  assert.deepEqual(
    cleanYouTubeKaraokeTitle(
      'Chappell Roan - Pink Pony Club (Karaoke with Lyrics) [Lower Key] - KaraFun',
      'KaraFun Karaoke'
    ),
    { artist: 'Chappell Roan', title: 'Pink Pony Club' }
  );
  assert.deepEqual(
    cleanYouTubeKaraokeTitle('Sweet Caroline (Karaoke Version) by Neil Diamond'),
    { artist: 'Neil Diamond', title: 'Sweet Caroline' }
  );
  assert.deepEqual(
    cleanYouTubeKaraokeTitle('Adele - Hello (Acoustic) (Official Karaoke Video)'),
    { artist: 'Adele', title: 'Hello (Acoustic)' }
  );
});

test('groupDuplicateTracks bunches multi-provider karaoke copies into clean unique songs', () => {
  const groups = groupDuplicateTracks([
    { id: '1', artist: 'Neil Diamond', title: 'Sweet Caroline', brand: 'Sound Choice' },
    { id: '2', artist: 'Neil Diamond', title: 'Sweet Caroline (Karaoke)', brand: 'Sunfly' },
    { id: '3', artist: 'Neil Diamond', title: 'Sweet Caroline [ZM]', brand: 'Zoom' },
    { id: '4', artist: 'The Beatles', title: 'Help!', brand: 'Sunfly' },
    { id: '5', artist: 'Beatles', title: 'Help', brand: 'KaraFun' },
  ]);

  assert.equal(groups.length, 2);
  const beatles = groups.find((g) => g.primary.title.toLowerCase().includes('help'));
  assert.ok(beatles);
  assert.equal(beatles.variants.length, 2);
  assert.equal(beatles.primary.brand, 'Sunfly');

  const neil = groups.find((g) => g.primary.artist === 'Neil Diamond');
  assert.ok(neil);
  assert.equal(neil.variants.length, 3);
  assert.equal(neil.brands.length, 3);
});

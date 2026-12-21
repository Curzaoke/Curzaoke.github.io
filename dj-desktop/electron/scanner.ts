import fs from 'node:fs/promises';
import path from 'node:path';
import {
  deduplicateKaraokeFiles,
  makeTrackId,
  parseKaraokeFilename,
  SUPPORTED_KARAOKE_EXTENSIONS,
  type LocalTrack,
  type RawScannedFile,
} from '@karaoke-desk/shared';

export interface ScanResult {
  tracks: LocalTrack[];
  scannedFolders: number;
  skippedErrors: number;
  durationMs: number;
  formatCounts: Record<string, number>;
}

async function walkFolder(
  dir: string,
  collector: RawScannedFile[],
  stats: { errors: number }
): Promise<void> {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    stats.errors++;
    return;
  }

  const parentFolderName = path.basename(dir);

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      // Skip hidden/system directories
      if (entry.name.startsWith('.') || entry.name === '$RECYCLE.BIN' || entry.name === 'System Volume Information') {
        continue;
      }
      await walkFolder(fullPath, collector, stats);
      continue;
    }

    if (!entry.isFile()) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (!SUPPORTED_KARAOKE_EXTENSIONS.has(ext)) continue;

    try {
      const st = await fs.stat(fullPath);
      collector.push({
        fullPath,
        dirPath: dir,
        parentFolderName,
        baseName: path.basename(entry.name, path.extname(entry.name)),
        ext,
        sizeBytes: st.size,
        modifiedAt: st.mtimeMs,
      });
    } catch {
      stats.errors++;
    }
  }
}

export async function scanKaraokeFolders(folders: string[]): Promise<ScanResult> {
  const started = Date.now();
  const rawFiles: RawScannedFile[] = [];
  const stats = { errors: 0 };

  const uniqueFolders = Array.from(new Set(folders.map((f) => f.trim()).filter(Boolean)));
  for (const folder of uniqueFolders) {
    await walkFolder(folder, rawFiles, stats);
  }

  const deduped = deduplicateKaraokeFiles(rawFiles);
  const tracks: LocalTrack[] = [];
  const formatCounts: Record<string, number> = {};
  const seenIds = new Set<string>();

  for (const item of deduped) {
    const parsed = parseKaraokeFilename(item.baseName, item.parentFolderName);
    let id = makeTrackId(parsed.artist, parsed.title, parsed.discId, item.filePath);
    // Guarantee uniqueness even in extreme hash collision cases
    let suffix = 1;
    while (seenIds.has(id)) {
      id = `${id}_${suffix++}`;
    }
    seenIds.add(id);

    formatCounts[item.format] = (formatCounts[item.format] ?? 0) + 1;

    tracks.push({
      id,
      artist: parsed.artist,
      title: parsed.title,
      brand: parsed.brand,
      discId: parsed.discId,
      format: item.format,
      filePath: item.filePath,
      companionPath: item.companionPath,
      fileSizeBytes: item.sizeBytes,
      modifiedAt: item.modifiedAt,
    });
  }

  tracks.sort((a, b) => {
    const artistCmp = a.artist.localeCompare(b.artist, undefined, { sensitivity: 'base' });
    if (artistCmp !== 0) return artistCmp;
    return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
  });

  return {
    tracks,
    scannedFolders: uniqueFolders.length,
    skippedErrors: stats.errors,
    durationMs: Date.now() - started,
    formatCounts,
  };
}

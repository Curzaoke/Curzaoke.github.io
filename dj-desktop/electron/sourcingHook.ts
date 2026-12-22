import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  checkYtDlpStatus,
  ensureElectronNodeShim,
  getPreviewCacheDir,
} from './ytdlpManager';
import { getDefaultVirtualDjDir } from './virtualDj';
import {
  fetchFastKaraokeAudioBuffer,
  getLocalProxyKaraokeAudioUrl,
} from './fastAudioPreview';

export interface RunHookParams {
  commandTemplate: string;
  outputDir: string;
  url: string;
  artist: string;
  title: string;
  onLog: (line: string) => void;
}

export interface RunHookResult {
  exitCode: number;
  createdFilePath: string | null;
}

export function sanitizeWindowsFilename(value: string): string {
  return value
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 110);
}

export function extractYouTubeVideoId(url: string): string | null {
  const m =
    url.match(/[?&]v=([a-zA-Z0-9_-]{6,16})/) ??
    url.match(/youtu\.be\/([a-zA-Z0-9_-]{6,16})/) ??
    url.match(/shorts\/([a-zA-Z0-9_-]{6,16})/);
  return m ? m[1] : null;
}

function parseCommandTokens(template: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let inQuotes: '"' | "'" | null = null;

  for (let i = 0; i < template.length; i++) {
    const ch = template[i];
    if (inQuotes) {
      if (ch === inQuotes) {
        inQuotes = null;
      } else {
        current += ch;
      }
    } else if (ch === '"' || ch === "'") {
      inQuotes = ch;
    } else if (/\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = '';
      }
    } else {
      current += ch;
    }
  }
  if (current.length > 0) tokens.push(current);
  return tokens;
}

export interface DirectKaraokeAudioResult {
  streamUrl: string;
  title: string;
  durationSec: number;
}

const directAudioCache = new Map<string, { value: DirectKaraokeAudioResult; expiresAt: number }>();

/**
 * Keeps userData/preview-cache lean (<20 files, <2 hours old) so months of gigs
 * never bloat the DJ's laptop drive.
 */
export async function prunePreviewCache(maxFiles = 20, maxAgeMs = 2 * 60 * 60 * 1000): Promise<void> {
  try {
    const cacheDir = getPreviewCacheDir();
    const entries = await fs.readdir(cacheDir);
    const now = Date.now();
    const stats: Array<{ fullPath: string; mtimeMs: number }> = [];
    for (const name of entries) {
      const fullPath = path.join(cacheDir, name);
      try {
        const st = await fs.stat(fullPath);
        if (!st.isFile()) continue;
        if (now - st.mtimeMs > maxAgeMs) {
          await fs.unlink(fullPath).catch(() => {});
        } else {
          stats.push({ fullPath, mtimeMs: st.mtimeMs });
        }
      } catch {
        // ignore
      }
    }
    if (stats.length > maxFiles) {
      stats.sort((a, b) => a.mtimeMs - b.mtimeMs);
      const toRemove = stats.slice(0, stats.length - maxFiles);
      await Promise.all(toRemove.map((f) => fs.unlink(f.fullPath).catch(() => {})));
    }
  } catch {
    // ignore if cache dir does not exist yet
  }
}

/**
 * Extracts a direct, ultra-fast AUDIO-ONLY ad-free karaoke stream URL for instant
 * playback inside the DJ desktop app's native <audio> player (~0.4s via pure-JS
 * Android InnerTube + local loopback proxy, zero yt-dlp cold start, zero ads!).
 */
export async function getDirectKaraokeStreamUrl(
  youtubeUrl: string
): Promise<DirectKaraokeAudioResult> {
  const cleanUrl = youtubeUrl.trim();
  const cached = directAudioCache.get(cleanUrl);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  // Primary ultra-fast path (~0.4s!): Pure-JS Android InnerTube + local Electron loopback proxy
  try {
    const fast = await getLocalProxyKaraokeAudioUrl(cleanUrl);
    directAudioCache.set(cleanUrl, {
      value: fast,
      expiresAt: Date.now() + 15 * 60 * 1000,
    });
    return fast;
  } catch {
    // Fall back to yt-dlp if YouTube ever rejects Android client for a specific video
  }

  const status = await checkYtDlpStatus();
  if (!status.installed || !status.executablePath) {
    throw new Error('Install yt-dlp automatically in Settings first for ad-free karaoke previews.');
  }
  const nodeShim = await ensureElectronNodeShim();

  const result = await new Promise<DirectKaraokeAudioResult>((resolve, reject) => {
    execFile(
      status.executablePath,
      [
        '--compat-options',
        'no-certifi',
        '--no-warnings',
        '--no-playlist',
        '--js-runtimes',
        `node:${nodeShim}`,
        '-f',
        '140/139/18/ba[ext=m4a]/ba/b',
        '--print',
        '%(duration)s',
        '--print',
        '%(title)s',
        '--get-url',
        cleanUrl,
      ],
      { windowsHide: true, timeout: 22_000 },
      (err, stdout, stderr) => {
        if (err) {
          return reject(new Error((stderr || err.message).toString().slice(0, 220)));
        }
        const lines = (stdout ?? '')
          .toString()
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        const streamUrl = lines.find((l) => l.startsWith('http')) || '';
        if (!streamUrl) {
          return reject(new Error('Could not resolve direct karaoke audio stream.'));
        }
        const durationRaw = Number(lines[0]);
        const durationSec = Number.isFinite(durationRaw) && durationRaw > 0 ? durationRaw : 180;
        const title = lines.length >= 3 && !lines[1].startsWith('http') ? lines[1] : '';
        resolve({ streamUrl, title, durationSec });
      }
    );
  });

  directAudioCache.set(cleanUrl, {
    value: result,
    expiresAt: Date.now() + 15 * 60 * 1000,
  });
  return result;
}

/**
 * Downloads a tiny AUDIO-ONLY karaoke preview (~0.9–1.2 MB m4a instead of 5+ MB video!)
 * into userData/preview-cache/{videoId}.m4a so guest previews upload to Cloudflare KV
 * 4-5x faster and use minimal memory & bandwidth.
 */
export async function prepareKaraokeSnippetForGuest(videoId: string): Promise<{
  buffer: Buffer;
  isTrimmed: boolean;
}> {
  const cacheDir = getPreviewCacheDir();
  await fs.mkdir(cacheDir, { recursive: true });
  const audioPath = path.join(cacheDir, `${videoId}.m4a`);
  const trimmedPath = path.join(cacheDir, `${videoId}_clip.m4a`);

  try {
    const existingTrim = await fs.readFile(trimmedPath);
    if (existingTrim.byteLength > 8_000) {
      return { buffer: existingTrim, isTrimmed: true };
    }
  } catch {
    // not cached yet
  }

  try {
    const existingAudio = await fs.readFile(audioPath);
    if (existingAudio.byteLength > 20_000) {
      return { buffer: existingAudio, isTrimmed: false };
    }
  } catch {
    // not cached yet
  }

  // Primary ultra-fast path (~0.6s!): Pure-JS Android InnerTube audio-only download (zero yt-dlp cold start!)
  try {
    const { buffer } = await fetchFastKaraokeAudioBuffer(videoId);
    if (buffer.byteLength > 20_000 && buffer.byteLength < 10 * 1024 * 1024) {
      await fs.writeFile(audioPath, buffer).catch(() => {});
      prunePreviewCache().catch(() => {});
      return { buffer, isTrimmed: false };
    }
  } catch {
    // Fall back to yt-dlp below if needed
  }

  const status = await checkYtDlpStatus();
  if (!status.installed || !status.executablePath) {
    throw new Error('yt-dlp is not installed on the DJ laptop yet.');
  }

  let hasAudio = false;
  try {
    const st = await fs.stat(audioPath);
    if (st.size > 20_000) hasAudio = true;
  } catch {
    hasAudio = false;
  }

  if (!hasAudio) {
    const nodeShim = await ensureElectronNodeShim();
    await new Promise<void>((resolve, reject) => {
      execFile(
        status.executablePath,
        [
          '--compat-options',
          'no-certifi',
          '--no-warnings',
          '--no-playlist',
          '--js-runtimes',
          `node:${nodeShim}`,
          '-f',
          '139/140/18/ba[ext=m4a]/ba',
          '--max-filesize',
          '8M',
          '-o',
          audioPath,
          `https://www.youtube.com/watch?v=${videoId}`,
        ],
        { windowsHide: true, timeout: 35_000 },
        (err, _stdout, stderr) => {
          if (err) {
            return reject(new Error((stderr || err.message).toString().slice(0, 200)));
          }
          resolve();
        }
      );
    });
  }

  if (status.hasFfmpeg) {
    try {
      await new Promise<void>((resolve, reject) => {
        execFile(
          'ffmpeg',
          [
            '-y',
            '-ss',
            '30',
            '-i',
            audioPath,
            '-t',
            '20',
            '-c',
            'copy',
            '-movflags',
            '+faststart',
            trimmedPath,
          ],
          { windowsHide: true, timeout: 12_000 },
          (err) => (err ? reject(err) : resolve())
        );
      });
      const clipBuf = await fs.readFile(trimmedPath);
      if (clipBuf.byteLength > 8_000) {
        prunePreviewCache().catch(() => {});
        return { buffer: clipBuf, isTrimmed: true };
      }
    } catch {
      // fall back to full tiny m4a audio
    }
  }

  const fullBuf = await fs.readFile(audioPath);
  prunePreviewCache().catch(() => {});
  return { buffer: fullBuf, isTrimmed: false };
}

export async function runConfigurableSourcingHook(params: RunHookParams): Promise<RunHookResult> {
  const { commandTemplate, url, artist, title, onLog } = params;
  const outputDir =
    params.outputDir.trim() || path.join(getDefaultVirtualDjDir(), 'Curzaoke Requests');

  if (!commandTemplate.trim()) {
    throw new Error('No local sourcing command is configured in Settings.');
  }
  if (!/^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//i.test(url.trim())) {
    throw new Error('Hook only accepts valid https://youtube.com or https://youtu.be URLs.');
  }

  await fs.mkdir(outputDir, { recursive: true });

  const safeArtist = sanitizeWindowsFilename(artist || 'Karaoke');
  const safeTitle = sanitizeWindowsFilename(title || 'Track');
  const safeName = sanitizeWindowsFilename(
    artist ? `${safeArtist} - ${safeTitle} [Karaoke]` : `${safeTitle} [Karaoke]`
  );

  // Instant bonus: if the guest previewed this exact video earlier, copy our cached MP4 immediately!
  const videoId = extractYouTubeVideoId(url);
  if (videoId) {
    const cachedFull = path.join(getPreviewCacheDir(), `${videoId}.mp4`);
    try {
      const st = await fs.stat(cachedFull);
      if (st.size > 100_000) {
        const destPath = path.join(outputDir, `${safeName}.mp4`);
        await fs.copyFile(cachedFull, destPath);
        onLog(`Instant transfer from preview cache -> ${destPath}\n`);
        return { exitCode: 0, createdFilePath: destPath };
      }
    } catch {
      // proceed with normal download
    }
  }

  const beforeFiles = new Set<string>();
  try {
    const list = await fs.readdir(outputDir);
    for (const f of list) beforeFiles.add(f);
  } catch {
    // ignore
  }

  const isYtDlp = /^yt-dlp(\.exe)?\b/i.test(commandTemplate.trim());
  const ytdlpStatus = await checkYtDlpStatus();

  let resolvedTokens: string[];

  if (isYtDlp) {
    if (!ytdlpStatus.installed) {
      throw new Error(
        'yt-dlp is not installed yet! Click "Install Automatically" in the gold banner or Settings first.'
      );
    }
    const nodeShim = await ensureElectronNodeShim();
    const outTemplate = path.join(outputDir, `${safeName}.%(ext)s`);

    // Always use verified Windows OS cert store + built-in Electron Node JS runtime!
    const args: string[] = [
      '--compat-options',
      'no-certifi',
      '--js-runtimes',
      `node:${nodeShim}`,
    ];

    if (ytdlpStatus.hasFfmpeg) {
      args.push('-f', 'bv*[ext=mp4]+ba[ext=m4a]/18/b[ext=mp4]/b', '--merge-output-format', 'mp4');
    } else {
      args.push('-f', '18/b[ext=mp4]/b');
    }
    args.push('-o', outTemplate, url.trim());
    resolvedTokens = [ytdlpStatus.executablePath, ...args];
  } else {
    const replacements: Record<string, string> = {
      '{url}': url.trim(),
      '{outputDir}': outputDir,
      '{artist}': safeArtist,
      '{title}': safeTitle,
      '{safeName}': safeName,
    };
    const rawTokens = parseCommandTokens(commandTemplate.trim());
    if (rawTokens.length === 0) throw new Error('Sourcing command template is empty.');
    resolvedTokens = rawTokens.map((tok) => {
      let out = tok;
      for (const [key, val] of Object.entries(replacements)) {
        out = out.split(key).join(val);
      }
      return out;
    });
  }

  const [executable, ...args] = resolvedTokens;
  onLog(`> ${path.basename(executable)} ${args.map((a) => (a.includes(' ') ? `"${a}"` : a)).join(' ')}\n`);

  const exitCode = await new Promise<number>((resolve, reject) => {
    const child = spawn(executable, args, {
      cwd: outputDir,
      shell: false,
      windowsHide: true,
    });

    child.stdout.on('data', (chunk: Buffer) => onLog(chunk.toString('utf8')));
    child.stderr.on('data', (chunk: Buffer) => onLog(chunk.toString('utf8')));
    child.on('error', (err) => {
      reject(
        new Error(
          `Could not launch "${executable}": ${err.message}. Click "Install Automatically" in Settings.`
        )
      );
    });
    child.on('close', (code) => resolve(code ?? 1));
  });

  let createdFilePath: string | null = null;
  try {
    const afterList = await fs.readdir(outputDir);
    const candidates: Array<{ fullPath: string; mtimeMs: number }> = [];
    for (const f of afterList) {
      if (f.endsWith('.part') || f.endsWith('.ytdl')) continue;
      if (!beforeFiles.has(f)) {
        const fullPath = path.join(outputDir, f);
        const st = await fs.stat(fullPath);
        if (st.isFile()) {
          candidates.push({ fullPath, mtimeMs: st.mtimeMs });
        }
      }
    }
    candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
    createdFilePath = candidates[0]?.fullPath ?? null;
  } catch {
    // ignore
  }

  return { exitCode, createdFilePath };
}

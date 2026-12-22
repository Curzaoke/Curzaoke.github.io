import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  checkYtDlpStatus,
  ensureElectronNodeShim,
  getPreviewCacheDir,
} from './ytdlpManager';
import { getDefaultVirtualDjDir } from './virtualDj';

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

/**
 * Extracts a direct, ad-free MP4 stream URL for instant playback inside the
 * DJ desktop app's native <video> player (0 YouTube ads, starts at 0:30 for 20s).
 */
export async function getDirectKaraokeStreamUrl(youtubeUrl: string): Promise<string> {
  const status = await checkYtDlpStatus();
  if (!status.installed || !status.executablePath) {
    throw new Error('Install yt-dlp automatically in Settings first for ad-free video previews.');
  }
  const nodeShim = await ensureElectronNodeShim();

  return new Promise<string>((resolve, reject) => {
    execFile(
      status.executablePath,
      [
        '--compat-options',
        'no-certifi',
        '--no-warnings',
        '--js-runtimes',
        `node:${nodeShim}`,
        '-f',
        '18/b[ext=mp4]/b',
        '-g',
        youtubeUrl,
      ],
      { windowsHide: true, timeout: 25_000 },
      (err, stdout, stderr) => {
        if (err) {
          return reject(new Error((stderr || err.message).toString().slice(0, 220)));
        }
        const streamUrl = (stdout ?? '').toString().trim().split(/\r?\n/)[0]?.trim() || '';
        if (!streamUrl.startsWith('http')) {
          return reject(new Error('Could not resolve direct karaoke video stream.'));
        }
        resolve(streamUrl);
      }
    );
  });
}

/**
 * Downloads a karaoke track into userData/preview-cache/{videoId}.mp4 (using
 * verified format 18 MP4) and, if ffmpeg is available, trims a tiny 20s TubeChop
 * clip (0:30 -> 0:50). Also caches the full format-18 MP4 locally so if the guest
 * requests that track, moving it to VirtualDJ is instant!
 */
export async function prepareKaraokeSnippetForGuest(videoId: string): Promise<{
  buffer: Buffer;
  isTrimmed: boolean;
}> {
  const status = await checkYtDlpStatus();
  if (!status.installed || !status.executablePath) {
    throw new Error('yt-dlp is not installed on the DJ laptop yet.');
  }

  const cacheDir = getPreviewCacheDir();
  await fs.mkdir(cacheDir, { recursive: true });
  const fullMp4Path = path.join(cacheDir, `${videoId}.mp4`);
  const trimmedPath = path.join(cacheDir, `${videoId}_clip.mp4`);

  // Check if trimmed clip already cached
  try {
    const existingTrim = await fs.readFile(trimmedPath);
    if (existingTrim.byteLength > 10_000) {
      return { buffer: existingTrim, isTrimmed: true };
    }
  } catch {
    // not cached yet
  }

  // Download full format-18 MP4 if not already in local cache
  let hasFull = false;
  try {
    const st = await fs.stat(fullMp4Path);
    if (st.size > 50_000) hasFull = true;
  } catch {
    hasFull = false;
  }

  if (!hasFull) {
    const nodeShim = await ensureElectronNodeShim();
    await new Promise<void>((resolve, reject) => {
      execFile(
        status.executablePath,
        [
          '--compat-options',
          'no-certifi',
          '--no-warnings',
          '--js-runtimes',
          `node:${nodeShim}`,
          '-f',
          '18/b[ext=mp4]/b',
          '--max-filesize',
          '17M',
          '-o',
          fullMp4Path,
          `https://www.youtube.com/watch?v=${videoId}`,
        ],
        { windowsHide: true, timeout: 45_000 },
        (err, _stdout, stderr) => {
          if (err) {
            return reject(new Error((stderr || err.message).toString().slice(0, 200)));
          }
          resolve();
        }
      );
    });
  }

  // If ffmpeg is installed, slice a tiny 20s TubeChop clip (0:30 -> 0:50) for super fast upload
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
            fullMp4Path,
            '-t',
            '20',
            '-c',
            'copy',
            '-movflags',
            '+faststart',
            trimmedPath,
          ],
          { windowsHide: true, timeout: 15_000 },
          (err) => (err ? reject(err) : resolve())
        );
      });
      const clipBuf = await fs.readFile(trimmedPath);
      if (clipBuf.byteLength > 10_000) {
        return { buffer: clipBuf, isTrimmed: true };
      }
    } catch {
      // fall back to full format-18 mp4
    }
  }

  const fullBuf = await fs.readFile(fullMp4Path);
  if (fullBuf.byteLength > 17.5 * 1024 * 1024) {
    throw new Error('Video is larger than the 17 MB preview limit (install ffmpeg for tiny 20s clips).');
  }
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

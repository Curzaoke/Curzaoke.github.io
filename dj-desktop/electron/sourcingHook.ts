import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { checkYtDlpStatus } from './ytdlpManager';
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

  const beforeFiles = new Set<string>();
  try {
    const list = await fs.readdir(outputDir);
    for (const f of list) beforeFiles.add(f);
  } catch {
    // ignore
  }

  const safeArtist = sanitizeWindowsFilename(artist || 'Karaoke');
  const safeTitle = sanitizeWindowsFilename(title || 'Track');
  const safeName = sanitizeWindowsFilename(
    artist ? `${safeArtist} - ${safeTitle} [Karaoke]` : `${safeTitle} [Karaoke]`
  );

  let effectiveTemplate = commandTemplate.trim();
  const isYtDlp = /^yt-dlp(\.exe)?\b/i.test(effectiveTemplate);
  const ytdlpStatus = await checkYtDlpStatus();

  if (isYtDlp) {
    if (!ytdlpStatus.installed) {
      throw new Error(
        'yt-dlp is not installed yet! Click "Install Automatically" in the gold banner or Settings first.'
      );
    }

    // If ffmpeg is NOT installed, use android_vr single-file playable MP4 (video + audio, zero ffmpeg needed!)
    if (!ytdlpStatus.hasFfmpeg) {
      effectiveTemplate =
        'yt-dlp --compat-options no-certifi --extractor-args "youtube:player_client=android_vr" -f "18/b[ext=mp4]/b" -o "{outputDir}/{safeName}.%(ext)s" "{url}"';
    } else if (!effectiveTemplate.includes('no-certifi')) {
      // Ensure Windows OS Certificate Store is trusted (fixes Avast/AVG/Bitdefender HTTPS scanning)
      effectiveTemplate = effectiveTemplate.replace(
        /^yt-dlp(\.exe)?/i,
        'yt-dlp --compat-options no-certifi'
      );
    }
  }

  const replacements: Record<string, string> = {
    '{url}': url.trim(),
    '{outputDir}': outputDir,
    '{artist}': safeArtist,
    '{title}': safeTitle,
    '{safeName}': safeName,
  };

  const rawTokens = parseCommandTokens(effectiveTemplate);
  if (rawTokens.length === 0) {
    throw new Error('Sourcing command template is empty.');
  }

  const resolvedTokens = rawTokens.map((tok, idx) => {
    if (idx === 0 && /^yt-dlp(\.exe)?$/i.test(tok) && ytdlpStatus.executablePath) {
      return ytdlpStatus.executablePath;
    }
    let out = tok;
    for (const [key, val] of Object.entries(replacements)) {
      out = out.split(key).join(val);
    }
    return out;
  });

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
          `Could not launch "${executable}": ${err.message}. Click "Install Automatically" in Settings to reinstall yt-dlp.`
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

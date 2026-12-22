import { app, net } from 'electron';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

export interface YtDlpStatus {
  installed: boolean;
  source: 'bundled' | 'system' | 'none';
  executablePath: string;
  version: string;
  hasFfmpeg: boolean;
}

const YTDLP_DOWNLOAD_URL =
  'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe';

export function getManagedYtDlpPath(): string {
  return path.join(app.getPath('userData'), 'bin', 'yt-dlp.exe');
}

function runVersionCheck(exe: string, args: string[]): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(exe, args, { windowsHide: true, timeout: 6000 }, (err, stdout) => {
      if (err) return resolve(null);
      const firstLine = (stdout ?? '').toString().split(/\r?\n/)[0]?.trim() || '';
      resolve(firstLine || 'installed');
    });
  });
}

export async function checkYtDlpStatus(): Promise<YtDlpStatus> {
  const managedPath = getManagedYtDlpPath();
  const [ffmpegVer] = await Promise.all([runVersionCheck('ffmpeg', ['-version'])]);
  const hasFfmpeg = Boolean(ffmpegVer);

  if (fs.existsSync(managedPath)) {
    const ver = await runVersionCheck(managedPath, ['--version']);
    if (ver) {
      return {
        installed: true,
        source: 'bundled',
        executablePath: managedPath,
        version: ver,
        hasFfmpeg,
      };
    }
  }

  const sysVer = await runVersionCheck('yt-dlp', ['--version']);
  if (sysVer) {
    return {
      installed: true,
      source: 'system',
      executablePath: 'yt-dlp',
      version: sysVer,
      hasFfmpeg,
    };
  }

  return {
    installed: false,
    source: 'none',
    executablePath: '',
    version: '',
    hasFfmpeg,
  };
}

export async function installManagedYtDlp(
  onProgress: (info: { percent: number; receivedMb: number; totalMb: number }) => void
): Promise<YtDlpStatus> {
  const targetPath = getManagedYtDlpPath();
  const tmpPath = `${targetPath}.download`;
  await fsp.mkdir(path.dirname(targetPath), { recursive: true });

  const res = await net.fetch(YTDLP_DOWNLOAD_URL, { redirect: 'follow' });
  if (!res.ok || !res.body) {
    throw new Error(`Could not download yt-dlp.exe (HTTP ${res.status})`);
  }

  const totalBytes = Number(res.headers.get('content-length') ?? '0');
  const reader = res.body.getReader();
  const fileStream = fs.createWriteStream(tmpPath);

  let receivedBytes = 0;
  let lastReport = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        fileStream.write(Buffer.from(value));
        receivedBytes += value.byteLength;
        const now = Date.now();
        if (now - lastReport > 120 || receivedBytes === totalBytes) {
          lastReport = now;
          const percent = totalBytes > 0 ? Math.min(99, Math.round((receivedBytes / totalBytes) * 100)) : 50;
          onProgress({
            percent,
            receivedMb: Number((receivedBytes / 1024 / 1024).toFixed(1)),
            totalMb: Number((totalBytes / 1024 / 1024).toFixed(1)),
          });
        }
      }
    }
    await new Promise<void>((resolve, reject) => {
      fileStream.end(() => resolve());
      fileStream.on('error', reject);
    });
    await fsp.rename(tmpPath, targetPath);
    onProgress({
      percent: 100,
      receivedMb: Number((receivedBytes / 1024 / 1024).toFixed(1)),
      totalMb: Number((receivedBytes / 1024 / 1024).toFixed(1)),
    });
  } catch (err) {
    fileStream.destroy();
    await fsp.unlink(tmpPath).catch(() => {});
    throw err;
  }

  const status = await checkYtDlpStatus();
  if (!status.installed) {
    throw new Error('yt-dlp.exe downloaded, but Windows blocked verification. Check Windows Defender/SmartScreen.');
  }
  return status;
}

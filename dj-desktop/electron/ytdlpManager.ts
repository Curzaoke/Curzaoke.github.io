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

let cachedStatus: YtDlpStatus | null = null;

export function getManagedYtDlpPath(): string {
  return path.join(app.getPath('userData'), 'bin', 'yt-dlp.exe');
}

function getManagedYtDlpMetaPath(): string {
  return path.join(app.getPath('userData'), 'bin', 'yt-dlp-meta.json');
}

function readCachedYtDlpMeta(managedPath: string): { version: string; hasFfmpeg: boolean } | null {
  try {
    const stat = fs.statSync(managedPath);
    if (stat.size <= 2 * 1024 * 1024) return null;
    const raw = fs.readFileSync(getManagedYtDlpMetaPath(), 'utf8');
    const parsed = JSON.parse(raw) as {
      size?: number;
      mtimeMs?: number;
      version?: string;
      hasFfmpeg?: boolean;
    };
    if (parsed.size === stat.size && Math.abs((parsed.mtimeMs ?? 0) - stat.mtimeMs) < 2000) {
      return {
        version: parsed.version || 'ready',
        hasFfmpeg: Boolean(parsed.hasFfmpeg),
      };
    }
  } catch {
    // sidecar not yet written
  }
  return null;
}

function writeCachedYtDlpMeta(managedPath: string, version: string, hasFfmpeg: boolean): void {
  try {
    const stat = fs.statSync(managedPath);
    fs.writeFileSync(
      getManagedYtDlpMetaPath(),
      JSON.stringify({ size: stat.size, mtimeMs: stat.mtimeMs, version, hasFfmpeg }),
      'utf8'
    );
  } catch {
    // ignore
  }
}

/**
 * Writes a tiny node.cmd wrapper inside userData/bin/ that launches Electron's
 * own built-in Node.js runtime (ELECTRON_RUN_AS_NODE=1) so yt-dlp's
 * `--js-runtimes node:<shim>` works on ANY Windows PC with zero separate Node install!
 */
export async function ensureElectronNodeShim(): Promise<string> {
  const binDir = path.join(app.getPath('userData'), 'bin');
  await fsp.mkdir(binDir, { recursive: true });
  const shimPath = path.join(binDir, 'node.cmd');
  const script = `@echo off\r\nset ELECTRON_RUN_AS_NODE=1\r\n"${process.execPath}" %*\r\n`;
  await fsp.writeFile(shimPath, script, 'ascii');
  return shimPath;
}

export function getPreviewCacheDir(): string {
  return path.join(app.getPath('userData'), 'preview-cache');
}

function runVersionCheck(exe: string, args: string[], timeoutMs = 20_000): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(exe, args, { windowsHide: true, timeout: timeoutMs }, (err, stdout) => {
      if (err) return resolve(null);
      const firstLine = (stdout ?? '').toString().split(/\r?\n/)[0]?.trim() || '';
      resolve(firstLine || 'installed');
    });
  });
}

export async function checkYtDlpStatus(forceRefresh = false): Promise<YtDlpStatus> {
  if (cachedStatus && !forceRefresh) {
    if (cachedStatus.source === 'bundled' && fs.existsSync(cachedStatus.executablePath)) {
      return cachedStatus;
    }
    if (cachedStatus.source === 'system') {
      return cachedStatus;
    }
  }

  const managedPath = getManagedYtDlpPath();

  // Ultra-fast startup path (<1ms!): if our managed yt-dlp.exe already exists on disk,
  // avoid spawning the 23 MB PyInstaller binary on every launch (which stalls Windows boot 3-6s!).
  if (!forceRefresh && fs.existsSync(managedPath)) {
    const stat = fs.statSync(managedPath);
    if (stat.size > 2 * 1024 * 1024) {
      const meta = readCachedYtDlpMeta(managedPath);
      cachedStatus = {
        installed: true,
        source: 'bundled',
        executablePath: managedPath,
        version: meta?.version || 'ready',
        hasFfmpeg: meta?.hasFfmpeg ?? false,
      };
      // Refresh exact version/ffmpeg sidecar silently in the background if missing
      if (!meta) {
        Promise.all([
          runVersionCheck(managedPath, ['--version'], 15_000),
          runVersionCheck('ffmpeg', ['-version'], 4_000),
        ])
          .then(([ver, ff]) => {
            const v = ver || 'ready';
            const hasFf = Boolean(ff);
            writeCachedYtDlpMeta(managedPath, v, hasFf);
            if (cachedStatus?.source === 'bundled') {
              cachedStatus = { ...cachedStatus, version: v, hasFfmpeg: hasFf };
            }
          })
          .catch(() => {});
      }
      return cachedStatus;
    }
  }

  const [ffmpegVer] = await Promise.all([runVersionCheck('ffmpeg', ['-version'], 4000)]);
  const hasFfmpeg = Boolean(ffmpegVer);

  if (fs.existsSync(managedPath)) {
    const stat = fs.statSync(managedPath);
    if (stat.size > 2 * 1024 * 1024) {
      const ver = await runVersionCheck(managedPath, ['--version'], 20_000);
      const cleanVer = ver || 'ready';
      writeCachedYtDlpMeta(managedPath, cleanVer, hasFfmpeg);
      cachedStatus = {
        installed: true,
        source: 'bundled',
        executablePath: managedPath,
        version: cleanVer,
        hasFfmpeg,
      };
      return cachedStatus;
    }
  }

  const sysVer = await runVersionCheck('yt-dlp', ['--version'], 12_000);
  if (sysVer) {
    cachedStatus = {
      installed: true,
      source: 'system',
      executablePath: 'yt-dlp',
      version: sysVer,
      hasFfmpeg,
    };
    return cachedStatus;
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
  cachedStatus = null;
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
          const percent =
            totalBytes > 0 ? Math.min(99, Math.round((receivedBytes / totalBytes) * 100)) : 50;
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
    if (fs.existsSync(targetPath)) {
      await fsp.unlink(targetPath).catch(() => {});
    }
    await fsp.rename(tmpPath, targetPath);
    onProgress({
      percent: 100,
      receivedMb: Number((receivedBytes / 1024 / 1024).toFixed(1)),
      totalMb: Number((totalBytes / 1024 / 1024).toFixed(1)),
    });
  } catch (err) {
    fileStream.destroy();
    await fsp.unlink(tmpPath).catch(() => {});
    throw err;
  }

  const status = await checkYtDlpStatus(true);
  if (!status.installed) {
    throw new Error(
      'yt-dlp.exe downloaded, but Windows blocked verification. Check Windows Defender/Antivirus.'
    );
  }
  return status;
}

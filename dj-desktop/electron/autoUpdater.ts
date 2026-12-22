import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { app, net } from 'electron';

const GITHUB_OWNER = 'Curzaoke';
const GITHUB_REPO = 'Curzaoke.github.io';

export interface AppUpdateInfo {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  releaseName: string;
  releaseNotes: string;
  releaseUrl: string;
  downloadUrl: string | null;
  assetName: string | null;
  checkedAt: string;
}

function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export async function checkForCurzaokeUpdate(): Promise<AppUpdateInfo> {
  const currentVersion = app.getVersion() || '1.0.0';
  const checkedAt = new Date().toISOString();
  const fallback: AppUpdateInfo = {
    currentVersion,
    latestVersion: currentVersion,
    updateAvailable: false,
    releaseName: '',
    releaseNotes: '',
    releaseUrl: `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases`,
    downloadUrl: null,
    assetName: null,
    checkedAt,
  };

  try {
    const res = await net.fetch(
      `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`,
      {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': `Curzaoke-Collection/${currentVersion}`,
        },
      }
    );
    if (!res.ok) {
      return fallback;
    }

    const rel = (await res.json()) as {
      tag_name?: string;
      name?: string;
      body?: string;
      html_url?: string;
      assets?: Array<{ name?: string; browser_download_url?: string }>;
    };

    const latestVersion = (rel.tag_name || currentVersion).replace(/^v/i, '').trim();
    const assets = rel.assets ?? [];
    const exeAsset =
      assets.find((a) => /setup.*\.exe$/i.test(a.name || '')) ??
      assets.find((a) => /\.exe$/i.test(a.name || ''));

    const updateAvailable =
      compareSemver(latestVersion, currentVersion) > 0 && Boolean(exeAsset?.browser_download_url);

    return {
      currentVersion,
      latestVersion,
      updateAvailable,
      releaseName: rel.name || `Curzaoke Collection v${latestVersion}`,
      releaseNotes: (rel.body || '').trim().slice(0, 600),
      releaseUrl: rel.html_url || fallback.releaseUrl,
      downloadUrl: exeAsset?.browser_download_url ?? null,
      assetName: exeAsset?.name ?? null,
      checkedAt,
    };
  } catch {
    return fallback;
  }
}

export async function downloadAndRunCurzaokeUpdate(
  downloadUrl: string,
  assetName: string,
  onProgress: (p: { percent: number; receivedMb: number; totalMb: number }) => void
): Promise<{ installerPath: string }> {
  if (!/^https:\/\/(github\.com|objects\.githubusercontent\.com|release-assets\.githubusercontent\.com)\//i.test(downloadUrl)) {
    throw new Error('Blocked untrusted update download URL.');
  }

  const updateDir = path.join(os.tmpdir(), 'Curzaoke-Updates');
  await fsp.mkdir(updateDir, { recursive: true });
  const safeName = (assetName || 'Curzaoke-Update-Setup.exe').replace(/[^a-zA-Z0-9._ -]/g, '_');
  const destPath = path.join(updateDir, safeName);

  const res = await net.fetch(downloadUrl, {
    headers: { 'User-Agent': `Curzaoke-Collection/${app.getVersion()}` },
  });
  if (!res.ok || !res.body) {
    throw new Error(`Could not download update (HTTP ${res.status})`);
  }

  const totalBytes = Number(res.headers.get('content-length') || 0);
  const reader = res.body.getReader();
  const writer = fs.createWriteStream(destPath);
  let received = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        writer.write(Buffer.from(value));
        received += value.byteLength;
        const totalMb = totalBytes > 0 ? totalBytes / (1024 * 1024) : 85;
        const receivedMb = received / (1024 * 1024);
        const percent = totalBytes > 0 ? Math.min(99, Math.round((received / totalBytes) * 100)) : 50;
        onProgress({
          percent,
          receivedMb: Math.round(receivedMb * 10) / 10,
          totalMb: Math.round(totalMb * 10) / 10,
        });
      }
    }
    await new Promise<void>((resolve, reject) => {
      writer.on('finish', resolve);
      writer.on('error', reject);
      writer.end();
    });
    onProgress({
      percent: 100,
      receivedMb: Math.round((received / (1024 * 1024)) * 10) / 10,
      totalMb: Math.round((received / (1024 * 1024)) * 10) / 10,
    });
  } catch (err) {
    writer.destroy();
    await fsp.unlink(destPath).catch(() => {});
    throw err;
  }

  // Launch the downloaded Windows installer detached, then exit current app cleanly
  const child = spawn(destPath, [], {
    detached: true,
    stdio: 'ignore',
  });
  child.unref();

  return { installerPath: destPath };
}

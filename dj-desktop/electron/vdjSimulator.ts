import { BrowserWindow } from 'electron';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getDefaultVirtualDjDir } from './virtualDj';

interface SimTrack {
  singer: string;
  artist: string;
  title: string;
  filePath: string;
  addedAt: string;
}

let simServer: http.Server | null = null;
let simWindow: BrowserWindow | null = null;
let simPort = 8085;
let simTracks: SimTrack[] = [];

function parseExtVdjLine(line: string): { singer: string; artist: string; title: string } {
  const getTag = (tag: string) => {
    const m = line.match(new RegExp(`<${tag}>([^<]*)</${tag}>`, 'i'));
    return m ? m[1].trim() : '';
  };
  return {
    singer: getTag('singer') || 'Guest',
    artist: getTag('artist') || 'Unknown Artist',
    title: getTag('title') || 'Karaoke Track',
  };
}

async function readM3uTracks(m3uPath: string): Promise<SimTrack[]> {
  try {
    const text = await fs.readFile(m3uPath, 'utf8');
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const parsed: SimTrack[] = [];
    let pendingMeta: { singer: string; artist: string; title: string } | null = null;

    for (const line of lines) {
      if (line.startsWith('#EXTVDJ:')) {
        pendingMeta = parseExtVdjLine(line);
      } else if (!line.startsWith('#')) {
        parsed.push({
          singer: pendingMeta?.singer || 'Guest',
          artist: pendingMeta?.artist || '',
          title: pendingMeta?.title || path.basename(line),
          filePath: line,
          addedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        });
        pendingMeta = null;
      }
    }
    return parsed;
  } catch {
    return [];
  }
}

async function renderSimulatorWindow(vdjRootDir: string): Promise<void> {
  if (!simWindow || simWindow.isDestroyed()) return;
  const baseDir = vdjRootDir.trim() || getDefaultVirtualDjDir();
  const livePlaylistPath = path.join(baseDir, 'Playlists', 'Curzaoke Live Queue.m3u');
  const cornerPngPath = path.join(baseDir, 'Curzaoke Overlay', 'Curzaoke-QR-Corner.png');

  const playlistTracks = await readM3uTracks(livePlaylistPath);
  let cornerDataUrl = '';
  try {
    const buf = await fs.readFile(cornerPngPath);
    cornerDataUrl = `data:image/png;base64,${buf.toString('base64')}`;
  } catch {
    // not exported yet
  }

  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const combined = [...simTracks];
  for (const pt of playlistTracks) {
    if (!combined.some((c) => c.filePath === pt.filePath && c.singer === pt.singer)) {
      combined.push(pt);
    }
  }

  const rowsHtml =
    combined.length === 0
      ? `<div class="empty">Waiting for tracks from Curzaoke Collection…<br/><small>Approve a song in Curzaoke and click <strong>Send to VDJ</strong> (or <strong>Sync VDJ Queue</strong>) to watch it appear here with Singer Name!</small></div>`
      : combined
          .map(
            (t, i) => `
          <div class="row">
            <span class="num">#${i + 1}</span>
            <span class="singer">${esc(t.singer)}</span>
            <span class="song"><strong>${esc(t.title)}</strong> <small>${esc(t.artist)}</small></span>
            <span class="path">${esc(path.basename(t.filePath))}</span>
          </div>`
          )
          .join('');

  const html = `<!doctype html>
<html>
<head><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: #0a0d16; color: #f1f5f9; font-family: 'Segoe UI', sans-serif; padding: 18px; display: flex; flex-direction: column; gap: 14px; height: 100vh; }
  .top { display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid rgba(255,255,255,0.1); padding-bottom: 12px; }
  .badge { background: rgba(34,197,94,0.18); color: #4ade80; border: 1px solid rgba(34,197,94,0.4); padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; }
  .grid { display: grid; grid-template-columns: 1.15fr 0.85fr; gap: 14px; flex: 1; min-height: 0; }
  .panel { background: #11182c; border: 1px solid rgba(255,255,255,0.1); border-radius: 14px; padding: 14px; display: flex; flex-direction: column; gap: 10px; overflow: hidden; }
  h2 { font-size: 14px; color: #e5c158; text-transform: uppercase; letter-spacing: 0.08em; }
  .list { overflow-y: auto; display: flex; flex-direction: column; gap: 7px; flex: 1; }
  .row { display: grid; grid-template-columns: 32px 110px 1fr 130px; align-items: center; gap: 8px; background: #19223d; padding: 9px 11px; border-radius: 9px; font-size: 13px; }
  .num { color: #94a3c4; font-weight: 800; }
  .singer { color: #38bdf8; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .song small { color: #94a3c4; margin-left: 6px; }
  .path { color: #94a3c4; font-family: Consolas, monospace; font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-align: right; }
  .empty { padding: 28px 14px; text-align: center; color: #94a3c4; font-size: 13px; line-height: 1.6; }
  .screen { position: relative; flex: 1; background: radial-gradient(circle at center, #1b2f6c, #040711); border-radius: 12px; border: 2px solid #2b3a67; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 20px; overflow: hidden; }
  .lyrics { font-size: 26px; font-weight: 900; color: #f8fafc; text-shadow: 0 4px 18px rgba(0,0,0,0.8); line-height: 1.4; }
  .lyrics span { color: #f1d67a; }
  .corner-qr { position: absolute; top: 10px; right: 10px; width: 112px; border-radius: 10px; box-shadow: 0 8px 20px rgba(0,0,0,0.65); }
  .hint { font-size: 11px; color: #94a3c4; line-height: 1.45; }
</style></head>
<body>
  <div class="top">
    <div>
      <strong style="font-size:17px;">VirtualDJ Karaoke Mode — Live Test Simulator</strong>
      <div style="font-size:12px;color:#94a3c4;margin-top:2px;">Listening on <code>http://127.0.0.1:${simPort}</code> (Network Control API + <code>Curzaoke Live Queue.m3u</code>)</div>
    </div>
    <span class="badge">● SIMULATOR ONLINE</span>
  </div>
  <div class="grid">
    <div class="panel">
      <h2>Karaoke Sideview Queue (Singer + Song)</h2>
      <div class="list">${rowsHtml}</div>
    </div>
    <div class="panel">
      <h2>Simulated Karaoke TV Output</h2>
      <div class="screen">
        ${cornerDataUrl ? `<img class="corner-qr" src="${cornerDataUrl}" />` : ''}
        <div class="lyrics"><span>♪</span> Is this the real life?<br/>Is this just fantasy... <span>♪</span></div>
      </div>
      <div class="hint">
        ${cornerDataUrl ? 'Showing your exported <code>Curzaoke-QR-Corner.png</code> in the top-right corner—exactly how VirtualDJ Video Logo displays it!' : 'Tip: Click <strong>Export for VDJ Video Screen</strong> in QR &amp; Gig Controls to see your live QR corner overlay appear on this karaoke screen!'}
      </div>
    </div>
  </div>
</body></html>`;

  await simWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
}

export async function startVirtualDjSimulator(
  vdjRootDir: string
): Promise<{ running: boolean; url: string }> {
  if (!simServer) {
    simServer = http.createServer(async (req, res) => {
      const u = new URL(req.url || '/', `http://127.0.0.1:${simPort}`);
      const script = u.searchParams.get('script') || '';

      if (u.pathname === '/query' && script === 'get_version') {
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end('VirtualDJ Simulator 2026 (Test Mode)');
        return;
      }

      if (u.pathname === '/execute') {
        const match = script.match(/sidelist_add\s+'(.+)'/i);
        if (match && match[1]) {
          const dropPath = match[1].replace(/\\'/g, "'");
          const added = await readM3uTracks(dropPath);
          if (added.length > 0) {
            simTracks = [...simTracks, ...added];
          } else {
            simTracks.push({
              singer: 'Guest',
              artist: '',
              title: path.basename(dropPath),
              filePath: dropPath,
              addedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            });
          }
          renderSimulatorWindow(vdjRootDir).catch(() => {});
        }
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end('OK');
        return;
      }

      res.writeHead(404);
      res.end('Not Found');
    });

    await new Promise<void>((resolve, reject) => {
      simServer!.once('error', reject);
      simServer!.listen(simPort, '127.0.0.1', () => resolve());
    });
  }

  if (!simWindow || simWindow.isDestroyed()) {
    simWindow = new BrowserWindow({
      width: 960,
      height: 560,
      backgroundColor: '#0a0d16',
      title: 'VirtualDJ Karaoke Mode — Live Test Simulator',
      autoHideMenuBar: true,
      webPreferences: { sandbox: true },
    });
    simWindow.on('closed', () => {
      simWindow = null;
      if (simServer) {
        simServer.close();
        simServer = null;
      }
      simTracks = [];
    });
  } else {
    simWindow.focus();
  }

  await renderSimulatorWindow(vdjRootDir);
  return { running: true, url: `http://127.0.0.1:${simPort}` };
}

export async function refreshVirtualDjSimulator(vdjRootDir: string): Promise<void> {
  if (simWindow && !simWindow.isDestroyed()) {
    await renderSimulatorWindow(vdjRootDir);
  }
}

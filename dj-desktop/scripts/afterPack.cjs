const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

function findRceditX64() {
  const localAppData = process.env.LOCALAPPDATA || '';
  const cacheDir = path.join(localAppData, 'electron-builder', 'Cache', 'winCodeSign');
  if (fs.existsSync(cacheDir)) {
    for (const entry of fs.readdirSync(cacheDir)) {
      const candidate = path.join(cacheDir, entry, 'rcedit-x64.exe');
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return null;
}

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const rcedit = findRceditX64();
  if (!rcedit) {
    console.warn('[afterPack] rcedit-x64.exe not found in electron-builder cache; skipping EXE icon patch.');
    return;
  }

  const exeName = `${context.packager.appInfo.productFilename}.exe`;
  const exePath = path.join(context.appOutDir, exeName);
  const iconPath = path.resolve(__dirname, '..', 'build', 'icon.ico');

  if (!fs.existsSync(exePath) || !fs.existsSync(iconPath)) {
    console.warn('[afterPack] Missing exe or icon.ico:', exePath, iconPath);
    return;
  }

  console.log('[afterPack] Embedding Curzaoke sapphire pick icon & version info into', exeName);
  execFileSync(rcedit, [
    exePath,
    '--set-icon',
    iconPath,
    '--set-version-string',
    'ProductName',
    'Curzaoke Collection',
    '--set-version-string',
    'FileDescription',
    'Curzaoke Collection — Virtual DJ Karaoke Companion',
    '--set-version-string',
    'CompanyName',
    'Curzaoke',
    '--set-version-string',
    'LegalCopyright',
    'Curzaoke',
    '--set-file-version',
    '1.0.0',
    '--set-product-version',
    '1.0.0',
  ]);
  console.log('[afterPack] Successfully patched EXE icon!');
};

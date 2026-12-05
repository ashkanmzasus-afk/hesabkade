const fs = require('fs');
const path = require('path');
const sharp = require(path.join(__dirname, '../android/node_modules/sharp'));
const root = path.resolve(__dirname, '..');

const file = p => path.join(root, p);
const read = p => fs.readFileSync(file(p), 'utf8');

async function inspectPng(relativePath, expectedSize) {
  const fullPath = file(relativePath);
  if (!fs.existsSync(fullPath)) throw new Error('Missing generated icon: ' + relativePath);
  const image = sharp(fullPath);
  const meta = await image.metadata();
  if (meta.format !== 'png' || meta.width !== expectedSize || meta.height !== expectedSize) {
    throw new Error('Unexpected PNG dimensions/format: ' + relativePath + ' (' + meta.width + 'x' + meta.height + ')');
  }
  const stats = await image.stats();
  if (!stats.channels[3] || stats.channels[3].max === 0 ||
      !stats.channels.slice(0, 3).some(channel => channel.max > 0)) {
    throw new Error('Generated icon is blank/transparent: ' + relativePath);
  }
  return fs.readFileSync(fullPath);
}

function findFiles(dir, wanted, found = []) {
  if (!fs.existsSync(dir)) return found;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const target = path.join(dir, entry.name);
    if (entry.isDirectory()) findFiles(target, wanted, found);
    else if (wanted.includes(entry.name)) found.push(target);
  }
  return found;
}

(async () => {
  const source = file('hesabkade-logo-transparent.png');
  if (!fs.existsSync(source)) throw new Error('Uploaded PNG source is missing');

  const generator = read('android/scripts/generate-icons.js');
  if (!generator.includes('hesabkade-logo-transparent.png') || !generator.includes('icon-foreground.png') || !generator.includes('icon-background.png')) {
    throw new Error('Generator is not using the approved PNG source for Android icons');
  }

  const manifest = JSON.parse(read('pwa/manifest.webmanifest'));
  for (const name of ['icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png']) {
    if (!manifest.icons.some(icon => icon.src === name)) throw new Error('PWA manifest is missing ' + name);
  }

  const sw = read('pwa/sw.js');
  const androidSw = read('android/pwa-source/sw.js');
  if (!sw.includes('hesabkade-v8') || !androidSw.includes('hesabkade-v8')) {
    throw new Error('Service worker cache version was not bumped in both copies');
  }
  if (!sw.includes('./icons/icon-192.png') || !sw.includes('./icons/icon-512.png')) {
    throw new Error('Service worker does not precache generated PNG icons');
  }

  await inspectPng('android/assets/icon-only.png', 1024);
  await inspectPng('android/assets/icon-foreground.png', 1024);
  await inspectPng('android/assets/icon-background.png', 1024);
  for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['maskable-512.png', 512], ['apple-touch-icon.png', 180]]) {
    const a = await inspectPng('pwa/icons/' + name, size);
    const b = await inspectPng('android/pwa-source/icons/' + name, size);
    if (!a.equals(b)) throw new Error('PWA and Android mirror differ: ' + name);
  }

  const resRoot = file('android/android/app/src/main/res');
  const nativeIcons = findFiles(resRoot, ['ic_launcher.png', 'ic_launcher_foreground.png']);
  if (!nativeIcons.some(p => path.basename(p) === 'ic_launcher.png') ||
      !nativeIcons.some(p => path.basename(p) === 'ic_launcher_foreground.png')) {
    throw new Error('Capacitor native launcher icon resources were not generated');
  }
  for (const icon of nativeIcons) {
    const meta = await sharp(icon).metadata();
    const stats = await sharp(icon).stats();
    if (meta.format !== 'png' || !meta.width || !meta.height ||
        !stats.channels.slice(0, 3).some(channel => channel.max > 0)) {
      throw new Error('Native launcher resource is invalid or blank: ' + icon);
    }
  }

  console.log('PASS: PNG source, generated PWA icons, cache version, and native Android launcher resources verified.');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

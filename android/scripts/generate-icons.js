// Generate every install icon from the exact image embedded in the app header logo.
const fs = require('fs');
const path = require('path');
const { Resvg } = require('@resvg/resvg-js');

const androidRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(androidRoot, '..');
const source = fs.readFileSync(path.join(repoRoot, 'pwa', 'icon-source.svg'), 'utf8');

function render(size, target) {
  const png = new Resvg(source, { fitTo: { mode: 'width', value: size } }).render().asPng();
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, png);
}

render(1024, path.join(androidRoot, 'assets', 'icon-only.png'));
for (const dir of [
  path.join(repoRoot, 'pwa', 'icons'),
  path.join(androidRoot, 'pwa-source', 'icons')
]) {
  render(192, path.join(dir, 'icon-192.png'));
  render(512, path.join(dir, 'icon-512.png'));
  render(512, path.join(dir, 'maskable-512.png'));
  render(180, path.join(dir, 'apple-touch-icon.png'));
}
console.log('All Android and PWA icons regenerated from pwa/logo-hesabkade-transparent.svg');

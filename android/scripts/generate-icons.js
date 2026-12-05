// Generate Android and PWA install icons from the user-approved transparent PNG source.
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const androidRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(androidRoot, '..');
const sourcePath = path.join(repoRoot, 'hesabkade-logo-transparent.png');

async function main() {
  if (!fs.existsSync(sourcePath)) {
    throw new Error('Required icon source is missing: hesabkade-logo-transparent.png');
  }

  const metadata = await sharp(sourcePath).metadata();
  if (metadata.format !== 'png' || !metadata.width || !metadata.height) {
    throw new Error('Icon source must be a readable PNG image.');
  }

  // Keep the entire original logo visible, centered on a transparent square.
  const square = await sharp(sourcePath)
    .resize(1024, 1024, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();

  const androidAssets = path.join(androidRoot, 'assets');
  fs.mkdirSync(androidAssets, { recursive: true });
  fs.writeFileSync(path.join(androidAssets, 'icon-only.png'), square);
  fs.writeFileSync(path.join(androidAssets, 'icon-foreground.png'), square);
  // Adaptive launcher icons require an explicit background resource.
  await sharp({ create: { width: 1024, height: 1024, channels: 4, background: { r: 74, g: 35, b: 103, alpha: 1 } } })
    .png()
    .toFile(path.join(androidAssets, 'icon-background.png'));

  for (const dir of [
    path.join(repoRoot, 'pwa', 'icons'),
    path.join(androidRoot, 'pwa-source', 'icons')
  ]) {
    fs.mkdirSync(dir, { recursive: true });
    for (const size of [192, 512]) {
      await sharp(square).resize(size, size).png().toFile(path.join(dir, `icon-${size}.png`));
    }
    await sharp(square).resize(512, 512).png().toFile(path.join(dir, 'maskable-512.png'));
    await sharp(square).resize(180, 180).png().toFile(path.join(dir, 'apple-touch-icon.png'));
  }

  console.log('Android and PWA icons generated from hesabkade-logo-transparent.png');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

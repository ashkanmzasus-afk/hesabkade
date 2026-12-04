// Build Capacitor web assets from the canonical PWA source.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const source = path.resolve(process.cwd(), process.argv[2] || '../pwa/index.html');
const sourceDir = path.dirname(source);
const www = path.join(root, 'www');
let html = fs.readFileSync(source, 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
const app = scripts.find(m => m[1].includes("var K='anbar_db_v1'"));
if (!app) throw new Error('Main app script not found');
const serviceWorker = scripts.find(m => m[1].includes('serviceWorker'));
fs.rmSync(www, { recursive: true, force: true });
fs.mkdirSync(path.join(www, 'js'), { recursive: true });
fs.writeFileSync(path.join(www, 'js/app.js'), app[1]);
html = html.replace(app[0],
  '<script src="js/hk-store.js"></script>' +
  '<script src="js/hk-schema.js"></script>' +
  '<script src="js/hk-sync.js"></script>' +
  '<script src="js/hk-boot.js"></script>');
html = html.replace(/<script src="hk-sync\.js"><\/script>\s*/g, '');
if (serviceWorker) html = html.replace(serviceWorker[0], '');
html = html.replace(/<div id="pwaBar"[\s\S]*?<\/div>\s*/, '');
html = html.replace(/<link rel="manifest"[^>]*>\s*/, '');
fs.writeFileSync(path.join(www, 'index.html'), html);
fs.copyFileSync(path.join(root, 'src/js/hk-store.js'), path.join(www, 'js/hk-store.js'));
fs.copyFileSync(path.join(root, 'src/js/hk-boot.js'), path.join(www, 'js/hk-boot.js'));
fs.copyFileSync(path.join(sourceDir, 'hk-sync.js'), path.join(www, 'js/hk-sync.js'));
const schema = fs.readFileSync(path.join(root, 'db/sqlite-schema.sql'), 'utf8');
fs.writeFileSync(path.join(www, 'js/hk-schema.js'), 'HKStore.SCHEMA=' + JSON.stringify(schema) + ';');
fs.cpSync(path.join(sourceDir, 'icons'), path.join(www, 'icons'), { recursive: true });
// Fail the Android build if the hosted-sync client or real header logo is missing.
const builtApp = fs.readFileSync(path.join(www, 'js/app.js'), 'utf8');
const builtHtml = fs.readFileSync(path.join(www, 'index.html'), 'utf8');
const required = [
  [path.join(www, 'js/hk-sync.js'), 'hosted sync client'],
  [path.join(www, 'icons/logo.png'), 'header logo image']
];
for (const [file, label] of required) {
  if (!fs.existsSync(file) || fs.statSync(file).size === 0) throw new Error('Missing Android asset: ' + label + ' (' + file + ')');
}
if (!builtHtml.includes('js/hk-sync.js') || !builtApp.includes('function vHks') || !builtApp.includes('اتصال حساب و همگام‌سازی حساب‌کده')) {
  throw new Error('Hosted server connection UI/client was not included in the Android web bundle');
}
if (!builtHtml.includes('icons/logo.png')) throw new Error('Header logo reference is missing from Android index.html');
console.log('Android web assets verified: hosted server sync UI, hk-sync.js, and logo.png');
console.log('Android web assets ready:', fs.readdirSync(www).join(', '));

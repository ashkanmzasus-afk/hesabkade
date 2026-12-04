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
html = html.replace(/<script src="hk-gdrive\.js"><\/script>\s*/g, '');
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
console.log('Android web assets ready:', fs.readdirSync(www).join(', '));

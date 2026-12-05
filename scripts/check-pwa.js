const fs = require('node:fs');
const html = fs.readFileSync('pwa/index.html', 'utf8');
const scripts = [...html.matchAll(/<script>([\\s\\S]*?)<\\/script>/g)];
const main = scripts.find(item => item[1].includes("var K='anbar_db_v1'"));
if (!main) throw new Error('Main PWA application script not found');
fs.writeFileSync('/tmp/hesabkade-pwa-main.js', main[1]);
console.log('PWA main script extracted for syntax check');

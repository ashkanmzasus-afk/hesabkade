'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '../pwa');
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
  '.css': 'text/css; charset=utf-8'
};

(async () => {
  const server = http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    const resolved = path.resolve(root, '.' + pathname);
    const target = resolved === root ? path.join(root, 'index.html') : resolved;
    if (!target.startsWith(root + path.sep)) {
      res.writeHead(403).end('Forbidden'); return;
    }
    fs.readFile(target, (err, data) => {
      if (err) { res.writeHead(404).end('Not found'); return; }
      res.writeHead(200, { 'Content-Type': mime[path.extname(target)] || 'application/octet-stream' });
      res.end(data);
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const pageErrors = [];
  let syncScriptStatus = null;
  page.on('response', r => { if (new URL(r.url()).pathname.endsWith('/hk-sync.js')) syncScriptStatus = r.status(); });
  page.on('pageerror', e => pageErrors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') pageErrors.push(m.text()); });
  try {
    await page.goto('http://127.0.0.1:' + server.address().port + '/index.html', { waitUntil: 'networkidle' });
    await page.waitForSelector('#app .grid', { timeout: 10000 });
    assert.equal(syncScriptStatus, 200, 'Central server sync script did not load');
    const logo = await page.locator('#hd img').evaluate(img => ({ complete: img.complete, width: img.naturalWidth, height: img.naturalHeight }));
    assert.ok(logo.complete && logo.width > 0 && logo.height > 0, 'Header logo did not load');
    await page.locator('#nav button').filter({ hasText: 'اتصال و همگام‌سازی' }).click();
    await page.getByText('اتصال حساب و همگام‌سازی حساب‌کده', { exact: true }).waitFor({ state: 'visible', timeout: 5000 });
    assert.ok(await page.locator('#hksUrl').isVisible(), 'Hosted server URL field is not visible');
    assert.ok(await page.locator('#hksEmail').isVisible(), 'Hosted account email field is not visible');
    assert.ok(await page.locator('#syncHost').isVisible(), 'LAN connection field disappeared');
    await page.locator('#nav button').filter({ hasText: 'تنظیمات' }).click();
    const businessName = page.locator('input[oninput*="db.name=this.value"]');
    await businessName.fill('آزمایش رابط کاربری');
    assert.equal(await page.locator('#hdName').textContent(), 'آزمایش رابط کاربری', 'Business name setting did not update header');
    assert.deepEqual(pageErrors, [], 'Browser reported JavaScript errors');
    process.stdout.write('PASS: PWA renders dashboard, logo loads, hosted-server and LAN connection controls appear, settings interaction works, and browser reports no JS errors.\n');
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(err => { console.error(err); process.exitCode = 1; });

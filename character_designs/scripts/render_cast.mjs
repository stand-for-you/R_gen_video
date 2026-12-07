// Render cast sheets: node scripts/render_cast.mjs <outDir> page1?c=a page2 ...
import http from 'http';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require((process.env.PW_DIR || '/tmp/pw') + '/node_modules/playwright-core');
const charDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const [outDir, ...pages] = process.argv.slice(2);
const mime = { '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const file = path.join(charDir, decodeURIComponent(req.url.split('?')[0]));
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/nix/store/lpdrfl6n16q5zdf8acp4bni7yczzcx3h-idx-builtins/bin/chromium',
  headless: true,
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
});
let failed = 0;
try {
  fs.mkdirSync(outDir, { recursive: true });
  for (const p of pages) {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    page.on('pageerror', (e) => console.error('[PAGEERROR]', p, e));
    await page.goto(`http://127.0.0.1:${port}/${p}`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__RENDER_DONE__ === true || window.__RENDER_ERROR__, null, { timeout: 180000 });
    const err = await page.evaluate(() => window.__RENDER_ERROR__);
    if (err) { console.error('ERROR', p, err); failed++; await page.close(); continue; }
    const name = (new URLSearchParams(p.split('?')[1] || '').get('c')) || path.basename(p, '.html');
    const out = path.join(outDir, name + '.png');
    await page.screenshot({ path: out });
    console.log('Rendered:', out);
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
process.exit(failed ? 1 : 0);

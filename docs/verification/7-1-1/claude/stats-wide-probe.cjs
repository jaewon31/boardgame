// R711-03 probe: friend statistics with exact totals beyond the safe integer range (netChipsText) on narrow screens.
// Reuses the p2 fixture bundle just built by test-p2-browser (after.js). Local only, mocked stats route.
const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), assert = require('node:assert/strict');
const root = 'C:/Users/<user>/Desktop/boardgame';
const bundleDir = 'C:/Users/<user>/AppData/Local/Temp/claude/s/504994702290/scratchpad/e2e-out/p2';
const out = path.join(__dirname, 'stats-wide');
const { chromium } = require(path.join(root, '.qa-web/node_modules/playwright'));
const { WebSocketServer } = require(require.resolve('ws', { paths: [path.join(root, 'apps/server')] }));
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const server = http.createServer((req, res) => { const u = new URL(req.url, 'http://l'); if (u.pathname === '/after.js') { res.setHeader('Content-Type', 'text/javascript'); res.end(fs.readFileSync(path.join(bundleDir, 'after.js'))); } else { res.setHeader('Content-Type', 'text/html'); res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script src="/after.js"></script>'); } });
  new WebSocketServer({ server, path: '/snapshots' }).on('connection', s => s.send(JSON.stringify({ revision: 1 })));
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const report = [];
  try {
    const cases = [
      ['huge', { hands: 91000, mine: { wins: 91000, netChipsText: '9099999999909000' }, friend: { wins: 0, netChipsText: '-9099999999909000' } }, ['+9,099,999,999,909,000', '−9,099,999,999,909,000']],
      ['max-boundary', { hands: 2, mine: { wins: 1, netChips: 9007199254740991 }, friend: { wins: 1, netChipsText: '-9007199254740992' } }, ['+9,007,199,254,740,991', '−9,007,199,254,740,992']],
    ];
    for (const [width, height] of [[320, 740], [360, 740]]) for (const [name, body, expected] of cases) {
      const ctx = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true }); const page = await ctx.newPage(); const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.route('**/friends/**/stats', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }));
      await page.goto(`http://127.0.0.1:${server.address().port}?screen=friends`);
      await page.getByRole('button', { name: '전적', exact: true }).nth(0).click();
      for (const text of expected) await page.getByText(text, { exact: true }).waitFor({ timeout: 5000 });
      const boxes = [];
      for (const text of expected) {
        const el = page.getByText(text, { exact: true });
        const b = await el.boundingBox();
        const fits = await el.evaluate(n => n.scrollWidth <= n.clientWidth + 1);
        boxes.push({ text, ...b, fits });
        assert.ok(b.x >= 0 && b.x + b.width <= width, JSON.stringify({ width, name, text, b }));
        assert.ok(fits, 'text not clipped: ' + JSON.stringify({ width, name, text }));
      }
      // Two values must not overlap each other.
      const [a, c] = boxes; assert.ok(a.x + a.width <= c.x || c.x + c.width <= a.x || a.y + a.height <= c.y || c.y + c.height <= a.y, 'values overlap');
      const color = await Promise.all(expected.map(t => page.getByText(t, { exact: true }).evaluate(n => getComputedStyle(n).color)));
      assert.notEqual(color[0], color[1], 'gain and loss colors differ');
      await page.screenshot({ path: path.join(out, `${name}-${width}.png`) });
      assert.deepEqual(errors, []);
      report.push({ width, name, boxes: boxes.map(b => ({ text: b.text, x: Math.round(b.x), w: Math.round(b.width), h: Math.round(b.height) })), color, result: 'PASS' });
      await ctx.close();
    }
    console.log(JSON.stringify(report, null, 1)); console.log('STATS WIDE PROBE PASS', report.length);
  } finally { await browser.close(); server.close(); }
})().catch(e => { console.error(e); process.exit(1); });

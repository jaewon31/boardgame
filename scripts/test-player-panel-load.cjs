// FT-BUG-022 load probe: 21 real GameScreens (10-seat table, turn glow on) in one headless Chrome — the same
// shape as the capacity E2E. On one page the turn is moved repeatedly; we time how long the new actor's turn
// timer takes to appear (render latency under load) and read Chrome's per-page task time. Loopback only.
// Usage: node scripts/test-player-panel-load.cjs [label] [--pages=21] [--moves=12]  → .qa-web/player-panel-load/<label>.json
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const root = path.resolve(__dirname, '..'), out = path.join(root, '.qa-web/player-panel-load');
const args = process.argv.slice(2), label = args.find(a => !a.startsWith('--')) ?? 'run';
const num = (k, d) => Number((args.find(a => a.startsWith(`--${k}=`)) ?? '').split('=')[1] || d);
const PAGES = num('pages', 21), MOVES = num('moves', 12);
const { build } = require(process.env.ESBUILD_PATH ?? path.join(root, '.qa-web/node_modules/esbuild'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const result = await build({ entryPoints: [path.join(root, 'apps/mobile/test/browser/ingame-card-chip-fixture.jsx')], bundle: true, write: false,
    plugins: [{ name: 'offline-friends', setup(b) {
      b.onResolve({ filter: /\/useFriends$/ }, () => ({ path: 'friends', namespace: 'fixture' }));
      b.onResolve({ filter: /\/FriendStatsScreen$/ }, () => ({ path: 'stats', namespace: 'fixture' }));
      b.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path: p }) => ({ contents: p === 'friends' ? 'export const useFriends=()=>({rows:[],busy:false,loading:false,request:()=>{}});' : 'export const FriendStatsScreen=()=>null;', loader: 'js' }));
    } }],
    platform: 'browser', format: 'iife', jsx: 'automatic', define: { __DEV__: 'false', 'process.env.NODE_ENV': '"production"', global: 'globalThis' },
    resolveExtensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.json'],
    alias: { '@react-native/assets-registry/registry': path.join(root, 'node_modules/react-native-web/dist/modules/AssetRegistry/index.js'),
      'react-native': path.join(root, 'apps/mobile/test/browser/native-web-shim.js'), 'react-native-svg': path.join(root, 'node_modules/react-native-svg/src/ReactNativeSVG.web.ts'),
      'expo-asset': path.join(root, 'apps/mobile/test/browser/expo-asset-stub.js') },
    loader: { '.png': 'dataurl', '.jpg': 'dataurl', '.wav': 'dataurl', '.otf': 'dataurl', '.ttf': 'dataurl', '.woff': 'dataurl' }, logLevel: 'error' });
  const html = '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<style>html,body,#root{height:100%;margin:0;display:flex;flex-direction:column}body{background:#0B0908}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>';
  const server = http.createServer((req, res) => { res.setHeader('Cache-Control', 'no-store');
    if (req.url === '/bundle.js') { res.setHeader('Content-Type', 'text/javascript; charset=utf-8'); res.end(result.outputFiles[0].text); }
    else { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(html); } });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? path.join(root, '.qa-web/node_modules/playwright'));
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome' });
  const pages = [];
  try {
    for (let i = 0; i < PAGES; i++) {
      // Same browser shape as the capacity E2E: one context per player, 390 × 844.
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      await context.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
      const page = await context.newPage();
      await page.goto(`${origin}/?seats=10&scenario=bets&actor=p${1 + (i % 9)}`);
      await page.getByTestId('web-game-table').waitFor();
      pages.push({ page, context });
    }
    await sleep(2500);
    // Whole-browser load for 8 s: CPU seconds of the headless Chrome processes (renderers + GPU/compositor) and
    // the main-thread task time summed over every page.
    const cpuNow = () => { try {
      const ps = require('node:child_process').execFileSync('powershell', ['-NoProfile', '-Command',
        "$ids = (Get-CimInstance Win32_Process -Filter \"name='chrome.exe'\" | Where-Object { $_.CommandLine -match '--headless' }).ProcessId; if ($ids) { (Get-Process -Id $ids -ErrorAction SilentlyContinue | Measure-Object -Property CPU -Sum).Sum } else { 0 }"], { encoding: 'utf8' });
      return Number(ps.trim()) || 0; } catch { return NaN; } };
    const sessions = await Promise.all(pages.map(async p => { const c = await p.context.newCDPSession(p.page); await c.send('Performance.enable'); return c; }));
    const taskSum = async () => (await Promise.all(sessions.map(async c => (await c.send('Performance.getMetrics')).metrics.find(x => x.name === 'TaskDuration').value))).reduce((a, b) => a + b, 0);
    const c1 = cpuNow(), s1 = await taskSum(), w0 = Date.now();
    await sleep(8000);
    const c2 = cpuNow(), s2 = await taskSum(), wsec = (Date.now() - w0) / 1000;
    const load = { chromeCpuPerSec: +((c2 - c1) / wsec).toFixed(2), pagesTaskMsPerSec: +(((s2 - s1) * 1000) / wsec).toFixed(1) };
    const probe = pages[0].page;
    const cdp = await pages[0].context.newCDPSession(probe); await cdp.send('Performance.enable');
    const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value]));
    const NAMES = ['나', '아주긴닉네임플레이어', 'VeryLongNickname_01', '민수', '지훈', '서연', '하은', '도운', '유나', '태오'];
    const m1 = await metrics(), t0 = Date.now();
    const latencies = [];
    for (let k = 0; k < MOVES; k++) {
      const id = `p${1 + ((k + 4) % 9)}`, want = `${NAMES[Number(id.slice(1))]} 자리`;
      // Time from the state change to the first frame that shows the new actor's timer.
      const ms = await probe.evaluate(([a, label]) => new Promise(resolve => {
        const start = performance.now(); window.setActor(a);
        const tick = () => { const t = document.querySelector(`[data-testid="web-seat"][aria-label="${label}"] [data-testid="turn-timer"]`);
          if (t) resolve(performance.now() - start); else requestAnimationFrame(tick); };
        requestAnimationFrame(tick);
      }), [id, want]);
      latencies.push(+ms.toFixed(1));
      await sleep(400);
    }
    const m2 = await metrics(), secs = (Date.now() - t0) / 1000;
    const sorted = [...latencies].sort((a, b) => a - b), pct = q => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
    const report = { label, pages: PAGES, moves: MOVES, load, latencyMs: { median: pct(0.5), p90: pct(0.9), max: sorted[sorted.length - 1], all: latencies },
      probePage: { taskMsPerSec: +(((m2.TaskDuration - m1.TaskDuration) * 1000) / secs).toFixed(1), scriptMsPerSec: +(((m2.ScriptDuration - m1.ScriptDuration) * 1000) / secs).toFixed(1) } };
    fs.writeFileSync(path.join(out, `${label}.json`), JSON.stringify(report, null, 2));
    console.log(`LOAD [${label}] ${PAGES} pages · turn render latency median ${report.latencyMs.median} ms · p90 ${report.latencyMs.p90} ms · max ${report.latencyMs.max} ms · probe task ${report.probePage.taskMsPerSec} ms/s · Chrome CPU ${load.chromeCpuPerSec} core-s/s · all pages main thread ${load.pagesTaskMsPerSec} ms/s`);
  } finally { for (const p of pages) await p.context.close().catch(() => {}); await browser.close(); server.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });

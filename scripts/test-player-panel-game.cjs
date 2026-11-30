// FT-UI-022 in-game player panel behaviour on the real GameScreen (ingame-card-chip-fixture.jsx, synthetic state):
// neon only on the player on the clock (moved live, twice round the table), nothing left on the previous actor,
// no stacked animation loops (animation-frame rate stays flat), reduce-motion / low-power fallback, winner without neon.
// Loopback only. Usage: node scripts/test-player-panel-game.cjs   → .qa-web/player-panel-game/
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const root = path.resolve(__dirname, '..'), out = path.join(root, '.qa-web/player-panel-game');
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
  const checks = [], errors = [];
  const check = (label, ok, detail) => checks.push({ label, ok: !!ok, detail });
  // Count animation frames (a leaked or doubled Animated loop raises the rate).
  const countFrames = () => { window.__frames = 0; const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = cb => { window.__frames++; return raf(cb); }; };
  const open = async (opts = {}, query = 'seats=10&scenario=bets') => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'ko-KR', reducedMotion: opts.reducedMotion ?? 'no-preference' });
    await context.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    if (opts.lowPower) await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'hardwareConcurrency', { get: () => 2 }));
    await context.addInitScript(countFrames);
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
    await page.goto(`${origin}/?${query}`); await page.getByTestId('web-game-table').waitFor(); await sleep(1600);
    return { page, context };
  };
  // Where the neon is: owner label of every halo / sweep / timer on the table.
  const neon = page => page.evaluate(() => {
    const owner = e => e.closest('[data-testid="web-hero"]') ? 'hero' : e.closest('[data-testid="web-seat"]')?.getAttribute('aria-label') ?? 'other';
    const list = sel => [...document.querySelectorAll(`[data-testid="web-game-table"] ${sel}`)].map(owner);
    return { halos: list('[data-testid="panel-halo"]'), sweeps: list('[data-testid="avatar-sweep"]'), timers: list('[data-testid="turn-timer"]') };
  });
  const rate = async page => { await page.evaluate(() => { window.__frames = 0; }); await sleep(1000); return page.evaluate(() => window.__frames); };
  try {
    // 1) Live turn changes: twice round the table (opponents p1…p9 and the viewer).
    const { page, context } = await open();
    const NAMES = ['나', '아주긴닉네임플레이어', 'VeryLongNickname_01', '민수', '지훈', '서연', '하은', '도운', '유나', '태오'];
    const start = await neon(page);
    check('my turn: neon, sweep and timer only on my panel', start.halos.join() === 'hero' && start.sweeps.join() === 'hero' && start.timers.join() === 'hero', start);
    const before = await rate(page);
    const order = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'me'];
    let wrong = [];
    for (let lap = 0; lap < 2; lap++) for (const id of order) {
      await page.evaluate(a => window.setActor(a), id); await sleep(120);
      const n = await neon(page), want = id === 'me' ? 'hero' : `${NAMES[Number(id.slice(1))]} 자리`;
      if (n.halos.join() !== want || n.timers.join() !== want || n.sweeps.join() !== want) wrong.push({ id, ...n });
      if (lap === 0 && ['p2', 'p5', 'me'].includes(id)) await page.screenshot({ path: path.join(out, `turn-${id}-390.png`) });
    }
    check('20 live turn changes: neon/sweep/timer always on the actor only, nothing left on the previous player', wrong.length === 0, wrong.slice(0, 3));
    await page.evaluate(() => window.setActor(null)); await sleep(150);
    const none = await neon(page);
    check('no actor (between turns): no neon anywhere', none.halos.length === 0 && none.sweeps.length === 0 && none.timers.length === 0, none);
    await page.evaluate(() => window.setActor('me')); await sleep(1600);
    const after = await rate(page);
    check(`animation-frame rate flat after 20 turn changes (${before}/s → ${after}/s)`, after <= before * 1.5 + 5, { before, after });
    const renders = await page.evaluate(() => window.renders);
    check(`fixture re-rendered once per turn change (${renders})`, renders <= 1 + 22 + 2, { renders });
    await context.close();
    // 1b) FT-BUG-022: web glow is a stepped CSS animation (compositor, redraws only on change), paused while hidden.
    {
      const { page: p, context: c } = await open();
      const css = await p.locator('[data-testid="web-hero"] [data-testid="panel-halo"]').evaluate(e => { const s = getComputedStyle(e); return { name: s.animationName, timing: s.animationTimingFunction }; });
      check(`web glow is a stepped CSS animation (${css.name}, ${css.timing})`, css.name !== 'none' && /steps\(/.test(css.timing), css);
      const setHidden = hidden => p.evaluate(h => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => h ? 'hidden' : 'visible' });
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); }, hidden);
      await setHidden(true); await sleep(150);
      const hidden = await p.evaluate(() => ({ sweeps: document.querySelectorAll('[data-testid="avatar-sweep"]').length,
        anim: [...document.querySelectorAll('[data-testid="panel-halo"]')].map(e => getComputedStyle(e).animationName) }));
      check(`hidden page: decorative motion stopped (sweep ${hidden.sweeps}, halo ${hidden.anim.join('/')})`, hidden.sweeps === 0 && hidden.anim.every(a => a === 'none'), hidden);
      // While hidden the game keeps running: the turn moves to an opponent.
      await p.evaluate(() => window.setActor('p4')); await sleep(150);
      const during = await neon(p);
      check('hidden page: turn state and timer still follow the server state', during.timers.join() === '지훈 자리' && during.halos.join() === '지훈 자리', during);
      await setHidden(false); await sleep(200);
      const back = await neon(p);
      const anim = await p.locator('[data-testid="web-seat"][aria-label="지훈 자리"] [data-testid="panel-halo"]').evaluate(e => getComputedStyle(e).animationName);
      check(`back on screen: glow animates again on the current actor only (${anim})`, back.halos.join() === '지훈 자리' && back.sweeps.join() === '지훈 자리' && back.timers.join() === '지훈 자리' && anim !== 'none', back);
      await p.screenshot({ path: path.join(out, 'visible-again-390.png') });
      await c.close();
    }
    // 2) Reduce motion and low power: static strong look (halo, no sweep, steady opacity).
    for (const [label, opts] of [['reduce motion', { reducedMotion: 'reduce' }], ['low power (2 cores)', { lowPower: true }]]) {
      const { page: p, context: c } = await open(opts);
      const n = await neon(p);
      const o1 = await p.locator('[data-testid="panel-halo"]').first().evaluate(e => +getComputedStyle(e).opacity); await sleep(700);
      const o2 = await p.locator('[data-testid="panel-halo"]').first().evaluate(e => +getComputedStyle(e).opacity);
      check(`${label}: static strong glow (halo ${n.halos.length}, sweep ${n.sweeps.length}, opacity ${o1}/${o2})`, n.halos.length === 1 && n.sweeps.length === 0 && o1 === 1 && o2 === 1);
      await p.screenshot({ path: path.join(out, `fallback-${label.split(' ')[0]}-390.png`) });
      await c.close();
    }
    // 3) Showdown / winner: no neon; WINNER pill on the winner; departed and folded stay readable.
    {
      const { page: p, context: c } = await open({}, 'seats=6&scenario=showdown');
      const n = await neon(p);
      check('settled hand: no neon or timer', n.halos.length === 0 && n.timers.length === 0, n);
      check('winner shows the WINNER pill', await p.getByTestId('status-winner').count() >= 1);
      await p.screenshot({ path: path.join(out, 'showdown-6p-390.png') });
      await c.close();
    }
  } catch (e) { errors.push('HARNESS: ' + (e.stack ?? e)); }
  finally {
    await browser.close(); server.close();
    fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify({ checks, errors }, null, 2));
    const failed = checks.filter(c => !c.ok);
    console.log(`PLAYER PANEL GAME ${failed.length || errors.length ? 'FAIL' : 'PASS'} ${checks.length - failed.length}/${checks.length} · errors ${errors.length} → ${path.relative(root, out)}`);
    for (const c of checks) console.log(`  ${c.ok ? '✓' : '✖'} ${c.label}${c.ok ? '' : ' ' + JSON.stringify(c.detail ?? '')}`);
    for (const e of errors.slice(0, 5)) console.log('  ERROR', e.slice(0, 300));
    if (failed.length || errors.length) process.exitCode = 1;
  }
})().catch(e => { console.error(e); process.exitCode = 1; });

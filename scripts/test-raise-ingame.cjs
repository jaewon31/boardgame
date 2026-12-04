// 6-4-3 / 6-4-4 in the real GameScreen (ingame-card-chip-fixture.jsx, scenario=raise): the table never moves.
// For 2/6/10 seats × phone and PC sizes, every button (raise open, gauge drag, preset, typing, 완료, Enter, X, chat,
// review, menu, call, fold) is pressed and the table geometry (size, position, scroll, seats, board, pot, bets, my
// cards, my panel) must stay identical. Also: gauge placement (outside the sheet, clear of board/pot/my cards), gem
// finish on the real bar, and FT-BUG-023 (folding keeps my panel and cards in place).
// Usage: node scripts/test-raise-ingame.cjs   → checks + screenshots in .qa-web/raise-ingame
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const root = path.resolve(__dirname, '..'), out = path.resolve(root, process.env.RAISE_INGAME_OUT ?? '.qa-web/raise-ingame');
const { build } = require(process.env.ESBUILD_PATH ?? path.join(root, '.qa-web/node_modules/esbuild'));
const SIZES = [[390, 844], [360, 780], [375, 667], [320, 568], [1440, 900]];
const SEATS = [2, 6, 10];

const GEOM = () => {
  const t = document.querySelector('[data-testid="web-game-table"]'), r = e => { if (!e) return null; const b = e.getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map(v => Math.round(v * 10) / 10); };
  const scroll = t.querySelector('[data-testid="table-seat-scroll"]');
  const pot = (t.querySelector('[data-testid="pot-pill"]') ?? t.querySelector('[data-testid="web-community"] > div'))?.getBoundingClientRect();
  return { table: r(t), art: r(t.querySelector('[data-testid="table-art"]')), scrollTop: scroll ? scroll.scrollTop : 0,
    seats: [...t.querySelectorAll('[data-testid="web-seat"]')].map(r), board: r(t.querySelector('[data-testid="board-cards"]')),
    pot: pot ? [Math.round((pot.left + pot.width / 2) * 10) / 10, Math.round(pot.top * 10) / 10] : null,
    bets: [...t.querySelectorAll('[data-testid="seat-bet"]')].map(e => r(e.parentElement)),
    heroCards: r(t.querySelector('[data-testid="web-hero"] > div')), heroPanel: r(t.querySelector('[data-testid="hero-emote"]')), hero: r(t.querySelector('[data-testid="web-hero"]')) };
};
/** Coverage of the main table parts by the open sheet and by the gauge. */
const COVER = () => {
  const rect = e => { const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; };
  const deep = el => [el, ...el.querySelectorAll('*')].map(rect).filter(b => b.w > 0 && b.h > 0).reduce((u, b) => !u ? b : { x: Math.min(u.x, b.x), y: Math.min(u.y, b.y), w: Math.max(u.x + u.w, b.x + b.w) - Math.min(u.x, b.x), h: Math.max(u.y + u.h, b.y + b.h) - Math.min(u.y, b.y) }, null);
  const inter = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const t = document.querySelector('[data-testid="web-game-table"]'), tb = rect(t);
  const vis = b => ({ ...b, y: Math.max(b.y, tb.y), h: Math.max(0, Math.min(b.y + b.h, tb.y + tb.h) - Math.max(b.y, tb.y)) });
  const sheet = rect(document.querySelector('[data-testid="raise-panel"]')), g = document.querySelector('[data-testid="raise-gauge-dock"]'), G = g && rect(g);
  const track = document.querySelector('[data-testid="raise-gauge"]');
  const parts = { board: t.querySelector('[data-testid="board-cards"]'), pot: (t.querySelector('[data-testid="pot-pill"]') ?? t.querySelector('[data-testid="web-community"] > div')), myCards: t.querySelector('[data-testid="web-hero"] > div'), myPanel: t.querySelector('[data-testid="hero-emote"]') };
  // 6-4-5: the pot pill is measured as drawn; its 44 px touch box (a child reaching 8 px past it) is invisible.
  const pct = (el, c) => { const b = vis(el.dataset.testid === 'pot-pill' ? rect(el) : deep(el)); const a = b.w * b.h; return a > 0 ? Math.round(inter(b, c) / a * 100) : 0; };
  const seats = [...t.querySelectorAll('[data-testid="web-seat"]')].map(deep).map(vis), bets = [...t.querySelectorAll('[data-testid="seat-bet"], [data-testid="hero-bet"]')].map(deep);
  return { sheet: [Math.round(sheet.w), Math.round(sheet.h)], track: track ? Math.round(track.getBoundingClientRect().height) : 0, gauge: G && [Math.round(G.x), Math.round(G.y), Math.round(G.h)],
    bySheet: Object.fromEntries(Object.entries(parts).map(([k, el]) => [k, el ? pct(el, sheet) : null])), seatsBySheet: seats.filter(b => b.h > 0 && inter(b, sheet) > 0).length, betsBySheet: bets.filter(b => inter(b, sheet) > 0).length,
    byGauge: G ? Object.fromEntries(Object.entries(parts).map(([k, el]) => [k, el ? pct(el, G) : null])) : null,
    gaugeSeats: G ? seats.filter(b => b.h > 0 && inter(b, G) > 0).length : 0, gaugeBets: G ? bets.filter(b => inter(b, G) > 0).length : 0,
    gaugeInside: G ? G.x >= sheet.x + sheet.w - 0.5 : null, seats: seats.length,
    stack: document.querySelector('[data-testid="raise-stack"]')?.textContent ?? null };
};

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
  const html = '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Table Mate · 레이즈 인게임</title>' +
    '<style>html,body,#root{height:100%;margin:0;display:flex;flex-direction:column}body{background:#0B0908}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>';
  const server = http.createServer((req, res) => { res.setHeader('Cache-Control', 'no-store');
    if (req.url === '/bundle.js') { res.setHeader('Content-Type', 'text/javascript; charset=utf-8'); res.end(result.outputFiles[0].text); }
    else { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(html); } });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? path.join(root, '.qa-web/node_modules/playwright'));
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome' });
  const checks = [], info = [], errors = [];
  const check = (label, ok) => checks.push({ label, ok: !!ok });
  try {
    const context = await browser.newContext({ deviceScaleFactor: 2, locale: 'ko-KR' });
    await context.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
    for (const seats of SEATS) for (const [w, h] of SIZES) {
      const tag = `${seats}p ${w}×${h}`, shot = name => page.screenshot({ path: path.join(out, `${seats}p-${w}x${h}-${name}.png`) });
      await page.setViewportSize({ width: w, height: h });
      await page.goto(`${origin}/?seats=${seats}&scenario=raise&chat=1`);
      await page.getByRole('button', { name: '레이즈 금액 선택' }).waitFor();
      await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(400);
      const g0 = await page.evaluate(GEOM);
      if (seats === 6 || w === 390) await shot('closed');
      const moved = [];
      const step = async (name, run) => { await run(); await page.waitForTimeout(220); const g = await page.evaluate(GEOM);
        const d = Object.keys(g0).filter(k => JSON.stringify(g[k]) !== JSON.stringify(g0[k])); if (d.length) moved.push(`${name}: ${d.join(',')}`); };
      await step('raise open', () => page.getByRole('button', { name: '레이즈 금액 선택' }).click());
      await page.getByTestId('raise-panel').waitFor(); await page.waitForTimeout(150);
      const c = await page.evaluate(COVER);
      if (seats === 6 || w === 390) await shot('raise');
      const keyClear = c.byGauge && !c.byGauge.board && !c.byGauge.pot && !c.byGauge.myCards;
      check(`${tag}: gauge outside the sheet, track ${c.track}px, never on board/pot/my cards (${JSON.stringify(c.byGauge)}), sheet never on board/pot (${c.bySheet.board}/${c.bySheet.pot}%)`,
        c.gauge && c.gaugeInside && c.track >= 60 && c.track <= 220 && keyClear && c.bySheet.board === 0 && c.bySheet.pot === 0);
      check(`${tag}: exact stack shown in the sheet ("${c.stack}")`, c.stack === '보유 26,400');
      info.push(`${tag} sheet ${c.sheet.join('×')} covers my cards ${c.bySheet.myCards}% · my panel ${c.bySheet.myPanel}% · seats ${c.seatsBySheet}/${c.seats} · bets ${c.betsBySheet} | gauge track ${c.track}px covers seats ${c.gaugeSeats} · bets ${c.gaugeBets}`);
      // Gauge ⇄ input ⇄ bar, no table scroll.
      const val = () => page.evaluate(() => ({ input: document.querySelector('[data-testid="raise-input"]').value, now: document.querySelector('[data-testid="raise-gauge"]').getAttribute('aria-valuenow'),
        bar: document.querySelector('[data-testid="raise-confirm"]')?.getAttribute('aria-label') }));
      const gb = await page.getByTestId('raise-gauge').boundingBox();
      await step('gauge drag', async () => { await page.mouse.move(gb.x + gb.width / 2, gb.y + gb.height - 3); await page.mouse.down(); await page.mouse.move(gb.x + gb.width / 2, gb.y - 40, { steps: 6 }); await page.mouse.up(); });
      const top = await val();
      await step('preset 3×', () => page.getByRole('button', { name: /^3× / }).click());
      const p3 = await val();
      check(`${tag}: gauge top → ${top.input} (${top.bar}); 3× → ${p3.input}/${p3.now} (${p3.bar})`, top.input === '26400' && top.bar === '레이즈 26,400 확정' && p3.input === '1200' && p3.now === '1200' && p3.bar === '레이즈 1,200 확정');
      await step('type', async () => { await page.getByTestId('raise-field').click(); await page.getByTestId('raise-input').fill('2500'); });
      const typing = await page.evaluate(() => ({ done: !!document.querySelector('[data-testid="raise-done"]'), gauge: !!document.querySelector('[data-testid="raise-gauge-dock"]') }));
      await step('완료', () => page.getByTestId('raise-done').click());
      await step('Enter', async () => { await page.getByTestId('raise-field').click(); await page.getByTestId('raise-input').press('Enter'); });
      const after = await page.evaluate(() => ({ sent: window.sent ?? null, open: !!document.querySelector('[data-testid="raise-panel"]'), value: document.querySelector('[data-testid="raise-input"]')?.value,
        focused: document.activeElement?.getAttribute('data-testid') === 'raise-input' }));
      check(`${tag}: typing shows 완료 and hides the gauge (${typing.done}/${!typing.gauge}); 완료 and Enter only close the keyboard (open ${after.open}, value ${after.value}, focused ${after.focused})`,
        typing.done && !typing.gauge && after.open && after.value === '2500' && !after.focused);
      await step('X close', () => page.getByTestId('raise-close').click());
      await step('chat open', () => page.getByTestId('chat-toggle').click());
      await step('chat close', () => page.getByRole('button', { name: '채팅 닫기' }).last().click());
      await step('review open', () => page.getByTestId('history-toggle').click());
      await step('review close', () => page.getByRole('button',{name:'히스토리 닫기',exact:true}).click());
      await step('menu open', () => page.getByTestId('side-menu-toggle').click());
      await step('menu close', () => page.getByRole('button', { name: '메뉴 닫기', exact: true }).click());
      // Bet actions: the server's next snapshot is applied locally (fixture); geometry must stay put (FT-BUG-023 = fold).
      await step('call', async () => { await page.getByRole('button', { name: /^콜/ }).first().click(); await page.evaluate(() => window.setMine('call')); });
      await step('reset', () => page.evaluate(() => window.setMine(null)));
      const before = await page.evaluate(GEOM);
      await step('fold', async () => { await page.getByRole('button', { name: '폴드', exact: true }).click(); await page.evaluate(() => window.setMine('fold')); });
      const folded = await page.evaluate(GEOM);
      if (seats === 6 && w === 390) await shot('folded');
      check(`${tag}: FT-BUG-023 fold keeps my cards and panel (cards Δy ${(folded.heroCards[1] - before.heroCards[1]).toFixed(1)}, panel Δy ${(folded.heroPanel[1] - before.heroPanel[1]).toFixed(1)}) and no fold note`,
        JSON.stringify(folded.heroCards) === JSON.stringify(before.heroCards) && JSON.stringify(folded.heroPanel) === JSON.stringify(before.heroPanel)
        && !(await page.evaluate(() => document.body.innerText.includes('이번 판 폴드'))));
      check(`${tag}: table size/position/scroll, seats, board, pot, bets, my cards, my panel unchanged through 15 steps (${moved.join('; ') || 'Δ 0'})`, moved.length === 0);
      await page.evaluate(() => window.setMine(null));
    }
    // Gem finish on the real bar (6-4-4): v2 face, 52 px, pressed = shade only.
    await page.setViewportSize({ width: 390, height: 844 }); await page.goto(`${origin}/?seats=6&scenario=raise&chat=1`); await page.getByRole('button', { name: '레이즈 금액 선택' }).waitFor(); await page.waitForTimeout(300);
    const bar = await page.evaluate(() => [...document.querySelectorAll('[data-testid="web-game-actions"] > [role="button"]')].map(b => ({ h: Math.round(b.getBoundingClientRect().height), matte: !!b.querySelector('[data-finish="matte"]') })));
    check(`real bar: 3 buttons, 52 px, approved Matte face (${JSON.stringify(bar)})`, bar.length === 3 && bar.every(b => b.h === 52 && b.matte));
    const fold = page.getByRole('button', { name: '폴드', exact: true }), r0 = await fold.boundingBox();
    await page.mouse.move(r0.x + r0.width / 2, r0.y + r0.height / 2); await page.mouse.down(); await page.waitForTimeout(150);
    const held = await fold.evaluate(e => { const r = e.getBoundingClientRect(); return { y: r.y, h: r.height, w: r.width, shade: !!e.querySelector('[data-testid="gem-shade"]'), tf: getComputedStyle(e).transform }; });
    await page.mouse.move(r0.x + r0.width / 2, r0.y - 200); await page.mouse.up();
    check(`real bar: pressed fold darkens only (Δy ${(held.y - r0.y).toFixed(2)}, ${Math.round(held.w)}×${Math.round(held.h)}, transform ${held.tf}, shade ${held.shade})`,
      Math.abs(held.y - r0.y) < 0.1 && Math.abs(held.w - r0.width) < 0.1 && held.h === r0.height && held.tf === 'none' && held.shade);
    check('page errors: 0', errors.length === 0);
  } finally { await browser.close(); server.close(); }
  for (const c of checks) console.log(`${c.ok ? 'PASS' : 'FAIL'} ${c.label}`);
  for (const l of info) console.log(`INFO ${l}`);
  if (errors.length) console.log(errors.join('\n'));
  const failed = checks.filter(c => !c.ok).length;
  console.log(`${checks.length - failed}/${checks.length} passed · screenshots: ${path.relative(root, out)}`);
  process.exitCode = failed ? 1 : 0;
})().catch(e => { console.error(e); process.exitCode = 1; });

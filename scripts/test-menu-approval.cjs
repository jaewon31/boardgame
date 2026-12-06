// 6-4-4 wrap-up: in-game left slide menu buttons and the host approval buttons on the real GameScreen
// (ingame-card-chip-fixture.jsx ?approvals=1: one seat request + one chip request for me, the host).
// Measures the menu pill sizes / gaps, 44 px touch targets, icon+label centring, that a held button neither moves nor
// shrinks, that opening / closing the menu moves no table element, the approval buttons' size / corner / colour, the
// processing state and that a double tap sends one decision. 320 / 360 / 390 / 1440 px. Loopback only.
// Usage: node scripts/test-menu-approval.cjs [label]   → .qa-web/menu-approval/<label>/  (label "before" = report only)
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const root = path.resolve(__dirname, '..');
const label = process.argv.slice(2).find(a => !a.startsWith('--')) ?? 'run', out = path.join(root, '.qa-web/menu-approval', label);
const { build } = require(process.env.ESBUILD_PATH ?? path.join(root, '.qa-web/node_modules/esbuild'));
const VIEWPORTS = [[320, 568], [360, 800], [390, 844], [1440, 900]];

const TABLE = () => [...document.querySelectorAll('[data-testid="web-seat"], [data-testid="web-hero"], [data-testid="board-cards"], [data-testid="web-game-table"]')]
  .map(e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(v => Math.round(v * 10) / 10).join(','); });
const MENU = () => {
  const menu = document.querySelector('[data-testid="side-menu"]');
  const box = e => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const touches = [...menu.querySelectorAll('[role="button"]')].filter(b => b.querySelector('[data-testid="metal-pill"]'));
  const rows = touches.map(b => { const p = b.querySelector('[data-testid="metal-pill"]'), g = p.querySelector('svg[data-testid^="icon-glyph-"]'), t = p.querySelector('[data-testid="icon-label"]');
    const pb = box(p), gb = box(g), tb = box(t);
    return { name: b.getAttribute('aria-label'), touch: box(b), pill: pb, font: parseFloat(getComputedStyle(t).fontSize), icon: Math.round(gb.w),
      centred: Math.abs((gb.l - pb.l) - (pb.r - tb.r)) < 3 && Math.abs((gb.t + gb.b) / 2 - (pb.t + pb.b) / 2) < 2 && Math.abs((tb.t + tb.b) / 2 - (pb.t + pb.b) / 2) < 2,
      cut: t.scrollWidth > t.clientWidth + 1 }; });
  // Gaps between stacked full-width pills of one section (same column, next one below).
  const gaps = [];
  for (let i = 1; i < rows.length; i++) { const a = rows[i - 1], b = rows[i]; if (Math.abs(a.pill.l - b.pill.l) < 2 && b.pill.t > a.pill.b) gaps.push({ visual: Math.round(b.pill.t - a.pill.b), touch: Math.round(b.touch.t - a.touch.b) }); }
  const sections = [...menu.querySelectorAll('[data-testid="menu-section"]')].map(box);
  return { rows, gaps, sectionGaps: sections.slice(1).map((s, i) => Math.round(s.t - sections[i].b)), off: box(menu.lastElementChild).r > innerWidth + 1 };
};
const APPROVAL = () => {
  const panel = document.querySelector('[data-testid="approval-panel"]');
  if (!panel) return { missing: true };
  const btn = [...panel.querySelectorAll('[role="button"]')].map(b => { const r = b.getBoundingClientRect(), cs = getComputedStyle(b);
    const t = b.querySelector('[dir]') ?? b; const ts = getComputedStyle(t);
    return { name: b.getAttribute('aria-label') || b.textContent, h: Math.round(r.height), w: Math.round(r.width), radius: cs.borderTopLeftRadius, font: ts.fontSize, weight: ts.fontWeight,
      bg: cs.backgroundColor, gem: !!b.querySelector('[data-testid="gem-face"]'), matte: (f => f && getComputedStyle(f).backgroundColor)(b.querySelector('[data-testid="matte-face"]')), tone: b.getAttribute('data-tone') ?? b.dataset?.tone ?? null }; });
  return { btn };
};

(async () => {
  const result = await build({ entryPoints: [path.join(root, 'apps/mobile/test/browser/ingame-card-chip-fixture.jsx')], bundle: true, write: false, logLevel: 'error',
    plugins: [{ name: 'offline-friends', setup(b) {
      b.onResolve({ filter: /\/useFriends$/ }, () => ({ path: 'friends', namespace: 'fixture' }));
      b.onResolve({ filter: /\/FriendStatsScreen$/ }, () => ({ path: 'stats', namespace: 'fixture' }));
      b.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path: p }) => ({ contents: p === 'friends' ? 'export const useFriends=()=>({rows:[],busy:false,loading:false,request:()=>{}});' : 'export const FriendStatsScreen=()=>null;', loader: 'js' }));
    } }],
    platform: 'browser', format: 'iife', jsx: 'automatic', define: { __DEV__: 'false', 'process.env.NODE_ENV': '"production"', global: 'globalThis' },
    resolveExtensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.json'],
    loader: { '.otf': 'dataurl', '.ttf': 'dataurl', '.woff': 'dataurl', '.jpg': 'dataurl', '.png': 'dataurl', '.mp3': 'dataurl', '.wav': 'dataurl' },
    alias: { '@react-native/assets-registry/registry': path.join(root, 'node_modules/react-native-web/dist/modules/AssetRegistry/index.js'),
      'react-native': path.join(root, 'apps/mobile/test/browser/native-web-shim.js'),
      'react-native-svg': path.join(root, 'node_modules/react-native-svg/src/ReactNativeSVG.web.ts'),
      'expo-asset': path.join(root, 'apps/mobile/test/browser/expo-asset-stub.js') } });
  const html = '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body,#root{height:100%;margin:0;display:flex;flex-direction:column}body{background:#0B0908}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>';
  const server = http.createServer((req, res) => { res.setHeader('Cache-Control', 'no-store');
    if (req.url === '/bundle.js') { res.setHeader('Content-Type', 'text/javascript; charset=utf-8'); res.end(result.outputFiles[0].text); }
    else { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(html); } });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? path.join(root, '.qa-web/node_modules/playwright'));
  fs.mkdirSync(out, { recursive: true });
  let browser; const errors = [], checks = [], info = [];
  const check = (l, ok) => checks.push({ label: l, ok: !!ok });
  try {
    browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome' });
    for (const [w, h] of VIEWPORTS) {
      const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
      page.on('pageerror', e => errors.push(`${w}: ${e.message}`));
      await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
      await page.goto(`${origin}/?seats=6&scenario=bets&approvals=1&actor=p2`);
      await page.getByTestId('web-game-table').waitFor();
      await page.waitForFunction(() => document.querySelectorAll('[data-testid="board-cards"]').length > 0, null, { timeout: 8000 });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(300);
      const tag = String(w), before = await page.evaluate(TABLE);
      await page.getByTestId('side-menu-toggle').click(); await page.getByTestId('side-menu').waitFor(); await page.waitForTimeout(250);
      const during = await page.evaluate(TABLE);
      const m = await page.evaluate(MENU);
      const heights = [...new Set(m.rows.map(r => Math.round(r.pill.h)))], touchMin = Math.min(...m.rows.map(r => Math.round(r.touch.h)));
      info.push(`${tag}: menu pills ${m.rows.length} · visual height ${heights.join('/')} px · touch ≥ ${touchMin} px · font ${[...new Set(m.rows.map(r => r.font))].join('/')} · icon ${[...new Set(m.rows.map(r => r.icon))].join('/')} px · visual gaps ${m.gaps.map(g => g.visual).join('/')} · touch gaps ${m.gaps.map(g => g.touch).join('/')} · section gaps ${m.sectionGaps.join('/') || '-'}`);
      check(`${tag}: menu buttons keep ≥ 44 px touch targets (${touchMin})`, touchMin >= 44);
      check(`${tag}: menu icon + label centred, labels whole (${m.rows.filter(r => !r.centred || r.cut).map(r => r.name).join(',') || 'ok'})`, m.rows.every(r => r.centred && !r.cut) && !m.off);
      check(`${tag}: opening the menu moves no table element`, JSON.stringify(before) === JSON.stringify(during));
      await page.screenshot({ path: path.join(out, `menu-${tag}.png`) });
      // Hold a menu button: no move, no size change (feedback is brightness only).
      const target = page.getByRole('button', { name: '자리에서 일어나기', exact: true });
      const pill = target.getByTestId('metal-pill');
      const b0 = await pill.boundingBox(); await target.hover(); await page.mouse.down(); await page.waitForTimeout(120);
      const b1 = await pill.boundingBox(); const t1 = await pill.evaluate(e => getComputedStyle(e).transform); await page.mouse.move(2, 2); await page.mouse.up(); await page.waitForTimeout(80);
      const still = Math.abs(b0.x - b1.x) < 0.5 && Math.abs(b0.y - b1.y) < 0.5 && Math.abs(b0.width - b1.width) < 0.5 && Math.abs(b0.height - b1.height) < 0.5;
      info.push(`${tag}: held menu button moved ${(b1.y - b0.y).toFixed(1)} px, transform ${t1}`);
      check(`${tag}: a held menu button does not move or shrink`, still);
      // Host approvals (top of the menu).
      const a = await page.evaluate(APPROVAL);
      info.push(`${tag}: approval buttons ${JSON.stringify(a.btn)}`);
      const panel = page.getByTestId('approval-panel');
      await panel.screenshot({ path: path.join(out, `approval-${tag}.png`) });
      const btns = a.btn ?? [];
      check(`${tag}: approval buttons share one height / corner / type size (${[...new Set(btns.map(b => `${b.h}/${b.radius}/${b.font}`))].join(' | ')})`, btns.length >= 4 && new Set(btns.map(b => `${b.h}/${b.radius}/${b.font}`)).size === 1);
      check(`${tag}: approval buttons ≥ 44 px tall`, btns.every(b => b.h >= 44));
      // 6-5-6: since 6-5-2 (FT-UI-020, approved) approval buttons draw the D-plan Matte face — approve = champagne primary
      // (#C4B28C), decline = ruby danger (#8F2937); the 6-5-1 deep-green / gem expectation was superseded and is updated here.
      check(`${tag}: approval buttons use the approved Matte face (approve champagne, decline ruby)`, btns.length >= 4 && btns.every(b => b.matte && !b.gem)
        && btns.filter(b => /승인/.test(b.name)).every(b => b.tone === 'approve' && b.matte === 'rgb(196, 178, 140)') && btns.filter(b => /거절/.test(b.name)).every(b => b.tone === 'decline' && b.matte === 'rgb(143, 41, 55)'));
      // Seat approval: double tap → one decision, a processing state until the request disappears.
      const approve = panel.getByRole('button', { name: '승인', exact: true }).first();
      const ab0 = await approve.boundingBox();
      await page.evaluate(() => { window.holdRequests = true; window.actions = []; });
      await approve.hover(); await page.mouse.down(); await page.waitForTimeout(100);
      const ab1 = await approve.boundingBox(); await page.mouse.move(2, 2); await page.mouse.up(); // released off the button: no decision
      check(`${tag}: a held approval button does not move or shrink`, Math.abs(ab0.y - ab1.y) < 0.5 && Math.abs(ab0.height - ab1.height) < 0.5 && Math.abs(ab0.width - ab1.width) < 0.5);
      await page.waitForTimeout(60);
      check(`${tag}: holding and sliding off sends nothing`, (await page.evaluate(() => window.actions)).length === 0);
      await approve.dblclick(); await page.waitForTimeout(250);
      const busy = await page.evaluate(() => ({ busy: document.querySelectorAll('[data-testid="approval-busy"]').length,
        disabled: [...document.querySelectorAll('[data-testid="seat-request"] [role="button"]')].map(b => b.getAttribute('aria-disabled')) }));
      const acts = await page.evaluate(() => window.actions);
      check(`${tag}: seat approval sends one decision on a double tap (${JSON.stringify(acts)})`, acts.length === 1 && acts[0][0] === 'seat' && acts[0][2] === true);
      check(`${tag}: processing state shown, both buttons of that request locked (${JSON.stringify(busy)})`, busy.busy === 1 && busy.disabled.every(d => d === 'true'));
      await panel.screenshot({ path: path.join(out, `approval-busy-${tag}.png`) });
      await page.evaluate(() => { window.holdRequests = false; });
      // Chip request: reject.
      await panel.getByRole('button', { name: '거절', exact: true }).last().click();
      await page.waitForTimeout(900);
      const acts2 = await page.evaluate(() => window.actions);
      check(`${tag}: chip request reject reaches the handler (${JSON.stringify(acts2)})`, acts2.some(x => x[0] === 'rebuy' && x[1] === 'r1' && x[2] === false));
      await page.getByRole('button', { name: '메뉴 닫기', exact: true }).click(); await page.waitForTimeout(250);
      const after = await page.evaluate(TABLE);
      check(`${tag}: closing the menu moves no table element`, JSON.stringify(before) === JSON.stringify(after));
      // Offline: disabled approval buttons look disabled.
      await page.close();
    }
    check('page errors: 0', errors.length === 0);
  } finally { await browser?.close(); server.close(); }
  for (const c of checks) console.log(`${c.ok ? 'PASS' : 'FAIL'} ${c.label}`);
  for (const l of info) console.log(`INFO ${l}`);
  if (errors.length) console.log(errors.join('\n'));
  const failed = checks.filter(c => !c.ok).length;
  console.log(`MENU / APPROVAL [${label}] ${checks.length - failed}/${checks.length} passed → ${path.relative(root, out)}`);
  process.exitCode = failed ? 1 : 0;
})().catch(e => { console.error(e); process.exitCode = 1; });

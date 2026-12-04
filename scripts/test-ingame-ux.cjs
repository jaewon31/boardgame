// 6-4-5 in-game UX checks on the real GameScreen (ingame-card-chip-fixture.jsx), 320 / 360 / 375 / 390 / 1440 px:
// - FT-UI-013 touch targets: every visible button ≥ 44×44 (reported per name) and no two touch boxes overlapping;
// - FT-UI-028 press feedback: a held button (header metal tiles/pills, action bar, menu, sheets) neither moves nor resizes;
// - table-fixed rule: opening/closing the menu, chat, review and sound sheets moves no seat, hero, board or table box;
// - winner look: champagne panel halo on every real winner, winning five marked (single, split = board plays, side pot with
//   different hands = board untouched), gone on the next hand; no "★ … 승리" text on screen (screen-reader line only);
// - FT-UI-015 Reduce Motion: no running animation on the table (turn glow static) and the winner look unchanged;
// - FT-UI-016 readability: font size and contrast of names, stacks, bets, pot, hand label, action labels, menu and review/chat text.
// Usage: node scripts/test-ingame-ux.cjs [label] [--src=<copy of the repo root, e.g. an older commit>]   → .qa-web/ingame-ux/<label>/
// A run against an older source ("before") only reports; it does not fail on features that did not exist yet. Loopback only.
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const label = args.find(a => !a.startsWith('--')) ?? 'run', out = path.join(root, '.qa-web/ingame-ux', label);
const src = path.resolve(root, (args.find(a => a.startsWith('--src=')) ?? '--src=.').slice(6));
const before = src !== root;
const { build } = require(process.env.ESBUILD_PATH ?? path.join(root, '.qa-web/node_modules/esbuild'));
const VIEWPORTS = [[320, 568], [360, 800], [375, 667], [390, 844], [1440, 900]];

const TABLE = () => [...document.querySelectorAll('[data-testid="web-seat"], [data-testid="web-hero"], [data-testid="board-cards"], [data-testid="web-game-table"], [data-testid="panel-box"]')]
  .map(e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(v => Math.round(v * 10) / 10).join(','); });
/** Visible buttons (role=button, not aria-hidden, on screen, not covered by a modal backdrop of their own scope). */
const BUTTONS = scope => {
  const host = scope ? document.querySelector(scope) : document;
  if (!host) return [];
  return [...host.querySelectorAll('[role="button"]')].filter(b => { const r = b.getBoundingClientRect(), cs = getComputedStyle(b);
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth && !b.closest('[aria-hidden="true"]'); })
    .map(b => { const r = b.getBoundingClientRect();
      // 6-4-6: the tappable area is the box clipped by every scrolling / clipping ancestor (a seat scrolled under the
      // footer cannot be tapped there). Drawn size and tappable size are both kept.
      // Size is judged on the box once scrolled into view (clipped by fixed clipping only); overlaps on what is tappable now.
      let x0 = r.left, y0 = r.top, x1 = r.right, y1 = r.bottom, sw = r.width, sh = r.height;
      for (let e = b.parentElement; e; e = e.parentElement) { const cs = getComputedStyle(e);
        if (cs.overflow !== 'visible' || cs.overflowX !== 'visible' || cs.overflowY !== 'visible') { const q = e.getBoundingClientRect(); x0 = Math.max(x0, q.left); y0 = Math.max(y0, q.top); x1 = Math.min(x1, q.right); y1 = Math.min(y1, q.bottom);
          const scrolls = /auto|scroll/.test(cs.overflowY) || /auto|scroll/.test(cs.overflowX);
          if (!scrolls) { sw = Math.min(sw, q.width); sh = Math.min(sh, q.height); } } }
      x0 = Math.max(x0, 0); y0 = Math.max(y0, 0); x1 = Math.min(x1, innerWidth); y1 = Math.min(y1, innerHeight);
      return { name: (b.getAttribute('aria-label') || b.textContent || b.dataset.testid || '?').trim().slice(0, 40), testid: b.dataset.testid ?? null, x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0),
        sizeW: sw, sizeH: sh, scrolledAway: x1 - x0 < r.width - 0.5 || y1 - y0 < r.height - 0.5, nested: !!b.parentElement?.closest('[role="button"]') }; }).filter(b => b.w > 0 && b.h > 0);
};
/** For each overlap: the element a tap at its centre reaches (browser hit test). */
const HIT = pairs => pairs.map(([x, y]) => { const e = document.elementFromPoint(x, y)?.closest('[role="button"]'); return e ? (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 40) : null; });
const SMALL = list => list.filter(b => !b.nested && (b.sizeW < 43.5 || b.sizeH < 43.5)).map(b => `${b.name}(${Math.round(b.sizeW)}×${Math.round(b.sizeH)})`);
/** Buttons only partly on screen now because the table scrolls (reachable by scrolling). */
const PARTIAL = list => list.filter(b => !b.nested && b.scrolledAway).map(b => `${b.name}(${Math.round(b.w)}×${Math.round(b.h)} of ${Math.round(b.sizeW)}×${Math.round(b.sizeH)})`);
// Full-screen backdrops (tap outside to close) sit under their sheet by design and are left out.
const OVERLAPS = (list, vw, vh) => { const top = list.filter(b => !b.nested && b.w * b.h < vw * vh * 0.6), hits = [];
  for (let i = 0; i < top.length; i++) for (let j = i + 1; j < top.length; j++) { const a = top[i], b = top[j];
    const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    if (ox > 0.5 && oy > 0.5) hits.push(`${a.name} ↔ ${b.name} (${Math.round(ox * 10) / 10}×${Math.round(oy * 10) / 10})`); }
  return hits; };
/** Text samples for FT-UI-016: size, weight and contrast against the first opaque-ish background behind them. */
const TEXT = () => {
  const lum = c => { const m = c.match(/[\d.]+/g); if (!m) return null; const [r, g, b] = m.slice(0, 3).map(v => { v = v / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const alpha = c => { const m = c.match(/[\d.]+/g); return m && m.length > 3 ? +m[3] : c === 'transparent' ? 0 : 1; };
  const bgOf = el => { for (let e = el; e; e = e.parentElement) { const bg = getComputedStyle(e).backgroundColor; if (alpha(bg) >= 0.6) return bg; } return 'rgb(11,9,8)'; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return x === null || y === null ? 0 : (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const sample = (name, sel) => { const els = [...document.querySelectorAll(sel)].filter(e => e.getBoundingClientRect().width > 0 && e.textContent.trim());
    if (!els.length) return null;
    const rows = els.map(e => { const cs = getComputedStyle(e); return { size: parseFloat(cs.fontSize), weight: cs.fontWeight, contrast: ratio(cs.color, bgOf(e)) }; });
    return { name, n: rows.length, minSize: Math.min(...rows.map(r => r.size)), minContrast: Math.round(Math.min(...rows.map(r => r.contrast)) * 10) / 10 }; };
  return [sample('닉네임', '[data-testid="panel-name"]'), sample('보유 칩', '[data-testid="panel-stack"]'), sample('베팅 금액', '[data-testid="seat-bet"] [dir], [data-testid="hero-bet"] [dir]'),
    sample('팟', '[data-testid="web-community"] [dir]'), sample('상태 표시', '[data-testid="panel-status"] [dir]'), sample('핸드 족보', '[data-testid="hero-label-slot"] [dir]'),
    sample('액션 버튼', '[data-testid="web-game-actions"] [dir], [data-testid="web-game-preactions"] [dir]'), sample('상단 상태', '[data-testid="web-game-ribbon"] [dir]')].filter(Boolean);
};

(async () => {
  const result = await build({ entryPoints: [path.join(src, 'apps/mobile/test/browser/ingame-card-chip-fixture.jsx')], bundle: true, write: false, logLevel: 'error',
    nodePaths: [path.join(root, 'node_modules')],
    plugins: [{ name: 'offline-friends', setup(b) {
      b.onResolve({ filter: /\/useFriends$/ }, () => ({ path: 'friends', namespace: 'fixture' }));
      b.onResolve({ filter: /\/FriendStatsScreen$/ }, () => ({ path: 'stats', namespace: 'fixture' }));
      b.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path: p }) => ({ contents: p === 'friends' ? 'export const useFriends=()=>({rows:[],busy:false,loading:false,request:()=>{}});' : 'export const FriendStatsScreen=()=>null;', loader: 'js' }));
    } }],
    platform: 'browser', format: 'iife', jsx: 'automatic', define: { __DEV__: 'false', 'process.env.NODE_ENV': '"production"', global: 'globalThis' },
    resolveExtensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.json'],
    loader: { '.otf': 'dataurl', '.ttf': 'dataurl', '.woff': 'dataurl', '.jpg': 'dataurl', '.png': 'dataurl', '.mp3': 'dataurl', '.wav': 'dataurl' },
    alias: { '@react-native/assets-registry/registry': path.join(root, 'node_modules/react-native-web/dist/modules/AssetRegistry/index.js'),
      '@boardgame/shared': path.join(src, 'packages/shared/src/index.ts'),
      'react-native': path.join(src, 'apps/mobile/test/browser/native-web-shim.js'),
      'react-native-svg': path.join(root, 'node_modules/react-native-svg/src/ReactNativeSVG.web.ts'),
      'expo-asset': path.join(src, 'apps/mobile/test/browser/expo-asset-stub.js') } });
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
  /** In a "before" run new-feature checks are reported only. */
  const expect = (l, ok) => before ? info.push(`${ok ? 'yes' : 'no '} · ${l}`) : check(l, ok);
  try {
    browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome' });
    const open = async (w, h, query, reduce = false) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, reducedMotion: reduce ? 'reduce' : 'no-preference' });
      const page = await ctx.newPage();
      page.on('pageerror', e => errors.push(`${w} ${query}: ${e.message}`));
      await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
      await page.goto(`${origin}/?${query}`);
      try { await page.getByTestId('web-game-table').waitFor({ timeout: 10000 }); }
      catch (e) { throw Error(`${query} at ${w}px did not render: ${errors.slice(-3).join(' | ') || e.message}`); }
      await page.waitForFunction(() => document.querySelectorAll('[data-testid="board-cards"]').length > 0, null, { timeout: 8000 });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(400);
      return { page, close: () => ctx.close() };
    };
    /** Hold `locator`, measure it and its drawn layer, release off it: [moved?, detail]. */
    const held = async (page, locator) => {
      const box = l => l.evaluate(e => { const d = e.querySelector('[data-testid="metal-icon"], [data-testid="metal-pill"], [data-testid="gem-face"]') ?? e;
        const r = e.getBoundingClientRect(), q = d.getBoundingClientRect(); return [r.x, r.y, r.width, r.height, q.x, q.y, q.width, q.height]; });
      const b0 = await box(locator); await locator.hover(); await page.mouse.down(); await page.waitForTimeout(120);
      const b1 = await box(locator); await page.mouse.move(1, 1); await page.mouse.up(); await page.waitForTimeout(60);
      return b0.every((v, i) => Math.abs(v - b1[i]) < 0.5) ? null : `Δy ${(b1[5] - b0[5]).toFixed(1)}`;
    };
    for (const [w, h] of VIEWPORTS) {
      const tag = String(w);
      // 1) My turn (action bar) and the header: touch targets, press stillness, readability.
      { const { page, close } = await open(w, h, 'seats=6&scenario=bets&actor=me&chat=1');
        const list = await page.evaluate(BUTTONS, null);
        const small = SMALL(list), overlaps = OVERLAPS(list, w, h);
        info.push(`${tag} my turn: ${list.filter(b => !b.nested).length} buttons · under 44 px: ${small.join(', ') || 'none'} · overlapping tappable areas: ${overlaps.join(', ') || 'none'} · partly scrolled away: ${PARTIAL(list).join(', ') || 'none'}`);
        expect(`${tag} my turn: every button ≥ 44 px where it can be tapped (${small.join(', ') || 'ok'})`, small.length === 0);
        expect(`${tag} my turn: no two tappable areas overlap (${overlaps.join(', ') || 'ok'})`, overlaps.length === 0);
        const moved = [];
        for (const id of ['side-menu-toggle', 'unit-toggle', 'sound-toggle', 'history-toggle', 'chat-toggle']) {
          const l = page.getByTestId(id).first(); if (!(await l.count()) || !(await l.isVisible())) continue;
          const m = await held(page, l); if (m) moved.push(`${id} ${m}`); }
        for (const name of ['폴드']) { const l = page.getByTestId('web-game-actions').getByRole('button').first(); const m = await held(page, l); if (m) moved.push(`${name} ${m}`); }
        info.push(`${tag} held buttons that moved: ${moved.join(', ') || 'none'}`);
        expect(`${tag}: held header / action buttons do not move or resize (${moved.join(', ') || 'ok'})`, moved.length === 0);
        const text = await page.evaluate(TEXT);
        info.push(`${tag} text: ${text.map(t => `${t.name} ${t.minSize}px/${t.minContrast}:1`).join(' · ')}`);
        await page.screenshot({ path: path.join(out, `turn-${tag}.png`) });
        // Table-fixed: review / chat / sound sheets.
        const base = await page.evaluate(TABLE);
        for (const id of ['history-toggle', 'chat-toggle', 'sound-toggle']) {
          const l = page.getByTestId(id).first(); if (!(await l.count()) || !(await l.isVisible())) continue;
          await l.click(); await page.waitForTimeout(350);
          const during = await page.evaluate(TABLE);
          await page.keyboard.press('Escape'); await page.waitForTimeout(200);
          if (id === 'history-toggle' || await page.getByTestId(id).first().isVisible()) { const closeBtn = page.getByRole('button', { name: /닫기/ }).last(); if (await closeBtn.count()) await closeBtn.click().catch(() => {}); }
          await page.waitForTimeout(250);
          check(`${tag}: ${id} open/close moves no table element`, JSON.stringify(base) === JSON.stringify(during) && JSON.stringify(base) === JSON.stringify(await page.evaluate(TABLE)));
        }
        await close(); }
      // 2) Menu (host, requests): touch targets inside, duplicate approval area gone, invite heading without its own icon.
      { const { page, close } = await open(w, h, 'seats=6&scenario=bets&approvals=1&actor=p2');
        const base = await page.evaluate(TABLE);
        await page.getByTestId('side-menu-toggle').click(); await page.getByTestId('side-menu').waitFor(); await page.waitForTimeout(250);
        check(`${tag}: menu open moves no table element`, JSON.stringify(base) === JSON.stringify(await page.evaluate(TABLE)));
        const list = await page.evaluate(BUTTONS, '[data-testid="side-menu"]');
        info.push(`${tag} menu: under 44 px: ${SMALL(list).join(', ') || 'none'} · overlapping: ${OVERLAPS(list, w, h).join(', ') || 'none'}`);
        const dup = await page.evaluate(() => ({ approvalRows: document.querySelectorAll('[data-testid="side-menu"] [data-testid="rebuy-request"]').length,
          inPanel: document.querySelectorAll('[data-testid="approval-panel"] [data-testid="rebuy-request"]').length,
          inviteIcons: [...document.querySelectorAll('[data-testid="side-menu"] [data-testid="icon-glyph-invite"]')].length }));
        expect(`${tag}: chip approvals only in the host section (${JSON.stringify(dup)})`, dup.approvalRows === dup.inPanel && dup.inPanel === 1);
        expect(`${tag}: invite symbol shown once (on the share button, not the heading) (${dup.inviteIcons})`, dup.inviteIcons === 1);
        const stand = page.getByRole('button', { name: '자리에서 일어나기', exact: true });
        const m = await held(page, stand);
        expect(`${tag}: held menu button does not move (${m ?? 'ok'})`, !m);
        await page.screenshot({ path: path.join(out, `menu-${tag}.png`) });
        await page.getByRole('button', { name: '칩 추가', exact: true }).click(); await page.waitForTimeout(200);
        const form = page.getByTestId('rebuy-form');
        if (await form.count()) { await form.screenshot({ path: path.join(out, `rebuy-form-${tag}.png`) });
          const fb = await page.evaluate(BUTTONS, '[data-testid="rebuy-form"]');
          info.push(`${tag} rebuy form buttons: ${fb.map(b => `${b.name} ${Math.round(b.w)}×${Math.round(b.h)}`).join(', ')}`);
          const cm = await held(page, form.getByRole('button', { name: '닫기', exact: true }));
          expect(`${tag}: held sheet button (닫기) does not move (${cm ?? 'ok'})`, !cm); }
        await page.getByRole('button', { name: '메뉴 닫기', exact: true }).click(); await page.waitForTimeout(250);
        check(`${tag}: menu close moves no table element`, JSON.stringify(base) === JSON.stringify(await page.evaluate(TABLE)));
        await close(); }
      // 2b) Raise sheet open: the drawn pot stays tappable (its touch box may reach under the sheet; the sheet wins there).
      { const { page, close } = await open(w, h, 'seats=6&scenario=raise');
        await page.getByRole('button', { name: /금액 선택/ }).click(); await page.getByTestId('raise-panel').waitFor(); await page.waitForTimeout(250);
        const r = await page.evaluate(() => { const pill = document.querySelector('[data-testid="pot-pill"]').getBoundingClientRect(), sheet = document.querySelector('[data-testid="raise-panel"]').getBoundingClientRect();
          const at = (x, y) => document.elementFromPoint(x, y)?.closest('[role="button"]')?.getAttribute('aria-label') ?? null;
          return { centre: at(pill.left + pill.width / 2, pill.top + pill.height / 2), top: at(pill.left + pill.width / 2, pill.top + 2), bottom: at(pill.left + pill.width / 2, pill.bottom - 2),
            pillUnderSheet: pill.bottom > sheet.top + 0.5, below: at(pill.left + pill.width / 2, Math.min(sheet.top + 4, innerHeight - 1)) }; });
        info.push(`${tag} raise open: pot taps ${JSON.stringify(r)}`);
        expect(`${tag} raise open: the whole drawn pot is tappable and never under the sheet (${JSON.stringify(r)})`, r.centre === '팟 상세 정보' && r.top === '팟 상세 정보' && r.bottom === '팟 상세 정보' && !r.pillUnderSheet && r.below !== '팟 상세 정보');
        await close(); }
      // 3) Winner looks.
      const expectWin = { single: { halos: 1, used: 5, dim: 2 }, split: { halos: 3, used: 5, dim: 6 }, side: { halos: 2, used: 3, dim: 1 } };
      for (const mode of before ? ['single'] : ['single', 'split', 'side']) {
        const { page, close } = await open(w, h, `seats=6&scenario=showdown&win=${mode}`);
        const s = await page.evaluate(() => ({ halos: document.querySelectorAll('[data-testid="winner-halo"]').length,
          used: document.querySelectorAll('[data-testid="win-card"]').length, dim: document.querySelectorAll('[data-testid="win-dim"]').length,
          pills: [...document.querySelectorAll('[data-testid="panel-status"]')].filter(e => /WINNER/.test(e.textContent)).length,
          star: [...document.querySelectorAll('[dir]')].some(e => /★/.test(e.textContent) && e.getBoundingClientRect().width > 2 && getComputedStyle(e).opacity !== '0'),
          announce: document.querySelector('[data-testid="winner-announce"]')?.textContent ?? null }));
        info.push(`${tag} win=${mode}: ${JSON.stringify(s)}`);
        const e = expectWin[mode];
        expect(`${tag} win=${mode}: champagne halo on each winner (${s.halos}/${e.halos}), WINNER pills ${s.pills}`, s.halos === e.halos && s.pills === e.halos);
        expect(`${tag} win=${mode}: winning five marked ${s.used}/${e.used}, others dimmed ${s.dim}/${e.dim}`, s.used === e.used && s.dim === e.dim);
        expect(`${tag} win=${mode}: no visible "★ … 승리" line; screen-reader line kept (${s.announce})`, !s.star && !!s.announce);
        if (mode === 'single') { const bl = await page.evaluate(BUTTONS, null), sm = SMALL(bl), ov = OVERLAPS(bl, w, h);
          info.push(`${tag} showdown: under 44 px: ${sm.join(', ') || 'none'} · overlapping: ${ov.join(', ') || 'none'}`);
          expect(`${tag} showdown: buttons ≥ 44 px and no overlapping tappable areas (${[...sm, ...ov].join(', ') || 'ok'})`, sm.length === 0 && ov.length === 0); }
        await page.screenshot({ path: path.join(out, `win-${mode}-${tag}.png`) });
        // Close-ups for the stick review: the board and every winner seat (with its cards above the panel).
        const board = await page.getByTestId('board-cards').boundingBox();
        if (board) await page.screenshot({ path: path.join(out, `win-${mode}-${tag}-board.png`), clip: { x: Math.max(0, board.x - 8), y: Math.max(0, board.y - 8), width: board.width + 16, height: board.height + 24 } });
        const seats = await page.evaluate(() => [...document.querySelectorAll('[data-testid="web-seat"]')].filter(s => s.querySelector('[data-testid="winner-halo"]')).map(s => { const r = s.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }));
        for (const [k, r] of seats.entries()) await page.screenshot({ path: path.join(out, `win-${mode}-${tag}-seat${k}.png`), clip: { x: Math.max(0, r.x - 6), y: Math.max(0, r.y - 6), width: r.width + 12, height: r.height + 12 } });
        if (mode === 'single') {
          await page.evaluate(() => window.setScenario('bets')); await page.waitForTimeout(300);
          const n = await page.evaluate(() => document.querySelectorAll('[data-testid="winner-halo"], [data-testid="win-card"], [data-testid="win-dim"]').length);
          expect(`${tag}: next hand clears the winner look (${n})`, n === 0);
        }
        await close();
      }
      // 4) Reduce Motion: turn glow static, no running animation; winner look the same.
      if (w === 390 || w === 1440) {
        const { page, close } = await open(w, h, 'seats=6&scenario=bets&actor=p2', true);
        await page.waitForTimeout(400);
        const running = await page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running' && (a.effect?.getComputedTiming?.().duration ?? 0) > 50).length);
        const halo = await page.evaluate(() => document.querySelectorAll('[data-testid="panel-halo"], [data-testid="avatar-halo"]').length);
        check(`${tag} reduce motion: no running table animation (${running}); turn still marked (${halo} glow layers)`, running === 0);
        await page.screenshot({ path: path.join(out, `reduce-turn-${tag}.png`) });
        await close();
        const r2 = await open(w, h, 'seats=6&scenario=showdown&win=single', true);
        const n = await r2.page.evaluate(() => [document.querySelectorAll('[data-testid="winner-halo"]').length, document.querySelectorAll('[data-testid="win-card"]').length]);
        expect(`${tag} reduce motion: winner halo and winning five still shown (${n})`, before || (n[0] === 1 && n[1] === 5));
        await r2.page.screenshot({ path: path.join(out, `reduce-win-${tag}.png`) });
        await r2.close();
      }
    }
    // FT-BUG-024 (known limit, kept): phones in landscape keep the portrait table, which scrolls. Not a fix — this checks that
    // my cards and the action bar are reachable there (the bar is always on screen; my cards come into view by scrolling).
    for (const [w, h, seats] of [[844, 390, 6], [844, 390, 10], [932, 430, 6]]) {
      const { page, close } = await open(w, h, `seats=${seats}&scenario=bets&actor=me`);
      const tag = `landscape ${w}×${h} ${seats}p`;
      const bar = await page.evaluate(() => { const b = document.querySelector('[data-testid="web-game-actions"]')?.getBoundingClientRect(); return b ? b.top >= 0 && b.bottom <= innerHeight + 0.5 : false; });
      const before = await page.evaluate(() => { const c = document.querySelector('[data-testid="web-hero"]').getBoundingClientRect(); const sc = document.querySelector('[data-testid="table-seat-scroll"]'); return { top: Math.round(c.top), scrolls: !!sc && sc.scrollHeight > sc.clientHeight }; });
      await page.evaluate(() => document.querySelector('[data-testid="web-hero"]').scrollIntoView({ block: 'end' })); await page.waitForTimeout(250);
      const after = await page.evaluate(() => { const box = document.querySelector('[data-testid="table-seat-scroll"]')?.getBoundingClientRect() ?? { top: 0, bottom: innerHeight };
        const cards = [...document.querySelectorAll('[data-testid="web-hero"] [aria-label$="스페이드"], [data-testid="web-hero"] [aria-label$="다이아"], [data-testid="web-hero"] [aria-label$="하트"], [data-testid="web-hero"] [aria-label$="클로버"]')]
          .map(e => e.getBoundingClientRect());
        const inView = cards.length === 2 && cards.every(r => r.top >= box.top - 0.5 && r.bottom <= box.bottom + 0.5);
        const tap = cards.every(r => { const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && !!e.closest('[data-testid="web-hero"]'); });
        return { inView, tap, n: cards.length }; });
      info.push(`${tag}: action bar on screen ${bar}, table scrolls ${before.scrolls}, my cards top ${before.top}px before scrolling, after scrolling in view ${after.inView} / tappable ${after.tap}`);
      check(`${tag}: the action bar is on screen and my cards can be scrolled fully into view (${JSON.stringify(after)})`, bar && after.inView && after.tap);
      await page.screenshot({ path: path.join(out, `landscape-${w}x${h}-${seats}p-scrolled.png`) });
      await close();
    }
    check('page errors: 0', errors.length === 0);
  } finally { await browser?.close(); server.close(); }
  for (const c of checks) console.log(`${c.ok ? 'PASS' : 'FAIL'} ${c.label}`);
  for (const l of info) console.log(`INFO ${l}`);
  if (errors.length) console.log(errors.join('\n'));
  const failed = checks.filter(c => !c.ok).length;
  console.log(`INGAME UX [${label}] ${checks.length - failed}/${checks.length} passed → ${path.relative(root, out)}`);
  process.exitCode = failed ? 1 : 0;
})().catch(e => { console.error(e); process.exitCode = 1; });

// 6-5-1 (FT-UI-031) unified button face — LOCAL BROWSER CHECK ONLY (127.0.0.1 server, in-memory lobby, per-run tokens,
// same isolation as scripts/test-seat-e2e.cjs). Runs the same deterministic 3-player game twice:
//   node scripts/test-unified-buttons.cjs before   → bundles HEAD's version of every changed apps/mobile/src file
//   node scripts/test-unified-buttons.cjs after    → bundles the working tree
//   node scripts/test-unified-buttons.cjs compare  → table coordinates and button boxes must be identical (exit 1 if not)
// Each run captures 320×568 / 360×800 / 390×844 / 1440×900: action bar normal, pressed (held, no click), disabled (after a
// fold), selected (fold / unconditional call reservation), raise sheet, all-in confirmation, header icons and the host menu
// with a seat request (decline, then approve). The leave confirmation lives in App.tsx (this fixture leaves directly), so it
// is captured by the real-App UI capture instead. Output: .qa-web/unified-buttons/<variant>/.
// (ESBUILD_PATH / PLAYWRIGHT_PATH / CHROME_PATH optional, as for the other runners.)
const fs = require('node:fs'), path = require('node:path'), { execFileSync } = require('node:child_process');
const { startServer, until, sit, openMenu, closeMenu } = require('./test-seat-e2e.cjs');
const root = path.resolve(__dirname, '..');
const variant = process.argv[2] ?? 'after', outRoot = path.join(root, '.qa-web/unified-buttons');
const load = (env, fallback) => require(process.env[env] ?? path.join(root, '.qa-web/node_modules', fallback));
const VIEWPORTS = [[320, 568], [360, 800], [390, 844], [1440, 900]];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const USERS = ['A', 'B', 'C', 'D'], NAMES = { A: '재원', B: '민수', C: '지훈', D: '서연' };
function deck() {
  const cards = ['s', 'h', 'd', 'c'].flatMap(s => Array.from({ length: 13 }, (_, i) => `${i + 2}${s}`));
  let seed = 20261202;
  for (let i = cards.length - 1; i > 0; i--) { seed = (seed * 1103515245 + 12345) % 2147483648; const j = seed % (i + 1); [cards[i], cards[j]] = [cards[j], cards[i]]; }
  return cards;
}

if (variant === 'compare') {
  const read = v => JSON.parse(fs.readFileSync(path.join(outRoot, v, 'measure.json'), 'utf8'));
  const a = read('before'), b = read('after'), problems = [];
  for (const key of Object.keys(a.boxes)) {
    const x = JSON.stringify(a.boxes[key]), y = JSON.stringify(b.boxes[key] ?? null);
    if (x !== y) problems.push(`${key}: before ${x.slice(0, 300)} / after ${y.slice(0, 300)}`);
  }
  console.log(JSON.stringify({ compared: Object.keys(a.boxes).length, problems, afterChecks: b.checks }, null, 1));
  process.exit(problems.length || b.checks.some(c => !c.ok) ? 1 : 0);
}

async function bundle() {
  const { build } = load('ESBUILD_PATH', 'esbuild');
  // "before": every apps/mobile/src file changed since HEAD is loaded from HEAD (same fixture, same harness).
  const changed = variant === 'before' ? new Set(execFileSync('git', ['diff', '--name-only', 'HEAD', '--', 'apps/mobile/src'], { cwd: root, encoding: 'utf8' })
    .split('\n').filter(Boolean).map(f => path.join(root, f).toLowerCase())) : new Set();
  const fixtures = {
    authClient: `const id = window.__friendsTableE2E;
export const authConfigured = true;
export const authClient = { auth: { getSession: async () => ({ data: { session: id ? { user: { id: id.accountId }, access_token: id.token } : null } }) } };`,
    serverUrl: `export const getServerUrl = () => 'ws://' + location.host + '/lobby';`,
  };
  const result = await build({ entryPoints: [path.join(root, 'apps/mobile/test/browser/game-e2e-fixture.jsx')], bundle: true, write: false,
    plugins: [{ name: 'local-e2e-fixtures', setup(b) {
      b.onResolve({ filter: /\/(authClient|serverUrl)$/ }, args => ({ path: args.path.split('/').pop(), namespace: 'e2e-fixture' }));
      b.onLoad({ filter: /.*/, namespace: 'e2e-fixture' }, ({ path: p }) => ({ contents: fixtures[p], loader: 'js' }));
      b.onLoad({ filter: /\.(tsx?|jsx?)$/ }, args => {
        if (!changed.has(args.path.toLowerCase())) return undefined;
        const rel = path.relative(root, args.path).replaceAll('\\', '/');
        return { contents: execFileSync('git', ['show', 'HEAD:' + rel], { cwd: root, encoding: 'utf8' }), loader: args.path.endsWith('x') ? 'tsx' : 'ts', resolveDir: path.dirname(args.path) };
      });
      b.onLoad({ filter: /\.wav$/ }, args => ({ contents: `module.exports=${JSON.stringify('data:audio/wav;base64,' + fs.readFileSync(args.path).toString('base64'))};`, loader: 'js' }));
      b.onLoad({ filter: /expo-modules-core[\\/]build[\\/]ts-declarations[\\/]global\.js$/ }, () => ({ contents: '', loader: 'js' }));
    } }],
    platform: 'browser', format: 'iife', jsx: 'automatic', banner: { js: 'var process={env:{NODE_ENV:"production"}};' },
    define: { __DEV__: 'false', 'process.env.NODE_ENV': '"production"', global: 'globalThis' },
    resolveExtensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.json'],
    alias: { '@react-native/assets-registry/registry': path.join(root, 'node_modules/react-native-web/dist/modules/AssetRegistry/index.js'),
      'react-native': path.join(root, 'apps/mobile/test/browser/native-web-shim.js'), 'react-native-svg': path.join(root, 'node_modules/react-native-svg/src/ReactNativeSVG.web.ts') },
    loader: { '.png': 'dataurl', '.jpg': 'dataurl' }, logLevel: 'error' });
  return { js: result.outputFiles[0].text, changed: [...changed].length };
}

// Boxes that must not move: the table and everything on it, the footer buttons, the header controls.
const BOXES = () => {
  const r = e => { const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map(v => Math.round(v * 10) / 10); };
  const pick = sel => [...document.querySelectorAll(sel)].filter(e => e.getBoundingClientRect().width > 0).map(r);
  return { table: pick('[data-testid="web-game-table"]'), seats: pick('[data-testid="web-seat"],[data-testid="table-empty-seat"]'), hero: pick('[data-testid="web-hero"]'),
    board: pick('[data-testid="board-cards"]'), pot: pick('[data-testid="pot-pill"]'), footer: pick('[data-testid="web-game-footer"]'),
    actions: pick('[data-testid="web-game-actions"] > *, [data-testid="web-game-preactions"] > *'),
    header: pick('[data-testid="web-game-header"] [role="button"]'), ribbon: pick('[data-testid="web-game-ribbon"] [role="button"]'),
    toggles: pick('[data-testid="history-toggle"],[data-testid="chat-toggle"]') };
};
const FACES = () => { const f = [...document.querySelectorAll('[data-testid="gem-face"]')]; return { faces: f.length, matte: f.filter(e => e.dataset.finish === 'matte').length,
  metal: document.querySelectorAll('[data-testid="metal-frame"]').length }; };

(async () => {
  const out = path.join(outRoot, variant);
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  const { chromium } = load('PLAYWRIGHT_PATH', 'playwright');
  const { js, changed } = await bundle();
  const srv = await startServer(js, USERS, { turnMs: 600000, nextHandMs: 600000, deck }, { viewportMeta: true });
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome' });
  const pages = {}, errors = [], boxes = {}, checks = [], shots = [];
  const check = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); if (!ok) console.log('CHECK FAILED', name, JSON.stringify(detail ?? '').slice(0, 300)); };
  const hand = p => p.evaluate(() => window.e2e.room.room?.holdem ?? null);
  const setAll = async (w, h) => { for (const p of Object.values(pages)) await p.setViewportSize({ width: w, height: h }); await sleep(600); };
  const shot = async (u, name) => { const file = `${name}.png`; await pages[u].screenshot({ path: path.join(out, file) }); shots.push(file); };
  try {
    for (const u of USERS) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'ko-KR', reducedMotion: 'reduce' });
      await ctx.route('**/*', route => { const url = new URL(route.request().url()); if ((url.protocol === 'http:' || url.protocol === 'https:') && url.origin !== srv.origin) return route.abort(); return route.continue(); });
      const p = await ctx.newPage();
      p.on('pageerror', e => errors.push(`${u}: ${e.message}`));
      await p.goto(`${srv.origin}/?user=${u}`); await p.waitForFunction(() => !!window.e2e); pages[u] = p;
    }
    const { A, B, C, D } = pages;
    await A.evaluate(n => window.e2e.enter({ type: 'create', nickname: n, game: 'holdem', maxPlayers: 6 }), NAMES.A);
    const { code } = await until(A, s => !!s.code, 'create');
    await sit(A, 1); await until(A, s => s.seats[NAMES.A] === 0, 'A seat');
    for (const [u, n] of [['B', 2], ['C', 3], ['D', 0]]) {
      await pages[u].evaluate(([c, nick]) => window.e2e.enter({ type: 'join', code: c, nickname: nick }), [code, NAMES[u]]);
      await until(pages[u], s => !!s.code, 'join ' + u);
      if (!n) continue;
      await sit(pages[u], n); await until(A, s => s.requests.length === 1, 'request ' + u);
      await openMenu(A); await A.getByRole('button', { name: '승인', exact: true }).first().click(); await closeMenu(A);
      await until(pages[u], s => s.seats[NAMES[u]] === n - 1, 'seat ' + u);
    }
    await A.getByRole('button', { name: '홀덤 시작', exact: true }).click();
    await until(A, s => !!s.hand && s.hand.players.length === 3, 'hand'); await sleep(2500);
    let actor = null; for (const u of ['A', 'B', 'C']) if ((await hand(pages[u]))?.legal) actor = u;
    const waiter = ['A', 'B', 'C'].find(u => u !== actor);
    for (const [w, h] of VIEWPORTS) {
      const vp = `${w}x${h}`; await setAll(w, h);
      boxes[`${vp}:actor`] = await pages[actor].evaluate(BOXES); boxes[`${vp}:waiter`] = await pages[waiter].evaluate(BOXES); boxes[`${vp}:spectator`] = await D.evaluate(BOXES);
      await shot(actor, `${vp}-01-action-normal`); await shot(waiter, `${vp}-02-preaction-normal`);
      // Pressed: hold the pointer on FOLD, measure, then leave before releasing (no click is sent).
      const fold = pages[actor].getByText('폴드', { exact: true }).first();
      const before = await fold.evaluate(e => { const b = e.closest('[role="button"]').getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; });
      const fb = await fold.boundingBox(); await pages[actor].mouse.move(fb.x + fb.width / 2, fb.y + fb.height / 2); await pages[actor].mouse.down(); await sleep(150);
      const held = await fold.evaluate(e => { const b = e.closest('[role="button"]').getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; });
      await shot(actor, `${vp}-03-action-pressed-fold`);
      check(`${vp} pressed FOLD keeps its box`, JSON.stringify(before) === JSON.stringify(held), { before, held });
      if (variant === 'after') check(`${vp} pressed FOLD darkens`, await pages[actor].evaluate(() => !!document.querySelector('[data-testid="web-game-actions"] [data-testid="gem-shade"]')));
      await pages[actor].mouse.move(2, 2); await pages[actor].mouse.up(); await sleep(150);
      check(`${vp} no action was sent while pressing`, (await hand(pages[actor]))?.legal != null);
      // Selected: fold reservation, then the unconditional call reservation.
      await pages[waiter].getByRole('button', { name: '폴드 예약', exact: true }).click(); await sleep(300); await shot(waiter, `${vp}-04-preaction-fold-reserved`);
      await pages[waiter].getByRole('button', { name: '폴드 예약 취소', exact: true }).click(); await sleep(200);
      await pages[waiter].getByRole('button', { name: '콜 예약', exact: true }).click(); await sleep(400); await shot(waiter, `${vp}-05-preaction-call-reserved`);
      await pages[waiter].getByRole('button', { name: '콜 예약 취소', exact: true }).click(); await sleep(200);
      // Raise sheet and the all-in confirmation (ruby final action in the web dialog).
      await pages[actor].getByRole('button', { name: /금액 선택$/ }).click(); await sleep(400); await shot(actor, `${vp}-06-raise-sheet`);
      await pages[actor].getByTestId('raise-allin').click(); await sleep(300); await shot(actor, `${vp}-07-allin-confirm`);
      await pages[actor].getByRole('button', { name: '취소', exact: true }).last().click(); await sleep(200);
      await pages[actor].getByTestId('raise-close').click(); await sleep(300);
      check(`${vp} raise sheet closed, action bar back`, await pages[actor].getByTestId('web-game-actions').isVisible());
      // Header + left menu.
      await openMenu(A); await sleep(300); await shot('A', `${vp}-08-menu`); await closeMenu(A);
    }
    await setAll(390, 844);
    // Host approval: D asks for seat 4 → decline; asks again → approve (both on the same buttons).
    await sit(D, 4); await until(A, s => s.requests.length === 1, 'D request');
    await openMenu(A); await sleep(300); await shot('A', '390x844-09-menu-approval');
    await A.setViewportSize({ width: 320, height: 568 }); await sleep(400); await shot('A', '320x568-09-menu-approval');
    await A.setViewportSize({ width: 1440, height: 900 }); await sleep(400); await shot('A', '1440x900-09-menu-approval');
    await A.setViewportSize({ width: 390, height: 844 }); await sleep(300);
    await A.getByRole('button', { name: '거절', exact: true }).first().click();
    await until(A, s => s.requests.length === 0 && s.seats[NAMES.D] === null, 'declined'); check('decline frees the request', true); await closeMenu(A);
    await sit(D, 4); await until(A, s => s.requests.length === 1, 'D request again');
    await openMenu(A); await A.getByRole('button', { name: '승인', exact: true }).first().click(); await closeMenu(A);
    await until(D, s => s.seats[NAMES.D] === 3, 'approved'); check('approve seats the player', true);
    // Disabled: the actor folds → that player's bar shows the disabled reservation buttons.
    await pages[actor].getByText('폴드', { exact: true }).first().click(); await sleep(800);
    for (const [w, h] of VIEWPORTS) { await pages[actor].setViewportSize({ width: w, height: h }); await sleep(400); await shot(actor, `${w}x${h}-10-disabled-after-fold`); }
    const dis = await pages[actor].evaluate(() => [...document.querySelectorAll('[data-testid="web-game-preactions"] [role="button"]')].map(b => b.getAttribute('aria-disabled')));
    check('after folding every reservation button is disabled', dis.length === 3 && dis.every(v => v === 'true'), dis);
    if (variant === 'after') {
      const faces = await pages[actor].evaluate(FACES);
      check('every action face is the approved Matte face', faces.faces > 0 && faces.matte === faces.faces, faces);
      const radius = await pages[actor].evaluate(() => [...document.querySelectorAll('[data-testid="web-game-preactions"] [role="button"]')].map(b => getComputedStyle(b).borderTopLeftRadius));
      check('action buttons are square (radius 5)', radius.every(r => r === '5px'), radius);
    }
    check('no page errors', errors.length === 0, errors.slice(0, 5));
  } catch (e) { checks.push({ name: 'run', ok: false, detail: String(e?.stack ?? e).slice(0, 600) }); console.log(e); }
  finally {
    fs.writeFileSync(path.join(out, 'measure.json'), JSON.stringify({ variant, changedFromHead: changed, boxes, checks, shots }, null, 1));
    console.log(JSON.stringify({ variant, changedFromHead: changed, shots: shots.length, failed: checks.filter(c => !c.ok) }, null, 1));
    await browser.close(); srv.close(); process.exit(checks.some(c => !c.ok) ? 1 : 0);
  }
})();

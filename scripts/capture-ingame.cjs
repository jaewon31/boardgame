// LOCAL VISUAL HARNESS ONLY (6-3 in-game UI). Real GameScreen + real local server (127.0.0.1, memory
// lobby, per-run test tokens) via the seat E2E bundler. Drives 2-, 6- and 10-player tables through
// preflop/flop/turn/river, an all-in showdown, side panels and a reload, captures screenshots at the
// required viewports and measures overlap/clipping between seats, hero, board, actions and header.
// Usage: node scripts/capture-ingame.cjs [outDir] [--serve]   (ESBUILD_PATH / PLAYWRIGHT_PATH / CHROME_PATH optional)
// --serve: after capturing, keep the local server and the bot players running and print URLs to open the
//          same tables in your own browser (loopback only; Ctrl+C to stop).
// Exit code 1 when an overlap or clipping problem is found (unless CAPTURE_ONLY=1).
const fs = require('node:fs'), path = require('node:path');
const { bundle, startServer, until, sit, inMenu } = require('./test-seat-e2e.cjs');
void inMenu;
const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2), serve = args.includes('--serve');
const out = path.resolve(root, args.find(a => !a.startsWith('--')) ?? '.qa-web/ingame');
const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? path.join(root, '.qa-web/node_modules', 'playwright'));
const VIEWPORTS = [[320, 568], [390, 844], [430, 932], [768, 1024], [1440, 900]];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const { FELT, feltViolations } = require('./felt-check.cjs');
// Fixed deck so every run shows the same cards (seeded shuffle, no crypto).
function deck() {
  const cards = ['s', 'h', 'd', 'c'].flatMap(s => Array.from({ length: 13 }, (_, i) => `${i + 2}${s}`));
  let seed = 20261129;
  for (let i = cards.length - 1; i > 0; i--) { seed = (seed * 1103515245 + 12345) % 2147483648; const j = seed % (i + 1); [cards[i], cards[j]] = [cards[j], cards[i]]; }
  return cards;
}
const MEASURE = () => {
  const box = el => { const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
  const all = s => [...document.querySelectorAll(s)].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; });
  const label = e => e.getAttribute('aria-label') ?? e.getAttribute('data-testid');
  const items = [];
  // Seats inside the scrolling table are only visible inside the scroll viewport: measure what is on screen.
  const scroller = document.querySelector('[data-testid="table-seat-scroll"]');
  const view = scroller?.getBoundingClientRect();
  const clip = (e, r) => { if (!view || !scroller.contains(e)) return r; const x = Math.max(r.x, view.x), y = Math.max(r.y, view.y), x2 = Math.min(r.x + r.w, view.x + view.width), y2 = Math.min(r.y + r.h, view.y + view.height);
    return x2 > x && y2 > y ? { x: Math.round(x), y: Math.round(y), w: Math.round(x2 - x), h: Math.round(y2 - y) } : null; };
  for (const [kind, sel] of [['seat', '[data-testid="web-seat"]'], ['empty', '[data-testid="table-empty-seat"],[data-testid="table-seat"]'], ['hero', '[data-testid="web-hero"],[data-testid="web-hero-waiting"]'],
    ['board', '[data-testid="board-cards"]'], ['actions', '[data-testid="web-game-actions"],[data-testid="web-game-preactions"]'], ['header', '[data-testid="web-game-header"]'],
    ['control', '[data-testid="side-menu-toggle"],[data-testid="history-toggle"],[data-testid="chat-toggle"],[data-testid="web-game-ribbon"] > *']])
    for (const e of all(sel)) {
      // FT-UI-022 panels: measure the visible parts (a whole-seat box would include the empty space beside the card strip).
      const parts = (kind === 'seat' || kind === 'empty' || kind === 'hero') ? [...e.querySelectorAll('[data-testid="panel-box"],[data-testid="panel-avatar"],[data-testid="panel-cards"],[data-testid="panel-badges"],[data-testid="panel-status"] > *,[data-testid="empty-ring"]')].filter(p => { const b = p.getBoundingClientRect(); return b.width > 0 && b.height > 0; }) : [];
      for (const part of parts.length ? parts : [e]) { const r = clip(part, box(part)); if (r) items.push({ kind, label: label(e), ...r }); }
    }
  const table = document.querySelector('[data-testid="web-game-table"]')?.getBoundingClientRect();
  return { vw: innerWidth, vh: innerHeight, docW: document.documentElement.scrollWidth, docH: document.documentElement.scrollHeight, table: table && { w: Math.round(table.width), h: Math.round(table.height) }, scroll: !!document.querySelector('[data-testid="table-seat-scroll"]'), items };
};
function analyse(m) {
  const problems = [];
  const hit = (a, b) => a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;
  const items = m.items.filter(i => !(i.kind === 'empty' && m.items.some(s => s.kind === 'hero' && s.x <= i.x && s.y <= i.y && s.x + s.w >= i.x + i.w && s.y + s.h >= i.y + i.h)));
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const a = items[i], b = items[j];
    if ([a.kind, b.kind].includes('header') && [a.kind, b.kind].includes('control')) continue;
    if (a.kind === b.kind && a.label === b.label) continue; // parts of one seat
    if (hit(a, b)) problems.push(`overlap ${a.kind}:${a.label} × ${b.kind}:${b.label}`);
  }
  if (!m.scroll) for (const i of items) if (i.x < -1 || i.y < -1 || i.x + i.w > m.vw + 1 || i.y + i.h > m.vh + 1) problems.push(`clipped ${i.kind}:${i.label} ${JSON.stringify(i)}`);
  return problems;
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const groups = { ten: 'ABCDEFGHIJ'.split(''), spectator: ['K'], six: 'LMNOPQ'.split(''), two: ['S', 'T'] };
  const users = [...groups.ten, ...groups.spectator, ...groups.six, ...groups.two];
  const js = await bundle();
  const srv = await startServer(js, users, { turnMs: 120000, nextHandMs: 600000, runoutMs: 2500, riverSqueezeMs: 1500, deck }, { viewportMeta: true });
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome' });
  const pages = {}, errors = [], hosts = new Set(), shots = [];
  const hand = p => p.evaluate(() => window.e2e.room.room?.holdem ?? null);
  const waitHand = async (p, fn, what, ms = 15000) => { const end = Date.now() + ms; for (;;) { const h = await hand(p); if (h && fn(h)) return h; if (Date.now() > end) throw Error('timeout ' + what); await sleep(30); } };
  const shot = async (user, name, viewports = VIEWPORTS, prep) => {
    const p = pages[user];
    for (const [w, h] of viewports) {
      await p.setViewportSize({ width: w, height: h });
      // Wait until the table has re-measured itself for this viewport (onLayout → state → render).
      await p.waitForFunction(width => { const t = document.querySelector('[data-testid="web-game-table"]'); return t && Math.abs(t.getBoundingClientRect().width - width) < 2; }, w, { timeout: 5000 }).catch(() => {});
      await sleep(350);
      if (prep) await prep(p);
      // Measure until two readings agree (layout settled), then screenshot what was measured.
      let m = await p.evaluate(MEASURE);
      for (let i = 0; i < 20; i++) { await sleep(150); const next = await p.evaluate(MEASURE); if (JSON.stringify(next) === JSON.stringify(m)) break; m = next; }
      const problems = analyse(m), file = `${name}-${w}x${h}.png`;
      await p.screenshot({ path: path.join(out, file) });
      if (m.docW > m.vw + 1) problems.push(`horizontal overflow ${m.docW}>${m.vw}`);
      if (m.docH > m.vh + 1) problems.push(`vertical overflow ${m.docH}>${m.vh}`);
      for (const t of (await p.evaluate(feltViolations, FELT)).outside) problems.push(`bet outside felt: ${t}`);
      shots.push({ file, user, name, viewport: `${w}x${h}`, problems, scroll: m.scroll, table: m.table, items: m.items.length });
    }
  };
  // Everyone still to act checks or calls (bots), until `stop` holds on the observer.
  const advance = async (members, observer, stop, what) => {
    const end = Date.now() + 30000;
    for (;;) {
      const h = await hand(pages[observer]); if (h && stop(h)) return h;
      if (Date.now() > end) throw Error('timeout ' + what);
      for (const u of members) { const v = await hand(pages[u]); if (v?.legal) { await pages[u].evaluate(k => window.e2e.room.act(k), v.legal.canCheck ? 'check' : 'call'); break; } }
      await sleep(60);
    }
  };
  async function table(members, nickname, maxPlayers, chips) {
    const [host, ...rest] = members;
    await pages[host].evaluate(([n, m]) => window.e2e.enter({ type: 'create', nickname: n, game: 'holdem', maxPlayers: m }), [nickname(host), maxPlayers]);
    const created = await until(pages[host], s => !!s.code, 'create');
    await sit(pages[host], 1, chips?.[0]);
    await until(pages[host], s => s.seats[nickname(host)] === 0, 'host seat');
    for (const [i, u] of rest.entries()) {
      await pages[u].evaluate(([code, n]) => window.e2e.enter({ type: 'join', code, nickname: n }), [created.code, nickname(u)]);
      await until(pages[u], s => !!s.code, 'join ' + u);
      await sit(pages[u], i + 2, chips?.[i + 1]);
      await until(pages[host], s => s.requests.length === 1, 'request ' + u);
      await inMenu(pages[host], () => pages[host].getByRole('button', { name: '승인', exact: true }).click());
      await until(pages[u], s => s.seats[nickname(u)] === i + 1, 'seat ' + u);
    }
    return created.code;
  }
  try {
    for (const u of users) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'ko-KR' });
      await context.route('**/*', route => { const url = new URL(route.request().url()); if (url.protocol === 'http:' || url.protocol === 'https:') { hosts.add(url.host); if (url.origin !== srv.origin) return route.abort(); } return route.continue(); });
      const p = await context.newPage();
      p.on('pageerror', e => errors.push(`${u}: ${e.message}`));
      p.on('console', m => { if (m.type() === 'error' && !m.location()?.url?.endsWith('/favicon.ico')) errors.push(`${u}: ${m.text().slice(0, 200)}`); });
      await p.goto(`${srv.origin}/?user=${u}`); await p.waitForFunction(() => !!window.e2e); pages[u] = p;
    }
    const names = { A: '재원', B: '민수', C: '지훈', D: '서연', E: '하은', F: '도운', G: '지연', H: '유나', I: '태오', J: '아주긴닉네임플레이어', K: '관전자',
      L: '재원', M: '민수', N: '지훈', O: '서연', P: '하은', Q: '도운', S: '재원', T: '민수' };
    const nick = u => names[u];
    // --- 10 players + spectator ---
    const code10 = await table(groups.ten, nick, 10);
    await pages.K.evaluate(([code, n]) => window.e2e.enter({ type: 'join', code, nickname: n }), [code10, nick('K')]);
    await until(pages.K, s => !!s.code, 'spectator join');
    await pages.A.getByRole('button', { name: '홀덤 시작', exact: true }).click();
    await waitHand(pages.A, h => h.players.length === 10, '10p hand');
    await shot('A', '10p-preflop');
    await shot('K', '10p-spectator', [[390, 844], [320, 568]]);
    const actor = async () => { for (const u of groups.ten) if ((await hand(pages[u]))?.legal) return u; return null; };
    const first = await actor();
    if (first) {
      await shot(first, '10p-myturn', [[390, 844], [320, 568], [1440, 900]]);
      // Pressed look: hold the pointer on FOLD, then leave the button before releasing (no click is sent).
      await shot(first, '10p-pressed', [[390, 844]], async p => { const b = await p.getByRole('button', { name: '폴드', exact: true }).boundingBox(); await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await p.mouse.down(); await sleep(150); });
      await pages[first].mouse.move(5, 5); await pages[first].mouse.up();
      // Raise panel: BET/RAISE and ALL-IN with the same finish.
      await shot(first, '10p-raise-panel', [[390, 844], [1440, 900]], async p => { if (!(await p.getByTestId('raise-panel').count())) await p.getByRole('button', { name: /금액 선택$/ }).click(); await p.getByTestId('raise-panel').waitFor(); });
      await pages[first].getByTestId('raise-close').click().catch(() => {});
    }
    await advance(groups.ten, 'A', h => h.board.length === 3, 'flop');
    await shot('A', '10p-flop', [[390, 844], [1440, 900]]);
    await advance(groups.ten, 'A', h => h.board.length === 4, 'turn');
    await shot('A', '10p-turn', [[390, 844]]);
    await advance(groups.ten, 'A', h => h.board.length === 5, 'river');
    await shot('A', '10p-river', [[390, 844], [430, 932]]);
    // Side panels on the 10-player table.
    await shot('A', '10p-left-menu', [[390, 844]], async p => { await p.getByTestId('side-menu-toggle').click(); await p.getByTestId('side-menu').waitFor(); await sleep(300); });
    await pages.A.getByRole('button', { name: '메뉴 닫기', exact: true }).click().catch(() => {});
    await pages.A.getByTestId('history-toggle').click(); await sleep(300);
    await shot('A', '10p-right-history', [[390, 844]]);
    await pages.A.getByRole('button',{name:'히스토리 닫기',exact:true}).click(); await sleep(200);
    // Reconnect: reload a seated player.
    await pages.J.reload(); await pages.J.waitForFunction(() => window.e2e?.room?.status === 'connected' && !!window.e2e.room.room?.holdem);
    await shot('J', '10p-reloaded', [[390, 844]]);
    await advance(groups.ten, 'A', h => h.street === 'complete', 'showdown');
    await sleep(600);
    await shot('A', '10p-result', [[390, 844]]);
    // --- 6 players ---
    await table(groups.six, nick, 6);
    await pages.L.getByRole('button', { name: '홀덤 시작', exact: true }).click();
    await waitHand(pages.L, h => h.players.length === 6, '6p hand');
    await shot('L', '6p-preflop');
    for (const u of groups.six) if (!(await hand(pages[u]))?.legal) { await shot(u, '6p-offturn', [[390, 844], [1440, 900]]); break; }
    // Disabled state: the first actor folds; their own action bar is then entirely disabled.
    for (const u of groups.six) if ((await hand(pages[u]))?.legal) { await pages[u].evaluate(() => window.e2e.room.act('fold')); await waitHand(pages[u], h => !h.legal, 'folded'); await shot(u, '6p-folded-disabled', [[390, 844], [1440, 900]]); break; }
    await advance(groups.six, 'L', h => h.board.length === 3, '6p flop');
    await shot('L', '6p-flop', [[390, 844], [768, 1024]]);
    // --- 2 players, all-in showdown ---
    await table(groups.two, nick, 2);
    await pages.S.getByRole('button', { name: '홀덤 시작', exact: true }).click();
    await waitHand(pages.S, h => h.players.length === 2, '2p hand');
    await shot('S', '2p-preflop');
    const allInFirst = (await hand(pages.S)).legal ? 'S' : 'T', other = allInFirst === 'S' ? 'T' : 'S';
    await pages[allInFirst].evaluate(() => window.e2e.room.act('allIn'));
    await waitHand(pages[other], h => !!h.legal, 'call turn');
    await pages[other].evaluate(() => window.e2e.room.act('call'));
    await waitHand(pages.S, h => !!h.runout, 'runout');
    await pages.S.getByTestId('all-in-equity').waitFor({ timeout: 5000 }).catch(() => {});
    await sleep(400);
    await shot('S', '2p-allin-runout', [[390, 844], [320, 568], [1440, 900]]);
    await waitHand(pages.S, h => h.street === 'complete', 'complete', 30000);
    await sleep(700);
    await shot('S', '2p-showdown', [[390, 844], [320, 568]]);
  } catch (e) { errors.push('HARNESS: ' + (e.stack ?? e)); }
  finally {
    const failing = shots.filter(s => s.problems.length);
    fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ shots, errors, hosts: [...hosts], browser: browser.version() }, null, 2));
    if (serve) {
      // Opening a URL signs that test player in from your browser (the bot page hands the seat over, like another device).
      console.log('\nLocal tables (127.0.0.1 only, test identities). Open in a browser, Ctrl+C to stop:');
      for (const [label, user] of [['10인 테이블 · 재원(나)', 'A'], ['10인 테이블 · 관전자', 'K'], ['6인 테이블 · 재원(나)', 'L'], ['2인 올인 결과 · 재원(나)', 'S']]) console.log(`  ${label}: ${srv.origin}/?user=${user}`);
      await new Promise(resolve => process.once('SIGINT', resolve));
    }
    await browser.close(); srv.close();
    console.log(`IN-GAME CAPTURE ${shots.length} shots · ${failing.length} with layout problems · ${errors.length} errors → ${path.relative(root, out)}`);
    for (const s of failing) console.log(' ', s.file, s.problems.slice(0, 4).join(' | '));
    for (const e of errors) console.log('  ERROR', e.slice(0, 300));
    if ((failing.length && !process.env.CAPTURE_ONLY) || errors.length) process.exitCode = 1;
  }
})();

// 8-2 — LOCAL real-Chrome E2E for the chip / all-in / rebuy motion (FT-ANIM-005~009 · 006 · 013 · 014).
// Reuses the bundle / local server of scripts/test-game-e2e.cjs (real app code path, 127.0.0.1 only, per-run tokens;
// no Supabase / Railway / Cloudflare) with fixed decks. An in-page probe samples every motion element on each animation
// frame (opacity, position) to measure real durations and where each motion ends, plus board faces and played sounds.
// 8-2 R1 (AN82-01~04): R1 lengths, payout after the showdown is on screen (timed against the river card face, the
// WINNER pill and the settlement), no collection before the betting round ends (partial calls), the street-end order,
// one splash at a time, several seat lights at once, every bet chip on its own player's pill. The pages load the
// bundled Table Mate fonts (same @font-face set as the app) so the ALL IN type is the real one.
// 8-2 R2 (UX-M1 · UX-M2 · UX82-01 · UX-R2 · UX-R3): pot sound call vs the first visible payout chip (same page clock),
// Reduce Motion at the logical payout moment, no bet pill once the hand is settled (and kept while betting), the status
// row drawn above the all-in light, no splash blink between consecutive all-ins (frame by frame), the splash capsule
// clear of the all-in equity line (and of panels / pills / POT / action buttons), and a full 10-seat hand.
// Usage: node scripts/test-motion-8-2-e2e.cjs  → .qa-web/motion-8-2/report.json + screenshots
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module'), { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '..'), out = path.join(root, '.qa-web/motion-8-2');
const harnessFile = path.join(__dirname, 'test-game-e2e.cjs');
const src = fs.readFileSync(harnessFile, 'utf8');
const head = src.slice(0, src.indexOf('(async () => {'))
  .replace('attachLobby(server, {', 'attachLobby(server, { ...(globalThis.__play75Lobby ?? {}),')
  .replace("const USERS = ['A', 'B', 'C', 'D'];", "const USERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];")
  // The app's own self-hosted faces (design/fonts.web.ts), as data URLs: the fixture page does not load them itself.
  .replace('<style>html,body,#root{', '<style>' + fontFaces() + 'html,body,#root{')
  + '\nmodule.exports = { bundle, startServer, chromium, view, act, sit, inMenu, sleep };';
function fontFaces() {
  const dir = path.join(root, 'apps/mobile/assets/fonts'), HANGUL = 'U+1100-11FF, U+3000-303F, U+3130-318F, U+AC00-D7A3, U+FF01-FF5E';
  const face = (family, weight, file, type, range) => `@font-face{font-family:"${family}";src:url(data:font/${type};base64,${fs.readFileSync(path.join(dir, file)).toString('base64')});font-weight:${weight};font-style:normal;${range ? `unicode-range:${range};` : ''}}`;
  return [face('TM Inter', 400, 'TMInter-Regular.otf', 'otf'), face('TM Inter', 500, 'TMInter-Medium.otf', 'otf'), face('TM Inter', 600, 'TMInter-SemiBold.otf', 'otf'),
    face('TM Inter', 700, 'TMInter-Bold.otf', 'otf'), face('TM Sans KR', 400, 'TMSansKR-Regular.woff', 'woff', HANGUL), face('TM Sans KR', 500, 'TMSansKR-Medium.woff', 'woff', HANGUL),
    face('TM Sans KR', 700, 'TMSansKR-Bold.woff', 'woff', HANGUL)].join('');
}
const harness = new Module(harnessFile, module); harness.filename = harnessFile; harness.paths = Module._nodeModulePaths(__dirname);
harness._compile(head, harnessFile);
const { bundle, startServer, chromium, act, sit, inMenu, sleep } = harness.exports;

const results = []; const check = (name, ok, detail) => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === undefined ? '' : ' ' + JSON.stringify(detail)}`); };
const until = async (fn, ms = 15_000, step = 25) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('timeout: ' + fn.toString().slice(0, 140)); await sleep(step); } };
// 8-2 R1 (AN82-03·04) lengths.
/**
 * 8-2 R3 (C82-F02): each client's drawn award flights carry the winner's paid share of each pot (server pots[].awards):
 * one per (pot, winner) with a share, per player the server's payout, in total the settled pots.
 */
async function awardAmounts(pages, hand) {
  const want = hand.pots.flatMap((pot, i) => pot.winnerIds.map((w, j) => `${w}:${i}:${pot.awards?.[j]}`)).filter(k => !k.endsWith(':0')).sort();
  const paid = Object.fromEntries(hand.payouts.map(p => [p.playerId, p.amount]));
  const rows = await Promise.all(pages.map(async p => {
    const drawn = await p.evaluate(id => Object.values(window.__awardFlights ?? {}).filter(f => f.handId === id), hand.id);
    const per = {};
    for (const f of drawn) per[f.playerId] = (per[f.playerId] ?? 0) + f.amount;
    return { user: p.__user, pairs: drawn.map(f => `${f.playerId}:${f.pot}:${f.amount}`).sort(), per, total: drawn.reduce((s, f) => s + f.amount, 0) };
  }));
  const potTotal = hand.pots.reduce((s, p) => s + p.amount, 0);
  const ok = hand.pots.every(p => Array.isArray(p.awards)) && rows.every(r => JSON.stringify(r.pairs) === JSON.stringify(want) && JSON.stringify(Object.keys(r.per).sort().map(k => [k, r.per[k]])) === JSON.stringify(Object.keys(paid).sort().map(k => [k, paid[k]])) && r.total === potTotal);
  return { ok, detail: { pots: hand.pots.map(p => [p.amount, p.awards]), payouts: paid, potTotal, clients: rows.map(r => ({ user: r.user, total: r.total, amounts: r.pairs.map(x => +x.split(':')[2]) })) } };
}
const MS = { bet: 120, collect: 150, award: 220, refund: 220, 'panel-flash-allIn': 1000, 'allin-splash': 1000, 'panel-flash-rebuy': 250 };
const HOLD = 400; // SHOWDOWN_HOLD_MS
// The probe stamps a page's settlement / WINNER on the first animation frame after the snapshot, up to one frame (+ render)
// later than the tracker's own clock: measured gaps read up to ~25 ms short of the exact value.
const FRAME = 30;
// Measured visible span of each motion vs its length: chips fade over their last 20 % (visible until ~98 %), the
// splash / all-in light fade in over 12–16 % and out over the last 28–30 %, the rebuy light peaks at 20 % (visible ~1–96 %).
const TOL = 45;

const audioDir = path.join(root, 'apps/mobile/assets/audio');
const NAMES = Object.fromEntries(fs.readdirSync(audioDir).filter(f => f.endsWith('.wav')).map(f => [fs.readFileSync(path.join(audioDir, f)).toString('base64').slice(0, 200), f.replace('.wav', '')]));
function probe() {
  window.__plays = [];
  const key = el => String(el.currentSrc || el.src).slice(22, 222);
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () { window.__plays.push({ key: key(this), t: performance.now() }); return play.call(this); };
  // Motion sampler (test instrumentation only): every frame, each motion element's opacity and centre.
  window.__motion = []; window.__board = []; const seen = new Map(); let faces = -1;
  // 8-2 R1: per hand, when this page first had the settlement and first drew a WINNER pill; most splashes / seat lights at once.
  window.__complete = {}; window.__winner = {}; window.__maxSplash = 0; window.__maxLights = 0;
  // 8-2 R2: per hand counters; the splash opacity sequence (frame, opacity, element) for the blink check.
  window.__series = true; window.__r2 = {}; window.__splash = []; const splashIds = new WeakMap(); let splashN = 0, lastSplash = 0, rev = null, revAt = 0;
  const cut = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  const box = r => [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];
  const centre = r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
  const inside = (p, r, pad) => p.x >= r.left - pad && p.x <= r.right + pad && p.y >= r.top - pad && p.y <= r.bottom + pad;
  const rects = sel => [...document.querySelectorAll(sel)].map(e => e.getBoundingClientRect());
  const sample = () => {
    const t = performance.now();
    const area = document.querySelector('[data-testid="web-community"]');
    const f = area ? [...area.querySelectorAll('[aria-label]')].filter(e => /(스페이드|하트|다이아|클로버)$/.test(e.getAttribute('aria-label') ?? '')).length : 0;
    if (f !== faces) { faces = f; window.__board.push({ faces: f, t }); }
    const live = new Set();
    const hd = window.e2e?.room?.room?.holdem;
    if (hd?.street === 'complete') window.__complete[hd.id] ??= t;
    if (hd && document.querySelector('[data-testid="status-winner"]')) window.__winner[hd.id] ??= t;
    window.__maxSplash = Math.max(window.__maxSplash, document.querySelectorAll('[data-testid="allin-splash"]').length);
    window.__maxLights = Math.max(window.__maxLights, document.querySelectorAll('[data-testid="panel-flash-allIn"]').length);
    if (hd) {
      if (rev !== hd.id + ':' + hd.revision) { rev = hd.id + ':' + hd.revision; revAt = t; }
      const R = window.__r2[hd.id] ??= { pillsAfter: 0, pillsMissing: 0, betting: 0, cover: null, badge: { ok: 0, bad: 0 } };
      // UX-M2: street-bet pills (not a departed player's pot contribution). Two frames' grace after the settlement for the commit.
      const pills = [...document.querySelectorAll('[data-testid="seat-bet"],[data-testid="hero-bet"]')].filter(e => !/기여/.test(e.getAttribute('aria-label') ?? ''));
      if (hd.street === 'complete') { if (pills.length && t - (window.__complete[hd.id] ?? t) > 34) R.pillsAfter++; }
      else { R.betting++; if (t - revAt > 34 && pills.length < hd.players.filter(p => p.roundBet > 0).length) R.pillsMissing++; }
      // UX82-01: each all-in light comes before its panel's status row in the drawing order (no z-index on either).
      for (const fx of document.querySelectorAll('[data-testid="panel-flash-allIn"]')) {
        let host = fx.parentElement; while (host && !host.querySelector(':scope > [data-testid="panel-status"]')) host = host.parentElement;
        const st = host?.querySelector(':scope > [data-testid="panel-status"]');
        if (st) R.badge[(fx.compareDocumentPosition(st) & Node.DOCUMENT_POSITION_FOLLOWING) && getComputedStyle(st).zIndex === getComputedStyle(fx).zIndex ? 'ok' : 'bad']++;
      }
      // UX-R3: the visible splash capsule against the equity line, panels, status pills, POT, board, own cards and buttons.
      const sp = document.querySelector('[data-testid="allin-splash"]'), plate = document.querySelector('[data-testid="allin-plate"]'), eq = document.querySelector('[data-testid="all-in-equity"]');
      if (sp && plate && +getComputedStyle(sp).opacity > 0.01) {
        const a0 = plate.getBoundingClientRect(), er = eq?.getBoundingClientRect(), size = a0.height / 1.29;
        // UX-R3 comparison: where the pre-R2 capsule was (board top − 0.9 × size; board top = the line's bottom + 6), same frame.
        const oc = er ? er.bottom + 6 - 0.9 * size : null, old = oc === null ? null : { left: a0.left, right: a0.right, top: oc - a0.height / 2, bottom: oc + a0.height / 2 };
        const measure = a => {
        const area = sel => [...document.querySelectorAll(sel)].reduce((n, e) => n + cut(a, e.getBoundingClientRect()), 0);
        const c = { equity: eq ? cut(a, eq.getBoundingClientRect()) : null, panels: area('[data-testid="player-panel"],[data-testid="panel-hero"]'), status: area('[data-testid^="status-"]'),
          pot: area('[data-testid="pot-pill"]'), pills: area('[data-testid="seat-bet"],[data-testid="hero-bet"]'), buttons: area('[data-testid="web-game-actions"] [role="button"],[data-testid="web-game-preactions"] [role="button"],[data-testid="web-hero"]'),
          board: area ? [...(document.querySelector('[data-testid="web-community"]')?.querySelectorAll('[aria-label]') ?? [])].filter(e => /(스페이드|하트|다이아|클로버)$/.test(e.getAttribute('aria-label') ?? '')).reduce((n, e) => n + cut(a, e.getBoundingClientRect()), 0) : 0, plate: box(a), eqBox: er ? box(er) : null, w: innerWidth };
        return c; };
        const c = measure(a0);
        if (er && !R.hits) R.hits = [...document.querySelectorAll('[data-testid="player-panel"],[data-testid="panel-hero"],[data-testid^="status-"],[data-testid="seat-bet"],[data-testid="hero-bet"]')]
          .map(e => ({ id: e.getAttribute('data-testid'), r: e.getBoundingClientRect() })).filter(x => cut(a0, x.r) > 0).map(x => ({ id: x.id, box: box(x.r), bottom: +x.r.bottom.toFixed(1), area: Math.round(cut(a0, x.r)) }));
        if (old) { const o = measure(old); for (const k of ['equity', 'panels', 'status', 'pot', 'pills', 'buttons', 'board']) { R['old_' + k] = Math.max(R['old_' + k] ?? 0, o[k]); R['eq_' + k] = Math.max(R['eq_' + k] ?? 0, c[k]); } }
        if (!R.cover || (c.equity ?? -1) > (R.cover.equity ?? -1) || (eq && !R.cover.eqBox)) R.cover = c;
        for (const k of ['panels', 'status', 'pot', 'pills', 'buttons', 'board']) R['max_' + k] = Math.max(R['max_' + k] ?? 0, c[k]);
        if (eq) R.withEquity = (R.withEquity ?? 0) + 1;
      }
    }
    { const sp = document.querySelector('[data-testid="allin-splash"]');
      if (sp && !splashIds.has(sp)) splashIds.set(sp, ++splashN);
      const id = sp ? splashIds.get(sp) : 0;
      if (id || lastSplash) window.__splash.push([+t.toFixed(1), sp ? +(+getComputedStyle(sp).opacity).toFixed(3) : 0, id]);
      lastSplash = id; }
    for (const el of document.querySelectorAll('[data-testid="chip-flight"],[data-testid="allin-splash"],[data-testid^="panel-flash-"]')) {
      live.add(el);
      let r = seen.get(el);
      if (!r) {
        const tid = el.getAttribute('data-testid');
        r = { kind: tid === 'chip-flight' ? el.getAttribute('data-motion') : tid, player: el.getAttribute('data-player'), hand: hd?.id, begin: +(el.getAttribute('data-start') ?? NaN), added: t, firstVisible: null, lastVisible: null, moveStart: null, removed: null, start: null, end: null, hit: null };
        seen.set(el, r); window.__motion.push(r);
      }
      const op = +getComputedStyle(el).opacity, c = centre(el.getBoundingClientRect());
      if (op > 0.01) {
        if (r.firstVisible === null) { r.firstVisible = t; r.start = c; }
        r.lastVisible = t; r.end = c;
        r.samples = (r.samples ?? 0) + 1;
        if (window.__series) (r.series ??= []).push([+t.toFixed(1), +op.toFixed(2), Math.round(c.x), Math.round(c.y), el.style.transform]);
        if (r.kind === 'bet') { const els = [...document.querySelectorAll('[data-testid="seat-bet"],[data-testid="hero-bet"]')], rs = els.map(e => e.getBoundingClientRect()); r.hit = rs.some(b => inside(c, b, 10));
          // Its own pill: the pill under the chip shows this player's street bet.
          // R2: the nearest pill within reach (two pills can both be within 10 px at 320 px, e.g. the viewer's raise next to a blind).
          const own = hd?.players.find(p => p.id === r.player)?.roundBet, dist = e => { const q = centre(e.getBoundingClientRect()); return Math.hypot(q.x - c.x, q.y - c.y); };
          const under = els.filter(e => inside(c, e.getBoundingClientRect(), 10)).sort((x, y) => dist(x) - dist(y))[0];
          if (under && own) { r.own = (under.getAttribute('aria-label') ?? '').replace(/\D/g, '') === String(own); r.under = under.getAttribute('aria-label'); r.ownAmount = own; } r.pills = rs.map(b => [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]); }
        else if (r.kind === 'collect') r.hit = rects('[data-testid="pot-pill"]').some(b => inside(c, b, 14));
        else if (r.kind === 'award' || r.kind === 'refund') r.hit = rects('[data-testid="player-panel"],[data-testid="panel-hero"]').some(b => inside(c, b, 14));
      }
      if (r.moveStart === null && r.start && (Math.abs(c.x - r.start.x) > 0.5 || Math.abs(c.y - r.start.y) > 0.5)) r.moveStart = t;
    }
    for (const [el, r] of seen) if (!live.has(el)) { r.removed = t; seen.delete(el); }
    requestAnimationFrame(sample);
  };
  requestAnimationFrame(sample);
}
const plays = async p => (await p.evaluate(() => window.__plays)).map(x => ({ ...x, name: NAMES[x.key] ?? '?' }));
const motionsSince = (p, t0) => p.evaluate(t => window.__motion.filter(m => m.added >= t), t0);
const nowOf = p => p.evaluate(() => performance.now());
/** Real length of a motion from the samples (chip: from its first movement; others: visible span). */
// Real length: from the motion's own start (data-start, same page clock) to its last visible frame (≤ one frame early).
const measured = m => (m.lastVisible ?? NaN) - m.begin;
/** Visible movement span (first moved frame → last visible), shortened by render stalls at its start. */
const span = m => (m.lastVisible ?? 0) - (m.moveStart ?? m.firstVisible ?? 0);

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const { newDeck } = await import(pathToFileURL(path.join(root, 'apps/server/src/holdem/cards.ts')).href);
  // Every hand here: low off-suit hole cards and a royal flush on the board → every live player splits every pot.
  const holes = ['2d', '3d', '4d', '5d', '2h', '3h', '4h', '5h', '2s', '3s', '4s', '5s', '6d', '7d', '8d', '6h', '7h', '8h', '6s', '7s'];
  const deckFor = n => { const top = [...holes.slice(0, n * 2), '9d', '10c', '11c', '12c', '9h', '13c', '9s', '14c']; return [...top, ...newDeck().filter(c => !top.includes(c))]; };
  const env = { players: 3 };
  globalThis.__play75Lobby = { nextHandMs: 8000, runoutMs: 700, riverSqueezeMs: 1500, turnMs: 60_000, deck: () => deckFor(env.players) };
  const js = await bundle();
  const srv = await startServer(js);
  const browsers = [], logs = [];
  const open = async (user, viewport, shared) => {
    const browser = shared ?? await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome', args: ['--autoplay-policy=no-user-gesture-required'] });
    if (!shared) browsers.push(browser);
    const page = await (await browser.newContext({ viewport, deviceScaleFactor: viewport.width <= 430 ? 2 : 1 })).newPage();
    page.on('pageerror', e => logs.push({ user, text: String(e.message).slice(0, 300) }));
    page.on('console', m => { if (m.type() === 'error') logs.push({ user, console: m.text().slice(0, 200), url: m.location()?.url }); });
    page.on('response', r => { if (r.status() >= 400) logs.push({ user, status: r.status(), url: r.url().slice(0, 200) }); });
    await page.addInitScript(probe);
    await page.addInitScript(nick => { let v; Object.defineProperty(window, '__friendsTableE2E', { configurable: true, get: () => v, set: x => { v = x && { ...x, nickname: nick }; } }); }, '테스터' + user);
    await page.goto(`${srv.origin}/?user=${user}`); await page.waitForFunction(() => !!window.e2e && window.e2e.audio.loaded);
    page.__user = user;
    return page;
  };
  const roomOf = p => p.evaluate(() => window.e2e.room.room);
  const handOf = async p => (await roomOf(p))?.holdem;
  const join = async (p, code) => { await p.getByRole('textbox', { name: '초대 코드' }).fill(code); await p.getByRole('button', { name: '방 입장' }).click();
    await until(() => p.evaluate(() => window.e2e.room.status === 'connected' && !!window.e2e.room.room)); };
  const approveAll = async host => inMenu(host, async () => { for (;;) { const ok = host.getByRole('button', { name: '승인', exact: true }); if (!(await ok.count())) break; await ok.first().click(); await sleep(300); } });
  const seatOf = p => p.evaluate(() => window.e2e.room.room.players.find(x => x.id === window.e2e.room.playerId)?.seat);
  // Table chips: balances + held grants + whatever a running hand still has in its bets.
  const chips = room => room.players.reduce((s, p) => s + (p.stack ?? 0) + (p.pendingChips ?? 0), 0) + (room.holdem && room.holdem.street !== 'complete' ? room.holdem.players.reduce((s, p) => s + p.totalBet, 0) : 0);
  try {
    // ── Room: A (PC 1280×800, host), B (390×844), C (320×640), D spectator (768×1024). ──
    const A = await open('A', { width: 1280, height: 800 }), B = await open('B', { width: 390, height: 844 }), C = await open('C', { width: 320, height: 640 }), D = await open('D', { width: 768, height: 1024 });
    const all = [A, B, C, D];
    await A.getByRole('button', { name: '방 만들기' }).click();
    const code = await until(() => A.evaluate(() => window.e2e.room.room?.code));
    for (const p of [B, C, D]) await join(p, code);
    await sit(A, 1); await until(async () => (await seatOf(A)) === 0);
    await sit(B, 2); await sit(C, 3);
    await approveAll(A);
    await until(async () => (await seatOf(B)) === 1 && (await seatOf(C)) === 2);
    const ids = {}; for (const p of [A, B, C]) ids[await p.evaluate(() => window.e2e.room.playerId)] = p;
    const players = [A, B, C];
    const chips0 = chips(await roomOf(A));
    const pageOf = id => ids[id];
    // Waits for a new revision on every client; returns each client's motions recorded since `marks`.
    const marksOf = async () => Object.fromEntries(await Promise.all(all.map(async p => [p.__user, await nowOf(p)])));
    const settle = async (rev, ms = 900) => { await until(async () => { for (const p of all) { const h = await handOf(p); if (!h || h.revision <= rev) return false; } return true; }); await sleep(ms); };
    const collect = async marks => Object.fromEntries(await Promise.all(all.map(async p => [p.__user, await motionsSince(p, marks[p.__user])])));
    const summary = ms => ms.map(m => m.kind).sort().join(',');
    const durations = [];
    // 8-2 R2 helpers. UX-M1: the pot-collect play() call vs this hand's first visible payout chip (same page clock).
    const r2Of = (p, id) => p.evaluate(id => window.__r2[id] ?? null, id);
    const potSync = async (p, since, ms, handId) => {
      const pot = (await plays(p)).filter(x => x.t >= since && x.name === 'pot-collect');
      const aw = ms.filter(x => x.kind === 'award' && x.firstVisible !== null), first = aw.length ? Math.min(...aw.map(x => x.firstVisible)) : null;
      return { user: p.__user, pots: pot.length, potAt: pot[0]?.t, firstChip: first, diff: pot.length && first !== null ? +(pot[0].t - first).toFixed(1) : null };
    };
    const SYNC = 50;
    // UX-R2: at each splash change, how far the opacity falls from the last frame of the old one (an empty frame = 0).
    const splashDrops = p => p.evaluate(() => { const s = window.__splash, out = [];
      for (let i = 1; i < s.length; i++) { const [t, op, id] = s[i]; if (!id) continue;
        if (s[i - 1][2] && s[i - 1][2] !== id) out.push({ t, drop: +(s[i - 1][1] - op).toFixed(3) });
        // An empty frame between two splashes is a blink only while the old one was still visible (not after it ended).
        else if (!s[i - 1][2] && i > 1 && s[i - 2][2] && s[i - 2][2] !== id && s[i - 2][1] > 0.05 && t - s[i - 2][0] < 50) out.push({ t, drop: s[i - 2][1], gap: true }); }
      return out; });
    const pillsOf = async (id, pages = all) => Promise.all(pages.map(async p => ({ user: p.__user, ...(await r2Of(p, id)) })));
    const record = (label, byUser) => { for (const [u, ms] of Object.entries(byUser)) for (const m of ms) durations.push({ label, user: u, kind: m.kind, begin: m.begin, ms: +measured(m).toFixed(1), span: +span(m).toFixed(1), hit: m.hit, start: m.start, end: m.end, samples: m.samples, life: m.removed && +(m.removed - m.added).toFixed(1), pills: m.hit === false ? m.pills : undefined,
      // Longest frame gap inside the motion (render stall) and when it happened, from the motion start.
      ...(() => { const t = (m.series ?? []).map(x => x[0]); let g = 0, at = null; for (let i = 1; i < t.length; i++) if (t[i] - t[i - 1] > g) { g = t[i] - t[i - 1]; at = +(t[i - 1] - m.begin).toFixed(1); } return { maxFrame: +g.toFixed(1), stallAt: at }; })() }); };

    // ── H1: blinds → raise / call / street-ending call → checks (no collect) → bet, fold, fold (refund + award). ──
    env.players = 3;
    let marks = await marksOf();
    await A.getByRole('button', { name: '홀덤 시작' }).click();
    await until(async () => (await handOf(A))?.street === 'preflop');
    await sleep(900);
    let got = await collect(marks); record('blinds', got);
    check('blinds: SB and BB chips move from the seat to their bets on every client (players + spectator)', all.every(p => summary(got[p.__user]) === 'bet,bet'), Object.fromEntries(all.map(p => [p.__user, summary(got[p.__user])])));
    const step = async (kind, label) => {
      const h = await handOf(A); const page = pageOf(h.actorId); const m = await marksOf();
      await act(page, kind); await settle(h.revision); const g = await collect(m); record(label, g); return g;
    };
    got = await step('raise', 'raise');
    check('raise: one bet chip motion (the added chips) on every client', all.every(p => summary(got[p.__user]) === 'bet'), Object.fromEntries(all.map(p => [p.__user, summary(got[p.__user])])));
    // Input is never blocked: the next player acts while the raise chips are still in the air.
    {
      const h = await handOf(A); const page = pageOf(h.actorId); const m = await marksOf();
      await act(page, 'call');
      await until(async () => (await handOf(A)).revision > h.revision);
      const h2 = await handOf(A); const page2 = pageOf(h2.actorId);
      const flying = await page2.evaluate(() => document.querySelectorAll('[data-testid="chip-flight"]').length);
      const layer = await page2.evaluate(() => { const el = document.querySelector('[data-testid="table-motion"]'); return el ? getComputedStyle(el).pointerEvents : 'none-absent'; });
      // R1 AN82-02: SB called, BB still to act → the call stays at the SB's spot; nothing goes to the pot.
      await sleep(400);
      { const g = await collect(m); check('R1 AN82-02 partial call (one player still to act): bet motions only, no collection, on every client',
          all.every(p => !g[p.__user].some(x => x.kind === 'collect') && g[p.__user].some(x => x.kind === 'bet')), Object.fromEntries(all.map(p => [p.__user, summary(g[p.__user])]))); }
      const t0 = Date.now();
      await act(page2, 'call'); // BB calls: the street-ending call (same snapshot as the flop)
      await settle(h2.revision);
      check('input during motion: the next action is accepted while chips fly (layer pointer-events none)', (flying > 0 || layer === 'none-absent') && /none/.test(layer), { flying, layer, ms: Date.now() - t0 });
      const g = await collect(m); record('call+streetEnd', g);
      // m covers: SB call (bet) + BB street-ending call (bet) + 3 collects.
      check('street-ending call + flop in one snapshot: the call moves, then all three bets are collected to the pot', all.every(p => summary(got = g[p.__user]) === 'bet,bet,collect,collect,collect'), Object.fromEntries(all.map(p => [p.__user, summary(g[p.__user])])));
      const flop = await Promise.all(all.map(async p => {
        const b = (await p.evaluate(() => window.__board)).filter(x => x.faces === 3).at(-1);
        const firstCollect = g[p.__user].filter(x => x.kind === 'collect').map(x => x.added).sort((a, b) => a - b)[0];
        return { user: p.__user, gap: b && firstCollect ? +(firstCollect - b.t).toFixed(1) : null };
      }));
      check('card reveal is not delayed: the flop faces and the collect motion start in the same frames', flop.every(x => x.gap !== null && Math.abs(x.gap) <= 50), flop);
      // R1 AN82-02: the street-ending call lands first, then every bet goes to the pot together.
      const order = all.map(p => { const ms = g[p.__user], lastBet = Math.max(...ms.filter(x => x.kind === 'bet').map(x => x.begin)), cs = ms.filter(x => x.kind === 'collect').map(x => x.begin);
        return { user: p.__user, afterCall: +(Math.min(...cs) - lastBet).toFixed(1), together: +(Math.max(...cs) - Math.min(...cs)).toFixed(1) }; });
      check('R1 AN82-02 last call + next street in one snapshot: collection starts when the call has landed (≥ 120 ms after it), all bets together', order.every(o => o.afterCall >= MS.bet - 2 && o.together <= 2), order);
    }
    // Flop: three checks → turn. No chips moved, so no collect motion.
    { const m = await marksOf(); for (let i = 0; i < 3; i++) { const h = await handOf(A); await act(pageOf(h.actorId), 'check'); await settle(h.revision, 250); } await sleep(700);
      const g = await collect(m); check('checks and a street change with no bets: no chip motion', all.every(p => g[p.__user].filter(x => /^(bet|collect|award|refund)$/.test(x.kind)).length === 0), Object.fromEntries(all.map(p => [p.__user, summary(g[p.__user])]))); }
    // Turn: bet, fold, fold → the bettor wins without a call; the unmatched bet is returned from its spot.
    { const m = await marksOf(); const soundsAt = Object.fromEntries(await Promise.all(players.map(async p => [p.__user, await nowOf(p)])));
      const h = await handOf(A); const bettor = h.actorId; await pageOf(bettor).evaluate(() => window.e2e.room.act('raise', window.e2e.room.room.holdem.legal.minRaiseTo)); await settle(h.revision, 300);
      for (let i = 0; i < 2; i++) { const x = await handOf(A); await act(pageOf(x.actorId), 'fold'); await settle(x.revision, 250); }
      await until(async () => (await handOf(A)).street === 'complete'); await sleep(900);
      const g = await collect(m); record('foldWin', g);
      const done = await handOf(A);
      check('fold win: bet, then the unmatched bet goes back to the bettor (refund, from its bet) and the pot to the winner (award)',
        all.every(p => summary(g[p.__user]) === 'award,bet,refund'), Object.fromEntries(all.map(p => [p.__user, summary(g[p.__user])])));
      { const t = await Promise.all(all.map(async p => { const ms = g[p.__user], done0 = await p.evaluate(id => window.__complete[id], done.id);
          const award = ms.find(x => x.kind === 'award'), refund = ms.find(x => x.kind === 'refund');
          return { user: p.__user, awardAfterSettle: award && +(award.begin - done0).toFixed(1), refundAfterSettle: refund && +(refund.begin - done0).toFixed(1) }; }));
        check('R1 AN82-01 fold win: no board / showdown wait — refund and pot go as soon as the hand ends (< 100 ms)', t.every(x => x.awardAfterSettle !== undefined && x.awardAfterSettle < 100 && x.refundAfterSettle < 100), t); }
      check('fold win uses the server settlement: one pot, the bettor the only winner, refund to the bettor', done.pots.length === 1 && done.pots[0].winnerIds.join() === bettor && done.refunds.some(r => r.playerId === bettor), { pots: done.pots, refunds: done.refunds });
      await sleep(2200); // the result lane plays pot-collect, then victory, in order
      const snd = await Promise.all(players.map(async p => { const s = (await plays(p)).filter(x => x.t >= soundsAt[p.__user]); return { user: p.__user, potCollect: s.filter(x => x.name === 'pot-collect').length, win: s.filter(x => x.name === 'win').length, me: await p.evaluate(() => window.e2e.room.playerId) }; }));
      check('sounds: one pot-collect per client and one victory only for the winner (nothing added by the motion)', snd.every(s => s.potCollect === 1 && s.win === (s.me === bettor ? 1 : 0)), snd);
      check('chips conserved after H1', chips(await roomOf(A)) === chips0, { before: chips0, after: chips(await roomOf(A)) });
      { const sync = await Promise.all(all.map(p => potSync(p, m[p.__user], g[p.__user], done.id)));
        check('R2 UX-M1 fold win: the pot sound is called with the first payout chip frame (|Δ| ≤ 50 ms, same page clock), once per client', sync.every(x => x.pots === 1 && x.diff !== null && Math.abs(x.diff) <= SYNC), sync); }
      { const r = await pillsOf(done.id);
        check('R2 UX-M2 fold win: no bet pill on any seat (own or others) once the hand is settled; while betting every bet has its pill', r.every(x => x.pillsAfter === 0 && x.pillsMissing === 0 && x.betting > 0), r.map(x => [x.user, x.pillsAfter, x.pillsMissing, x.betting])); }
    }
    // Resources: once the motions ended, no motion element is left in any page.
    await sleep(1200);
    { const left = await Promise.all(all.map(p => p.evaluate(() => document.querySelectorAll('[data-testid="chip-flight"],[data-testid="allin-splash"],[data-testid^="panel-flash-"],[data-testid="table-motion"]').length)));
      check('cleanup: no motion element remains after the motions end', left.every(n => n === 0), left); }

    // ── Rebuys between hands: B asks 500 (approved), C asks 300 (refused), A (host) adds 1000. ──
    const idOf = async p => p.evaluate(() => window.e2e.room.playerId);
    const [aId, bId, cId] = await Promise.all([A, B, C].map(idOf));
    const rebuyMarks = await marksOf();
    await B.evaluate(() => window.e2e.room.requestRebuy(500));
    await C.evaluate(() => window.e2e.room.requestRebuy(300));
    await until(async () => (await roomOf(A)).rebuyRequests.length === 2);
    const reqs = (await roomOf(A)).rebuyRequests;
    await A.evaluate(id => window.e2e.room.resolveRebuyRequest(id, true), reqs.find(r => r.playerId === bId).id);
    await A.evaluate(id => window.e2e.room.resolveRebuyRequest(id, false), reqs.find(r => r.playerId === cId).id);
    await A.evaluate(() => window.e2e.room.requestRebuy(1000));
    await until(async () => { const r = await roomOf(A); return r.players.find(p => p.id === bId).paidIn === 1500 && r.players.find(p => p.id === aId).paidIn === 2000; });
    await sleep(500);
    { const g = await collect(rebuyMarks);
      check('rebuy: nothing while the settled hand is still on screen (its seats show that hand\'s stacks)', all.every(p => g[p.__user].filter(x => x.kind === 'panel-flash-rebuy').length === 0)); }
    // H2 starts by itself (next-hand timer): the new stacks are drawn → the two approved rebuys light up once.
    env.players = 3;
    const h1 = (await handOf(A)).id;
    await until(async () => (await handOf(A)).id !== h1, 15_000);
    await sleep(700);
    { const g = await collect(rebuyMarks); record('rebuy', g);
      const counts = Object.fromEntries(all.map(p => [p.__user, g[p.__user].filter(x => x.kind === 'panel-flash-rebuy').length]));
      check('rebuy: the approved grants (B and the host) light up once when the next hand shows the new stacks; the refused one never', Object.values(counts).every(n => n === 2), counts);
      check('chips conserved after the rebuys (+1500 granted, refused 300 not added)', chips(await roomOf(A)) === chips0 + 1500, { expected: chips0 + 1500, got: chips(await roomOf(A)) }); }

    // ── H2 (stacks 2000 / 1500 / ~1000): everyone all-in → splash + seat light per all-in → runout → side pots, split, refund. ──
    await D.emulateMedia({ reducedMotion: 'reduce' }); // D (spectator) now has Reduce Motion on
    await sleep(300);
    const h2Start = await marksOf();
    const soundsAt = Object.fromEntries(await Promise.all(players.map(async p => [p.__user, await nowOf(p)])));
    let allIns = 0;
    for (let i = 0; i < 3; i++) {
      const h = await handOf(A); if (!h.actorId || h.runout) break;
      const legal = await pageOf(h.actorId).evaluate(() => window.e2e.room.room.holdem.legal);
      const kind = legal.canAllIn && legal.maxRaiseTo > Math.max(...(await handOf(A)).players.map(p => p.roundBet)) ? 'allIn' : 'call';
      const m = await marksOf();
      await pageOf(h.actorId).evaluate(k => window.e2e.room.act(k), kind);
      await settle(h.revision, 650); allIns++;
    }
    await until(async () => (await handOf(A)).street === 'complete', 20_000); await sleep(1200);
    const h2 = await handOf(A);
    { const g = await collect(h2Start); record('allIn', g);
      const allInPlayers = h2.players.filter(p => p.totalBet > 0 && (p.stack - (h2.payouts.find(x => x.playerId === p.id)?.amount ?? 0) - h2.refunds.filter(r => r.playerId === p.id).reduce((s, r) => s + r.amount, 0)) === 0).length;
      const motionUsers = [A, B, C];
      const splashes = Object.fromEntries(motionUsers.map(p => [p.__user, g[p.__user].filter(x => x.kind === 'allin-splash').length]));
      const lights = Object.fromEntries(motionUsers.map(p => [p.__user, g[p.__user].filter(x => x.kind === 'panel-flash-allIn').length]));
      check('all-in: a splash and the all-in seat light for every all-in (own and others) on every client', Object.values(splashes).every(n => n === allInPlayers) && Object.values(lights).every(n => n === allInPlayers), { allInPlayers, splashes, lights });
      const awards = motionUsers.map(p => g[p.__user].filter(x => x.kind === 'award').length);
      const pairs = h2.pots.reduce((s, pot) => s + pot.winnerIds.length, 0);
      check('settlement motion follows the server: one award motion per (pot, winner) pair, a refund motion per server refund', awards.every(n => n === pairs)
        && motionUsers.every(p => g[p.__user].filter(x => x.kind === 'refund').length === h2.refunds.length), { pots: h2.pots, refunds: h2.refunds, awards, refunds: motionUsers.map(p => g[p.__user].filter(x => x.kind === 'refund').length) });
      { const a = await awardAmounts(motionUsers, h2); check('R3 C82-F02 split / side pots: each award motion carries the winner\'s paid share of its pot (pots[].awards); per player = payouts; total = pots', a.ok, a.detail); }
      check('side pots / split: several pots, all split between their eligible winners (royal board), payouts = server', h2.pots.length >= 2 && h2.pots.every(p => p.winnerIds.length >= 2), { pots: h2.pots, payouts: h2.payouts.map(p => [p.playerId.slice(-2), p.amount]) });
      check('Reduce Motion (spectator D): no chip motion, splash or light at all', g.D.length === 0, summary(g.D));
      // R1 AN82-01: all-in runout with the river squeeze → river published → settlement (runout 700 ms later).
      const timing = await Promise.all(motionUsers.map(async p => {
        const award = Math.min(...g[p.__user].filter(x => x.kind === 'award').map(x => x.begin));
        const river = (await p.evaluate(() => window.__board)).filter(x => x.faces === 5).map(x => x.t).find(t => t >= h2Start[p.__user]);
        const settled = await p.evaluate(id => window.__complete[id], h2.id), winner = await p.evaluate(id => window.__winner[id], h2.id);
        return { user: p.__user, afterRiverFace: +(award - river).toFixed(1), afterSettle: +(award - settled).toFixed(1), afterWinner: +(award - winner).toFixed(1) };
      }));
      check('R1 AN82-01 all-in runout + squeeze: payout only after the river card is fully on screen (360 ms) and the WINNER look + hold (400 ms)',
        timing.every(x => x.afterRiverFace >= 360 + HOLD - 20 && x.afterSettle >= HOLD - FRAME && x.afterWinner >= HOLD - FRAME), timing);
      const peaks = await Promise.all(motionUsers.map(async p => ({ user: p.__user, splash: await p.evaluate(() => window.__maxSplash), lights: await p.evaluate(() => window.__maxLights) })));
      check('R1 AN82-03 consecutive all-ins: one ALL IN splash at a time (the newest replaces it); several seats lit at once, each for its own all-in', peaks.every(x => x.splash === 1 && x.lights >= 2), peaks);
      const snd = await Promise.all(players.map(async p => { const s = (await plays(p)).filter(x => x.t >= soundsAt[p.__user]); return { user: p.__user, allIn: s.filter(x => x.name === 'allin-user').length, potCollect: s.filter(x => x.name === 'pot-collect').length }; }));
      check('sounds: one allIn sound per all-in action (no duplicate from the splash), one pot-collect per client', snd.every(s => s.allIn === allInPlayers && s.potCollect === 1), { allInPlayers, snd });
      check('chips conserved after H2', chips(await roomOf(A)) === chips0 + 1500);
      { const sync = await Promise.all(motionUsers.map(p => potSync(p, h2Start[p.__user], g[p.__user], h2.id)));
        check('R2 UX-M1 all-in runout + squeeze, split / side pots: the pot sound is called with the first payout chip frame (|Δ| ≤ 50 ms), once', sync.every(x => x.pots === 1 && x.diff !== null && Math.abs(x.diff) <= SYNC), sync);
        // Reduce Motion: no chips; the sound comes at the logical payout moment (river shown 360 ms + hold 400 ms).
        // Here the river is on screen well before the settlement (squeeze, then the runout step): the moment is settlement + 400.
        const dPot = (await plays(D)).filter(x => x.t >= h2Start.D && x.name === 'pot-collect'), dDone = await D.evaluate(id => window.__complete[id], h2.id);
        const dGap = dPot.length && dDone ? +(dPot[0].t - dDone).toFixed(1) : null;
        check('R2 UX-M1 Reduce Motion (D, no chips drawn): one pot sound at the logical payout moment (settlement + 400 ms hold, −30 / +50, as the players\' chips)', dPot.length === 1 && dGap !== null && dGap >= HOLD - FRAME && dGap <= HOLD + SYNC, { pots: dPot.length, afterSettle: dGap }); }
      { const r = await pillsOf(h2.id);
        check('R2 UX-M2 all-in runout: no bet pill after the settlement (players, spectator, Reduce Motion)', r.every(x => x.pillsAfter === 0), r.map(x => [x.user, x.pillsAfter, x.pillsMissing])); }
      { const b = await pillsOf(h2.id, motionUsers);
        check('R2 UX82-01 every all-in light is drawn under its panel\'s status row (ALL-IN pill on top), on every client', b.every(x => x.badge.ok > 0 && x.badge.bad === 0), b.map(x => [x.user, x.badge])); }
      { const d = await Promise.all(motionUsers.map(async p => ({ user: p.__user, drops: await splashDrops(p) })));
        check('R2 UX-R2 consecutive all-ins: a replacing splash carries on from the shown opacity (no drop > 0.1, no empty frame)', d.every(x => x.drops.every(y => y.drop <= 0.1 && !y.gap)), d); }
    }
    await D.emulateMedia({ reducedMotion: 'no-preference' });

    // ── H3: background (B hidden) and reload (C) mid-hand → nothing from the missed snapshots plays afterwards. ──
    const h2id = h2.id; await until(async () => (await handOf(A)).id !== h2id, 15_000); await sleep(600);
    {
      await B.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
      const h = await handOf(A); await pageOf(h.actorId).evaluate(() => window.e2e.room.act('call')); await settle(h.revision, 300);
      const back = await nowOf(B);
      await B.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });
      await sleep(700);
      const missed = (await motionsSince(B, back)).filter(x => !/^panel-flash-rebuy$/.test(x.kind));
      check('background return: the action made while hidden does not play afterwards', missed.length === 0, summary(missed));
      await C.reload(); await C.waitForFunction(() => !!window.e2e && window.e2e.room.status === 'connected' && !!window.e2e.room.room?.holdem);
      await sleep(800);
      const reloaded = await C.evaluate(() => window.__motion.length);
      check('reload / reconnect: the restored table plays no past motion', reloaded === 0, reloaded);
      const x = await handOf(A); const mB = await nowOf(B), mC = await nowOf(C);
      const legal = await pageOf(x.actorId).evaluate(() => window.e2e.room.room.holdem.legal);
      await pageOf(x.actorId).evaluate(k => window.e2e.room.act(k), legal.canCheck ? 'check' : 'call'); await settle(x.revision, 700);
      const afterB = await motionsSince(B, mB), afterC = await motionsSince(C, mC);
      check('after a restore, the next new action plays normally (no backlog, nothing doubled)', afterB.length === afterC.length && afterB.length <= 4, { B: summary(afterB), C: summary(afterC) });
      // R1 AN82-01: play this hand out with checks / calls to a normal showdown on the river.
      const m3 = await marksOf(); let hidB = false, riverBet = false;
      for (let i = 0; i < 20; i++) {
        const y = await handOf(A); if (y.street === 'complete') break; if (!y.actorId) { await sleep(100); continue; }
        // R2: B goes to the background on the river and misses the settlement.
        if (y.street === 'river' && !hidB) { hidB = true; await B.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); }); }
        const legal = await pageOf(y.actorId).evaluate(() => window.e2e.room.room.holdem.legal);
        // R2 (UX-M2): a river bet and calls, so the settled hand still carries this street's bets.
        if (y.street === 'river' && legal.canCheck && !riverBet) { riverBet = true; await pageOf(y.actorId).evaluate(to => window.e2e.room.act('raise', to), legal.minRaiseTo); await settle(y.revision, 120); continue; }
        await pageOf(y.actorId).evaluate(k => window.e2e.room.act(k), legal.canCheck ? 'check' : 'call'); await settle(y.revision, 120);
      }
      await until(async () => (await handOf(A)).street === 'complete'); await sleep(1500);
      const h3 = await handOf(A); const g3 = await collect(m3); record('showdown', g3);
      // B was in the background for the settlement (R2 check above): measured on the others.
      const sd = await Promise.all([A, C, D].map(async p => { const ms = g3[p.__user], award = Math.min(...ms.filter(x => x.kind === 'award').map(x => x.begin));
        const settled = await p.evaluate(id => window.__complete[id], h3.id), winner = await p.evaluate(id => window.__winner[id], h3.id);
        return { user: p.__user, awards: ms.filter(x => x.kind === 'award').length, afterSettle: +(award - settled).toFixed(1), afterWinner: +(award - winner).toFixed(1), rounds: h3.pots.length }; }));
      { const back = await nowOf(B);
        await B.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });
        await sleep(1500);
        const late = (await plays(B)).filter(x => x.t >= back && /pot-collect|win/.test(x.name));
        check('R2 UX-M1 background across the settlement (B): no pot / victory sound after returning', hidB && late.length === 0, late.map(x => x.name));
        const sync = await Promise.all([A, C, D].map(p => potSync(p, m3[p.__user], g3[p.__user], h3.id)));
        check('R2 UX-M1 river showdown: the pot sound is called with the first payout chip frame (|Δ| ≤ 50 ms), once', sync.every(x => x.pots === 1 && x.diff !== null && Math.abs(x.diff) <= SYNC), sync);
        const r = await pillsOf(h3.id, [A, C, D]);
        check('R2 UX-M2 river bet + calls → showdown (street bets left on the settled hand): no bet pill after the settlement', riverBet && h3.players.some(p => p.roundBet > 0) && r.every(x => x.pillsAfter === 0), { riverBet, roundBetsLeft: h3.players.map(p => p.roundBet), pills: r.map(x => [x.user, x.pillsAfter]) });
        // Reconnect at the settled state (C reloads before the next hand): no pill, no result sound, no motion.
        if ((await handOf(A)).id === h3.id) {
          await C.reload(); await C.waitForFunction(() => !!window.e2e && window.e2e.room.status === 'connected' && !!window.e2e.room.room?.holdem);
          await sleep(900);
          const rc = { hand: await C.evaluate(() => window.e2e.room.room.holdem.street), pillsAfter: (await r2Of(C, h3.id))?.pillsAfter, sounds: (await plays(C)).filter(x => /pot-collect|win/.test(x.name)).length, motion: await C.evaluate(() => window.__motion.length) };
          check('R2 UX-M2 · UX-M1 reload at the settled state: no bet pill, no pot / victory sound, no motion', rc.hand !== 'complete' || (rc.pillsAfter === 0 && rc.sounds === 0 && rc.motion === 0), rc);
        } }
      check('R1 AN82-01 river showdown: WINNER first, payout ≥ 400 ms after it and after the settlement; one award per (pot, winner)',
        sd.every(x => x.awards === h3.pots.reduce((n, pot) => n + pot.winnerIds.length, 0) && x.afterSettle >= HOLD - FRAME && x.afterWinner >= HOLD - FRAME), sd);
    }

    // ── H4 (R2 UX-M2, the UX review's repro): raise preflop, two folds → the blinds stay as street bets on the settled hand. ──
    { const prev = (await handOf(A)).id;
      await until(async () => { const x = await handOf(A); return x.id !== prev && x.street === 'preflop' && !!x.actorId; }, 15_000);
      const x = await handOf(A), mF = await marksOf();
      await pageOf(x.actorId).evaluate(() => window.e2e.room.act('raise', window.e2e.room.room.holdem.legal.minRaiseTo)); await settle(x.revision, 200);
      for (let i = 0; i < 2; i++) { const y = await handOf(A); if (y.street === 'complete' || !y.actorId) break; await act(pageOf(y.actorId), 'fold'); await settle(y.revision, 200); }
      await until(async () => (await handOf(A)).street === 'complete'); await sleep(1500);
      const done = await handOf(A), gF = await collect(mF), r = await pillsOf(done.id);
      check('R2 UX-M2 preflop fold win (review repro): the blinds left as street bets on the settled hand draw no pill on any client (own or others)',
        done.players.some(p => p.roundBet > 0) && r.every(x => x.pillsAfter === 0 && x.pillsMissing === 0), { roundBetsLeft: done.players.map(p => p.roundBet), pills: r.map(x => [x.user, x.pillsAfter, x.pillsMissing]) });
      const sync = await Promise.all(all.map(p => potSync(p, mF[p.__user], gF[p.__user], done.id)));
      check('R2 UX-M1 preflop fold win: the pot sound is called with the first payout chip frame (|Δ| ≤ 50 ms), once', sync.every(x => x.pots === 1 && x.diff !== null && Math.abs(x.diff) <= SYNC), sync);
      check('chips conserved after H4', chips(await roomOf(A)) === chips0 + 1500); }

    // ── Durations, end points and screenshots. ──
    const byKind = {};
    // Excluded from the strict lengths, checked below: a splash cut short by a newer all-in (by design), and the first
    // hand's blinds, whose last frame waits for the table's first paint (the table mounts in the same frame).
    const replaced = d => d.kind === 'allin-splash' && durations.some(o => o !== d && o.kind === 'allin-splash' && o.user === d.user && o.begin > d.begin && o.begin < d.begin + MS[d.kind]);
    const strict = d => d.label !== 'blinds' && !replaced(d);
    for (const d of durations.filter(strict)) (byKind[d.kind] ??= []).push(d.ms);
    const stats = Object.fromEntries(Object.entries(byKind).map(([k, v]) => { const s = [...v].sort((a, b) => a - b); return [k, { n: s.length, min: s[0], p50: s[Math.floor(s.length / 2)], max: s.at(-1), target: MS[k] }]; }));
    check('measured lengths match the plan (R1: bet 120 · collect 150 · award/refund 220 · all-in 1,000 · rebuy 250): start → last visible frame, every sample within −45 / +20 ms',
      Object.entries(stats).every(([k, s]) => s.n > 0 && s.min >= MS[k] - TOL && s.max <= MS[k] + 20), stats);
    // A street-ending bet flies to a pill that vanished in the same snapshot: it must end where its collect starts.
    // A bet whose last frames were dropped (render stall while the table mounts) must still be on its way to a pill:
    // a pill centre on the line start → end, ahead of the last frame seen.
    { const b = durations.filter(d => d.label === 'blinds'), r = durations.filter(replaced);
      check('first-hand blinds: the chips move in ≤ 160 ms; the last frame may wait for the table\'s first paint (≤ +120 ms, headless)', b.length > 0 && b.every(d => d.span <= 160 && d.ms <= MS.bet + 120), b.map(d => [d.user, d.ms, d.span]));
      check('R1 AN82-03 a splash replaced by a newer all-in ends early (one at a time)', r.every(d => d.ms < MS['allin-splash']), r.map(d => [d.user, d.ms])); }
    const near = (a, b) => a && b && Math.hypot(a.x - b.x, a.y - b.y) <= 12;
    const onWay = d => (d.pills ?? []).some(([l, t, w, h]) => { const c = { x: l + w / 2, y: t + h / 2 }, v = { x: d.end.x - d.start.x, y: d.end.y - d.start.y }, n = Math.hypot(v.x, v.y);
      if (n < 4) return false; const u = { x: v.x / n, y: v.y / n }, w2 = { x: c.x - d.end.x, y: c.y - d.end.y }; return w2.x * u.x + w2.y * u.y >= 0 && Math.abs(w2.x * u.y - w2.y * u.x) <= 8; });
    const misses = durations.filter(d => d.hit === false && !(d.kind === 'bet' && (durations.some(c => c.kind === 'collect' && c.user === d.user && c.label === d.label && near(c.start, d.end)) || onWay(d))));
    check('every chip ends where it belongs (bet → its pill, collect → POT, award/refund → a player panel)', misses.length === 0, misses.slice(0, 5));
    { const all1 = (await Promise.all([A, B, C, D].map(p => p.evaluate(() => window.__motion)))).flat().filter(x => x.kind === 'bet' && x.own !== undefined);
      check('R1 AN82-02 every bet chip that reaches a pill reaches its own player\'s pill (the pill shows that player\'s street bet)', all1.length > 0 && all1.every(x => x.own), { checked: all1.length, wrong: all1.filter(x => !x.own).slice(0, 3) }); }
    fs.writeFileSync(path.join(out, 'durations.json'), JSON.stringify({ stats, durations }, null, 1));

    // Screenshots mid-motion: a new hand's all-in on PC (A) and on 320 px (C).
    { const h = await handOf(A); const hid = h.id; await until(async () => (await handOf(A)).id !== hid || (await handOf(A)).street !== 'complete', 12_000).catch(() => {});
      await until(async () => { const x = await handOf(A); return x.street !== 'complete' && x.actorId; }, 12_000);
      const x = await handOf(A); const mS = await marksOf();
      await pageOf(x.actorId).evaluate(() => window.e2e.room.act('allIn'));
      await Promise.all([A, C].map(p => p.waitForSelector('[data-testid="allin-splash"]', { timeout: 4000 })));
      await sleep(350); // hold phase (150 … 800 ms)
      await A.screenshot({ path: path.join(out, 'pc-1280-allin.png') }); await C.screenshot({ path: path.join(out, 'mobile-320-allin.png') });
      const r = await handOf(A); const y = r.actorId && pageOf(r.actorId);
      if (y) { await y.evaluate(() => window.e2e.room.act('call')); await C.waitForSelector('[data-testid="chip-flight"]', { timeout: 4000 }).catch(() => {}); await sleep(60); await C.screenshot({ path: path.join(out, 'mobile-320-chips.png') }); await A.screenshot({ path: path.join(out, 'pc-1280-chips.png') }); }
      // R1 AN82-02: the rest fold → all-in runout. A shove bigger than the call: its uncalled part goes back to the shover
      // when the runout collects (the server's confirmed return), never into the pot, and is not returned again at the end.
      for (let i = 0; i < 4; i++) { const z = await handOf(A); if (z.street === 'complete' || !z.actorId || z.runout) break; await pageOf(z.actorId).evaluate(() => window.e2e.room.act('fold')); await settle(z.revision, 200); }
      await until(async () => (await handOf(A)).street === 'complete', 20_000); await sleep(800);
      const done = await handOf(A), gS = await collect(mS);
      const ret = await Promise.all(all.map(async p => { const ms = gS[p.__user], settled = await p.evaluate(id => window.__complete[id], done.id);
        const refunds = ms.filter(m => m.kind === 'refund'), firstCollect = Math.min(...ms.filter(m => m.kind === 'collect').map(m => m.begin));
        return { user: p.__user, refunds: refunds.length, beforeSettle: refunds.map(r => +(settled - r.begin).toFixed(0)), withCollect: refunds.map(r => +(r.begin - firstCollect).toFixed(0)) }; }));
      check('R1 AN82-02 oversized all-in: the uncalled part returns with the runout collection (before the settlement), once', done.refunds.length === 1
        && ret.every(r => r.refunds === 1 && r.beforeSettle[0] > 500 && Math.abs(r.withCollect[0]) <= 2), { serverRefunds: done.refunds, ret });
      { const sync = await Promise.all(all.map(async p => { const x = await potSync(p, mS[p.__user], gS[p.__user], done.id), refund = gS[p.__user].find(m => m.kind === 'refund');
          return { ...x, afterRefund: refund && x.potAt !== undefined ? +(x.potAt - refund.begin).toFixed(0) : null }; }));
        check('R2 UX-M1 oversized all-in: the refund plays no pot sound; one pot sound with the payout chips (|Δ| ≤ 50 ms)', sync.every(x => x.pots === 1 && Math.abs(x.diff) <= SYNC && x.afterRefund > 500), sync); }
    }

    // ── 10 seats (320 px viewer): blinds + an all-in on a full table. ──
    {
      const shared = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome', args: ['--autoplay-policy=no-user-gesture-required'] });
      browsers.push(shared);
      const T = [];
      const host = await open('E', { width: 320, height: 640 }, shared); T.push(host);
      for (const u of ['F', 'G', 'H', 'I', 'J']) T.push(await open(u, { width: 360, height: 640 }, shared));
      await host.evaluate(() => window.e2e.enter({ type: 'create', nickname: '테스터E', game: 'holdem', maxPlayers: 10 }));
      const code10 = await until(() => host.evaluate(() => window.e2e.room.room?.code));
      for (const p of T.slice(1)) await join(p, code10);
      // A, B, C, D leave their room and join this one too (10 players).
      for (const p of [A, B, C, D]) { await p.evaluate(() => window.e2e.room.leave()); await until(() => p.evaluate(() => !window.e2e.room.room)); await join(p, code10); T.push(p); }
      for (let i = 0; i < T.length; i++) { await sit(T[i], i + 1); if (i === 0) await until(async () => (await seatOf(host)) === 0); }
      await approveAll(host);
      await until(async () => (await roomOf(host)).players.filter(p => p.seat !== null && p.seat !== undefined).length === 10, 20_000);
      env.players = 10;
      const m10 = await nowOf(host);
      await host.getByRole('button', { name: '홀덤 시작' }).click();
      await until(async () => (await handOf(host))?.street === 'preflop');
      await sleep(900);
      const blinds = (await motionsSince(host, m10)).map(x => x.kind);
      check('10 seats · 320 px: the blinds move on a full table', blinds.filter(k => k === 'bet').length === 2, blinds);
      const h = await handOf(host); const ids10 = {}; for (const p of T) ids10[await idOf(p)] = p;
      const chips10 = chips(await roomOf(host)), m10h = Object.fromEntries(await Promise.all(T.map(async p => [p.__user, await nowOf(p)])));
      await ids10[h.actorId].evaluate(() => window.e2e.room.act('allIn'));
      await host.waitForSelector('[data-testid="allin-splash"]', { timeout: 4000 }); await sleep(350);
      await host.screenshot({ path: path.join(out, 'mobile-320-10seats-allin.png') });
      // 8-2 R2: the nine others go all-in one after another (10 consecutive all-ins), then the runout and the settlement.
      let shoves = 1, shot = false;
      for (let i = 0; i < 12; i++) {
        const z = await handOf(host); if (z.street === 'complete' || !z.actorId || z.runout) break;
        await ids10[z.actorId].evaluate(() => window.e2e.room.act('allIn')); shoves++;
        await until(async () => (await handOf(host)).revision > z.revision);
      }
      // UX-R3: the last splash and the equity line together (320 px host, 390 B, PC A).
      await Promise.all([host, B, A].map(p => p.waitForSelector('[data-testid="all-in-equity"]', { timeout: 4000 }).catch(() => {})));
      for (const [p, name] of [[host, 'mobile-320-10seats-equity.png'], [B, 'mobile-390-10seats-equity.png'], [A, 'pc-1280-10seats-equity.png']])
        if (await p.$('[data-testid="allin-splash"]')) { await p.screenshot({ path: path.join(out, name) }); shot = true; }
      await until(async () => (await handOf(host)).street === 'complete', 30_000); await sleep(1800);
      const h10 = await handOf(host), g10 = Object.fromEntries(await Promise.all(T.map(async p => [p.__user, await motionsSince(p, m10h[p.__user])])));
      const hits = (await host.evaluate(() => window.__motion)).filter(x => x.hit === false);
      check('10 seats · 320 px: every chip ended at its pill / pot / panel', hits.length === 0, hits.slice(0, 3));
      check('R2 10 seats: ten consecutive all-ins played to the settlement; chips conserved; one award motion per (pot, winner)',
        shoves === 10 && chips(await roomOf(host)) === chips10 && [host, A, B].every(p => g10[p.__user].filter(x => x.kind === 'award').length === h10.pots.reduce((n, pot) => n + pot.winnerIds.length, 0)),
        { shoves, chips10, after: chips(await roomOf(host)), pots: h10.pots.map(p => [p.amount, p.winnerIds.length]) });
      { const a = await awardAmounts([host, A, B], h10); check('R3 C82-F02 10 seats: each award motion carries the paid share; per player = payouts; total = pots', a.ok, a.detail); }
      const viewers = [host, B, A];
      { const d = await Promise.all(viewers.map(async p => ({ user: p.__user, w: p.viewportSize().width, drops: (await splashDrops(p)).filter(x => x.t >= m10h[p.__user]) })));
        check('R2 UX-R2 ten consecutive all-ins (320 · 390 · PC): one splash, no drop > 0.1, no empty frame between all-ins', d.every(x => x.drops.length >= 5 && x.drops.every(y => y.drop <= 0.1 && !y.gap)), d.map(x => ({ user: x.user, w: x.w, n: x.drops.length, worst: Math.max(...x.drops.map(y => y.drop)), gaps: x.drops.filter(y => y.gap).length }))); }
      { const r = await Promise.all(viewers.map(async p => ({ user: p.__user, w: p.viewportSize().width, ...(await r2Of(p, h10.id)) })));
        const K = ['panels', 'status', 'pot', 'pills', 'buttons', 'board'], px = v => Math.round(v ?? 0);
        const cov = r.map(x => ({ user: x.user, w: x.w, hits: x.hits, withEquity: x.withEquity ?? 0, plate: x.cover?.plate, eqBox: x.cover?.eqBox, equity: { now: px(x.cover?.equity), before: px(x.old_equity) },
          // While the line is shown (the only time the capsule moves): now vs the pre-R2 spot; \`any\`: every splash frame.
          ...Object.fromEntries(K.map(k => [k, { now: px(x['eq_' + k]), before: px(x['old_' + k]), any: px(x['max_' + k]) }])) }));
        check('R2 UX-R3 ALL IN with the equity line (320 · 390 · PC, 10 seats): the capsule never covers the line', shot && r.every(x => (x.withEquity ?? 0) > 0 && x.cover?.equity === 0), cov);
        // Cards, panels, POT and buttons (the approved list): no new overlap vs the pre-R2 spot on the same frames. Bet pills
        // above the board are reported (\`pills\`): in a runout they fill the band the capsule can move to.
        check('R2 UX-R3 no new overlap: POT, board cards, action buttons clear; panels / status pills covered no more than at the pre-R2 position (px², same frames)',
          cov.every(x => !x.pot.now && !x.board.now && !x.buttons.now && ['panels', 'status'].every(k => x[k].now <= x[k].before)), cov);
        check('R2 UX82-01 10 seats: every all-in light under its status row', r.every(x => x.badge.ok > 0 && x.badge.bad === 0), r.map(x => [x.user, x.badge]));
        check('R2 UX-M2 10 seats: no bet pill after the settlement; every bet had its pill while betting', r.every(x => x.pillsAfter === 0 && x.pillsMissing === 0), r.map(x => [x.user, x.pillsAfter, x.pillsMissing])); }
      { const sync = await Promise.all(viewers.map(p => potSync(p, m10h[p.__user], g10[p.__user], h10.id)));
        check('R2 UX-M1 10 seats: the pot sound is called with the first payout chip frame (|Δ| ≤ 50 ms), once', sync.every(x => x.pots === 1 && x.diff !== null && Math.abs(x.diff) <= SYNC), sync); }
      fs.writeFileSync(path.join(out, 'r2-splash-series.json'), JSON.stringify(Object.fromEntries(await Promise.all(viewers.map(async p => [p.__user, (await p.evaluate(() => window.__splash)).filter(x => x[0] >= m10h[p.__user])]))), null, 0));
    }
    check('no page errors', logs.filter(l => l.text).length === 0, logs.slice(0, 5));
  } catch (e) {
    check('run completed', false, String(e.stack || e).slice(0, 600));
  } finally {
    for (const b of browsers) await b.close().catch(() => {});
    srv.close();
    const failed = results.filter(r => !r.ok).length;
    fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ passed: results.length - failed, failed, results, logs }, null, 1));
    console.log(`\n8-2 motion E2E: ${results.length - failed}/${results.length} passed`);
    process.exit(failed ? 1 : 0);
  }
})();

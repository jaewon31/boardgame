// 7-3-2 real-app check (LOCAL ONLY, headless Chrome). Reuses the 7-3-1 harness (docs/verification/7-3-1/scripts/
// app-auth-recovery.cjs: real web app bundle -> useRoom -> RoomClient -> WebSocket, local in-memory lobby, test tokens)
// unchanged, but writes into 7-3-2 results (the 7-3-1 evidence is never overwritten) and records how long the
// server took to notice the refused login with PRODUCTION timing (15 s validity, re-check ~9-10.5 s): within the
// validity the app's 5 s heartbeat no longer reaches the auth service, the server re-check does (D0).
// Usage (repo root): node docs/verification/7-3-2/scripts/app-auth-recheck.cjs
// Output: docs/verification/7-3-2/results/impl/chrome/app-auth-recheck.json (no tokens, ids or cards).
const fs = require('node:fs'), path = require('node:path');
const { bundle, startServer, state, until, pageToken, sleep } = require('../../7-3-1/scripts/app-auth-recovery.cjs');
const root = path.resolve(__dirname, '../../../..');
const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? path.join(root, '.qa-web/node_modules', 'playwright'));

(async () => {
  const outDir = path.join(root, 'docs/verification/7-3-2/results/impl/chrome');
  fs.mkdirSync(outDir, { recursive: true });
  const js = await bundle();
  const results = [], errors = [];
  for (const scenario of ['refresh_ok', 'refresh_fails']) {
    const srv = await startServer(js);
    const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome' });
    try {
      const open = async user => { const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
        page.on('pageerror', e => errors.push(`${scenario}/${user}: ${e.message.slice(0, 120)}`)); await page.goto(`${srv.origin}/?user=${user}`); return page; };
      const A = await open('A'), B = await open('B');
      await until(A, s => s.status === 'idle', 'A idle'); await until(B, s => s.status === 'idle', 'B idle');
      await A.evaluate(() => window.e2e.enter({ type: 'create', game: 'holdem', nickname: '방장' }));
      const a = await until(A, s => s.status === 'connected', 'A connected');
      const code = await A.evaluate(() => window.e2e.room.room.code);
      await B.evaluate(c => window.e2e.enter({ type: 'join', code: c, nickname: '민수' }), code);
      const before = (await until(A, s => s.players.length === 2 && s.players.every(p => p.connected), 'both in')).players.find(p => p.nickname === '민수');
      const bId = (await state(B)).playerId;
      // The server refuses B's current token from now on (as a 401 would). Nothing B sends reaches the auth service
      // within the validity; the server's own re-check meets the refusal.
      const refusedAt = Date.now();
      srv.refuse(await pageToken(B));
      if (scenario === 'refresh_ok') { const next = srv.issue('B'); await B.evaluate(t => { window.__friendsTableE2E.nextToken = t; window.__friendsTableE2E.refreshDelayMs = 1500; }, next); }
      else await B.evaluate(() => { window.__friendsTableE2E.refreshFails = true; window.__friendsTableE2E.refreshDelayMs = 1500; });
      const away = (await until(A, s => s.players.find(p => p.nickname === '민수')?.connected === false, 'A sees B offline')).players.find(p => p.nickname === '민수');
      const noticedMs = Date.now() - refusedAt;
      let b, ui;
      if (scenario === 'refresh_ok') {
        b = await until(B, s => s.status === 'connected' && s.refreshCalls === 1, 'B back');
        await until(A, s => s.players.find(p => p.nickname === '민수')?.connected === true, 'A sees B back');
      } else {
        b = await until(B, s => s.status === 'error', 'B stops');
        await sleep(1500);
        b = await state(B);
        ui = await B.getByText('로그인이 만료됐어요. 다시 로그인해 주세요.').count();
      }
      const seenAfter = (await state(A)).players.find(p => p.nickname === '민수');
      const r = { scenario, noticedMs, before: { seat: before.seat, stack: before.stack }, whileRefused: { seat: away.seat, held: away.held, connected: away.connected },
        client: { status: b.status, samePlayer: b.playerId === bId, refreshCalls: b.refreshCalls, error: b.error, errorShownOnScreen: ui ?? null },
        othersSee: { seat: seenAfter.seat, stack: seenAfter.stack, connected: seenAfter.connected, held: seenAfter.held }, hostStillConnected: a.status === 'connected' };
      const ok = noticedMs <= 15_000 && (scenario === 'refresh_ok'
        ? r.client.samePlayer && r.client.refreshCalls === 1 && r.othersSee.seat === before.seat && r.othersSee.stack === before.stack && r.othersSee.connected && r.whileRefused.held
        : r.client.status === 'error' && r.client.refreshCalls === 1 && ui > 0 && !/다른 기기/.test(r.client.error ?? '') && r.othersSee.seat === before.seat && r.othersSee.held);
      await B.screenshot({ path: path.join(outDir, `${scenario}.png`) });
      results.push({ ...r, ok });
      console.log(scenario, ok ? 'PASS' : 'FAIL', JSON.stringify(r));
    } finally { await browser.close(); srv.close(); }
  }
  fs.writeFileSync(path.join(outDir, 'app-auth-recheck.json'), JSON.stringify({ generatedBy: 'app-auth-recheck.cjs (7-3-1 harness reused)', note: 'local headless Chrome, test tokens only, production auth timing', pageErrors: errors, results }, null, 2) + '\n');
  if (errors.length) console.log('page errors:', errors);
  process.exitCode = results.every(r => r.ok) && !errors.length ? 0 : 1;
})().catch(e => { console.error(e); process.exitCode = 1; });

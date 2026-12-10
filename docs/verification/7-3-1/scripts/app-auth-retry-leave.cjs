// 7-3-1 FT-BUG-033 R1 P1-02 (Codex 1st review) in the real App bundle, LOCAL ONLY, headless Chrome: while the login
// refresh of a 4004 recovery is pending (4 s), the user taps the Lobby "연결 재시도" button or the Game "나가기" button.
// Same fixture and isolation as app-auth-recovery.cjs (Codex's probe used the same steps). Expected:
//  - retry: the pending recovery is reused (one refresh) and the guest is back in its seat; never stuck in reconnecting.
//  - leave: existing rule (notice "서버에 연결한 뒤 방 나가기를 다시 눌러 주세요…", nothing sent), the recovery completes,
//    the guest is still a member; tapping leave again is confirmed by the server.
// Usage (repo root): node docs/verification/7-3-1/scripts/app-auth-retry-leave.cjs
// Output: docs/verification/7-3-1/results/<run folder, default after-r1>/app-retry-leave.json + screenshots (no tokens, ids or cards).
const fs = require('node:fs'), path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? path.resolve(__dirname, '../../../../.qa-web/node_modules/playwright'));
const { bundle, startServer, state, until, pageToken, sleep } = require('./app-auth-recovery.cjs');
const root = path.resolve(__dirname, '../../../..'), outDir = path.join(root, 'docs/verification/7-3-1/results', process.argv[2] ?? 'after-r1'); // R2: run folder as argument (runs are never overwritten)

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const js = await bundle(), results = [], errors = [];
  for (const scenario of ['retry_button', 'leave_button']) {
    const srv = await startServer(js);
    const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome' });
    try {
      const open = async user => { const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
        page.on('pageerror', e => errors.push(`${scenario}/${user}: ${e.message.slice(0, 120)}`)); await page.goto(`${srv.origin}/?user=${user}`); return page; };
      const A = await open('A'), B = await open('B');
      await until(A, s => s.status === 'idle', 'A idle'); await until(B, s => s.status === 'idle', 'B idle');
      await A.evaluate(() => window.e2e.enter({ type: 'create', game: 'holdem', nickname: '방장' }));
      await until(A, s => s.status === 'connected', 'A connected');
      const code = await A.evaluate(() => window.e2e.room.room.code);
      await B.evaluate(c => window.e2e.enter({ type: 'join', code: c, nickname: '민수' }), code);
      await until(A, s => s.players.length === 2 && s.players.every(p => p.connected), 'both in');
      if (scenario === 'leave_button') {
        await A.evaluate(() => window.e2e.room.startHand());
        await A.waitForSelector('[data-testid="game-leave"]'); await B.waitForSelector('[data-testid="game-leave"]');
      }
      const before = (await state(A)).players.find(p => p.nickname === '민수'), bId = (await state(B)).playerId;
      const next = srv.issue('B');
      await B.evaluate(t => { window.__friendsTableE2E.nextToken = t; window.__friendsTableE2E.refreshDelayMs = 4000; }, next);
      srv.refuse(await pageToken(B));
      await until(B, s => s.status === 'reconnecting' && s.refreshCalls === 1, 'refresh pending');
      const tappedAt = Date.now();
      if (scenario === 'retry_button') await B.getByText('연결 재시도', { exact: true }).click();
      else await B.getByTestId('game-leave').click();
      const afterTap = await state(B);
      const back = await until(B, s => s.status === 'connected', 'B back', 15_000);
      const recoveredMs = Date.now() - tappedAt;
      await until(A, s => s.players.find(p => p.nickname === '민수')?.connected === true, 'A sees B back');
      await B.screenshot({ path: path.join(outDir, `${scenario}.png`) });
      await sleep(1500);
      const settled = await state(B), seen = (await state(A)).players.find(p => p.nickname === '민수');
      const r = { scenario, afterTap: { status: afterTap.status, error: afterTap.error }, recoveredWithinMs: recoveredMs,
        after: { status: settled.status, samePlayer: back.playerId === bId, refreshCalls: settled.refreshCalls, error: settled.error },
        othersSee: { member: !!seen, seat: seen?.seat, stack: seen?.stack, connected: seen?.connected } };
      let ok = r.after.status === 'connected' && r.after.samePlayer && r.after.refreshCalls === 1 && r.othersSee.member && r.othersSee.seat === before.seat && r.othersSee.connected;
      if (scenario === 'leave_button') {
        ok &&= r.afterTap.error === '서버에 연결한 뒤 방 나가기를 다시 눌러 주세요. 참여 상태는 유지됩니다.';
        // Leave again, now connected: the server confirms it (the existing leave path).
        await B.getByTestId('game-leave').click();
        const left = await until(B, s => s.status === 'idle' && s.players.length === 0, 'B left', 10_000);
        await until(A, s => !s.players.some(p => p.nickname === '민수'), 'A sees B gone', 10_000).catch(() => {});
        r.secondLeave = { status: left.status, othersStillList: (await state(A)).players.some(p => p.nickname === '민수') };
      }
      results.push({ ...r, ok });
      console.log(scenario, ok ? 'PASS' : 'FAIL', JSON.stringify(r));
    } finally { await browser.close(); srv.close(); }
  }
  fs.writeFileSync(path.join(outDir, 'app-retry-leave.json'), JSON.stringify({ generatedBy: 'app-auth-retry-leave.cjs', note: 'local headless Chrome, test tokens only', pageErrors: errors, results }, null, 2) + '\n');
  if (errors.length) console.log('page errors:', errors);
  process.exitCode = results.every(r => r.ok) && !errors.length ? 0 : 1;
})().catch(e => { console.error(e); process.exitCode = 1; });

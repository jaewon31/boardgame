// FT-FEAT-009 isolated loopback browser E2E: off-turn FOLD/CALL reservations (server-owned) and the
// BET/RAISE panel (presets, vertical gauge drag, direct input in BB, Enter to submit).
// Reuses the seat E2E bundler and in-memory server (127.0.0.1, per-run test tokens, no remote services).
const { bundle, startServer, state, until, sit, inMenu } = require('./test-seat-e2e.cjs');
const fs = require('node:fs'), path = require('node:path');
const root = path.resolve(__dirname, '..'), out = path.join(root, '.qa-web/betting-e2e');
const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? path.join(root, '.qa-web/node_modules', 'playwright'));
const USERS = ['A', 'B', 'C'], NAMES = { A: '방장', B: '민수', C: '지현' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const hand = page => page.evaluate(() => { const r = window.e2e.room.room, h = r?.holdem; return h && { id: h.id, street: h.street, revision: h.revision, actor: h.players.find(p => p.id === h.actorId)?.nickname ?? null,
  bets: Object.fromEntries(h.players.map(p => [p.nickname, p.totalBet])), round: Object.fromEntries(h.players.map(p => [p.nickname, p.roundBet])), folded: Object.fromEntries(h.players.map(p => [p.nickname, p.folded])),
  pot: h.pot, preAction: r.preAction ?? null, stacks: r.players.reduce((s, p) => s + p.stack, 0) + (h.street === 'complete' ? 0 : h.pot) }; });
const handUntil = async (page, predicate, what, ms = 8000) => { const end = Date.now() + ms; for (;;) { const h = await hand(page); if (h && predicate(h)) return h; if (Date.now() > end) throw new Error('timeout: ' + what + ' ' + JSON.stringify(h)); await sleep(40); } };

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const js = await bundle();
  const srv = await startServer(js, undefined, { turnMs: 60000, nextHandMs: 60000 });
  const browsers = [], pages = {}, logs = { console: [], pageErrors: [] }, hosts = new Set(), checks = [], shots = [];
  const check = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); if (!ok) throw new Error('check failed: ' + name + ' ' + JSON.stringify(detail ?? '')); };
  const shot = async (user, name, caption) => { const file = `${String(shots.length + 1).padStart(2, '0')}-${name}.png`; await pages[user].screenshot({ path: path.join(out, file) }); shots.push({ file, user, caption }); };
  try {
    const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome' });
    browsers.push(browser);
    for (const user of USERS) {
      const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'ko-KR', hasTouch: false })).newPage();
      page.on('console', m => { if (m.type() === 'error') logs.console.push({ user, text: m.text().slice(0, 300), url: m.location()?.url ? new URL(m.location().url).pathname : undefined }); });
      page.on('pageerror', e => logs.pageErrors.push({ user, text: String(e.message).slice(0, 300) }));
      page.on('request', req => { const u = new URL(req.url()); if (u.protocol !== 'data:' && u.protocol !== 'blob:') hosts.add(u.host); });
      page.on('websocket', ws => hosts.add(new URL(ws.url()).host));
      await page.goto(`${srv.origin}/?user=${user}`);
      await page.waitForFunction(() => !!window.e2e);
      pages[user] = page;
    }
    const { A, B, C } = pages;
    await A.evaluate(n => window.e2e.enter({ type: 'create', nickname: n, game: 'holdem' }), NAMES.A);
    const a = await until(A, s => !!s.code, 'room');
    for (const u of ['B', 'C']) { await pages[u].evaluate(([c, n]) => window.e2e.enter({ type: 'join', code: c, nickname: n }), [a.code, NAMES[u]]); await until(pages[u], s => !!s.code, 'join'); }
    await sit(A, 1);
    for (const [u, seat] of [['B', 2], ['C', 3]]) {
      await sit(pages[u], seat);
      await until(A, s => s.requests.length === 1, 'request');
      await inMenu(A, () => A.getByRole('button', { name: '승인', exact: true }).click());
      await until(pages[u], s => s.seats[NAMES[u]] === seat - 1, 'seated');
    }
    await A.getByRole('button', { name: '홀덤 시작' }).click();
    let h = await handUntil(A, x => x.street === 'preflop', 'hand');
    const total = h.stacks;
    check('preflop: the dealer (host) acts first, the others are off turn', h.actor === NAMES.A, h);
    check('action bar always shown: off-turn players get reservation buttons', await B.getByTestId('web-game-preactions').isVisible() && await C.getByTestId('web-game-preactions').isVisible());
    check('raise is not reservable off turn', await C.getByRole('button', { name: '레이즈 (내 차례에만)' }).isDisabled());

    // 1. Reservations. 7-5 PLAY-02 (policy change, 2026-12-13): the BB (C) owes nothing preflop, so its middle button now
    //    reserves a CHECK only (no auto call). The unconditional-call checks below moved to the SB (B, owes 10) unchanged:
    //    highlighted + first-use notice (5 s, FT-UI-018); tap again cancels; fold and call replace each other.
    await C.getByRole('button', { name: '체크 예약', exact: true }).click();
    await handUntil(C, x => x.preAction?.checkOnly === true, 'C check reserved');
    check('BB with nothing to call: check reservation only (no call reservation, no auto-call notice)', await C.getByRole('button', { name: '체크 예약 취소' }).isVisible()
      && await C.getByRole('button', { name: '콜 예약', exact: true }).count() === 0 && await C.getByTestId('pre-action-notice').count() === 0);
    await shot('C', 'check-reserved', '7-5 PLAY-02: 낼 칩이 없을 때 체크 예약(체크만, 무조건 콜 안내 없음)');
    await B.getByRole('button', { name: '콜 예약', exact: true }).click();
    await handUntil(B, x => x.preAction?.action === 'call' && !x.preAction.checkOnly, 'B call reserved');
    // 6-4-4: the reserved gem draws a static champagne ring inside the same 52 px box (was a CSS border).
    const ring = await B.getByRole('button', { name: '콜 예약 취소' }).evaluate(n => {
      const marker = n.querySelector('[data-testid="gem-reserved"]');
      if (!marker) return null;
      const style = getComputedStyle(marker);
      return { width: style.borderTopWidth, color: style.borderTopColor };
    });
    check('call reservation highlighted (label + champagne ring)', ring?.width === '1px' && ring.color === 'rgb(220, 195, 143)', ring);
    check('unconditional call notice shown the first time, approved wording', (await B.getByTestId('pre-action-notice').textContent()) === '상대가 레이즈해도 자동으로 콜합니다.');
    await shot('B', 'call-reserved', '내 차례가 아닐 때 콜 예약: 버튼 강조 + 최초 1회 무조건 콜 안내(5초)');
    await sleep(3000);
    check('notice still shown at 3 s', await B.getByTestId('pre-action-notice').count() === 1);
    await sleep(2400);
    check('notice disappears by itself after 5 s', await B.getByTestId('pre-action-notice').count() === 0);
    await B.getByRole('button', { name: '콜 예약 취소' }).click();
    await handUntil(B, x => x.preAction === null, 'B cancelled');
    // Second reservation on the same device: no warning again; the reserved look stays.
    await B.getByRole('button', { name: '콜 예약', exact: true }).click();
    await handUntil(B, x => x.preAction?.action === 'call', 'B call reserved again');
    check('no repeated call notice on this device', await B.getByTestId('pre-action-notice').count() === 0);
    check('stored on the device only', await B.evaluate(() => localStorage.getItem('friends-table.settings.v1.table-call-notice')) === '1'
      && await C.evaluate(() => localStorage.getItem('friends-table.settings.v1.table-call-notice')) === null);
    await B.getByRole('button', { name: '폴드 예약', exact: true }).click();
    await handUntil(B, x => x.preAction?.action === 'fold', 'B fold');
    await B.getByRole('button', { name: '콜 예약', exact: true }).click();
    await handUntil(B, x => x.preAction?.action === 'call', 'B switched to call');
    check('fold and call are exclusive (call replaced fold)', await B.getByRole('button', { name: '폴드 예약 취소' }).count() === 0 && await B.getByRole('button', { name: '콜 예약 취소' }).count() === 1);
    await B.getByRole('button', { name: '폴드 예약', exact: true }).click();
    await handUntil(B, x => x.preAction?.action === 'fold', 'B back to fold');
    // 2. Reload keeps the server-side reservation (C's check reservation).
    await C.reload(); await C.waitForFunction(() => !!window.e2e);
    await handUntil(C, x => x.preAction?.checkOnly === true, 'C reservation after reload');
    check('reservation survives a reload', await C.getByRole('button', { name: '체크 예약 취소' }).isVisible());

    // 3. Host raises in BB mode: presets, gauge and typing all in BB; Enter only closes the keyboard (6-4-3 A) and the
    //    bar's third button submits integer chips.
    await A.getByRole('button', { name: '칩과 BB 표시 전환' }).click();
    await A.getByRole('button', { name: '레이즈 금액 선택' }).click();
    const panel = A.getByTestId('raise-panel');
    await panel.waitFor(); await sleep(500);
    const ptext = await panel.innerText();
    check('presets named 2×/3×/4× with BB amounts', /2×\s*2 BB/.test(ptext) && /3×\s*3 BB/.test(ptext) && /4×\s*4 BB/.test(ptext), ptext);
    // Limits live on the stand-alone gauge's max/min pills (outside the sheet).
    const limits = [await A.getByTestId('raise-gauge-max').innerText(), await A.getByTestId('raise-gauge-min').innerText()];
    check('limits in BB', limits[0] === '50 BB' && limits[1] === '2 BB', limits);
    const input = A.getByLabel('레이즈 총 금액');
    check('input in BB', await input.inputValue() === '2');
    const box = await A.getByTestId('raise-gauge').boundingBox();
    const rev0 = (await hand(A)).revision;
    await A.mouse.move(box.x + box.width / 2, box.y + box.height - 2);
    await A.mouse.down();
    await A.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 8 });
    await A.mouse.move(box.x + box.width / 2, box.y + 2, { steps: 8 });
    await A.mouse.up();
    const dragged = await input.inputValue();
    check('dragging the gauge to the top selects the maximum (50 BB)', dragged === '50', dragged);
    check('the submit button shows the same amount', await A.getByRole('button', { name: '레이즈 50 BB 확정' }).isVisible());
    check('dragging does not submit', (await hand(A)).revision === rev0);
    await shot('A', 'raise-panel-bb', 'BB 모드 레이즈 패널: 프리셋·세로 게이지·입력·제출 버튼 모두 BB');
    await input.fill('3');
    check('typed BB amount shown with its chip equivalent', /60칩/.test(await panel.innerText()));
    await input.press('Enter'); await sleep(400);
    check('Enter sends nothing (keyboard close only)', (await hand(A)).revision === rev0 && await panel.isVisible());
    await A.getByRole('button', { name: '레이즈 3 BB 확정' }).click();
    h = await handUntil(A, x => x.round[NAMES.A] === 60 || x.street !== 'preflop', 'A raise to 60');
    // 4. Reservations on their turns. 7-5 PLAY-02: B's fold runs; the raise cancels C's check reservation, so C gets a normal
    //    turn and calls by hand (before 7-5 the BB's "call" reservation called the raise by itself).
    h = await handUntil(A, x => x.actor === NAMES.C && x.folded[NAMES.B], 'B folded, C to act');
    check('B fold reservation ran', h.folded[NAMES.B] === true, h);
    check('the raise cancelled the check reservation: no auto call, C still at 20', (await hand(C)).preAction === null && h.round[NAMES.C] === 20 && !h.folded[NAMES.C], h);
    const callNow = C.getByRole('button', { name: /^콜/ }).first();
    check('C gets the normal buttons on its turn', await callNow.isVisible() && !(await callNow.isDisabled()));
    await callNow.click();
    h = await handUntil(A, x => x.street === 'flop', 'flop after reservations');
    check('host raised to 3 BB = 60 chips (street total)', h.bets[NAMES.A] === 60, h);
    check('C called the raise by hand (20 → 60)', h.bets[NAMES.C] === 60 && !h.folded[NAMES.C], h);
    check('reservations removed after running', (await hand(B)).preAction === null && (await hand(C)).preAction === null);
    check('a folded player has its actions disabled', await B.getByRole('button', { name: /^(콜|체크) 예약$/ }).isDisabled());

    // 5. Flop, nobody has bet: BET with pot presets (chip mode).
    h = await handUntil(C, x => x.actor === NAMES.C, 'C to act on the flop');
    await C.getByRole('button', { name: '베팅 금액 선택' }).click();
    const cp = C.getByTestId('raise-panel'); await cp.waitFor(); await sleep(400);
    const ctext = await cp.innerText();
    check('pot presets when nobody has bet', /1\/3 팟/.test(ctext) && /1\/2 팟/.test(ctext) && /팟\s*130/.test(ctext), ctext);
    await cp.getByText('팟', { exact: true }).click();
    check('preset amount = submit amount', await C.getByRole('button', { name: '베팅 130 확정' }).isVisible());
    await C.getByRole('button', { name: '베팅 130 확정' }).click();
    h = await handUntil(A, x => x.round[NAMES.C] === 130, 'C bet 130');
    check('chips conserved', h.stacks === total, { total, now: h.stacks });

    // Device-local unit preference survives JS reload, leaving/rejoining, and a different room.
    const toggle=A.getByRole('button',{name:'칩과 BB 표시 전환'});
    check('BB saved locally',await A.evaluate(()=>localStorage.getItem('friends-table.settings.v1.table-betting-unit'))==='bb');
    await A.reload();await handUntil(A,x=>!!x.id,'reload restored hand');
    await A.waitForFunction(()=>document.querySelector('[aria-label="칩과 BB 표시 전환"]')?.textContent.includes('BB'));
    check('BB restored after reload',/BB/.test(await toggle.innerText()));
    await A.evaluate(()=>window.e2e.room.leave());await until(A,s=>!s.code,'leave');
    await A.evaluate(([code,nickname])=>window.e2e.enter({type:'join',code,nickname}),[a.code,NAMES.A]);
    await handUntil(A,x=>!!x.id,'rejoin');check('BB restored after room re-entry',/BB/.test(await toggle.innerText()));
    await A.evaluate(()=>window.e2e.room.leave());await until(A,s=>!s.code,'leave again');
    await A.evaluate(nickname=>window.e2e.enter({type:'create',nickname,game:'holdem'}),NAMES.A);
    const newRoom=await until(A,s=>!!s.code&&s.code!==a.code,'different room');await sit(A,1);
    await B.evaluate(()=>window.e2e.room.leave());await until(B,s=>!s.code,'B leaves old room');
    await B.evaluate(([code,nickname])=>window.e2e.enter({type:'join',code,nickname}),[newRoom.code,NAMES.B]);await until(B,s=>s.code===newRoom.code,'B joins new room');
    await sit(B,2);await until(A,s=>s.requests.length===1,'seat request new room');await inMenu(A,()=>A.getByRole('button',{name:'승인',exact:true}).click());
    await until(B,s=>s.seats[NAMES.B]===1,'B approved');await A.getByRole('button',{name:'홀덤 시작'}).click();await handUntil(A,x=>!!x.id,'new room hand');
    check('BB restored in different room',/BB/.test(await toggle.innerText()));
    await toggle.click();await A.waitForFunction(()=>localStorage.getItem('friends-table.settings.v1.table-betting-unit')==='chips');
    await A.reload();await handUntil(A,x=>!!x.id,'chips reload');
    check('chips preference also persists',/칩/.test(await toggle.innerText()));
    const errors = logs.console.filter(c => c.url !== '/favicon.ico');
    check('no page or console errors', !logs.pageErrors.length && !errors.length, { pageErrors: logs.pageErrors, errors });
    check('only the local server was contacted', [...hosts].every(x => x === new URL(srv.origin).host), [...hosts]);
    fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ checks, shots, browser: browser.version(), finishedAt: new Date().toISOString() }, null, 1));
    console.log(JSON.stringify({ checks: checks.map(c => `${c.ok ? 'PASS' : 'FAIL'} ${c.name}`), shots: shots.map(s => s.file) }, null, 1));
    console.log('BETTING E2E PASSED ' + checks.length);
  } catch (error) {
    fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ checks, shots, error: String(error), logs }, null, 1));
    console.error('BETTING E2E FAILED:', error.message, JSON.stringify({ checks: checks.map(c => c.name), logs }).slice(0, 2000));
    process.exitCode = 1;
  } finally {
    for (const b of browsers) await b.close().catch(() => {});
    srv.close();
  }
})();

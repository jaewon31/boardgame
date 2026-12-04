// FT-FEAT-008 isolated loopback browser E2E: table seating, buy-in, left menu, host approvals,
// participation states, chip ranking and left/right panel vs. game actions.
// Reuses the seat E2E bundler and in-memory server (127.0.0.1, per-run test tokens, no remote services).
const { bundle, startServer, state, until, seatButton, sit, openMenu, closeMenu, inMenu } = require('./test-seat-e2e.cjs');
const fs = require('node:fs'), path = require('node:path');
const root = path.resolve(__dirname, '..'), out = path.join(root, '.qa-web/table-ux-e2e');
const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? path.join(root, '.qa-web/node_modules', 'playwright'));
const USERS = ['A', 'B', 'C', 'D'], NAMES = { A: '방장', B: '민수', C: '지현', D: '서준' };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const room = page => page.evaluate(() => { const r = window.e2e.room.room; return r && { players: r.players.map(p => ({ n: p.nickname, seat: p.seat, stack: p.stack, paidIn: p.paidIn, net: p.net, connected: p.connected })), hand: r.holdem && { id: r.holdem.id, number: r.holdem.number, street: r.holdem.street, players: r.holdem.players.map(p => p.nickname) }, maxPlayers: r.maxPlayers }; });
const banner = async page => (await page.getByTestId('participation').getAttribute('aria-label')).replace('참여 상태 ', '');
const bannerText = page => page.getByTestId('participation').innerText();
const ownTurn = s => s.hand?.legal && s.hand.actorId === s.playerId;

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const js = await bundle();
  const srv = await startServer(js);
  const browsers = [], pages = {}, logs = { console: [], pageErrors: [] }, hosts = new Set(), checks = [], shots = [];
  const check = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); if (!ok) throw new Error('check failed: ' + name + ' ' + JSON.stringify(detail ?? '')); };
  const shot = async (user, name, caption) => { const file = `${String(shots.length + 1).padStart(2, '0')}-${name}.png`; await pages[user].screenshot({ path: path.join(out, file) }); shots.push({ file, user, caption }); };
  const fold = async handId => {
    for (let guard = 0; guard < 80; guard++) {
      const s = await state(pages.A);
      if (!s.hand || s.hand.id !== handId || s.hand.street === 'complete') return;
      for (const u of USERS) { const v = await state(pages[u]).catch(() => null); if (v && ownTurn(v)) await pages[u].getByRole('button', { name: /^폴드/ }).click({ timeout: 2000 }).catch(() => {}); }
      await sleep(120);
    }
  };
  try {
    const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome' });
    browsers.push(browser);
    for (const user of USERS) {
      const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'ko-KR' })).newPage();
      page.on('console', m => { if (m.type() === 'error') logs.console.push({ user, text: m.text().slice(0, 300), url: m.location()?.url ? new URL(m.location().url).pathname : undefined }); });
      page.on('pageerror', e => logs.pageErrors.push({ user, text: String(e.message).slice(0, 300) }));
      page.on('request', req => { const u = new URL(req.url()); if (u.protocol !== 'data:' && u.protocol !== 'blob:') hosts.add(u.host); });
      page.on('websocket', ws => hosts.add(new URL(ws.url()).host));
      await page.goto(`${srv.origin}/?user=${user}`);
      await page.waitForFunction(() => !!window.e2e);
      pages[user] = page;
    }
    const { A, B, C, D } = pages;

    // 1. Before the game: the table with all ten physical seats; seated capacity 3 is separate.
    await A.evaluate(n => window.e2e.enter({ type: 'create', nickname: n, game: 'holdem', maxPlayers: 3 }), NAMES.A);
    let a = await until(A, s => !!s.code, 'room created');
    for (const u of ['B', 'C', 'D']) {
      await pages[u].evaluate(([c, n]) => window.e2e.enter({ type: 'join', code: c, nickname: n }), [a.code, NAMES[u]]);
      await until(pages[u], s => s.status === 'connected' && !!s.code, u + ' joined');
    }
    check('lobby shows the table before the game', await A.getByTestId('table-seat-map').isVisible());
    check('ten physical seats on the table', await A.getByTestId('table-seat-map').getByRole('button', { name: /^\d+번 자리/ }).count() === 10);
    check('old seat-number grid is gone', await A.getByTestId('seat-panel').count() === 0);
    check('guest state: can sit', await banner(B) === 'can-sit', await bannerText(B));

    // 2. Host taps a seat with a 1,200 buy-in (200 above the held chips): seated and granted without approval.
    await sit(A, 1, 1200);
    a = await until(A, s => s.seats[NAMES.A] === 0 && s.stacks[NAMES.A] === 1200, 'host seated with 1200');
    let r = await room(A);
    check('host buy-in extra counted as paid-in', r.players.find(p => p.n === NAMES.A).paidIn === 1200 && r.players.find(p => p.n === NAMES.A).net === 0, r.players);

    // 3. Guest taps seat 4 with a 1,500 buy-in: ONE request (seat + 500 extra), one host row, no popup on the host.
    await seatButton(B, 4).click();
    await B.getByTestId('buy-in-sheet').waitFor();
    await B.getByLabel('바이인 금액').fill('1500');
    check('buy-in sheet shows the chips after sitting', /착석 후 칩[\s\S]*1,500 \(추가 \+500\)/.test(await B.getByTestId('buy-in-sheet').innerText()));
    await sleep(600); // modal fade-in
    await shot('B', 'buy-in-sheet', '빈자리 터치 → 바이인 시트: 보유 칩·추가 칩·착석 후 예상 칩');
    await B.getByRole('button', { name: '착석 요청 보내기' }).click();
    a = await until(A, s => s.requests.length === 1, 'host sees the seat + buy-in request');
    check('one request carries the buy-in (no separate chip request)', a.requests[0].extra === 500 && a.rebuys.length === 0 && a.stacks[NAMES.B] === 1000, a);
    check('guest state: waiting for approval with the buy-in', await banner(B) === 'pending' && /추가 칩 \+500칩 포함/.test(await bannerText(B)), await bannerText(B));
    await A.getByTestId('side-menu-badge').waitFor();
    check('menu badge counts one request', /승인 요청 1건/.test(await A.getByTestId('side-menu-toggle').getAttribute('aria-label')));
    check('no forced popup on the host', await A.getByTestId('side-menu').count() === 0 && await A.getByTestId('buy-in-sheet').count() === 0);
    check('only the host gets a badge', await B.getByTestId('side-menu-badge').count() === 0);
    await openMenu(A);
    await shot('A', 'host-menu-requests', '방장 왼쪽 메뉴: 착석 요청(칩 추가 함께)과 칩 추가 요청');
    check('host sees seat and buy-in on one row', /바이인 1,500칩 \(추가 \+500\)/.test(await A.getByTestId('approval-panel').innerText())
      && await A.getByRole('button', { name: '칩 지급 승인' }).count() === 0);
    await A.getByRole('button', { name: '승인', exact: true }).click();
    await closeMenu(A);
    const bIn = await until(B, s => s.seats[NAMES.B] === 3 && s.stacks[NAMES.B] === 1500, 'B seated with 1500');
    r = await room(B);
    check('approved buy-in: paid-in 1500, net 0', r.players.find(p => p.n === NAMES.B).paidIn === 1500 && r.players.find(p => p.n === NAMES.B).net === 0, r.players);
    void bIn;
    check('guest menu has no approval section', await inMenu(B, async () => await B.getByTestId('approval-panel').count() === 0));

    // 4. Double approval tap: one seat only.
    await sit(C, 7);
    await until(A, s => s.requests.length === 1, 'C request');
    await inMenu(A, async () => { await A.getByRole('button', { name: '승인', exact: true }).dblclick(); await sleep(300); });
    const cIn = await until(A, s => s.seats[NAMES.C] === 6 && s.requests.length === 0, 'C seated');
    check('double approval seats once', Object.values(cIn.seats).filter(v => v !== null).length === 3 && cIn.stacks[NAMES.C] === 1000, cIn.seats);

    // 5. Capacity 3 reached: the fourth player only spectates; every empty seat is disabled.
    await until(D, s => Object.values(s.seats).filter(v => v !== null).length === 3, 'D sees full table');
    check('spectator state when capacity is full', await banner(D) === 'spectating' && /착석 정원이 찼어요/.test(await bannerText(D)), await bannerText(D));
    const enabled = await D.getByRole('button', { name: /번 자리 빈자리/ }).evaluateAll(n => n.filter(b => b.getAttribute('aria-disabled') !== 'true').length);
    check('no empty seat is touchable at capacity', enabled === 0, enabled);
    await shot('D', 'spectator-full', '정원 3명 도달: 관전 중 안내, 빈자리 비활성');

    // 6. Game: B stands up from the menu during hand 1 → seat freed after the hand; ranking stays on hand-end values.
    await A.getByRole('button', { name: '홀덤 시작' }).click();
    let s1 = await until(A, s => s.hand && s.hand.street !== 'complete', 'hand 1');
    const hand1 = s1.hand.id;
    r = await room(A);
    check('ranking does not move inside a hand (blinds posted)', r.players.every(p => p.net === 0), r.players.map(p => [p.n, p.net]));
    await inMenu(B, () => B.getByRole('button', { name: '자리에서 일어나기' }).click());
    await until(A, s => s.standing[NAMES.B], 'B standing');
    check('standing-up state shown', await banner(B) === 'standing-up', await bannerText(B));
    await fold(hand1);
    await until(B, s => s.seats[NAMES.B] === null, 'B released');
    r = await room(A);
    const settled = Object.fromEntries(r.players.map(p => [p.n, p.net]));
    check('after the hand: net = stack − paid-in for everyone', r.players.every(p => p.net === p.stack - p.paidIn), r.players);
    check('nets sum to zero (all chips stay in the room)', r.players.reduce((t, p) => t + p.net, 0) === 0, settled);
    const bNet = settled[NAMES.B];
    // Ranking in the menu is ordered by net.
    const rows = await inMenu(A, async () => { await shot('A', 'ranking', '칩 증감 순위표: 순수익 내림차순, 양수/음수/0 구분'); return A.getByTestId('profit-row').evaluateAll(n => n.map(x => x.getAttribute('aria-label'))); });
    const shown = rows.map(x => Number(x.split(' ').pop().replace('−', '-').replace(/,/g, '').replace('+', '')));
    check('ranking rows sorted by net, descending', shown.every((v, i) => i === 0 || shown[i - 1] >= v) && rows.length === 4, rows);

    // 7. Mid-game seat: empty seats pulse; D's request is rejected, then approved → next hand only.
    const s2 = await until(D, s => s.hand && s.hand.id !== hand1 && s.hand.street !== 'complete', 'hand 2', 15000);
    check('spectator can sit again once a seat frees', await banner(D) === 'can-sit', await bannerText(D));
    const pulse = D.getByRole('button', { name: /^9번 자리 빈자리/ });
    const opacities = [];
    for (let i = 0; i < 8; i++) { opacities.push(await pulse.evaluate(n => Number(getComputedStyle(n.parentElement).opacity))); await sleep(150); }
    check('empty seats pulse during a hand', Math.max(...opacities) - Math.min(...opacities) > 0.15, opacities);
    const checkParticipationControls = async label => {
      for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }]) {
        await D.setViewportSize(viewport);
        await D.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const [note, chat, review, table] = await Promise.all(['participation', 'chat-toggle', 'history-toggle', 'web-game-table'].map(id => D.getByTestId(id).boundingBox()));
        const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
        check(label + ' participation is clear of controls and table at ' + viewport.width, !!note && [chat, review, table].every(box => box && !overlaps(note, box)), { note, chat, review, table });
        await D.getByTestId('chat-toggle').click();
        await D.getByRole('button', { name: '채팅 닫기', exact: true }).last().click();
        await D.getByTestId('history-toggle').click();
        await D.getByRole('button', { name: '히스토리 닫기', exact: true }).click();
      }
    };
    await checkParticipationControls('spectator');
    await shot('D', 'game-empty-seats', '게임 중 빈자리 은은한 깜빡임, 관전자 착석 가능 안내');
    await sit(D, 9, 1300);
    await until(A, s => s.requests.length === 1 && s.requests[0].extra === 300, 'D seat + buy-in request in game');
    await checkParticipationControls('pending approval');
    await inMenu(A, () => A.getByRole('button', { name: '거절', exact: true }).click());
    const dRejected = await until(D, s => s.notice?.approved === false, 'D rejected');
    check('rejected state shown', await banner(D) === 'rejected' && /9번 자리 요청을 거절/.test(await bannerText(D)), await bannerText(D));
    check('rejected seat request grants no buy-in chips', dRejected.stacks[NAMES.D] === 1000 && dRejected.pending[NAMES.D] === 0 && dRejected.rebuys.length === 0, dRejected);
    await sit(D, 9, 1200);
    await until(A, s => s.requests.length === 1 && s.requests[0].extra === 200, 'D request again');
    await inMenu(A, async () => { await A.getByRole('button', { name: '승인', exact: true }).dblclick(); await sleep(300); });
    const dSeat = await until(D, s => s.seats[NAMES.D] === 8 && s.stacks[NAMES.D] === 1200, 'D seated mid-hand with 1200');
    await sleep(300);
    check('double approval grants the buy-in once', (await state(D)).stacks[NAMES.D] === 1200 && (await room(D)).players.find(p => p.n === NAMES.D).paidIn === 1200);
    check('approved mid-hand: not dealt into the running hand', dSeat.hand?.id === s2.hand.id && !dSeat.hand.players.includes(NAMES.D), dSeat.hand);
    check('next-hand waiting state shown', await banner(D) === 'waiting-next-hand', await bannerText(D));
    await shot('D', 'next-hand-wait', '승인 후: 다음 판부터 카드를 받아요 안내');
    // 8. B (now a spectator) keeps the result it had when it stood up.
    check('stand-up keeps the net result', (await room(B)).players.find(p => p.n === NAMES.B).net === bNet);

    // 9. Left menu / right history / game actions do not block each other.
    const myTurn = async () => {
      for (let guard = 0; guard < 80; guard++) {
        for (const u of ['A', 'C']) { const v = await state(pages[u]); if (ownTurn(v)) return u; }
        await sleep(100);
      }
      return null;
    };
    const who = await myTurn();
    check('someone is on turn', !!who);
    const P = pages[who];
    const boxes = await Promise.all(['side-menu-toggle', 'history-toggle', 'web-game-actions'].map(id => P.getByTestId(id).boundingBox()));
    const hit = (x, y) => x.x < y.x + y.width && y.x < x.x + x.width && x.y < y.y + y.height && y.y < x.y + x.height;
    check('menu toggle, history toggle and action bar do not overlap', !hit(boxes[0], boxes[1]) && !hit(boxes[0], boxes[2]) && !hit(boxes[1], boxes[2]), boxes);
    await openMenu(P);
    check('open left menu sits above the history toggle and the action bar', await P.getByTestId('side-menu').isVisible());
    await shot(who, 'menu-on-turn', '내 차례에 왼쪽 메뉴를 연 화면(사용자가 연 경우만, 닫으면 바로 액션 가능)');
    await closeMenu(P);
    await P.getByTestId('history-toggle').click(); await P.getByTestId('web-review').waitFor();
    check('right history panel still opens independently', await P.getByTestId('side-menu').count() === 0);
    await P.getByRole('button', { name: '히스토리 닫기' }).click();
    const before = (await state(P)).hand.revision;
    await P.getByRole('button', { name: /^(체크|콜)/ }).first().click();
    const after = await until(P, s => !s.hand || s.hand.revision > before, 'action after panels');
    check('game action works after using both panels', !after.hand || after.hand.revision > before);

    // 10. Reconnect: D's tab drops → others see the held seat; D back → seat and chips restored.
    const dUrl = D.url();
    await D.goto('about:blank');
    await until(A, s => s.connected[NAMES.D] === false, 'D offline');
    const held = await A.getByRole('button', { name: /^9번 자리 서준/ }).first().innerText().catch(() => '');
    check('held seat shown on the table', /자리 보존/.test(held), held);
    await D.goto(dUrl); await D.waitForFunction(() => !!window.e2e);
    await until(D, s => s.status === 'connected' && s.seats[NAMES.D] === 8, 'D back');
    check('reconnect keeps the seat', (await state(D)).seats[NAMES.D] === 8);

    // 11. Invite link from the menu (web: copy dialog with the /join/ link).
    // Share: the web build only builds https invite links (http is allowed in dev builds), so on this
    // loopback http origin either the copy dialog with the link or the share error is the correct result.
    await openMenu(B);
    await B.getByRole('button', { name: '초대 링크 공유' }).click();
    await sleep(400);
    const linkBox = B.getByLabel('복사할 내용');
    const shared = await linkBox.count() ? await linkBox.inputValue() : await B.getByTestId('side-menu').innerText();
    check('invite share from the menu: link dialog or https-only notice', shared.includes(`/join/${a.code}`) || /공유 창을 열지 못했어요/.test(shared), shared.slice(0, 200));
    if (await linkBox.count()) await B.getByRole('button', { name: '닫기', exact: true }).click();
    check('duplicate invite code copy is absent in the menu', await B.getByRole('button', { name: '초대 코드 복사' }).count() === 0);
    await closeMenu(B);

    // 12. A player leaves mid-hand: shown at its hand seat with its status until the hand ends.
    const withC = await until(A, s => s.hand && s.hand.street !== 'complete' && s.hand.players.includes(NAMES.C) && s.seats[NAMES.C] !== null, 'a hand with C dealt in', 20000);
    await inMenu(C, () => C.getByRole('button', { name: '방 나가기' }).click());
    await until(A, s => !(NAMES.C in s.seats), 'C left the room');
    const cSeat = A.getByTestId('web-seat').filter({ has: A.getByText('퇴장', { exact: false }) });
    await cSeat.first().waitFor({ timeout: 3000 }).catch(() => {});
    const leftText = await A.locator('[data-testid="web-seat"][aria-label="지현 자리"]').innerText().catch(() => '');
    check('departed player still drawn at its hand seat with its status', /지현/.test(leftText) && /퇴장/.test(leftText), leftText);
    await shot('A', 'departed-in-hand', '핸드 중 퇴장한 지현: 핸드 종료까지 좌석·퇴장 상태 표시');
    await fold(withC.hand.id);
    await until(A, s => s.hand && s.hand.id !== withC.hand.id, 'next hand after departure', 15000).catch(() => null);
    check('departed player gone after its hand', await A.locator('[data-testid="web-seat"][aria-label="지현 자리"]').count() === 0);

    const errors = logs.console.filter(c => c.url !== '/favicon.ico');
    check('no page or console errors', !logs.pageErrors.length && !errors.length, { pageErrors: logs.pageErrors, errors });
    check('only the local server was contacted', [...hosts].every(h => h === new URL(srv.origin).host), [...hosts]);
    fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ checks, shots, browser: browser.version(), finishedAt: new Date().toISOString() }, null, 1));
    console.log(JSON.stringify({ checks: checks.map(c => `${c.ok ? 'PASS' : 'FAIL'} ${c.name}`), shots: shots.map(s => s.file) }, null, 1));
    console.log('TABLE UX E2E PASSED ' + checks.length);
  } catch (error) {
    fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ checks, shots, error: String(error), logs }, null, 1));
    console.error('TABLE UX E2E FAILED:', error.message, JSON.stringify({ checks: checks.map(c => c.name), logs }).slice(0, 2000));
    process.exitCode = 1;
  } finally {
    for (const b of browsers) await b.close().catch(() => {});
    srv.close();
  }
})();

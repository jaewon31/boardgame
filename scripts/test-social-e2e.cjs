// FT-FEAT-011 isolated loopback browser E2E (5단계): table chat, reactions, rabbit hunting,
// voluntary card showing and the hand review, across 4 browsers (3 seated players + 1 spectator).
// Same isolation as the other E2E runners: 127.0.0.1 server, in-memory lobby, per-run test tokens.
// Written by Claude Code; NOT run by its author (no Chrome/Playwright in that environment) — Codex runs it.
// 2026-11-28 follow-up (Codex review F): real 5 s / 8 s timing, raw WebSocket frame capture, mobile
// viewport meta, a visualViewport keyboard shim (landscape chat panel) and a console error check.
// Usage: node scripts/test-social-e2e.cjs   (ESBUILD_PATH / PLAYWRIGHT_PATH / CHROME_PATH optional)
const { bundle, startServer, until, sit, openMenu, closeMenu } = require('./test-seat-e2e.cjs');
const fs = require('node:fs'), path = require('node:path');
const root = path.resolve(__dirname, '..'), out = path.join(root, '.qa-web/social-e2e');
const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? path.join(root, '.qa-web/node_modules', 'playwright'));
const USERS = ['A', 'B', 'C', 'D'], NAMES = { A: '방장', B: '민수', C: '지현', D: '서준' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
// Read-only view of the client state (window.e2e.room is the useRoom result).
const view = page => page.evaluate(() => { const r = window.e2e.room, room = r.room, h = room?.holdem;
  return { chat: r.chat && { session: r.chat.session, texts: r.chat.messages.map(m => m.text), senders: r.chat.messages.map(m => m.nickname), hasMore: r.chat.hasMore },
    reactions: (r.reactions ?? []).map(x => ({ id: x.id, kind: x.kind, fromSeat: x.fromSeat, toSeat: x.toSeat })), rabbit: r.rabbit,
    nextHandAt: room?.nextHandAt ?? null, playerId: r.playerId,
    hand: h && { id: h.id, number: h.number, street: h.street, board: h.board, actorId: h.actorId, legal: !!h.legal,
      players: h.players.map(p => ({ id: p.id, n: p.nickname, cards: p.cards, shown: p.shownCards ?? null, folded: p.folded })) },
    reviews: (room?.handReviews ?? []).map(x => x.hand.id), raw: JSON.stringify(room) }; });

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const js = await bundle();
  // Real defaults: 5 s base wait, 8 s with rabbit hunting.
  const srv = await startServer(js, USERS, { nextHandMs: 5000 }, { viewportMeta: true });
  const browsers = [], pages = {}, logs = { console: [], pageErrors: [] }, hosts = new Set(), checks = [], shots = [];
  const frames = Object.fromEntries(USERS.map(u => [u, []])); // raw WebSocket payloads received by each browser
  const sent = Object.fromEntries(USERS.map(u => [u, []])); // and sent by it
  const check = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); if (!ok) throw new Error('check failed: ' + name + ' ' + JSON.stringify(detail ?? '')); };
  const shot = async (user, name) => { const file = `${String(shots.length + 1).padStart(2, '0')}-${name}.png`; await pages[user].screenshot({ path: path.join(out, file) }); shots.push({ file, user }); };
  const waitView = async (page, predicate, what, ms = 8000) => { const end = Date.now() + ms;
    for (;;) { const v = await view(page); if (predicate(v)) return v; if (Date.now() > end) throw new Error('timeout: ' + what); await sleep(50); } };
  const foldOut = async handId => { // every actor folds until one player is left (board never completes)
    for (let guard = 0; guard < 60; guard++) {
      const s = await view(pages.A);
      if (!s.hand || s.hand.id !== handId || s.hand.street === 'complete') return;
      for (const u of ['A', 'B', 'C']) { const v = await view(pages[u]); if (v.hand?.legal && v.hand.actorId === v.playerId) await pages[u].getByRole('button', { name: /^폴드/ }).click({ timeout: 2000 }).catch(() => {}); }
      await sleep(150);
    }
  };
  try {
    const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome' });
    browsers.push(browser);
    for (const user of USERS) {
      const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'ko-KR', hasTouch: true, isMobile: true })).newPage();
      page.on('console', m => { if (m.type() === 'error') logs.console.push({ user, text: m.text().slice(0, 300), url: m.location()?.url ? new URL(m.location().url).pathname : undefined }); });
      page.on('websocket', ws => { ws.on('framereceived', f => frames[user].push(String(f.payload))); ws.on('framesent', f => sent[user].push(String(f.payload))); });
      // Keyboard shim (same idea as test-input-browser): window.keyboardViewport(height) shrinks the visual viewport.
      await page.addInitScript(() => { const vv = window.visualViewport; let height, top = 0; const nativeHeight = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(vv), 'height').get.bind(vv);
        Object.defineProperties(vv, { height: { get: () => height ?? nativeHeight() }, offsetTop: { get: () => top } });
        window.keyboardViewport = (h, t = 0) => { height = h; top = t; vv.dispatchEvent(new Event('resize')); vv.dispatchEvent(new Event('scroll')); }; });
      page.on('pageerror', e => logs.pageErrors.push({ user, text: String(e.message).slice(0, 300) }));
      page.on('request', req => { const u = new URL(req.url()); if (u.protocol !== 'data:' && u.protocol !== 'blob:') hosts.add(u.host); });
      page.on('websocket', ws => hosts.add(new URL(ws.url()).host));
      await page.goto(`${srv.origin}/?user=${user}`);
      await page.waitForFunction(() => !!window.e2e);
      pages[user] = page;
    }
    const { A, B, C, D } = pages;

    // 1. Room: A, B, C seated; D stays a spectator.
    await A.evaluate(n => window.e2e.enter({ type: 'create', nickname: n, game: 'holdem' }), NAMES.A);
    let a = await until(A, s => !!s.code, 'room created');
    for (const u of ['B', 'C', 'D']) {
      await pages[u].evaluate(([c, n]) => window.e2e.enter({ type: 'join', code: c, nickname: n }), [a.code, NAMES[u]]);
      await until(pages[u], s => s.status === 'connected' && !!s.code, u + ' joined');
    }
    await sit(A, 1);
    await until(A, s => s.seats[NAMES.A] === 0, 'A seated');
    for (const [u, seat] of [['B', 2], ['C', 3]]) {
      await sit(pages[u], seat);
      a = await until(A, s => s.requests.some(q => q.nickname === NAMES[u]), u + ' request');
      await openMenu(A);
      await A.getByRole('button', { name: '승인', exact: true }).first().click();
      await closeMenu(A);
      await until(pages[u], s => s.seats[NAMES[u]] === seat - 1, u + ' seated');
    }

    // 2. Lobby chat (before the game): spectator and players, sender from the server.
    check('chat button in the lobby', await D.getByTestId('chat-toggle').isVisible());
    await D.getByTestId('chat-toggle').click();
    await D.getByTestId('chat-input').fill('관전 왔어요');
    await D.getByTestId('chat-send').click();
    for (const u of USERS) await waitView(pages[u], v => v.chat?.texts.includes('관전 왔어요'), u + ' got spectator chat');
    check('sender nickname is the server one', (await view(A)).chat.senders.at(-1) === NAMES.D);
    check('others see an unread dot', await C.getByTestId('chat-unread').isVisible());
    await D.getByRole('button', { name: '채팅 닫기' }).first().click();

    // 3. Start; chat during the hand without moving the table; reactions.
    await A.getByRole('button', { name: '홀덤 시작' }).click();
    let v = await waitView(A, x => !!x.hand && x.hand.street !== 'complete', 'hand started');
    const handId = v.hand.id;
    const before = await B.getByTestId('web-game-table').boundingBox();
    await B.getByTestId('chat-toggle').click();
    await B.getByTestId('chat-input').click();
    check('focused chat input keeps the table layout', JSON.stringify(await B.getByTestId('web-game-table').boundingBox()) === JSON.stringify(before));
    await B.getByTestId('chat-input').fill('<b>굿</b> 😀');
    await B.keyboard.press('Enter');
    for (const u of USERS) await waitView(pages[u], x => x.chat?.texts.includes('<b>굿</b> 😀'), u + ' got in-hand chat (as plain text)');
    check('chat is plain text (no HTML element created)', await B.getByTestId('chat-list').locator('b').count() === 0);
    await shot('B', 'chat-in-hand');
    await B.getByRole('button', { name: '채팅 닫기' }).first().click();
    v = await view(A);
    check('chat did not change the hand', v.hand.id === handId);
    await A.getByTestId('hero-emote').click();
    await A.getByTestId('reaction-heart').click();
    for (const u of USERS) await waitView(pages[u], x => x.reactions.some(r => r.kind === 'heart' && r.fromSeat === 0), u + ' sees the heart');
    await B.getByRole('button', { name: `${NAMES.A} 에게 이모티콘` }).click();
    await B.getByTestId('reaction-tomato').click();
    for (const u of USERS) await waitView(pages[u], x => x.reactions.some(r => r.kind === 'tomato' && r.fromSeat === 1 && r.toSeat === 0), u + ' sees the tomato throw');
    await shot('D', 'reaction-throw');
    await B.getByRole('button', { name: `${NAMES.A} 에게 이모티콘` }).click();
    check('cooldown: choices are disabled right after sending', await B.getByTestId('reaction-egg').isDisabled());
    await B.getByTestId('reaction-backdrop').click();
    check('reactions never touch the hand', (await view(A)).hand.id === handId);

    // 4. Everyone folds to one player before the river: rabbit hunting (spectator) and card showing (folded).
    // FT-UI-026: the first player to fold reserves the right card while the hand still runs (local only), reloads,
    // finds the choice restored, cancels/re-reserves the left card, and the right card is shown at settlement.
    let reserver = null, reserverId = null, reserverCards = null;
    for (let guard = 0; guard < 60 && !reserver; guard++) {
      for (const u of ['A', 'B', 'C']) { const x = await view(pages[u]); if (x.hand?.legal && x.hand.actorId === x.playerId) {
        await pages[u].getByRole('button', { name: /^폴드/ }).click({ timeout: 2000 });
        const y = await waitView(pages[u], z => z.hand?.players.find(p => p.id === z.playerId)?.folded, u + ' folded');
        reserver = u; reserverId = y.playerId; reserverCards = y.hand.players.find(p => p.id === y.playerId).cards; break; } }
      if (!reserver) await sleep(150);
    }
    const RP = pages[reserver];
    check('folded: own cards readable but grey 88 %, no fold text', await RP.evaluate(() => [...document.querySelectorAll('[data-card-look]')].slice(-2).every(e => e.getAttribute('data-card-look') === 'folded'))
      && !(await RP.getByTestId('web-hero').innerText()).includes('폴드'));
    for (const u of USERS.filter(x => x !== reserver)) check(u + ' sees the folded seat as grey backs', await pages[u].locator('[data-card-look="folded"]').count() >= 2);
    await RP.getByTestId('reserve-card-1').click();
    await RP.getByTestId('reserve-card-0').click(); await RP.getByTestId('reserve-card-0').click(); // reserve + cancel the left card
    const lookOf = i => RP.locator(`[data-testid="reserve-card-${i}"] [data-card-look]`).getAttribute('data-card-look');
    check('reserve: right card lifted + gold, left back to folded', await lookOf(1) === 'reserved' && await lookOf(0) === 'folded');
    await RP.reload(); await RP.waitForFunction(() => !!window.e2e);
    await waitView(RP, z => z.hand?.id === handId && z.hand.players.find(p => p.id === z.playerId)?.folded && z.hand.players.find(p => p.id === z.playerId)?.cards, 'reserver back after reload');
    await RP.waitForFunction(() => document.querySelector('[data-testid="reserve-card-1"] [data-card-look]')?.getAttribute('data-card-look') === 'reserved', null, { timeout: 5000 });
    check('reload restores the reservation (right only)', await lookOf(0) === 'folded');
    {
      const raw = await RP.evaluate(() => localStorage.getItem('friends-table.settings.v1.table-show-reserve') ?? '');
      const saved = JSON.parse(raw || 'null');
      const key = `${reserverId}|${a.code}|${handId}`;
      // The generated IDs can contain a card token as a substring. Require the complete
      // flags-only record, including the exact known IDs and no extra or duplicate fields.
      check('storage holds flags only, no card value',
        Number.isFinite(saved?.at) && raw === JSON.stringify({ key, cards: [false, true], at: saved.at }));
    }
    for (const u of USERS.filter(x => x !== reserver)) check(u + ' got nothing of the reservation while the hand runs',
      reserverCards.every(c => !(frames[u].join('\n')).includes(`"${c}"`)) && (await view(pages[u])).hand.players.find(p => p.id === reserverId).shown === null);
    check('no show request while the hand runs', sent[reserver].every(f => !f.includes('"showCard"') && !f.includes('"setShownCards"')));
    await foldOut(handId);
    for (const u of USERS.filter(x => x !== reserver)) {
      const x = await waitView(pages[u], y => y.hand.players.find(p => p.id === reserverId)?.shown?.[1] === reserverCards[1], u + ' sees the reserved card after settlement');
      check(u + ' never receives the unreserved card', !x.raw.includes(`"${reserverCards[0]}"`) && frames[u].every(f => !f.includes(`"${reserverCards[0]}"`)));
    }
    await RP.waitForFunction(() => document.querySelector('[data-testid="shown-card-1"] [data-card-look]')?.getAttribute('data-card-look') === 'shown', null, { timeout: 5000 });
    check('reserver: the shown card stays lifted (gold)', await RP.getByTestId('shown-card-1').count() === 1);
    { const shows = sent[reserver].filter(f => f.includes('"setShownCards"') || f.includes('"showCard"'));
      check('settlement sent exactly one show event, for the right card', shows.length === 1 && shows[0].includes('"indexes":[1]') && shows[0].includes('"shown":true'), shows); }
    await shot(USERS.find(u => u !== reserver && u !== 'D'), 'reserved-card-shown');
    await shot(reserver, 'reserver-own-view');
    v = await waitView(A, x => x.hand?.id === handId && x.hand.street === 'complete', 'hand settled');
    check('hand ended before the river', v.hand.board.length < 5, v.hand.board);
    const baseWait = v.nextHandAt;
    check('rabbit icon without any text', await D.getByTestId('rabbit-hunt').isVisible() && !(await D.getByTestId('web-community').innerText()).includes('래빗'));
    await D.getByTestId('rabbit-hunt').click();
    const dv = await waitView(D, x => x.rabbit?.handId === handId, 'D got rabbit cards');
    check('rabbit completes the board', dv.rabbit.cards.length === 5 - v.hand.board.length);
    const av = await waitView(A, x => x.nextHandAt !== baseWait, 'wait extended');
    check('extended once from 5 s to 8 s after the hand end', Math.abs(av.nextHandAt - baseWait - 3000) < 400, av.nextHandAt - baseWait);
    check('rabbit cards only for the requester', !(await view(A)).rabbit);
    // Rabbit cards come from the undealt deck, so no other client state may contain any of them.
    for (const u of ['A', 'B', 'C']) { const raw = (await view(pages[u])).raw; check(u + ' never received rabbit cards', dv.rabbit.cards.every(c => !raw.includes(`"${c}"`))); }
    await sleep(300);
    for (const u of ['A', 'B', 'C']) check(u + ' raw WebSocket frames carry no rabbit card', dv.rabbit.cards.every(c => frames[u].every(f => !f.includes(`"${c}"`))));
    check('real board unchanged for A', JSON.stringify((await view(A)).hand.board) === JSON.stringify(v.hand.board));
    await shot('D', 'rabbit');
    const folded = ['A', 'B', 'C'].find(u => u !== reserver && v.hand.players.find(p => p.n === NAMES[u]).folded);
    const fp = pages[folded], foldedId = (await view(fp)).playerId;
    const own = (await view(fp)).hand.players.find(p => p.id === foldedId).cards;
    await fp.getByTestId('show-card-0').click();
    for (const u of USERS.filter(x => x !== folded)) {
      const x = await waitView(pages[u], y => y.hand.players.find(p => p.id === foldedId)?.shown?.[0] === own[0], u + ' sees the shown card');
      check(u + ' never receives the unshown card', !x.raw.includes(`"${own[1]}"`));
      check(u + ' raw frames never carry the unshown card', frames[u].every(f => !f.includes(`"${own[1]}"`)));
    }
    check('shown card stays up and takes a touch (hide)', await fp.getByTestId('shown-card-0').count() === 1 && await fp.getByTestId('show-card-0').count() === 0);
    // FT-UI-026 hide and show again until the next hand: every viewer follows; the hidden card is not sent again.
    const waitBefore = (await view(A)).nextHandAt, sentBefore = sent[folded].length;
    const watcher = pages[USERS.find(u => u !== folded && u !== 'D')];
    // Records any card turned more than 5° (rotateY) on the watcher's screen for the next 2.5 s.
    const watchFlip = () => watcher.evaluate(() => { window.__flip = 0; const t0 = performance.now(); const tick = () => {
      for (const e of document.querySelectorAll('[style*="rotateY"]')) { const m = /rotateY\(([-\d.]+)deg\)/.exec(e.style.transform); if (m && Math.abs(+m[1]) > 5) window.__flip++; }
      if (performance.now() - t0 < 2500) requestAnimationFrame(tick); }; tick(); });
    await watchFlip();
    await fp.getByTestId('shown-card-0').click();
    for (const u of USERS.filter(x => x !== folded)) await waitView(pages[u], y => !y.hand.players.find(p => p.id === foldedId)?.shown?.[0], u + ' sees the card hidden again');
    const fl = i => fp.locator(`[data-testid="show-card-${i}"] [data-card-look]`).getAttribute('data-card-look');
    await fp.waitForFunction(() => document.querySelector('[data-testid="show-card-0"] [data-card-look]')?.getAttribute('data-card-look') === 'folded', null, { timeout: 5000 });
    check('hidden: back to grey 88 % for the owner', await fl(0) === 'folded');
    await sleep(300); check('hide turns the card face → back on another screen', await watcher.evaluate(() => window.__flip) > 0);
    { const other = USERS.find(u => u !== folded && u !== 'D'); check(other + ' sees grey backs again', (await pages[other].locator('[data-card-look="folded"]').count()) >= 2); }
    await shot(USERS.find(u => u !== folded && u !== 'D'), 'card-hidden-again');
    await watchFlip();
    await fp.getByTestId('show-card-0').click();
    for (const u of USERS.filter(x => x !== folded)) await waitView(pages[u], y => y.hand.players.find(p => p.id === foldedId)?.shown?.[0] === own[0], u + ' sees the card shown again');
    await sleep(100); check('show again turns the card back → face on another screen', await watcher.evaluate(() => window.__flip) > 0);
    await sleep(450); await shot(USERS.find(u => u !== folded && u !== 'D'), 'card-shown-again');
    { const ev = sent[folded].slice(sentBefore).filter(f => f.includes('"setShownCards"'));
      check('hide + show again = two events, one card each', ev.length === 2 && ev[0].includes('"shown":false') && ev[1].includes('"shown":true') && ev.every(f => f.includes('"indexes":[0]')), ev); }
    check('the other card was never sent while hiding / showing', USERS.filter(x => x !== folded).every(u => frames[u].every(f => !f.includes(`"${own[1]}"`))));
    check('hiding / showing never moved the next-hand wait', (await view(A)).nextHandAt === waitBefore);

    // 5. Review panel: this hand, shown card, no rabbit cards, previous/next navigation.
    const reviewRaw = (await view(C)).raw;
    await C.getByTestId('history-toggle').click();
    await C.getByTestId('web-review').waitFor();
    check('review title shows hand number and blinds', /^#\d+ · /.test(await C.getByTestId('review-title').innerText()));
    await C.getByTestId('review-player').first().waitFor(); // details are fetched when the panel opens
    check('review lists the players with positions', await C.getByTestId('review-player').count() === 3);
    check('A never opened the review: no review details in its raw frames (index only)', frames.A.every(f => !f.includes('"handReviews"') && !f.startsWith('{"type":"handReview"')));
    check('C received the details once it opened the panel', frames.C.some(f => f.startsWith('{"type":"handReview"')));
    check('review contains no rabbit card', dv.rabbit.cards.every(c => !(reviewRaw).includes(`"${c}"`)));
    await shot('C', 'review');
    await C.getByRole('button', { name: '히스토리 닫기' }).click();

    // 6. Next hand at the extended time: rabbit and shown state reset; chat kept.
    const next = await waitView(A, x => !!x.hand && x.hand.id !== handId, 'next hand', 9000);
    check('next hand started no earlier than the extended time', Date.now() >= av.nextHandAt - 300);
    check('spectator rabbit cards cleared', !(await waitView(D, x => x.hand?.id === next.hand.id, 'D next hand')).rabbit);
    check('table reveal state reset', next.hand.players.every(p => !p.shown));
    check('chat kept across hands', (await view(A)).chat.texts.includes('관전 왔어요'));
    // 7. Landscape keyboard (FT-BUG-014): the chat header (close) and input stay inside the visible area.
    await D.setViewportSize({ width: 844, height: 390 });
    await D.getByTestId('chat-toggle').click();
    await D.getByTestId('chat-input').click();
    await D.evaluate(() => window.keyboardViewport(215));
    await sleep(300);
    const inside = async el => { const b = await el.boundingBox(); return !!b && b.y >= 0 && b.y + b.height <= 215 + 1; };
    check('landscape keyboard: close button visible', await inside(D.getByRole('button', { name: '채팅 닫기' }).last()));
    check('landscape keyboard: input visible', await inside(D.getByTestId('chat-input')));
    check('landscape keyboard: send visible', await inside(D.getByTestId('chat-send')));
    await shot('D', 'chat-landscape-keyboard');
    await D.evaluate(() => window.keyboardViewport(390));
    await D.getByRole('button', { name: '채팅 닫기' }).last().click();
    check('no page errors', logs.pageErrors.length === 0, logs.pageErrors);
    // Console errors: only a missing favicon is tolerated (the harness page has none); anything else fails.
    const unexpected = logs.console.filter(e => e.url !== '/favicon.ico');
    check('no console errors (except the harness favicon)', unexpected.length === 0, unexpected);
    check('loopback only', [...hosts].every(h => h.startsWith('127.0.0.1:')), [...hosts]);
    console.log(JSON.stringify({ ok: true, checks: checks.length }));
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ checks, shots, logs, hosts: [...hosts] }, null, 2));
    for (const b of browsers) await b.close().catch(() => {});
    srv.close();
  }
})();

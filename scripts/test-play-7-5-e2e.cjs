// 7-5 PLAY-01~07 — LOCAL real-Chrome E2E (3 browsers: A host, B player, C spectator on a phone-sized portrait screen).
// Reuses the bundle / local server of scripts/test-game-e2e.cjs (real app code path, 127.0.0.1 only, per-run tokens).
// No Supabase / Railway / Cloudflare. Hand 1 uses a crypto shuffle; hand 2 a fixed deck that makes an all-in
// heads-up runout with a river squeeze. Usage: node scripts/test-play-7-5-e2e.cjs  → .qa-web/play-7-5/report.json + PNGs
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), Module = require('node:module');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '..'), out = path.join(root, '.qa-web/play-7-5');
// Load the harness part of test-game-e2e.cjs (everything before its main run) without running its own scenario.
const harnessFile = path.join(__dirname, 'test-game-e2e.cjs');
const src = fs.readFileSync(harnessFile, 'utf8');
const head = src.slice(0, src.indexOf('(async () => {'))
  .replace('attachLobby(server, {', 'attachLobby(server, { ...(globalThis.__play75Lobby ?? {}),')
  + '\nmodule.exports = { bundle, startServer, chromium, view, act, sit, inMenu, domObserver, sleep };';
const harness = new Module(harnessFile, module); harness.filename = harnessFile; harness.paths = Module._nodeModulePaths(__dirname);
harness._compile(head, harnessFile);
const { bundle, startServer, chromium, view, act, sit, inMenu, domObserver, sleep } = harness.exports;

const results = []; const check = (name, ok, detail) => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === undefined ? '' : ' ' + JSON.stringify(detail)}`); };
const until = async (fn, ms = 10_000, step = 25) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('timeout: ' + fn.toString().slice(0, 120)); await sleep(step); } };

// Per frame: opacity of each community card (PlayingCard's Animated.View), grouped per flop. Values only, no card names kept.
function flopSampler() {
  window.__flops = []; let current = null;
  const frame = () => {
    const area = document.querySelector('[data-testid="web-community"]');
    const faces = area ? [...area.querySelectorAll('[aria-label]')].filter(e => /(스페이드|하트|다이아|클로버)$/.test(e.getAttribute('aria-label') ?? '')) : [];
    if (faces.length === 0) current = null;
    else if (faces.length >= 3 && !current) { current = { seenAt: performance.now(), start: [null, null, null], done: [null, null, null] }; window.__flops.push(current); }
    if (current) for (let i = 0; i < 3; i++) {
      let el = faces[i], opacity = 1;
      for (let k = 0; el && k < 8; k++, el = el.parentElement) if (el.style && el.style.opacity !== '') { opacity = Number(el.style.opacity); break; }
      const t = performance.now() - current.seenAt;
      if (current.start[i] === null && opacity > 0.42) current.start[i] = Math.round(t);
      if (current.done[i] === null && opacity >= 0.995) current.done[i] = Math.round(t);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const { newDeck } = await import(pathToFileURL(path.join(root, 'apps/server/src/holdem/cards.ts')).href);
  let handCount = 0;
  const squeezeTop = ['2c', '14s', '7d', '14h', '3s', '8h', '9c', '13d', '4d'];
  globalThis.__play75Lobby = { riverSqueezeMs: 25_000, nextHandMs: 4_000, runoutMs: 900, deck: () => {
    handCount++;
    if (handCount === 2) return [...squeezeTop, ...newDeck().filter(c => !squeezeTop.includes(c))];
    const d = newDeck(); for (let i = d.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [d[i], d[j]] = [d[j], d[i]]; } return d;
  } };
  const js = await bundle();
  const srv = await startServer(js);
  const browsers = [], pages = {}, logs = [];
  const open = async (user, viewport) => {
    const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome', args: ['--autoplay-policy=no-user-gesture-required'] });
    browsers.push(browser);
    const context = await browser.newContext({ viewport, permissions: ['clipboard-read', 'clipboard-write'], hasTouch: false });
    const page = await context.newPage();
    page.on('pageerror', e => logs.push({ user, type: 'pageerror', text: String(e.message).slice(0, 300) }));
    page.on('console', m => { if (m.type() === 'error') logs.push({ user, type: 'console', text: m.text().slice(0, 300) }); });
    page.__sent = [];
    page.on('websocket', ws => ws.on('framesent', f => { try { const m = JSON.parse(f.payload); page.__sent.push({ type: m.type, action: m.action, at: Date.now() }); } catch {} }));
    await page.addInitScript(domObserver); await page.addInitScript(flopSampler);
    // Distinct nicknames (the fixture defaults every user to the same name): added to the harness identity as it is set.
    await page.addInitScript(nick => { let v; Object.defineProperty(window, '__friendsTableE2E', { configurable: true, get: () => v, set: x => { v = x && { ...x, nickname: nick }; } }); }, '테스터' + user);
    await page.goto(`${srv.origin}/?user=${user}`); await page.waitForFunction(() => !!window.e2e);
    pages[user] = page; return page;
  };
  try {
    const A = await open('A', { width: 1280, height: 800 });
    const B = await open('B', { width: 1280, height: 800 });
    const C = await open('C', { width: 390, height: 844 });
    await A.getByRole('button', { name: '방 만들기' }).click();
    const code = await until(() => A.evaluate(() => window.e2e.room.room?.code));

    // ---------- PLAY-01: B pastes an invite message with a link (Ctrl+V); C types on the keyboard (letters + numpad digits) ----------
    const input = p => p.getByRole('textbox', { name: '초대 코드' });
    await input(B).click();
    await B.evaluate(t => navigator.clipboard.writeText(t), `초대 링크: ${srv.origin}/join/${code.toLowerCase()} \n`);
    await B.keyboard.press('Control+V');
    const pasted = await input(B).inputValue();
    await B.keyboard.press('Enter');
    await until(() => B.evaluate(() => window.e2e.room.status === 'connected' && !!window.e2e.room.room));
    check('PLAY-01 paste (link + spaces) → Enter joins', (await B.evaluate(() => window.e2e.room.room.code)) === code, { pastedLength: pasted.length });

    const cdp = await C.context().newCDPSession(C);
    const key = async (ch, numpad) => {
      const digit = /^[0-9]$/.test(ch);
      const keyCode = digit ? (numpad ? 96 + Number(ch) : 48 + Number(ch)) : ch.toUpperCase().charCodeAt(0);
      const codeName = digit ? (numpad ? 'Numpad' + ch : 'Digit' + ch) : 'Key' + ch.toUpperCase();
      const base = { key: ch, code: codeName, windowsVirtualKeyCode: keyCode, location: numpad ? 3 : 0 };
      await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
      await cdp.send('Input.dispatchKeyEvent', { type: 'char', ...base, text: ch, unmodifiedText: ch });
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
    };
    await input(C).click();
    // Lower-case letters, digits alternately from the number row and the numpad, a wrong extra key removed with Backspace,
    // the cursor moved with ←/→ (Home/End) and the code finished.
    let n = 0;
    for (const ch of code.toLowerCase()) await key(ch, /[0-9]/.test(ch) && n++ % 2 === 1);
    await C.keyboard.press('x'); await C.keyboard.press('Backspace');
    await C.keyboard.press('Home'); await C.keyboard.press('ArrowRight'); await C.keyboard.press('End');
    const typed = await input(C).inputValue();
    check('PLAY-01 keyboard typing (number row + numpad + Backspace + arrows) keeps every character', typed.toUpperCase() === code, { typed: typed.length, digits: [...code].filter(c => /\d/.test(c)).length });
    await C.keyboard.press('Enter');
    await until(() => C.evaluate(() => window.e2e.room.status === 'connected' && !!window.e2e.room.room));
    check('PLAY-01 keyboard Enter joins (spectator)', (await C.evaluate(() => window.e2e.room.room.code)) === code);

    // ---------- PLAY-06: invalid settings → 3 s toast, nothing saved, draft kept ----------
    await A.getByRole('button', { name: '방 설정 변경' }).click();
    const sb = A.getByRole('textbox', { name: '스몰 블라인드' });
    await sb.fill('50');
    const before = await A.evaluate(() => JSON.stringify(window.e2e.room.room.settings));
    await A.getByRole('button', { name: '설정 적용' }).click();
    const toast = A.getByTestId('settings-toast');
    await toast.waitFor(); const t0 = Date.now(); const toastText = await toast.innerText();
    await A.screenshot({ path: path.join(out, 'play06-settings-toast-pc.png') });
    await sleep(1500);
    await A.getByRole('textbox', { name: '시작 칩' }).fill('150');
    await A.getByRole('button', { name: '설정 적용' }).click();                 // second error before the first one ends
    const t1 = Date.now(); const second = await toast.innerText();
    await toast.waitFor({ state: 'detached', timeout: 6000 }); const shownFor = Date.now() - t1;
    const after = await A.evaluate(() => JSON.stringify(window.e2e.room.room.settings));
    check('PLAY-06 toast text = field · reason', toastText === 'SB · 1 이상이고 BB보다 작아야 해요.' && /^시작 칩 · /.test(second), { toastText, second });
    check('PLAY-06 toast restarts and hides ~3 s after the latest 적용', shownFor >= 2700 && shownFor <= 3600 && t1 - t0 >= 1400, { shownFor });
    check('PLAY-06 invalid values not saved; draft kept', before === after && await sb.inputValue() === '50');
    check('PLAY-06 no always-on range notes in the editor', !/10배 이상|이하로/.test(await A.getByTestId('web-modal-panel').innerText()));
    await A.getByRole('button', { name: '취소' }).click();

    // ---------- seats + start ----------
    await sit(A, 1); await until(() => A.evaluate(() => window.e2e.room.room.players.find(p => p.id === window.e2e.room.playerId)?.seat === 0));
    await sit(B, 2);
    await inMenu(A, async () => { const ok = A.getByRole('button', { name: '승인', exact: true }); await ok.waitFor(); await ok.click(); });
    await until(() => B.evaluate(() => window.e2e.room.room.players.find(p => p.id === window.e2e.room.playerId)?.seat === 1));
    for (const p of [A, B, C]) await p.evaluate(() => window.e2e.setMuted(false));
    const chips0 = await A.evaluate(() => window.e2e.room.room.players.reduce((s, p) => s + (p.stack ?? 0), 0));
    await A.getByRole('button', { name: '홀덤 시작' }).click();
    const both = { A, B }, ids = { A: await A.evaluate(() => window.e2e.room.playerId), B: await B.evaluate(() => window.e2e.room.playerId) };
    const actorPage = async () => { const v = await view(A); return v.hand?.actorId ? (v.hand.actorId === ids.A ? 'A' : 'B') : null; };
    const hand = () => view(A).then(v => v.hand);
    // Preflop: call / check through the real buttons.
    while ((await hand()).street === 'preflop') { const who = await until(actorPage); const rev = (await hand()).revision; await act(both[who], 'fast'); await until(async () => (await hand()).revision > rev); }
    await until(async () => (await hand()).street === 'flop' && !!(await hand()).actorId);

    // ---------- PLAY-07: the flop turns card by card (0 / ~100 / ~200 ms), one flop sound ----------
    await sleep(900);
    const flopA = await A.evaluate(() => window.__flops.at(-1)), flopC = await C.evaluate(() => window.__flops.at(-1));
    const gaps = f => f && f.start.every(v => v !== null) ? [f.start[1] - f.start[0], f.start[2] - f.start[0]] : null;
    check('PLAY-07 flop stagger (PC, rAF opacity start, ms)', (g => g && Math.abs(g[0] - 100) <= 50 && Math.abs(g[1] - 200) <= 50)(gaps(flopA)), { start: flopA?.start, done: flopA?.done });
    check('PLAY-07 flop stagger (phone spectator)', (g => g && Math.abs(g[0] - 100) <= 50 && Math.abs(g[1] - 200) <= 50)(gaps(flopC)), { start: flopC?.start });

    // ---------- PLAY-02: check reservation, then a bet cancels it; the player gets the normal turn ----------
    const off = (await actorPage()) === 'A' ? 'B' : 'A', on = off === 'A' ? 'B' : 'A';
    const offPage = both[off], onPage = both[on];
    const rectsOf = p => p.evaluate(() => { const r = e => { const b = e?.getBoundingClientRect(); return b ? [b.x, b.y, b.width, b.height].map(Math.round) : null; };
      return { community: r(document.querySelector('[data-testid="web-community"]')), seats: [...document.querySelectorAll('[aria-label*="번 자리"]')].map(r) }; });
    const coordsBefore = await rectsOf(offPage);
    await offPage.getByRole('button', { name: '체크 예약', exact: true }).click();
    await until(() => offPage.evaluate(() => window.e2e.room.room.preAction?.checkOnly === true));
    check('PLAY-02 check reservation shown as selected', await offPage.getByRole('button', { name: '체크 예약 취소' }).isVisible());
    check('PLAY-02 no unconditional-call warning for a check', !(await offPage.getByTestId('pre-action-notice').count()));
    check('PLAY-02 sent CHECK (not CALL)', offPage.__sent.some(m => m.type === 'preAction' && m.action === 'check') && !offPage.__sent.some(m => m.type === 'preAction' && m.action === 'call'));
    await offPage.screenshot({ path: path.join(out, 'play02-check-reserved-pc.png') });
    const coordsReserved = await rectsOf(offPage);
    const rev = (await hand()).revision;
    // Postflop with no bet the button is BET (`베팅 금액 선택`); the harness act() only knows the raise label.
    await onPage.getByRole('button', { name: /^(베팅|레이즈) 금액 선택$/ }).click(); await onPage.getByTestId('raise-confirm').click(); // bet
    await until(async () => (await hand()).revision > rev && (await actorPage()) === off);
    await sleep(400);
    const offView = await offPage.evaluate(() => ({ pre: window.e2e.room.room.preAction ?? null, legal: window.e2e.room.room.holdem.legal }));
    check('PLAY-02 bet cancels the check reservation (no auto call / fold)', offView.pre === null && (await hand()).actorId === ids[off] && (await hand()).street === 'flop', offView.pre);
    check('PLAY-02 the player gets the normal buttons', !!offView.legal && await offPage.getByRole('button', { name: /^콜/ }).first().isVisible() && await offPage.getByRole('button', { name: /^폴드/ }).first().isVisible());
    await offPage.screenshot({ path: path.join(out, 'play02-cancelled-normal-turn-pc.png') });
    check('PLAY-02/table: table coordinates unchanged by the reservation', JSON.stringify(coordsBefore) === JSON.stringify(coordsReserved), { coordsBefore });
    // Raise race: the bettor re-raises after a check reservation is placed on the next street — covered by the server tests; here call.
    const rev2 = (await hand()).revision; await act(offPage, 'fast'); await until(async () => (await hand()).revision > rev2 && (await hand()).street === 'turn');
    await until(async () => !!(await actorPage()));
    // Turn: reserve a check again; the other player checks → the reservation checks by itself.
    const off2 = (await actorPage()) === 'A' ? 'B' : 'A';
    await both[off2].getByRole('button', { name: '체크 예약', exact: true }).click();
    await until(() => both[off2].evaluate(() => window.e2e.room.room.preAction?.checkOnly === true));
    const revT = (await hand()).revision;
    await act(both[off2 === 'A' ? 'B' : 'A'], 'fast');
    const river = await until(async () => { const h = await hand(); return h.street === 'river' ? h : null; });
    check('PLAY-02 reserved check executes when nothing is owed', river.revision > revT);

    // ---------- chat regression (B → A) and coordinates with the chat open ----------
    await B.getByTestId('chat-toggle').click();
    await B.getByTestId('chat-input').fill('7-5 채팅 확인');
    await B.getByRole('button', { name: '보내기' }).click();
    // The receiver sees the unread badge, then the message in its own chat panel.
    await until(() => A.getByRole('button', { name: /^채팅 새 메시지/ }).count(), 5000);
    await A.getByTestId('chat-toggle').click();
    await until(() => A.evaluate(() => window.e2e.room.chat?.messages?.some(m => m.text === '7-5 채팅 확인')), 5000);
    check('chat: message delivered (badge + panel)', await A.getByText('7-5 채팅 확인').first().isVisible());
    await A.getByRole('button', { name: '채팅 닫기' }).first().click().catch(() => {});
    const chatCoords = await rectsOf(B);
    await B.getByRole('button', { name: '채팅 닫기' }).first().click().catch(() => {});
    const bBefore = await rectsOf(B);
    check('table coordinates unchanged with the chat open (PC)', JSON.stringify(chatCoords.community) === JSON.stringify(bBefore.community));

    // River: both check → showdown / settlement of hand 1.
    while ((await hand()).street === 'river') { const who = await actorPage(); if (!who) { await sleep(50); continue; } const r = (await hand()).revision; await act(both[who], 'fast'); await until(async () => (await hand()).revision > r); }
    const done1 = await until(async () => { const v = await A.evaluate(() => window.e2e.room.room.holdem); return v.street === 'complete' ? v : null; });
    const chips1 = await A.evaluate(() => window.e2e.room.room.players.reduce((s, p) => s + (p.stack ?? 0), 0));
    check('hand 1 settled (pot paid, chips conserved)', done1.payouts.reduce((s, p) => s + p.amount, 0) > 0 && chips1 === chips0, { chips0, chips1 });
    await C.screenshot({ path: path.join(out, 'phone-portrait-spectator.png') });
    const phone = await rectsOf(C);
    await C.getByTestId('chat-toggle').click(); const phoneChat = await rectsOf(C); await C.getByRole('button', { name: '채팅 닫기' }).first().click().catch(() => {});
    check('table coordinates unchanged with the chat open (phone portrait)', JSON.stringify(phone.community) === JSON.stringify(phoneChat.community), phone.community);

    // ---------- hand 2: all-in → runout (flop stagger again) → river squeeze (PLAY-03 / 05) ----------
    const h1 = done1.id;
    // The next hand starts on the server's own schedule (nextHandMs).
    await until(async () => { const h = await hand(); return h && h.id !== h1 && h.street === 'preflop' && h.actorId ? h : null; }, 15_000);
    for (const kind of ['allIn', 'fast']) { const who = await until(actorPage); const r = (await hand()).revision; await act(both[who], kind); await until(async () => (await hand()).revision > r); }
    await until(async () => (await hand()).board >= 3, 8000); await sleep(800);
    const runoutFlop = await A.evaluate(() => window.__flops.at(-1));
    check('PLAY-07 all-in runout flop stagger', (g => g && Math.abs(g[0] - 100) <= 50 && Math.abs(g[1] - 200) <= 50)(gaps(runoutFlop)), { start: runoutFlop?.start });
    const sq = await until(async () => { const h = await hand(); return h.runout?.phase === 'squeezing' ? h.runout.playerId : null; }, 10_000);
    const squeezer = sq === ids.A ? A : B, watcher = squeezer === A ? B : A;
    const sheet = squeezer.getByTestId('river-squeeze'); await sheet.waitFor();
    const pad = squeezer.locator('[aria-label="카드 세로 가장자리 벌리기"]');
    const box = await pad.boundingBox();
    // Partial squeeze first: still private.
    await squeezer.mouse.move(box.x + 10, box.y + box.height / 2); await squeezer.mouse.down();
    await squeezer.mouse.move(box.x + box.width * 0.35, box.y + box.height / 2, { steps: 12 });
    await squeezer.mouse.up(); await sleep(400);
    const selPartial = await squeezer.evaluate(() => String(window.getSelection()));
    check('PLAY-05 partial squeeze keeps the river private', (await hand()).board === 4 && (await watcher.evaluate(() => window.e2e.room.room.holdem.board.length)) === 4);
    await squeezer.screenshot({ path: path.join(out, 'play03-squeeze-partial-pc.png') });
    const revealsBefore = squeezer.__sent.filter(m => m.type === 'revealRiver').length;
    await squeezer.mouse.move(box.x + 10, box.y + box.height / 2); await squeezer.mouse.down();
    await squeezer.mouse.move(box.x + box.width + 400, box.y + box.height / 2 + 30, { steps: 40 });
    const selDuring = await squeezer.evaluate(() => String(window.getSelection()));
    await squeezer.mouse.up();
    const revealedAt = Date.now();
    await until(async () => (await watcher.evaluate(() => window.e2e.room.room.holdem.board.length)) === 5, 5000);
    const latency = Date.now() - revealedAt;
    await until(async () => (await hand()).street === 'complete', 8000); await sleep(1500);
    const reveals = squeezer.__sent.filter(m => m.type === 'revealRiver').length - revealsBefore;
    check('PLAY-03 no text selection during the mouse squeeze', selPartial === '' && selDuring === '', { selPartial, selDuring });
    check('PLAY-05 fully open → river public to the other player without the button', latency < 2000, { latencyMsAfterMouseUp: latency });
    check('PLAY-05 one reveal request', reveals === 1, { reveals });
    const done2 = await A.evaluate(() => window.e2e.room.room.holdem);
    const total2 = await A.evaluate(() => window.e2e.room.room.players.reduce((s, p) => s + (p.stack ?? 0), 0));
    check('hand 2 settled once, chips conserved', done2.payouts.reduce((s, p) => s + p.amount, 0) > 0 && total2 === chips1, { total2, chips1 });
    check('no extra hand started after settlement (before the scheduled next hand)', (await hand()).id === done2.id);
    // Copy still selectable elsewhere: the invite code / chat input keep normal selection (no global user-select).
    const globalSelect = await A.evaluate(() => getComputedStyle(document.body).userSelect);
    check('PLAY-03 body user-select unchanged', globalSelect !== 'none', globalSelect);

    // ---------- audio: one flop sound per flop ----------
    for (const [u, p] of Object.entries({ A, B, C })) {
      const timing = await p.evaluate(() => window.__friendsTableGameTiming?.dump() ?? []);
      const started = timing.filter(e => e.event === 'client_audio_started').map(e => e.sound);
      const flopSounds = started.filter(s => s === 'flopReveal').length;
      check(`PLAY-07 ${u}: one flopReveal per flop (2 flops)`, flopSounds === 2, { flopSounds, turn: started.filter(s => s === 'turnReveal').length, river: started.filter(s => /river/i.test(s)).length, all: [...new Set(started)] });
    }
    await A.screenshot({ path: path.join(out, 'hand2-complete-pc.png') });
    check('no page errors', logs.filter(l => l.type === 'pageerror').length === 0, logs.slice(0, 5));
  } catch (e) {
    check('scenario ran to the end', false, String(e.stack ?? e).slice(0, 600));
    for (const [u, p] of Object.entries(pages)) await p.screenshot({ path: path.join(out, `failure-${u}.png`) }).catch(() => {});
  } finally {
    fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ finishedAt: new Date().toISOString(), browser: browsers[0]?.version(), results, logs }, null, 1));
    for (const b of browsers) await b.close().catch(() => {});
    srv.close();
    const failed = results.filter(r => !r.ok).length;
    console.log(JSON.stringify({ passed: results.length - failed, failed }));
    process.exit(failed ? 1 : 0);
  }
})();

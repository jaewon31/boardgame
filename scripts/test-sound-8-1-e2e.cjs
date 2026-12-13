// 8-1 (FT-ANIM-017~019) — LOCAL real-Chrome E2E for the UI click and the sound settings (3 browsers: A host on a
// phone-sized portrait screen, B and C players). Reuses the bundle / local server of scripts/test-game-e2e.cjs (real
// app code path, 127.0.0.1 only, per-run tokens; no Supabase / Railway / Cloudflare).
// Every HTMLMediaElement.play() call is recorded with its asset (identified by its inlined WAV data) and currentTime;
// this checks which sounds are *requested*, not what a person hears.
// Usage: node scripts/test-sound-8-1-e2e.cjs  → .qa-web/sound-8-1/report.json + PNGs
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
const root = path.resolve(__dirname, '..'), out = path.join(root, '.qa-web/sound-8-1');
const harnessFile = path.join(__dirname, 'test-game-e2e.cjs');
const src = fs.readFileSync(harnessFile, 'utf8');
const head = src.slice(0, src.indexOf('(async () => {'))
  .replace('attachLobby(server, {', 'attachLobby(server, { ...(globalThis.__play75Lobby ?? {}),')
  + '\nmodule.exports = { bundle, startServer, chromium, view, act, sit, inMenu, sleep };';
const harness = new Module(harnessFile, module); harness.filename = harnessFile; harness.paths = Module._nodeModulePaths(__dirname);
harness._compile(head, harnessFile);
const { bundle, startServer, chromium, view, act, sit, inMenu, sleep } = harness.exports;

const results = []; const check = (name, ok, detail) => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === undefined ? '' : ' ' + JSON.stringify(detail)}`); };
const info = (name, detail) => { results.push({ name, info: true, detail }); console.log(`INFO ${name} ${JSON.stringify(detail)}`); };
const until = async (fn, ms = 15_000, step = 25) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('timeout: ' + fn.toString().slice(0, 120)); await sleep(step); } };

// Asset of a media element = the first 200 base64 characters after "data:audio/wav;base64," (the harness inlines WAVs).
const audioDir = path.join(root, 'apps/mobile/assets/audio');
const NAMES = Object.fromEntries(fs.readdirSync(audioDir).filter(f => f.endsWith('.wav')).map(f => [fs.readFileSync(path.join(audioDir, f)).toString('base64').slice(0, 200), f.replace('.wav', '')]));
function audioProbe() {
  window.__plays = []; window.__made = [];
  const key = el => String(el.currentSrc || el.src).slice(22, 222);
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () { window.__plays.push({ key: key(this), t: performance.now(), ct: this.currentTime }); return play.call(this); };
  const Native = window.Audio;
  window.Audio = function (src) { const a = new Native(src); window.__made.push(String(src).slice(22, 222)); return a; };
  window.Audio.prototype = Native.prototype;
}
const plays = async p => (await p.evaluate(() => window.__plays)).map(x => ({ ...x, name: NAMES[x.key] ?? '?' }));
const made = async p => (await p.evaluate(() => window.__made)).map(k => NAMES[k] ?? '?');
const ui = async p => (await plays(p)).filter(x => x.name === 'ui-click');
const game = async p => (await plays(p)).filter(x => x.name !== 'ui-click');
/** UI clicks requested on `p` while `fn` runs (then a short settle). */
async function clicksDuring(p, fn, settle = 150) { const before = (await ui(p)).length; await fn(); await sleep(settle); return (await ui(p)).length - before; }

(async () => {
  fs.mkdirSync(out, { recursive: true });
  globalThis.__play75Lobby = { nextHandMs: 9_000 };
  const js = await bundle();
  const srv = await startServer(js);
  const browsers = [], pages = {}, logs = [];
  const open = async (user, viewport) => {
    const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome', args: ['--autoplay-policy=no-user-gesture-required'] });
    browsers.push(browser);
    const context = await browser.newContext({ viewport, hasTouch: user === 'A', isMobile: false });
    const page = await context.newPage();
    page.on('pageerror', e => logs.push({ user, type: 'pageerror', text: String(e.message).slice(0, 300) }));
    page.on('console', m => { if (m.type() === 'error') logs.push({ user, type: 'console', text: m.text().slice(0, 300) }); });
    await page.addInitScript(audioProbe);
    await page.addInitScript(nick => { let v; Object.defineProperty(window, '__friendsTableE2E', { configurable: true, get: () => v, set: x => { v = x && { ...x, nickname: nick }; } }); }, '테스터' + user);
    await page.goto(`${srv.origin}/?user=${user}`); await page.waitForFunction(() => !!window.e2e && window.e2e.audio.loaded);
    pages[user] = page; return page;
  };
  try {
    const A = await open('A', { width: 390, height: 844 });
    const B = await open('B', { width: 1280, height: 800 });
    const C = await open('C', { width: 1280, height: 800 });

    // ---------- home: nothing at start; the first press creates only the click player ----------
    await sleep(300);
    check('home: only the click player exists before any press (no game player, 7-2-2)', JSON.stringify(await made(A)) === '["ui-click"]', await made(A));
    const homeBtn = A.getByRole('button', { name: '방 만들기' });
    await homeBtn.hover();
    const first = await clicksDuring(A, async () => { await A.mouse.down(); await sleep(90); await A.mouse.up(); }, 50);
    // That press also creates the room; wait for it, then go back to measuring presses.
    const code = await until(() => A.evaluate(() => window.e2e.room.room?.code));
    check('home: the first press of the session clicks once (90 ms press)', first === 1, { clicks: first });
    check('home: the click player is the only one created before the room request', (await made(A))[0] === 'ui-click' && (await made(A)).filter(n => n === 'ui-click').length === 1, await made(A));
    // B joins via the "방 입장" button (a home button), after a warm-up press on another home button.
    await B.getByRole('textbox', { name: '초대 코드' }).fill(code);
    await B.getByRole('radio').first().click(); await sleep(200);
    const joinClicks = await clicksDuring(B, () => B.getByRole('button', { name: '방 입장' }).click());
    await until(() => B.evaluate(() => window.e2e.room.status === 'connected' && !!window.e2e.room.room));
    check('home: "방 입장" press = 1 click', joinClicks === 1, { joinClicks });
    await C.getByRole('textbox', { name: '초대 코드' }).fill(code);
    await C.getByRole('textbox', { name: '초대 코드' }).press('Enter');
    await until(() => C.evaluate(() => window.e2e.room.status === 'connected' && !!window.e2e.room.room));
    check('keyboard Enter in the code field is not a button press: no click', (await ui(C)).length === 0, (await ui(C)).length);

    // ---------- lobby: seats, approvals (menu, approve buttons) ----------
    await sit(A, 1); await until(() => A.evaluate(() => window.e2e.room.room.players.find(p => p.id === window.e2e.room.playerId)?.seat === 0));
    await sit(B, 2); await sit(C, 3);
    const approveClicks = await clicksDuring(A, () => inMenu(A, async () => {
      for (let i = 0; i < 2; i++) { const ok = A.getByRole('button', { name: '승인', exact: true }).first(); await ok.waitFor(); await ok.click(); await sleep(250); }
    }), 250);
    check('lobby menu: open + 2 approvals + close = 4 clicks', approveClicks === 4, { approveClicks });
    await until(() => C.evaluate(() => window.e2e.room.room.players.find(p => p.id === window.e2e.room.playerId)?.seat === 2));
    const seatClicks = (await ui(B)).length;
    check('lobby: seat touch + buy-in confirm on B clicked (>= 2)', seatClicks >= 3, { totalOnB: seatClicks });

    // ---------- hand 1 ----------
    const all = { A, B, C };
    const ids = Object.fromEntries(await Promise.all(Object.entries(all).map(async ([u, p]) => [await p.evaluate(() => window.e2e.room.playerId), u])));
    await A.getByRole('button', { name: '홀덤 시작' }).click();
    const hand = () => view(A).then(v => v.hand);
    await until(async () => (await hand())?.actorId && (await hand()).street === 'preflop');
    const actorOf = async () => ids[(await hand()).actorId];
    const first1 = await actorOf();
    // Off-turn reservations on another player: fold reserve + cancel = 2 clicks, nothing sent as an action.
    const other = Object.keys(all).find(u => u !== first1);
    const P = all[other];
    const resClicks = await clicksDuring(P, async () => {
      await P.getByRole('button', { name: '폴드 예약', exact: true }).click(); await sleep(250);
      await P.getByRole('button', { name: '폴드 예약 취소', exact: true }).click();
    }, 300);
    check('off-turn fold reservation + cancel = 2 clicks', resClicks === 2, { resClicks, on: other });
    // Executing fold: no UI click; the fold game sound is requested (on every client).
    const F = all[first1];
    const foldUi = await clicksDuring(F, () => act(F, 'fold'), 600);
    check('fold execution: no UI click', foldUi === 0, { foldUi, on: first1 });
    check('fold execution: the fold game sound was requested', (await game(F)).some(x => x.name === 'cards-fold'));
    // The folded player reserves a card to show, cancels, reserves again: 3 clicks, no card sound yet.
    await until(() => F.getByTestId('reserve-card-0').isVisible());
    const dealBefore = (await game(F)).filter(x => x.name === 'deal-user').length;
    const reserveClicks = await clicksDuring(F, async () => {
      for (let i = 0; i < 3; i++) { await F.getByTestId('reserve-card-0').click(); await sleep(250); }
    }, 300);
    check('card show reservation / cancel / reserve = 3 clicks', reserveClicks === 3, { reserveClicks });
    check('reservation itself plays no card sound', (await game(F)).filter(x => x.name === 'deal-user').length === dealBefore);
    // Call / check to the flop: execution presses are silent on the UI channel.
    const flopMarks = {};
    while ((await hand()).street === 'preflop') {
      const u = await actorOf(), p = all[u];
      const n = await clicksDuring(p, () => act(p, 'call'), 400);
      check(`preflop ${(await hand()).street === 'preflop' ? 'call' : 'closing call/check'} execution on ${u}: no UI click`, n === 0, { n });
      if ((await hand()).street === 'flop') break;
    }
    for (const [u, p] of Object.entries(all)) flopMarks[u] = await p.evaluate(() => performance.now());
    await until(async () => (await view(A)).hand.board >= 3);
    await sleep(1500);
    for (const [u, p] of Object.entries(all)) {
      const reveal = (await game(p)).filter(x => x.name === 'deal-user' && x.t > flopMarks[u] - 1500);
      check(`flop on ${u}: one card sound for three cards`, reveal.length === 1, { n: reveal.length });
    }
    // Fold on the flop ends the hand; the reserved card is shown at settlement (cardShow on the others), no click anywhere.
    const uiBefore = Object.fromEntries(await Promise.all(Object.entries(all).map(async ([u, p]) => [u, (await ui(p)).length])));
    const mark = Object.fromEntries(await Promise.all(Object.entries(all).map(async ([u, p]) => [u, await p.evaluate(() => performance.now())])));
    const u2 = await actorOf();
    await act(all[u2], 'fold');
    await until(async () => (await hand()).street === 'complete');
    await until(async () => (await view(B)).hand?.street === 'complete' && (await B.evaluate(() => window.e2e.room.room.holdem.players.some(p => p.shownCards?.some(Boolean) || p.revealed))), 8000);
    await sleep(1200);
    for (const [u, p] of Object.entries(all)) {
      check(`settlement on ${u}: no UI click from state changes`, (await ui(p)).length === uiBefore[u], { before: uiBefore[u], after: (await ui(p)).length });
    }
    const showedOn = Object.keys(all).filter(u => u !== first1);
    for (const u of showedOn) {
      const flips = (await game(all[u])).filter(x => x.name === 'deal-user' && x.t > mark[u]);
      check(`reserved card shown at settlement → one card sound on ${u}`, flips.length === 1, { n: flips.length });
    }
    // The shower hides it again with a touch: card sound on the others, no UI click on the shower.
    const hideMarks = Object.fromEntries(await Promise.all(Object.entries(all).map(async ([u, p]) => [u, await p.evaluate(() => performance.now())])));
    const hideUi = await clicksDuring(F, () => F.getByTestId('shown-card-0').click(), 900);
    check('hiding the shown card: no UI click', hideUi === 0, { hideUi });
    for (const u of showedOn) {
      const flips = (await game(all[u])).filter(x => x.name === 'deal-user' && x.t > hideMarks[u]);
      check(`hide → one card sound on ${u}`, flips.length === 1, { n: flips.length });
    }

    // ---------- rapid presses: one voice, every press restarts from 0 ----------
    const rapidFrom = (await ui(A)).length, counters0 = await A.evaluate(() => window.e2e.uiClick());
    const pressAt = [];
    for (let i = 0; i < 6; i++) { pressAt.push(Date.now()); await A.getByTestId('unit-toggle').click({ delay: 0 }); }
    await sleep(200);
    const rapid = (await ui(A)).slice(rapidFrom), counters1 = await A.evaluate(() => window.e2e.uiClick());
    info('rapid presses: intervals between Playwright clicks (ms) and service counters', { gaps: pressAt.slice(1).map((t, i) => t - pressAt[i]), counters0, counters1,
      playGaps: rapid.slice(1).map((x, i) => Math.round(x.t - rapid[i].t)) });
    check('6 rapid presses = 6 clicks, each from the start (currentTime 0)', rapid.length === 6 && rapid.every(x => x.ct === 0), rapid.map(x => x.ct));
    check('one click player only (no stacking voices)', (await made(A)).filter(n => n === 'ui-click').length === 1, (await made(A)).filter(n => n === 'ui-click').length);

    // ---------- sound settings (phone portrait) ----------
    const openSettings = () => A.getByTestId('sound-toggle').click();
    const sw = name => A.getByRole('switch', { name });
    const settingsClicks = await clicksDuring(A, openSettings);
    check('sound settings opener = 1 click', settingsClicks === 1, { settingsClicks });
    const panel = A.getByTestId('web-modal-panel');
    const panelText = await panel.innerText();
    const names = await A.getByRole('switch').evaluateAll(els => els.map(e => e.getAttribute('aria-label')));
    check('settings: exactly 전체 사운드 / 게임 사운드 / UI 효과음', JSON.stringify(names) === JSON.stringify(['전체 사운드', '게임 사운드', 'UI 효과음']), names);
    check('settings: no background music, no "준비 중"', !/배경 음악|준비 중/.test(panelText));
    check('settings: all on by default', (await A.getByRole('switch').evaluateAll(els => els.map(e => e.getAttribute('aria-checked')))).every(v => v === 'true'));
    await A.screenshot({ path: path.join(out, 'settings-portrait-390.png') });
    const box = await panel.boundingBox();
    check('settings panel fits the 390×844 portrait screen', box && box.x >= 0 && box.x + box.width <= 390 && box.y >= 0 && box.y + box.height <= 844, box);
    // UI off: no clicks; game sounds go on. Tap the close icon and reopen to press something.
    await sw('UI 효과음').click(); await sleep(150);
    check('UI off: switch shows OFF', await sw('UI 효과음').getAttribute('aria-checked') === 'false');
    const offClicks = await clicksDuring(A, async () => { await sw('게임 사운드').click(); await sw('게임 사운드').click(); });
    check('UI off: switch presses play no click', offClicks === 0, { offClicks });
    check('UI off: the icon still shows sound on (game on)', await A.getByTestId('sound-toggle').getAttribute('aria-label') === '소리');
    await sw('게임 사운드').click(); await sleep(100);
    check('game + UI off: sound-off icon', await A.getByTestId('sound-toggle').getAttribute('aria-label') === '소리 꺼짐');
    await sw('UI 효과음').click(); await sleep(100);
    const backOn = await clicksDuring(A, () => sw('게임 사운드').click());
    check('UI on again: next press clicks once (game switch on)', backOn === 1, { backOn });
    // Master off: both categories silent; master on: both restored.
    await sw('전체 사운드').click(); await sleep(100);
    check('master off: game and UI switches locked', await sw('게임 사운드').getAttribute('aria-disabled') === 'true' && await sw('UI 효과음').getAttribute('aria-disabled') === 'true');
    const masterOff = await clicksDuring(A, () => A.getByRole('button', { name: '사운드 설정 닫기' }).click());
    check('master off: no click', masterOff === 0, { masterOff });
    await openSettings();
    await sw('전체 사운드').click(); await sleep(100);
    check('master on: game and UI restored ON', await sw('게임 사운드').getAttribute('aria-checked') === 'true' && await sw('UI 효과음').getAttribute('aria-checked') === 'true');
    // Game off only: UI clicks still play.
    await sw('게임 사운드').click(); await sleep(100);
    const gameOffUi = await clicksDuring(A, () => sw('UI 효과음').click(), 100);
    check('game off: UI press still clicks', gameOffUi === 1, { gameOffUi });
    await sw('UI 효과음').click(); // UI back on (this press is silent: UI was off)
    await sw('게임 사운드').click();
    await A.getByRole('button', { name: '닫기', exact: true }).click();

    // ---------- hand 2 starts: no stale result sound after the new hand, my-turn notice still per turn ----------
    const h1 = (await hand()).id;
    await until(async () => (await hand())?.id !== h1, 20_000);
    const startMark = Object.fromEntries(await Promise.all(Object.entries(all).map(async ([u, p]) => [u, await p.evaluate(() => performance.now())])));
    await sleep(1200);
    for (const [u, p] of Object.entries(all)) {
      const late = (await game(p)).filter(x => x.t > startMark[u] && ['pot-collect', 'win', 'shuffle-user'].includes(x.name));
      check(`next hand on ${u}: no previous-hand result sound starts after it began`, late.length === 0, late.map(x => x.name));
    }
    // In-game menu open / close: 2 clicks.
    const c = () => A.evaluate(() => window.e2e.uiClick());
    const m0 = await c();
    await A.getByTestId('side-menu-toggle').click(); await A.getByTestId('side-menu').waitFor(); await sleep(150);
    const m1 = await c();
    await A.getByRole('button', { name: '메뉴 닫기', exact: true }).click(); await sleep(150);
    const m2 = await c();
    info('menu counters', { m0, m1, m2, appState: await A.evaluate(() => document.visibilityState) });
    const menuClicks = m2.played - m0.played;
    check('in-game menu open + close = 2 clicks', menuClicks === 2, { menuClicks });

    // ---------- persistence: UI off survives a reload; older value absent → on ----------
    await openSettings(); await sw('UI 효과음').click(); await A.getByRole('button', { name: '닫기', exact: true }).click();
    await sleep(300);
    await A.reload(); await A.waitForFunction(() => !!window.e2e && window.e2e.audio.loaded);
    check('reload: UI off restored from storage', await A.evaluate(() => window.e2e.audio.uiEnabled) === false);
    check('reload: game sound setting kept', await A.evaluate(() => window.e2e.audio.gameEnabled) === true);
    await A.evaluate(() => window.e2e.audio.setUiEnabled(true));

    const errors = logs.filter(l => l.type === 'pageerror' || !/Failed to load resource|favicon/.test(l.text));
    check('no page errors', errors.length === 0, errors.slice(0, 5));
  } catch (error) {
    check('scenario completed', false, String(error?.stack ?? error).slice(0, 800));
  } finally {
    for (const b of browsers) await b.close().catch(() => {});
    srv.close();
    const failed = results.filter(r => r.ok === false);
    fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ at: new Date().toISOString(), results, logs }, null, 2));
    console.log(`${results.filter(r => r.ok).length}/${results.filter(r => !r.info).length} PASS`);
    process.exit(failed.length ? 1 : 0);
  }
})();

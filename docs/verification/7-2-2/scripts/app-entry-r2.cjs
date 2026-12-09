// R722-R2-01 real App check (local only): entry refused / cancelled while the audio players are being prepared.
// Builds a temporary library from scripts/measure-client-render.cjs (as the Codex recheck prepare-tools.cjs did:
// the same local server, bots, fixtures and audio instrumentation), runs the conditions, deletes the library.
//   node docs/verification/7-2-2/scripts/app-entry-r2.cjs <repo> <out.json>
// A invalid code ZZZZZZZZ · B '연결 취소' during a delayed create · C after A/B, join a real game (players kept,
//   only the missing ones added, <=16, sounds play) · D rapid requests (refused then valid at once; double tap while
//   connecting). Per condition: players at the failure/cancel moment, players created afterwards (3 s), pageerrors,
//   and after the root unmount: timers and live audio elements.
const fs = require('fs'), path = require('path');
const [repo, out] = process.argv.slice(2).map(p => path.resolve(p));
process.argv.push('--audio', '--no-throttle');
const src = fs.readFileSync(path.join(repo, 'scripts/measure-client-render.cjs'), 'utf8');
const libFile = path.join(repo, 'scripts/.r2-entry-library.tmp.cjs');
fs.writeFileSync(libFile, src.slice(0, src.indexOf('if (args.compare) compare(')) +
  '\nmodule.exports = { bundle, startServer, openPage, homePage, Bot, setBundle: v => { BUNDLE = v; } };\n');
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  let lib;
  try { lib = require(libFile); } finally { fs.rmSync(libFile, { force: true }); }
  const { chromium } = require(path.join(repo, '.qa-web/node_modules/playwright'));
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
  const built = await lib.bundle(); lib.setBundle(built);
  const rows = [];
  const timing = { turnMs: 20000, nextHandMs: 1500, runoutMs: 1500 };
  async function room(c, bots = 2) {
    const host = new lib.Bot(c.srv, 'B'); c.bots.push(host); await host.opened;
    host.send({ type: 'create', nickname: '봇B', game: 'holdem', maxPlayers: 6 });
    const code = (await host.until(r => r?.code, 'create')).code;
    for (let i = 1; i < bots; i++) { const b = new lib.Bot(c.srv, 'CDEFG'[i - 1]); c.bots.push(b); await b.opened; b.send({ type: 'join', code, nickname: '봇' + i }); }
    await host.until(r => r.players.length === bots, 'bots');
    return { host, code };
  }
  const audio = p => p.page.evaluate(() => ({ created: __audio.created, live: __audioSummary().live, plays: __audioSummary().plays, sounds: __audioSummary().sounds.slice(0, 6) }));
  // Delays the WebSocket send of the given request types (to make the connecting window observable / cancellable).
  const delaySends = (p, types, ms, once) => p.page.evaluate(({ types, ms, once }) => {
    const send = WebSocket.prototype.send; let used = false;
    WebSocket.prototype.send = function (data) { let m; try { m = JSON.parse(data); } catch { /* binary */ }
      if (types.includes(m?.type) && !(once && used)) { used = true; const ws = this; setTimeout(() => { if (ws.readyState === 1) send.call(ws, data); }, ms); return; }
      return send.call(this, data); };
  }, { types, ms, once });
  // Records the moment a text appears (or clicks a button when it appears) with the players created by then.
  const mark = (p, kind, text) => p.page.evaluate(({ kind, text }) => new Promise(resolve => {
    const check = () => {
      if (kind === 'click') { const b = [...document.querySelectorAll('[role=button],button')].find(e => e.textContent === text); if (!b) return false; const m = { at: performance.now(), created: __audio.created }; b.click(); resolve(m); return true; }
      if (document.body.innerText.includes(text)) { resolve({ at: performance.now(), created: __audio.created }); return true; }
      return false;
    };
    if (check()) return;
    const o = new MutationObserver(() => { if (check()) o.disconnect(); }); o.observe(document.body, { subtree: true, childList: true, characterData: true });
    setTimeout(() => { o.disconnect(); resolve(null); }, 10000);
  }), { kind, text });
  const ERROR = '초대 코드를 확인해 주세요. 방이 없거나 닫혔어요.';
  async function joinCode(p, code) { await p.page.getByLabel('초대 코드').fill(code); await p.page.getByText('친구 방 입장하기').click(); }
  async function playGame(c, p, host) {
    await p.page.getByTestId('web-game').waitFor({ timeout: 15000 }).catch(() => {});
    if (!host.room?.holdem) host.send({ type: 'startHand', previousHandId: null });
    await p.page.getByTestId('web-game').waitFor({ timeout: 15000 });
    await wait(3000);
    return { gameShown: await p.page.getByTestId('web-game').isVisible(), ...(await audio(p)) };
  }
  async function finish(c, p, row) {
    row.errors = p.errors;
    await p.page.evaluate(() => window.__perfUnmount?.()); await wait(500);
    row.unmount = await p.page.evaluate(() => ({ ...window.__perfTimers(), audioLive: window.__audioSummary().live }));
    await p.ctx.close(); for (const b of c.bots) b.close(); c.srv.close();
    rows.push(row); fs.writeFileSync(out, JSON.stringify(rows, null, 2)); console.log(JSON.stringify(row));
  }
  const ctx = async () => ({ browser, srv: await lib.startServer(built.js, timing), bots: [], extra: {} });
  try {
    // A: invalid code, then C: a real game.
    { const c = await ctx(); const p = await lib.homePage(c); const { host, code } = await room(c);
      const at = mark(p, 'text', ERROR); await joinCode(p, 'ZZZZZZZZ'); const failed = await at;
      await wait(3000); const later = await audio(p);
      await joinCode(p, code); const game = await playGame(c, p, host);
      await finish(c, p, { condition: 'A invalid code ZZZZZZZZ → C join a game', atFailure: failed, after3s: later, createdAfterFailure: later.created - failed.created, game }); }
    // B: cancel during a delayed create, then C: a real game.
    { const c = await ctx(); const p = await lib.homePage(c); const { host, code } = await room(c);
      await delaySends(p, ['create', 'join'], 1500, true);
      const at = mark(p, 'click', '연결 취소'); await p.page.getByText('우리 방 만들기').click(); const cancelled = await at;
      await p.page.getByText('방 확인을 취소했어요', { exact: false }).waitFor({ timeout: 5000 }).catch(() => {});
      await wait(3000); const later = await audio(p);
      await p.page.getByText('우리 방 만들기').waitFor({ timeout: 5000 }).catch(() => {});
      await joinCode(p, code); const game = await playGame(c, p, host);
      await finish(c, p, { condition: 'B cancel during create → C join a game', atCancel: cancelled, after3s: later, createdAfterCancel: later.created - cancelled.created, game }); }
    // D1: refused, then a valid request right away (the earlier failure must not stop the new preparation).
    { const c = await ctx(); const p = await lib.homePage(c); const { host, code } = await room(c);
      const at = mark(p, 'text', ERROR); await joinCode(p, 'ZZZZZZZZ'); const failed = await at;
      await joinCode(p, code); const game = await playGame(c, p, host);
      await finish(c, p, { condition: 'D1 refused then valid join at once', atFailure: failed, game }); }
    // D2: valid join delayed 800 ms, the button pressed again while connecting.
    { const c = await ctx(); const p = await lib.homePage(c); const { host, code } = await room(c);
      await delaySends(p, ['join'], 800, true);
      await joinCode(p, code); await wait(100); await p.page.getByText('친구 방 입장하기').click({ timeout: 1000 }).catch(() => {});
      const game = await playGame(c, p, host);
      await finish(c, p, { condition: 'D2 second tap while the first request connects', game }); }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });

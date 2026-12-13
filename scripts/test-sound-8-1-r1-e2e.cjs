// 8-1 R1 (C81-02) — LOCAL real-Chrome E2E: the manual river reveal ("모두에게 리버 공개") is a real reveal, so it
// requests no UI click and exactly one riverReveal game sound; one revealRiver request is sent, the other player sees
// the river, and the hand settles with chips conserved. Reuses the bundle / local server of scripts/test-game-e2e.cjs
// (real app code path, 127.0.0.1 only, per-run tokens; no Supabase / Railway / Cloudflare) and the fixed heads-up
// all-in deck of scripts/test-play-7-5-e2e.cjs. Checks which sounds are *requested*, not what a person hears.
// Usage: node scripts/test-sound-8-1-r1-e2e.cjs  → .qa-web/sound-8-1-r1/report.json
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module'), { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '..'), out = path.join(root, '.qa-web/sound-8-1-r1');
const harnessFile = path.join(__dirname, 'test-game-e2e.cjs');
const src = fs.readFileSync(harnessFile, 'utf8');
const head = src.slice(0, src.indexOf('(async () => {'))
  .replace('attachLobby(server, {', 'attachLobby(server, { ...(globalThis.__play75Lobby ?? {}),')
  + '\nmodule.exports = { bundle, startServer, chromium, view, act, sit, inMenu, sleep };';
const harness = new Module(harnessFile, module); harness.filename = harnessFile; harness.paths = Module._nodeModulePaths(__dirname);
harness._compile(head, harnessFile);
const { bundle, startServer, chromium, view, act, sit, inMenu, sleep } = harness.exports;

const results = []; const check = (name, ok, detail) => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === undefined ? '' : ' ' + JSON.stringify(detail)}`); };
const until = async (fn, ms = 15_000, step = 25) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('timeout: ' + fn.toString().slice(0, 120)); await sleep(step); } };
// Asset of a media element = the first 200 base64 characters of its inlined WAV (same probe as test-sound-8-1-e2e).
const audioDir = path.join(root, 'apps/mobile/assets/audio');
const NAMES = Object.fromEntries(fs.readdirSync(audioDir).filter(f => f.endsWith('.wav')).map(f => [fs.readFileSync(path.join(audioDir, f)).toString('base64').slice(0, 200), f.replace('.wav', '')]));
function audioProbe() {
  window.__plays = [];
  const key = el => String(el.currentSrc || el.src).slice(22, 222);
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () { window.__plays.push({ key: key(this), t: performance.now() }); return play.call(this); };
}
const plays = async p => (await p.evaluate(() => window.__plays)).map(x => ({ ...x, name: NAMES[x.key] ?? '?' }));

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const { newDeck } = await import(pathToFileURL(path.join(root, 'apps/server/src/holdem/cards.ts')).href);
  // 7-5 PLAY-05 deck: heads-up all-in → runout → river squeeze.
  const squeezeTop = ['2c', '14s', '7d', '14h', '3s', '8h', '9c', '13d', '4d'];
  globalThis.__play75Lobby = { riverSqueezeMs: 25_000, nextHandMs: 30_000, runoutMs: 900, deck: () => [...squeezeTop, ...newDeck().filter(c => !squeezeTop.includes(c))] };
  const js = await bundle();
  const srv = await startServer(js);
  const browsers = [], logs = [];
  const open = async user => {
    const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome', args: ['--autoplay-policy=no-user-gesture-required'] });
    browsers.push(browser);
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
    page.on('pageerror', e => logs.push({ user, text: String(e.message).slice(0, 300) }));
    page.__sent = [];
    page.on('websocket', ws => ws.on('framesent', f => { try { const m = JSON.parse(f.payload); page.__sent.push({ type: m.type, at: Date.now() }); } catch {} }));
    await page.addInitScript(audioProbe);
    await page.addInitScript(nick => { let v; Object.defineProperty(window, '__friendsTableE2E', { configurable: true, get: () => v, set: x => { v = x && { ...x, nickname: nick }; } }); }, '테스터' + user);
    await page.goto(`${srv.origin}/?user=${user}`); await page.waitForFunction(() => !!window.e2e && window.e2e.audio.loaded);
    return page;
  };
  try {
    const A = await open('A'), B = await open('B');
    await A.getByRole('button', { name: '방 만들기' }).click();
    const code = await until(() => A.evaluate(() => window.e2e.room.room?.code));
    await B.getByRole('textbox', { name: '초대 코드' }).fill(code);
    await B.getByRole('button', { name: '방 입장' }).click();
    await until(() => B.evaluate(() => window.e2e.room.status === 'connected' && !!window.e2e.room.room));
    await sit(A, 1); await until(() => A.evaluate(() => window.e2e.room.room.players.find(p => p.id === window.e2e.room.playerId)?.seat === 0));
    await sit(B, 2);
    await inMenu(A, async () => { const ok = A.getByRole('button', { name: '승인', exact: true }).first(); await ok.waitFor(); await ok.click(); await sleep(250); });
    await until(() => B.evaluate(() => window.e2e.room.room.players.find(p => p.id === window.e2e.room.playerId)?.seat === 1));
    const chips0 = await A.evaluate(() => window.e2e.room.room.players.reduce((s, p) => s + (p.stack ?? 0), 0));
    const ids = { [await A.evaluate(() => window.e2e.room.playerId)]: A, [await B.evaluate(() => window.e2e.room.playerId)]: B };
    await A.getByRole('button', { name: '홀덤 시작' }).click();
    const hand = () => view(A).then(v => v.hand);
    await until(async () => (await hand())?.actorId && (await hand()).street === 'preflop');
    for (const kind of ['allIn', 'fast']) { const h = await hand(); const r = h.revision; await act(ids[h.actorId], kind); await until(async () => (await hand()).revision > r); }
    const sq = await until(async () => { const h = await hand(); return h.runout?.phase === 'squeezing' ? h.runout.playerId : null; }, 15_000);
    const squeezer = ids[sq], watcher = squeezer === A ? B : A;
    await squeezer.getByTestId('river-squeeze').waitFor();
    await sleep(400); // the runout's own deal / board sounds are done
    const before = (await plays(squeezer)).length, sentBefore = squeezer.__sent.filter(m => m.type === 'revealRiver').length;
    const pressAt = await squeezer.evaluate(() => performance.now());
    await squeezer.getByRole('button', { name: '모두에게 리버 공개' }).click();
    await until(async () => (await hand()).board === 5, 8000);
    await until(() => watcher.evaluate(() => window.e2e.room.room.holdem.board.length === 5), 8000);
    await sleep(700);
    const after = (await plays(squeezer)).slice(before).filter(x => x.t >= pressAt);
    const ui = after.filter(x => x.name === 'ui-click').length;
    const river = after.filter(x => x.name === 'deal-user').length;
    check('C81-02 manual river reveal: no UI click', ui === 0, { ui, after: after.map(x => x.name) });
    check('C81-02 manual river reveal: one riverReveal game sound', river === 1, { river });
    check('C81-02 one revealRiver request sent', squeezer.__sent.filter(m => m.type === 'revealRiver').length - sentBefore === 1);
    check('C81-02 the other player sees the river (board 5)', await watcher.evaluate(() => window.e2e.room.room.holdem.board.length) === 5);
    const done = await until(async () => { const v = await A.evaluate(() => window.e2e.room.room.holdem); return v.street === 'complete' ? v : null; }, 15_000);
    const chips1 = await A.evaluate(() => window.e2e.room.room.players.reduce((s, p) => s + (p.stack ?? 0), 0));
    check('C81-02 hand settles, chips conserved', done.payouts.reduce((s, p) => s + p.amount, 0) > 0 && chips1 === chips0, { chips0, chips1 });
    await sleep(600);
    check('C81-02 other game sounds still requested (pot collect after the reveal)', (await plays(squeezer)).slice(before).some(x => x.name === 'pot-collect'));
    check('no page errors', logs.length === 0, logs);
  } catch (e) { check('run completed', false, String(e.stack || e)); }
  finally {
    for (const b of browsers) await b.close().catch(() => {});
    srv.close();
    fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ results, finishedAt: new Date().toISOString() }, null, 2));
    const failed = results.filter(r => !r.ok).length;
    console.log(`${results.length - failed}/${results.length} PASS`);
    process.exit(failed ? 1 : 0);
  }
})();

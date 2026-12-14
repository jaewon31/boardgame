// 8-2 UX review driver (read-only review tool; evidence for README.md, not a test). Usage from the repo root:
//   ONLY=3,2,6,10 node docs/verification/8-2/ux-review/claude/review-8-2.cjs   (raw frames → .qa-web/ux-review-8-2/)
// Plays real hands through the UI on 2 / 3 / 6 / 10-seat tables (PC 1280, mobile 390, 320), samples every
// animation frame in each page (motion elements, board faces, WINNER, sounds) and films key moments with the
// Chrome DevTools screencast (every painted frame + timestamp). Output: OUT/<scenario>/...
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module'), { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '../../../../..');
const OUT = process.env.OUT || path.join(root, '.qa-web/ux-review-8-2');
const e2eSrc = fs.readFileSync(path.join(root, 'scripts/test-motion-8-2-e2e.cjs'), 'utf8');
const harnessFile = path.join(root, 'scripts/test-game-e2e.cjs');
const src = fs.readFileSync(harnessFile, 'utf8');
// Same harness patches as the 8-2 E2E (10 users, lobby options, bundled fonts).
const fontFaces = new Function('fs', 'path', 'root', e2eSrc.slice(e2eSrc.indexOf('function fontFaces() {'), e2eSrc.indexOf('const harness = new Module')) + 'return fontFaces;')(fs, path, root);
const head = src.slice(0, src.indexOf('(async () => {'))
  .replace('attachLobby(server, {', 'attachLobby(server, { ...(globalThis.__play75Lobby ?? {}),')
  .replace("const USERS = ['A', 'B', 'C', 'D'];", "const USERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];")
  .replace('<style>html,body,#root{', '<style>' + fontFaces() + 'html,body,#root{')
  + '\nmodule.exports = { bundle, startServer, chromium, act, sit, inMenu, sleep };';
const harness = new Module(harnessFile, module); harness.filename = harnessFile; harness.paths = Module._nodeModulePaths(path.join(root, 'scripts'));
harness._compile(head, harnessFile);
const { bundle, startServer, chromium, act, sit, inMenu, sleep } = harness.exports;
// The 8-2 E2E's frame sampler, verbatim.
const probe = new Function(e2eSrc.slice(e2eSrc.indexOf('function probe() {'), e2eSrc.indexOf('\nconst plays')) + '\nreturn probe;')();
const audioDir = path.join(root, 'apps/mobile/assets/audio');
const NAMES = Object.fromEntries(fs.readdirSync(audioDir).filter(f => f.endsWith('.wav')).map(f => [fs.readFileSync(path.join(audioDir, f)).toString('base64').slice(0, 200), f.replace('.wav', '')]));

const until = async (fn, ms = 20_000, step = 30) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('timeout: ' + fn.toString().slice(0, 140)); await sleep(step); } };
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const { newDeck } = await import(pathToFileURL(path.join(root, 'apps/server/src/holdem/cards.ts')).href);
  const holes = ['2d', '3d', '4d', '5d', '2h', '3h', '4h', '5h', '2s', '3s', '4s', '5s', '6d', '7d', '8d', '6h', '7h', '8h', '6s', '7s'];
  const royal = n => { const top = [...holes.slice(0, n * 2), '9d', '10c', '11c', '12c', '9h', '13c', '9s', '14c']; return [...top, ...newDeck().filter(c => !top.includes(c))]; };
  const env = { deck: () => newDeck() };
  // Production timing except the waits that only stretch a test: runout 2000 / squeeze 15000 / next hand 5000 are the defaults.
  globalThis.__play75Lobby = { nextHandMs: Number(process.env.NEXT_MS || 5000), runoutMs: 2000, riverSqueezeMs: Number(process.env.SQUEEZE_MS || 4000), turnMs: 60_000, deck: () => env.deck() };
  const js = await bundle();
  const browser = await chromium.launch({ headless: true, channel: 'chrome', args: ['--autoplay-policy=no-user-gesture-required'] });
  const report = { scenarios: [] };
  const scenarios = (process.env.ONLY || '3,2,6,10').split(',').map(Number);

  for (const n of scenarios) {
    const dir = path.join(OUT, `t${n}`); fs.mkdirSync(dir, { recursive: true });
    const srv = await startServer(js);
    const users = 'ABCDEFGHIJ'.slice(0, n).split('');
    // Filmed viewers: A PC 1280×800 (host), B mobile 390×844, C 320×640 (2 seats: A PC + B 320).
    const vp = u => n === 2 ? (u === 'A' ? { width: 1280, height: 800 } : { width: 320, height: 640 })
      : u === 'A' ? { width: 1280, height: 800 } : u === 'B' ? { width: 390, height: 844 } : u === 'C' ? { width: 320, height: 640 } : { width: 360, height: 740 };
    const filmed = n === 2 ? ['A', 'B'] : ['A', 'B', 'C'];
    const pages = {}, errors = [];
    for (const u of users) {
      const v = vp(u);
      const page = await (await browser.newContext({ viewport: v, deviceScaleFactor: v.width <= 430 ? 2 : 1 })).newPage();
      page.on('pageerror', e => errors.push({ u, e: String(e.message).slice(0, 200) }));
      await page.addInitScript(probe);
      await page.addInitScript(() => { window.__series = true; });
      await page.addInitScript(nick => { let v; Object.defineProperty(window, '__friendsTableE2E', { configurable: true, get: () => v, set: x => { v = x && { ...x, nickname: nick }; } }); }, '테스터' + u);
      await page.goto(`${srv.origin}/?user=${u}`); await page.waitForFunction(() => !!window.e2e && window.e2e.audio.loaded);
      page.__user = u; pages[u] = page;
    }
    const A = pages.A;
    const roomOf = p => p.evaluate(() => window.e2e.room.room);
    const handOf = async p => (await roomOf(p))?.holdem;
    if (n > 6) await A.evaluate(n => window.e2e.enter({ type: 'create', nickname: '테스터A', game: 'holdem', maxPlayers: n }), n);
    else await A.getByRole('button', { name: '방 만들기' }).click();
    const code = await until(() => A.evaluate(() => window.e2e.room.room?.code));
    for (const u of users.slice(1)) { const p = pages[u]; await p.getByRole('textbox', { name: '초대 코드' }).fill(code); await p.getByRole('button', { name: '방 입장' }).click(); await until(() => p.evaluate(() => window.e2e.room.status === 'connected' && !!window.e2e.room.room)); }
    await sit(A, 1);
    for (let i = 1; i < n; i++) await sit(pages[users[i]], i + 1);
    await inMenu(A, async () => { for (;;) { const ok = A.getByRole('button', { name: '승인', exact: true }); if (!(await ok.count())) break; await ok.first().click(); await sleep(250); } });
    await until(async () => (await roomOf(A)).players.filter(p => p.seat !== null && p.seat !== undefined).length === n);
    const idOf = {}; for (const u of users) idOf[await pages[u].evaluate(() => window.e2e.room.playerId)] = u;
    const pageOf = id => pages[idOf[id]];

    // ── filming (CDP screencast) ──
    const films = [];
    const film = async (label, ms, fn) => {
      const sessions = [];
      for (const u of filmed) {
        const s = await pages[u].context().newCDPSession(pages[u]); const frames = [];
        s.on('Page.screencastFrame', f => { frames.push({ ts: f.metadata.timestamp * 1000, data: f.data }); s.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
        const v = vp(u);
        await s.send('Page.startScreencast', { format: 'jpeg', quality: 72, maxWidth: v.width, maxHeight: v.height, everyNthFrame: 1 });
        const origin = await pages[u].evaluate(() => performance.timeOrigin);
        sessions.push({ u, s, frames, origin });
      }
      const t0 = Date.now();
      const r = await fn();
      const rest = ms - (Date.now() - t0); if (rest > 0) await sleep(rest);
      for (const x of sessions) {
        await x.s.send('Page.stopScreencast').catch(() => {}); await x.s.detach().catch(() => {});
        const d = path.join(dir, 'film', label, x.u); fs.mkdirSync(d, { recursive: true });
        // perf-clock timestamp of each frame (same clock as the sampler)
        const list = x.frames.map((f, i) => { const file = `${String(i).padStart(4, '0')}.jpg`; fs.writeFileSync(path.join(d, file), Buffer.from(f.data, 'base64')); return { file, t: +(f.ts - x.origin).toFixed(1) }; });
        fs.writeFileSync(path.join(d, 'frames.json'), JSON.stringify(list));
        films.push({ label, user: x.u, frames: list.length, fps: list.length > 1 ? +(1000 * (list.length - 1) / (list.at(-1).t - list[0].t)).toFixed(1) : 0 });
      }
      return r;
    };
    // Actions: the actor's page clicks its own buttons (real UI).
    const turn = async (decide, label) => {
      const h = await handOf(A); if (!h || !h.actorId || h.street === 'complete' || h.runout) return false;
      const kind = decide(h, idOf[h.actorId]); if (kind === 'stop') return false;
      const pg = pageOf(h.actorId);
      if (kind === 'raise') { await pg.getByRole('button', { name: /금액 선택$/ }).click(); await pg.getByTestId('raise-confirm').click(); }
      else if (kind === 'allIn' && !(await pg.getByRole('button', { name: /금액 선택$/ }).count())) await act(pg, 'call');
      else if (kind === 'allIn') { await pg.getByRole('button', { name: /금액 선택$/ }).click(); await pg.getByRole('button', { name: '올인', exact: true }).last().click(); await pg.getByRole('button', { name: '올인', exact: true }).last().click(); }
      else await act(pg, kind);
      await until(async () => { const x = await handOf(A); return x.revision > h.revision || x.id !== h.id; });
      return { u: idOf[h.actorId], kind, street: h.street };
    };
    const playOut = async (decide, label, max = 80) => { const acts = []; for (let i = 0; i < max; i++) { const a = await turn(decide, label); if (!a) break; acts.push(a); await sleep(Number(process.env.THINK_MS || 450)); } return acts; };
    const waitComplete = () => until(async () => (await handOf(A))?.street === 'complete', 60_000);
    const waitNext = async id => until(async () => { const h = await handOf(A); return h && h.id !== id && h.street === 'preflop'; }, 30_000);
    const handLog = [];
    const startHand = async () => { await A.getByRole('button', { name: '홀덤 시작' }).click(); await until(async () => (await handOf(A))?.street === 'preflop'); };
    const tag = async label => { const h = await handOf(A); handLog.push({ label, hand: h.id, at: await Promise.all(filmed.map(async u => [u, await pages[u].evaluate(() => performance.now())])) }); return h; };

    if (n === 3) {
      // H1 normal: blinds → raise / call / call → flop (collect) → checks → turn bet / call / fold → river checks → showdown.
      env.deck = () => newDeck();
      let h = await film('h1-preflop', 0, async () => { await startHand(); await sleep(900); return tag('h1'); });
      await film('h1-preflop-betting', 0, () => playOut((x, u) => x.street === 'preflop' ? (u === 'A' ? 'raise' : 'call') : 'stop', 'pre', 3).catch(() => {}));
      // the closing call is in the loop above; continue on flop
      const bet = x => Math.max(...x.players.map(p => p.roundBet)) > 0;
      const dec = (x, u) => x.street === 'turn' ? (!bet(x) ? 'raise' : u === 'B' ? 'fold' : 'call') : 'call';
      await film('h1-to-showdown', 0, async () => { await playOut(dec, 'post'); await waitComplete(); await sleep(2600); });
      // Rebuy B 500 between hands (approved) → lights at the next hand; stacks now differ for the all-in hand.
      const bId = Object.keys(idOf).find(k => idOf[k] === 'B');
      await pages.B.evaluate(() => window.e2e.room.requestRebuy(500));
      await until(async () => (await roomOf(A)).rebuyRequests.length === 1);
      await A.evaluate(id => window.e2e.room.resolveRebuyRequest(id, true), (await roomOf(A)).rebuyRequests[0].id);
      // H2: all-in preflop + call → runout + river squeeze → showdown → payout (+ rebuy light at hand start).
      env.deck = () => newDeck();
      await film('h2-start-rebuy', 2200, async () => { await waitNext(h.id); return tag('h2'); });
      // H2: fold win (raise, fold, fold).
      h = await handOf(A);
      await film('h2-fold-win', 0, async () => { await playOut(x => Math.max(...x.players.map(p => p.roundBet)) > 20 ? 'fold' : 'raise', 'fold'); await waitComplete(); await sleep(1500); });
      await waitNext(h.id); h = await tag('h3');
      await film('h3-allin-runout', 0, async () => {
        await playOut((x, u) => u === 'B' ? 'allIn' : 'call', 'allin');
        await waitComplete(); await sleep(2600);
      });
    } else if (n === 2) {
      // Heads-up: H1 check / call down to showdown, H2 shove + call (runout), on PC + 320.
      env.deck = () => newDeck();
      let h = await film('h1', 0, async () => { await startHand(); await sleep(600); const x = await tag('h1'); await playOut(() => 'call', 'hu'); await waitComplete(); await sleep(2600); return x; });
      await waitNext(h.id); h = await tag('h2');
      await film('h2-allin', 0, async () => { await playOut(() => 'allIn', 'hu-allin'); await waitComplete(); await sleep(2600); });
    } else if (n === 6) {
      // Six seats, royal board (every live player splits): raise + 5 calls → 6 collects; flop bet / raise / calls; an all-in + calls → runout → 6-way split.
      env.deck = () => royal(6);
      let h = await film('h1-preflop', 0, async () => { await startHand(); await sleep(600); const x = await tag('h1'); await playOut((x, u) => x.street === 'preflop' ? (u === 'D' ? 'raise' : 'call') : 'stop', 'pre', 6).catch(() => {}); await sleep(900); return x; });
      await film('h1-flop-allin-split', 0, async () => { await playOut((x, u) => u === 'C' ? 'allIn' : 'call', 'post'); await waitComplete(); await sleep(2800); });
    } else if (n === 10) {
      // Ten seats on 320 / PC: blinds; two all-ins back to back (splash replace + two seat lights); everyone calls; runout; 10-way royal split.
      env.deck = () => royal(10);
      await film('h1-blinds', 1500, async () => { await startHand(); return tag('h1'); });
      await film('h1-allins-split', 0, async () => {
        let shoves = 0; await playOut((x, u) => (u === 'D' || u === 'E') && shoves++ < 2 ? 'allIn' : 'call', 'ten');
        await waitComplete(); await sleep(3200);
      });
    }
    // Collect samples.
    const data = {};
    for (const u of users) data[u] = await pages[u].evaluate(() => ({ motion: window.__motion, board: window.__board, plays: window.__plays, complete: window.__complete, winner: window.__winner, origin: performance.timeOrigin }));
    for (const u of users) data[u].plays = data[u].plays.map(x => ({ t: +x.t.toFixed(1), name: NAMES[x.key] ?? '?' }));
    const room = await roomOf(A);
    fs.writeFileSync(path.join(dir, 'samples.json'), JSON.stringify({ n, users, vp: Object.fromEntries(users.map(u => [u, vp(u)])), idOf, handLog, films, errors, data }));
    report.scenarios.push({ n, films, errors, hands: room.holdem?.number });
    log(`t${n}: done · films ${films.map(f => `${f.label}/${f.user}:${f.frames}f@${f.fps}`).join(' ')} · errors ${errors.length}`);
    for (const u of users) await pages[u].context().close();
    srv.close();
  }
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
  await browser.close();
  process.exit(0);
})().catch(e => { console.error('FAILED', e.stack); process.exit(1); });

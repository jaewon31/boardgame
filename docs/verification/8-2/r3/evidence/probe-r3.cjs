// 8-2 R3: the three cases of the Codex final probe (../../codex-final/evidence/probe.cjs, kept unchanged), with the
// expected results asserted instead of the observed defects. `node probe-r3.cjs [<apps/mobile/src>]` — default: this
// work tree. Prints observed vs expected per case; exit code 1 when any case differs.
const path = require('node:path');
const src = path.resolve(process.argv[2] || path.join(__dirname, '../../../../../apps/mobile/src')) + '/services/';
const { AudioScheduler } = require(src + 'audioScheduler.ts');
const { TableMotionTracker } = require(src + 'tableMotion.ts');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let failed = 0;
const report = (name, observed, expected) => { const ok = same(observed, expected); if (!ok) failed++; console.log(JSON.stringify({ case: name, ok, expected, observed })); };
(async () => {
  // C82-F01: pot voice not ready at the 400 ms payout, ready at 650 ms.
  let now = 0, potReady = false; const played = [], end = {};
  const scheduler = new AudioScheduler({ player: sound => ({ isLoaded: sound !== 'potCollect' || potReady, pause() {}, async seekTo() {}, play() { played.push([sound, now]); } }),
    gain: () => 1, onEnd: (sound, done) => (end[sound] = done, () => {}), error() {}, trace() {} }, () => now);
  const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
  scheduler.setEnabled(true);
  scheduler.enqueue([{ id: 'h:12:potCollect', sound: 'potCollect', waitFor: 'payout' }, { id: 'h:12:victory', sound: 'victory' }]);
  scheduler.release('h', 400);
  now = 399; scheduler.tick(); await flush();
  const at399 = [...played];
  now = 400; scheduler.tick(); await flush();
  now = 650; potReady = true; end.victory?.(); scheduler.tick(); await flush();
  for (now = 666; now <= 2000; now += 16) { scheduler.tick(); await flush(); }
  report('C82-F01 pot not ready at payout (400), ready at 650', { at399, played }, { at399: [], played: [['victory', 400]] });
  scheduler.cancel();
  // C82-F03: same rebuy total after a chip reset in the same room.
  const tracker = new TableMotionTracker();
  const buyState = paidIn => ({ code: 'REBUY', holdem: null, settings: { startingChips: 1000 }, players: [{ id: 'a', seat: 0, paidIn, stack: paidIn }] });
  report('C82-F03 paidIn 1000 → 1500 → 1000 → 1500', [1000, 1500, 1000, 1500].map((paid, i) => tracker.update(buyState(paid), true, i * 1000).flashes.length), [0, 1, 0, 1]);
  // C82-F02: split pots — the snapshot as the R3 server sends it (pots[].awards).
  const t = new TableMotionTracker();
  const hp = (id, stack, totalBet) => ({ id, stack, roundBet: 0, totalBet, allIn: false, folded: false });
  const hand = { id: 'split', number: 1, revision: 8, street: 'river', players: [hp('a', 900, 960), hp('b', 0, 1580), hp('c', 0, 1580)], board: ['10c', '11c', '12c', '13c', '14c'] };
  const room = holdem => ({ code: 'ROOM', holdem, players: [], settings: { startingChips: 1000 } });
  t.update(room(hand), true, 0);
  const pots = [{ amount: 2880, winnerIds: ['a', 'b', 'c'], awards: [960, 960, 960] }, { amount: 1240, winnerIds: ['b', 'c'], awards: [620, 620] }];
  const payouts = [{ playerId: 'a', amount: 960 }, { playerId: 'b', amount: 1580 }, { playerId: 'c', amount: 1580 }];
  t.update(room({ ...hand, revision: 9, street: 'complete', pots, payouts }), true, 100);
  const award = t.armPayout({ handId: 'split', boardCount: 5, holePending: false, board: {} }, 100);
  const amounts = award.flights.map(f => f.amount), per = {};
  for (const f of award.flights) per[f.playerId] = (per[f.playerId] ?? 0) + f.amount;
  report('C82-F02 split pot chip amounts', { amounts, perPlayer: per, total: amounts.reduce((s, v) => s + v, 0) },
    { amounts: [960, 960, 960, 620, 620], perPlayer: { a: 960, b: 1580, c: 1580 }, total: 4120 });
  console.log(JSON.stringify({ src: path.relative(process.cwd(), src) || src, failed }));
  process.exitCode = failed ? 1 : 0;
})();

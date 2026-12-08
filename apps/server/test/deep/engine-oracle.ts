// Deep check (manual, not part of `npm test`): independent payout oracle for the Hold'em engine.
// Formalised from the Codex 7-1-1 independent check (docs/verification/7-1-1/codex/r1/engine.mjs); the random
// stream, the action policy and every assertion are unchanged, so a run with the same seed and hand count
// reproduces the recorded results (seed 710048, 2,000 hands: 20,163 actions, 5,120 restores).
//
//   node apps/server/test/deep/engine-oracle.ts [--seed 710048] [--hands 2000] [--out result.json]
//
// What is independent: the payout of every completed hand is recomputed here from the players' contributions
// (contribution levels, eligible non-folded players, odd chips clockwise from the dealer), never through the
// engine's pot structure or settlement code. LIMITATION: hand ranking uses the shared `evaluate`, the same
// evaluator the engine uses; a ranking bug common to both is not detected here (ranking has its own tests).
// Also checked on every step: chip conservation, safe integers, hidden hole cards, a refused intruder action
// leaves the hand unchanged, and checkpoint/restore round trips (every 7th step).
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import type { Card } from '@boardgame/shared';
import { HoldemHand, type PlayerSeed } from '../../src/holdem/hand.ts';
import { evaluate, newDeck } from '../../src/holdem/cards.ts';

const { values } = parseArgs({ options: { seed: { type: 'string', default: '710048' }, hands: { type: 'string', default: '2000' }, out: { type: 'string' } } });
const startSeed = Number(values.seed), hands = Number(values.hands);
if (!Number.isSafeInteger(startSeed) || startSeed < 0 || startSeed > 0xffffffff) throw new Error('--seed must be an integer 0..4294967295');
if (!Number.isSafeInteger(hands) || hands < 1) throw new Error('--hands must be a positive integer');

let state = startSeed;
const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
const report = { seed: startSeed, handsRequested: hands, hands: 0, actions: 0, restores: 0, multiPotHands: 0, maxPots: 0, nearLimit: 0,
  splitPots: 0, oddPots: 0, refunds: 0, maxStack: 0, samples: [] as Array<{ hands: number; heap: number }>, elapsedMs: 0,
  evaluatorShared: true, failure: undefined as undefined | Record<string, unknown> };
const begin = performance.now();
// Reproduction data of the hand being played (printed on failure).
let current: { hand: number; step: number; players: PlayerSeed[]; dealerIndex: number; deck: Card[]; actions: string[] } | undefined;

try {
  for (let run = 0; run < hands; run++) {
    const n = run % 3 === 0 ? 10 : 2 + Math.floor(random() * 9), deck = newDeck();
    for (let i = 51; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
    const seeds: PlayerSeed[] = Array.from({ length: n }, (_, i) => ({ id: String(i), nickname: 'P' + i,
      stack: run % 4 === 0 ? 1000001 + Math.floor(random() * 2000000) : run % 4 === 1 ? 1000000000 + Math.floor(random() * 2000000000) : 20 + Math.floor(random() * (90000000000 / n)) }));
    if (run % 4 === 3) { const sum = seeds.reduce((s, p) => s + p.stack, 0); seeds[0].stack += 100000000000 - sum; report.nearLimit++; }
    report.maxStack = Math.max(report.maxStack, ...seeds.map(p => p.stack));
    const total = seeds.reduce((s, p) => s + p.stack, 0);
    current = { hand: run + 1, step: 0, players: structuredClone(seeds), dealerIndex: run % n, deck: [...deck], actions: [] };
    let h = new HoldemHand(seeds, { deck, dealerIndex: run % n });
    for (let step = 0; !h.complete && step < 250; step++) {
      current.step = step;
      const v = h.viewFor('spectator');
      assert.equal(v.players.reduce((s, p) => s + p.stack, 0) + v.pot, total, 'chips conserved');
      for (const p of v.players) if (!p.revealed) assert.equal(p.cards, null, 'unrevealed hole cards hidden');
      for (const p of h.players) for (const k of ['stack', 'roundBet', 'totalBet'] as const) assert.ok(Number.isSafeInteger(p[k]) && p[k] >= 0, k + ' is a safe non-negative integer');
      assert.ok(Number.isSafeInteger(v.pot));
      const before = h.checkpoint();
      assert.throws(() => h.act('intruder', 'allIn')); assert.deepEqual(h.checkpoint(), before, 'a refused action changes nothing');
      if (v.runout) { h.timeout(); current.actions.push('timeout'); }
      else {
        const id = h.actorId!, l = h.legalFor(id)!, r = random();
        if (l.canAllIn && r < .33) { h.act(id, 'allIn'); current.actions.push(id + ':allIn'); }
        else if (r < .45) { h.act(id, 'fold'); current.actions.push(id + ':fold'); }
        else if (l.canRaise && l.minRaiseTo <= l.maxRaiseTo && r < .6) { h.act(id, 'raise', l.minRaiseTo); current.actions.push(id + ':raise:' + l.minRaiseTo); }
        else { const a = l.canCheck ? 'check' : 'call'; h.act(id, a); current.actions.push(id + ':' + a); }
        report.actions++;
      }
      if (step % 7 === 0) { const restored = HoldemHand.restore(h.checkpoint()); assert.deepEqual(restored.viewFor('spectator'), h.viewFor('spectator'), 'restore round trip'); h = restored; report.restores++; }
    }
    assert.ok(h.complete, 'hand completes within 250 steps');
    const v = h.viewFor('spectator');
    assert.equal(h.players.reduce((s, p) => s + p.stack, 0), total);
    assert.ok(h.players.every(p => Number.isSafeInteger(p.stack) && p.stack >= 0));
    // Independent contribution-level award calculation (shares the evaluator only, never the pot structure or finish).
    const players = h.players, awards = new Map(players.map(p => [p.id, 0]));
    const levels = [...new Set(players.map(p => p.totalBet))].filter(x => x > 0).sort((a, b) => a - b);
    const showdown = h.checkpoint().showdown;
    let prev = 0;
    for (const level of levels) {
      const contributors = players.filter(p => p.totalBet >= level), eligible = contributors.filter(p => !p.folded), amount = (level - prev) * contributors.length;
      prev = level;
      if (!eligible.length) continue;
      const scores = eligible.map(p => showdown ? evaluate([...p.hole, ...v.board]).score : 0), best = Math.max(...scores);
      const winners = eligible.filter((_, i) => scores[i] === best)
        .sort((a, b) => (players.indexOf(a) - h.dealerIndex - 1 + n) % n - (players.indexOf(b) - h.dealerIndex - 1 + n) % n);
      winners.forEach((p, i) => awards.set(p.id, awards.get(p.id)! + Math.floor(amount / winners.length) + (i < amount % winners.length ? 1 : 0)));
    }
    for (const p of players) assert.equal(v.payouts.find(x => x.playerId === p.id)?.amount ?? 0, awards.get(p.id), 'payout of ' + p.id + ' = independent award');
    report.splitPots += v.pots.filter(p => p.winnerIds.length > 1).length;
    report.oddPots += v.pots.filter(p => p.amount % p.winnerIds.length !== 0).length;
    report.refunds += v.refunds.length;
    for (const x of [...v.pots, ...v.payouts, ...v.refunds]) assert.ok(Number.isSafeInteger(x.amount));
    const end = h.checkpoint(); h.timeout(); assert.deepEqual(h.checkpoint(), end, 'a completed hand ignores timers');
    report.hands++; report.maxPots = Math.max(report.maxPots, v.pots.length); if (v.pots.length > 1) report.multiPotHands++;
    if (run % 200 === 0) report.samples.push({ hands: run + 1, heap: process.memoryUsage().heapUsed });
  }
} catch (error) {
  const err = error as Error;
  report.failure = { message: err.message, stack: err.stack?.split('\n').slice(0, 6).join('\n'),
    reproduce: `node apps/server/test/deep/engine-oracle.ts --seed ${startSeed} --hands ${current?.hand ?? 1}`, hand: current };
  process.exitCode = 1;
}
report.elapsedMs = Math.round(performance.now() - begin);
if (values.out) writeFileSync(values.out, JSON.stringify(report, null, 2));
const { samples, failure, ...summary } = report;
console.log(JSON.stringify(failure ? { ...summary, failure } : summary, null, 2));
console.log(failure ? `ENGINE ORACLE FAIL at hand ${current?.hand} step ${current?.step} (seed ${startSeed})` : `ENGINE ORACLE PASS: ${report.hands} hands, seed ${startSeed}`);

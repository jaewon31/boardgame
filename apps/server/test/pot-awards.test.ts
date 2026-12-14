// 8-2 R3 (C82-F02): the settlement records each winner's paid share of each pot (`pots[].awards`) for the payout
// motion. The settlement itself (pots, odd chips, payouts, stacks, refunds) is unchanged; these tests check the recorded
// shares against it, and that saved hands without the field still restore and show as before.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Card, HoldemView } from '@boardgame/shared';
import { newDeck } from '../src/holdem/cards.ts';
import { HoldemHand } from '../src/holdem/hand.ts';

const deckStarting = (first: string[]): Card[] => [...first as Card[], ...newDeck().filter(c => !first.includes(c))];
/** Four players' hole cards, then a royal flush board: every live player ties. */
const ROYAL_BOARD_4 = deckStarting(['2h', '3h', '4h', '5h', '2d', '3d', '4d', '5d', '6h', '14s', '13s', '12s', '6d', '11s', '7h', '10s']);
function allInHand(hand: HoldemHand, foldIds: string[] = []) {
  for (let guard = 0; hand.actorId && guard < 100; guard++) {
    const id = hand.actorId, legal = hand.legalFor(id)!;
    if (foldIds.includes(id)) hand.act(id, 'fold');
    else if (legal.canAllIn) hand.act(id, 'allIn');
    else hand.act(id, legal.canCheck ? 'check' : 'call');
  }
  for (let guard = 0; !hand.complete && guard < 20; guard++) hand.timeout();
}
/** Recorded shares agree with the settlement: per pot, per player, in total; odd chips first in winner order. */
function assertShares(v: HoldemView) {
  const perPlayer = new Map<string, number>();
  for (const pot of v.pots) {
    assert.ok(pot.awards, 'every settled pot records its shares');
    assert.equal(pot.awards!.length, pot.winnerIds.length);
    assert.equal(pot.awards!.reduce((s, a) => s + a, 0), pot.amount, 'the shares add up to the pot');
    const low = Math.floor(pot.amount / pot.winnerIds.length);
    pot.awards!.forEach((a, i) => assert.equal(a, low + (i < pot.amount % pot.winnerIds.length ? 1 : 0), 'odd chips go to the first winners in order'));
    pot.winnerIds.forEach((w, i) => perPlayer.set(w, (perPlayer.get(w) ?? 0) + pot.awards![i]));
  }
  assert.deepEqual(Object.fromEntries(perPlayer), Object.fromEntries(v.payouts.map(p => [p.playerId, p.amount])), 'per player: the same as payouts');
}

test('C82-F02 server: split main pot with odd chips, a side pot, dead money, one player in three pots — shares as paid', () => {
  // Dealer 0, SB 1 (folds after posting 10: dead money), BB 2, UTG 3. Royal board: every live player ties.
  const hand = new HoldemHand([{ id: 'd', nickname: 'D', stack: 2001 }, { id: 'sb', nickname: 'SB', stack: 5000 },
    { id: 'bb', nickname: 'BB', stack: 3002 }, { id: 'utg', nickname: 'UTG', stack: 1001 }], { dealerIndex: 0, deck: ROYAL_BOARD_4 });
  allInHand(hand, ['sb']);
  const v = hand.viewFor('');
  assert.ok(hand.complete);
  // The blind level with SB's dead 10: 40 over three — 14 / 13 / 13, the odd chip to BB (first clockwise from the button).
  assert.deepEqual(v.pots[0], { amount: 40, winnerIds: ['bb', 'utg', 'd'], awards: [14, 13, 13] });
  assert.deepEqual(v.pots[1], { amount: 2973, winnerIds: ['bb', 'utg', 'd'], awards: [991, 991, 991] });
  // Side pot between BB and D: both receive from three pots. BB's uncalled 1,001 is not in any pot.
  assert.deepEqual(v.pots[2], { amount: 2000, winnerIds: ['bb', 'd'], awards: [1000, 1000] });
  assert.deepEqual(v.payouts.map(p => [p.playerId, p.amount]), [['bb', 2005], ['utg', 1004], ['d', 2004]]);
  assertShares(v);
  assert.equal(v.pots.reduce((s, p) => s + p.amount, 0), v.payouts.reduce((s, p) => s + p.amount, 0));
});

test('C82-F02 server: single winners and several side pots — one share each, equal to the pot', () => {
  // Deal B,C,A twice; A=aces, B=kings, C=queens, dry board (holdem.test): A wins the main pot, B the side pot, C refunded.
  const deck = (...first: Card[]) => [...first, ...newDeck().filter(c => !first.includes(c))];
  const h = new HoldemHand([50, 100, 200].map((stack, i) => ({ id: String(i), nickname: `p${i}`, stack })),
    { deck: deck('13s', '12s', '14s', '13h', '12h', '14h', '9c', '2c', '4d', '7h', '10c', '8s', '11c', '3d') });
  h.act('0', 'allIn'); h.act('1', 'allIn'); h.act('2', 'call');
  for (let i = 0; h.viewFor('x').runout && i < 10; i++) h.timeout();
  const v = h.viewFor('0');
  assert.deepEqual(v.pots, [{ amount: 150, winnerIds: ['0'], awards: [150] }, { amount: 100, winnerIds: ['1'], awards: [100] }]);
  assertShares(v);
});

test('C82-F02 server: shares survive a checkpoint; a saved hand from before (no shares) restores and shows unchanged', () => {
  const hand = new HoldemHand([{ id: 'd', nickname: 'D', stack: 2001 }, { id: 'sb', nickname: 'SB', stack: 5000 },
    { id: 'bb', nickname: 'BB', stack: 3002 }, { id: 'utg', nickname: 'UTG', stack: 1001 }], { dealerIndex: 0, deck: ROYAL_BOARD_4 });
  allInHand(hand, ['sb']);
  const saved = hand.checkpoint();
  assert.deepEqual(HoldemHand.restore(saved).viewFor('').pots, hand.viewFor('').pots, 'restored with its shares');
  const old = structuredClone(saved);
  for (const pot of old.pots) delete (pot as { awards?: number[] }).awards;
  const restored = HoldemHand.restore(old).viewFor('');
  assert.deepEqual(restored.pots, hand.viewFor('').pots.map(({ amount, winnerIds }) => ({ amount, winnerIds })), 'older saved hand: no shares field (clients fall back)');
  assert.deepEqual(restored.payouts, hand.viewFor('').payouts);
  assert.ok(restored.pots.every(p => !('awards' in p)), 'no undefined key is sent');
});

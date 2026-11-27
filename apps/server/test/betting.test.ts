import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chipLabel, raisePresets } from '../../mobile/src/services/betting.ts';
import type { HoldemView } from '@boardgame/shared';
// FT-FEAT-009 preset policy (user spec 2026-11-27): preflop or facing a bet → 2x/3x/4x of the current
// street bet (BB preflop when unraised); after the flop with no bet → 1/3, 1/2, pot. Presets are street
// totals ("raise to"), clamped to the legal range. The earlier pot-raise/2.5BB formulas were replaced.
const players = (mine: number, other: number) => [{ id: 'me', roundBet: mine, folded: false }, { id: 'v', roundBet: other, folded: false }] as HoldemView['players'];
const hand = { street: 'flop', bigBlind: 20, pot: 200, players: players(20, 60), legal: { canRaise: true, canAllIn: true, canCheck: false, callAmount: 40, minRaiseTo: 100, maxRaiseTo: 1000 } } as HoldemView;
test('facing a bet: totals are multiples of the street bet (existing contribution included, never added on top) and stay within the maximum', () => {
  assert.deepEqual(raisePresets(hand).map(p => p.value), [120, 180, 240]);
  assert.equal(raisePresets({ ...hand, legal: { ...hand.legal!, maxRaiseTo: 80 } })[2].value, 80);
  const noBet = { ...hand, players: players(0, 0), legal: { ...hand.legal!, canCheck: true, callAmount: 0, minRaiseTo: 20 } } as HoldemView;
  assert.deepEqual(raisePresets(noBet).map(p => p.value), [67, 100, 200], '1/3, 1/2 and the pot when nobody has bet');
});
test('preflop shortcuts use the configured blind and respect a prior raise', () => {
  assert.deepEqual(raisePresets({ ...hand, street: 'preflop', players: players(0, 20) }).map(p => p.value), [100, 100, 100], 'min raise 100 lifts 2x/3x/4x BB');
  assert.deepEqual(raisePresets({ ...hand, street: 'preflop', players: players(0, 20), legal: { ...hand.legal!, minRaiseTo: 40 } }).map(p => p.value), [40, 60, 80]);
  assert.equal(chipLabel(25, 20, true), '1.25 BB');
  assert.deepEqual(raisePresets({ ...hand, legal: null }), []);
});

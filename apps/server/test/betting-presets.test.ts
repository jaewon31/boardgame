import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HoldemHand } from '../src/holdem/hand.ts';
// The web client's betting math, run against the real engine (same legal actions, same "raise to" totals).
import { checkRaise, raiseKind, raisePresets, raiseRange, streetBet } from '../../mobile/src/services/betting.ts';

const seeds = (stacks: number[]) => stacks.map((stack, i) => ({ id: `p${i}`, nickname: `P${i}`, stack }));
const chips = (hand: HoldemHand) => hand.players.reduce((s, p) => s + p.stack, 0) + hand.viewFor('').pot;
const view = (hand: HoldemHand) => hand.viewFor(hand.actorId!);
const preset = (hand: HoldemHand, label: string) => raisePresets(view(hand)).find(p => p.label === label)!;
/** Submit a preset exactly as the panel does: check it, then act('raise', total). */
function raiseWith(hand: HoldemHand, label: string) {
  const v = view(hand), p = preset(hand, label);
  const ok = checkRaise(p.value, v.legal!, false, v.bigBlind);
  assert.ok(ok.ok, `${label} ${p.value} is legal`);
  hand.act(hand.actorId!, 'raise', p.value);
  return p.value;
}

test('preflop: 2x/3x/4x of the big blind, then of the current raise; totals are what the engine records', () => {
  const hand = new HoldemHand(seeds([1000, 1000, 1000]), { dealerIndex: 0, smallBlind: 10, bigBlind: 20 });
  const start = chips(hand);
  assert.equal(raiseKind(view(hand)), 'raise');
  assert.deepEqual(raisePresets(view(hand)).map(p => [p.label, p.value]), [['2x', 40], ['3x', 60], ['4x', 80]]);
  const actor = hand.actorId!;
  assert.equal(raiseWith(hand, '3x'), 60);
  assert.equal(hand.viewFor(actor).players.find(p => p.id === actor)!.roundBet, 60, 'raise total, not added on top');
  // Facing a raise to 60: 2x = 120 (min re-raise is 100, so it is legal), 3x 180, 4x 240.
  assert.equal(streetBet(view(hand)), 60);
  assert.deepEqual(raisePresets(view(hand)).map(p => p.value), [120, 180, 240]);
  assert.equal(raiseRange(view(hand).legal!).min, 100, 'min re-raise = 60 + 40');
  raiseWith(hand, '2x');
  assert.equal(chips(hand), start, 'chips conserved');
});

test('postflop: no bet → 1/3, 1/2, pot (BET); facing a bet → 2x/3x/4x of that bet (RAISE)', () => {
  const hand = new HoldemHand(seeds([1000, 1000]), { dealerIndex: 0, smallBlind: 10, bigBlind: 20 });
  hand.act(hand.actorId!, 'call');
  hand.act(hand.actorId!, 'check');
  assert.equal(hand.viewFor('').street, 'flop');
  const v = view(hand);
  assert.equal(raiseKind(v), 'bet');
  assert.equal(v.pot, 40);
  // 1/3 of 40 = 13 and 1/2 = 20 are below the minimum bet (BB 20): moved up to it, shown and sent as 20.
  assert.deepEqual(raisePresets(v).map(p => [p.label, p.value, p.clamped]), [['1/3 팟', 20, true], ['1/2 팟', 20, false], ['팟', 40, false]]);
  assert.equal(raiseWith(hand, '팟'), 40);
  const facing = view(hand);
  assert.equal(raiseKind(facing), 'raise');
  assert.deepEqual(raisePresets(facing).map(p => [p.label, p.value]), [['2x', 80], ['3x', 120], ['4x', 160]]);
  raiseWith(hand, '4x');
  assert.equal(hand.viewFor('').players.reduce((s, p) => s + p.totalBet, 0) + hand.players.reduce((s, p) => s + p.stack, 0), 2000);
});

test('pot presets on a bigger pot, and presets clamped to all-in for a short stack', () => {
  const hand = new HoldemHand(seeds([1000, 150, 1000]), { dealerIndex: 0, smallBlind: 10, bigBlind: 20 });
  // Preflop: everyone calls → pot 60 on the flop.
  while (hand.viewFor('').street === 'preflop') hand.act(hand.actorId!, hand.legalFor(hand.actorId!)!.canCheck ? 'check' : 'call');
  const v = view(hand);
  assert.equal(v.pot, 60);
  assert.deepEqual(raisePresets(v).map(p => p.value), [20, 30, 60]);
  assert.equal(hand.actorId, 'p1', 'the short stack acts first after the flop');
  hand.act('p1', 'check');
  raiseWith(hand, '팟'); // P2 bets the pot (60)
  hand.act(hand.actorId!, 'call');
  // The short stack (130 behind) faces 60: 2x = 120 is legal, 3x/4x are moved down to its all-in total 130.
  assert.equal(hand.actorId, 'p1');
  const short = view(hand);
  assert.equal(short.legal!.maxRaiseTo, 130);
  assert.deepEqual(raisePresets(short).map(p => [p.value, p.clamped]), [[120, false], [130, true], [130, true]]);
});

test('short all-in that is not a full raise does not reopen raising; side pots settle and chips are conserved', () => {
  const hand = new HoldemHand(seeds([1000, 1000, 70]), { dealerIndex: 0, smallBlind: 10, bigBlind: 20 });
  const start = chips(hand);
  // P0 raises to 60 (3x), P1 calls, P2 (BB, 70 total) goes all-in to 70: only +10, less than a full raise (40).
  raiseWith(hand, '3x');
  hand.act(hand.actorId!, 'call');
  assert.equal(hand.actorId, 'p2');
  const p2 = view(hand);
  assert.equal(p2.legal!.canRaise, true);
  assert.equal(raiseRange(p2.legal!).min, 70, 'all-in total below the min raise is still offered');
  hand.act('p2', 'allIn');
  // Back to P0: facing an incomplete raise, raising is not reopened (call/fold only).
  assert.equal(hand.actorId, 'p0');
  const back = view(hand);
  assert.equal(back.legal!.canRaise, false);
  assert.deepEqual(raisePresets(back), [], 'no presets when only call/fold remain');
  assert.equal(checkRaise(200, back.legal!, false, 20).ok, false);
  hand.act('p0', 'call');
  hand.act('p1', 'call');
  // Play to the end with checks; side pot between P0/P1, main pot with P2.
  for (let guard = 0; guard < 20 && !hand.complete; guard++) {
    const id = hand.actorId;
    if (!id) { hand.timeout(); continue; }
    hand.act(id, hand.legalFor(id)!.canCheck ? 'check' : 'call');
  }
  for (let guard = 0; guard < 10 && !hand.complete; guard++) hand.timeout();
  assert.ok(hand.complete);
  assert.ok(hand.viewFor('').pots.length >= 1);
  assert.equal(hand.players.reduce((s, p) => s + p.stack, 0), start, 'chips conserved through side pots');
});

test('a full raise reopens raising for players who already acted; min re-raise follows the last full raise', () => {
  const hand = new HoldemHand(seeds([2000, 2000, 2000]), { dealerIndex: 0, smallBlind: 10, bigBlind: 20 });
  raiseWith(hand, '2x');            // P0 to 40 (raise of 20)
  hand.act(hand.actorId!, 'call');  // P1 calls 40
  raiseWith(hand, '4x');            // P2 to 160 (raise of 120)
  assert.equal(hand.actorId, 'p0');
  const v = view(hand);
  assert.equal(v.legal!.canRaise, true, 'reopened for P0');
  assert.equal(raiseRange(v.legal!).min, 280, 'min re-raise = 160 + 120');
  assert.deepEqual(raisePresets(v).map(p => [p.label, p.value, p.clamped]), [['2x', 320, false], ['3x', 480, false], ['4x', 640, false]]);
  assert.equal(checkRaise(279, v.legal!, false, 20).ok, false);
  assert.equal(checkRaise(280, v.legal!, false, 20).ok, true);
});

test('each new street resets preset family despite earlier bets; both display units use identical legal totals',()=>{
 const hand=new HoldemHand(seeds([10000,10000,10000]));
 while(!hand.complete){
  const v=view(hand);if(v.runout){hand.timeout();continue;}
  const bet=streetBet(v), presets=raisePresets(v);
  assert.deepEqual(presets.map(p=>p.label),v.street==='preflop'||bet>0?['2x','3x','4x']:['1/3 팟','1/2 팟','팟']);
  for(const p of presets){assert.ok(p.value>=raiseRange(v.legal!).min&&p.value<=v.legal!.maxRaiseTo);for(const inBB of [false,true])assert.deepEqual(checkRaise(p.value,v.legal!,inBB,v.bigBlind),{ok:true,action:'raise',amount:p.value});}
  if(bet===0)hand.act(hand.actorId!,'raise',100);else hand.act(hand.actorId!,v.legal!.canCheck?'check':'call');
 }
 assert.equal(hand.players.reduce((n,p)=>n+p.stack,0),30000);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Card } from '@boardgame/shared';
import { evaluate } from '@boardgame/shared';
import { HoldemHand } from '../src/holdem/hand.ts';
import { newDeck } from '../src/holdem/cards.ts';
import { potStructure } from '../src/holdem/pots.ts';
const cards = (s: string) => s.split(' ') as Card[];
const seeds = (...stacks: number[]) => stacks.map((stack, i) => ({ id: String(i), nickname: `p${i}`, stack }));
const drain = (h: HoldemHand) => { for (let i=0; !h.complete && i<20; i++) h.timeout(); assert.ok(h.complete); };
test('best five: all nine categories preserve the server ranking and highlight score', () => {
  const examples = ['14s 11h 9d 6c 3s', '14s 14h 9d 6c 3s', '14s 14h 9d 9c 3s', '14s 14h 14d 6c 3s', '6s 5h 4d 3c 2s', '14s 11s 9s 6s 3s', '14s 14h 14d 6c 6s', '14s 14h 14d 14c 3s', '14s 13s 12s 11s 10s'];
  let previous = -1;
  for (const example of examples) { const best=evaluate(cards(example)); assert.equal(best.cards.length,5); assert.equal(evaluate(best.cards).score,best.score); assert.ok(best.score>previous); previous=best.score; }
});
test('best five uses zero, one or two hole cards; board play, wheel and kicker ties', () => {
  for (const [hole,board,count] of [
    ['2h 3d','14s 13s 12s 11s 10s',0], ['14s 2h','13s 12s 11s 10s 3d',1], ['14s 13s','12s 11s 10s 2h 3d',2],
  ] as const) { const best=evaluate([...cards(hole),...cards(board)]); assert.equal(best.cards.filter(c=>cards(hole).includes(c)).length,count); assert.equal(best.name,'스트레이트 플러시'); }
  assert.equal(evaluate(cards('14s 5h 4d 3c 2s 9h 8d')).name,'스트레이트');
  assert.ok(evaluate(cards('14s 14h 13d 9c 3s')).score>evaluate(cards('14c 14d 12h 9s 3h')).score);
  assert.equal(evaluate(cards('14s 14h 13d 9c 3s')).score,evaluate(cards('14c 14d 13h 9s 3h')).score);
});
test('server pot decomposition: multi-sidepots, folded contributors, unmatched and abandoned layers', () => {
  const p=(id:string,totalBet:number,folded=false)=>({id,totalBet,folded});
  assert.deepEqual(potStructure([p('a',100),p('b',200),p('c',300),p('d',400),p('e',100,true)]),{
    pots:[{amount:500,eligibleIds:['a','b','c','d']},{amount:300,eligibleIds:['b','c','d']},{amount:200,eligibleIds:['c','d']}], refunds:[{playerId:'d',amount:100}],excess:100,excessPlayerId:'d',
  });
  const orphan=potStructure([p('a',100),p('b',300,true),p('c',300,true)]);
  assert.deepEqual(orphan.pots,[{amount:300,eligibleIds:['a']}]);
  assert.deepEqual(orphan.refunds,[{playerId:'b',amount:200},{playerId:'c',amount:200}]);
});
test('public pot details match actual settlement and conserve chips across 2..10 unequal all-ins', () => {
  for(let count=2;count<=10;count++) {
    const players=seeds(...Array.from({length:count},(_,i)=>(i+1)*100));
    const h=new HoldemHand(players);
    while(h.actorId) h.act(h.actorId,h.legalFor(h.actorId)!.canAllIn ? 'allIn' : 'call');
    const before=h.viewFor('spectator');
    assert.ok(before.allInShowdown); assert.ok(before.players.every(p=>p.revealed));
    assert.equal(before.potDetails!.pots.reduce((s,p)=>s+p.amount,0)+before.potDetails!.refunds.reduce((s,r)=>s+r.amount,0),before.pot);
    drain(h); const after=h.viewFor('spectator');
    assert.deepEqual(after.pots.map(p=>p.amount),before.potDetails!.pots.map(p=>p.amount));
    assert.deepEqual(after.potDetails!.pots,before.potDetails!.pots);
    assert.deepEqual(after.refunds,before.potDetails!.refunds);
    assert.equal(after.players.reduce((s,p)=>s+p.stack,0),players.reduce((s,p)=>s+p.stack,0));
    after.pots.forEach((p,i)=>assert.ok(p.winnerIds.every(id=>after.potDetails!.pots[i].eligibleIds.includes(id))));
    for(const payout of after.payouts) { const p=after.players.find(p=>p.id===payout.playerId)!; const best=evaluate([...p.cards!,...after.board]); assert.equal(best.name,payout.handName); assert.equal(evaluate(best.cards).score,best.score); }
  }
});
test('partial all-in keeps betting, private opponents and equity unavailable', () => {
  const h=new HoldemHand(seeds(100,1000,1000)); h.act('0','allIn');
  const v=h.viewFor('1'); assert.equal(v.allInShowdown,false); assert.ok(v.actorId); assert.equal(v.players[0].cards,null); assert.equal(v.players[2].cards,null);
  h.act('1','call'); h.act('2','call');
  assert.equal(h.viewFor('1').allInShowdown,false); assert.ok(h.actorId);
});
test('all-in river completion remains eligible, ordinary showdown and fold win do not', () => {
  const h=new HoldemHand(seeds(100,100)); while(h.viewFor('0').street!=='river') h.act(h.actorId!,h.legalFor(h.actorId!)!.canCheck?'check':'call');
  h.act(h.actorId!,'allIn'); h.act(h.actorId!,'call'); assert.ok(h.complete); assert.equal(h.viewFor('0').allInShowdown,true);
  const ordinary=new HoldemHand(seeds(100,100)); while(!ordinary.complete) ordinary.act(ordinary.actorId!,ordinary.legalFor(ordinary.actorId!)!.canCheck?'check':'call');
  assert.equal(ordinary.viewFor('0').allInShowdown,false);
  const fold=new HoldemHand(seeds(100,100)); fold.act(fold.actorId!,'fold'); assert.equal(fold.viewFor('0').allInShowdown,false);
});
test('checkpoint version stays one; pre-feature checkpoints restore new display metadata without new private exposure', () => {
  const h=new HoldemHand(seeds(100,200,300)); while(h.actorId) h.act(h.actorId,h.legalFor(h.actorId)!.canAllIn ? 'allIn' : 'call');
  const saved=h.checkpoint(); assert.equal(saved.version,1); assert.equal('potDetails' in saved,false);
  const restored=HoldemHand.restore(saved); assert.deepEqual(restored.viewFor('viewer'),h.viewFor('viewer'));
  drain(h); drain(restored); assert.deepEqual(restored.viewFor('viewer'),h.viewFor('viewer'));
});
test('board play joint winners use five board cards and preserve split/odd chip settlement', () => {
  const first=cards('2h 3h 4h 5h 6d 14s 13s 12s 7d 11s 8d 10s');
  const h=new HoldemHand(seeds(100,100),{deck:[...first,...newDeck().filter(c=>!first.includes(c))]});
  h.act(h.actorId!,'allIn'); h.act(h.actorId!,'call'); drain(h);
  const v=h.viewFor('x'); assert.equal(v.payouts.length,2); assert.ok(v.payouts.every(p=>p.amount===100));
  for(const p of v.players) assert.deepEqual(evaluate([...p.cards!,...v.board]).cards,v.board);
});

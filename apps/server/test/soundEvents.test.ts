import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { HoldemView } from '@boardgame/shared';
import { SoundEvents } from '../../mobile/src/services/soundEvents.ts';
import { HoldemHand } from '../src/holdem/hand.ts';
const base = {id:'one',number:1,revision:0,street:'preflop',board:[],players:[],payouts:[],actorId:'b',deadline:30000,legal:null} as unknown as HoldemView;
const sounds = (cues: ReturnType<SoundEvents['update']>) => cues.map(c=>c.sound);

test('audio suppresses initial/resumed state, duplicate and out-of-order snapshots',()=>{
  const s=new SoundEvents(); assert.deepEqual(s.update(base,'a',true,0),[]);
  const bet={...base,revision:1,audioAction:{revision:1,kind:'call' as const}};
  assert.deepEqual(sounds(s.update(bet,'a',true,1)),['call']);
  assert.deepEqual(s.update(base,'a',true,2),[]);
  assert.deepEqual(s.update(bet,'a',true,3),[]);
  s.update(bet,'a',false,4);
  assert.deepEqual(s.update({...bet,street:'complete',revision:2},'a',true,5),[]);
});

test('each public action is selected without parsing user-controlled lastEvent',()=>{
  for(const kind of ['check','call','bet','raise','fold'] as const){
    const s=new SoundEvents();s.update(base,'a',true,0);
    const next={...base,revision:1,audioAction:{revision:1,kind},lastEvent:'PRIVATE_NAME: 체크'};
    const cues=s.update(next,'a',true,1);
    assert.deepEqual(sounds(cues),[kind]);
    assert.ok(!JSON.stringify(cues).includes('PRIVATE_NAME'));
    assert.deepEqual(s.update({...next,revision:2},'a',true,2),[]);
  }
});

test('street-ending action, board and turn are independent; payouts and warning are once only',()=>{
  const s=new SoundEvents();s.update(null,'a',true,0);
  assert.deepEqual(sounds(s.update(base,'a',true,1)),['deal']);
  const flop={...base,revision:1,street:'flop',board:['2s','3s','4s'],actorId:'a',legal:{canCheck:true,callAmount:0,canRaise:true,minRaiseTo:20,maxRaiseTo:1000,canAllIn:true},deadline:10000,
    audioAction:{revision:1,kind:'call'}} as HoldemView;
  // The flop is one reveal unit: one sound for three cards.
  assert.deepEqual(sounds(s.update(flop,'a',true,2)),['call','flopReveal','myTurn']);
  assert.deepEqual(sounds(s.update(flop,'a',true,5000)),['warning']);
  assert.deepEqual(s.update(flop,'a',true,6000),[]);
  const turn={...flop,revision:2,street:'turn',board:[...flop.board,'5s'],actorId:null,legal:null} as HoldemView;
  assert.deepEqual(sounds(s.update(turn,'a',true,6001)),['turnReveal']);
  const squeeze={...turn,revision:3,runout:{phase:'squeezing',nextStreet:'river',deadline:20000,playerId:'a',card:'6s'}} as HoldemView;
  assert.deepEqual(s.update(squeeze,'a',true,6002),[]);
  const river={...turn,revision:4,street:'river',board:[...turn.board,'6s']} as HoldemView;
  assert.deepEqual(sounds(s.update(river,'a',true,6003)),['riverReveal']);
  const end={...river,revision:5,street:'complete',payouts:[{playerId:'a',amount:40,handName:'pair'}]} as HoldemView;
  assert.deepEqual(sounds(s.update(end,'a',true,7000)),['potCollect','victory']);
  assert.deepEqual(s.update(end,'a',true,7100),[]);
});

test('older servers do not produce guessed actions; previous hands cannot replay',()=>{
  const s=new SoundEvents();s.update(base,'a',true,0);
  assert.deepEqual(s.update({...base,revision:1,lastEvent:'콜'},'a',true,1),[]);
  const next={...base,id:'two',number:2};
  const cue=s.update(next,'a',true,2);
  assert.deepEqual(sounds(cue),['deal']);
  assert.deepEqual(s.update(base,'a',true,3),[]);
  assert.deepEqual(s.update(next,'a',true,4),[]);
});

const seeds = () => [{id:'a',nickname:'A',stack:1000},{id:'b',nickname:'B',stack:1000}];
test('real engine reports call/check/bet/raise/fold without changing checkpoint schema',()=>{
  const h=new HoldemHand(seeds());
  h.act(h.actorId!,'call');assert.equal(h.viewFor('a',true).audioAction?.kind,'call');
  h.act(h.actorId!,'check');assert.equal(h.viewFor('a',true).audioAction?.kind,'check');
  assert.equal(h.viewFor('a',true).street,'flop');
  h.act(h.actorId!,'raise',20);assert.equal(h.viewFor('a',true).audioAction?.kind,'bet');
  h.act(h.actorId!,'raise',40);assert.equal(h.viewFor('a',true).audioAction?.kind,'raise');
  h.act(h.actorId!,'fold');assert.equal(h.viewFor('a',true).audioAction?.kind,'fold');
  const saved=h.checkpoint();assert.ok(!('audioAction' in saved));
  const restored=HoldemHand.restore(saved);
  const {audioAction,...view}=h.viewFor('a',true);
  assert.deepEqual(restored.viewFor('a',true),view);
  assert.deepEqual(Object.keys(audioAction!).sort(),['kind','revision']);
});

test('all-in call, opening all-in, raising all-in, timeout and departure classify by accepted action',()=>{
  const short=new HoldemHand([{id:'a',nickname:'A',stack:15},{id:'b',nickname:'B',stack:100}]);
  short.act(short.actorId!,'allIn');assert.equal(short.viewFor('a',true).audioAction?.kind,'call');
  const raise=new HoldemHand(seeds());raise.act(raise.actorId!,'allIn');assert.equal(raise.viewFor('a',true).audioAction?.kind,'raise');
  const bet=new HoldemHand(seeds());bet.act(bet.actorId!,'call');bet.act(bet.actorId!,'check');bet.act(bet.actorId!,'allIn');
  assert.equal(bet.viewFor('a',true).audioAction?.kind,'bet');
  const expired=new HoldemHand(seeds());expired.timeout();assert.equal(expired.viewFor('a',true).audioAction?.kind,'fold');
  const departure=new HoldemHand(seeds());departure.depart('b');assert.equal(departure.viewFor('a',true).audioAction?.kind,'fold');
});

 test('shuffle plays once between observed result and next hand, never on reconnect',()=>{
 const s=new SoundEvents();s.update(base,'a',true,0);
 const end={...base,revision:1,street:'complete'} as HoldemView;
 assert.ok(sounds(s.update(end,'a',true,1000,6000)).includes('shuffle'));
 assert.deepEqual(s.update(end,'a',true,4500,6000),[]);
 assert.deepEqual(s.update(end,'a',true,4700,6000),[]);
 s.update(end,'a',false,4800,6000);assert.deepEqual(s.update(end,'a',true,4900,6000),[]);
 assert.deepEqual(s.update(end,'a',true,5000,6000),[]);
 });
 test('all-in metadata overrides ordinary chip sound including stack-exhausting calls',()=>{
 for(const action of ['allIn','call'] as const){
 const h=new HoldemHand([{id:'a',nickname:'A',stack:15},{id:'b',nickname:'B',stack:100}]);
 const s=new SoundEvents();s.update(h.viewFor('a',true),'a',true,0);h.act(h.actorId!,action);
 const v=h.viewFor('a',true);assert.equal(v.audioAction?.allIn,true);
 assert.ok(sounds(s.update(v,'a',true,1)).includes('allIn'));
 }
 });

test('shuffle stays silent without a next hand, after a late update, and on an initial result snapshot', () => {
  const end = {...base, revision: 1, street: 'complete'} as HoldemView;
  const s = new SoundEvents(); s.update(base, 'a', true, 0);
  s.update(end, 'a', true, 1000);
  assert.deepEqual(s.update(end, 'a', true, 4500), []);
  assert.deepEqual(s.update(end, 'a', true, 6000, 6000), []);
  const initial = new SoundEvents();
  assert.deepEqual(initial.update(end, 'a', true, 4000, 6000), []);
  assert.deepEqual(initial.update(end, 'a', true, 4500, 6000), []);
});

test('a state that skips streets announces only the latest street, never stale ones',()=>{
  const s=new SoundEvents();s.update(base,'a',true,0);
  const river={...base,revision:3,street:'river',board:['2s','3s','4s','5s','6s']} as HoldemView;
  assert.deepEqual(s.update(river,'a',true,1).map(c=>[c.sound,c.presentation?.index]),[['riverReveal',4]]);
});

test('FT-UI-026 card show / hide: one flip per server event however close, pair = one, no sound on restore / duplicate / showdown', () => {
  const s = new SoundEvents();
  const p = (id: string, extra = {}) => ({ id, nickname: id, stack: 0, roundBet: 0, totalBet: 0, folded: false, allIn: false, cards: null, revealed: false, ...extra });
  const done = (revision: number, players: unknown[]) => ({ ...base, street: 'complete', actorId: null, legal: null, revision, players }) as unknown as HoldemView;
  const a = (extra = {}) => p('a', { folded: true, ...extra });
  s.update({ ...base, revision: 4, players: [a(), p('b')] } as unknown as HoldemView, 'b', true, 0);
  assert.ok(!sounds(s.update(done(5, [a(), p('b')]), 'b', true, 0)).includes('cardShow'), 'settling alone is not a show');
  // Both reserved cards are one server event (one revision): one flip.
  assert.deepEqual(sounds(s.update(done(6, [a({ revealed: true, cards: ['14s', '13s'] }), p('b')]), 'b', true, 0)), ['cardShow']);
  assert.deepEqual(s.update(done(6, [a({ revealed: true, cards: ['14s', '13s'] }), p('b')]), 'b', true, 0), [], 'duplicate snapshot');
  assert.deepEqual(s.update(done(5, [a(), p('b')]), 'b', true, 0), [], 'older snapshot');
  // Hide one, show it again, hide both: each event its own flip, with no time gap at all between them.
  assert.deepEqual(sounds(s.update(done(7, [a({ shownCards: [null, '13s'] }), p('b')]), 'b', true, 0)), ['cardShow'], 'hide');
  assert.deepEqual(sounds(s.update(done(8, [a({ revealed: true, cards: ['14s', '13s'] }), p('b')]), 'b', true, 0)), ['cardShow'], 're-show');
  assert.deepEqual(sounds(s.update(done(9, [a(), p('b')]), 'b', true, 0)), ['cardShow'], 'hide both');
  // Two separate touches 0 ms apart (the old 400 ms grouping is gone): two flips with different ids.
  const s2 = new SoundEvents(); s2.update(done(5, [a(), p('b')]), 'a', true, 0);
  const one = s2.update(done(6, [a({ cards: ['14s', '13s'], shownCards: [null, '13s'] }), p('b')]), 'a', true, 0);
  const two = s2.update(done(7, [a({ cards: ['14s', '13s'], revealed: true }), p('b')]), 'a', true, 0);
  assert.deepEqual([sounds(one), sounds(two)], [['cardShow'], ['cardShow']]);
  assert.notEqual(one[0].id, two[0].id);
  // A revision that changes nothing visible (e.g. the review index) is silent.
  assert.deepEqual(s2.update(done(8, [a({ cards: ['14s', '13s'], revealed: true }), p('b')]), 'a', true, 0), []);
  // Restore after reload / reconnect: first snapshot is silent even with shown cards.
  const s3 = new SoundEvents(); assert.deepEqual(s3.update(done(9, [a({ revealed: true, cards: ['14s', '13s'] }), p('b')]), 'b', true, 0), []);
  s3.update(null, 'b', false, 0); // disconnected
  assert.deepEqual(s3.update(done(10, [a({ shownCards: ['14s', null] }), p('b')]), 'b', true, 0), [], 'reconnect restore is silent');
  // Showdown exposure arrives with the street change: no card-show sound.
  const s4 = new SoundEvents(); s4.update({ ...base, street: 'river', revision: 3, players: [p('a'), p('b')] } as unknown as HoldemView, 'b', true, 0);
  assert.ok(!sounds(s4.update(done(4, [p('a', { revealed: true, cards: ['2c', '3c'] }), p('b', { revealed: true })]), 'b', true, 0)).includes('cardShow'));
});

// 8-1 (FT-ANIM-018): restoring into my turn (reload, reconnect, foreground return) stays silent, but a turn restored
// with more than 5 s left still gets its 5 s warning later; one restored inside the window never plays it late.
test('8-1 restored turn: warning kept for later when > 5 s left, silent when already due, once per turn', () => {
  const legal = { canCheck: true, callAmount: 0, canRaise: false, canAllIn: false, minRaiseTo: 0, maxRaiseTo: 0 };
  const mine = { ...base, revision: 3, street: 'flop', board: ['2s', '3s', '4s'], actorId: 'a', deadline: 30_000, legal } as unknown as HoldemView;
  const s = new SoundEvents();
  assert.deepEqual(s.update(mine, 'a', true, 10_000), [], 'restore itself is silent (no my-turn, no warning)');
  assert.deepEqual(s.update(mine, 'a', true, 20_000), [], 'not before 5 s left');
  assert.deepEqual(sounds(s.update(mine, 'a', true, 26_000)), ['warning'], '5 s warning still plays');
  assert.deepEqual(s.update(mine, 'a', true, 27_000), [], 'once');
  // Disconnect / background during the warning window, then restore: nothing is replayed.
  s.update(null, null, false, 27_500);
  assert.deepEqual(s.update(mine, 'a', true, 28_000), [], 'restored inside the window: silent');
  assert.deepEqual(s.update(mine, 'a', true, 29_000), [], 'and stays silent for this turn');
  // Restored inside the window from the start.
  const late = new SoundEvents();
  assert.deepEqual(late.update(mine, 'a', true, 27_000), []);
  assert.deepEqual(late.update(mine, 'a', true, 28_000), [], 'a due warning is never played late');
  // Not my turn when restored: unchanged (no warning for someone else's clock).
  const other = new SoundEvents();
  assert.deepEqual(other.update({ ...mine, actorId: 'b', legal: null } as HoldemView, 'a', true, 10_000), []);
  assert.deepEqual(other.update({ ...mine, actorId: 'b', legal: null } as HoldemView, 'a', true, 26_000), []);
});

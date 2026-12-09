import {test} from 'node:test';
import assert from 'node:assert/strict';
import {HoldemHand} from '../src/holdem/hand.ts';
import {newDeck} from '../src/holdem/cards.ts';
const first:any[]=['13s','14s','13h','14h','9c','2c','4d','7h','10c','8s','11c','13d'];
function hand(){return new HoldemHand([{id:'0',nickname:'A',stack:100},{id:'1',nickname:'B',stack:100}],{deck:[...first,...newDeck().filter(c=>!first.includes(c))],runoutMs:0,riverSqueezeMs:0})}
function observer(){const seen=new Map<string,string>();let previous:any;
 return (h:HoldemHand)=>{for(const id of ['0','1','spectator']){const v=h.viewFor(id),cards=JSON.stringify(v.board),key=v.id+':'+v.revision+':'+v.board.length;if(seen.has(key))assert.equal(cards,seen.get(key));seen.set(key,cards);if(previous&&previous.id===v.id){assert.deepEqual(v.board.slice(0,previous.board.length),previous.board);if(cards!==JSON.stringify(previous.board))assert.ok(v.revision>previous.revision)}previous=v;}
 const cp=h.checkpoint();const restored=HoldemHand.restore(cp);for(const id of ['0','1','spectator'])assert.deepEqual(restored.viewFor(id).board,h.viewFor(id).board);assert.equal(restored.revision,h.revision);assert.equal(restored.id,h.id);return restored;};
}
test('R2 C03 every normal check/call street and checkpoint preserves board per key',()=>{
 let h=hand();const check=observer();h=check(h);let transitions=0;
 while(!h.complete&&transitions++<30){const id=h.actorId!;h.act(id,h.legalFor(id)!.canCheck?'check':'call');h=check(h)}
 assert.equal(h.complete,true);assert.equal(h.viewFor('').board.length,5);
});
for(const ending of ['reveal','timeout','depart','disconnect'])test('R2 C03 all-in squeeze '+ending+' preserves board per key for all viewers and restore',()=>{
 let h=hand();const check=observer();h=check(h);h.act('0','allIn');h=check(h);h.act('1','call');h=check(h);
 h.timeout();h=check(h);h.timeout();h=check(h);h.timeout();h=check(h);
 const view=h.viewFor('1');assert.equal(view.runout?.phase,'squeezing');assert.equal(view.board.length,4);assert.equal(h.viewFor('0').runout?.card,null);assert.ok(view.runout?.card);
 if(ending==='reveal')h.revealRiver('1');else if(ending==='timeout')h.timeout();else if(ending==='depart')h.depart('1');else h.skipDisconnectedSqueeze(['0']);
 h=check(h);assert.equal(h.viewFor('').board.length,5);h.timeout();h=check(h);assert.equal(h.complete,true);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Card } from '@boardgame/shared';
import { HoldemHand } from '../src/holdem/hand.ts';
import { displayPotStructure } from '../src/holdem/potDisplay.ts';
const seeds = (...stacks: number[]) => stacks.map((stack,i)=>({id:String(i),nickname:String(i),stack}));
const player=(id:string,totalBet:number,roundBet=0,stack=100,folded=false)=>({id,totalBet,roundBet,stack,folded});
const drain=(h:HoldemHand)=>{for(let i=0;!h.complete&&i<20;i++)h.timeout();assert.ok(h.complete);};
test('heads-up blinds are pending, no premature refund, both players remain eligible to act',()=>{
 const h=new HoldemHand(seeds(1000,1000)),v=h.viewFor('0');
 assert.deepEqual(v.potDisplay,{phase:'betting',total:30,pending:30,pots:[{amount:0,eligibleIds:['0','1'],winnerIds:[],settlementIndexes:[]}],refunds:[]});
 assert.equal(v.potDetails!.refunds[0].amount,10,'raw settlement preview reproduces the reviewed defect but is not displayed');
 h.act('0','fold');const done=h.viewFor('0');assert.equal(done.potDisplay!.pots.length,1);assert.equal(done.potDisplay!.total,20);assert.equal(done.potDisplay!.refunds[0].amount,10);
});
test('ordinary raise/call with folded blind displays one main pot, never a phantom sidepot',()=>{
 const h=new HoldemHand(seeds(1000,1000,1000));h.act('0','raise',60);h.act('1','fold');
 const pending=h.viewFor('0').potDisplay!;assert.equal(pending.pending,90);assert.deepEqual(pending.refunds,[]);
 h.act('2','call');const v=h.viewFor('0');assert.equal(v.street,'flop');assert.equal(v.potDetails!.pots.length,2,'original defect: 30/100 raw layers');
 assert.deepEqual(v.potDisplay!.pots.map(p=>[p.amount,p.eligibleIds]),[[130,['0','2']]]);assert.equal(v.potDisplay!.pending,0);
 while(!h.complete)h.act(h.actorId!,h.legalFor(h.actorId!)!.canCheck?'check':'call');
 const done=h.viewFor('0');assert.equal(done.potDisplay!.pots.length,1);assert.equal(done.potDisplay!.total,130);assert.equal(done.payouts.reduce((s,p)=>s+p.amount,0),130);
});
test('players who can still act retain eligibility above currently committed amounts',()=>{
 const v=displayPotStructure([player('a',100,0,0),player('b',200,100),player('c',100,0),player('fold',50,0,100,true)],'betting');
 assert.deepEqual(v.pots.map(p=>[p.amount,p.eligibleIds]),[[350,['a','b','c']]]);assert.equal(v.pending,100);assert.equal(v.total,450);assert.deepEqual(v.refunds,[]);
 const side=displayPotStructure([player('a',100,0,0),player('b',300,100),player('c',200,0)],'betting');
 assert.deepEqual(side.pots.map(p=>[p.amount,p.eligibleIds]),[[300,['a','b','c']],[200,['b','c']]]);
});
test('runout excludes confirmed return from header and uses the same main/side totals as settlement',()=>{
 const h=new HoldemHand(seeds(2000,1500,1000));h.act('0','allIn');h.act('1','call');h.act('2','call');
 const v=h.viewFor('0');assert.equal(v.pot,4500);assert.equal(v.potDisplay!.phase,'runout');assert.equal(v.potDisplay!.total,4000);assert.deepEqual(v.potDisplay!.pots.map(p=>p.amount),[3000,1000]);assert.deepEqual(v.potDisplay!.refunds,[{playerId:'0',amount:500}]);
 drain(h);const done=h.viewFor('0');assert.equal(done.potDisplay!.total,4000);assert.deepEqual(done.potDisplay!.pots.map(p=>p.amount),v.potDisplay!.pots.map(p=>p.amount));assert.equal(done.players.reduce((s,p)=>s+p.stack,0),4500);
});
test('multiple all-in caps, folded contributions and same-eligibility adjacent layers merge for display only',()=>{
 const p=[player('a',100,0,0),player('b',200,0,0),player('c',300,0,0),player('d',400,0,0),player('fold',150,0,100,true)];
 const v=displayPotStructure(p,'runout');assert.deepEqual(v.pots.map(p=>[p.amount,p.eligibleIds]),[[500,['a','b','c','d']],[350,['b','c','d']],[200,['c','d']]]);assert.deepEqual(v.pots[1].settlementIndexes,[1,2]);assert.equal(v.refunds[0].amount,100);
});
test('joint winner pot numbers and odd chips preserve current engine behavior despite display merging',()=>{
 const h=new HoldemHand(seeds(100,100,100,100,100));const saved=h.checkpoint();
 saved.street='river';saved.board=['10s','11s','12s','13s','14s'];saved.currentBet=0;saved.actorIndex=0;saved.runout=null;saved.pots=[];saved.payouts=[];saved.refunds=[];
 const bets=[6,6,1,2,3];saved.players.forEach((p,i)=>{p.totalBet=bets[i];p.roundBet=0;p.stack=100-bets[i];p.folded=i>=2;p.actedAt=null;p.hole=[`${2+i*2}h`,`${3+i*2}h`] as Card[];});
 const restored=HoldemHand.restore(saved);restored.act('0','check');restored.act('1','check');
 const v=restored.viewFor('observer');assert.deepEqual(v.pots.map(p=>p.amount),[5,4,3,6]);
 assert.deepEqual(v.potDisplay!.pots.map(p=>p.amount),[18]);assert.deepEqual(v.potDisplay!.pots[0].settlementIndexes,[0,1,2,3]);assert.deepEqual(v.potDisplay!.pots[0].winnerIds,['1','0']);
 // Known pre-existing rule question: each raw odd layer grants the extra chip to seat 1.
 assert.deepEqual(v.payouts.map(p=>[p.playerId,p.amount]),[['1',10],['0',8]]);assert.equal(v.players.reduce((s,p)=>s+p.stack,0),500);
});

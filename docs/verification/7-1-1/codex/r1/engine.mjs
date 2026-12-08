import assert from 'node:assert/strict';
import fs from 'node:fs';
import { HoldemHand } from './apps/server/src/holdem/hand.ts';
import { newDeck, evaluate } from './apps/server/src/holdem/cards.ts';
let seed=710048;const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const report={seed,hands:0,actions:0,restores:0,multiPotHands:0,maxPots:0,samples:[], nearLimit:0, splitPots:0, oddPots:0, refunds:0, maxStack:0};const begin=performance.now();
try{
for(let run=0;run<2000;run++){
 const n=run%3===0?10:2+Math.floor(random()*9),deck=newDeck();for(let i=51;i>0;i--){const j=Math.floor(random()*(i+1));[deck[i],deck[j]]=[deck[j],deck[i]];}
 const seeds=Array.from({length:n},(_,i)=>({id:String(i),nickname:'P'+i,stack:run%4===0?1000001+Math.floor(random()*2000000):run%4===1?1000000000+Math.floor(random()*2000000000):20+Math.floor(random()*(90000000000/n))}));if(run%4===3){const sum=seeds.reduce((s,p)=>s+p.stack,0);seeds[0].stack+=100000000000-sum;report.nearLimit++;}report.maxStack=Math.max(report.maxStack,...seeds.map(p=>p.stack));const total=seeds.reduce((s,p)=>s+p.stack,0);
 let h=new HoldemHand(seeds,{deck,dealerIndex:run%n});
 for(let step=0;!h.complete&&step<250;step++){
  const v=h.viewFor('spectator');assert.equal(v.players.reduce((s,p)=>s+p.stack,0)+v.pot,total);
  for(const p of v.players)if(!p.revealed)assert.equal(p.cards,null);
  for(const p of h.players)for(const k of ['stack','roundBet','totalBet'])assert.ok(Number.isSafeInteger(p[k])&&p[k]>=0);assert.ok(Number.isSafeInteger(v.pot));const before=h.checkpoint();assert.throws(()=>h.act('intruder','allIn'));assert.deepEqual(h.checkpoint(),before);
  if(v.runout)h.timeout();else{const id=h.actorId,l=h.legalFor(id),r=random();if(l.canAllIn&&r<.33)h.act(id,'allIn');else if(r<.45)h.act(id,'fold');else if(l.canRaise&&l.minRaiseTo<=l.maxRaiseTo&&r<.6)h.act(id,'raise',l.minRaiseTo);else h.act(id,l.canCheck?'check':'call');report.actions++;}
  if(step%7===0){const restored=HoldemHand.restore(h.checkpoint());assert.deepEqual(restored.viewFor('spectator'),h.viewFor('spectator'));h=restored;report.restores++;}
 }
 assert.ok(h.complete);const v=h.viewFor('spectator');assert.equal(h.players.reduce((s,p)=>s+p.stack,0),total);assert.ok(h.players.every(p=>Number.isSafeInteger(p.stack)&&p.stack>=0));
 // Independent contribution-level award calculation; shares evaluator only, never potStructure/finish.
 const players=h.players,awards=new Map(players.map(p=>[p.id,0]));const levels=[...new Set(players.map(p=>p.totalBet))].filter(x=>x>0).sort((a,b)=>a-b);let prev=0;
 for(const level of levels){const contributors=players.filter(p=>p.totalBet>=level),eligible=contributors.filter(p=>!p.folded),amount=(level-prev)*contributors.length;prev=level;if(!eligible.length)continue;const scores=eligible.map(p=>h.checkpoint().showdown?evaluate([...p.hole,...v.board]).score:0),best=Math.max(...scores);const winners=eligible.filter((p,i)=>scores[i]===best).sort((a,b)=>(players.indexOf(a)-h.dealerIndex-1+n)%n-(players.indexOf(b)-h.dealerIndex-1+n)%n);winners.forEach((p,i)=>awards.set(p.id,awards.get(p.id)+Math.floor(amount/winners.length)+(i<amount%winners.length?1:0)));}
 for(const p of players)assert.equal(v.payouts.find(x=>x.playerId===p.id)?.amount??0,awards.get(p.id));
 report.splitPots+=v.pots.filter(p=>p.winnerIds.length>1).length;report.oddPots+=v.pots.filter(p=>p.amount%p.winnerIds.length!==0).length;report.refunds+=v.refunds.length;for(const x of [...v.pots,...v.payouts,...v.refunds])assert.ok(Number.isSafeInteger(x.amount));const end=h.checkpoint();h.timeout();assert.deepEqual(h.checkpoint(),end);report.hands++;report.maxPots=Math.max(report.maxPots,v.pots.length);if(v.pots.length>1)report.multiPotHands++;
 if(run%200===0){global.gc?.();report.samples.push({hands:run+1,heap:process.memoryUsage().heapUsed});}
}
}catch(e){report.error={message:e.message,stack:e.stack};process.exitCode=1;}
report.elapsedMs=performance.now()-begin;fs.writeFileSync(new URL('./engine.json',import.meta.url),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));

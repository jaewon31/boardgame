import test from 'node:test';
import assert from 'node:assert/strict';
import {setup,table,memoryStore,sleep} from './apps/server/test/support/seat-harness.ts';
import {HoldemHand} from './apps/server/src/holdem/hand.ts';
import {newDeck} from './apps/server/src/holdem/cards.ts';
const total=r=>r.players.reduce((s,p)=>s+p.stack+(p.pendingRebuy??0),0)+(r.hand&&r.hand.street!=='complete'?r.hand.players.reduce((s,p)=>s+p.totalBet,0):0);
for(const kind of ['turn_timeout','offline_grace','seat_hold','membership_expiry','restart_recovery'])test('independent injected '+kind,async t=>{
 const store=memoryStore(),errors=[];let armed=false;
 const original=HoldemHand.prototype.skipDisconnectedSqueeze;
 HoldemHand.prototype.skipDisconnectedSqueeze=function(...args){if(armed){armed=false;throw new Error('injected '+kind);}return original.apply(this,args);};
 t.after(()=>{HoldemHand.prototype.skipDisconnectedSqueeze=original;});
 let app=await setup(t,{store,turnMs:kind==='turn_timeout'?100:60000,seatHoldMs:kind==='seat_hold'?100:60000,seatRetentionMs:kind==='membership_expiry'?180:60000,offlineGraceMs:kind==='offline_grace'?100:20,roomError:e=>errors.push(e)});
 const s=await table(app, [['b:s1','B',1],['c:s1','C',2]]);
 s.host.send({type:'startHand',previousHandId:null});const r=await s.host.room(r=>!!r.holdem);const id=r.holdem.actorId;const actor=id===s.hostId?s.host:s.guests.find(g=>g.id===id).peer;
 if(kind==='restart_recovery') {await app.close();armed=true;app=await setup(t,{store:memoryStore(structuredClone(store.saved)),recoveryMs:80,roomError:e=>errors.push(e)});}
 else if(kind==='turn_timeout')armed=true;
 else if(kind==='membership_expiry'){
   // A folded player is no longer part of an unfinished hand only after completion; expire an unseated observer instead.
   const p=await app.connect('observer:s1');p.send({type:'join',code:s.code,nickname:'O'});await p.next('joined');p.socket.terminate();await sleep(40);armed=true;
 }else{actor.socket.terminate();await sleep(30);armed=true;}
 await sleep(350);console.log('timer-result',kind,JSON.stringify(errors.map(e=>e.where)),app.lobby.healthy());assert.ok(errors.some(e=>e.where===kind));assert.ok(app.lobby.healthy());
});
test('partial settlement exception persists an unpaid complete hand (defect reproduction)',async t=>{
 const store=memoryStore(),errors=[];const original=HoldemHand.prototype.finish;let armed=false;
 HoldemHand.prototype.finish=function(showdown){if(!armed||!showdown)return original.call(this,showdown);armed=false;const p=this.players.find(p=>!p.folded),hole=p.hole;Object.defineProperty(p,'hole',{configurable:true,get(){throw new Error('injected evaluator failure before awards');}});try{return original.call(this,showdown);}finally{Object.defineProperty(p,'hole',{configurable:true,writable:true,value:hole});}};
 t.after(()=>{HoldemHand.prototype.finish=original;});
 const app=await setup(t,{store,runoutMs:30,riverSqueezeMs:30,roomError:e=>errors.push(e)});const s=await table(app);
 s.host.send({type:'startHand',previousHandId:null});let r=await s.host.room(r=>!!r.holdem);const h=r.holdem;const actor=h.actorId===s.hostId?s.host:s.guests[0].peer;const other=actor===s.host?s.guests[0].peer:s.host;
 actor.send({type:'act',handId:h.id,revision:h.revision,action:'allIn'});r=await other.room(r=>r.holdem?.id===h.id&&r.holdem.actorId!==h.actorId);armed=true;other.send({type:'act',handId:h.id,revision:r.holdem.revision,action:'call'});
 await sleep(350);const saved=store.saved.rooms[0];console.log('partial-settlement',JSON.stringify({errors:errors.map(e=>e.where),street:saved.hand.street,memberTotal:total(saved),handStack:saved.hand.players.reduce((s,p)=>s+p.stack,0),payouts:saved.hand.payouts,healthy:app.lobby.healthy()}));
 assert.equal(saved.hand.street,'complete');assert.equal(saved.hand.payouts.length,0);assert.equal(saved.hand.players.reduce((s,p)=>s+p.stack,0),0);assert.ok(app.lobby.healthy());
 // Another normal sync copies the unpaid completed hand into member balances.
 s.host.send({type:'standUp'});await sleep(80);console.log('after-normal-sync',total(store.saved.rooms[0]));assert.equal(total(store.saved.rooms[0]),0);
});

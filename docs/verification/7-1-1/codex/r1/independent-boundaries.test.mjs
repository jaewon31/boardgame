import test from 'node:test';import assert from 'node:assert/strict';
import {setup,table,memoryStore,sleep,player,reconnect} from './apps/server/test/support/seat-harness.ts';
import {requestRebuy,resolveRebuyRequest,grantHostRebuy} from './apps/server/src/rebuy.ts';
test('approval race rechecks running pot, held grants and ledger',()=>{
 const h={id:'h',nickname:'H',stack:99999997990},a={id:'a',nickname:'A',stack:1000},b={id:'b',nickname:'B',stack:1000};
 const room={hostId:'h',players:[h,a,b],rebuyRequests:[],rebuyLog:[],rebuySeen:[]};
 assert.ok(requestRebuy(room,a,10,100).ok);assert.ok(requestRebuy(room,b,10,100).ok);
 assert.ok(resolveRebuyRequest(room,h,room.rebuyRequests[0].id,true,()=>true,100).ok);
 const denied=resolveRebuyRequest(room,h,room.rebuyRequests[0].id,true,()=>true,100);assert.equal(denied.ok,false);assert.equal(a.pendingRebuy,10);assert.equal(b.pendingRebuy,undefined);
});
test('legacy over-cap survives expiry/rejoin/standing/reseating; reset restores play',async t=>{
 const store=memoryStore();const first=await setup(t,{store});const s=await table(first,[['b:s1','B',1],['c:s1','C',2]]);await first.close();
 const saved=structuredClone(store.saved),r=saved.rooms[0];r.players.find(p=>p.id===s.guests[0].id).stack=200000000000;r.chipExpected=undefined;
 const nextStore=memoryStore(saved),app=await setup(t,{store:nextStore,seatRetentionMs:100,seatHoldMs:50});
 const a=await reconnect(app,'a:s1'),b=await reconnect(app,'b:s1'),c=await reconnect(app,'c:s1');
 assert.equal(player(b.joined.room,s.guests[0].id).stack,200000000000);
 a.peer.send({type:'startHand',previousHandId:null});assert.match((await a.peer.error()).message,/칩 한도/);
 b.peer.send({type:'requestRebuy',amount:1});assert.match((await b.peer.error()).message,/칩 한도/);
 const newcomer=await app.connect('d:s1');newcomer.send({type:'join',code:s.code,nickname:'D'});assert.match((await newcomer.error()).message,/칩/);
 b.peer.socket.terminate();await sleep(180);assert.equal(nextStore.saved.rooms[0].chipLedger.b.stack,200000000000);
 const back=await app.connect('b:s1');back.send({type:'join',code:s.code,nickname:'B'});const joined=await back.next('joined');assert.equal(joined.playerId,s.guests[0].id);assert.equal(player(joined.room,joined.playerId).stack,200000000000);assert.equal(nextStore.saved.rooms[0].chipLedger.b,undefined);
 back.send({type:'requestSeat',seat:1});let pending=await a.peer.room(r=>r.seatRequests?.some(q=>q.playerId===joined.playerId));a.peer.send({type:'resolveSeatRequest',requestId:pending.seatRequests.find(q=>q.playerId===joined.playerId).id,approve:true});await back.room(r=>player(r,joined.playerId).seat===1);
 back.send({type:'standUp'});await back.room(r=>player(r,joined.playerId).seat===null);
 a.peer.send({type:'startHand',previousHandId:null});let live=await a.peer.room(r=>!!r.holdem);assert.equal(live.holdem.players.length,2);const actor=live.holdem.actorId===s.hostId?a.peer:c.peer;actor.send({type:'act',handId:live.holdem.id,revision:live.holdem.revision,action:'fold'});const done=await a.peer.room(r=>r.holdem?.street==='complete');assert.equal(player(done,joined.playerId).stack,200000000000);
 a.peer.clear();a.peer.send({type:'resetChips',handId:done.holdem.id});const reset=await a.peer.room(r=>!r.holdem&&r.players.every(p=>p.stack===1000));assert.equal(reset.players.length,3);a.peer.send({type:'startHand',previousHandId:null});await a.peer.room(r=>r.holdem?.street==='preflop');assert.ok(app.lobby.healthy());
});
test('failed next-hand suppression is memory-only and retries once after restart',async t=>{
 const store=memoryStore(),errors=[];let broken=false,attempts=0;
 const deck=()=>{if(broken){attempts++;throw Error('repeat after restart');}return undefined;};
 const app=await setup(t,{store,nextHandMs:40,deck,roomError:e=>errors.push(e)});const s=await table(app);s.host.send({type:'startHand',previousHandId:null});const r=await s.host.room(r=>!!r.holdem),h=r.holdem;broken=true;const actor=h.actorId===s.hostId?s.host:s.guests[0].peer;actor.send({type:'act',handId:h.id,revision:h.revision,action:'fold'});await sleep(220);assert.equal(attempts,1);await app.close();
 const restored=await setup(t,{store:memoryStore(structuredClone(store.saved)),nextHandMs:40,deck,roomError:e=>errors.push(e)});await reconnect(restored,'a:s1');await reconnect(restored,'b:s1');await sleep(220);assert.equal(attempts,2);assert.equal(errors.length,2);assert.ok(restored.lobby.healthy());console.log('restart-repeat',attempts,'one attempt each process, no intra-process loop');
});

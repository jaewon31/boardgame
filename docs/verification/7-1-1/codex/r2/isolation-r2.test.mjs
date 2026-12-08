import test from 'node:test';import assert from 'node:assert/strict';
import {setup,table,memoryStore,reconnect,sleep} from './apps/server/test/support/seat-harness.ts';
import {HoldemHand} from './apps/server/src/holdem/hand.ts';
import {FriendStatsStore} from './apps/server/src/FriendStatsStore.ts';
const json=x=>JSON.parse(JSON.stringify(x));
const total=r=>r.players.reduce((s,p)=>s+p.stack+(p.pendingRebuy??0),0)+(r.hand&&r.hand.street!=='complete'?r.hand.players.reduce((s,p)=>s+p.totalBet,0):0);
async function other(app){const x=await app.connect('x:s1'),y=await app.connect('y:s1');x.send({type:'create',nickname:'X',game:'holdem'});const a=await x.next('joined');x.send({type:'requestSeat',seat:0});await x.room(r=>r.players.some(p=>p.id===a.playerId&&p.seat===0));y.send({type:'join',code:a.room.code,nickname:'Y'});const b=await y.next('joined');y.send({type:'requestSeat',seat:1});const r=await x.room(r=>r.seatRequests?.length);x.send({type:'resolveSeatRequest',requestId:r.seatRequests[0].id,approve:true});await y.room(r=>r.players.some(p=>p.id===b.playerId&&p.seat===1));return {x,y,code:a.room.code,peers:{[a.playerId]:x,[b.playerId]:y}};}
for(const point of ['hand_settled','stats_recorded','rebuys_applied'])test('NORMAL B isolation, three other-room hands, restart '+point,async t=>{
 const base=memoryStore(),writes=[],errors=[],db=new FriendStatsStore(':memory:');t.after(()=>db.close());let armed=false;
 const store={load:()=>base.load(),save:s=>{base.save(s);writes.push(json(s));}};
 const app=await setup(t,{store,nextHandMs:35,roomError:e=>errors.push(e),recordHand:(id,r)=>db.record(id,r),faultHook:p=>{if(armed&&p===point){armed=false;throw Error('independent '+p);}}});const s=await table(app);
 s.host.send({type:'startHand',previousHandId:null});let r=await s.host.room(r=>!!r.holdem);s.host.send({type:'requestRebuy',amount:100});r=await s.host.room(r=>r.players.find(p=>p.id===s.hostId)?.pendingChips===100);
 const before=json(base.saved.rooms.find(r=>r.code===s.code)),hand=r.holdem,byId={[s.hostId]:s.host,[s.guests[0].id]:s.guests[0].peer};s.host.clear();s.guests[0].peer.clear();armed=true;
 byId[hand.actorId].send({type:'act',handId:hand.id,revision:hand.revision,action:'fold'});await s.host.next('error');const start=writes.length;
 assert.equal(errors.at(-1).reason,'integrity');assert.deepEqual(json(base.saved.rooms.find(r=>r.code===s.code)),before);
 for(const msg of [{type:'act',handId:hand.id,revision:hand.revision,action:'fold'},{type:'requestRebuy',amount:1},{type:'requestSeat',seat:2},{type:'resolveRebuyRequest',requestId:'00000000-0000-4000-8000-000000000001',approve:true}]){s.host.send(msg);assert.match((await s.host.error()).message,/진행을 멈췄어요/);}
 const outsider=await app.connect('z:s1');outsider.send({type:'join',code:s.code,nickname:'Z'});assert.match((await outsider.error()).message,/진행을 멈췄어요/);
 const o=await other(app);o.x.send({type:'startHand',previousHandId:null});let live=await o.x.room(r=>!!r.holdem);
 for(let i=0;i<3;i++){const h=live.holdem;o.peers[h.actorId].send({type:'act',handId:h.id,revision:h.revision,action:'fold'});await o.x.room(r=>r.holdem?.id===h.id&&r.holdem.street==='complete');if(i<2)live=await o.x.room(r=>!!r.holdem&&r.holdem.id!==h.id&&r.holdem.street!=='complete');}
 await sleep(100);for(const checkpoint of writes.slice(start))assert.deepEqual(checkpoint.rooms.find(r=>r.code===s.code),before);
 for(const p of [s.host,s.guests[0].peer])assert.ok(!p.queue.some(m=>m.type==='room'&&m.room.holdem?.street==='complete'),'no contaminated broadcast');
 assert.equal(errors.length,1);assert.ok(app.lobby.healthy());await app.close();
 const again=memoryStore(json(base.saved));const app2=await setup(t,{store:again,recordHand:(id,r)=>db.record(id,r)});const a=await reconnect(app2,'a:s1'),b=await reconnect(app2,'b:s1');const peers={[s.hostId]:a.peer,[s.guests[0].id]:b.peer};const h=a.joined.room.holdem;peers[h.actorId].send({type:'act',handId:h.id,revision:h.revision,action:'fold'});await a.peer.room(r=>r.holdem?.street==='complete'&&r.players.find(p=>p.id===s.hostId)?.pendingChips===0);
 assert.equal(total(again.saved.rooms.find(r=>r.code===s.code)),2100);assert.equal(db.compare('a','b').hands,1);console.log('isolated',point,'other hands=3 checkpoints=',writes.length-start);
});
test('DEFECT B quarantine is deleted with trusted checkpoint when everyone leaves',async t=>{
 const store=memoryStore(),recorded=[];let armed=false;const app=await setup(t,{store,recordHand:(id,r)=>recorded.push({id,r}),roomError:()=>{},faultHook:p=>{if(armed&&p==='hand_settled'){armed=false;throw Error('after settlement');}}});const s=await table(app);s.host.send({type:'startHand',previousHandId:null});const r=await s.host.room(r=>!!r.holdem),h=r.holdem;armed=true;const peers={[s.hostId]:s.host,[s.guests[0].id]:s.guests[0].peer};peers[h.actorId].send({type:'act',handId:h.id,revision:h.revision,action:'fold'});await s.host.error();assert.equal(total(store.saved.rooms[0]),2000);assert.equal(recorded.length,0);
 for(const p of [s.host,s.guests[0].peer]){p.send({type:'leave'});await p.next('left');}
 assert.equal(store.saved.rooms.some(r=>r.code===s.code),false);assert.equal(recorded.length,1);console.log('DEFECT trusted quarantined room removed; saved rooms',store.saved.rooms.length,'post-quarantine record writes',recorded.length);
});
test('NORMAL old evaluator injection now preserves unpaid hand and retries once',async t=>{
 const store=memoryStore(),errors=[],records=[],proto=HoldemHand.prototype,old=proto.finish;let armed=false;
 proto.finish=function(showdown){if(!armed||!showdown)return old.call(this,showdown);armed=false;const p=this.players.find(p=>!p.folded),hole=p.hole;Object.defineProperty(p,'hole',{configurable:true,get(){throw Error('old evaluator failure');}});try{return old.call(this,showdown);}finally{Object.defineProperty(p,'hole',{configurable:true,writable:true,value:hole});}};t.after(()=>proto.finish=old);
 const app=await setup(t,{store,runoutMs:30,riverSqueezeMs:30,roomError:e=>errors.push(e),recordHand:id=>records.push(id)});const s=await table(app);s.host.send({type:'startHand',previousHandId:null});let r=await s.host.room(r=>!!r.holdem);const h=r.holdem,byId={[s.hostId]:s.host,[s.guests[0].id]:s.guests[0].peer};byId[h.actorId].send({type:'act',handId:h.id,revision:h.revision,action:'allIn'});r=await s.host.room(r=>r.holdem?.actorId!==h.actorId);armed=true;byId[r.holdem.actorId].send({type:'act',handId:h.id,revision:r.holdem.revision,action:'call'});await sleep(350);
 assert.equal(errors.length,1);assert.notEqual(store.saved.rooms[0].hand.street,'complete');assert.equal(total(store.saved.rooms[0]),2000);assert.equal(records.length,0);
 s.host.send({type:'standUp'});await s.host.room(r=>r.holdem?.street==='complete');await sleep(80);assert.equal(total(store.saved.rooms[0]),2000);assert.deepEqual(records,[h.id]);
});

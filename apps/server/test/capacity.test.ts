import assert from 'node:assert/strict';
import { test } from 'node:test';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setup, memoryStore, reconnect, rebuy, total, type Joined, type Peer } from './support/seat-harness.ts';
import { HoldemHand } from '../src/holdem/hand.ts';
import { SqliteStateStore } from '../src/stateStore.ts';
import { restoreSeats } from '../src/seating.ts';

for (let capacity = 2; capacity <= 10; capacity++) test(`capacity ${capacity}: any physical seat, approvals bounded, spectators admitted`, async t => {
  const app = await setup(t);
  const host = await app.connect('host:s');
  host.send({type:'create', nickname:'Host', game:'holdem', maxPlayers:capacity});
  const first = await host.next('joined') as Joined;
  assert.equal(first.room.maxPlayers, capacity);
  assert.equal(first.room.seatCount, 10);
  assert.equal(first.room.maxMembers, 20);
  host.send({type:'requestSeat', seat:9});
  await host.room(r => r.players[0].seat === 9);
  for(let i=1;i<capacity;i++) {
    const p=await app.connect(`p${i}:s`);
    p.send({type:'join',code:first.room.code,nickname:`P${i}`});
    const j=await p.next('joined') as Joined;
    p.send({type:'requestSeat',seat:i-1});
    const pending=await host.room(r=>r.seatRequests!.some(q=>q.playerId===j.playerId));
    const request=pending.seatRequests!.find(q=>q.playerId===j.playerId)!;
    host.send({type:'resolveSeatRequest',requestId:request.id,approve:true});
    await p.room(r=>r.players.find(x=>x.id===j.playerId)?.seat===i-1);
  }
  const extra=await app.connect('extra:s');
  extra.send({type:'join',code:first.room.code,nickname:'Extra'});
  const joined=await extra.next('joined') as Joined;
  assert.equal(joined.room.players.length,capacity+1);
  extra.send({type:'requestSeat',seat:8});
  assert.equal((await extra.error()).code,'SEAT_UNAVAILABLE');
  assert.equal(joined.room.players.filter(p=>p.seat!==null).length,capacity);
});

test('default six; malformed capacities rejected without creating rooms', async t => {
  const app=await setup(t), p=await app.connect('a:s');
  for(const maxPlayers of [1,11,2.5,'10',null,0]) {
    p.send({type:'create',game:'holdem',nickname:'A',maxPlayers});
    assert.equal((await p.error()).code,'INVALID_REQUEST');
    assert.equal(app.lobby.stats().rooms,0);
  }
  p.send({type:'create',game:'holdem',nickname:'A'});
  assert.equal((await p.next('joined') as Joined).room.maxPlayers,6);
});

test('last capacity slot is reserved once; cancel/reject releases it and host cannot bypass', async t => {
  const app=await setup(t), host=await app.connect('h:s');
  host.send({type:'create',game:'holdem',nickname:'H',maxPlayers:2});
  const first=await host.next('joined') as Joined;
  const guests:Peer[]=[];
  for(let i=0;i<3;i++) {const p=await app.connect(`p${i}:s`);p.send({type:'join',code:first.room.code,nickname:`P${i}`});await p.next('joined');guests.push(p);}
  guests[0].send({type:'requestSeat',seat:9});await guests[0].room(r=>r.seatRequests!.length===1);
  guests[1].send({type:'requestSeat',seat:8});const pending=await host.room(r=>r.seatRequests!.length===2);
  host.send({type:'requestSeat',seat:0});assert.equal((await host.error()).code,'SEAT_UNAVAILABLE');
  guests[2].send({type:'requestSeat',seat:7});assert.equal((await guests[2].error()).code,'SEAT_UNAVAILABLE');
  guests[0].send({type:'cancelSeatRequest'});await guests[0].room(r=>r.seatRequests!.length===1);
  host.send({type:'requestSeat',seat:0});await host.room(r=>r.players[0].seat===0);
  host.send({type:'resolveSeatRequest',requestId:pending.seatRequests![1].id,approve:false});await host.room(r=>r.seatRequests!.length===0);
  guests[2].send({type:'requestSeat',seat:7});await guests[2].room(r=>r.seatRequests!.length===1);
});

test('20 members including offline seats: reject 21st, reconnect full room once, keep rebuy', async t => {
  const app=await setup(t,{seatRetentionMs:60000}), host=await app.connect('h:s');
  host.send({type:'create',game:'holdem',nickname:'H',maxPlayers:10});
  const first=await host.next('joined') as Joined;
  host.send({type:'requestSeat',seat:9});await host.room(r=>r.players[0].seat===9);
  for(let i=1;i<20;i++){const p=await app.connect(`p${i}:s`);p.send({type:'join',code:first.room.code,nickname:`P${i}`});await p.next('joined');}
  const extra=await app.connect('extra:s');extra.send({type:'join',code:first.room.code,nickname:'Extra'});assert.equal((await extra.error()).code,'ROOM_FULL');
  const closed=once(host.socket,'close');host.socket.terminate();await closed;
  const restored=await reconnect(app,'h:second');
  assert.equal(restored.joined.playerId,first.playerId);
  assert.equal(restored.joined.room.players.length,20);
  assert.equal(restored.joined.room.players[0].seat,9);
  restored.peer.send({type:'requestRebuy',amount:500});
  const r=await restored.peer.room(r=>r.players[0].stack===1500);
  assert.equal(total(r),20500);
});

test('legacy fixed six SQLite checkpoint preserves seat IDs, dealer, hand, pending approvals and balances', async t => {
  const dir=mkdtempSync(join(tmpdir(),'ft007-'));
  const store=new SqliteStateStore(join(dir,'fixture.sqlite'));
  t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true});});
  const app=await setup(t,{store,seatRetentionMs:60000});
  const host=await app.connect('h:s');host.send({type:'create',game:'holdem',nickname:'H'});const first=await host.next('joined') as Joined;
  host.send({type:'requestSeat',seat:5});await host.room(r=>r.players[0].seat===5);
  const guest=await app.connect('g:s');guest.send({type:'join',code:first.room.code,nickname:'G'});const g=await guest.next('joined') as Joined;
  guest.send({type:'requestSeat',seat:2});let r=await host.room(r=>r.seatRequests!.length===1);
  host.send({type:'resolveSeatRequest',requestId:r.seatRequests![0].id,approve:true});await guest.room(r=>r.players[1].seat===2);
  const waiter=await app.connect('w:s');waiter.send({type:'join',code:first.room.code,nickname:'W'});await waiter.next('joined');
  waiter.send({type:'requestSeat',seat:4});await host.room(r=>r.seatRequests!.length===1);
  await rebuy(host,guest,g.playerId,400);
  host.send({type:'startHand',previousHandId:null});await host.room(r=>!!r.holdem);
  await app.close();
  const legacy=store.load()!;delete legacy.rooms[0].maxPlayers;legacy.rooms[0].seatLayout=6;
  store.save(legacy);
  const before=structuredClone(legacy.rooms[0]);
  const app2=await setup(t,{store,seatRetentionMs:60000,recoveryMs:60000});
  const after=store.load()!.rooms[0];
  assert.equal(after.maxPlayers,6);assert.equal(after.seatLayout,10);
  assert.deepEqual(after.players.map(p=>[p.id,p.seat,p.stack,p.token,p.accountId,p.loginId,p.pendingRebuy,p.seatedBefore,p.seatNotice]),before.players.map(p=>[p.id,p.seat,p.stack,p.token,p.accountId,p.loginId,p.pendingRebuy,p.seatedBefore,p.seatNotice]));
  for(const k of ['dealerSeat','hostId','seatRequests','rebuyRequests','chipLedger','chipExpected','startingStacks','handAccounts'] as const) assert.deepEqual(after[k],before[k]);
  assert.deepEqual(after.hand!.players,before.hand!.players);
  assert.equal(after.hand!.id,before.hand!.id);
  const resumed=await reconnect(app2,'h:new');assert.equal(resumed.joined.room.maxPlayers,6);assert.equal(resumed.joined.room.players[0].seat,5);
  await app2.close();
});

test('ten-seat checkpoint preserves sparse seat 9 and requests across recovery', async t => {
  const store=memoryStore();const app=await setup(t,{store});
  const host=await app.connect('h:s');host.send({type:'create',game:'holdem',nickname:'H',maxPlayers:10});const first=await host.next('joined') as Joined;
  host.send({type:'requestSeat',seat:9});await host.room(r=>r.players[0].seat===9);
  const g=await app.connect('g:s');g.send({type:'join',code:first.room.code,nickname:'G'});await g.next('joined');g.send({type:'requestSeat',seat:8});await host.room(r=>r.seatRequests!.length===1);
  await app.close();const before=structuredClone(store.saved!);
  const app2=await setup(t,{store});const r=(await reconnect(app2,'h:s')).joined.room;
  assert.equal(r.maxPlayers,10);assert.equal(r.players[0].seat,9);assert.equal(r.seatRequests![0].id,before.rooms[0].seatRequests![0].id);
});

test('fixed checkpoint duplicate seats/requests do not yield duplicate assignments',()=>{
  const room={hostId:'h',maxPlayers:6,nextSeat:10,players:[{id:'h',nickname:'H',seat:9,stack:1000},{id:'g',nickname:'G',seat:9 as number|null,stack:1400},{id:'w',nickname:'W',seat:null,stack:1000}],seatRequests:[]};
  const dealer=restoreSeats(room,{seatLayout:10,seatRequests:[{id:'q',playerId:'g',seat:8},{id:'q2',playerId:'w',seat:8}]},9);
  assert.equal(dealer,9);assert.deepEqual(room.players.map(p=>p.seat),[9,null,null]);assert.equal(room.seatRequests.length,1);assert.equal(room.players[1].stack,1400);
});

for(let dealer=0;dealer<10;dealer++) test(`10-player hand dealer ${dealer}: blinds, turn order, private cards and chip conservation`,()=>{
  const seeds=Array.from({length:10},(_,i)=>({id:String(i),nickname:`P${i}`,stack:1000}));
  const hand=new HoldemHand(seeds,{dealerIndex:dealer});
  const initial=hand.viewFor('spectator');
  assert.equal(initial.smallBlindId,String((dealer+1)%10));assert.equal(initial.bigBlindId,String((dealer+2)%10));
  assert.ok(initial.players.every(p=>p.cards===null));
  for(let i=0;i<10;i++){const id=String((dealer+3+i)%10);assert.equal(hand.actorId,id);hand.act(id,hand.legalFor(id)!.canCheck?'check':'call');}
  assert.equal(hand.actorId,String((dealer+1)%10));
  const recovered=HoldemHand.restore(hand.checkpoint());
  for(let n=0;!recovered.complete && n<100;n++){const id=recovered.actorId!;if(recovered.viewFor('s').runout)recovered.timeout();else recovered.act(id,recovered.legalFor(id)!.canCheck?'check':'call');}
  assert.ok(recovered.complete);assert.equal(recovered.players.reduce((n,p)=>n+p.stack,0),10000);
});

test('10-way unequal all-ins create multiple side pots, restore mid-hand, settle exactly once',()=>{
  let hand=new HoldemHand(Array.from({length:10},(_,i)=>({id:String(i),nickname:`P${i}`,stack:(i+1)*100})));
  for(let n=0;!hand.complete && n<100;n++){
    const view=hand.viewFor('s');
    assert.equal(view.players.reduce((n,p)=>n+p.stack,0)+view.pot,5500);
    if(view.runout)hand.timeout();else hand.act(hand.actorId!,'allIn');
    if(n===4)hand=HoldemHand.restore(hand.checkpoint());
  }
  assert.ok(hand.complete);const end=hand.viewFor('s');assert.ok(end.pots.length>=8);
  assert.equal(end.players.reduce((n,p)=>n+p.stack,0),5500);
  const saved=hand.checkpoint();hand.timeout();assert.deepEqual(hand.checkpoint(),saved);
  assert.throws(()=>new HoldemHand(Array.from({length:11},(_,i)=>({id:String(i),nickname:'P',stack:1000}))));
});

test('10 seated members rotate dealer and blinds through all ten physical positions over ten hands', async t => {
  const app=await setup(t,{autoSeat:true,nextHandMs:30,turnMs:10000});
  const peers:Peer[]=[];const ids:string[]=[];let code='';
  for(let i=0;i<10;i++){
    const p=await app.connect(`r${i}:s`);peers.push(p);
    p.send(i===0?{type:'create',game:'holdem',nickname:'R0',maxPlayers:10}:{type:'join',code,nickname:`R${i}`});
    const j=await p.next('joined') as Joined;ids.push(j.playerId);code=j.room.code;
  }
  peers[0].send({type:'startHand',previousHandId:null});
  for(let number=1;number<=10;number++){
    let room=await peers[0].room(r=>r.holdem?.number===number && r.holdem.street==='preflop');
    const hand=room.holdem!;
    assert.equal(hand.dealerId,ids[number-1]);
    assert.equal(hand.smallBlindId,ids[number%10]);assert.equal(hand.bigBlindId,ids[(number+1)%10]);
    assert.equal(new Set(room.players.map(p=>p.seat)).size,10);
    while(room.holdem!.street!=='complete'){
      const h=room.holdem!;peers[ids.indexOf(h.actorId!)].send({type:'act',handId:h.id,revision:h.revision,action:'fold'});
      room=await peers[0].room(r=>r.holdem?.id===h.id&&r.holdem.revision>h.revision);
      assert.equal(total(room),10000);
    }
  }
});

test('invalid duplicate membership checkpoint is rejected without rewriting stored data', async t => {
  const app=await setup(t,{store:memoryStore()});await app.close();
  const now=Date.now();const member={id:'p',accountId:'a',nickname:'P',token:'t',stack:1000,seat:0};
  for(const players of [[member,{...member,seat:1}],[member,{...member,id:'other',seat:1}]]){
    const initial={version:1 as const,savedAt:now,rooms:[{code:'ABCDEFGH',game:'holdem' as const,hostId:'p',nextSeat:2,dealerSeat:0,handNumber:0,seatLayout:10 as const,maxPlayers:10,players}]};
    const store=memoryStore(initial);
    await assert.rejects(setup(t,{store}),/Invalid room membership checkpoint/);
    assert.deepEqual(store.saved,initial);
  }
});

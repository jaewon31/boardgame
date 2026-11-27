import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LobbyRoom } from '@boardgame/shared';
import { memoryStore, reconnect, setup, sleep, table, total, type App, type Peer } from './support/seat-harness.ts';
import { prunePreActions, resolvePreAction, runPreActions, type PreAction } from '../src/preActions.ts';

// FT-FEAT-009 server-owned FOLD / unconditional CALL reservations.

const three = [['b:s1', 'B', 1], ['c:s1', 'C', 2]] as Array<[string, string, number]>;
const hp = (room: LobbyRoom, id: string) => room.holdem!.players.find(p => p.id === id)!;
type Seated = { peers: Record<string, Peer>; ids: { a: string; b: string; c: string }; host: Peer };
async function threeHanded(app: App): Promise<Seated> {
  const { host, hostId, guests: [b, c] } = await table(app, three);
  return { host, peers: { [hostId]: host, [b.id]: b.peer, [c.id]: c.peer }, ids: { a: hostId, b: b.id, c: c.id } };
}
async function start(s: Seated) {
  s.host.send({ type: 'startHand', previousHandId: null });
  return s.host.room(r => !!r.holdem && r.holdem.street !== 'complete');
}
async function act(s: Seated, room: LobbyRoom, action: string, amount?: number) {
  const actor = room.holdem!.actorId!;
  s.peers[actor].send({ type: 'act', handId: room.holdem!.id, revision: room.holdem!.revision, action, ...(amount !== undefined ? { amount } : {}) });
  return s.host.room(r => !r.holdem || r.holdem.id !== room.holdem!.id || r.holdem.revision > room.holdem!.revision);
}
/** `room` if it already satisfies `predicate`, otherwise the next host snapshot that does. */
const reach = (s: Seated, room: LobbyRoom, predicate: (r: LobbyRoom) => boolean, ms?: number) => predicate(room) ? Promise.resolve(room) : s.host.room(predicate, ms);
/** Someone who is not on turn now (and not `except`). */
const waiting = (room: LobbyRoom, except?: string) => room.holdem!.players.find(p => p.id !== room.holdem!.actorId && p.id !== except && !p.folded)!.id;

test('reserve, replace (fold ⇄ call are exclusive), cancel; only the owner sees its reservation', async t => {
  const app = await setup(t);
  const s = await threeHanded(app);
  const room = await start(s);
  const who = waiting(room), handId = room.holdem!.id;
  s.peers[who].send({ type: 'preAction', street: room.holdem!.street, requestId: randomUUID(), handId, action: 'fold' });
  let mine = await s.peers[who].room(r => r.preAction?.action === 'fold');
  assert.deepEqual(mine.preAction, { handId, action: 'fold' });
  const other = Object.keys(s.peers).find(id => id !== who)!;
  s.peers[who].send({ type: 'preAction', street: room.holdem!.street, requestId: randomUUID(), handId, action: 'call' });
  mine = await s.peers[who].room(r => r.preAction?.action === 'call');
  const seen = await s.peers[other].room(() => true);
  assert.equal(seen.preAction, null, 'never shown to other players');
  s.peers[who].send({ type: 'preAction', street: room.holdem!.street, requestId: randomUUID(), handId, action: null });
  mine = await s.peers[who].room(r => r.preAction === null);
  assert.equal(mine.holdem!.revision, room.holdem!.revision, 'reserving and cancelling never act');
  // Idempotent cancel: nothing reserved, still fine.
  s.peers[who].send({ type: 'preAction', street: room.holdem!.street, requestId: randomUUID(), handId, action: null });
  await s.peers[who].room(r => r.preAction === null);
});

test('unconditional call: a later raise is called; preflop owner on turn acts at once and only once', async t => {
  const app = await setup(t);
  const s = await threeHanded(app);
  let room = await start(s);
  const first = room.holdem!.actorId!;
  const bb = room.holdem!.bigBlindId;
  assert.notEqual(first, bb);
  s.peers[bb].send({ type: 'preAction', street: room.holdem!.street, requestId: randomUUID(), handId: room.holdem!.id, action: 'call' });
  await s.peers[bb].room(r => r.preAction?.action === 'call');
  room = await act(s, room, 'raise', 100);           // first player raises to 100
  for (let guard = 0; guard < 4 && room.holdem!.actorId !== bb && room.holdem!.street === 'preflop'; guard++) room = await act(s, room, 'call');
  // BB's turn came: the reservation called 100 without waiting for input.
  room = await reach(s, room, r => hp(r, bb).totalBet === 100);
  assert.equal(hp(room, bb).totalBet, 100, 'called the raise (20 → 100)');
  assert.equal(room.preAction, null);
  const bbView = await s.peers[bb].room(r => r.holdem!.revision >= room.holdem!.revision);
  assert.equal(bbView.preAction, null, 'removed after running');
  assert.equal(total(room), 3000, 'chips conserved');
});

test('short stack: the reserved call becomes an all-in call; nothing owed: it checks', async t => {
  const app = await setup(t);
  const s = await threeHanded(app);
  // The host buys 1,000 more so a raise can exceed the others' stacks.
  s.host.send({ type: 'requestRebuy', amount: 1000 });
  await s.host.room(r => r.players.find(p => p.id === s.ids.a)!.stack === 2000);
  let room = await start(s);
  const others = [s.ids.b, s.ids.c];
  // Bring the turn to the host while the others reserve a call.
  for (let guard = 0; guard < 4 && room.holdem!.actorId !== s.ids.a; guard++) room = await act(s, room, 'call');
  for (const id of others) if (room.holdem!.actorId !== id && !hp(room, id).folded) {
    s.peers[id].send({ type: 'preAction', street: room.holdem!.street, requestId: randomUUID(), handId: room.holdem!.id, action: 'call' });
    await s.peers[id].room(r => r.preAction?.action === 'call');
  }
  room = await act(s, room, 'allIn');                 // host shoves 2,000
  room = await reach(s, room, r => r.holdem!.street === 'complete' || r.holdem!.actorId === null || others.every(id => hp(r, id).stack === 0 || hp(r, id).folded), 4000);
  for (const id of others) assert.equal(hp(room, id).folded, false, 'not folded');
  assert.ok(others.some(id => hp(room, id).stack === 0), 'a reserved call with fewer chips goes all-in');
  // Second hand: nothing owed on the flop → a reserved call checks.
  const app2 = await setup(t);
  const t2 = await threeHanded(app2);
  room = await start(t2);
  // Limp around: SB and the first player call, BB checks → flop with nothing owed.
  for (let guard = 0; guard < 6 && room.holdem!.street === 'preflop'; guard++) room = await act(t2, room, room.holdem!.actorId === room.holdem!.bigBlindId ? 'check' : 'call');
  assert.equal(room.holdem!.street, 'flop');
  const later = waiting(room);
  t2.peers[later].send({ type: 'preAction', street: room.holdem!.street, requestId: randomUUID(), handId: room.holdem!.id, action: 'call' });
  await t2.peers[later].room(r => r.preAction?.action === 'call');
  const before = hp(room, later).totalBet;
  for (let guard = 0; guard < 3 && room.holdem!.actorId !== later && room.holdem!.street === 'flop'; guard++) room = await act(t2, room, 'check');
  room = await reach(t2, room, r => r.holdem!.street !== 'flop' || r.holdem!.actorId !== later);
  assert.equal(hp(room, later).totalBet, before, 'checked: no chips moved');
  assert.equal(hp(room, later).folded, false);
});

test('a reservation wins over the disconnect auto check/fold and survives a reconnect', async t => {
  const app = await setup(t); // offlineGraceMs 20 in the harness
  const s = await threeHanded(app);
  let room = await start(s);
  const bb = room.holdem!.bigBlindId;
  s.peers[bb].send({ type: 'preAction', street: room.holdem!.street, requestId: randomUUID(), handId: room.holdem!.id, action: 'call' });
  await s.peers[bb].room(r => r.preAction?.action === 'call');
  // Reconnect keeps it (same account, new socket).
  const token = bb === s.ids.b ? 'b:s1' : bb === s.ids.c ? 'c:s1' : 'a:s1';
  const back = await reconnect(app, token);
  assert.equal(back.joined.room.preAction?.action, 'call', 'restored on reconnect');
  s.peers[bb] = back.peer;
  // Now drop the connection: without the reservation the 20 ms grace would fold BB facing a raise.
  back.peer.socket.close();
  await sleep(60);
  room = await act(s, room, 'raise', 80);
  for (let guard = 0; guard < 4 && room.holdem!.actorId !== bb && room.holdem!.street === 'preflop'; guard++) room = await act(s, room, 'call');
  room = await reach(s, room, r => hp(r, bb).totalBet === 80 || hp(r, bb).folded);
  assert.equal(hp(room, bb).folded, false, 'the reservation ran instead of the auto fold');
  assert.equal(hp(room, bb).totalBet, 80);
});

test('old hand ids, folded or all-in players are refused; reservations never carry into the next hand', async t => {
  const app = await setup(t, { nextHandMs: 50 });
  const s = await threeHanded(app);
  let room = await start(s);
  const who = waiting(room);
  s.peers[who].send({ type: 'preAction', street: room.holdem!.street, requestId: randomUUID(), handId: 'not-this-hand', action: 'fold' });
  assert.equal((await s.peers[who].next('error') as { code: string }).code, 'PRE_ACTION_INVALID');
  s.peers[who].send({ type: 'preAction', street: room.holdem!.street, requestId: randomUUID(), handId: room.holdem!.id, action: 'call' });
  await s.peers[who].room(r => r.preAction?.action === 'call');
  const firstHand = room.holdem!.id;
  // Everyone else folds out; the hand ends before `who` acts (or `who` auto-calls and later folds out).
  for (let guard = 0; guard < 10 && room.holdem!.id === firstHand && room.holdem!.street !== 'complete'; guard++) room = await act(s, room, room.holdem!.actorId === who ? 'call' : 'fold');
  const next = await s.peers[who].room(r => !!r.holdem && r.holdem.id !== firstHand, 4000);
  assert.equal(next.preAction, null, 'cleared for the new hand');
  s.peers[who].send({ type: 'preAction', street: 'preflop', requestId: randomUUID(), handId: firstHand, action: 'fold' });
  assert.equal((await s.peers[who].next('error') as { code: string }).code, 'PRE_ACTION_INVALID', 'previous hand id refused');
  // A folded player cannot reserve.
  let cur = next;
  const folder = cur.holdem!.actorId!;
  cur = await act(s, cur, 'fold');
  s.peers[folder].send({ type: 'preAction', street: cur.holdem!.street, requestId: randomUUID(), handId: cur.holdem!.id, action: 'call' });
  assert.equal((await s.peers[folder].next('error') as { code: string }).code, 'PRE_ACTION_INVALID');
});

test('turn race: a reservation that arrives on the owner\'s turn runs once; a late cancel is a no-op; duplicates do nothing more', async t => {
  const app = await setup(t);
  const s = await threeHanded(app);
  const room = await start(s);
  const actor = room.holdem!.actorId!;
  s.peers[actor].send({ type: 'preAction', street: room.holdem!.street, requestId: randomUUID(), handId: room.holdem!.id, action: 'call' });
  s.peers[actor].send({ type: 'preAction', street: room.holdem!.street, requestId: randomUUID(), handId: room.holdem!.id, action: 'call' }); // duplicate in flight
  s.peers[actor].send({ type: 'preAction', street: room.holdem!.street, requestId: randomUUID(), handId: room.holdem!.id, action: null });   // cancel arrives after it ran
  const after = await s.host.room(r => r.holdem!.revision > room.holdem!.revision);
  assert.equal(hp(after, actor).totalBet, 20, 'called the big blind once');
  await sleep(80);
  const final = (await reconnect(app, actor === s.ids.a ? 'a:s1' : actor === s.ids.b ? 'b:s1' : 'c:s1')).joined.room;
  assert.equal(hp(final, actor).totalBet, 20, 'no second call');
  assert.equal(final.preAction, null);
  assert.equal(total(final), 3000);
});

test('restart: a saved reservation of the running hand is restored and still runs once', async t => {
  const store = memoryStore();
  const first = await setup(t, { store });
  const s = await threeHanded(first);
  const room = await start(s);
  const bb = room.holdem!.bigBlindId;
  s.peers[bb].send({ type: 'preAction', street: room.holdem!.street, requestId: randomUUID(), handId: room.holdem!.id, action: 'call' });
  await s.peers[bb].room(r => r.preAction?.action === 'call');
  await sleep(20);
  await first.close();
  const saved = structuredClone(store.saved!);
  assert.deepEqual(saved.rooms[0].preActions?.map(r => [r.playerId, r.handId, r.action]), [[bb, room.holdem!.id, 'call']]);
  // Not on turn at restore: kept.
  const app = await setup(t, { store: memoryStore(structuredClone(saved)) });
  const token = bb === s.ids.b ? 'b:s1' : bb === s.ids.c ? 'c:s1' : 'a:s1';
  assert.equal((await reconnect(app, token)).joined.room.preAction?.action, 'call');
  await app.close();
  // A reservation of another hand in the file is dropped.
  const stale = structuredClone(saved);
  stale.rooms[0].preActions = [{ playerId: bb, handId: 'old-hand', action: 'fold', setAt: 1 }];
  const app2 = await setup(t, { store: memoryStore(stale) });
  assert.equal((await reconnect(app2, token)).joined.room.preAction, null);
});

test('pure rules: fold stays fold, call checks when nothing is owed, invalid owners are pruned, a failing act is not retried', () => {
  const legal = (canCheck: boolean) => ({ canCheck, callAmount: canCheck ? 0 : 30, canRaise: true, minRaiseTo: 40, maxRaiseTo: 1000, canAllIn: true });
  assert.equal(resolvePreAction('fold', legal(true)), 'fold');
  assert.equal(resolvePreAction('call', legal(true)), 'check');
  assert.equal(resolvePreAction('call', legal(false)), 'call');
  const players = [{ id: 'a', folded: false, stack: 100 }, { id: 'b', folded: true, stack: 100 }, { id: 'c', folded: false, stack: 0 }];
  let calls = 0;
  const hand = { id: 'h', complete: false, actorId: 'a' as string | null, players, legalFor: () => legal(false), act: () => { calls++; throw new Error('refused'); } };
  const list: PreAction[] = [{ playerId: 'a', handId: 'h', action: 'call', setAt: 1 }, { playerId: 'b', handId: 'h', action: 'fold', setAt: 1 },
    { playerId: 'c', handId: 'h', action: 'call', setAt: 1 }, { playerId: 'a', handId: 'old', action: 'fold', setAt: 1 }];
  assert.deepEqual(prunePreActions(list, hand).map(r => r.playerId), ['a']);
  assert.deepEqual(runPreActions(list, hand), [], 'removed before acting, not retried after a refusal');
  assert.equal(calls, 1);
  assert.deepEqual(prunePreActions(list, { ...hand, complete: true }), []);
});

// Regression for FT-BUG-009: an offline predecessor must not skip/override the next reservation.
for (const disconnected of [false, true]) test(`automatic predecessor rechecks ${disconnected ? 'disconnected' : 'connected'} caller before auto-fold`, async t => {
  const events: any[] = [];
  const app=await setup(t,{offlineGraceMs:40,turnMs:2000,seatEvents:e=>events.push(e)});
  const s=await threeHanded(app), room=await start(s);
  s.peers[s.ids.b].send({type:'preAction',handId:room.holdem!.id,street:'preflop',requestId:randomUUID(),action:'call'});
  await s.peers[s.ids.b].room(r=>r.preAction?.action==='call');
  if(disconnected){s.peers[s.ids.b].socket.terminate();await sleep(70);}
  s.host.socket.terminate();
  const next=await s.peers[s.ids.c].room(r=>r.holdem!.revision>=2);
  assert.equal(next.holdem!.actorId,s.ids.c);
  assert.equal(hp(next,s.ids.b).folded,false);
  assert.equal(hp(next,s.ids.b).totalBet,20);
  assert.equal(total(next),3000);
  assert.equal(next.preAction,null,'reservations stay private');
  await sleep(80);
  const recovered=await reconnect(app,'b:s1');
  assert.equal(recovered.joined.room.preAction,null);
  assert.equal(recovered.joined.room.holdem!.revision,next.holdem!.revision,'no second action/timer');
  assert.equal(events.filter(e=>e.event==='pre_action').length,1);
});

test('timeout predecessor drains consecutive CALL reservations exactly once, old timer cannot play next actor',async t=>{
  const app=await setup(t,{turnMs:300});const s=await threeHanded(app),room=await start(s);
  for(const id of [s.ids.b,s.ids.c]){
    s.peers[id].send({type:'preAction',handId:room.holdem!.id,street:'preflop',requestId:randomUUID(),action:'call'});
    await s.peers[id].room(r=>r.preAction?.action==='call');
  }
  const next=await s.peers[s.ids.c].room(r=>r.holdem!.street==='flop');
  assert.equal(hp(next,s.ids.a).folded,true);
  assert.equal(hp(next,s.ids.b).totalBet,20);assert.equal(hp(next,s.ids.c).totalBet,20);
  assert.equal(next.holdem!.actorId,s.ids.b);assert.equal(next.preAction,null);
  assert.equal(total(next),3000);
  await sleep(50);
  const fresh=(await reconnect(app,'c:s1')).joined.room;
  assert.equal(fresh.holdem!.revision,next.holdem!.revision);
});

test('new actor reservation wins during disconnect grace; without a reservation the full grace remains',async t=>{
  const app=await setup(t,{offlineGraceMs:200,turnMs:2000});const s=await threeHanded(app),room=await start(s);
  s.host.socket.terminate();
  const offline=await s.peers[s.ids.c].room(r=>r.players.find(p=>p.id===s.ids.a)?.connected===false);
  assert.equal(offline.holdem!.revision,room.holdem!.revision);
  await sleep(70);
  assert.equal((await reconnect(app,'c:s1')).joined.room.holdem!.revision,room.holdem!.revision);
  const a=await reconnect(app,'a:s1');
  a.peer.send({type:'preAction',handId:room.holdem!.id,street:'preflop',requestId:randomUUID(),action:'call'});
  const next=await a.peer.room(r=>r.holdem!.revision>room.holdem!.revision);
  assert.equal(hp(next,s.ids.a).totalBet,20);
  await sleep(220);
  assert.equal((await reconnect(app,'a:s1')).joined.room.holdem!.revision,next.holdem!.revision);
});

test('delayed previous-street reserve and cancel are refused without altering current reservation',async t=>{
  const app=await setup(t);const s=await threeHanded(app);let room=await start(s);
  const handId=room.holdem!.id;
  while(room.holdem!.street==='preflop')room=await act(s,room,room.holdem!.legal?.canCheck?'check':(room.holdem!.actorId===room.holdem!.bigBlindId?'check':'call'));
  const later=s.ids.a;
  s.peers[later].send({type:'preAction',handId,street:'flop',requestId:randomUUID(),action:'call'});
  await s.peers[later].room(r=>r.preAction?.action==='call');
  for(const action of ['fold',null]){
    s.peers[later].send({type:'preAction',handId,street:'preflop',requestId:randomUUID(),action});
    assert.equal((await s.peers[later].error()).code,'PRE_ACTION_INVALID');
  }
  const restored=(await reconnect(app,'a:s1')).joined.room;
  assert.equal(restored.preAction?.action,'call');assert.equal(restored.holdem!.revision,room.holdem!.revision);
  s.peers[s.ids.b].send({type:'preAction',handId,street:'flop',requestId:randomUUID(),action:'fold'});
  const folded=await s.peers[s.ids.c].room(r=>hp(r,s.ids.b).folded);
  assert.equal(hp(folded,s.ids.b).folded,true,'FOLD is fold even when check is available');
});

test('duplicate executed request never re-arms; duplicate cancellation never removes a newer reservation; restart keeps IDs',async t=>{
  const store=memoryStore();const app=await setup(t,{store});const s=await threeHanded(app),room=await start(s);
  const call={type:'preAction',handId:room.holdem!.id,street:'preflop',requestId:randomUUID(),action:'call'};
  s.host.send(call);const after=await s.host.room(r=>r.holdem!.revision>0);
  s.host.send(call);await s.host.room(r=>r.holdem!.revision===after.holdem!.revision);
  assert.equal((await reconnect(app,'a:s1')).joined.room.preAction,null,'duplicate cannot queue a second call');
  const p=s.peers[s.ids.c];
  const cancel={...call,requestId:randomUUID(),action:null};
  p.send(cancel);await p.room(r=>r.preAction===null);
  p.send({...call,requestId:randomUUID(),action:'fold'});await p.room(r=>r.preAction?.action==='fold');
  p.send(cancel);await p.room(r=>r.preAction?.action==='fold');
  await app.close();const app2=await setup(t,{store,recoveryMs:10000});
  const restored=await reconnect(app2,'a:s1');restored.peer.send(call);
  const same=await restored.peer.room(r=>r.preAction===null);
  assert.equal(same.holdem!.revision,after.holdem!.revision);
});

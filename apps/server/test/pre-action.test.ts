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
/** 7-5 PLAY-02: the small blind owes chips preflop, so its CALL reservation is an unconditional call (not a check). */
const smallBlindOf = (room: LobbyRoom) => room.holdem!.players.find(p => p.id !== room.holdem!.bigBlindId && p.roundBet === room.holdem!.smallBlind)!.id;
const tokenOf = (s: Seated, id: string) => id === s.ids.a ? 'a:s1' : id === s.ids.b ? 'b:s1' : 'c:s1';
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
  s.peers[who].send({ type: 'preAction', street: room.holdem!.street, requestId: randomUUID(), handId, action: 'callAny' });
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

// 7-5 PLAY-02: the unconditional call is reserved by a player who owes chips (the small blind). Before 7-5 this test used
// the big blind with nothing owed; that reservation is now a check reservation (see the PLAY-02 tests below).
test('unconditional call: a later raise is called; preflop owner on turn acts at once and only once', async t => {
  const app = await setup(t);
  const s = await threeHanded(app);
  let room = await start(s);
  const first = room.holdem!.actorId!;
  const sb = smallBlindOf(room);
  assert.notEqual(first, sb);
  s.peers[sb].send({ type: 'preAction', street: room.holdem!.street, requestId: randomUUID(), handId: room.holdem!.id, action: 'callAny' });
  const reserved = await s.peers[sb].room(r => r.preAction?.action === 'call');
  assert.equal(reserved.preAction!.checkOnly, undefined, 'owing chips: an unconditional call, not a check');
  room = await act(s, room, 'raise', 100);           // first player raises to 100
  // SB's turn came: the reservation called 100 without waiting for input.
  room = await reach(s, room, r => hp(r, sb).totalBet === 100);
  assert.equal(hp(room, sb).totalBet, 100, 'called the raise (10 → 100)');
  assert.equal(room.preAction, null);
  const sbView = await s.peers[sb].room(r => r.holdem!.revision >= room.holdem!.revision);
  assert.equal(sbView.preAction, null, 'removed after running');
  assert.equal(total(room), 3000, 'chips conserved');
});

test('short stack: the reserved call becomes an all-in call; nothing owed: it checks', async t => {
  const app = await setup(t);
  const s = await threeHanded(app);
  // The host buys 1,000 more so a raise can exceed the others' stacks.
  s.host.send({ type: 'requestRebuy', amount: 1000 });
  await s.host.room(r => r.players.find(p => p.id === s.ids.a)!.stack === 2000);
  let room = await start(s);
  // 7-5 PLAY-02: the host opens; the small blind (owes chips) reserves an unconditional call, the big blind (owes
  // nothing yet) gets a check reservation that the shove cancels, so the big blind decides on its own turn.
  assert.equal(room.holdem!.actorId, s.ids.a, 'the host (button) acts first three-handed');
  const sb = smallBlindOf(room), bb = room.holdem!.bigBlindId;
  for (const id of [sb, bb]) {
    // 7-5 R1: the SB reserves the explicit unconditional call; the BB (owes nothing) a check.
    s.peers[id].send({ type: 'preAction', street: room.holdem!.street, requestId: randomUUID(), handId: room.holdem!.id, action: id === sb ? 'callAny' : 'check' });
    await s.peers[id].room(r => r.preAction?.action === 'call');
  }
  room = await act(s, room, 'allIn');                 // host shoves 2,000
  room = await reach(s, room, r => r.holdem!.actorId === bb || r.holdem!.street === 'complete', 4000);
  assert.equal(hp(room, sb).folded, false, 'not folded');
  assert.equal(hp(room, sb).stack, 0, 'a reserved call with fewer chips goes all-in');
  assert.equal(room.holdem!.actorId, bb, 'the check reservation did not call: the big blind is on turn');
  assert.equal((await s.peers[bb].room(r => !!r.holdem && r.holdem.revision >= room.holdem!.revision)).preAction, null, 'and it is gone');
  room = await act(s, room, 'fold');
  assert.equal(total(room), 4000, 'chips conserved (host bought 1,000)');
  // Second hand: nothing owed on the flop → a reserved call checks.
  const app2 = await setup(t);
  const t2 = await threeHanded(app2);
  room = await start(t2);
  // Limp around: SB and the first player call, BB checks → flop with nothing owed.
  for (let guard = 0; guard < 6 && room.holdem!.street === 'preflop'; guard++) room = await act(t2, room, room.holdem!.actorId === room.holdem!.bigBlindId ? 'check' : 'call');
  assert.equal(room.holdem!.street, 'flop');
  const later = waiting(room);
  // 7-5 R1: an older client's CALL with nothing owed (legacy request) only ever checks.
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
  // 7-5 PLAY-02: the small blind owes chips, so its CALL is unconditional (the big blind's would be a check reservation).
  const sb = smallBlindOf(room);
  s.peers[sb].send({ type: 'preAction', street: room.holdem!.street, requestId: randomUUID(), handId: room.holdem!.id, action: 'callAny' });
  await s.peers[sb].room(r => r.preAction?.action === 'call');
  // Reconnect keeps it (same account, new socket).
  const back = await reconnect(app, tokenOf(s, sb));
  assert.equal(back.joined.room.preAction?.action, 'call', 'restored on reconnect');
  assert.equal(back.joined.room.preAction?.checkOnly, undefined);
  s.peers[sb] = back.peer;
  // Now drop the connection: without the reservation the 20 ms grace would fold SB facing a raise.
  back.peer.socket.close();
  await sleep(60);
  room = await act(s, room, 'raise', 80);
  room = await reach(s, room, r => hp(r, sb).totalBet === 80 || hp(r, sb).folded);
  assert.equal(hp(room, sb).folded, false, 'the reservation ran instead of the auto fold');
  assert.equal(hp(room, sb).totalBet, 80);
});

test('old hand ids, folded or all-in players are refused; reservations never carry into the next hand', async t => {
  const app = await setup(t, { nextHandMs: 50 });
  const s = await threeHanded(app);
  let room = await start(s);
  const who = waiting(room);
  s.peers[who].send({ type: 'preAction', street: room.holdem!.street, requestId: randomUUID(), handId: 'not-this-hand', action: 'fold' });
  assert.equal((await s.peers[who].next('error') as { code: string }).code, 'PRE_ACTION_INVALID');
  s.peers[who].send({ type: 'preAction', street: room.holdem!.street, requestId: randomUUID(), handId: room.holdem!.id, action: 'callAny' });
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
  s.peers[folder].send({ type: 'preAction', street: cur.holdem!.street, requestId: randomUUID(), handId: cur.holdem!.id, action: 'callAny' });
  assert.equal((await s.peers[folder].next('error') as { code: string }).code, 'PRE_ACTION_INVALID');
});

test('turn race: a reservation that arrives on the owner\'s turn runs once; a late cancel is a no-op; duplicates do nothing more', async t => {
  const app = await setup(t);
  const s = await threeHanded(app);
  const room = await start(s);
  const actor = room.holdem!.actorId!;
  s.peers[actor].send({ type: 'preAction', street: room.holdem!.street, requestId: randomUUID(), handId: room.holdem!.id, action: 'callAny' });
  s.peers[actor].send({ type: 'preAction', street: room.holdem!.street, requestId: randomUUID(), handId: room.holdem!.id, action: 'callAny' }); // duplicate in flight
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
  // 7-5 PLAY-02: the small blind owes chips, so this is an unconditional call saved with its street.
  const bb = smallBlindOf(room);
  s.peers[bb].send({ type: 'preAction', street: room.holdem!.street, requestId: randomUUID(), handId: room.holdem!.id, action: 'callAny' });
  await s.peers[bb].room(r => r.preAction?.action === 'call');
  await sleep(20);
  await first.close();
  const saved = structuredClone(store.saved!);
  assert.deepEqual(saved.rooms[0].preActions?.map(r => [r.playerId, r.handId, r.action, r.street]), [[bb, room.holdem!.id, 'callAny', 'preflop']]);
  // Not on turn at restore: kept.
  const app = await setup(t, { store: memoryStore(structuredClone(saved)) });
  const token = tokenOf(s, bb);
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
  // 7-5 R1: the stored unconditional call is `callAny`; a check reservation only checks.
  assert.equal(resolvePreAction('callAny', legal(true)), 'check');
  assert.equal(resolvePreAction('callAny', legal(false)), 'call');
  assert.equal(resolvePreAction('check', legal(false)), 'check');
  const players = [{ id: 'a', folded: false, stack: 100 }, { id: 'b', folded: true, stack: 100 }, { id: 'c', folded: false, stack: 0 }];
  let calls = 0;
  const hand = { id: 'h', complete: false, actorId: 'a' as string | null, players, legalFor: () => legal(false), act: () => { calls++; throw new Error('refused'); }, owedBy: () => 30, timingSnapshot: () => ({ street: 'flop' }) };
  const list: PreAction[] = [{ playerId: 'a', handId: 'h', action: 'callAny', setAt: 1 }, { playerId: 'b', handId: 'h', action: 'fold', setAt: 1 },
    { playerId: 'c', handId: 'h', action: 'callAny', setAt: 1 }, { playerId: 'a', handId: 'old', action: 'fold', setAt: 1 }];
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
  s.peers[s.ids.b].send({type:'preAction',handId:room.holdem!.id,street:'preflop',requestId:randomUUID(),action:'callAny'});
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
    // 7-5 R1: explicit unconditional call for the player who owes chips; the BB (owes nothing) reserves a check.
    s.peers[id].send({type:'preAction',handId:room.holdem!.id,street:'preflop',requestId:randomUUID(),action:id===room.holdem!.bigBlindId?'check':'callAny'});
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
  a.peer.send({type:'preAction',handId:room.holdem!.id,street:'preflop',requestId:randomUUID(),action:'callAny'});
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
  // Nothing owed on the flop: a check reservation (7-5 R1: legacy CALL here would be check-only too).
  s.peers[later].send({type:'preAction',handId,street:'flop',requestId:randomUUID(),action:'check'});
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
  const call={type:'preAction',handId:room.holdem!.id,street:'preflop',requestId:randomUUID(),action:'callAny'};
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

// ---- 7-5 PLAY-02: check reservation (check only; a bet/raise or a new street cancels it) ----
/** Flop with nothing owed: everyone limps (SB calls, BB checks). */
async function limpToFlop(s: Seated, room: LobbyRoom) {
  for (let guard = 0; guard < 6 && room.holdem!.street === 'preflop'; guard++) room = await act(s, room, room.holdem!.actorId === room.holdem!.bigBlindId ? 'check' : 'call');
  assert.equal(room.holdem!.street, 'flop');
  return room;
}
const reserve = (s: Seated, id: string, room: LobbyRoom, action: 'fold' | 'call' | 'check' | null, street = room.holdem!.street) =>
  s.peers[id].send({ type: 'preAction', street, requestId: randomUUID(), handId: room.holdem!.id, action });

test('PLAY-02 check reservation checks when nothing is owed and is shown as check-only', async t => {
  const app = await setup(t);
  const s = await threeHanded(app);
  let room = await limpToFlop(s, await start(s));
  const actor = room.holdem!.actorId!, later = waiting(room);
  reserve(s, later, room, 'check');
  const mine = await s.peers[later].room(r => r.preAction?.checkOnly === true);
  assert.deepEqual(mine.preAction, { handId: room.holdem!.id, action: 'call', checkOnly: true }, 'older clients see their check/call button reserved');
  assert.equal(mine.checkReservation, true, 'capability advertised');
  const before = hp(room, later).totalBet;
  room = await act(s, room, 'check');
  if (room.holdem!.actorId !== later && room.holdem!.street === 'flop') room = await act(s, room, 'check');
  room = await reach(s, room, r => r.holdem!.street !== 'flop' || r.holdem!.actorId !== later);
  assert.equal(hp(room, later).totalBet, before, 'checked: no chips moved');
  assert.equal(hp(room, later).folded, false);
  assert.notEqual(actor, later);
  assert.equal(total(room), 3000);
});

for (const kind of ['bet', 'raise'] as const) test(`PLAY-02 a ${kind} after a check reservation cancels it at once (no call, no fold, normal turn and timer)`, async t => {
  const app = await setup(t, { turnMs: 5000 });
  const s = await threeHanded(app);
  let room = await start(s);
  let checker: string;
  if (kind === 'raise') {
    // Preflop: the big blind owes nothing; its check reservation must not call the raise.
    checker = room.holdem!.bigBlindId;
    reserve(s, checker, room, 'check');
    await s.peers[checker].room(r => r.preAction?.checkOnly === true);
    room = await act(s, room, 'raise', 100);
  } else {
    room = await limpToFlop(s, room);
    checker = waiting(room);
    reserve(s, checker, room, 'check');
    await s.peers[checker].room(r => r.preAction?.checkOnly === true);
    room = await act(s, room, 'raise', 40);
  }
  // Cancelled in the same broadcast as the bet: the checker's own view drops it immediately.
  // (The host's queue is read by `act`, so the host's own snapshot of the bet is `room`.)
  const view = checker === s.ids.a ? room : await s.peers[checker].room(r => !!r.holdem && r.holdem.revision >= room.holdem!.revision);
  assert.equal(view.preAction, null, 'cancelled by the server');
  const before = hp(room, checker).totalBet;
  for (let guard = 0; guard < 3 && room.holdem!.actorId !== checker; guard++) room = await act(s, room, 'call');
  room = await reach(s, room, r => r.holdem!.actorId === checker);
  await sleep(120);
  const now = (await reconnect(app, tokenOf(s, checker))).joined.room;
  assert.equal(now.holdem!.actorId, checker, 'still on turn: nothing was auto-played');
  assert.equal(hp(now, checker).totalBet, before, 'no auto call');
  assert.equal(hp(now, checker).folded, false, 'no auto fold');
  assert.ok(now.holdem!.legal && !now.holdem!.legal.canCheck, 'normal buttons: call / fold / raise');
  assert.ok(now.holdem!.deadline! > Date.now(), 'the normal turn timer runs');
  assert.equal(total(now), 3000);
});

test('PLAY-02 check never turns into an all-in call for a short stack', async t => {
  const app = await setup(t);
  const s = await threeHanded(app);
  s.host.send({ type: 'requestRebuy', amount: 1000 });
  await s.host.room(r => r.players.find(p => p.id === s.ids.a)!.stack === 2000);
  let room = await start(s);
  const bb = room.holdem!.bigBlindId;
  reserve(s, bb, room, 'check');
  await s.peers[bb].room(r => r.preAction?.checkOnly === true);
  assert.equal(room.holdem!.actorId, s.ids.a);
  room = await act(s, room, 'allIn');
  for (let guard = 0; guard < 3 && room.holdem!.actorId !== bb && room.holdem!.street !== 'complete'; guard++) room = await act(s, room, 'fold');
  room = await reach(s, room, r => r.holdem!.actorId === bb);
  await sleep(60);
  const view = (await reconnect(app, tokenOf(s, bb))).joined.room;
  assert.equal(view.holdem!.actorId, bb);
  assert.equal(hp(view, bb).stack, 980, 'no all-in call');
});

test('PLAY-02 late check request after a bet is refused; a fold reservation still folds; the race leaves no reservation', async t => {
  const app = await setup(t);
  const s = await threeHanded(app);
  let room = await limpToFlop(s, await start(s));
  const later = waiting(room);
  room = await act(s, room, 'raise', 40);               // the bet is applied before the (late) check request arrives
  s.peers[later].clear();
  reserve(s, later, room, 'check');
  // 7-5 PLAY-02 final policy (user decision, R1 follow-up): refused without an error message; the snapshot just shows no
  // reservation (previously this asserted PRE_ACTION_INVALID with the check-cancel message).
  assert.equal((await s.peers[later].room(r => r.holdem?.id === room.holdem!.id)).preAction, null);
  await sleep(100);
  assert.deepEqual(s.peers[later].queue.filter(m => m.type === 'error'), [], 'no error for a check refused because chips are owed');
  assert.equal((await reconnect(app, tokenOf(s, later))).joined.room.preAction, null);
  // Reserve check and then a bet races in: whichever comes first, no call happens for the checker.
  const app2 = await setup(t);
  const s2 = await threeHanded(app2);
  let r2 = await limpToFlop(s2, await start(s2));
  const checker = waiting(r2), bettor = r2.holdem!.actorId!;
  const before = hp(r2, checker).totalBet;
  reserve(s2, checker, r2, 'check');
  s2.peers[bettor].send({ type: 'act', handId: r2.holdem!.id, revision: r2.holdem!.revision, action: 'raise', amount: 40 });
  r2 = await s2.host.room(r => hp(r, bettor).totalBet === before + 40);
  await sleep(40);
  const after = (await reconnect(app2, tokenOf(s2, checker))).joined.room;
  assert.equal(after.preAction, null, 'no check reservation survives a bet, in either order');
  assert.equal(hp(after, checker).totalBet, before, 'never called');
  // FOLD reservation unchanged: it folds facing the bet.
  const folder = Object.keys(s2.peers).find(id => id !== bettor && id !== checker && !hp(after, id).folded && after.holdem!.actorId !== id);
  if (folder) {
    reserve(s2, folder, after, 'fold');
    await s2.peers[folder].room(r => r.preAction?.action === 'fold');
  }
});

test('PLAY-02 a check reservation belongs to its street; a new street or a new hand drops it', async t => {
  const app = await setup(t, { nextHandMs: 50 });
  const s = await threeHanded(app);
  let room = await limpToFlop(s, await start(s));
  // Reserve on the flop, then the flop is checked through by the others until the reserver acts; the reserver's
  // own turn uses it. A reservation of a player whose street already ended never acts on the next street.
  const pure = await import('../src/preActions.ts');
  const fake = { id: 'h', complete: false, actorId: 'x' as string | null, players: [{ id: 'x', folded: false, stack: 100 }],
    legalFor: () => ({ canCheck: true, callAmount: 0, canRaise: true, minRaiseTo: 20, maxRaiseTo: 100, canAllIn: true }), act: () => { throw new Error('must not act'); },
    owedBy: () => 0, timingSnapshot: () => ({ street: 'turn' }) };
  assert.deepEqual(pure.prunePreActions([{ playerId: 'x', handId: 'h', action: 'check', setAt: 1, street: 'flop' }], fake), [], 'flop check dropped on the turn');
  assert.deepEqual(pure.runPreActions([{ playerId: 'x', handId: 'h', action: 'check', setAt: 1, street: 'flop' }], fake), []);
  assert.equal(pure.prunePreActions([{ playerId: 'x', handId: 'h', action: 'check', setAt: 1, street: 'turn' }], { ...fake, owedBy: () => 20 }).length, 0, 'owed chips drop it');
  assert.equal(pure.prunePreActions([{ playerId: 'x', handId: 'h', action: 'callAny', setAt: 1, street: 'flop' }], { ...fake, owedBy: () => 20 }).length, 1, 'an unconditional call stays');
  // Previous-street request is refused (existing street guard) and a new hand starts with none.
  reserve(s, waiting(room), room, 'check', 'preflop');
  assert.equal((await s.peers[waiting(room)].error()).code, 'PRE_ACTION_INVALID');
  const handId = room.holdem!.id;
  const later = waiting(room);
  reserve(s, later, room, 'check');
  await s.peers[later].room(r => r.preAction?.checkOnly === true);
  for (let guard = 0; guard < 10 && room.holdem!.id === handId && room.holdem!.street !== 'complete'; guard++) room = await act(s, room, room.holdem!.actorId === later ? 'check' : 'fold');
  const next = await s.peers[later].room(r => !!r.holdem && r.holdem.id !== handId, 4000);
  assert.equal(next.preAction, null, 'never carried into the next hand');
});

test('PLAY-02 compatibility: CALL with nothing owed (older clients) is a check; restart keeps check and drops it when owed; legacy saved CALL becomes check', async t => {
  const store = memoryStore();
  const first = await setup(t, { store });
  const s = await threeHanded(first);
  let room = await limpToFlop(s, await start(s));
  const later = waiting(room);
  reserve(s, later, room, 'call');                    // older client: its "체크 · 무조건 예약" button sends CALL
  const shown = await s.peers[later].room(r => !!r.preAction);
  assert.deepEqual(shown.preAction, { handId: room.holdem!.id, action: 'call', checkOnly: true });
  await sleep(20);
  await first.close();
  const saved = structuredClone(store.saved!);
  assert.deepEqual(saved.rooms[0].preActions?.map(r => [r.playerId, r.action, r.street]), [[later, 'check', 'flop']]);
  // Restart: still a check reservation.
  const app = await setup(t, { store: memoryStore(structuredClone(saved)) });
  assert.equal((await reconnect(app, tokenOf(s, later))).joined.room.preAction?.checkOnly, true);
  await app.close();
  // A file written before 7-5 has no street: its CALL is restored as a check of the current street.
  const legacy = structuredClone(saved);
  legacy.rooms[0].preActions = [{ playerId: later, handId: room.holdem!.id, action: 'call', setAt: 1 } as never];
  const app2 = await setup(t, { store: memoryStore(legacy) });
  assert.equal((await reconnect(app2, tokenOf(s, later))).joined.room.preAction?.checkOnly, true, 'legacy CALL → check');
  await app2.close();
  // Legacy CALL while chips are owed: dropped (the player decides on the turn) — never an unintended call.
  const pure = await import('../src/preActions.ts');
  const hand = { id: 'h', complete: false, actorId: 'y' as string | null, players: [{ id: 'x', folded: false, stack: 100 }],
    legalFor: () => null, act: () => { throw new Error('must not act'); }, owedBy: () => 40, timingSnapshot: () => ({ street: 'turn' }) };
  assert.deepEqual(pure.restorePreActions([{ playerId: 'x', handId: 'h', action: 'call', setAt: 1 }], hand), []);
  assert.deepEqual(pure.restorePreActions([{ playerId: 'x', handId: 'h', action: 'fold', setAt: 1 }], hand).map(r => r.action), ['fold'], 'legacy FOLD unchanged');
  // 7-5 R1: a CALL saved with a street (format before R1) is legacy too — dropped while owed; only `callAny` is kept.
  assert.deepEqual(pure.restorePreActions([{ playerId: 'x', handId: 'h', action: 'call', setAt: 1, street: 'turn' }], hand), [], 'pre-R1 CALL with street: legacy');
  assert.deepEqual(pure.restorePreActions([{ playerId: 'x', handId: 'h', action: 'callAny', setAt: 1, street: 'turn' }], hand).map(r => r.action), ['callAny'], 'explicit CALL ANY kept');
});

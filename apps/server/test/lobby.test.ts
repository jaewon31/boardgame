import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { test, type TestContext } from 'node:test';
import { WebSocket } from 'ws';
import type { ServerMessage } from '@boardgame/shared';
import { createAppServer } from '../src/http.ts';
import { attachLobby } from '../src/lobby.ts';

type Joined = Extract<ServerMessage, { type: 'joined' }>;
type RoomMessage = Extract<ServerMessage, { type: 'room' }>;

test('application heartbeat requires membership and does not change room state', async t => {
  const app=await setup(t), peer=await app.connect();
  peer.send({type:'ping',id:1});
  const denied=await peer.next('error');
  assert.equal(denied.type==='error' && denied.code,'SESSION_EXPIRED');
  await peer.create();
  peer.send({type:'ping',id:2});
  assert.deepEqual(await peer.next('pong'),{type:'pong',id:2});
});

test('only the authenticated loser can reveal and the reveal survives reconnection', async t => {
  const app=await setup(t);
  const a=await app.connect(), b=await app.connect();
  const first=await a.create();
  b.send({type:'join',code:first.room.code,nickname:'친구'});
  const second=await b.next('joined') as Joined;
  a.send({type:'startHand',previousHandId:null});
  const started=(await a.next('room',m=>m.type==='room' && !!m.room.holdem) as RoomMessage).room.holdem!;
  b.send({type:'revealCards',handId:started.id}); await b.next('error');
  a.send({type:'act',handId:started.id,revision:0,action:'allIn'});
  await b.next('room',m=>m.type==='room' && m.room.holdem?.revision===1);
  b.send({type:'act',handId:started.id,revision:1,action:'call'});
  const end=(await a.next('room',m=>m.type==='room' && m.room.holdem?.street==='complete') as RoomMessage).room.holdem!;
  const loser=end.players.find(p=>!p.revealed);
  if (!loser) { assert.ok(end.players.every(p=>p.cards?.length===2)); return; } // Split pots reveal both winners.
  const loserPeer=loser.id===first.playerId?a:b;
  const winnerPeer=loserPeer===a?b:a;
  const winnerId=loserPeer===a?second.playerId:first.playerId;
  winnerPeer.send({type:'revealCards',handId:started.id,playerId:loser.id});
  const unchanged=(await winnerPeer.next('room',m=>m.type==='room' && m.room.holdem?.street==='complete' && m.room.holdem.revision===end.revision) as RoomMessage).room.holdem!;
  assert.equal(unchanged.players.find(p=>p.id===loser.id)?.cards,null);
  loserPeer.send({type:'revealCards',handId:'old-hand'}); await loserPeer.next('error');
  loserPeer.send({type:'revealCards',handId:started.id});
  const shown=(await winnerPeer.next('room',m=>m.type==='room' && m.room.holdem?.revision===end.revision+1) as RoomMessage).room.holdem!;
  assert.equal(shown.players.find(p=>p.id===loser.id)?.cards?.length,2);
  const restored=await app.connect();
  restored.send({type:'resume',code:first.room.code,token:winnerId===first.playerId?first.token:second.token});
  const resumed=await restored.next('joined') as Joined;
  assert.equal(resumed.room.holdem?.players.find(p=>p.id===loser.id)?.cards?.length,2);
});

class Peer {
  socket: WebSocket;
  private queue: ServerMessage[] = [];
  private waiting: (() => void) | undefined;
  constructor(url: string) {
    this.socket = new WebSocket(url);
    this.socket.on('message', data => { this.queue.push(JSON.parse(data.toString())); this.waiting?.(); });
  }
  send(value: unknown) { this.socket.send(JSON.stringify(value)); }
  async next(type: ServerMessage['type'], predicate: (value: ServerMessage) => boolean = () => true): Promise<ServerMessage> {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => { this.waiting = undefined; reject(new Error(`Timed out waiting for ${type}: ${predicate.toString()}`)); }, 2000);
      const check = () => {
        const index = this.queue.findIndex(item => item.type === type && predicate(item));
        if (index !== -1) { clearTimeout(timeout); this.waiting = undefined; resolve(this.queue.splice(index, 1)[0]); }
      };
      this.waiting = check;
      check();
    });
  }
  async create(nickname = '방장') {
    this.send({ type: 'create', nickname, game: 'holdem' });
    return await this.next('joined') as Joined;
  }
}

test('real sockets enforce game ownership, private cards, stale actions, resume, next hand and reset', async t => {
  const app = await setup(t, { nextHandMs: 300 });
  const a = await app.connect(), b = await app.connect();
  const first = await a.create();
  b.send({ type: 'join', code: first.room.code, nickname: '친구' });
  const second = await b.next('joined') as Joined;
  b.send({ type: 'startHand', previousHandId: null });
  assert.equal((await b.next('error') as Extract<ServerMessage,{type:'error'}>).recoverable,true);
  a.send({ type: 'startHand', previousHandId: null });
  const av = (await a.next('room',m=>m.type==='room' && !!m.room.holdem) as RoomMessage).room.holdem!;
  const bv = (await b.next('room',m=>m.type==='room' && !!m.room.holdem) as RoomMessage).room.holdem!;
  assert.equal(av.players[1].cards,null); assert.equal(bv.players[0].cards,null);
  assert.equal(av.players[0].cards?.length,2); assert.equal('deck' in av,false);
  b.send({type:'act',handId:av.id,revision:0,action:'fold'});
  await b.next('error');
  const c = await app.connect();
  c.send({type:'join',code:first.room.code,nickname:'늦은친구'});
  const late=await c.next('joined') as Joined;
  assert.equal(late.room.holdem?.players.some(p=>p.id===late.playerId),false);
  c.send({type:'leave'}); await c.next('left');
  b.socket.terminate();
  await a.next('room',m=>m.type==='room' && m.room.players[1]?.connected === false);
  const resumed=await app.connect();
  resumed.send({type:'resume',code:first.room.code,token:second.token});
  const restored=await resumed.next('joined') as Joined;
  assert.deepEqual(restored.room.holdem?.players[1].cards,bv.players[1].cards);
  a.send({type:'act',handId:av.id,revision:0,action:'call'});
  const next=(await resumed.next('room',m=>m.type==='room' && m.room.holdem?.revision===1) as RoomMessage).room.holdem!;
  a.send({type:'act',handId:av.id,revision:0,action:'fold'});
  await a.next('error');
  resumed.send({type:'act',handId:av.id,revision:next.revision,action:'fold'});
  const end=(await a.next('room',m=>m.type==='room' && m.room.holdem?.street==='complete') as RoomMessage).room.holdem!;
  assert.equal(end.players.reduce((sum,p)=>sum+p.stack,0),2000);

  const secondHand=(await a.next('room',m=>m.type==='room' && m.room.holdem?.number===2) as RoomMessage).room.holdem!;
  assert.equal(secondHand.dealerId,second.playerId);
  resumed.send({type:'act',handId:secondHand.id,revision:0,action:'fold'});
  await a.next('room',m=>m.type==='room' && m.room.holdem?.number===2 && m.room.holdem.street==='complete');
  a.send({type:'resetChips',handId:secondHand.id});
  await a.next('room',m=>m.type==='room' && !m.room.holdem && m.room.players.length===2);
  a.send({type:'startHand',previousHandId:null});
  const reset=(await a.next('room',m=>m.type==='room' && m.room.holdem?.number===3) as RoomMessage).room.holdem!;
  assert.ok(reset.players.every(p=>p.stack+p.totalBet===1000));
});

test('server deadline ends an unattended hand and permits a new game', async t => {
  const app=await setup(t,{turnMs:60});
  const a=await app.connect(),b=await app.connect();
  const created=await a.create();
  b.send({type:'join',code:created.room.code,nickname:'친구'}); await b.next('joined');
  a.send({type:'startHand',previousHandId:null});
  const end=(await b.next('room',m=>m.type==='room' && m.room.holdem?.street==='complete') as RoomMessage).room.holdem!;
  assert.match(end.lastEvent,/시간 초과/);
  assert.equal(end.players.reduce((s,p)=>s+p.stack,0),2000);
});

async function setup(t: TestContext, options: Parameters<typeof attachLobby>[1] = {}) {
  const server = createAppServer();
  // autoSeat: these regression tests cover game flow; seat approval has its own tests (seats.test.ts).
  const lobby = attachLobby(server, { runoutMs: 5, riverSqueezeMs: 10, autoSeat: true, ...options });
  const peers: Peer[] = [];
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}/lobby`;
  t.after(async () => {
    for (const peer of peers) peer.socket.terminate();
    lobby.close();
    await new Promise<void>(resolve => server.close(() => resolve()));
  });
  return {
    url,
    async connect() {
      const peer = new Peer(url);
      peers.push(peer);
      await once(peer.socket, 'open');
      return peer;
    },
  };
}

test('two friends join the same private room; leave transfers host and never leaks tokens', async t => {
  const app = await setup(t);
  const a = await app.connect();
  const created = await a.create();
  assert.match(created.room.code, /^[A-Z2-9]{8}$/);
  const b = await app.connect();
  b.send({ type: 'join', code: created.room.code.toLowerCase(), nickname: '친구' });
  const joined = await b.next('joined') as Joined;
  const state = await a.next('room', m => m.type === 'room' && m.room.players.length === 2);
  assert.equal(state.type, 'room');
  if (state.type !== 'room') return;
  assert.deepEqual(state.room, joined.room);
  assert.equal(state.room.game, 'holdem');
  assert.equal(state.room.hostId, created.playerId);
  assert.equal(JSON.stringify(state).includes(created.token), false);
  assert.equal(JSON.stringify(joined).includes(created.token), false);
  assert.deepEqual(Object.keys(joined.room.players[0]).sort(), ['connected', 'id', 'net', 'nickname', 'paidIn', 'pendingChips', 'seat', 'seatHeldUntil', 'stack', 'standingUp']);
  a.send({ type: 'leave' });
  const remaining = await b.next('room', m => m.type === 'room' && m.room.players.length === 1);
  if (remaining.type === 'room') assert.equal(remaining.room.hostId, joined.playerId);
});

test('rooms are isolated and unknown invite codes do not expose a room', async t => {
  const app = await setup(t);
  const a = await app.connect();
  const b = await app.connect();
  const first = await a.create();
  const second = await b.create();
  assert.notEqual(first.room.code, second.room.code);
  const c = await app.connect();
  c.send({ type: 'join', code: 'AAAAAAAA', nickname: '외부인' });
  const error = await c.next('error');
  assert.equal(error.type === 'error' && error.code, 'ROOM_NOT_FOUND');
  c.send({ type: 'join', code: second.room.code, nickname: '친구' });
  const joined = await c.next('joined') as Joined;
  assert.equal(joined.room.players.some(p => p.id === first.playerId), false);
});

test('server validates names and games and disallows duplicate names and repeated joins', async t => {
  const app = await setup(t);
  const a = await app.connect();
  for (const invalid of [null, [], { type: 'create', nickname: '  ', game: 'holdem' },
    { type: 'create', nickname: 'a'.repeat(13), game: 'holdem' },
    { type: 'create', nickname: 'abc\n', game: 'other' }, { type: 'create', nickname: 'a\u200bb', game: 'holdem' }]) {
    a.send(invalid);
    const error = await a.next('error');
    assert.equal(error.type === 'error' && error.code, 'INVALID_REQUEST');
  }
  const created = await a.create('Alice');
  a.send({ type: 'create', nickname: 'Another', game: 'holdem' });
  const already = await a.next('error');
  assert.equal(already.type === 'error' && already.code, 'ALREADY_JOINED');
  const b = await app.connect();
  b.send({ type: 'join', nickname: 'alice', code: created.room.code });
  const duplicate = await b.next('error');
  assert.equal(duplicate.type === 'error' && duplicate.code, 'NICKNAME_TAKEN');
});

test('twenty room members enforced including disconnected reserved members', async t => {
  const app = await setup(t);
  const host = await app.connect();
  const created = await host.create();
  let guest: Peer | undefined;
  for (let i = 0; i < 19; i++) {
    guest = await app.connect();
    guest.send({ type: 'join', code: created.room.code, nickname: `친구${i}` });
    await guest.next('joined');
  }
  guest!.socket.terminate();
  await host.next('room', m => m.type === 'room' && m.room.players.some(p => !p.connected));
  const extra = await app.connect();
  extra.send({ type: 'join', code: created.room.code, nickname: '초과인원' });
  const error = await extra.next('error');
  assert.equal(error.type === 'error' && error.code, 'ROOM_FULL');
});

test('only a valid private session token can reclaim the same seat', async t => {
  const app = await setup(t);
  const a = await app.connect();
  const created = await a.create();
  const b = await app.connect();
  b.send({ type: 'join', code: created.room.code, nickname: '친구' });
  await b.next('joined');
  a.socket.terminate();
  await b.next('room', m => m.type === 'room' && !m.room.players[0].connected);
  const resumed = await app.connect();
  resumed.send({ type: 'resume', code: created.room.code, token: '0'.repeat(64) });
  const error = await resumed.next('error');
  assert.equal(error.type === 'error' && error.code, 'SESSION_EXPIRED');
  resumed.send({ type: 'resume', code: created.room.code, token: created.token });
  const restored = await resumed.next('joined') as Joined;
  assert.equal(restored.playerId, created.playerId);
  assert.equal(restored.room.players.length, 2);
  assert.ok(restored.room.players.every(p => p.connected));
});

test('replacing a live session does not disconnect the replacement seat', async t => {
  const app = await setup(t);
  const a = await app.connect();
  const created = await a.create();
  const closed = once(a.socket, 'close');
  const replacement = await app.connect();
  replacement.send({ type: 'resume', code: created.room.code, token: created.token });
  await replacement.next('joined');
  const [code] = await closed;
  assert.equal(code, 4001);
  const guest = await app.connect();
  guest.send({ type: 'join', nickname: '친구', code: created.room.code });
  const joined = await guest.next('joined') as Joined;
  assert.equal(joined.room.players.find(p => p.id === created.playerId)?.connected, true);
});

test('expired disconnected host is removed and host transfers to remaining friend', async t => {
  const app = await setup(t, { reconnectMs: 80 });
  const a = await app.connect();
  const created = await a.create();
  const b = await app.connect();
  b.send({ type: 'join', code: created.room.code, nickname: '친구' });
  const joined = await b.next('joined') as Joined;
  a.socket.terminate();
  const remaining = await b.next('room', m => m.type === 'room' && m.room.players.length === 1);
  if (remaining.type === 'room') assert.equal(remaining.room.hostId, joined.playerId);
  const retry = await app.connect();
  retry.send({ type: 'resume', code: created.room.code, token: created.token });
  const expired = await retry.next('error');
  assert.equal(expired.type === 'error' && expired.code, 'SESSION_EXPIRED');
});

test('last departure deletes room and released capacity can create a new room', async t => {
  const app = await setup(t, { maxRooms: 1 });
  const a = await app.connect();
  const created = await a.create();
  const b = await app.connect();
  b.send({ type: 'create', nickname: '친구', game: 'holdem' });
  const full = await b.next('error');
  assert.equal(full.type === 'error' && full.code, 'SERVER_FULL');
  a.send({ type: 'leave' });
  await a.next('left');
  b.send({ type: 'join', code: created.room.code, nickname: '친구' });
  const missing = await b.next('error');
  assert.equal(missing.type === 'error' && missing.code, 'ROOM_NOT_FOUND');
  b.send({ type: 'create', nickname: '친구', game: 'holdem' });
  const next = await b.next('joined') as Joined;
  assert.equal(next.room.game, 'holdem');
});

test('malformed JSON, binary messages and excessive requests are rejected', async t => {
  const app = await setup(t);
  const peer = await app.connect();
  peer.socket.send('{');
  assert.equal((await peer.next('error')).type, 'error');
  peer.socket.send(Buffer.from('binary'));
  assert.equal((await peer.next('error')).type, 'error');
  const closed = once(peer.socket, 'close');
  // 7-3-3 A2: 60 requests per 10 s (was 30). One at a time (each answered), so the message limit trips, not the
  // 30-deep pending queue.
  // The two malformed messages above count too: 58 more stay within 60, the next one is the 61st.
  for (let i = 0; i < 58; i++) { peer.send({ type: 'unknown' }); assert.equal(((await peer.next('error')) as { code: string }).code, 'INVALID_REQUEST'); }
  assert.equal(peer.socket.readyState, WebSocket.OPEN, 'still open at 60');
  peer.send({ type: 'unknown' });
  const limited = await peer.next('error', m => m.type === 'error' && m.code === 'RATE_LIMITED');
  assert.equal(limited.type, 'error');
  assert.equal((await closed)[0], 1008);
});

test('automatic rounds preserve chips, rotate dealer, and cannot be skipped by the host', async t => {
  const app=await setup(t,{nextHandMs:100});
  const a=await app.connect(), b=await app.connect();
  const first=await a.create();
  b.send({type:'join',code:first.room.code,nickname:'친구'});
  const second=await b.next('joined') as Joined;
  a.send({type:'startHand',previousHandId:null});
  let hand=(await a.next('room',m=>m.type==='room' && m.room.holdem?.number===1) as RoomMessage).room.holdem!;
  for(let n=1;n<=3;n++) {
    const actor=hand.actorId===first.playerId?a:b;
    actor.send({type:'act',handId:hand.id,revision:hand.revision,action:'fold'});
    const result=(await a.next('room',m=>m.type==='room' && m.room.holdem?.id===hand.id && m.room.holdem.street==='complete') as RoomMessage).room;
    assert.ok(result.nextHandAt);
    assert.equal(result.fundedPlayers,2);
    assert.equal(result.holdem!.players.reduce((sum,p)=>sum+p.stack,0),2000);
    if(n===1) {
      a.send({type:'startHand',previousHandId:hand.id});
      await a.next('error');
    }
    hand=(await a.next('room',m=>m.type==='room' && m.room.holdem?.number===n+1) as RoomMessage).room.holdem!;
    assert.equal(hand.dealerId,n%2===1?second.playerId:first.playerId);
    assert.equal(hand.players.reduce((sum,p)=>sum+p.stack+p.totalBet,0),2000);
  }
});

test('countdown retains its server deadline across disconnect and overdue reconnect', async t => {
  const app=await setup(t,{nextHandMs:120,reconnectMs:2000});
  const a=await app.connect(),b=await app.connect();
  const first=await a.create();
  b.send({type:'join',code:first.room.code,nickname:'친구'});
  const second=await b.next('joined') as Joined;
  a.send({type:'startHand',previousHandId:null});
  const hand=(await a.next('room',m=>m.type==='room' && !!m.room.holdem) as RoomMessage).room.holdem!;
  a.send({type:'act',handId:hand.id,revision:0,action:'fold'});
  await a.next('room',m=>m.type==='room' && !!m.room.nextHandAt);
  b.socket.terminate();
  const paused=(await a.next('room',m=>m.type==='room' && m.room.players[1]?.connected === false) as RoomMessage).room;
  assert.ok(paused.nextHandAt);
  await new Promise(r=>setTimeout(r,180));
  const resumed=await app.connect();
  resumed.send({type:'resume',code:first.room.code,token:second.token});
  const state=(await resumed.next('joined') as Joined).room;
  assert.equal(state.holdem?.number,1);
  assert.equal(state.nextHandAt,paused.nextHandAt);
  await a.next('room',m=>m.type==='room' && m.room.holdem?.number===2);
});

test('one remaining player cancels the countdown and reset cannot leave a stray timer', async t => {
  const app=await setup(t,{nextHandMs:120});
  const a=await app.connect(),b=await app.connect();
  const first=await a.create();
  b.send({type:'join',code:first.room.code,nickname:'친구'}); await b.next('joined');
  a.send({type:'startHand',previousHandId:null});
  const hand=(await a.next('room',m=>m.type==='room' && !!m.room.holdem) as RoomMessage).room.holdem!;
  a.send({type:'act',handId:hand.id,revision:0,action:'fold'});
  await a.next('room',m=>m.type==='room' && !!m.room.nextHandAt);
  b.send({type:'leave'}); await b.next('left');
  const stopped=(await a.next('room',m=>m.type==='room' && m.room.players.length===1 && !!m.room.holdem) as RoomMessage).room;
  assert.equal(stopped.nextHandAt,null); assert.equal(stopped.fundedPlayers,1);
  a.send({type:'resetChips',handId:hand.id});
  await a.next('room',m=>m.type==='room' && !m.room.holdem);
  await new Promise(r=>setTimeout(r,180));
  const c=await app.connect();
  c.send({type:'join',code:first.room.code,nickname:'새친구'});
  assert.equal((await c.next('joined') as Joined).room.holdem,undefined);
});

test('a busted all-in player is already public and is not dealt another hand', async t => {
  const app=await setup(t,{nextHandMs:50});
  const a=await app.connect(),b=await app.connect();
  const first=await a.create();
  b.send({type:'join',code:first.room.code,nickname:'친구'});
  const second=await b.next('joined') as Joined;
  a.send({type:'startHand',previousHandId:null});
  for(let number=1;number<=8;number++) {
    const hand=(await a.next('room',m=>m.type==='room' && m.room.holdem?.number===number && m.room.holdem.street!=='complete') as RoomMessage).room.holdem!;
    const actor=hand.actorId===first.playerId?a:b;
    const other=actor===a?b:a;
    actor.send({type:'act',handId:hand.id,revision:0,action:'allIn'});
    const raised=(await other.next('room',m=>m.type==='room' && m.room.holdem?.id===hand.id && m.room.holdem.revision===1) as RoomMessage).room.holdem!;
    other.send({type:'act',handId:hand.id,revision:raised.revision,action:'call'});
    const end=(await a.next('room',m=>m.type==='room' && m.room.holdem?.id===hand.id && m.room.holdem.street==='complete') as RoomMessage).room;
    const loser=end.holdem!.players.find(p=>p.stack===0);
    if(!loser) continue; // A tied board keeps both players in the automatic match.
    assert.equal(end.fundedPlayers,1);
    assert.equal(end.nextHandAt,null);
    assert.equal(loser.revealed,true);
    assert.equal(loser.cards?.length,2);
    const loserPeer=loser.id===first.playerId?a:b;
    loserPeer.send({type:'revealCards',handId:hand.id});
    const shown=(await a.next('room',m=>m.type==='room' && m.room.holdem?.id===hand.id && m.room.holdem.revision===end.holdem!.revision) as RoomMessage).room;
    assert.equal(shown.holdem!.players.find(p=>p.id===loser.id)?.cards?.length,2);
    assert.equal(shown.nextHandAt,null);
    await new Promise(r=>setTimeout(r,100));
    const restored=await app.connect();
    restored.send({type:'resume',code:first.room.code,token:second.token});
    assert.equal((await restored.next('joined') as Joined).room.holdem?.id,hand.id);
    return;
  }
  assert.fail('Eight consecutive all-in split pots did not produce a busted player');
});

test('real sockets receive paced streets and keep the river private across session replacement', async t => {
  const app=await setup(t,{runoutMs:40,riverSqueezeMs:1500});
  const a=await app.connect(),b=await app.connect();
  const first=await a.create();
  b.send({type:'join',code:first.room.code,nickname:'친구'});
  const second=await b.next('joined') as Joined;
  a.send({type:'startHand',previousHandId:null});
  const hand=(await a.next('room',m=>m.type==='room' && !!m.room.holdem) as RoomMessage).room.holdem!;
  a.send({type:'act',handId:hand.id,revision:0,action:'allIn'});
  await b.next('room',m=>m.type==='room' && m.room.holdem?.revision===1);
  b.send({type:'act',handId:hand.id,revision:1,action:'call'});
  for(const count of [0,3,4]) {
    const state=(await a.next('room',m=>m.type==='room' && m.room.holdem?.board.length===count && !!m.room.holdem.runout) as RoomMessage).room;
    assert.equal(state.holdem!.payouts.length,0); assert.equal(state.nextHandAt,null);
  }
  const av=(await a.next('room',m=>m.type==='room' && (m.room.holdem?.runout?.phase==='squeezing' || m.room.holdem?.street==='river')) as RoomMessage).room.holdem!;
  const bv=(await b.next('room',m=>m.type==='room' && m.room.holdem?.revision===av.revision) as RoomMessage).room.holdem!;
  if(av.runout?.phase!=='squeezing') {
    assert.equal(av.board.length,5); assert.deepEqual(av.board,bv.board); return; // A tied turn has no trailer.
  }
  const ownerIsA=av.runout.playerId===first.playerId;
  const owner=ownerIsA?a:b, other=ownerIsA?b:a;
  const privateView=ownerIsA?av:bv, publicView=ownerIsA?bv:av;
  assert.ok(privateView.runout?.card); assert.equal(publicView.runout?.card,null);
  assert.equal(publicView.board.length,4);
  other.send({type:'revealRiver',handId:hand.id}); await other.next('error');
  owner.send({type:'revealRiver',handId:'old-hand'}); await owner.next('error');
  const replacement=await app.connect();
  replacement.send({type:'resume',code:first.room.code,token:ownerIsA?first.token:second.token});
  const restored=(await replacement.next('joined') as Joined).room.holdem!;
  assert.equal(restored.runout?.card,privateView.runout?.card);
  assert.equal(restored.runout?.deadline,privateView.runout?.deadline);
  replacement.send({type:'revealRiver',handId:hand.id});
  const visible=(await other.next('room',m=>m.type==='room' && m.room.holdem?.street==='river') as RoomMessage).room.holdem!;
  assert.equal(visible.board[4],privateView.runout?.card); assert.equal(visible.payouts.length,0);
  await other.next('room',m=>m.type==='room' && m.room.holdem?.street==='complete');
});


test('host settings control every hand, late entry and reset; results count finished hands once', async t => {
  const app=await setup(t,{nextHandMs:10000});
  const a=await app.connect(), b=await app.connect();
  const settings={startingChips:5000,smallBlind:25,bigBlind:50,turnSeconds:45};
  a.send({type:'create',nickname:'A',game:'holdem',settings});
  const first=await a.next('joined') as Joined;
  assert.deepEqual(first.room.settings,settings);
  b.send({type:'join',nickname:'B',code:first.room.code}); const second=await b.next('joined') as Joined;
  b.send({type:'updateSettings',expectedRevision:0,settings:{...settings,turnSeconds:10}}); await b.next('error');
  const updated={...settings,startingChips:6000,turnSeconds:60};
  a.send({type:'updateSettings',expectedRevision:0,settings:updated});
  await a.next('room',m=>m.type==='room' && m.room.settings?.turnSeconds===60);
  a.send({type:'startHand',previousHandId:null});
  const hand=(await a.next('room',m=>m.type==='room' && !!m.room.holdem) as RoomMessage).room.holdem!;
  assert.ok(hand.players.every(p=>p.stack+p.totalBet===6000));
  assert.equal(hand.smallBlind,25);assert.equal(hand.bigBlind,50);assert.equal(hand.legal?.minRaiseTo,100);
  assert.ok(hand.deadline! > Date.now()+58000 && hand.deadline! <= Date.now()+60000);
  a.send({type:'updateSettings',expectedRevision:0,settings});await a.next('error');
  const c=await app.connect();c.send({type:'join',nickname:'C',code:first.room.code});await c.next('joined');
  a.send({type:'act',handId:hand.id,revision:hand.revision,action:'fold'});
  const result=(await a.next('room',m=>m.type==='room' && m.room.holdem?.street==='complete') as RoomMessage).room;
  assert.equal(result.todayResults?.players.length,2);
  assert.deepEqual(result.todayResults?.players.map(p=>[p.playerId,p.hands,p.wins,p.netChips]),[[first.playerId,1,0,-25],[second.playerId,1,1,25]]);
  assert.equal(JSON.stringify(result.todayResults).includes('cards'),false);
  b.socket.terminate();
  const repeat=(await a.next('room',m=>m.type==='room' && m.room.players.some(p=>p.id===second.playerId && !p.connected)) as RoomMessage).room;
  const rb=await app.connect();rb.send({type:'resume',code:first.room.code,token:second.token});await rb.next('joined');
  assert.deepEqual(repeat.todayResults,result.todayResults);
  a.send({type:'resetChips',handId:hand.id});
  const reset=(await a.next('room',m=>m.type==='room' && !m.room.holdem && m.room.todayResults?.players.length===2) as RoomMessage).room;
  assert.deepEqual(reset.todayResults,result.todayResults);
  a.send({type:'startHand',previousHandId:null});
  const next=(await a.next('room',m=>m.type==='room' && m.room.holdem?.number===2) as RoomMessage).room.holdem!;
  assert.equal(next.players.length,3);assert.ok(next.players.every(p=>p.stack+p.totalBet===6000));
});

test('malformed settings cannot create or change a room', async t=>{
  const app=await setup(t), a=await app.connect();
  for(const settings of [null, [], {startingChips:1000,smallBlind:20,bigBlind:10,turnSeconds:30}, {startingChips:1000,smallBlind:10,bigBlind:200,turnSeconds:30}, {startingChips:1000,smallBlind:10,bigBlind:20,turnSeconds:0}, {startingChips:'1000',smallBlind:10,bigBlind:20,turnSeconds:30}]) {
    a.send({type:'create',nickname:'A',game:'holdem',settings}); await a.next('error');
  }
  const room=await a.create();assert.equal(room.room.settings?.startingChips,1000);
});

test('verified account cannot occupy two seats; revoked sessions cannot act or reclaim another account seat',async t=>{
 let revoked=false,skew=0;
 // 7-3-2: a verified login is trusted for its validity (15 s); the clock is moved past it before the revoked request.
 const app=await setup(t,{authClock:{monotonic:()=>performance.now()+skew},authorize:async token=>token==='account-a'&&!revoked?'a':token==='account-b'?'b':null});
 const a=await app.connect();a.send({type:'create',game:'holdem',nickname:'A',accessToken:'account-a'});
 const first=await a.next('joined') as Joined;
 const b=await app.connect();b.send({type:'join',code:first.room.code,nickname:'A2',accessToken:'account-a'});
 assert.equal((await b.next('error') as Extract<ServerMessage,{type:'error'}>).code,'ALREADY_JOINED');
 const thief=await app.connect();thief.send({type:'resume',code:first.room.code,token:first.token,accessToken:'account-b'});
 assert.equal((await thief.next('error') as Extract<ServerMessage,{type:'error'}>).code,'SESSION_EXPIRED');
 revoked=true;skew+=15_001;a.send({type:'startHand',previousHandId:null,accessToken:'account-a'});
 assert.equal((await a.next('error') as Extract<ServerMessage,{type:'error'}>).code,'AUTH_REQUIRED');
 const invalid=await app.connect();invalid.send({type:'create',game:'holdem',nickname:'X'});
 assert.equal((await invalid.next('error') as Extract<ServerMessage,{type:'error'}>).code,'AUTH_REQUIRED');
});

test('new login retires the previous account seat without waiting for reconnect expiry',async t=>{
 const app=await setup(t,{authorize:async token=>token==='old'||token==='new'?{accountId:'same',sessionId:token}:null});
 const a=await app.connect();a.send({type:'create',game:'holdem',nickname:'A',accessToken:'old'});
 await a.next('joined');
 const closed=once(a.socket,'close');
 const b=await app.connect();b.send({type:'create',game:'holdem',nickname:'A',accessToken:'new'});
 assert.equal((await b.next('joined') as Joined).room.players.length,1);
 assert.equal((await closed)[0],4003);
});

test('server records completed hands once using original seated account identity including departures',async t=>{
 const results:{id:string;players:{accountId:string;netChips:number;won:boolean}[]}[]=[];
 const app=await setup(t,{authorize:async token=>token||null,recordHand:(id,players)=>{results.push({id,players});}});
 const a=await app.connect(),b=await app.connect();
 a.send({type:'create',game:'holdem',nickname:'A',accessToken:'account-a'});const created=await a.next('joined') as Joined;
 b.send({type:'join',code:created.room.code,nickname:'B',accessToken:'account-b'});await b.next('joined');
 a.send({type:'startHand',previousHandId:null,accessToken:'account-a'});
 await b.next('room',m=>m.type==='room'&&!!m.room.holdem);
 a.send({type:'leave',accessToken:'account-a'});await a.next('left');
 const finished=await b.next('room',m=>m.type==='room'&&m.room.holdem?.street==='complete') as RoomMessage;
 assert.equal(results.length,1);assert.deepEqual(results[0].players.map(p=>p.accountId).sort(),['account-a','account-b']);
 assert.equal(results[0].players.reduce((sum,p)=>sum+p.netChips,0),0);
 b.send({type:'revealCards',handId:finished.room.holdem!.id,accessToken:'account-b'});
 await b.next('error');assert.equal(results.length,1);
});

test('currentRoom discovers only verified account membership and survives lost local token',async t=>{
 const app=await setup(t,{authorize:async token=>token?{accountId:token,sessionId:token}:null});
 const a=await app.connect();a.send({type:'create',game:'holdem',nickname:'A',accessToken:'a'});
 const first=await a.next('joined') as Joined;
 const stranger=await app.connect();stranger.send({type:'currentRoom',accessToken:'b',accountId:'a'});
 await stranger.next('noRoom');
 const unsigned=await app.connect();unsigned.send({type:'currentRoom'});await unsigned.next('error');
 const restored=await app.connect();restored.send({type:'currentRoom',accessToken:'a'});
 const same=await restored.next('joined') as Joined;
 assert.equal(same.playerId,first.playerId);assert.equal(same.room.code,first.room.code);assert.equal(same.room.players.length,1);
 restored.send({type:'leave',accessToken:'a'});await restored.next('left');
 const fresh=await app.connect();fresh.send({type:'currentRoom',accessToken:'a'});await fresh.next('noRoom');
 fresh.send({type:'create',game:'holdem',nickname:'A',accessToken:'a'});
 const second=await fresh.next('joined') as Joined;assert.notEqual(second.playerId,first.playerId);
});

test('settings persist before acknowledgement, broadcast to peers and reject participant/invalid edits',async t=>{
 let saved:import('../src/lobby.ts').LobbyCheckpoint|null=null;
 const app=await setup(t,{store:{load:()=>saved,save:value=>{saved=structuredClone(value);}}});
 const a=await app.connect(),b=await app.connect();const first=await a.create();
 b.send({type:'join',code:first.room.code,nickname:'B'});await b.next('joined');
 const settings={startingChips:5000,smallBlind:25,bigBlind:50,turnSeconds:60};
 b.send({type:'updateSettings',expectedRevision:0,settings});await b.next('error');
 assert.equal(saved!.rooms[0].settings?.startingChips,1000);
 a.send({type:'updateSettings',expectedRevision:0,settings});await a.next('settingsUpdated');
 assert.deepEqual(saved!.rooms[0].settings,settings);
 const synced=await b.next('room',m=>m.type==='room'&&m.room.settings?.startingChips===5000) as RoomMessage;
 assert.deepEqual(synced.room.settings,settings);
 a.send({type:'updateSettings',expectedRevision:0,settings:{...settings,startingChips:1}});await a.next('error');
 assert.deepEqual(saved!.rooms[0].settings,settings);
});

test('settings persistence failure never acknowledges or overwrites durable settings',async t=>{
 let saved:import('../src/lobby.ts').LobbyCheckpoint|null=null,fail=false;
 const app=await setup(t,{store:{load:()=>saved,save:value=>{if(fail)throw Error('disk unavailable');saved=structuredClone(value);}}});
 const a=await app.connect();const first=await a.create();
 const before=structuredClone(saved);let acknowledged=false;
 a.socket.on('message',data=>{if(JSON.parse(data.toString()).type==='settingsUpdated')acknowledged=true;});
 fail=true;const closed=once(a.socket,'close');
 a.send({type:'updateSettings',expectedRevision:0,settings:{...first.room.settings!,turnSeconds:60}});await closed;
 assert.equal(acknowledged,false);assert.deepEqual(saved,before);
});

for(const disconnected of ['host','guest'] as const)test(`${disconnected} reconnect retains seat, host and latest settings`,async t=>{
 const app=await setup(t,{authorize:async token=>token||null,seatRetentionMs:1000});
 const a=await app.connect(),b=await app.connect();
 a.send({type:'create',nickname:'A',game:'holdem',accessToken:'a'});const first=await a.next('joined') as Joined;
 b.send({type:'join',nickname:'B',code:first.room.code,accessToken:'b'});const second=await b.next('joined') as Joined;
 const lost=disconnected==='host'?a:b,watcher=disconnected==='host'?b:a,id=disconnected==='host'?first.playerId:second.playerId;
 lost.socket.terminate();
 const offline=await watcher.next('room',m=>m.type==='room'&&m.room.players.some(p=>p.id===id&&!p.connected)) as RoomMessage;
 assert.equal(offline.room.hostId,first.playerId);assert.equal(offline.room.players.length,2);
 const settings={startingChips:5000,smallBlind:25,bigBlind:50,turnSeconds:60};
 if(disconnected==='guest'){a.send({type:'updateSettings',expectedRevision:0,requestId:'edit',settings,accessToken:'a'});await a.next('settingsUpdated');}
 const restored=await app.connect();restored.send({type:'currentRoom',accessToken:disconnected==='host'?'a':'b'});
 const same=await restored.next('joined') as Joined;
 assert.equal(same.playerId,id);assert.equal(same.room.hostId,first.playerId);assert.equal(same.room.players.length,2);
 if(disconnected==='guest'){assert.deepEqual(same.room.settings,settings);assert.equal(same.room.settingsRevision,1);}
});

test('zero connected sockets keep reserved members until grace expires; zero members closes room',async t=>{
 let saved:import('../src/lobby.ts').LobbyCheckpoint|null=null;
 const app=await setup(t,{seatRetentionMs:200,authorize:async token=>token||null,store:{load:()=>null,save:value=>{saved=structuredClone(value);}}});
 const a=await app.connect(),b=await app.connect();
 a.send({type:'create',game:'holdem',nickname:'A',accessToken:'a'});const first=await a.next('joined') as Joined;
 b.send({type:'join',nickname:'B',code:first.room.code,accessToken:'b'});await b.next('joined');
 a.socket.terminate();b.socket.terminate();
 const latest=()=>saved as import('../src/lobby.ts').LobbyCheckpoint | null;
 const deadline=Date.now()+2000;
 while(!latest()?.rooms[0]?.players.every(p=>p.expiresAt!==undefined)){assert.ok(Date.now()<deadline);await new Promise(r=>setTimeout(r,5));}
 assert.equal(latest()!.rooms.length,1);assert.equal(latest()!.rooms[0].players.length,2);assert.equal(latest()!.rooms[0].hostId,first.playerId);
 while(latest()!.rooms.length){assert.ok(Date.now()<deadline);await new Promise(r=>setTimeout(r,10));}
 const returning=await app.connect();returning.send({type:'currentRoom',accessToken:'a',previousCode:first.room.code});
 assert.deepEqual(await returning.next('noRoom'),{type:'noRoom',reason:'room-closed'});
});

test('expired membership does not report a still occupied room as closed',async t=>{
 const app=await setup(t,{seatRetentionMs:60,authorize:async token=>token||null});
 const a=await app.connect(),b=await app.connect();
 a.send({type:'create',game:'holdem',nickname:'A',accessToken:'a'});const first=await a.next('joined') as Joined;
 b.send({type:'join',nickname:'B',code:first.room.code,accessToken:'b'});const second=await b.next('joined') as Joined;
 a.socket.terminate();
 const remaining=await b.next('room',m=>m.type==='room'&&m.room.players.length===1) as RoomMessage;
 assert.equal(remaining.room.hostId,second.playerId);
 const returning=await app.connect();returning.send({type:'currentRoom',accessToken:'a',previousCode:first.room.code});
 assert.deepEqual(await returning.next('noRoom'),{type:'noRoom',reason:'membership-ended'});
});

for(const firstAction of ['settings','start'] as const)test(`settings/start race (${firstAction} first) uses authoritative revision and game phase`,async t=>{
 const app=await setup(t);const a=await app.connect(),b=await app.connect();const first=await a.create();
 b.send({type:'join',nickname:'B',code:first.room.code});await b.next('joined');
 const settings={startingChips:5000,smallBlind:25,bigBlind:50,turnSeconds:60};
 const edit={type:'updateSettings',settings,expectedRevision:0,requestId:'draft'},start={type:'startHand',previousHandId:null,expectedSettingsRevision:0};
 a.send(firstAction==='settings'?edit:start);a.send(firstAction==='settings'?start:edit);
 if(firstAction==='settings'){
   await a.next('settingsUpdated');await a.next('error');
   a.send({...start,expectedSettingsRevision:1});
   const begun=await b.next('room',m=>m.type==='room'&&!!m.room.holdem) as RoomMessage;
   assert.deepEqual(begun.room.settings,settings);
 }else{
   const begun=await b.next('room',m=>m.type==='room'&&!!m.room.holdem) as RoomMessage;
   assert.equal(begun.room.settingsRevision,0);assert.equal(begun.room.settings?.startingChips,1000);
   const rejected=await a.next('error') as Extract<ServerMessage,{type:'error'}>;assert.equal(rejected.requestId,'draft');
 }
});

test('stale settings draft and versionless older client cannot overwrite latest configuration',async t=>{
 const app=await setup(t),a=await app.connect();const first=await a.create();
 const settings={...first.room.settings!,turnSeconds:60};
 a.send({type:'updateSettings',settings,expectedRevision:0,requestId:'first'});const ack=await a.next('settingsUpdated') as Extract<ServerMessage,{type:'settingsUpdated'}>;
 assert.equal(ack.settingsRevision,1);assert.equal(ack.requestId,'first');
 a.send({type:'updateSettings',settings:first.room.settings,expectedRevision:0,requestId:'stale'});
 const stale=await a.next('error') as Extract<ServerMessage,{type:'error'}>;assert.equal(stale.requestId,'stale');
 a.send({type:'updateSettings',settings:first.room.settings});await a.next('error');
 const restored=await app.connect();restored.send({type:'resume',code:first.room.code,token:first.token});
 const same=await restored.next('joined') as Joined;assert.deepEqual(same.room.settings,settings);assert.equal(same.room.settingsRevision,1);
});

test('in-game disconnect preserves the seat until grace expiry; a confirmed disconnect on turn is checked or folded after 2 s',async t=>{
 const app=await setup(t,{seatRetentionMs:100,turnMs:10000});const a=await app.connect(),b=await app.connect();const first=await a.create();
 b.send({type:'join',nickname:'B',code:first.room.code});await b.next('joined');
 a.send({type:'startHand',previousHandId:null,expectedSettingsRevision:0});
 const started=await b.next('room',m=>m.type==='room'&&!!m.room.holdem) as RoomMessage;
 a.socket.terminate();
 const offline=await b.next('room',m=>m.type==='room'&&m.room.players.some(p=>p.id===first.playerId&&!p.connected)) as RoomMessage;
 // FT-BUG-004 policy (2026-11-24, 2 s grace): A is the actor (SB facing the BB). Nothing happens for 2 s, then A is folded.
 assert.equal(offline.room.players.length,2);assert.equal(offline.room.holdem?.id,started.room.holdem?.id);assert.equal(offline.room.holdem?.revision,started.room.holdem?.revision);
 await new Promise(resolve=>setTimeout(resolve,1700));
 const folded=await b.next('room',m=>m.type==='room'&&m.room.holdem?.street==='complete') as RoomMessage;
 assert.equal(folded.room.holdem?.players.find(p=>p.id===first.playerId)?.folded,true);
 const departed=await b.next('room',m=>m.type==='room'&&m.room.players.length===1) as RoomMessage;
 assert.equal(departed.room.holdem?.street,'complete');assert.notEqual(departed.room.hostId,first.playerId);
});

test('default next hand window is five seconds, shared by peers and reconnect snapshots',async t=>{
 const app=await setup(t);const a=await app.connect(),b=await app.connect();const first=await a.create();
 b.send({type:'join',code:first.room.code,nickname:'B'});const second=await b.next('joined') as Joined;
 a.send({type:'startHand',previousHandId:null});const hand=(await a.next('room',m=>m.type==='room'&&!!m.room.holdem) as RoomMessage).room.holdem!;
 const before=Date.now();a.send({type:'act',handId:hand.id,revision:0,action:'fold'});
 const end=(await a.next('room',m=>m.type==='room'&&!!m.room.nextHandAt) as RoomMessage).room;
 assert.ok(end.nextHandAt!>=before+5000 && end.nextHandAt!<=Date.now()+5000);
 const other=(await b.next('room',m=>m.type==='room'&&!!m.room.nextHandAt) as RoomMessage).room;
 assert.equal(other.nextHandAt,end.nextHandAt);
 b.socket.terminate();await a.next('room',m=>m.type==='room'&&m.room.players[1]?.connected===false);
 const c=await app.connect();c.send({type:'resume',code:first.room.code,token:second.token});const restored=(await c.next('joined') as Joined).room;
 assert.equal(restored.nextHandAt,end.nextHandAt);assert.deepEqual(restored.handReviews,other.handReviews);
});

// P-3 local rollback compatibility harness (10-2/10-3). Isolated temp data only; stub auth; no network beyond 127.0.0.1.
// usage: node p3.mjs <serverSrcDir> <phase> <dataDir> <label>
import { once } from 'node:events';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { WebSocket } from 'ws';

const [src, phase, data, label] = process.argv.slice(2);
const imp = p => import(pathToFileURL(join(src, p)).href);
const { createAppServer } = await imp('http.ts');
const { attachLobby } = await imp('lobby.ts');
const { SqliteStateStore } = await imp('stateStore.ts');
const { FriendStatsStore } = await imp('FriendStatsStore.ts');

const out = { label, phase, checks: [], notes: [] };
const check = (name, ok, detail) => { out.checks.push({ name, ok: !!ok, ...(detail !== undefined ? { detail } : {}) }); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const stubAuth = async token => { const [accountId, sessionId] = token.split(':'); return accountId && sessionId ? { accountId, sessionId } : null; };
const friendsStub = async () => [];

class Peer {
  constructor(url, token) { this.token = token; this.queue = []; this.last = null; this.socket = new WebSocket(url);
    this.socket.on('message', d => { const m = JSON.parse(d.toString()); this.queue.push(m); if (m.type === 'room' || m.type === 'joined') this.last = m.room; this.w?.(); }); }
  send(v) { this.socket.send(JSON.stringify({ ...v, accessToken: this.token })); }
  next(type, pred = () => true, ms = 3000) { return new Promise((res, rej) => { const t = setTimeout(() => { this.w = undefined; rej(new Error(`timeout ${type}`)); }, ms);
    const c = () => { const i = this.queue.findIndex(m => m.type === type && pred(m)); if (i >= 0) { clearTimeout(t); this.w = undefined; res(this.queue.splice(i, 1)[0]); } }; this.w = c; c(); }); }
  room(pred, ms) { return this.next('room', m => pred(m.room), ms).then(m => m.room); }
  clear() { this.queue.length = 0; }
}

const fatal = [];
let errorsLogged = [];
const statePath = join(data, 'boardgame.sqlite'), statsPath = join(data, 'stats.sqlite');
const store = new SqliteStateStore(statePath);
const stats = new FriendStatsStore(statsPath);
const server = createAppServer();
let lobby;
try {
  lobby = attachLobby(server, { authorize: stubAuth, friends: friendsStub, recordHand: (id, players) => stats.record(id, players), store,
    runoutMs: 5, riverSqueezeMs: 10, nextHandMs: Number(process.env.NEXT_MS ?? 600000), turnMs: 600_000, seatRetentionMs: 600_000, offlineGraceMs: 600_000,
    diagnostic: () => {}, roomError: e => errorsLogged.push(e), onFatal: () => fatal.push('fatal') });
  check('server starts on this data', true);
} catch (e) { check('server starts on this data', false, String(e)); finish(); }
server.listen(0, '127.0.0.1'); await once(server, 'listening');
const url = `ws://127.0.0.1:${server.address().port}/lobby`;
const peers = {};
const connect = async token => { const p = new Peer(url, token); peers[token] = p; await once(p.socket, 'open'); return p; };

const statsSummary = () => { const db = new DatabaseSync(statsPath, { readOnly: true });
  try { const hands = db.prepare('select count(*) n from recorded_hands').get().n;
    const rows = db.prepare('select account_id a, sum(net_chips) net, count(*) n, sum(won) won from account_results group by account_id order by account_id').all().map(r => ({ ...r }));
    const bad = db.prepare('select hand_id, sum(net_chips) s from account_results group by hand_id having s<>0').all().length;
    return { hands, rows, handsWithNonZeroNet: bad }; } finally { db.close(); } };
const schema = p => { const db = new DatabaseSync(p, { readOnly: true }); try { return db.prepare("select type,name,sql from sqlite_master where name not like 'sqlite_%' order by name").all().map(r => ({ ...r })); } finally { db.close(); } };
let storeOpen = true; const ckpt = () => { if (storeOpen) return store.load(); const db = new DatabaseSync(statePath, { readOnly: true }); try { const r = db.prepare('select payload from checkpoint where id=1').get(); return r ? JSON.parse(r.payload) : null; } finally { db.close(); } };
const total = r => r.players.reduce((s, p) => s + (p.stack ?? 0), 0) + (r.holdem && r.holdem.street !== 'complete' ? r.holdem.pot : 0);
const view = r => ({ code: r.code, hostId: r.hostId, players: r.players.map(p => ({ id: p.id, nickname: p.nickname, seat: p.seat, stack: p.stack })).sort((a, b) => a.id.localeCompare(b.id)),
  hand: r.holdem ? { id: r.holdem.id, street: r.holdem.street, pot: r.holdem.pot, actorId: r.holdem.actorId, stacks: r.holdem.players.map(p => [p.id, p.stack, p.totalBet, p.folded]) } : null, total: total(r) });
const tokens = ['a:s1', 'b:s1', 'c:s1'];
const byId = {};
async function actorPeer(room) { return peers[byId[room.holdem.actorId]]; }
async function step(room, how) {
  const p = await actorPeer(room); await sleep(30); const mine = p.last?.holdem?.revision === room.holdem.revision ? p.last : room;
  const legal = mine.holdem.legal; const action = how === 'fold' ? 'fold' : legal?.canCheck ? 'check' : 'call';
  peers['a:s1'].clear();
  p.send({ type: 'act', handId: room.holdem.id, revision: room.holdem.revision, action });
  return peers['a:s1'].room(r => r.holdem?.id === room.holdem.id && r.holdem.revision > room.holdem.revision);
}
async function playOut(room, how) { for (let g = 0; g < 40 && room.holdem && room.holdem.street !== 'complete'; g++) room = await step(room, how); return room; }
async function seatTable() {
  const host = await connect('a:s1'); host.send({ type: 'create', nickname: 'A', game: 'holdem' });
  const created = await host.next('joined'); byId[created.playerId] = 'a:s1'; host.send({ type: 'requestSeat', seat: 0 }); await host.room(r => r.players.find(p => p.id === created.playerId)?.seat === 0);
  for (const [i, t] of ['b:s1', 'c:s1'].entries()) { const p = await connect(t); p.send({ type: 'join', code: created.room.code, nickname: t[0].toUpperCase() });
    const j = await p.next('joined'); byId[j.playerId] = t; p.send({ type: 'requestSeat', seat: i + 1 });
    const pend = await host.room(r => r.seatRequests?.some(q => q.playerId === j.playerId)); host.send({ type: 'resolveSeatRequest', requestId: pend.seatRequests.find(q => q.playerId === j.playerId).id, approve: true });
    await p.room(r => r.players.find(x => x.id === j.playerId)?.seat === i + 1); }
  return created.room.code;
}
async function reconnectAll() { const rooms = {}; for (const t of tokens) { const p = await connect(t); p.send({ type: 'currentRoom' }); const j = await p.next('joined'); byId[j.playerId] = t; rooms[t] = j.room; } return rooms; }
const prev = existsSync(join(data, 'expect.json')) ? JSON.parse(readFileSync(join(data, 'expect.json'), 'utf8')) : null;
const reserve = (peer, room, action) => peer.send({ type: 'preAction', handId: room.holdem.id, street: room.holdem.street, requestId: randomUUID(), action });

try {
  if (phase === 'A') { // old server: create table, one complete hand (stats), start hand 2 and leave legacy reservations
    const code = await seatTable(); let room = await peers['a:s1'].room(() => true).catch(() => peers['a:s1'].last);
    peers['a:s1'].clear(); peers['a:s1'].send({ type: 'startHand', previousHandId: null }); room = await peers['a:s1'].room(r => !!r.holdem && r.holdem.street === 'preflop');
    room = await playOut(room, 'call'); check('hand 1 settles', room.holdem?.street === 'complete'); await sleep(100);
    const s1 = statsSummary(); check('hand 1 recorded once', s1.hands === 1, s1);
    peers['a:s1'].clear(); peers['a:s1'].send({ type: 'startHand', previousHandId: room.holdem.id }); room = await peers['a:s1'].room(r => r.holdem?.street === 'preflop' && r.holdem.id !== room.holdem.id, 8000);
    const waiting = room.holdem.players.filter(p => p.id !== room.holdem.actorId && !p.folded).map(p => p.id);
    // legacy `call` from the player owing nothing (BB) and `fold` from another waiting player
    const bb = room.holdem.bigBlindId, other = waiting.find(id => id !== bb);
    reserve(peers[byId[bb]], room, 'call'); reserve(peers[byId[other]], room, 'fold'); await sleep(200);
    const rv = { [bb]: peers[byId[bb]].last?.preAction ?? null, [other]: peers[byId[other]].last?.preAction ?? null };
    check('old server stored legacy reservations', rv[bb] && rv[other], rv);
    room = peers['a:s1'].last; const exp = { view: view(room), reservations: { [bb]: 'call', [other]: 'fold' }, stats: statsSummary(), code, byId };
    writeFileSync(join(data, 'expect.json'), JSON.stringify(exp, null, 1)); out.notes.push({ saved: exp.view });
  }
  if (phase === 'B' || phase === 'C') { // reload by the other version: same room, seats, stacks, host, hand, stats
    Object.assign(byId, prev.byId); const rooms = await reconnectAll(); const r = rooms['a:s1'];
    check('room restored with same code/host/seats/stacks/hand/total', JSON.stringify(view(r)) === JSON.stringify(prev.view), { now: view(r), before: prev.view });
    check('stats unchanged at load (no duplicate settlement)', JSON.stringify(statsSummary()) === JSON.stringify(prev.stats), { now: statsSummary(), before: prev.stats });
    const reservations = Object.fromEntries(Object.keys(prev.reservations).map(id => [id, rooms[byId[id]].preAction ?? null]));
    out.notes.push({ reservationsBefore: prev.reservations, reservationsAfterLoad: reservations });
    if (phase === 'B') { // new server: legacy fold kept; legacy call (nothing owed) -> check-only; then finish, snapshot complete state, hand 3 with new kinds
      const foldId = Object.keys(prev.reservations).find(id => prev.reservations[id] === 'fold'), callId = Object.keys(prev.reservations).find(id => prev.reservations[id] === 'call');
      check('legacy fold reservation kept by new server', reservations[foldId]?.action === 'fold', reservations[foldId]);
      check('legacy call reservation restored as check-only or dropped (never call-any)', !reservations[callId] || reservations[callId].checkOnly === true, reservations[callId]);
      // old-web style code join (same message format as f6f34f4 client) on the new server
      const d = await connect('d:s1'); d.send({ type: 'join', code: r.code, nickname: 'D' }); const dj = await d.next('joined'); check('old-format code join accepted by new server', dj.room.code === r.code);
      d.send({ type: 'leave' }); await sleep(150);
      let room = await playOut(peers['a:s1'].last, 'call'); check('hand 2 settles on new server', room.holdem?.street === 'complete'); await sleep(150);
      const s2 = statsSummary(); check('hand 2 recorded exactly once', s2.hands === prev.stats.hands + 1 && s2.handsWithNonZeroNet === 0, s2);
      const awards = ckpt().rooms[0].hand?.pots?.every(p => Array.isArray(p.awards)); check('completed-hand checkpoint carries pots[].awards (new format)', awards);
      room = peers['a:s1'].last; writeFileSync(join(data, 'expect-complete.json'), JSON.stringify({ view: view(room), reservations: {}, stats: s2, byId }, null, 1));
    }
    if (phase === 'C') { // old server reading new-server data
      for (const [id, kind] of Object.entries(prev.reservations)) check(`new-only reservation "${kind}" dropped by old server`, !reservations[id], reservations[id]);
      let room = rooms['a:s1'];
      if (room.holdem && room.holdem.street !== 'complete') { room = await playOut(room, 'call'); check('restored hand settles on old server', room.holdem?.street === 'complete'); await sleep(150);
        const s = statsSummary(); check('restored hand recorded exactly once', s.hands === prev.stats.hands + 1 && s.handsWithNonZeroNet === 0, s);
        check('chips conserved through settlement', total(peers['a:s1'].last) === prev.view.total, { before: prev.view.total, after: total(peers['a:s1'].last) }); }
      else { check('complete hand restored (awards field tolerated)', room.holdem?.street === 'complete');
        peers['a:s1'].clear(); peers['a:s1'].send({ type: 'startHand', previousHandId: room.holdem.id }); room = await peers['a:s1'].room(r => r.holdem?.street === 'preflop' && r.holdem.id !== prev.view.hand.id, 8000);
        room = await playOut(room, 'call'); check('next hand plays and settles on old server', room.holdem?.street === 'complete'); await sleep(150);
        const s = statsSummary(); check('next hand recorded exactly once', s.hands === prev.stats.hands + 1 && s.handsWithNonZeroNet === 0, s);
        check('chips conserved', total(peers['a:s1'].last) === prev.view.total, { before: prev.view.total, after: total(peers['a:s1'].last) }); }
      // new-web requests on the old server
      const a = peers['a:s1']; const cur = a.last;
      for (const [name, msg] of [['presence', { type: 'presence' }], ['joinInvite', { type: 'joinInvite', nickname: 'A', inviteId: randomUUID() }], ['gameInvite', { type: 'gameInvite', friendId: randomUUID(), requestId: randomUUID() }]]) {
        const p = await connect('e:s1'); p.send(msg); const e = await p.next('error', () => true, 3000).catch(() => null); check(`old server refuses new "${name}" request (no crash)`, !!e, e && { code: e.code }); p.socket.terminate(); }
      a.clear(); const live = cur.holdem && cur.holdem.street !== 'complete' ? cur : null;
      if (!live) { a.send({ type: 'startHand', previousHandId: cur.holdem?.id ?? null }); await a.room(r => r.holdem?.street === 'preflop', 8000); }
      const lr = a.last; const waiter = lr.holdem.players.find(p => p.id !== lr.holdem.actorId && !p.folded).id; const wp = peers[byId[waiter]]; wp.clear();
      reserve(wp, lr, 'callAny'); const e1 = await wp.next('error', () => true, 3000).catch(() => null); check('old server refuses "callAny" reservation (no chips moved)', !!e1, e1 && { code: e1.code });
      check('old server still healthy after refusals', !fatal.length && lobby.stats().rooms === 1);
    }
  }
  if (phase === 'B2') { // new server: hand 3 with check + callAny reservations, then stop mid-hand
    Object.assign(byId, prev.byId); const rooms = await reconnectAll(); let room = rooms['a:s1'];
    peers['a:s1'].clear(); peers['a:s1'].send({ type: 'startHand', previousHandId: room.holdem.id }); room = await peers['a:s1'].room(r => r.holdem?.street === 'preflop' && r.holdem.id !== room.holdem.id, 8000);
    const bb = room.holdem.bigBlindId, sb = room.holdem.smallBlindId; check('SB and BB both waiting', room.holdem.actorId !== bb && room.holdem.actorId !== sb, { actor: room.holdem.actorId, sb, bb });
    reserve(peers[byId[sb]], room, 'callAny'); reserve(peers[byId[bb]], room, 'check'); await sleep(250);
    const rv = { [sb]: peers[byId[sb]].last?.preAction ?? null, [bb]: peers[byId[bb]].last?.preAction ?? null };
    check('new server stored callAny + check reservations', rv[sb] && rv[bb] && rv[bb].checkOnly === true, rv);
    const pa = ckpt().rooms[0].preActions; out.notes.push({ savedPreActions: pa?.map(p => p.action) });
    room = peers['a:s1'].last; writeFileSync(join(data, 'expect.json'), JSON.stringify({ view: view(room), reservations: { [sb]: 'callAny', [bb]: 'check' }, stats: statsSummary(), byId }, null, 1));
  }
} catch (e) { check('scenario ran without exception', false, String(e?.stack ?? e)); out.notes.push({ pendingErrors: Object.entries(peers).flatMap(([t, p]) => p.queue.filter(m => m.type === 'error').map(m => [t, m.code, m.message])), hostLast: peers['a:s1']?.last && view(peers['a:s1'].last) }); }
finish();
function finish() {
  check('no fatal / room_error during run', !fatal.length && !errorsLogged.length, { fatal, errorsLogged });
  for (const p of Object.values(peers)) p.socket.terminate();
  try { lobby?.close(); } catch (e) { check('close', false, String(e)); }
  store.close(); storeOpen = false; stats.close(); server.close();
  out.schema = { state: schema(statePath), stats: schema(statsPath) }; out.checkpointVersion = ckpt()?.version;
  console.log(JSON.stringify(out));
  process.exit(out.checks.every(c => c.ok) ? 0 : 1);
}

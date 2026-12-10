// 7-3-2 LOCAL PROBES ONLY — characterise the CURRENT source (no product change, no fix). Same server child as
// measure-auth-rpc.mjs (real lobby + real accountSessionVerifier + virtual auth service).
//
//   P1 passive: a member socket that never sends after joining keeps receiving room snapshots (incl. its own hole cards)
//      after its login session is ended (virtual RPC now answers null), because nothing re-checks a silent socket.
//   P2 heartbeat: the same revocation on a real RoomClient (5 s app heartbeat) is noticed at its next ping → 4004.
//   P3 closed sockets: auth RPCs started by sockets that then close stay pending until answered/aborted (4 s);
//      the pending count can exceed the number of open connections.
//   P4 serial queue: requests of one socket are authenticated one after another; a game action queued behind
//      other requests waits for their RPCs.
//
//   node docs/verification/7-3-2/scripts/probe-auth-lifetime.mjs
import { fork } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const { RoomClient } = await import(pathToFileURL(path.join(root, 'apps/mobile/src/services/RoomClient.ts')).href);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ident = () => { const account = randomUUID(), session = randomUUID(); return { account, session, token: 'fake.' + Buffer.from(JSON.stringify({ sub: account, session_id: session, exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url') + '.sig' }; };

function startServer() {
  const proc = fork(path.join(here, 'auth-server-child.mjs'), [], { cwd: root, stdio: ['ignore', 'ignore', 'pipe', 'ipc'], env: { ...process.env, NODE_ENV: 'test', DEBUG_LOG: '' } });
  let seq = 0;
  const call = (type, extra = {}) => new Promise(resolve => { const id = ++seq; const h = m => { if (m.id === id) { proc.off('message', h); resolve(m); } }; proc.on('message', h); proc.send({ type, id, ...extra }); });
  const ready = new Promise(resolve => proc.once('message', m => resolve(m.port)));
  return { ready, mode: m => proc.send({ type: 'mode', mode: m }), revoke: s => proc.send({ type: 'revoke', session: s }),
    reset: () => call('reset'), counters: async () => (await call('counters')).c,
    exit: () => new Promise(r => { proc.once('exit', r); proc.send({ type: 'exit' }); setTimeout(() => { proc.kill(); r(); }, 3000); }) };
}
class Raw {
  constructor(url, id) { this.id = id; this.frames = []; this.ws = new WebSocket(url); this.ws.onmessage = e => this.frames.push({ at: Date.now(), m: JSON.parse(e.data) }); this.ws.onclose = e => { this.closeCode = e.code; this.closedAt = Date.now(); }; this.open = new Promise(r => { this.ws.onopen = r; }); }
  send(v) { this.ws.send(JSON.stringify({ ...v, accessToken: this.id.token })); }
  last(type) { return [...this.frames].reverse().find(f => f.m.type === type)?.m; }
  async wait(pred, ms = 10000) { for (const end = Date.now() + ms; !pred(this); await sleep(10)) if (Date.now() > end) throw new Error('raw wait'); }
}
function bot(url, role) {
  const id = ident(); const b = { id, role, state: null, approved: new Set(), acted: new Set(), closes: [] };
  b.c = new RoomClient(url, s => {
    b.state = s; const room = s.room; if (!room || s.status !== 'connected') return;
    if (role === 'host') for (const q of room.seatRequests ?? []) if (!b.approved.has(q.id)) { b.approved.add(q.id); b.c.resolveSeatRequest(q.id, true); }
    const h = room.holdem; if (!h || role === 'spectator' || h.actorId !== s.playerId || !h.legal) return;
    const key = h.id + ':' + h.revision; if (b.acted.has(key)) return; b.acted.add(key);
    setTimeout(() => { const cur = b.state?.room?.holdem; if (cur?.id === h.id && cur.revision === h.revision) b.c.act(cur.legal.canCheck ? 'check' : 'call'); }, 400);
  }, {}, undefined, e => { if (e.event === 'client_close') b.closes.push({ at: Date.now(), code: e.code }); });
  b.c.accessToken = async () => id.token; b.c.refreshAccessToken = async () => {};
  b.until = async (pred, ms = 15000) => { for (const end = Date.now() + ms; !pred(b); await sleep(20)) if (Date.now() > end) throw new Error('bot wait'); };
  return b;
}
async function table(url, n) {
  const host = bot(url, 'host'); host.c.enter({ type: 'create', nickname: 'host', game: 'holdem', maxPlayers: 6, reviewIndex: true });
  await host.until(b => b.state?.room?.code); const code = host.state.room.code; host.c.requestSeat(0);
  const bots = [host];
  for (let i = 1; i < n; i++) { const b = bot(url, 'player'); bots.push(b); b.c.enter({ type: 'join', code, nickname: 'p' + i, reviewIndex: true }); await b.until(x => x.state?.status === 'connected' && x.state.room); b.c.requestSeat(i); }
  return { host, bots, code };
}

const result = { startedAt: new Date().toISOString(), node: process.version, probes: {} };
const server = startServer(); const url = `ws://127.0.0.1:${await server.ready}/lobby`;
server.mode('fast');
try {
  // ---------------------------------------------------------------- P1 + P2
  const { host, bots, code } = await table(url, 4);
  const passiveId = ident(); const passive = new Raw(url, passiveId); await passive.open;
  passive.send({ type: 'join', code, nickname: 'passive', reviewIndex: true }); await passive.wait(p => p.last('joined'));
  passive.send({ type: 'requestSeat', seat: 5 }); await sleep(500);
  await host.until(b => b.state.room.players.filter(p => p.seat !== null).length === 5);
  host.c.startHand(); await host.until(b => !!b.state.room.holdem);
  const heartbeatBot = bots[1];
  await sleep(3000);
  await server.reset();
  const revokedAt = Date.now();
  server.revoke(passiveId.session); server.revoke(heartbeatBot.id.session);
  await sleep(30_000);
  const after = passive.frames.filter(f => f.at > revokedAt);
  const roomFrames = after.filter(f => f.m.type === 'room');
  const withOwnCards = roomFrames.filter(f => (f.m.room.holdem?.players ?? []).some(p => p.id === passive.last('joined').playerId && Array.isArray(p.cards) && p.cards.length === 2 && p.cards.every(c => c && c !== 'hidden'))).length;
  const c1 = await server.counters();
  const hbClose = heartbeatBot.closes.find(x => x.at > revokedAt);
  result.probes.P1_passive = { observeMs: 30_000, socketStillOpen: passive.closeCode === undefined, framesAfterRevoke: after.length, roomSnapshotsAfterRevoke: roomFrames.length,
    snapshotsCarryingOwnHoleCards: withOwnCards, handsSeen: new Set(roomFrames.map(f => f.m.room.holdem?.id).filter(Boolean)).size, authRejectedTotal: c1.rejected,
    note: 'passive socket sends nothing after joining; its session answers null from revokedAt; transport ping/pong (ws library) keeps it alive' };
  result.probes.P2_heartbeatClient = { closeCode: hbClose?.code ?? null, detectMs: hbClose ? hbClose.at - revokedAt : null, heartbeatMs: 5000,
    note: 'RoomClient pings every 5 s; the first ping after revocation gets RPC null → AUTH_REQUIRED + 4004 (then one refresh → same revoked token → ends)' };
  bots.forEach(b => b.c.dispose()); passive.ws.close();
  await sleep(500);

  // ---------------------------------------------------------------- P3 closed sockets with pending RPCs
  server.mode('hang'); await server.reset();
  const waves = [];
  for (let w = 0; w < 3; w++) {
    const socks = await Promise.all(Array.from({ length: 20 }, async () => { const r = new Raw(url, ident()); await r.open; r.send({ type: 'currentRoom' }); return r; }));
    await sleep(150); socks.forEach(s => s.ws.close()); await sleep(250);
    const c = await server.counters(); waves.push({ wave: w + 1, afterMs: Math.round(c.elapsedMs), connections: c.stats.connections, authPending: c.stats.authPending, rpcInflight: c.inflightNow });
  }
  await sleep(4300);
  const drained = await server.counters();
  result.probes.P3_closedSocketPending = { waves, afterAbort: { connections: drained.stats.connections, authPending: drained.stats.authPending, rpcInflight: drained.inflightNow, outcomes: drained.rpcOutcome },
    note: 'virtual service never answers (hang); accountSessionVerifier aborts each fetch after 4 s (AbortSignal.timeout). Closing the socket does not cancel its RPC.' };

  // ---------------------------------------------------------------- P4 per-socket serial auth queue
  server.mode('normal'); await sleep(200);
  const t2 = await table(url, 2);
  await t2.host.until(b => b.state.room.players.filter(p => p.seat !== null).length === 2); t2.host.c.startHand(); await t2.host.until(b => !!b.state.room.holdem);
  t2.bots.forEach(b => { b.acted = new Set(['*']); }); // stop auto play
  const probeId = t2.bots[1].id; t2.bots[1].c.dispose(); await sleep(300);
  const raw = new Raw(url, probeId); await raw.open; raw.send({ type: 'currentRoom', reviewIndex: true }); await raw.wait(r => r.last('joined'));
  await server.reset();
  const samples = [];
  for (let i = 0; i < 8; i++) {
    const t = Date.now(); raw.send({ type: 'ping', id: 1000 + i * 3 }); raw.send({ type: 'ping', id: 1001 + i * 3 }); raw.send({ type: 'chatHistory', before: 1 });
    await raw.wait(r => r.frames.some(f => f.at >= t && f.m.type === 'chatPage'));
    samples.push(Date.now() - t); await sleep(300);
  }
  const c4 = await server.counters();
  result.probes.P4_serialQueue = { requestsPerBurst: 3, burstToLastReplyMs: samples, rpcInflightMax: c4.inflightMax, serverAuthMs: c4.authMsByCommand,
    note: 'three requests sent at once on one socket: the third is answered only after three sequential RPCs (normal virtual latency)' };
  t2.bots.forEach(b => b.c.dispose()); raw.ws.close();
} finally { await server.exit(); }
fs.writeFileSync(path.join(root, 'docs/verification/7-3-2/results', process.env.PROBE_OUT ?? 'baseline/probes.json'), JSON.stringify(result, null, 1));
console.log(JSON.stringify(result.probes, null, 1));
process.exit(0);

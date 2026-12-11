// FT-BUG-033 test harness (not a test file). Real lobby, real accountSessionVerifier, real WebSockets; only the
// Supabase HTTP boundary (globalThis.fetch) is replaced by a controllable fake. Tokens are fake JWT-shaped strings.
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import type { TestContext } from 'node:test';
import { WebSocket } from 'ws';
import type { LobbyRoom, ServerMessage } from '@boardgame/shared';
import { accountSessionVerifier } from '../../src/accountSession.ts';
import { createAppServer } from '../../src/http.ts';
import { attachLobby, type ConnectionDiagnostic } from '../../src/lobby.ts';
import { RoomClient, type RoomState, type ClientConnectionDiagnostic, type ConnectionTiming } from '../../../mobile/src/services/RoomClient.ts';

/** 'ok' | 'null' (RPC 200 null) | 'timeout' | 'network' | 'html200' | 'object200' | 'hang' (waits for the abort signal) | HTTP status */
export type Fault = 'ok' | 'null' | 'timeout' | 'network' | 'html200' | 'object200' | 'hang' | number;
const uuid = (n: number, prefix = '0') => `${prefix.repeat(8)}-0000-4000-8000-${String(n).padStart(12, '0')}`;
// 7-3-2: like a real Supabase access token, every fixture token carries exp (issued now + 3600 s). The lobby treats a
// verified token without a usable exp as untrusted (D12), so fixtures must follow the real contract.
export const jwt = (account: string, session: string, extra = '', exp = Math.floor(Date.now() / 1000) + 3600) =>
  'test.' + Buffer.from(JSON.stringify({ sub: account, session_id: session, exp })).toString('base64url') + '.sig' + extra;
export interface Identity { token: string; account: string; session: string }
let sessionSeq = 1000;
export function identity(accountNo: number, sessionNo = ++sessionSeq): Identity {
  const account = uuid(accountNo), session = uuid(sessionNo, '1');
  return { token: jwt(account, session), account, session };
}
export const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
export function deferred<T = void>() { let resolve!: (v: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; }

export class SupabaseFake {
  accounts = new Map<string, string>();           // valid token -> account
  queued = new Map<string, Fault[]>();            // token -> next faults
  gates = new Map<string, Array<Promise<Fault>>>(); // token -> next calls wait for these (deferred answers)
  calls = new Map<string, number>();
  started = new Map<string, number>();
  /** 7-3-2: when each RPC for a token started (ms, performance clock), and tokens whose RPC is down (HTTP 503). */
  startedAt = new Map<string, number[]>();
  down = new Set<string>();
  register(id: Identity) { this.accounts.set(id.token, id.account); return id; }
  revoke(id: Identity) { this.accounts.delete(id.token); }
  next(token: string, ...faults: Fault[]) { this.queued.set(token, [...(this.queued.get(token) ?? []), ...faults]); }
  /** The next RPC for `token` waits until the returned function is called with its answer. */
  gate(token: string) { const d = deferred<Fault>(); this.gates.set(token, [...(this.gates.get(token) ?? []), d.promise]); return d.resolve; }
  count(token: string) { return this.calls.get(token) ?? 0; }
  async fetch(_url: unknown, init: RequestInit): Promise<Response> {
    const token = (init.headers as Record<string, string>).Authorization.slice(7);
    this.started.set(token, (this.started.get(token) ?? 0) + 1);
    this.startedAt.set(token, [...(this.startedAt.get(token) ?? []), performance.now()]);
    const gate = this.gates.get(token)?.shift();
    let fault: Fault | undefined = gate ? await gate : undefined;
    this.calls.set(token, this.count(token) + 1);
    const q = this.queued.get(token);
    fault ??= q?.length ? q.shift()! : this.down.has(token) ? 503 : this.accounts.has(token) ? 'ok' : 'null';
    switch (fault) {
      case 'ok': return this.accounts.has(token) ? new Response(JSON.stringify(this.accounts.get(token))) : new Response('null');
      case 'null': return new Response('null');
      case 'timeout': throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
      case 'network': throw new TypeError('fetch failed');
      case 'html200': return new Response('<html>proxy</html>', { status: 200 });
      case 'object200': return new Response(JSON.stringify({ id: this.accounts.get(token) }));
      case 'hang': return await new Promise<Response>((_, reject) => {
        const signal = init.signal!;
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      });
      default: return new Response(JSON.stringify({ code: 'PGRST', message: 'x' }), { status: fault });
    }
  }
}

export class Peer {
  socket: WebSocket; queue: ServerMessage[] = []; frames: Array<{ at: number; message: ServerMessage }> = [];
  lastRoom: LobbyRoom | undefined; closeCode: number | undefined; closeReason = '';
  token: string;
  private waiting: (() => void) | undefined;
  constructor(url: string, token: string) {
    this.token = token;
    this.socket = new WebSocket(url);
    this.socket.on('message', data => {
      const m = JSON.parse(data.toString()) as ServerMessage;
      this.frames.push({ at: Date.now(), message: m });
      if (m.type === 'room' || m.type === 'joined') this.lastRoom = m.room;
      this.queue.push(m); this.waiting?.();
    });
    this.socket.on('close', (code, reason) => { this.closeCode = code; this.closeReason = reason.toString(); this.waiting?.(); });
  }
  send(value: Record<string, unknown>, token = this.token) { this.socket.send(JSON.stringify({ ...value, accessToken: token })); }
  next(type: ServerMessage['type'], pred: (m: ServerMessage) => boolean = () => true, ms = 2000): Promise<ServerMessage> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.waiting = undefined; reject(new Error('timeout waiting for ' + type)); }, ms);
      const check = () => {
        const i = this.queue.findIndex(m => m.type === type && pred(m));
        if (i !== -1) { clearTimeout(timer); this.waiting = undefined; resolve(this.queue.splice(i, 1)[0]); }
      };
      this.waiting = check; check();
    });
  }
  async closed(ms = 2000) { const end = Date.now() + ms; while (this.closeCode === undefined && Date.now() < end) await sleep(5); return this.closeCode; }
  error() { return this.queue.find(m => m.type === 'error') as Extract<ServerMessage, { type: 'error' }> | undefined; }
}

export async function setup(t: TestContext, lobbyOptions: Parameters<typeof attachLobby>[1] = {}) {
  const fake = new SupabaseFake();
  t.mock.method(globalThis, 'fetch', (url: unknown, init: RequestInit) => fake.fetch(url, init));
  const server = createAppServer();
  const logs: ConnectionDiagnostic[] = [];
  const lobby = attachLobby(server, {
    authorize: accountSessionVerifier('https://test.supabase.co', 'sb_publishable_test'),
    runoutMs: 5, riverSqueezeMs: 10, nextHandMs: 60_000, turnMs: 10_000, seatRetentionMs: 10_000,
    offlineGraceMs: 200, diagnostic: entry => logs.push(entry), seatEvents: () => {}, ...lobbyOptions,
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}/lobby`;
  const peers: Peer[] = []; const clients: RoomClient[] = [];
  t.after(async () => { clients.forEach(c => c.dispose()); for (const p of peers) p.socket.terminate(); lobby.close(); await new Promise<void>(r => server.close(() => r())); });
  const connect = async (id: Identity | string) => { const p = new Peer(url, typeof id === 'string' ? id : id.token); peers.push(p); await once(p.socket, 'open'); return p; };
  function client(id: Identity, timing: ConnectionTiming = { heartbeatMs: 60, heartbeatTimeoutMs: 400, retryMs: 50 }) {
    let state: RoomState | undefined; const statuses: RoomState['status'][] = []; const diagnostics: ClientConnectionDiagnostic[] = [];
    // Every room snapshot the client was given, in order: a short state (e.g. a seat held for a moment) is checked
    // from this history instead of by polling `state`, which can miss two updates delivered in the same tick.
    const rooms: LobbyRoom[] = [];
    const c = new RoomClient(url, s => { state = s; if (statuses.at(-1) !== s.status) statuses.push(s.status); if (s.room && s.room !== rooms.at(-1)) rooms.push(s.room); }, timing, undefined, e => diagnostics.push(e));
    let token = id.token;
    c.accessToken = async () => token;
    clients.push(c);
    return { c, statuses, diagnostics, rooms, get state() { return state; }, setToken(next: string) { token = next; } };
  }
  return { fake, lobby, url, connect, client, logs };
}
export type App = Awaited<ReturnType<typeof setup>>;
let refreshSeq = 0;
/**
 * 7-3-2: another access token of the same login (same account and session, as after a token refresh). The server's
 * verified result is bound to the exact token, so a request carrying this one cannot be answered from it: its check
 * really reaches the auth RPC (where a queued fault or a gate applies). Unregistered, the RPC answers null for it, as
 * for every token of an ended session.
 */
export function refreshed(app: App, id: Identity, register = true): string {
  const token = jwt(id.account, id.session, 'r' + ++refreshSeq);
  if (register) app.fake.register({ ...id, token });
  return token;
}
export const seat = (r: LobbyRoom, id: string) => r.players.find(p => p.id === id)?.seat;
export async function waitRoom(peer: Peer, pred: (r: LobbyRoom) => boolean, ms = 2000) {
  return (await peer.next('room', m => (m.type === 'room' || m.type === 'joined') && pred(m.room), ms) as Extract<ServerMessage, { type: 'room' }>).room;
}
export async function until(pred: () => boolean, ms = 4000) {
  const end = Date.now() + ms;
  while (!pred()) { if (Date.now() > end) throw new Error('condition timeout'); await sleep(5); }
}
export type Seated = { peer: Peer; id: string; ident: Identity };
/** Host A seat 0, guests at seats 1.. (approved). Optionally starts a hand. */
export async function table(app: App, guestCount = 2, start = true) {
  const a = app.fake.register(identity(1));
  const host = await app.connect(a);
  host.send({ type: 'create', nickname: 'A', game: 'holdem' });
  const created = await host.next('joined') as Extract<ServerMessage, { type: 'joined' }>;
  host.send({ type: 'requestSeat', seat: 0 });
  await waitRoom(host, r => seat(r, created.playerId) === 0);
  const all: Seated[] = [{ peer: host, id: created.playerId, ident: a }];
  for (let i = 0; i < guestCount; i++) {
    const ident = app.fake.register(identity(2 + i));
    const peer = await app.connect(ident);
    peer.send({ type: 'join', code: created.room.code, nickname: String.fromCharCode(66 + i) });
    const joined = await peer.next('joined') as Extract<ServerMessage, { type: 'joined' }>;
    peer.send({ type: 'requestSeat', seat: i + 1 });
    const pending = await waitRoom(host, r => r.seatRequests?.some(q => q.playerId === joined.playerId) ?? false);
    host.send({ type: 'resolveSeatRequest', requestId: pending.seatRequests!.find(q => q.playerId === joined.playerId)!.id, approve: true });
    await waitRoom(peer, r => seat(r, joined.playerId) === i + 1);
    all.push({ peer, id: joined.playerId, ident });
  }
  let hand: NonNullable<LobbyRoom['holdem']> | undefined;
  if (start) {
    host.send({ type: 'startHand', previousHandId: null });
    hand = (await waitRoom(host, r => !!r.holdem && r.holdem.street !== 'complete')).holdem!;
    for (const p of all) await until(() => p.peer.lastRoom?.holdem?.id === hand!.id);
  }
  for (const p of all) p.peer.queue.length = 0;
  const actor = hand ? all.find(p => p.id === hand!.actorId)! : all[0];
  const bystander = all.find(p => p !== actor && p !== all[0]) ?? all.find(p => p !== actor)!;
  return { host, hostId: created.playerId, code: created.room.code, all, hand, actor, bystander };
}
/** What another player sees about `id` now (fresh ping round trip on `observer`). */
export async function view(observer: Peer, id: string) {
  observer.send({ type: 'ping', id: Math.floor(Math.random() * 1e9) });
  await observer.next('pong');
  const r = observer.lastRoom!;
  const m = r.players.find(p => p.id === id), h = r.holdem?.players.find(p => p.id === id);
  return { member: !!m, seat: m?.seat ?? null, connected: m?.connected ?? null, held: m?.seatHeldUntil != null, heldUntil: m?.seatHeldUntil ?? null,
    stack: m?.stack ?? null, standingUp: m?.standingUp ?? null, folded: h?.folded ?? null, street: r.holdem?.street ?? null, handId: r.holdem?.id ?? null,
    revision: r.holdem?.revision ?? null, actorId: r.holdem?.actorId ?? null, hostId: r.hostId, players: r.players.length, lastEvent: r.holdem?.lastEvent ?? null };
}
export const observerFor = (t: { all: Seated[] }, who: Seated) => t.all.find(p => p !== who)!.peer;

// 9-1 friend presence and direct game invites (R1: C91-01~04, R2: R1-01~04).
//
// Memory only: nothing here is saved, restored after a restart, or logged with an account id. The lobby owns the
// connections and their auth; this module only sees verified identities and asks the lobby for room membership.
//
// Authority (R1, C91-01): a status reaches another account only when a friend list read *for that send* (Supabase
// `list_friends` with a verified token: the subject's own, or else the viewer's own) names the pair as accepted. The
// friend lists kept per login are candidates (whom to check), never the permission. Any successful read that does not
// name a pair revokes it everywhere at once: both sides' shown statuses are removed and open invites between them end.
// A read that began before such a revocation cannot restore the pair (per-pair revocation sequence). A failed read
// fails closed: the viewer's shown statuses are cleared, the subject's status is withdrawn.
//
// Sharing (R1, C91-04): connections of the same account and the same verified login share one candidate list, one shown
// state and one read in flight; a status change already being authorized is not queued again (the running pass sends
// the status current at its end) and a change every viewer already shows costs no read. No timers, no unbounded
// queues: everything is per connection, per open invite, or per read in flight, and is removed with it.
//
// R2 (R1-03/04): a connection is shown statuses only from a read that completed after it registered (a read in flight
// of its login is joined); one completed read is turned into frames once: the full state for connections that have not
// had one yet, and only what changed for the others. An explicit re-check within 3 s waits for one read at the end of
// the 3 s (at most one per login, cleared with it) instead of repeating what is shown.
//
// Invites (R1 C91-02/03, R2 R1-01): every limit is checked again, synchronously, right before an invite is stored. The
// permission behind creating an invite and behind joining with one is a friend read started for that request alone, with
// the requesting connection's own token (never a status read, another request's read, or a kept list). Accepting reveals
// nothing: no room code reaches the recipient before the join that carries only the invite id is committed (lobby →
// prepareJoin → commitJoin → the existing join path). The sender is told "accepted" only after that join succeeded.
// Limit (user approved policy, R2): the friend read is Supabase's snapshot when it ran; a removal committed in the
// database after that snapshot and before the membership is stored cannot be excluded atomically without a database
// change. A removal the server has already observed is never undone by a read (revocation sequence).
//
// R3 (Codex R2-01~03):
// - An invite being created is tracked by its pair while its own read is pending; any successful read of either side
//   that shows the pair gone voids that request (no card, no sender nickname), even when the pair is nowhere else.
// - What a connection was really sent is kept per connection (`new` / `ready` / `resync`), apart from the login's
//   shared state: a frame the auth gate held back leaves the connection uninitialized or marks it for a full state,
//   which it gets from a new read once its auth is back (`resume`), never from what was kept.
// - Only the invite's recipient can end it from a failed join (`abandonJoin` checks the account).
import { randomUUID } from 'node:crypto';
import type { WebSocket } from 'ws';
import { GAME_INVITE_TTL_MS, type FriendStatus, type InviteAnswerOutcome, type InviteOutcome, type ServerMessage } from '@boardgame/shared';

/**
 * Invite limits (user approved): at most 5 open invites per sender account, 3 per recipient, 10 new invites per sender
 * per minute, 500 open on the server, and 4,096 per-minute windows kept (fail closed beyond, as the friend statistics API).
 */
export const INVITE_LIMITS = { perSender: 5, perRecipient: 3, perMinute: 10, total: 500, windows: 4096 } as const;
/** A client's explicit `presence` re-check reads the list at most this often per login (inside it: one read when it ends). */
export const FRIENDS_MIN_REFETCH_MS = 3_000;

/** The room an account is a member of: code, room instance id, member socket live, nickname there, capacity reached. */
export interface MemberInfo { code: string; roomId: string; connected: boolean; nickname: string; full: boolean }
export interface PresenceDeps {
  now?: () => number;
  /** False = not delivered (the lobby's auth gate held it back, or the socket is gone). */
  send: (socket: WebSocket, message: ServerMessage) => boolean | void;
  /** The account's room membership (an account is a member of at most one room), or null. */
  memberOf: (accountId: string) => MemberInfo | null;
  /** Accepted friends (account ids) of the account that owns `token`. Throws when the answer cannot be trusted. */
  friends: (token: string) => Promise<string[]>;
  inviteTtlMs?: number;
}
/** One verified login of an account (all of its presence connections). */
interface Scope {
  key: string; accountId: string; loginId: string;
  sockets: Set<Watcher>;
  /** Candidates: accepted friends named by this login's last successful read, minus every revocation since. */
  friends: Set<string>;
  /** What this login's connections show (statuses that were authorized when sent). */
  shown: Map<string, FriendStatus>;
  verified: boolean; readAt: number; loading?: Promise<boolean>;
  /** R2: an explicit re-check inside the 3 s limit: one read when the limit ends (one-shot, at most one per login). */
  deferred?: ReturnType<typeof setTimeout>;
}
/**
 * What this connection was really sent (R3): `new` = no full state delivered yet (only after a read that completed once
 * it registered); `ready` = it shows the login's shared state; `resync` = a frame was held back, it needs a full state.
 */
type Delivery = 'new' | 'ready' | 'resync';
interface Watcher { socket: WebSocket; scope: Scope; token: () => string | undefined; state: Delivery }
/** An invite being created whose own friend read is pending (R3): voided when another read shows the pair gone. */
interface PendingInvite { from: string; to: string; voided: boolean }
export interface Invite { id: string; from: string; fromNickname: string; code: string; roomId: string; to: string; expiresAt: number; accepted?: boolean }
export type JoinRefusal = 'unavailable' | 'expired' | 'not_friend' | 'busy' | 'full';
/** A friend read: accepted friends (null = the read failed) and the sequence it began at. */
export interface FriendRead { ids: Set<string> | null; start: number; from?: string }

const pairKey = (a: string, b: string) => a < b ? a + '|' + b : b + '|' + a;

export function createPresence(deps: PresenceDeps) {
  const now = deps.now ?? Date.now;
  const ttl = deps.inviteTtlMs ?? GAME_INVITE_TTL_MS;
  const sockets = new Map<WebSocket, Watcher>();
  const scopes = new Map<string, Scope>();
  const scopesOf = new Map<string, Set<Scope>>();
  /** Scopes that have this account among their candidates. */
  const watchers = new Map<string, Set<Scope>>();
  const invites = new Map<string, Invite>();
  const involved = new Map<string, number>();
  const windows = new Map<string, { at: number; count: number }>();
  /** Accounts whose status change is being authorized (one pass at a time; it sends the status current at its end). */
  const flushing = new Set<string>();
  /** Friend reads in flight by start sequence, and pair revocations (pair → start of the read that showed it gone). */
  let sequence = 0;
  const inflight = new Map<number, number>();
  const revoked = new Map<string, number>();
  const counters = { friendReads: 0, statusFrames: 0 };
  /** R3: pending invite creations by account (both sides); entries live exactly as long as their request's read. */
  const pendingOf = new Map<string, Set<PendingInvite>>();
  function trackPending(p: PendingInvite) {
    for (const id of [p.from, p.to]) { let set = pendingOf.get(id); if (!set) pendingOf.set(id, set = new Set()); set.add(p); }
  }
  function untrackPending(p: PendingInvite) {
    for (const id of [p.from, p.to]) { const set = pendingOf.get(id); set?.delete(p); if (set && set.size === 0) pendingOf.delete(id); }
  }
  /** The invites this connection's account may still answer, in full (only to a connection that has a state). */
  function inviteList(w: Watcher) {
    if (w.state !== 'ready') return;
    sweep();
    deps.send(w.socket, { type: 'inviteList', invites: [...invites.values()].filter(invite => invite.to === w.scope.accountId && !invite.accepted).map(view) });
  }
  /** One frame to one connection; counted only when delivered. */
  function deliver(w: Watcher, message: ServerMessage) {
    const ok = deps.send(w.socket, message) !== false;
    if (ok && message.type === 'friendPresence') counters.statusFrames++;
    return ok;
  }

  const valid = (s: Scope) => { for (const w of s.sockets) { const t = w.token(); if (t) return t; } return undefined; };
  const online = (accountId: string) => [...(scopesOf.get(accountId) ?? [])].some(s => valid(s) !== undefined);
  function statusOf(accountId: string, member: MemberInfo | null = deps.memberOf(accountId)): FriendStatus {
    const live = online(accountId);
    if (member && (member.connected || live)) return 'playing';
    return live ? 'online' : 'offline';
  }
  const alive = (s: Scope) => scopes.get(s.key) === s;
  const sendTo = (accountId: string, message: ServerMessage) => { for (const s of scopesOf.get(accountId) ?? []) for (const w of s.sockets) deps.send(w.socket, message); };
  /**
   * To the connections that show the shared state (a new one gets its full state from its first read, see publish). A
   * frame held back marks that connection for a full state (R3).
   */
  function statusFrame(s: Scope, statuses: Record<string, FriendStatus>, full: boolean, removed: string[] = []) {
    for (const w of s.sockets) if (w.state === 'ready' && !deliver(w, { type: 'friendPresence', statuses, full, ...(removed.length ? { removed } : {}) })) w.state = 'resync';
  }
  const shownStatuses = (s: Scope) => { const statuses: Record<string, FriendStatus> = {}; for (const [id, status] of s.shown) statuses[id] = status; return statuses; };

  function addCandidate(s: Scope, id: string) {
    if (s.friends.has(id)) return;
    s.friends.add(id);
    let set = watchers.get(id); if (!set) watchers.set(id, set = new Set()); set.add(s);
  }
  function dropCandidate(s: Scope, id: string) {
    if (!s.friends.delete(id)) return;
    const set = watchers.get(id); set?.delete(s); if (set && set.size === 0) watchers.delete(id);
  }
  /** Removes what `s` shows about `id` (the client then shows it as unknown/offline). */
  function hide(s: Scope, id: string) { if (s.shown.delete(id)) statusFrame(s, {}, false, [id]); }

  /** One friend read with a verified token. Its answer never names a pair revoked after the read began. */
  async function read(accountId: string, token: string | undefined): Promise<FriendRead> {
    const start = ++sequence;
    if (!token) return { ids: null, start };
    inflight.set(start, 1);
    counters.friendReads++;
    try {
      const ids = await deps.friends(token);
      return { ids: new Set(ids.filter(id => id !== accountId && !((revoked.get(pairKey(accountId, id)) ?? 0) > start))), start };
    } catch { return { ids: null, start }; }
    finally {
      inflight.delete(start);
      // A revocation only matters to reads that began before it: drop those no read in flight can still be stopped by.
      const oldest = inflight.size ? Math.min(...inflight.keys()) : Infinity;
      for (const [pair, at] of revoked) if (at <= oldest) revoked.delete(pair);
    }
  }
  /** A successful read of `accountId` that began at `start`: every pair it does not name is revoked, on both sides. */
  function revokeMissing(accountId: string, ids: Set<string>, start: number) {
    const ends: Array<[string, string]> = [];
    for (const s of scopesOf.get(accountId) ?? []) for (const id of [...s.friends]) if (!ids.has(id)) { dropCandidate(s, id); hide(s, id); ends.push([accountId, id]); }
    for (const s of [...(watchers.get(accountId) ?? [])]) if (!ids.has(s.accountId)) { dropCandidate(s, accountId); hide(s, accountId); ends.push([s.accountId, accountId]); }
    for (const [a, b] of ends) revoked.set(pairKey(a, b), Math.max(revoked.get(pairKey(a, b)) ?? 0, start));
    if (ends.length) for (const invite of [...invites.values()])
      if (ends.some(([a, b]) => (invite.from === a && invite.to === b) || (invite.from === b && invite.to === a))) close(invite, 'cancelled');
    // R3 (R2-01): an invite being created between this account and someone it does not name is void, even when the
    // pair is nowhere else (no candidate, no shown status, no stored invite).
    for (const p of pendingOf.get(accountId) ?? []) {
      const other = p.from === accountId ? p.to : p.from;
      if (ids.has(other)) continue;
      p.voided = true;
      revoked.set(pairKey(p.from, p.to), Math.max(revoked.get(pairKey(p.from, p.to)) ?? 0, start));
    }
    // An invite of this account to (or from) someone it does not name ends as well, even with no shown status.
    for (const invite of [...invites.values()]) if ((invite.from === accountId && !ids.has(invite.to)) || (invite.to === accountId && !ids.has(invite.from))) {
      revoked.set(pairKey(invite.from, invite.to), Math.max(revoked.get(pairKey(invite.from, invite.to)) ?? 0, start));
      close(invite, 'cancelled');
    }
  }
  /** Fail closed: this login shows nothing and has no candidates until a read succeeds again. */
  function failScope(s: Scope) {
    s.verified = false;
    for (const id of [...s.friends]) dropCandidate(s, id);
    const had = s.shown.size > 0;
    s.shown.clear();
    // Told to show nothing: connections that showed something, and any that may still show an old state (resync).
    for (const w of s.sockets) if (w.state === 'resync' || (w.state === 'ready' && had))
      w.state = deliver(w, { type: 'friendPresence', statuses: {}, full: true }) ? 'ready' : 'resync';
  }
  /**
   * Reads this login's friends for statuses. Concurrent callers of the same login share the read in flight (status
   * reads only; invite permission never comes from here). The completed read is published once.
   */
  function refresh(s: Scope): Promise<boolean> {
    if (s.loading) return s.loading;
    let loading: Promise<boolean> | undefined = undefined;
    loading = (async () => {
      try {
        const result = await read(s.accountId, valid(s));
        if (!alive(s)) return false;
        if (!result.ids) { failScope(s); return false; }
        revokeMissing(s.accountId, result.ids, result.start);
        for (const id of result.ids) addCandidate(s, id);
        s.verified = true; s.readAt = now();
        publish(s);
        return true;
      } finally { if (s.loading === loading) s.loading = undefined; } // before anyone awaiting it resumes
    })();
    s.loading = loading;
    return loading!;
  }
  /**
   * One completed read, published once: the statuses it authorizes become what this login shows. Connections that have
   * not had a state get it in full; the others get only what changed (nothing when nothing changed).
   */
  function publish(s: Scope) {
    if (!alive(s)) return;
    const statuses: Record<string, FriendStatus> = {}, removed: string[] = [];
    for (const id of s.friends) { const status = statusOf(id); if (s.shown.get(id) !== status) { s.shown.set(id, status); statuses[id] = status; } }
    for (const id of [...s.shown.keys()]) if (!s.friends.has(id)) { s.shown.delete(id); removed.push(id); }
    const changed = Object.keys(statuses).length > 0 || removed.length > 0;
    for (const w of s.sockets) {
      // R3: the state changes only with a delivered frame. Not delivered: a new connection stays new, another needs a
      // full state (it missed this change).
      if (w.state !== 'ready') { if (deliver(w, { type: 'friendPresence', statuses: shownStatuses(s), full: true })) w.state = 'ready'; }
      else if (changed && !deliver(w, { type: 'friendPresence', statuses, full: false, ...(removed.length ? { removed } : {}) })) w.state = 'resync';
    }
  }
  function endScope(s: Scope) {
    scopes.delete(s.key);
    const set = scopesOf.get(s.accountId); set?.delete(s); if (set && set.size === 0) scopesOf.delete(s.accountId);
    for (const id of [...s.friends]) dropCandidate(s, id);
    s.shown.clear();
    clearTimeout(s.deferred); s.deferred = undefined;
  }

  /** Accounts whose status (or invites) may have changed. */
  function touch(accounts: Iterable<string | undefined>) {
    const swept: string[] = [];
    for (const id of accounts) {
      if (!id) continue;
      if (involved.has(id)) swept.push(id);
      if (watchers.has(id)) authorize(id);
    }
    if (swept.length) sweep(new Set(swept));
  }
  /**
   * Sends `target`'s current status to the logins that show something else, once a read confirms the pair: the
   * target's own read when it has a verified login, else each viewer's own read. A read in flight is joined; a change
   * during a pass needs no second pass (the status is taken again at its end, synchronously with the sends).
   */
  function authorize(target: string) {
    if (flushing.has(target)) return;
    const candidates = () => [...(watchers.get(target) ?? [])];
    const stale = () => { const status = statusOf(target); return candidates().filter(s => s.shown.get(target) !== status); };
    if (!stale().length) return; // every viewer already shows it: nothing to send, nothing to read
    flushing.add(target);
    void (async () => {
      let confirmed: (s: Scope) => boolean;
      const own = [...(scopesOf.get(target) ?? [])].find(s => valid(s) !== undefined);
      if (own) {
        const ok = await refresh(own);
        if (!ok) { flushing.delete(target); for (const s of candidates()) hide(s, target); return; }
        confirmed = s => own.friends.has(s.accountId);
      } else {
        const results = await Promise.all(stale().map(s => refresh(s).then(ok => [s, ok] as const)));
        const fine = new Set(results.filter(([s, ok]) => ok && alive(s)).map(([s]) => s));
        confirmed = s => fine.has(s);
      }
      flushing.delete(target);
      const status = statusOf(target);
      for (const s of candidates()) {
        if (s.shown.get(target) === status) continue;
        if (!confirmed(s) || !s.friends.has(target)) { hide(s, target); continue; }
        s.shown.set(target, status);
        statusFrame(s, { [target]: status }, false);
      }
    })();
  }

  function track(invite: Invite, delta: number) {
    for (const id of [invite.from, invite.to]) {
      const n = (involved.get(id) ?? 0) + delta;
      if (n <= 0) involved.delete(id); else involved.set(id, n);
    }
  }
  function drop(invite: Invite) { if (!invites.delete(invite.id)) return false; track(invite, -1); return true; }
  function close(invite: Invite, reason: 'expired' | 'cancelled') {
    if (!drop(invite)) return;
    sendTo(invite.to, { type: 'inviteClosed', inviteId: invite.id, reason });
    sendTo(invite.from, { type: 'inviteResult', friendId: invite.to, inviteId: invite.id, outcome: reason });
  }
  /** Expired invites, and those whose sender left the room or whose recipient is no longer free (only `accounts`' when given). */
  function sweep(accounts?: Set<string>) {
    const at = now();
    for (const invite of [...invites.values()]) {
      if (at >= invite.expiresAt) { close(invite, 'expired'); continue; }
      if (accounts && !accounts.has(invite.from) && !accounts.has(invite.to)) continue;
      const sender = deps.memberOf(invite.from);
      if (!sender || sender.roomId !== invite.roomId || statusOf(invite.to) !== 'online') close(invite, 'cancelled');
    }
  }
  function allowSend(accountId: string) {
    const at = now();
    for (const [id, row] of windows) { if (at - row.at < 60_000) break; windows.delete(id); }
    let row = windows.get(accountId);
    if (!row) { if (windows.size >= INVITE_LIMITS.windows) return false; row = { at, count: 0 }; windows.set(accountId, row); }
    if (row.count >= INVITE_LIMITS.perMinute) return false;
    row.count++;
    return true;
  }
  const count = (pick: (i: Invite) => boolean) => { let n = 0; for (const i of invites.values()) if (pick(i)) n++; return n; };
  const atLimit = (from: string, to: string) => count(i => i.from === from) >= INVITE_LIMITS.perSender
    || count(i => i.to === to) >= INVITE_LIMITS.perRecipient || invites.size >= INVITE_LIMITS.total;
  const view = (i: Invite) => ({ id: i.id, fromId: i.from, fromNickname: i.fromNickname, expiresAt: i.expiresAt, serverNow: now() });
  const isRevoked = (a: string, b: string, start: number) => (revoked.get(pairKey(a, b)) ?? 0) > start;

  const api = {
    /** A verified connection without a room becomes a presence connection of its login. False = friend list unavailable. */
    async register(socket: WebSocket, accountId: string, loginId: string, token: () => string | undefined): Promise<boolean> {
      if (sockets.has(socket)) return true;
      const key = accountId + '|' + loginId;
      let s = scopes.get(key);
      if (!s) {
        s = { key, accountId, loginId, sockets: new Set(), friends: new Set(), shown: new Map(), verified: false, readAt: 0 };
        scopes.set(key, s);
        let set = scopesOf.get(accountId); if (!set) scopesOf.set(accountId, set = new Set()); set.add(s);
      }
      const scope = s, w: Watcher = { socket, scope, token, state: 'new' };
      sockets.set(socket, w); scope.sockets.add(w);
      // R2 (R1-03): never what the login already shows. A read that completes after this registration (the login's
      // read in flight, or a new one) gives this connection its first, full state.
      const pending = refresh(scope);
      touch([accountId]); // joins the read above
      const ok = await pending;
      if (sockets.get(socket) !== w) return false;
      if (!ok) { api.unregister(socket); return false; }
      sweep();
      for (const invite of invites.values()) if (invite.to === accountId && !invite.accepted) deps.send(socket, { type: 'gameInvite', invite: view(invite) });
      return true;
    },
    unregister(socket: WebSocket) {
      const w = sockets.get(socket);
      if (!w) return;
      sockets.delete(socket);
      const s = w.scope;
      s.sockets.delete(w);
      if (s.sockets.size === 0 && alive(s)) endScope(s);
      touch([s.accountId]);
    },
    registered: (socket: WebSocket) => sockets.has(socket),
    /**
     * R3 (R2-02): this connection's auth is valid again after frames were held back. If it missed a state frame (or never
     * got its first), a new read decides what it may show and it gets that in full; then (R4) its open invites in full.
     * Nothing is resent from what was kept. A failed read fails closed (it shows nothing).
     */
    async resume(socket: WebSocket) {
      const w = sockets.get(socket);
      if (!w) return;
      if (w.state !== 'ready') {
        const ok = await refresh(w.scope);
        if (sockets.get(socket) !== w) return;
        // R4 (R3-01): its auth is valid but no friend could be confirmed: a connection that never had a state still gets
        // one, empty (no status of anyone), so it starts; a later read fills it. Held back again: it stays new.
        if (!ok && w.state === 'new' && deliver(w, { type: 'friendPresence', statuses: {}, full: true })) w.state = 'ready';
      }
      if (sockets.get(socket) !== w) return;
      // R4 (R3-02): the invites it may still answer, in full (a card it kept for one that ended meanwhile goes away).
      // Held back: the lobby's gate marks the gap again and the next recovery sends it again.
      inviteList(w);
    },
    /**
     * The client saw its friend list change (or asks again): a read that begins after this request, published like any
     * other (only what changed; R2: never a resend of what is shown). A read in flight may have begun before the client's
     * change, so it is joined and, like any request inside the 3 s limit, followed by one read when the limit ends (one
     * per login however many requests arrive; cleared with the login).
     */
    async sync(socket: WebSocket) {
      const w = sockets.get(socket);
      if (!w) return;
      // R5 (R4-01): the open invites as of this request, before anything awaits. Requests of a connection are handled in
      // order, so an answer it sent earlier is already settled here: one still listed was refused unprocessed.
      inviteList(w);
      const s = w.scope;
      if (s.loading) await s.loading;
      if (!alive(s) || sockets.get(socket) !== w) return;
      const wait = FRIENDS_MIN_REFETCH_MS - (now() - s.readAt);
      if (s.verified && wait > 0) {
        if (!s.deferred) { s.deferred = setTimeout(() => { s.deferred = undefined; if (alive(s)) void refresh(s); }, wait); s.deferred.unref?.(); }
        return;
      }
      await refresh(s);
    },
    touch,
    async invite(socket: WebSocket, friendId: string, requestId: string) {
      const w = sockets.get(socket);
      if (!w) return;
      const from = w.scope.accountId;
      const reply = (outcome: InviteOutcome, invite?: Invite) => deps.send(socket, { type: 'inviteResult', friendId, requestId, outcome,
        ...(invite ? { inviteId: invite.id, expiresAt: invite.expiresAt, serverNow: now() } : {}) });
      sweep();
      const room = deps.memberOf(from);
      if (!room) return reply('not_in_room');
      if (friendId === from) return reply('not_friend');
      const same = () => [...invites.values()].find(i => i.from === from && i.to === friendId && i.roomId === room.roomId);
      const existing = same();
      if (existing) return reply('duplicate', existing);
      if (!allowSend(from) || atLimit(from, friendId)) return reply('limited');
      // R2: the relation is read for this request alone, with this connection's own verified token (never a status read,
      // another request's read, the client's list or a kept one). Failure, timeout or an ended login: refused.
      // R3 (R2-01): the pair is tracked while this read is pending; another read that shows it gone voids this request.
      const pending: PendingInvite = { from, to: friendId, voided: false };
      trackPending(pending);
      let answer: FriendRead;
      try { answer = await read(from, w.token()); } finally { untrackPending(pending); }
      const { ids, start } = answer;
      if (sockets.get(socket) !== w) return;
      if (!ids || !w.token()) return reply('unavailable');
      revokeMissing(from, ids, start);
      if (!ids.has(friendId) || pending.voided) return reply('not_friend');
      // C91-03: synchronous from here to the store. Every condition and every limit again; nothing awaits in between.
      sweep();
      const current = deps.memberOf(from);
      if (!current || current.roomId !== room.roomId) return reply('not_in_room');
      if (isRevoked(from, friendId, start)) return reply('not_friend');
      const status = statusOf(friendId);
      if (status !== 'online') return reply(status === 'playing' ? 'busy' : 'offline');
      const again = same(); // another tab of the sender may have stored the same invite while the list was read
      if (again) return reply('duplicate', again);
      if (atLimit(from, friendId)) return reply('limited');
      const invite: Invite = { id: randomUUID(), from, fromNickname: current.nickname, code: current.code, roomId: current.roomId, to: friendId, expiresAt: now() + ttl };
      invites.set(invite.id, invite); track(invite, 1);
      sendTo(friendId, { type: 'gameInvite', invite: view(invite) });
      reply('sent', invite);
    },
    /**
     * Decline ends the invite. Accept reveals nothing (R2: no room code): it marks the invite answered and tells this
     * login to join with the invite id; that join reads the relation again, checks everything and consumes it.
     */
    respond(socket: WebSocket, inviteId: string, accept: boolean) {
      const w = sockets.get(socket);
      if (!w) return;
      const me = w.scope.accountId;
      const answer = (outcome: InviteAnswerOutcome) => deps.send(socket, { type: 'inviteAnswer', inviteId, outcome });
      const invite = invites.get(inviteId);
      // Unknown, forged, someone else's or already accepted id: the same answer, nothing is revealed.
      if (!invite || invite.to !== me || invite.accepted) return answer('unavailable');
      for (const s of scopesOf.get(me) ?? []) for (const other of s.sockets) if (other !== w) deps.send(other.socket, { type: 'inviteClosed', inviteId, reason: 'answered' });
      const result = (outcome: InviteOutcome) => sendTo(invite.from, { type: 'inviteResult', friendId: invite.to, inviteId, outcome });
      if (now() >= invite.expiresAt) { drop(invite); result('expired'); return answer('expired'); }
      if (!accept) { drop(invite); result('declined'); return answer('declined'); }
      if (deps.memberOf(me)) { drop(invite); result('cancelled'); return answer('busy'); }
      const sender = deps.memberOf(invite.from);
      if (!sender || sender.roomId !== invite.roomId) { drop(invite); result('cancelled'); return answer('unavailable'); }
      invite.accepted = true; // answered: a second answer (another tab, a double tap) finds nothing to do
      answer('join');
    },
    /**
     * R2 step 1 (the join carries only the invite id): this account's accepted invite, then a friend read started for this
     * join alone with the joining connection's token (never shared with a status read or another request).
     */
    async prepareJoin(accountId: string, inviteId: string, token: string | undefined): Promise<FriendRead | JoinRefusal> {
      const invite = invites.get(inviteId);
      if (!invite || invite.to !== accountId || !invite.accepted) return 'unavailable';
      if (now() >= invite.expiresAt) { close(invite, 'expired'); return 'expired'; }
      const from = invite.from;
      const claim = await read(accountId, token);
      if (claim.ids) revokeMissing(accountId, claim.ids, claim.start);
      return { ...claim, from };
    },
    /**
     * C91-02 step 2: synchronous and immediately before the lobby's existing join path. Every condition again, then the
     * invite is consumed (a second join with it finds nothing). A refusal ends the invite and tells the sender.
     */
    commitJoin(accountId: string, inviteId: string, claim: FriendRead | JoinRefusal): { invite: Invite } | { refused: JoinRefusal } {
      if (typeof claim === 'string') return { refused: claim };
      // A read that does not name the sender already ended the invite (revocation): report why.
      if (claim.ids && claim.from && (!claim.ids.has(claim.from) || isRevoked(accountId, claim.from, claim.start))) {
        const left = invites.get(inviteId); if (left?.to === accountId) close(left, 'cancelled');
        return { refused: 'not_friend' };
      }
      const invite = invites.get(inviteId);
      // Withdrawn meanwhile because this account entered a room (another tab won): say so.
      if (!invite || invite.to !== accountId || !invite.accepted) return { refused: deps.memberOf(accountId) ? 'busy' : 'unavailable' };
      const refuse = (why: JoinRefusal) => { close(invite, why === 'expired' ? 'expired' : 'cancelled'); return { refused: why }; };
      if (now() >= invite.expiresAt) return refuse('expired');
      if (!claim.ids) return refuse('unavailable');
      if (!claim.ids.has(invite.from) || isRevoked(accountId, invite.from, claim.start)) return refuse('not_friend');
      const sender = deps.memberOf(invite.from);
      if (!sender || sender.roomId !== invite.roomId) return refuse('unavailable');
      if (deps.memberOf(accountId)) return refuse('busy');
      if (sender.full) return refuse('full');
      drop(invite);
      return { invite };
    },
    /**
     * The join was refused for this login after its read (auth ended, another login took over): the invite ends. R3
     * (R2-03): only the invite's recipient, and only an invite it accepted; anyone else's id changes nothing.
     */
    abandonJoin(accountId: string, inviteId: string) {
      const invite = invites.get(inviteId);
      if (invite && invite.to === accountId && invite.accepted) close(invite, 'cancelled');
    },
    /** After the existing join path ran: the sender learns the outcome only now. */
    joinSettled(invite: Invite, joined: boolean) {
      sendTo(invite.from, { type: 'inviteResult', friendId: invite.to, inviteId: invite.id, outcome: joined ? 'accepted' : 'cancelled' });
    },
    /** Counts only (no account ids). */
    stats: () => ({ presence: sockets.size, logins: scopes.size, invites: invites.size, tracked: watchers.size, windows: windows.size, pendingInvites: pendingOf.size,
      revocations: revoked.size, readsInFlight: inflight.size, friendReads: counters.friendReads, statusFrames: counters.statusFrames }),
    clear() { for (const s of scopes.values()) clearTimeout(s.deferred); sockets.clear(); scopes.clear(); scopesOf.clear(); watchers.clear(); invites.clear(); involved.clear(); pendingOf.clear(); windows.clear(); flushing.clear(); revoked.clear(); },
  };
  return api;
}
export type Presence = ReturnType<typeof createPresence>;

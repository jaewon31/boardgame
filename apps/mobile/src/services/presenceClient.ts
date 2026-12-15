// 9-1 presence connection: one WebSocket per signed-in app to the same game server endpoint (/lobby), separate from
// the room connection (RoomClient is unchanged). It carries only friend statuses and game invites. Every request
// carries the current access token; the server verifies it and decides every status itself. An older server answers
// the first request with INVALID_REQUEST: the feature then stays off for this session (supported = false).
import type { ClientMessage, FriendStatus, GameInviteView, InviteAnswerOutcome, InviteOutcome, ServerMessage } from '@boardgame/shared';

export interface ReceivedInvite extends GameInviteView { /** Local clock time the invite expires (server lifetime, clock offset removed). */ until: number }
export type SentStatus = InviteOutcome | 'sending';
export interface SentInvite { status: SentStatus; at: number; until?: number }
export interface PresenceState {
  /** null = not known yet, true = the server offers presence, false = it does not (older server). */
  supported: boolean | null;
  connected: boolean;
  /** Accepted friends only. Empty while not connected (shown as offline). */
  statuses: Record<string, FriendStatus>;
  invites: ReceivedInvite[];
  /** Latest invite attempt per friend (account id). */
  sent: Record<string, SentInvite>;
  /** R5: received invites whose answer was sent and is not settled yet (the card's buttons wait). */
  answering: string[];
}
export interface PresenceAnswer { inviteId: string; outcome: InviteAnswerOutcome; code?: string }
export interface PresenceTiming { heartbeatMs?: number; heartbeatTimeoutMs?: number; retryMs?: readonly number[] }
export const initialPresence: PresenceState = { supported: null, connected: false, statuses: {}, invites: [], sent: {}, answering: [] };

const RETRY_MS = [1_000, 2_000, 5_000, 10_000, 30_000] as const;
let requestSeq = 0;
const requestId = () => `${Date.now().toString(36)}-${(++requestSeq).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export class PresenceClient {
  state: PresenceState = initialPresence;
  onAnswer?: (answer: PresenceAnswer) => void;
  private socket: WebSocket | undefined;
  private stopped = true;
  private registered = false;
  private attempt = 0;
  private refreshed = false;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private heartbeat: ReturnType<typeof setInterval> | undefined;
  private pingAt: number | null = null;
  private pingId = 0;
  /**
   * Answers sent and not settled. R5 (R4-01): `true` = an error frame arrived after it was sent, so the server may have
   * refused it unprocessed (e.g. an auth check that failed for a moment); the server's next invite list then decides.
   */
  private answering = new Map<string, boolean>();
  /** R5: a list was asked for after an error and has not arrived (one at a time). */
  private checking = false;
  private endpoint: string;
  private token: () => Promise<string>;
  private notify: (state: PresenceState) => void;
  private refresh?: () => Promise<void>;
  private timing: PresenceTiming;
  constructor(endpoint: string, token: () => Promise<string>, notify: (state: PresenceState) => void, refresh?: () => Promise<void>, timing: PresenceTiming = {}) {
    this.endpoint = endpoint; this.token = token; this.notify = notify; this.refresh = refresh; this.timing = timing;
  }

  start() {
    if (!this.stopped || this.state.supported === false) return;
    this.stopped = false;
    this.connect();
  }
  /** Leave (background on native, sign-out, account change). Friends see this account offline. */
  stop() {
    this.stopped = true;
    clearTimeout(this.retryTimer); this.retryTimer = undefined;
    this.drop();
  }
  dispose() { this.stop(); this.onAnswer = undefined; }
  /** Ask the server to read the friend list again (after this app saw the list change). */
  sync() { if (this.registered && this.socket) void this.send(this.socket, { type: 'presence' }); }
  invite(friendId: string): boolean {
    const current = this.state.sent[friendId];
    if (!this.registered || !this.socket || current?.status === 'sending' || (current?.status === 'sent' && (current.until ?? 0) > Date.now())) return false;
    this.update({ sent: { ...this.state.sent, [friendId]: { status: 'sending', at: Date.now() } } });
    void this.send(this.socket, { type: 'gameInvite', friendId, requestId: requestId() });
    return true;
  }
  respond(inviteId: string, accept: boolean): boolean {
    if (!this.registered || !this.socket || this.answering.has(inviteId)) return false;
    this.answering.set(inviteId, false);
    this.update({ answering: [...this.answering.keys()] });
    void this.send(this.socket, { type: 'inviteResponse', inviteId, accept });
    return true;
  }
  /** A received invite that is no longer shown (expired on this device's clock). */
  forget(inviteId: string) { this.update({ invites: this.state.invites.filter(i => i.id !== inviteId) }); }

  private update(patch: Partial<PresenceState>) { this.state = { ...this.state, ...patch }; this.notify(this.state); }
  private settle(inviteId: string) { if (this.answering.delete(inviteId)) this.update({ answering: [...this.answering.keys()] }); }
  private async send(socket: WebSocket, message: ClientMessage) {
    let accessToken: string;
    try { accessToken = await this.token(); } catch { if (socket === this.socket) socket.close(); return; }
    if (socket === this.socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ ...message, accessToken }));
  }
  private connect() {
    clearTimeout(this.retryTimer); this.retryTimer = undefined;
    if (this.stopped) return;
    let socket: WebSocket;
    try {
      if (!/^wss?:\/\//.test(this.endpoint)) throw new Error('Invalid WebSocket URL');
      socket = new WebSocket(this.endpoint);
    } catch { this.retry(); return; }
    this.socket = socket; this.registered = false;
    socket.onopen = () => { if (socket === this.socket) void this.send(socket, { type: 'presence' }); };
    socket.onmessage = event => this.receive(socket, String(event.data));
    socket.onclose = event => this.closed(socket, event.code);
    socket.onerror = () => {};
  }
  private receive(socket: WebSocket, raw: string) {
    if (socket !== this.socket) return;
    let message: ServerMessage;
    try { message = JSON.parse(raw) as ServerMessage; } catch { return; }
    const now = Date.now();
    switch (message.type) {
      case 'friendPresence': {
        if (!this.registered) {
          this.registered = true; this.attempt = 0; this.refreshed = false;
          this.startHeartbeat(socket);
          this.update({ supported: true, connected: true, statuses: message.statuses, invites: [] });
          return;
        }
        // R1: `removed` = no longer authorized (friendship ended or could not be confirmed): show nothing for them.
        const next = message.full ? { ...message.statuses } : { ...this.state.statuses, ...message.statuses };
        for (const id of message.removed ?? []) delete next[id];
        this.update({ statuses: next });
        return;
      }
      case 'gameInvite': {
        const invite: ReceivedInvite = { ...message.invite, until: now + Math.max(0, message.invite.expiresAt - message.invite.serverNow) };
        this.update({ invites: [...this.state.invites.filter(i => i.id !== invite.id), invite] });
        return;
      }
      case 'inviteList': {
        // R4: the server's full list after a gap (auth): a card not in it is gone. Before registration it means nothing
        // (registration starts with no cards and the server sends the list after the state).
        if (!this.registered) return;
        const ids = new Set(message.invites.map(i => i.id));
        // R5 (R4-01): an answer the server may have refused (an error came after it) whose invite is still open on the
        // server was not processed (the server answers synchronously and lists only unanswered invites): it can be answered
        // again. An answer with no error since it was sent is still on its way and stays (no double answer).
        for (const [id, refused] of [...this.answering]) if (!ids.has(id) || refused) this.answering.delete(id);
        this.checking = false;
        const invites = message.invites.map(i => ({ ...i, until: now + Math.max(0, i.expiresAt - i.serverNow) })).filter(i => i.until > now);
        this.update({ invites, answering: [...this.answering.keys()] });
        return;
      }
      case 'inviteClosed':
        this.settle(message.inviteId);
        this.update({ invites: this.state.invites.filter(i => i.id !== message.inviteId) });
        return;
      case 'inviteResult': {
        const until = message.expiresAt !== undefined && message.serverNow !== undefined ? now + Math.max(0, message.expiresAt - message.serverNow) : undefined;
        // `sent`/`duplicate` = an invite is open until `until`; every other outcome ends it.
        const status: SentStatus = message.outcome === 'duplicate' ? 'sent' : message.outcome;
        this.update({ sent: { ...this.state.sent, [message.friendId]: { status, at: now, ...(status === 'sent' ? { until } : {}) } } });
        return;
      }
      case 'inviteAnswer':
        this.settle(message.inviteId);
        this.update({ invites: this.state.invites.filter(i => i.id !== message.inviteId) });
        this.onAnswer?.({ inviteId: message.inviteId, outcome: message.outcome, ...(message.code ? { code: message.code } : {}) });
        return;
      case 'pong': this.pingAt = null; return;
      case 'error':
        // The first answer of an older server (or one without friends): the feature stays off.
        if (!this.registered && message.code === 'INVALID_REQUEST') { this.update({ supported: false }); this.stop(); }
        // R5 (R4-01): a request may have been refused unprocessed (the connection stays). Answers sent so far wait for the
        // server's list, asked for once (a sync request, handled after them); no timer and no retry of the answer itself.
        else if (this.registered && this.answering.size) {
          for (const id of this.answering.keys()) this.answering.set(id, true);
          if (this.checking) this.checking = false; // this error may be the check's own: the next error may ask again
          else { this.checking = true; void this.send(socket, { type: 'presence' }); }
        }
        return;
    }
  }
  private closed(socket: WebSocket, code: number) {
    if (socket !== this.socket) return;
    this.drop();
    if (this.stopped || this.state.supported === false) return;
    // Another login of this account replaced this one: do not take it back.
    if (code === 4003) { this.stopped = true; return; }
    // The server asked to check the login again: one refresh, then the ordinary retry.
    if (code === 4004 && this.refresh && !this.refreshed) {
      this.refreshed = true;
      void this.refresh().then(() => { if (!this.stopped) this.connect(); }, () => { this.stopped = true; });
      return;
    }
    this.retry();
  }
  /** Ends the current socket (if any); friends' statuses and received invites are unknown until registered again. */
  private drop() {
    clearInterval(this.heartbeat); this.heartbeat = undefined; this.pingAt = null;
    const socket = this.socket;
    this.socket = undefined; this.registered = false; this.answering.clear(); this.checking = false;
    if (socket) { socket.onopen = socket.onmessage = socket.onclose = null; try { socket.close(); } catch { /* already closed */ } }
    // Open invites this account sent are not known any more either: their buttons come back once registered.
    this.update({ connected: false, statuses: {}, invites: [], sent: {}, answering: [] });
  }
  private retry() {
    if (this.stopped || this.retryTimer) return;
    const steps = this.timing.retryMs ?? RETRY_MS;
    const delay = steps[Math.min(this.attempt, steps.length - 1)];
    this.attempt++;
    this.retryTimer = setTimeout(() => { this.retryTimer = undefined; this.connect(); }, delay);
  }
  private startHeartbeat(socket: WebSocket) {
    clearInterval(this.heartbeat);
    const every = this.timing.heartbeatMs ?? 20_000, timeout = this.timing.heartbeatTimeoutMs ?? 10_000;
    this.heartbeat = setInterval(() => {
      if (socket !== this.socket) return;
      if (this.pingAt !== null) {
        if (Date.now() - this.pingAt >= timeout) { this.closed(socket, 1006); }
        return;
      }
      this.pingAt = Date.now();
      void this.send(socket, { type: 'ping', id: ++this.pingId });
    }, every);
  }
}

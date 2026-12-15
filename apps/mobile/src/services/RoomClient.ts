import { safeCloseReason, logRecord, validConnectionId, transportFailure, DIAGNOSTIC_SLOW_MS } from '@boardgame/shared';
import type { LogLevel } from '@boardgame/shared';
import { gameTiming } from './gameTiming.ts';
import { debugLog, consoleFor } from './diagnosticsLog.ts';
import type { RoomSettings, ClientMessage, PokerAction, EntryRequest, LobbyRoom, ServerMessage, Card, ChatMessage, ReactionEvent, ReactionId, HandReview } from '@boardgame/shared';
import { CHAT_MAX_LENGTH, REACTION_COOLDOWN_MS } from '@boardgame/shared';
/** UUID v4 for idempotent requests (crypto.randomUUID when available, e.g. web; Math.random fallback otherwise). */
function requestUuid(): string {
  const native = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto?.randomUUID?.();
  if (native) return native;
  const hex = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  return `${hex(8)}-${hex(4)}-4${hex(3)}-${(8 + Math.floor(Math.random() * 4)).toString(16)}${hex(3)}-${hex(12)}`;
}

export interface RoomState {
  checked?: boolean;
  status: 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected' | 'error';
  room: LobbyRoom | null;
  playerId: string | null;
  error: string | null;
  notice?: 'room-closed' | 'membership-ended';
  /** FT-FEAT-011 table chat of the current session (pages merged by seq). */
  chat?: ChatState | null;
  /** Live reactions only (never replayed); expired ones are pruned. */
  reactions?: LiveReaction[];
  /** Rabbit cards for the settled hand on screen, for this viewer only. */
  rabbit?: { handId: string; cards: Card[] } | null;
  /** Hand review details fetched on demand for the current room (by hand id; valid while its revision matches the index). */
  reviewDetails?: Record<string, HandReview>;
  /**
   * FT-BUG-016: hand whose latest detail could not be fetched (failed or timed out; the panel offers a
   * retry and keeps any older cached copy). Cleared only when the index revision has been received.
   */
  reviewFailed?: string | null;
}
/**
 * `messages` is always one gap-free run ending at the newest message held. Older messages from before
 * a gap (e.g. a long disconnect) stay cached but hidden until the pages in between arrive.
 * `hasMore` is false only once seq 1 (the session's first message) is part of that run.
 */
export interface ChatState { session: string; code: string; messages: ChatMessage[]; hasMore: boolean; loading: boolean }
export interface LiveReaction extends ReactionEvent { receivedAt: number }
/** How long a reaction stays on screen (about 2 s plus the throw). */
export const REACTION_SHOW_MS = 2400;
export const emptyState: RoomState = { status: 'idle', room: null, playerId: null, error: null, chat: null, reactions: [], rabbit: null, reviewDetails: {}, reviewFailed: null };
/** Entry requests announce that this client fetches review details on demand (servers that know it send only the index). */
const ENTRY_TYPES = new Set(['create', 'join', 'joinInvite', 'currentRoom', 'resume']);

// Keep networking separate from React so reconnect and cancellation can be tested.
export interface ConnectionTiming { heartbeatMs?: number; heartbeatTimeoutMs?: number; retryMs?: number; retryWindowMs?: number; commandTimeoutMs?: number }
export interface SavedSession { code: string; token: string }
export interface SessionStore { load(): Promise<SavedSession | null>; save(session: SavedSession | null): Promise<void> }
export interface ClientConnectionDiagnostic {
  event: string; clientId: number; generation: number; code?: number; reason?: string;
  failureCategory?: string; serverId?: string; connectionId?: string; pingId?: number; queueWaitMs?: number; tokenWaitMs?: number;
  pongAgeMs?: number; pingQueuedAgeMs?: number; pingSentAgeMs?: number; readyState?: number;
  appState?: 'active' | 'background' | 'inactive' | 'unknown'; timerLagMs?: number;
  stale?: boolean; wasClean?: boolean; request?: string; delayMs?: number; accountRef?: string;
  attempts?: number; suppressed?: number; durationMs?: number; outcome?: string; causes?: number;
}
/**
 * 7-2-3: during one outage (first connection loss until it ends: rejoined, given up, or stopped by a terminal path —
 * cancel, no room, rejection, replacement, dispose) every retry repeats the same lines. Attempts 1-3 and every 10th are
 * logged in full; otherwise a line is logged only the first time its cause appears in the outage, and repeats are
 * counted. A cause is one slot of the fixed taxonomy below (event, normalized reason / failure category / close code
 * class, level), so every cause has its own slot and none can be crowded out. Lines of a stale socket (an earlier
 * generation) never touch the outage: they are logged only on the attempt rule and are not counted.
 * `client_retry_summary` reports the outage once at its end (`suppressed` = current-socket log lines not written, not
 * retries; `causes` = distinct causes seen). With debug logs on, every line is logged and nothing is tracked.
 */
const RETRY_EVENTS = new Set(['client_connect', 'client_open', 'client_server_connection', 'client_socket_error', 'client_close',
  'client_connection_lost', 'client_cleanup', 'client_retry_scheduled', 'client_timeout']);
const RETRY_LOGGED_FIRST = 3, RETRY_LOGGED_EVERY = 10;
/*
 * Outage cause taxonomy (R723-R2-01). Values come from the fixed producers: transportFailure categories, safeCloseReason
 * values, the reasons RoomClient passes, and the close codes the lobby and browsers use. Anything else falls into the
 * list's "other" slot (index = length), so arbitrary codes or peer text cannot add slots. Size: 5 lifecycle + 8 socket
 * error + 15 timeout + 15 connection loss + 11 code classes x 23 close details = 296 causes x 4 levels = 1184 bits
 * (FT-BUG-033 added close code 4004 and its reason "Authentication required"; before: 263 causes, 1052 bits).
 */
const CAUSE_LEVELS = ['debug', 'info', 'warn', 'error'];
const CAUSE_LIFECYCLE = ['client_connect', 'client_open', 'client_server_connection', 'client_cleanup', 'client_retry_scheduled'];
const CAUSE_FAILURES = ['timeout', 'dns', 'tls', 'refused', 'reset', 'closed', 'unknown'];
const CAUSE_REASONS = ['remote_close', 'join_timeout', 'server_retryable_error', 'auth_or_send_failed', 'send_failed', 'socket_not_open',
  'leave_timeout', 'settings_timeout', 'ping_send_timeout', 'pong_timeout', 'retry_requested', 'connection_lost', 'new_attempt', 'reset'];
const CAUSE_CLOSE_REASONS = ['empty', 'redacted', 'Server busy', 'Too many connections', 'Join timeout', 'Too many pending requests',
  'Request failed', 'Rate limit', 'Authentication unavailable', 'Account session expired', 'Left room', 'Account replaced', 'Session replaced',
  'Authentication required'];
const CAUSE_CLOSE_CODES = [1000, 1001, 1005, 1006, 1008, 1011, 1013, 4001, 4003, 4004];
const slot = (list: readonly unknown[], value: unknown) => { const i = list.indexOf(value); return i < 0 ? list.length : i; };
const CLOSE_DETAILS = CAUSE_CLOSE_REASONS.length + 1 + CAUSE_FAILURES.length + 1;
const CAUSE_BASE_ERROR = CAUSE_LIFECYCLE.length, CAUSE_BASE_TIMEOUT = CAUSE_BASE_ERROR + CAUSE_FAILURES.length + 1,
  CAUSE_BASE_LOST = CAUSE_BASE_TIMEOUT + CAUSE_REASONS.length + 1, CAUSE_BASE_CLOSE = CAUSE_BASE_LOST + CAUSE_REASONS.length + 1,
  CAUSE_COUNT = CAUSE_BASE_CLOSE + (CAUSE_CLOSE_CODES.length + 1) * CLOSE_DETAILS;
/** Words of the per-outage cause bitset (fixed: one bit per cause and level). */
export const OUTAGE_CAUSE_WORDS = Math.ceil(CAUSE_COUNT * CAUSE_LEVELS.length / 32);
/** The taxonomy slot of a retry line; total (every input maps into [0, CAUSE_COUNT x levels)). */
export function outageCause(event: string, detail: Partial<ClientConnectionDiagnostic>, level: string): number {
  let cause: number;
  if (event === 'client_socket_error') cause = CAUSE_BASE_ERROR + slot(CAUSE_FAILURES, detail.failureCategory);
  else if (event === 'client_timeout') cause = CAUSE_BASE_TIMEOUT + slot(CAUSE_REASONS, detail.reason);
  else if (event === 'client_connection_lost') cause = CAUSE_BASE_LOST + slot(CAUSE_REASONS, detail.reason);
  else if (event === 'client_close') cause = CAUSE_BASE_CLOSE + slot(CAUSE_CLOSE_CODES, detail.code) * CLOSE_DETAILS
    + (detail.failureCategory === undefined ? slot(CAUSE_CLOSE_REASONS, detail.reason) : CAUSE_CLOSE_REASONS.length + 1 + slot(CAUSE_FAILURES, detail.failureCategory));
  else cause = Math.min(slot(CAUSE_LIFECYCLE, event), CAUSE_LIFECYCLE.length - 1);
  return cause * CAUSE_LEVELS.length + Math.min(slot(CAUSE_LEVELS, level), CAUSE_LEVELS.length - 1);
}
/** Disconnect reasons that end an outage, with the summary outcome; retry-internal reasons (new_attempt, connection_lost) do not. */
const TERMINAL_DISCONNECT: Record<string, string> = { cancel: 'cancelled', no_room: 'no_room', left: 'left', account_replaced: 'account_replaced', session_replaced: 'session_replaced', dispose: 'disposed', auth_required: 'auth_required' };
const OUTAGE_INFO = new Set(['recovered', 'cancelled', 'disposed', 'left', 'no_room']);
const RETRY_WARN = new Set(['client_timeout', 'client_connection_lost', 'client_socket_error', 'client_auth_unavailable', 'client_session_rejected']);
let nextClientId = 0;
export class RoomClient {
  readonly diagnosticId = ++nextClientId;
  private replaced = false;
  private heartbeatDue = 0;
  private appState: 'active' | 'background' | 'inactive' | 'unknown' = 'unknown';
  recordAppState(state: unknown) {
    this.appState = state === 'active' || state === 'background' || state === 'inactive' ? state : 'unknown';
    this.diagnostic('client_app_state', {appState: this.appState, readyState: this.socket?.readyState});
  }
  private contexts = new WeakMap<WebSocket, {generation: number; serverId?: string; connectionId?: string}>();
  /**
   * Debug-level events are guarded at the call site (`if (this.debug)`) so nothing is built when they are off.
   * Fields are fixed: no tokens, room codes, nicknames, cards or payloads.
   */
  private diagnostic(event: string, detail: Partial<ClientConnectionDiagnostic> = {}, level: LogLevel = RETRY_WARN.has(event) ? 'warn' : 'info') {
    try {
      const outage = this.outage;
      if (outage && !this.debug && RETRY_EVENTS.has(event)) {
        const routine = outage.attempts <= RETRY_LOGGED_FIRST || outage.attempts % RETRY_LOGGED_EVERY === 0;
        if (detail.stale) { if (!routine) return; } // an earlier socket: read the attempt rule, change nothing
        else {
          // Normalized fields only (fixed taxonomy slot; never message text).
          const bit = outageCause(event, detail, level), word = bit >>> 5, mask = 1 << (bit & 31);
          const fresh = (outage.seen[word] & mask) === 0;
          if (fresh) { outage.seen[word] |= mask; outage.causes++; }
          if (!routine && !fresh) { outage.suppressed++; return; }
        }
      }
      this.logger(logRecord({event, clientId: this.diagnosticId, generation: this.generation, ...(this.socket ? this.contexts.get(this.socket) : {}), ...detail}, level));
    }
    catch { /* Logging must not affect reconnect or cleanup. */ }
  }
  /** Current outage (fixed size: counters, a start time and the OUTAGE_CAUSE_WORDS cause bitset; cleared when it ends). */
  private outage: { attempts: number; suppressed: number; startedAt: number; causes: number; seen: Uint32Array } | null = null;
  /** Ends the current outage once (later calls do nothing); the state is cleared before the summary is written. */
  private endOutage(outcome: string) {
    // FT-BUG-033 (R2 P1-02): an auth recovery is part of the outage and ends with it, at every end the outage has:
    // recovered (joined), cancelled, disposed (logout, account change, unmount), left, no_room, account or session
    // replaced, auth_required, gave_up, connect_failed and rejected. Nothing else ends it.
    this.endReauth();
    const outage = this.outage;
    if (!outage) return;
    this.outage = null;
    this.diagnostic('client_retry_summary', { attempts: outage.attempts, suppressed: outage.suppressed, durationMs: Date.now() - outage.startedAt, outcome,
      causes: outage.causes }, OUTAGE_INFO.has(outcome) ? 'info' : 'warn');
  }
  private logger: (entry: ClientConnectionDiagnostic) => void;
  private debug: boolean;
  private storage?: SessionStore;
  private disposed = false;
  private commandSequence = 0;
  private currentRoomRequest(): Extract<ClientMessage, {type: 'currentRoom'}> {
    return { type: 'currentRoom', previousCode: this.state.room?.code ?? this.session?.code };
  }
  clearNotice() { this.update({ notice: undefined }); }
  private chatTimes: number[] = [];
  private reactionAt = 0;
  /** `before` cursor of the history page in flight (one at a time), null = none. */
  private historyPending: number | null = null;
  /** Every message of the current chat session held by this client, by seq (FT-BUG-012). */
  private chatCache = new Map<number, ChatMessage>();
  /** FT-FEAT-011 commands: never clear the game error line and never touch game state. */
  private social(command: ClientMessage) {
    if (this.leaving || this.state.status !== 'connected' || this.socket?.readyState !== WebSocket.OPEN) return false;
    void this.send(this.socket, command);
    return true;
  }
  /** Sends one chat message; false = not sent (empty, too long, offline, or more than 2 per second). */
  sendChat(text: string) {
    const value = text.trim();
    if (!value || [...value].length > CHAT_MAX_LENGTH || !this.state.room?.chatSession) return false;
    const now = Date.now();
    this.chatTimes = this.chatTimes.filter(t => now - t < 1000);
    if (this.chatTimes.length >= 2) return false;
    if (!this.social({ type: 'chat', text: value })) return false;
    this.chatTimes.push(now);
    return true;
  }
  /** Loads the page before the oldest message held (one request at a time). */
  loadOlderChat() {
    const chat = this.state.chat;
    if (!chat || !chat.hasMore || this.historyPending !== null) return;
    // The page right below the visible run: fills a reconnect gap page by page, then older history.
    const before = chat.messages[0]?.seq;
    if (before === undefined) return;
    this.historyPending = before;
    this.update({ chat: { ...chat, loading: true } });
    if (!this.social({ type: 'chatHistory', before })) { this.historyPending = null; this.update({ chat: { ...chat, loading: false } }); }
  }
  /** Seconds-free cooldown check for the reaction picker (the server enforces it too). */
  reactionReady(now = Date.now()) { return now - this.reactionAt >= REACTION_COOLDOWN_MS; }
  react(kind: ReactionId, targetId?: string) {
    if (!this.reactionReady() || !this.state.room?.chatSession) return false;
    if (!this.social(targetId ? { type: 'reaction', kind, targetId } : { type: 'reaction', kind })) return false;
    this.reactionAt = Date.now();
    return true;
  }
  /**
   * Review requests of the current connection and room/session, by hand id (one at a time per hand).
   * FT-BUG-016: they are dropped when the connection, room or game session changes; the hand the open
   * panel needs (`reviewWanted`) is then requested once more after the room state has synced.
   */
  private reviewPending = new Map<string, { revision: number; timer: ReturnType<typeof setTimeout>; command: ClientMessage }>();
  /**
   * Review requests sent on the current connection, oldest first. The server handles one socket's messages
   * in order and answers each at once, so a `requestRejected('handReview')` (which names no hand) belongs to
   * the oldest request still unanswered.
   */
  private reviewSent: ClientMessage[] = [];
  private reviewWanted: string | null = null;
  private reviewRoom: string | null = null;
  private reviewSession: string | undefined;
  /** The open panel needs this hand: fetch it unless the cached copy has the index revision already. */
  requestReview(handId: string) {
    this.reviewWanted = handId;
    // A retry does not clear the failure: only the latest revision arriving does.
    this.fetchReview(handId);
  }
  /** The panel closed: nothing is wanted any more (requests in flight may still land in the cache). */
  releaseReview() { this.reviewWanted = null; }
  private fetchReview(handId: string) {
    const entry = this.state.room?.handReviewIndex?.find(e => e.handId === handId);
    if (!entry) return;
    const cached = this.state.reviewDetails?.[handId];
    if (cached && cached.hand.revision === entry.revision) return; // valid cache: no request
    const pending = this.reviewPending.get(handId);
    if (pending && pending.revision === entry.revision) return; // the same request is already in flight
    if (pending) clearTimeout(pending.timer);
    // A lost answer must not leave the panel loading forever: after the command timeout the hand can be fetched again.
    const timer = setTimeout(() => {
      if (this.reviewPending.get(handId)?.timer !== timer) return;
      this.reviewPending.delete(handId);
      this.update({ reviewFailed: handId });
    }, this.timing.commandTimeoutMs);
    const command: ClientMessage = { type: 'handReview', handId, ...(cached ? { knownRevision: cached.hand.revision } : {}) };
    this.reviewPending.set(handId, { revision: entry.revision, timer, command });
    if (!this.social(command)) { clearTimeout(timer); this.reviewPending.delete(handId); }
  }
  /** An answer for `handId` (or, without one, a rejection) arrived: the matching request sent on this connection. */
  private reviewAnswered(handId?: string) {
    if (handId === undefined) return this.reviewSent.shift();
    const index = this.reviewSent.findIndex(c => c.type === 'handReview' && c.handId === handId);
    // Earlier requests without an answer of their own (refused before handling) are skipped.
    return index < 0 ? undefined : this.reviewSent.splice(0, index + 1)[index];
  }
  private dropReviewRequests() {
    for (const p of this.reviewPending.values()) clearTimeout(p.timer);
    this.reviewPending.clear();
  }
  /** Keep cached reviews only for this room and for hands still in its index; invalidate requests of a previous room or session. */
  private reviewsFor(room: LobbyRoom, joined: boolean) {
    const details = this.state.reviewDetails ?? {};
    if (this.reviewRoom !== room.code) {
      this.reviewRoom = room.code; this.reviewSession = room.chatSession; this.reviewWanted = null; this.dropReviewRequests();
      if (Object.keys(details).length || this.state.reviewFailed) this.update({ reviewDetails: {}, reviewFailed: null });
      return;
    }
    const sessionChanged = this.reviewSession !== room.chatSession;
    this.reviewSession = room.chatSession;
    if (joined || sessionChanged) this.dropReviewRequests(); // answers to earlier requests are ignored from now on
    const index = room.handReviewIndex;
    if (index) {
      const kept = Object.fromEntries(Object.entries(details).filter(([id]) => index.some(e => e.handId === id)));
      if (Object.keys(kept).length !== Object.keys(details).length) this.update({ reviewDetails: kept });
    }
    // After a reconnect or a new game session, ask again (once) for what the open panel shows.
    if ((joined || sessionChanged) && this.reviewWanted) this.fetchReview(this.reviewWanted);
  }
  rabbitHunt() { const hand = this.state.room?.holdem; if (hand?.street === 'complete' && hand.board.length < 5) this.social({ type: 'rabbitHunt', handId: hand.id }); }
  showCard(index: 0 | 1) { const hand = this.state.room?.holdem; if (hand?.street === 'complete') this.social({ type: 'showCard', handId: hand.id, index }); }
  /** FT-UI-026 (servers with `cardVisibility`): show or hide one or both of my cards as one event, for the hand on screen. */
  setShownCards(indexes: (0 | 1)[], shown: boolean) {
    const hand = this.state.room?.holdem;
    if (hand?.street === 'complete' && this.state.room?.cardVisibility && indexes.length) this.social({ type: 'setShownCards', handId: hand.id, indexes, shown });
  }
  /**
   * Room snapshot side effects: a new chat session drops the old chat; a new hand drops rabbit cards.
   * The server sends the latest chat page right after `joined` (no extra request); a session that
   * changes while connected is new and empty.
   */
  private socialFor(room: LobbyRoom, joined: boolean) {
    const patch: Partial<RoomState> = {};
    if (this.state.rabbit && this.state.rabbit.handId !== room.holdem?.id) patch.rabbit = null;
    const chat = this.state.chat, session = room.chatSession;
    // A different room or chat session never mixes with the cached chat (isolation).
    const same = !!chat && chat.session === session && chat.code === room.code;
    if (!same) { this.chatCache.clear(); this.historyPending = null; }
    if (!session) { if (chat) patch.chat = null; }
    else if (joined) patch.chat = same ? { ...chat!, loading: true } : { session, code: room.code, messages: [], hasMore: false, loading: true };
    else if (!same) patch.chat = { session, code: room.code, messages: [], hasMore: false, loading: false };
    if (Object.keys(patch).length) this.update(patch);
  }
  private mergeChat(messages: ChatMessage[], session?: string) {
    const chat = this.state.chat;
    if (!chat || (session !== undefined && session !== chat.session)) return;
    for (const m of messages) this.chatCache.set(m.seq, m);
    // Visible run: from the newest cached message down to the first missing seq.
    let newest = 0;
    for (const seq of this.chatCache.keys()) if (seq > newest) newest = seq;
    const run: ChatMessage[] = [];
    for (let seq = newest; seq >= 1 && this.chatCache.has(seq); seq--) run.push(this.chatCache.get(seq)!);
    run.reverse();
    this.update({ chat: { ...chat, messages: run, hasMore: (run[0]?.seq ?? 1) > 1, loading: this.historyPending !== null } });
  }
  private addReaction(reaction: ReactionEvent) {
    const now = Date.now();
    const live = (this.state.reactions ?? []).filter(r => now - r.receivedAt < REACTION_SHOW_MS);
    if (live.some(r => r.id === reaction.id)) return; // duplicate delivery
    this.update({ reactions: [...live, { ...reaction, receivedAt: now }].slice(-30) });
  }
  // Web resume must obtain a fresh, per-player snapshot even if a suspended
  // socket still reports OPEN. Do not reclaim a seat replaced in another tab.
  resynchronize() {
    if(this.disposed || this.replaced || this.leaving || this.state.status==='connecting' || this.state.status==='reconnecting')return;
    if(this.state.status==='connected'&&this.accessToken) {
      if (this.socket?.readyState !== WebSocket.OPEN) { this.checkConnection(); return; }
      this.update({status:'connecting',error:null});
      this.connect(this.currentRoomRequest());
    } else this.refresh(true);
  }
  private leaving = false;
  private leaveTimer: ReturnType<typeof setTimeout> | undefined;
  private settingsPending: { requestId: string; resolve: () => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> } | undefined;
  private finishSettings(error?: string) {
    const pending = this.settingsPending;
    this.settingsPending = undefined;
    if (!pending) return;
    clearTimeout(pending.timer);
    if (error) pending.reject(new Error(error)); else pending.resolve();
  }
  cancel() { this.disconnect('cancel'); this.update({ status: 'error', error: '방 확인을 취소했어요. 참여 상태를 다시 확인해 주세요.' }); }
  refresh(automatic = false) {
    if (this.disposed || (automatic && this.replaced)) return;
    // FT-BUG-033 (R1/R2 P1-02): a retry (or the leave button, which asks for a retry) joins a running auth recovery
    // instead of starting another one. While the login refresh runs, that task reconnects or ends the attempt itself.
    // While the server's answer is awaited, the ordinary manual reconnect below runs but the episode, and with it its
    // single refresh, is kept: a refusal then ends the recovery instead of refreshing again.
    if (this.reauth === 'refreshing' && this.reauthLive()) return;
    if (this.reauth !== 'idle' && !this.reauthLive()) this.endReauth(); // left over from an episode that cannot go on
    // Only an explicit user retry may reclaim a connection replaced elsewhere.
    this.replaced = false;
    if (this.state.status === 'idle' || this.state.status === 'disconnected' || this.state.status === 'error') {
      this.retryUntil = 0;
      this.update({ status: 'connecting', error: null });
      if (this.accessToken) this.connect(this.currentRoomRequest());
      else if (this.session) this.connect({ type: 'resume', ...this.session });
      else this.update({ status: 'idle' });
    } else this.checkConnection();
  }
  accessToken?: ()=>Promise<string>;
  /**
   * FT-BUG-033: refresh this account's login once (resolves only for a valid session of the same account). Set by
   * useRoom on top of Supabase's own single-flight refresh; RoomClient keeps no tokens of its own.
   */
  refreshAccessToken?: ()=>Promise<void>;
  /**
   * One login refresh per auth recovery episode (4004 / AUTH_REQUIRED). The episode runs from the refusal through the
   * refresh ('refreshing'), the new socket, the currentRoom request and the server's check ('rejoining') until the
   * outage ends (endOutage): joined, failure, cancel, dispose, replacement, no room, left or giving up. A refresh that
   * finished does not end it. Retries inside it reuse it; only a new refusal after it ended may refresh again.
   */
  private reauth: 'idle' | 'refreshing' | 'rejoining' = 'idle';
  private reauthEpisode = 0;
  /** Connection generation of the running login refresh; the refresh is live only while that generation is current. */
  private reauthGeneration = -1;
  /** The recovery episode can still go on (not cancelled, disposed or replaced since; refresh tied to its generation). */
  private reauthLive() {
    if (this.disposed || this.replaced) return false;
    return this.reauth === 'rejoining' || (this.reauth === 'refreshing' && this.reauthGeneration === this.generation);
  }
  /** End the recovery episode: a late answer of its refresh is ignored and a later refusal is a new episode. */
  private endReauth() {
    if (this.reauth === 'idle') return;
    this.reauth = 'idle'; this.reauthEpisode++; this.reauthGeneration = -1;
  }
  private sendQueue:Promise<void>=Promise.resolve();
  private send(socket:WebSocket,command:ClientMessage):Promise<void> {
    const generation = this.generation, queuedAt = Date.now();
    const transmit = (accessToken?: string, tokenWaitMs = 0, queueWaitMs = 0) => {
      if (generation !== this.generation || socket.readyState !== WebSocket.OPEN) return;
      if (command.type === 'ping') this.pingSentAt = Date.now();
      const payload = ENTRY_TYPES.has(command.type) ? { ...command, reviewIndex: true } : command;
      socket.send(JSON.stringify(accessToken === undefined ? payload : {...payload, accessToken}));
      if (command.type === 'handReview') this.reviewSent.push(command);
      // Normal sends are debug; a send that waited for the token or the queue for a long time is logged anyway.
      const slow = (tokenWaitMs ?? 0) + (queueWaitMs ?? 0) >= DIAGNOSTIC_SLOW_MS;
      if (this.debug || slow) {
        if (command.type === 'ping') this.diagnostic('client_ping_sent', {pingId: command.id, tokenWaitMs, queueWaitMs}, slow ? 'warn' : 'debug');
        else this.diagnostic('client_request_sent', {request: command.type, tokenWaitMs, queueWaitMs}, slow ? 'warn' : 'debug');
      }
    };
    if (!this.accessToken) { transmit(); return Promise.resolve(); }
    this.sendQueue = this.sendQueue.then(async () => {
      if (generation !== this.generation) return;
      const started = Date.now();
      if (this.debug) this.diagnostic('client_token_wait_started', {request: command.type, pingId: command.type === 'ping' ? command.id : undefined, queueWaitMs: started - queuedAt}, 'debug');
      const accessToken = await this.accessToken!();
      transmit(accessToken, Date.now() - started, started - queuedAt);
    }).catch(() => {
      if (generation === this.generation) {
        this.diagnostic('client_auth_unavailable'); this.connectionLost('auth_or_send_failed');
        this.update({error:'로그인 연결을 확인하지 못했어요. 연결 복구 후 다시 확인합니다.'});
      }
    });
    return this.sendQueue;
  }
  private writes: Promise<void> = Promise.resolve();
  private heartbeat: ReturnType<typeof setInterval> | undefined;
  private lastPong = 0;
  private closeObservedAt: number | null = null;
  private pendingPing: number | null = null;
  private pingQueuedAt: number | null = null;
  private pingSentAt: number | null = null;
  private pingSequence = 0;
  private timing: Required<ConnectionTiming>;
  private socket: WebSocket | null = null;
  private generation = 0;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private timeout: ReturnType<typeof setTimeout> | undefined;
  private session: { code: string; token: string } | null = null;
  private retryUntil = 0;
  private state: RoomState = emptyState;
  private endpoint: string;
  private notify: (state: RoomState) => void;

  constructor(endpoint: string, notify: (state: RoomState) => void, timing: ConnectionTiming = {}, storage?: SessionStore,
    logger: (entry: ClientConnectionDiagnostic) => void = entry => consoleFor((entry as { level?: unknown }).level)(JSON.stringify(entry)), debug = debugLog) {
    this.logger = logger;
    this.debug = debug;
    this.storage = storage;
    this.timing = { heartbeatMs: timing.heartbeatMs ?? 5000, heartbeatTimeoutMs: timing.heartbeatTimeoutMs ?? 15000, retryMs: timing.retryMs ?? 1000, retryWindowMs: timing.retryWindowMs ?? 300_000, commandTimeoutMs: timing.commandTimeoutMs ?? 8000 };
    this.endpoint = endpoint;
    this.notify = notify;
  }

  private remember(session: SavedSession | null) {
    this.session = session;
    if (!this.storage) return;
    const generation = this.generation;
    this.writes = this.writes.then(() => this.storage!.save(session)).catch(() => {
      if (generation === this.generation) this.update({ error: '기기에 재접속 정보를 저장하지 못했어요. 서버에서 참여 상태를 다시 확인할 수 있어요.' });
    });
  }
  async restore() {
    if (this.disposed || this.state.status !== 'idle') return;
    if (this.accessToken) { this.refresh(); return; }
    if (!this.storage) return;
    this.update({ status: 'connecting' });
    const generation = this.generation;
    try {
      const saved = await this.storage.load();
      if (generation !== this.generation) return;
      if (!saved) { this.update({ status: 'idle' }); return; }
      this.session = saved;
      this.connect({ type: 'resume', ...saved });
    } catch {
      if (generation === this.generation) this.update({ status:'error', error:'저장된 자리를 복구하지 못했어요. 초대 코드로 입장해 주세요.' });
    }
  }
  private update(patch: Partial<RoomState>) {
    if (this.disposed) return;
    this.state = { ...this.state, ...patch };
    this.notify(this.state);
  }
  private disconnect(reason = 'reset') {
    // A terminal disconnect ends the outage before its cleanup line, so that line and the summary are written in full.
    const terminal = TERMINAL_DISCONNECT[reason];
    if (terminal) this.endOutage(terminal);
    if (this.socket) this.diagnostic('client_cleanup', {reason});
    this.generation++;
    this.dropReviewRequests(); // a lost connection takes its unanswered review requests with it
    this.reviewSent = [];
    this.sendQueue = Promise.resolve();
    this.leaving = false;
    clearTimeout(this.leaveTimer);
    this.finishSettings('연결이 끊겨 설정 저장을 확인하지 못했어요. 다시 연결한 뒤 확인해 주세요.');
    clearInterval(this.heartbeat);
    this.pendingPing = null;
    this.closeObservedAt = null;
    this.pingQueuedAt = null; this.pingSentAt = null;
    clearTimeout(this.retryTimer);
    clearTimeout(this.timeout);
    const socket = this.socket;
    this.socket = null;
    socket?.close();
  }

  enter(request: EntryRequest) {
    if (this.disposed || (this.state.status !== 'idle' && !(!this.state.room && (this.state.status === 'disconnected' || this.state.status === 'error')))) return;
    this.remember(null);
    this.retryUntil = 0;
    this.update({ ...emptyState, notice: undefined, status: 'connecting' });
    this.connect(this.accessToken ? this.currentRoomRequest() : request, this.accessToken ? request : undefined);
  }

  private gameCommand(command: ClientMessage) {
    if (this.leaving || this.state.status !== 'connected' || this.socket?.readyState !== WebSocket.OPEN) return;
    this.update({ error: null });
    this.send(this.socket,command);
  }
  updateSettings(settings: RoomSettings, expectedRevision = this.state.room?.settingsRevision): Promise<void> {
    if (expectedRevision === undefined) return Promise.reject(new Error('설정 버전을 확인하지 못했어요. 앱과 서버를 업데이트한 뒤 다시 연결해 주세요.'));
    if (this.settingsPending) return Promise.reject(new Error('설정을 저장하고 있어요.'));
    if (this.leaving || this.state.status !== 'connected' || this.socket?.readyState !== WebSocket.OPEN) return Promise.reject(new Error('서버 연결 후 다시 시도해 주세요.'));
    return new Promise((resolve, reject) => {
      const requestId = `${this.generation}:${++this.commandSequence}`;
      this.settingsPending = { requestId, resolve, reject, timer: setTimeout(() => { this.finishSettings('저장 응답을 확인하지 못했어요. 다시 연결하여 최신 설정을 확인합니다.'); this.connectionLost('settings_timeout'); }, this.timing.commandTimeoutMs) };
      this.gameCommand({ type: 'updateSettings', settings, expectedRevision, requestId });
    });
  }
  startHand() { this.gameCommand({ type: 'startHand', previousHandId: this.state.room?.holdem?.id ?? null, expectedSettingsRevision: this.state.room?.settingsRevision }); }
  revealRiver(handId: string) { this.gameCommand({ type: 'revealRiver', handId }); }
  resetChips() { const hand = this.state.room?.holdem; if (hand) this.gameCommand({ type: 'resetChips', handId: hand.id }); }
  // Seat selection: the server assigns seats; these only send the request/decision.
  /** `extraChips`: buy-in above the chips already held, granted by the server only together with the seat. */
  requestSeat(seat: number, extraChips?: number) { this.gameCommand(extraChips ? { type: 'requestSeat', seat, extraChips, clientRequestId: requestUuid() } : { type: 'requestSeat', seat }); }
  cancelSeatRequest() { this.gameCommand({ type: 'cancelSeatRequest' }); }
  resolveSeatRequest(requestId: string, approve: boolean) { this.gameCommand({ type: 'resolveSeatRequest', requestId, approve }); }
  /** Stand up (spectate). The server releases the seat after the current hand and keeps the chips. */
  standUp() { this.gameCommand({ type: 'standUp' }); }
  /** 7-3 (servers with `hostTransfer`): hand the host role to another connected, seated player. The server decides. */
  transferHost(playerId: string) { this.gameCommand({ type: 'transferHost', playerId }); }
  // Rebuy: the amount is only a request; the server grants chips after the host's approval.
  /** One id per tap: if the same message is delivered twice the server grants or queues it once. */
  requestRebuy(amount: number) { this.gameCommand({ type: 'requestRebuy', amount, clientRequestId: requestUuid() }); }
  cancelRebuyRequest() { this.gameCommand({ type: 'cancelRebuyRequest' }); }
  resolveRebuyRequest(requestId: string, approve: boolean) { this.gameCommand({ type: 'resolveRebuyRequest', requestId, approve }); }
  /** Reserve FOLD / unconditional CALL for the hand on screen (null cancels); the server runs it on this player's turn. */
  preAction(action: 'fold' | 'check' | 'callAny' | null) { const hand = this.state.room?.holdem; if (hand && hand.street !== 'complete') this.gameCommand({ type: 'preAction', handId: hand.id, street: hand.street, requestId: requestUuid(), action }); }
  act(action: PokerAction, amount?: number) {
    const hand = this.state.room?.holdem;
    if (hand) this.gameCommand({ type: 'act', handId: hand.id, revision: hand.revision, action, amount });
  }

  // Native sockets can stay OPEN after an emulator snapshot or a network black hole.
  // Require an application-level response, not just the transport's readyState.
  checkConnection() {
    if (this.state.status === 'disconnected' && (this.session || this.accessToken)) { this.retryUntil = 0; this.connectionLost(); return; }
    if (this.state.status !== 'connected') return;
    if (this.socket && this.socket.readyState !== WebSocket.OPEN) {
      // CLOSING/CLOSED can precede delivery of onclose. Preserve this generation
      // so replacement codes stop retries instead of reclaiming another tab's seat.
      this.closeObservedAt ??= Date.now();
      if (Date.now() - this.closeObservedAt >= this.timing.heartbeatTimeoutMs) this.connectionLost('socket_not_open');
      return;
    }
    this.closeObservedAt = null;
    if (!this.socket) { this.connectionLost('socket_not_open'); return; }
    // A delayed/paused JS timer is not evidence of a failed probe. Give a new
    // probe its own budget; also bound a probe stuck waiting for auth/sendQueue.
    if (this.pendingPing !== null) {
      const since = this.pingSentAt ?? this.pingQueuedAt!;
      if (Date.now() - since >= this.timing.heartbeatTimeoutMs) {
        const reason = this.pingSentAt === null ? 'ping_send_timeout' : 'pong_timeout';
        this.diagnostic('client_timeout', {reason}); this.connectionLost(reason);
      }
      return;
    }
    this.pendingPing = ++this.pingSequence;
    this.pingQueuedAt = Date.now(); this.pingSentAt = null;
    if (this.debug) this.diagnostic('client_ping_queued', {pingId: this.pendingPing}, 'debug');
    try { this.send(this.socket,{ type: 'ping', id: this.pendingPing }); }
    catch { this.connectionLost('send_failed'); }
  }

  private connect(request: EntryRequest | Extract<ClientMessage, {type: 'currentRoom'}> | { type: 'resume'; code: string; token: string }, entry?: EntryRequest) {
    this.disconnect('new_attempt');
    const generation = this.generation;
    let socket: WebSocket;
    try {
      if (!/^wss?:\/\//.test(this.endpoint)) throw new Error('Invalid WebSocket URL');
      socket = new WebSocket(this.endpoint);
    } catch {
      this.endOutage('connect_failed');
      this.remember(null);
      this.update({ status: 'error', error: '서버 주소가 올바르지 않아요. 실행 설정을 확인해 주세요.' });
      return;
    }
    this.socket = socket;
    const context = {generation, serverId: undefined as string | undefined, connectionId: undefined as string | undefined};
    this.contexts.set(socket, context);
    this.diagnostic('client_connect', {request: request.type});
    let joined = false;
    this.timeout = setTimeout(() => {
      if (generation !== this.generation) return;
      this.diagnostic('client_timeout', {reason: 'join_timeout'});
      // Invalidate callbacks even if the transport never delivers a close event.
      this.connectionLost('join_timeout');
    }, 8_000);
    socket.onopen = () => {
      if (generation === this.generation) { this.diagnostic('client_open'); this.send(socket,request); }
    };
    socket.onmessage = event => {
      if (generation !== this.generation) return;
      const receivedAt = gameTiming.enabled ? gameTiming.now() : 0;
      let message: ServerMessage;
      try { message = JSON.parse(String(event.data)); } catch { return; }
      const parsedAt = gameTiming.enabled ? gameTiming.now() : 0;
      if (message.type === 'connection') {
        if (validConnectionId(message.serverId) && validConnectionId(message.connectionId)) {
          context.serverId = message.serverId; context.connectionId = message.connectionId;
          this.diagnostic('client_server_connection');
        }
        return;
      }
      if (message.type === 'noRoom' && !joined) {
        const notice = message.reason ?? (this.state.room || this.session ? 'membership-ended' : undefined);
        this.remember(null);
        if (entry) { const next = entry; entry = undefined; this.send(socket, next); }
        else { this.disconnect('no_room'); this.update({ ...emptyState, checked:true, notice }); }
      } else if (message.type === 'left') {
        this.disconnect('left'); this.remember(null); this.retryUntil = 0; this.update({ ...emptyState, checked:true, notice: undefined });
      } else if (message.type === 'settingsUpdated' && joined) {
        const pending = this.settingsPending;
        if (!pending || (message.requestId !== pending.requestId)) return;
        if (this.state.room && (message.settingsRevision ?? 0) >= (this.state.room.settingsRevision ?? 0)) this.update({ room: { ...this.state.room, settings: message.settings, settingsRevision: message.settingsRevision } });
        this.finishSettings();
      } else if (message.type === 'pong' && joined) {
        if (message.id === this.pendingPing) {
          const pingSentAgeMs = this.pingSentAt === null ? undefined : Date.now() - this.pingSentAt;
          if (this.debug || (pingSentAgeMs ?? 0) >= DIAGNOSTIC_SLOW_MS) this.diagnostic('client_pong', {pingId: message.id, pingSentAgeMs}, (pingSentAgeMs ?? 0) >= DIAGNOSTIC_SLOW_MS ? 'warn' : 'debug');
          this.lastPong = Date.now(); this.pendingPing = null; this.pingQueuedAt = null; this.pingSentAt = null;
        }
      } else if (message.type === 'joined') {
        this.diagnostic('client_joined');
        this.endOutage('recovered'); // also ends an auth recovery: the server verified this login
        if (gameTiming.enabled) gameTiming.roomReceived('joined', message.room.holdem, receivedAt, String(event.data).length, parsedAt - receivedAt);
        clearTimeout(this.timeout);
        joined = true;
        this.lastPong = Date.now();
        clearInterval(this.heartbeat);
        this.heartbeatDue = performance.now() + this.timing.heartbeatMs;
        this.heartbeat = setInterval(() => {
          const now = performance.now();
          const timerLagMs = Math.max(0, Math.round(now - this.heartbeatDue));
          this.heartbeatDue = now + this.timing.heartbeatMs;
          // A late timer (background, throttled tab, busy device) is logged; an on-time tick is debug.
          if (this.debug || timerLagMs >= DIAGNOSTIC_SLOW_MS) this.diagnostic('client_heartbeat_tick', {timerLagMs, appState: this.appState, readyState: this.socket?.readyState}, timerLagMs >= DIAGNOSTIC_SLOW_MS ? 'warn' : 'debug');
          this.checkConnection();
        }, this.timing.heartbeatMs);
        this.retryUntil = 0;
        this.remember({ code: message.room.code, token: message.token });
        this.update({ status: 'connected', checked:true, room: message.room, playerId: message.playerId, error: null, notice: undefined, reactions: [] });
        this.historyPending = null;
        this.reviewsFor(message.room, true); // requests of the previous connection are dropped and retried here
        this.socialFor(message.room, true);
      } else if (message.type === 'room' && joined) {
        if ((message.room.settingsRevision ?? 0) < (this.state.room?.settingsRevision ?? 0)) return;
        if (gameTiming.enabled) gameTiming.roomReceived('room', message.room.holdem, receivedAt, String(event.data).length, parsedAt - receivedAt);
        this.update({ room: message.room });
        this.reviewsFor(message.room, false);
        this.socialFor(message.room, false);
      } else if (message.type === 'handReview' && joined) {
        const id = message.review.hand.id, pending = this.reviewPending.get(id);
        this.reviewAnswered(id);
        // Only an answer to a request of this connection/room/session counts; anything else is late.
        if (!pending) return;
        const revision = message.review.hand.revision;
        // An answer to an earlier request for an older revision does not settle the newer one in flight.
        const settles = revision >= pending.revision;
        if (settles) { clearTimeout(pending.timer); this.reviewPending.delete(id); }
        const cached = this.state.reviewDetails?.[id], entry = this.state.room?.handReviewIndex?.find(e => e.handId === id);
        // Never replace a newer copy, and never keep a hand this room no longer lists.
        if (entry && (!cached || revision >= cached.hand.revision)) {
          const latest = revision >= entry.revision;
          this.update({ reviewDetails: { ...this.state.reviewDetails, [id]: message.review }, ...(latest && this.state.reviewFailed === id ? { reviewFailed: null } : {}) });
        }
        if (!settles) return;
        // The index moved on while this answer was travelling: fetch the newer revision once.
        if (this.reviewWanted === id) this.fetchReview(id);
      } else if (message.type === 'handReviewNotModified' && joined) {
        const pending = this.reviewPending.get(message.handId);
        this.reviewAnswered(message.handId);
        if (pending) {
          clearTimeout(pending.timer); this.reviewPending.delete(message.handId);
          // The cached copy is the server's current one: the hand is up to date again.
          const cached = this.state.reviewDetails?.[message.handId], entry = this.state.room?.handReviewIndex?.find(e => e.handId === message.handId);
          if (cached && entry && cached.hand.revision >= entry.revision && this.state.reviewFailed === message.handId) this.update({ reviewFailed: null });
        }
      } else if (message.type === 'chat' && joined) {
        this.mergeChat([message.message]);
      } else if (message.type === 'chatPage' && joined) {
        if (message.before !== undefined && message.before === this.historyPending) this.historyPending = null;
        this.mergeChat(message.messages, message.session);
      } else if (message.type === 'reaction' && joined) {
        this.addReaction(message.reaction);
      } else if (message.type === 'rabbit' && joined) {
        if (this.state.room?.holdem?.id === message.handId) this.update({ rabbit: { handId: message.handId, cards: message.cards } });
      } else if (message.type === 'requestRejected' && joined) {
        if (message.request === 'handReview') {
          // FT-BUG-016: the rejection ends only the request it answers. It marks a failure only for the hand the
          // panel shows, and only while that hand's cached copy is not the index revision.
          const command = this.reviewAnswered(), id = command?.type === 'handReview' ? command.handId : undefined;
          const pending = id === undefined ? undefined : this.reviewPending.get(id);
          if (id !== undefined && pending && pending.command === command) {
            clearTimeout(pending.timer); this.reviewPending.delete(id);
            const cached = this.state.reviewDetails?.[id], entry = this.state.room?.handReviewIndex?.find(e => e.handId === id);
            if (id === this.reviewWanted && !(cached && entry && cached.hand.revision >= entry.revision)) this.update({ reviewFailed: id });
          }
        }
        if (message.request === 'chatHistory') { this.historyPending = null; if (this.state.chat) this.update({ chat: { ...this.state.chat, loading: false } }); }
        this.diagnostic('client_request_rejected', { request: message.request, reason: message.reason });
      } else if (message.type === 'error') {
        if (message.requestId && message.requestId !== this.settingsPending?.requestId) return;
        this.finishSettings(message.message);
        // FT-BUG-033: the server refused this login. Stop using the socket, refresh the login once, come back via currentRoom.
        if (message.code === 'AUTH_REQUIRED' && this.canReauthenticate()) { this.reauthenticate(); return; }
        if (message.recoverable && joined) { this.leaving = false; clearTimeout(this.leaveTimer); this.update({ error: message.message }); return; }
        if (message.code === 'ALREADY_JOINED' && this.accessToken) { this.connect(this.currentRoomRequest()); return; }
        if ((this.session || this.accessToken) && (message.code === 'AUTH_UNAVAILABLE' || message.code === 'RATE_LIMITED' || message.code === 'SERVER_FULL')) { this.connectionLost('server_retryable_error'); return; }
        this.endOutage(message.code === 'AUTH_REQUIRED' ? 'auth_required' : message.code === 'SESSION_EXPIRED' ? 'session_expired' : 'rejected');
        this.disconnect();
        if (message.code === 'AUTH_REQUIRED' || message.code === 'SESSION_EXPIRED') {
          if (message.code === 'AUTH_REQUIRED') this.replaced = true;
          this.diagnostic('client_session_rejected', {reason: message.code});
          this.remember(null);
          this.update({ ...emptyState, status: 'error', error: message.message });
        } else this.update({ status: 'error', error: message.message });
      }
    };
    socket.onerror = event => { this.diagnostic('client_socket_error', {...context, stale: generation !== this.generation, failureCategory: transportFailure((event as unknown as {message?:unknown}).message)}); /* onclose/timeout handles recovery. */ };
    socket.onclose = event => {
      this.diagnostic('client_close', {...context, code: event.code, reason: safeCloseReason(event.reason), failureCategory: event.code === 1006 ? transportFailure(event.reason) : undefined, wasClean: event.wasClean, stale: generation !== this.generation});
      if (generation !== this.generation) return;
      clearTimeout(this.timeout);
      if(event.code===4003){this.replaced=true;this.disconnect('account_replaced');this.remember(null);this.update({...emptyState,status:'error',error:'다른 기기에서 로그인하여 접속이 종료됐어요.'});return;}
      // FT-BUG-033: 4004 = check the login again (never shown as another device's login).
      if (event.code === 4004 && this.canReauthenticate()) { this.reauthenticate(); return; }
      if (event.code === 4004 && this.accessToken && this.refreshAccessToken) { this.authEnded(); return; }
      if (event.code === 4001) {
        this.replaced = true;
        this.disconnect('session_replaced');
        this.remember(null);
        this.update({ ...emptyState, status: 'error', error: '다른 연결에서 같은 자리에 접속했어요.' });
        return;
      }
      this.connectionLost('remote_close');
    };
  }

  private canReauthenticate() {
    return !!this.accessToken && !!this.refreshAccessToken && this.reauth === 'idle';
  }
  /**
   * FT-BUG-033 (4004 / AUTH_REQUIRED): the server stopped this socket's access and holds the seat (3 minutes). Refresh
   * the login once and ask for the room again; the server, not the refresh, decides whether access is back.
   * Nothing that failed is re-sent. Cancel, dispose (account change, logout, unmount) or replacement abort it.
   */
  private reauthenticate() {
    if (this.disposed || this.replaced || (this.reauth === 'refreshing' && this.reauthLive())) return; // single-flight
    if (!this.canReauthenticate()) { this.authEnded(); return; } // this episode already used its refresh
    this.reauth = 'refreshing';
    if (this.outage) this.outage.attempts++;
    else this.outage = { attempts: 1, suppressed: 0, startedAt: Date.now(), causes: 0, seen: new Uint32Array(OUTAGE_CAUSE_WORDS) };
    this.diagnostic('client_reauth_started', {}, 'warn');
    this.disconnect('reauth');
    const generation = this.generation, episode = ++this.reauthEpisode; // a late answer of an abandoned task never counts
    this.reauthGeneration = generation;
    this.update({ status: 'reconnecting', error: '연결이 끊어졌어요. 다시 연결하고 있어요.' });
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      if (episode !== this.reauthEpisode) return; // the episode ended meanwhile (cancel, dispose, replacement, ...)
      this.reauthGeneration = -1;
      if (generation !== this.generation || this.disposed || this.replaced) { this.endReauth(); return; }
      clearTimeout(this.retryTimer);
      if (!ok) { this.authEnded(); return; }
      this.reauth = 'rejoining'; // the refresh is spent; the episode goes on until the server answers
      this.connect(this.currentRoomRequest());
    };
    // A refresh that never answers counts as failed (the server keeps holding the seat; the user can retry).
    this.retryTimer = setTimeout(() => finish(false), this.timing.heartbeatTimeoutMs);
    this.refreshAccessToken!().then(() => finish(true), () => finish(false));
  }
  /** The login could not be confirmed again: stop automatic recovery; an explicit retry (refresh) may try once more. */
  private authEnded(message = '로그인이 만료됐어요. 다시 로그인해 주세요.') {
    this.endOutage('auth_required');
    this.disconnect('auth_required');
    this.replaced = true;
    this.diagnostic('client_session_rejected', {reason: 'AUTH_REQUIRED'});
    this.remember(null);
    this.update({ ...emptyState, status: 'error', error: message });
  }

  private connectionLost(reason = 'retry_requested') {
    if (this.outage) this.outage.attempts++;
    else this.outage = { attempts: 1, suppressed: 0, startedAt: Date.now(), causes: 0, seen: new Uint32Array(OUTAGE_CAUSE_WORDS) };
    this.diagnostic('client_connection_lost', {
      reason, readyState: this.socket?.readyState, pongAgeMs: Date.now() - this.lastPong,
      pingId: this.pendingPing ?? undefined,
      pingQueuedAgeMs: this.pingQueuedAt === null ? undefined : Date.now() - this.pingQueuedAt,
      pingSentAgeMs: this.pingSentAt === null ? undefined : Date.now() - this.pingSentAt,
    });
    this.disconnect('connection_lost');
    if (!this.session && !this.accessToken) {
      this.endOutage('gave_up');
      this.update({ status: 'error', error: '서버에 연결하지 못했어요. 인터넷 연결을 확인하고 잠시 후 다시 시도해 주세요.' });
      return;
    }
    if (!this.retryUntil) this.retryUntil = Date.now() + this.timing.retryWindowMs;
    if (Date.now() >= this.retryUntil) {
      this.endOutage('gave_up');
      this.update({ status: 'disconnected', error: '연결을 복구하지 못했어요. 연결 재시도를 눌러 주세요.' });
      return;
    }
    this.update({ status: 'reconnecting', error: '연결이 끊어졌어요. 다시 연결하고 있어요.' });
    clearTimeout(this.retryTimer);
    this.diagnostic('client_retry_scheduled', {delayMs: this.timing.retryMs});
    this.retryTimer = setTimeout(() => {
      if (this.accessToken) this.connect(this.currentRoomRequest());
      else if (this.session) this.connect({ type: 'resume', ...this.session });
    }, this.timing.retryMs);
  }

  leave() {
    if (this.leaving) return;
    if (!this.state.room) { this.cancel(); return; }
    const socket = this.socket;
    if (this.state.status !== 'connected' || socket?.readyState !== WebSocket.OPEN) {
      this.update({ error: '서버에 연결한 뒤 방 나가기를 다시 눌러 주세요. 참여 상태는 유지됩니다.' });
      this.refresh();
      return;
    }
    this.leaving = true;
    this.update({ error: null });
    this.leaveTimer = setTimeout(() => { this.connectionLost('leave_timeout'); }, 8000);
    void this.send(socket, { type: 'leave' });
  }
  dispose() {
    this.disposed = true;
    this.disconnect('dispose');
    this.session = null;
  }
}

import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import type { AccountResult } from './FriendStatsStore.ts';
import { saveReview, reviewFor } from './holdem/review.ts';
import type { SavedReview } from './holdem/review.ts';
import { DEFAULT_SETTINGS, exactNetChips, netChipsWire, validRoomSettings, safeCloseReason, logRecord, redactSecrets, stackFrames, DIAGNOSTIC_SLOW_MS, DEFAULT_MAX_PLAYERS, MAX_ROOM_MEMBERS, validMaxPlayers } from '@boardgame/shared';
import type { RoomSettings, DailyResult, Card, ChatMessage, LogLevel } from '@boardgame/shared';
import { CHAT_MAX_LENGTH, CHAT_PAGE_SIZE, EMOTE_IDS, REACTION_COOLDOWN_MS, THROW_IDS } from '@boardgame/shared';
import { clientIp } from './network.ts';
import { allowedOrigin } from './origins.ts';
import type { StateStore } from './stateStore.ts';
import { HandIntegrityError, HoldemHand } from './holdem/hand.ts';
import { createGameTiming, elapsed, handRef, type GameTimingSink } from './gameTiming.ts';
import { createHash, createHmac, randomBytes, randomInt, randomUUID } from 'node:crypto';
import type { Server, IncomingMessage } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import type { ClientMessage, ErrorCode, GameId, LobbyRoom, RebuyNotice, SeatNotice, SeatRestoreNotice, ServerMessage } from '@boardgame/shared';
import { prunePreActions, reservationFor, reserveRefusal, restorePreActions, runPreActions, type PreAction } from './preActions.ts';
import { applyPendingRebuys, cancelRebuyRequest, checkRebuy, dropMemberRebuys, dropOrphanRebuys, grantHostRebuy, rebuyRequestView, requestRebuy, resolveRebuyRequest, restoreRebuys, revalidateRebuys, type RebuyGrant, type RebuyRequest } from './rebuy.ts';
import { MAX_TABLE_CHIPS, rebuyLimit } from '@boardgame/shared';
import { chipGrantRefusal, roomChips } from './chips.ts';
import { createSeatEvents, type SeatEventSink } from './seatEvents.ts';
import { AuthUnavailableError, isAuthRejection, type AuthResult } from './accountSession.ts';
import { createPresence, type JoinRefusal, type MemberInfo } from './presence.ts';
import { SEAT_COUNT, cancelSeatRequest, dropMemberRequests, freeSeat, releaseSeat, requestSeat, resolveSeatRequest, restoreSeats, seatRequestView, seatedMembers, standUp, takeSeat, type SeatRequest } from './seating.ts';

interface Member {
  accountId?: string;
  loginId?: string;
  id: string;
  nickname: string;
  token: string;
  /** Chip balance. Owned by the member, not the seat, so it survives seat changes (future stand-up/rebuy). */
  stack: number;
  /** Fixed table seat 0..SEAT_COUNT-1; null = in the room but not seated (not dealt in). */
  seat: number | null;
  /** Held a seat in this room before; a later request is a re-seat ('resit'). */
  seatedBefore?: boolean;
  /** Last seat decision for this member only (rejection survives refresh). */
  seatNotice?: SeatNotice;
  /** Disconnected: the seat is held for this account until this server time (seatHoldMs, 3 min). */
  seatHeldUntil?: number;
  /** Seat is released when the current hand ends: stood up, or the hold expired mid-hand. */
  standPending?: 'voluntary' | 'expired';
  seatHold?: ReturnType<typeof setTimeout>;
  /** Approved rebuy chips held until this member's current hand settles (rebuy.ts). */
  pendingRebuy?: number;
  /**
   * Chips handed to this member in this room since the last chip reset: the first buy-in plus every
   * applied rebuy. Net result = settled stack − paidIn. Undefined = unknown (restored from a checkpoint
   * written before this field existed); never guessed.
   */
  paidIn?: number;
  rebuyNotice?: RebuyNotice;
  /** Seat came back after a reconnect inside the hold; shown to this member until the next hand. */
  seatRestore?: SeatRestoreNotice;
  /** The server saw this member's transport close (not merely a slow reply): their turns are auto-played. */
  offlineConfirmed?: boolean;
  /** When the confirmed disconnect happened; turns are auto-played only after offlineGraceMs (2 s). */
  offlineAt?: number;
  socket?: WebSocket;
  expiresAt?: number;
  expiry?: ReturnType<typeof setTimeout>;
  /** FT-FEAT-011 (memory only): recent chat send times for the 2-per-second limit. */
  chatTimes?: number[];
  /** FT-UI-026 show / hide requests in the last second (rate cap). */
  showTimes?: number[];
  /** FT-FEAT-011 (memory only): last reaction time for the shared 3-second cooldown. */
  reactionAt?: number;
  /** The current connection fetches review details on demand: snapshots carry only the review index. */
  reviewIndex?: boolean;
}
/**
 * Chip balance of an account that is no longer a member of the room (left, membership expired,
 * replaced by a new login). The server is the only writer. An entry is consumed once on rejoin
 * (no double restore) and ignored after a settings change or chip reset (settingsRevision).
 */
interface ChipLedgerEntry { playerId: string; stack: number; settingsRevision: number; savedAt: number; /** Approved rebuy not yet applied when the member left. */ extra?: number;
  /** The member's paidIn when it left; absent = unknown. */ paidIn?: number }
interface Room {
  maxPlayers: number;
  seatRequests: SeatRequest[];
  /** accountId -> balance kept for a departed member of this room. */
  chipLedger: Record<string, ChipLedgerEntry>;
  rebuyRequests: RebuyRequest[];
  rebuyLog: RebuyGrant[];
  /** Hand whose result was copied to member stacks; later syncs of that finished hand leave stacks alone. */
  settledHandId?: string;
  recoveryTimer?: ReturnType<typeof setTimeout>;
  /** Wakes the room when a disconnected actor's 2-second grace ends. */
  offlineTimer?: ReturnType<typeof setTimeout>;
  rebuySeen: string[];
  /** Bumped only when stacks are reset (chip reset, settings change other than maxRebuy); kept balances must match it. */
  chipRevision: number;
  /**
   * Chip audit: chips that should exist in this room (members + pending grants + valid kept balances).
   * Changed only by legitimate chip events: a new member's starting chips, approved/host rebuy grants,
   * a chip reset. Checked once per settled hand. Undefined = baseline not known yet (older checkpoint).
   */
  chipExpected?: number;
  reviews?: SavedReview[];
  settingsRevision: number;
  settings: RoomSettings;
  daily: { date: string; players: DailyResult[] };
  scoredHandId?: string;
  startingStacks?: Record<string, number>;
  handAccounts?: Record<string,string>;
  /** Seat of every player dealt into the current hand, kept until the next hand (a player who left mid-hand stays drawn). */
  handSeats?: Record<string, number>;
  /** Server-owned FOLD/CALL reservations for the current hand (preActions.ts). */
  preActions: PreAction[];
  preActionSeen: string[];

  code: string;
  game: GameId;
  hostId: string;
  players: Member[];
  hand?: HoldemHand;
  turnTimer?: ReturnType<typeof setTimeout>;
  nextHandTimer?: ReturnType<typeof setTimeout>;
  nextHandAt?: number;
  nextSeat: number;
  dealerSeat: number;
  handNumber: number;
  recoveryUntil?: number;
  /**
   * FT-FEAT-011 table chat, memory only (never in the checkpoint): every message of this game session,
   * no count limit. A new session (empty chat) starts when the game session ends (chip reset / new game)
   * or the server restarts; the room's removal drops it.
   */
  chat: ChatMessage[];
  chatSession: string;
  /** Server time the current hand settled (memory only; unknown after a restart). */
  handEndedAt?: number;
  /**
   * FT-BUG-013: the settled hand's confirmed next-hand time (hand end + 5 s, or + 8 s once rabbit
   * hunting was requested). Cancelling the timer for a player shortage keeps it, so a later
   * re-schedule never starts earlier than this. Memory only, cleared by the next hand / chip reset.
   */
  nextHandDue?: number;
  /** Rabbit hunting state of the settled hand (memory only, reset by the next hand). */
  rabbit?: { handId: string; extended: boolean; requesters: string[] };
  /**
   * FT-BUG-027: a room timer failed (memory only). The next hand is not scheduled again while the room's
   * seats, stacks and hand are exactly as they were when it failed (`signature`), so the same error cannot
   * repeat in a loop; any real change (stand up, rebuy, leave, chip reset) lets the room try again.
   */
  fault?: { where: string; reason: string; signature: string; at: number };
  /**
   * FT-BUG-027 (R711-01) class B: an operation failed after changing the room, so its state can no longer be
   * trusted. The room is stopped: nothing is sent, no action or timer runs, and checkpoints keep `saved`, the
   * room exactly as it was before that operation. A server restart restores it from there.
   */
  quarantine?: { saved: LobbyCheckpoint['rooms'][number] | undefined; where: string; at: number };
}
export interface LobbyCheckpoint {
  version: 1;
  savedAt: number;
  rooms: Array<{
    code: string; game: GameId; hostId: string; nextSeat: number; dealerSeat: number; handNumber: number;
    players: Array<{loginId?: string; accountId?: string; id: string; nickname: string; token: string; stack: number; seat: number | null; expiresAt?: number;
      seatedBefore?: boolean; seatNotice?: SeatNotice; seatHeldUntil?: number; standPending?: 'voluntary' | 'expired';
      pendingRebuy?: number; rebuyNotice?: RebuyNotice; seatRestore?: SeatRestoreNotice; paidIn?: number}>;
    /** 6 and 10 are fixed layouts; absent = legacy auto-seat checkpoint. */
    seatLayout?: 6 | 10;
    maxPlayers?: number;
    seatRequests?: SeatRequest[];
    chipLedger?: Record<string, ChipLedgerEntry>;
    rebuyRequests?: RebuyRequest[];
    rebuyLog?: RebuyGrant[];
    rebuySeen?: string[];
    chipRevision?: number;
    chipExpected?: number;
    reviews?: SavedReview[];
    settingsRevision?: number;
    settings?: RoomSettings;
    daily?: { date: string; players: DailyResult[] };
    scoredHandId?: string;
    startingStacks?: Record<string, number>;
    handAccounts?: Record<string,string>;
    handSeats?: Record<string, number>;
    preActions?: PreAction[];
    preActionSeen?: string[];
    hand?: ReturnType<HoldemHand['checkpoint']>;
  }>;
}
export interface ConnectionDiagnostic {
  event: string; serverId: string; connectionId?: string; accountRef?: string; sessionRef?: string;
  queueDepth?: number; receiveSequence?: number; eventLoopMaxMs?: number; eventLoopMeanMs?: number;
  pingId?: number; queueWaitMs?: number; authMs?: number; transportRttMs?: number; pongAgeMs?: number;
  code?: number; reason?: string; command?: string; previousConnectionId?: string;
  connections?: number; connectionsForIp?: number; durationMs?: number; ownsMembership?: boolean;
}
interface LobbyOptions {
  allowedOrigins?: readonly string[];
  diagnostic?: (entry: ConnectionDiagnostic) => void;
  /**
   * 7-2-3: emit the debug-level connection diagnostics (every request, app ping/pong, transport ping/pong). Default off:
   * those lines describe normal operation and were most of the server's log volume. Slow requests, auth and
   * transport round trips (>= DIAGNOSTIC_SLOW_MS) and all failures are logged regardless.
   */
  debugLog?: boolean;
  /** Opt-in game progression timing sink (GAME_TIMING_LOG=1). Absent = disabled. */
  gameTiming?: GameTimingSink;
  recordHand?: (id:string,players:AccountResult[])=>void;
  /**
   * Throws when the check is unavailable; `null` or `{rejected}` is a definite rejection (FT-BUG-033).
   * 7-3-2: `signal` aborts a check nobody waits for any more (D7); an authorizer may ignore it.
   */
  authorize?: (token:string, signal?: AbortSignal)=>Promise<string|AuthResult|null>;
  /**
   * 7-3-2 test hooks (production uses the approved values: D1 15 000 ms validity, D2 re-check at 10 000 ms with a
   * jitter of [-1 000, +500] ms). The validity can only be shortened (never above 15 s).
   */
  authValidityMs?: number;
  authRecheckMs?: number;
  authRecheckJitterMs?: readonly [number, number];
  /** Test hook: clocks for the auth validity (monotonic for durations, wall for the token's exp). */
  authClock?: { monotonic?: () => number; wall?: () => number };
  store?: StateStore;
  trustedProxies?: string[];
  maxConnections?: number;
  maxConnectionsPerIp?: number;
  onFatal?: () => void;
  nextHandMs?: number;
  runoutMs?: number;
  riverSqueezeMs?: number;
  turnMs?: number;
  /** Seat/account membership grace after transport loss, not room TTL. */
  seatRetentionMs?: number;
  reconnectMs?: number; // Backward-compatible RECONNECT_MS option.
  /**
   * How long a disconnected player's seat is held for the same account (default 3 minutes,
   * never longer than the membership grace). After it, the seat is released once the current
   * hand ends; the member stays in the room as a spectator with the same chips.
   */
  seatHoldMs?: number;
  heartbeatMs?: number;
  /** Grace after a confirmed disconnect before the player's turns are auto-played (default 2000 ms). */
  offlineGraceMs?: number;
  /** Test hook: restart recovery window (default 30000 ms). */
  recoveryMs?: number;
  /** Seat/reconnect/rebuy/chip-audit diagnostics sink (SEAT_EVENT_LOG). Absent = disabled, no cost. */
  seatEvents?: SeatEventSink;
  /** Tests only (FT-BUG-027 fault injection): called at points where a room has just changed. Never set in production. */
  faultHook?: (point: 'hand_settled' | 'review_saved' | 'rebuys_applied' | 'checkpoint_saving' | 'checkpoint_saved' | 'daily_row' | 'daily_computed' | 'before_stats' | 'stats_recorded' | 'before_commit'
    | 'before_send' | 'restore_reconcile' | 'next_hand_built') => void;
  maxRooms?: number;
  /**
   * Legacy behaviour: seat every joiner automatically in the lowest free seat.
   * Off by default (production): joiners stay unseated until the host approves a seat request.
   * Kept for regression tests that exercise game flow rather than seating.
   */
  autoSeat?: boolean;
  /** Test hook: deck source for each new hand (default: a fresh crypto shuffle per hand). */
  deck?: () => Card[];
  /** FT-FEAT-011: total wait after a hand once rabbit hunting is requested (default 8000 ms, measured from the hand's end). */
  rabbitWaitMs?: number;
  /** Test hook: chat messages per user per second (default 2). */
  chatRatePerSecond?: number;
  /**
   * 9-1: accepted friends of the account owning a verified token (production: Supabase `list_friends`). With
   * `authorize`, it turns on friend presence and direct game invites; without it the requests are refused as unknown.
   */
  friends?: (token: string) => Promise<string[]>;
  /** Test hook: game invite lifetime (default GAME_INVITE_TTL_MS, 60 s). */
  inviteTtlMs?: number;
  /** FT-UI-026 show / hide requests a member may send per second (default 12). */
  showRatePerSecond?: number;
  /** FT-BUG-027 room failure log sink (default: console.error JSON). Fixed fields only: no codes, ids, tokens or cards. */
  roomError?: (entry: Record<string, string | number | boolean | undefined>) => void;
}

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
// Room records use a consistent calendar day for this Korean-language app.
const today = () => new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
function settingsCopy(s: RoomSettings): RoomSettings {
  return { startingChips:s.startingChips, smallBlind:s.smallBlind, bigBlind:s.bigBlind, turnSeconds:s.turnSeconds, ...(s.maxRebuy !== undefined ? { maxRebuy: s.maxRebuy } : {}) };
}

/** Hand seats from a checkpoint; older checkpoints fall back to the current seats of the members still here. */
function restoreHandSeats(room: { hand?: HoldemHand; players: Array<{ id: string; seat: number | null }> }, saved: unknown): Record<string, number> | undefined {
  if (!room.hand) return undefined;
  const seats: Record<string, number> = {};
  const given = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved as Record<string, unknown> : {};
  for (const p of room.hand.players) {
    const value = given[p.id];
    if (Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) < SEAT_COUNT) { seats[p.id] = value as number; continue; }
    const seat = room.players.find(m => m.id === p.id)?.seat;
    if (seat !== null && seat !== undefined) seats[p.id] = seat;
  }
  return seats;
}
const validPaidIn = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
function restoreLedger(value: unknown): Record<string, ChipLedgerEntry> {
  const ledger: Record<string, ChipLedgerEntry> = Object.create(null);
  if (!value || typeof value !== 'object' || Array.isArray(value)) return ledger;
  for (const [accountId, e] of Object.entries(value as Record<string, Partial<ChipLedgerEntry> | null>)) {
    if (!e || typeof e.playerId !== 'string' || !Number.isSafeInteger(e.stack) || e.stack! < 0
      || !Number.isSafeInteger(e.settingsRevision) || !Number.isFinite(e.savedAt)) continue;
    ledger[accountId] = { playerId: e.playerId, stack: e.stack!, settingsRevision: e.settingsRevision!, savedAt: e.savedAt!,
      ...(Number.isSafeInteger(e.extra) && e.extra! > 0 ? { extra: e.extra } : {}),
      ...(validPaidIn(e.paidIn) ? { paidIn: e.paidIn } : {}) };
  }
  return ledger;
}

/**
 * Chat text as stored and relayed: NFC, line breaks and tabs become spaces, other control and bidi
 * override characters are removed (they could disguise or reorder other messages), trimmed, 1..200
 * code points. Clients render it as plain text (never HTML). null = refuse.
 */
export function cleanChat(raw: string): string | null {
  const text = raw.normalize('NFC').replace(/[\r\n\t]+/g, ' ').replace(/[\p{Cc}\u202A-\u202E\u2066-\u2069\u200E\u200F\u061C]/gu, '').trim();
  const length = [...text].length;
  return length >= 1 && length <= CHAT_MAX_LENGTH ? text : null;
}

/** Entry requests of clients that fetch hand review details on demand (FT-FEAT-011). */
const reviewIndexFlag = (v: Record<string, unknown>) => v.reviewIndex === true ? { reviewIndex: true } : {};

const UUID_TEXT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** `joinInvite` arrives as an internal `join` with the invite id (and no code until the invite is committed). */
function parseMessage(raw: string): Exclude<ClientMessage, { type: 'joinInvite' }> | null {
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return null; }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (v.type === 'ping' && Number.isSafeInteger(v.id) && Number(v.id) >= 0) return { type: 'ping', id: Number(v.id) };
  if (v.type === 'startHand' && (v.previousHandId === null || typeof v.previousHandId === 'string')) return { type: 'startHand', previousHandId: v.previousHandId, expectedSettingsRevision: Number.isSafeInteger(v.expectedSettingsRevision) ? Number(v.expectedSettingsRevision) : undefined };
  if (v.type === 'revealRiver' && typeof v.handId === 'string') return { type: 'revealRiver', handId: v.handId };
  if (v.type === 'revealCards' && typeof v.handId === 'string') return { type: 'revealCards', handId: v.handId };
  if (v.type === 'resetChips' && typeof v.handId === 'string') return { type: 'resetChips', handId: v.handId };
  if (v.type === 'act' && typeof v.handId === 'string' && Number.isSafeInteger(v.revision)
    && ['fold', 'check', 'call', 'raise', 'allIn'].includes(String(v.action))
    && (v.amount === undefined || Number.isSafeInteger(v.amount))) return v as unknown as Extract<ClientMessage, { type: 'act' }>;
  if (v.type === 'updateSettings' && validRoomSettings(v.settings)) {
    if (v.expectedRevision !== undefined && (!Number.isSafeInteger(v.expectedRevision) || Number(v.expectedRevision) < 0)) return null;
    if (v.requestId !== undefined && (typeof v.requestId !== 'string' || v.requestId.length > 80)) return null;
    return { type: 'updateSettings', settings: settingsCopy(v.settings), expectedRevision: v.expectedRevision as number | undefined, requestId: v.requestId as string | undefined };
  }
  // Seat requests carry no chip amount: rebuy will be its own message and approval (policy C).
  if (v.type === 'requestSeat' && Number.isSafeInteger(v.seat) && Number(v.seat) >= 0 && Number(v.seat) < SEAT_COUNT && v.rebuyAmount === undefined) {
    if (v.extraChips !== undefined && typeof v.extraChips !== 'number') return null; // range/limit are checked by rebuy.ts
    return { type: 'requestSeat', seat: Number(v.seat), ...(v.extraChips !== undefined ? { extraChips: v.extraChips as number } : {}),
      ...(typeof v.clientRequestId === 'string' && v.clientRequestId.length <= 64 ? { clientRequestId: v.clientRequestId } : {}) };
  }
  if (v.type === 'preAction' && ['preflop', 'flop', 'turn', 'river'].includes(String(v.street))
    && typeof v.requestId === 'string' && /^[a-f0-9-]{36}$/i.test(v.requestId) && typeof v.handId === 'string' && v.handId.length <= 64 && (v.action === 'fold' || v.action === 'call' || v.action === 'check' || v.action === 'callAny' || v.action === null)) {
    return { type: 'preAction', handId: v.handId, action: v.action, street: v.street as 'preflop' | 'flop' | 'turn' | 'river', requestId: v.requestId };
  }
  // FT-FEAT-011. Text content is checked by cleanChat (length, control characters).
  if (v.type === 'chat' && typeof v.text === 'string' && v.text.length <= CHAT_MAX_LENGTH * 4) return { type: 'chat', text: v.text };
  if (v.type === 'chatHistory' && (v.before === undefined || (Number.isSafeInteger(v.before) && Number(v.before) >= 0))) return { type: 'chatHistory', ...(v.before !== undefined ? { before: Number(v.before) } : {}) };
  if (v.type === 'reaction' && typeof v.kind === 'string' && (v.targetId === undefined || (typeof v.targetId === 'string' && v.targetId.length <= 64))) {
    if ((EMOTE_IDS as readonly string[]).includes(v.kind) && v.targetId === undefined) return { type: 'reaction', kind: v.kind as typeof EMOTE_IDS[number] };
    if ((THROW_IDS as readonly string[]).includes(v.kind) && typeof v.targetId === 'string') return { type: 'reaction', kind: v.kind as typeof THROW_IDS[number], targetId: v.targetId };
    return null;
  }
  if (v.type === 'rabbitHunt' && typeof v.handId === 'string' && v.handId.length <= 64) return { type: 'rabbitHunt', handId: v.handId };
  if (v.type === 'handReview' && typeof v.handId === 'string' && v.handId.length <= 64 && (v.knownRevision === undefined || Number.isSafeInteger(v.knownRevision)))
    return { type: 'handReview', handId: v.handId, ...(v.knownRevision !== undefined ? { knownRevision: Number(v.knownRevision) } : {}) };
  if (v.type === 'setShownCards' && typeof v.handId === 'string' && v.handId.length <= 64 && typeof v.shown === 'boolean' && Array.isArray(v.indexes)
    && v.indexes.length >= 1 && v.indexes.length <= 2 && v.indexes.every((i: unknown) => i === 0 || i === 1) && new Set(v.indexes).size === v.indexes.length)
    return { type: 'setShownCards', handId: v.handId, indexes: [...v.indexes] as (0 | 1)[], shown: v.shown };
  if (v.type === 'showCard' && typeof v.handId === 'string' && v.handId.length <= 64 && (v.index === 0 || v.index === 1)) return { type: 'showCard', handId: v.handId, index: v.index };
  if (v.type === 'cancelSeatRequest') return { type: 'cancelSeatRequest' };
  if (v.type === 'standUp') return { type: 'standUp' };
  if (v.type === 'transferHost' && typeof v.playerId === 'string' && v.playerId.length <= 64) return { type: 'transferHost', playerId: v.playerId };
  // The amount is only a request; rebuy.ts validates it (positive safe integer) and the host decides.
  if (v.type === 'requestRebuy' && typeof v.amount === 'number') {
    return { type: 'requestRebuy', amount: v.amount, ...(typeof v.clientRequestId === 'string' && v.clientRequestId.length <= 64 ? { clientRequestId: v.clientRequestId } : {}) };
  }
  if (v.type === 'cancelRebuyRequest') return { type: 'cancelRebuyRequest' };
  if (v.type === 'resolveRebuyRequest' && typeof v.requestId === 'string' && /^[a-f0-9-]{36}$/.test(v.requestId) && typeof v.approve === 'boolean') {
    return { type: 'resolveRebuyRequest', requestId: v.requestId, approve: v.approve };
  }
  if (v.type === 'resolveSeatRequest' && typeof v.requestId === 'string' && /^[a-f0-9-]{36}$/.test(v.requestId) && typeof v.approve === 'boolean') {
    return { type: 'resolveSeatRequest', requestId: v.requestId, approve: v.approve };
  }
  if (v.type === 'currentRoom') return { type: 'currentRoom', previousCode: typeof v.previousCode === 'string' && /^[A-Z2-9]{8}$/.test(v.previousCode) ? v.previousCode : undefined, ...reviewIndexFlag(v) };
  if (v.type === 'leave') return { type: 'leave' };
  // 9-1 presence connection requests.
  if (v.type === 'presence') return { type: 'presence' };
  if (v.type === 'gameInvite' && typeof v.friendId === 'string' && UUID_TEXT.test(v.friendId) && typeof v.requestId === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(v.requestId))
    return { type: 'gameInvite', friendId: v.friendId.toLowerCase(), requestId: v.requestId };
  if (v.type === 'inviteResponse' && typeof v.inviteId === 'string' && UUID_TEXT.test(v.inviteId) && typeof v.accept === 'boolean')
    return { type: 'inviteResponse', inviteId: v.inviteId.toLowerCase(), accept: v.accept };
  if (v.type === 'resume' && typeof v.code === 'string' && /^[A-Z2-9]{8}$/.test(v.code)
    && typeof v.token === 'string' && /^[a-f0-9]{64}$/.test(v.token)) {
    return { type: 'resume', code: v.code, token: v.token, ...reviewIndexFlag(v) };
  }
  if (typeof v.nickname !== 'string' || v.nickname.length > 48) return null;
  const nickname = v.nickname.trim().normalize('NFC');
  if ([...nickname].length < 1 || [...nickname].length > 12 || /[\p{Cc}\p{Cf}]/u.test(nickname)) return null;
  if (v.type === 'create' && (v.game === 'holdem' || v.game === 'seotda')) {
    if (v.settings !== undefined && !validRoomSettings(v.settings)) return null;
    if (v.maxPlayers !== undefined && !validMaxPlayers(v.maxPlayers)) return null;
    return { type: 'create', nickname, game: v.game, maxPlayers: v.maxPlayers ?? DEFAULT_MAX_PLAYERS, settings: settingsCopy(v.settings ?? DEFAULT_SETTINGS), ...reviewIndexFlag(v) };
  }
  if (v.type === 'join' && typeof v.code === 'string' && v.code.length <= 16) {
    const code = v.code.trim().toUpperCase();
    // A code join is the ordinary join (no friendship needed); it never carries a game invite (R2).
    if (v.inviteId !== undefined) return null;
    if (/^[A-Z2-9]{8}$/.test(code)) return { type: 'join', code, nickname, ...reviewIndexFlag(v) };
  }
  // R2 (R1-01): accepting a game invite = joining with its id only. The client does not know the room; the server finds
  // it from the invite and fills in the code only once the invite is committed (an internal join without a code until then).
  if (v.type === 'joinInvite' && typeof v.inviteId === 'string' && UUID_TEXT.test(v.inviteId))
    return { type: 'join', code: '', nickname, inviteId: v.inviteId.toLowerCase(), ...reviewIndexFlag(v) };
  return null;
}

export function attachLobby(server: Server, options: LobbyOptions = {}) {
  const rooms = new Map<string, Room>();
  const connectionsByIp = new Map<string, number>();
  const seatRetentionMs = options.seatRetentionMs ?? options.reconnectMs ?? 300_000;
  // The seat hold cannot outlive the membership itself (RECONNECT_MS may be configured lower).
  const seatHoldMs = Math.min(options.seatHoldMs ?? 180_000, seatRetentionMs);
  const offlineGraceMs = Math.max(0, options.offlineGraceMs ?? 2_000);
  const seatLog = createSeatEvents(options.seatEvents);
  const wss = new WebSocketServer({ server, path: '/lobby', maxPayload: 12288, perMessageDeflate: false,
    verifyClient: (info: {req:IncomingMessage}) => allowedOrigin(info.req.headers.origin, options.allowedOrigins ?? []),
  });
  const alive = new WeakSet<WebSocket>();
  let stopping = false;
  /**
   * FT-BUG-033 (R1/R2 P1-01): server-side order of auth checks and membership login changes (never client supplied).
   * It orders what this server observed: when an auth check started and when a login took a membership. It is not
   * evidence of which Supabase login is newer.
   */
  let loginOrder = 0;
  /** Orders of the auth checks still waiting for their answer (at most one per socket: requests are handled in turn). */
  const authPending = new Set<number>();
  /**
   * Login changes per account (a login joined, created or took over a membership of the account), kept apart from the
   * member so that the member leaving, dropping or expiring does not erase them. An entry matters only to an auth
   * check that started before it; once no such check is pending it can never matter again and is dropped (pruneLogins).
   * Its size is bounded by the login changes made while some check was pending; every check ends (the RPC has its own
   * 4 s timeout), and the socket's close does not end it early. Memory only: after a restart every check is newer.
   */
  const loginChanges = new Map<string, { loginId: string | undefined; order: number }[]>();
  /** R2: invite joins waiting for their friend read, per account (removed when the read ends: bounded by requests in flight). */
  const inviteJoins = new Map<string, Set<{ loginId: string | undefined; moved: boolean }>>();
  /** A login of this account now holds a membership: record when, for any auth check started before now. */
  function noteLogin(accountId: string | undefined, loginId: string | undefined) {
    const order = ++loginOrder;
    // R2 (R1-02): an invite join waiting for its friend read is told that another login of the account took a membership.
    if (accountId) for (const watch of inviteJoins.get(accountId) ?? []) if (watch.loginId !== loginId) watch.moved = true;
    // No check is pending: every later check starts after this change, so nothing needs to remember it.
    if (!accountId || authPending.size === 0) return;
    const changes = loginChanges.get(accountId);
    if (changes) changes.push({ loginId, order }); else loginChanges.set(accountId, [{ loginId, order }]);
  }
  /** Another login of this account took a membership after this check started: its answer may describe an older state. */
  function supersededLogin(accountId: string, loginId: string | undefined, authOrder: number) {
    return !!loginChanges.get(accountId)?.some(change => change.loginId !== loginId && change.order > authOrder);
  }
  /** Drop the changes no pending check started before. */
  function pruneLogins() {
    let oldest = Infinity;
    for (const order of authPending) if (order < oldest) oldest = order;
    for (const [accountId, changes] of loginChanges) {
      const kept = changes.filter(change => change.order > oldest);
      if (kept.length === 0) loginChanges.delete(accountId); else if (kept.length !== changes.length) loginChanges.set(accountId, kept);
    }
  }
  // ------------------------------------------------------------------------------------------------------------------
  // 7-3-2 (FT-BUG-005, D0-D15): connection auth validity, server-driven re-check and shared auth checks.
  // A verified result belongs to one socket and one exact token. It is valid from the moment its RPC STARTED for at
  // most 15 s and never past the token's exp minus 5 s. Only an RPC success creates or renews it (a cache hit, a
  // re-check in progress, an outage or a retry never extends it). Protected room data is sent only while it is valid
  // (checked in send() with the monotonic clock, so a late timer or a stalled event loop cannot leak data).
  // Nothing here is persisted, logged or put into a snapshot; counters only.
  /** 7-3-3 A2: requests per socket per 10 s before RATE_LIMITED + 1008, and heartbeat pings per 10 s not counted in it. */
const MESSAGE_LIMIT = 60, HEARTBEAT_FREE = 6;
const AUTH_VALIDITY_MAX_MS = 15_000;
  const AUTH_EXPIRY_MARGIN_MS = 5_000; // D12
  /** A re-check must start at least this long before expiry to finish in time (4 s RPC timeout + 0.5 s). */
  const AUTH_RECHECK_LEAD_MS = 4_500;
  const authValidityMs = Math.min(AUTH_VALIDITY_MAX_MS, Math.max(1, options.authValidityMs ?? AUTH_VALIDITY_MAX_MS));
  const authRecheckMs = options.authRecheckMs ?? Math.round(authValidityMs * 2 / 3);
  const [authJitterLow, authJitterHigh] = options.authRecheckJitterMs ?? [-1_000, 500];
  const authLeadMs = Math.min(AUTH_RECHECK_LEAD_MS, Math.round(authValidityMs * 0.3));
  const monotonicNow = options.authClock?.monotonic ?? (() => performance.now());
  const wallNow = options.authClock?.wall ?? (() => Date.now());
  /**
   * One RPC for one exact token, shared by the waiters of ONE connection that joined it (D6: same token, same
   * WebSocket; a request and the server re-check). `home` is that connection's token -> newest joinable check map.
   */
  interface AuthCheck {
    token: string; order: number; startedMono: number; startedWall: number; controller: AbortController; home: Map<string, AuthCheck>;
    waiters: Set<object>; promise: Promise<string | AuthResult | null>; settled: boolean; cancelled: boolean; cleaned: boolean;
  }
  /** Unsettled checks of all connections (for stop() and the counters only). Memory only. */
  const liveChecks = new Set<AuthCheck>();
  /** Every socket that has auth state (so send() can check it and stop() can end it). */
  const authStates = new Map<WebSocket, { validUntil: number; ended: boolean; missed: boolean; end: (why: string) => void }>();
  const authCounters = { rpcStarted: 0, cacheHit: 0, cacheMiss: 0, merged: 0, cancelled: 0, rechecks: 0, recheckOk: 0,
    recheckUnavailable: 0, recheckRejected: 0, expired: 0, expiredUnavailable: 0, expiredToken: 0, sendBlocked: 0, resynced: 0 };
  function startAuthCheck(home: Map<string, AuthCheck>, token: string): AuthCheck {
    const check: AuthCheck = { token, order: ++loginOrder, startedMono: monotonicNow(), startedWall: wallNow(), controller: new AbortController(), home,
      waiters: new Set(), promise: undefined as unknown as AuthCheck['promise'], settled: false, cancelled: false, cleaned: false };
    authPending.add(check.order); // R2 P1-01: login changes after this order are kept while the check (or a waiter) needs them
    authCounters.rpcStarted++; liveChecks.add(check);
    check.promise = Promise.resolve().then(() => options.authorize!(token, check.controller.signal));
    // Registered first, so it runs before every waiter's continuation.
    check.promise.then(() => {}, () => {}).then(() => {
      check.settled = true; liveChecks.delete(check);
      if (home.get(token) === check) home.delete(token); // never a newer check of the same token
      if (check.waiters.size === 0) cleanAuthCheck(check);
    });
    return check;
  }
  /** Join the running check of this token (when allowed) or start one. Entry requests never join (D15). */
  function acquireAuthCheck(home: Map<string, AuthCheck>, token: string, waiter: object, joinable: boolean): AuthCheck {
    let check = joinable ? home.get(token) : undefined;
    if (check && (check.settled || check.cancelled)) check = undefined;
    if (check) authCounters.merged++;
    else { check = startAuthCheck(home, token); home.set(token, check); }
    check.waiters.add(waiter);
    return check;
  }
  /** A waiter is done with the result (or gone). The last one cancels an unfinished check (D7). */
  function releaseAuthCheck(check: AuthCheck, waiter: object) {
    if (!check.waiters.delete(waiter) || check.waiters.size > 0) return;
    if (check.settled) { cleanAuthCheck(check); return; }
    check.cancelled = true; authCounters.cancelled++;
    if (check.home.get(check.token) === check) check.home.delete(check.token);
    check.controller.abort(); // the settle handler cleans up once the authorizer returns
  }
  function cleanAuthCheck(check: AuthCheck) {
    if (check.cleaned) return;
    check.cleaned = true;
    authPending.delete(check.order);
    pruneLogins();
  }
  /** Monotonic end of a result's validity: from the RPC start, at most 15 s, never past exp - 5 s (D1, D12). */
  function authValidUntil(check: AuthCheck, expiresAt: number | undefined) {
    const capped = check.startedMono + authValidityMs;
    return expiresAt === undefined ? capped : Math.min(capped, check.startedMono + (expiresAt - AUTH_EXPIRY_MARGIN_MS - check.startedWall));
  }
  /** Frames that carry no room data: connection control, errors, app pong, leave/no-room answers. */
  const AUTH_FREE_MESSAGES = new Set<ServerMessage['type']>(['connection', 'error', 'pong', 'left', 'noRoom']);
  function roomDataAllowed(socket: WebSocket) {
    if (!options.authorize) return true;
    const state = authStates.get(socket);
    return !!state && !state.ended && state.validUntil > monotonicNow();
  }
  const serverId = randomUUID();
  const debugLog = options.debugLog === true;
  const loopDelay = monitorEventLoopDelay({resolution: 20});
  loopDelay.enable();
  const loopMetrics = setInterval(() => {
    try {
      (options.diagnostic ?? (entry => console.info(JSON.stringify(entry))))(logRecord({event: 'server_event_loop', serverId,
        eventLoopMaxMs: Math.round(loopDelay.max / 1e6),
        eventLoopMeanMs: Number.isFinite(loopDelay.mean) ? Math.round(loopDelay.mean / 1e6) : 0}));
    } catch { /* Metrics are observational only. */ }
    loopDelay.reset();
  }, 15000);
  loopMetrics.unref();
  const connections = new WeakMap<WebSocket, {connectionId: string; accountRef?: string; sessionRef?: string}>();
  const transportTiming = new WeakMap<WebSocket, {pingAt?: number; pongAt: number}>();
  const fingerprint = (value: string) => createHash('sha256').update(value).digest('hex').slice(0, 16);
  // Game timing is observation only: every hook below is a no-op unless options.gameTiming is set,
  // and wrapped callbacks run exactly the original code in the same tick.
  const timing = createGameTiming(options.gameTiming);
  type TraceContext = { trace: string; cause: string; startedAt: number };
  let traceContext: TraceContext | undefined;
  let timerSequence = 0;
  const roomRefs = new WeakMap<Room, string>();
  const lastBroadcast = new WeakMap<Room, { handId?: string; street?: string; boardCount: number }>();
  // Room codes are short (~2^40), so a plain hash would be reversible from logs. A per-process
  // random HMAC key keeps refs correlatable within this process only; it is never logged or stored.
  const roomRefKey = timing.enabled ? randomBytes(32) : undefined;
  const roomRef = (room: Room) => {
    let ref = roomRefs.get(room);
    if (!ref) { ref = createHmac('sha256', roomRefKey!).update(room.code).digest('hex').slice(0, 16); roomRefs.set(room, ref); }
    return ref;
  };
  type TimerSlot = 'turn' | 'next';
  type PendingTimer = { trace: string; kind: string; scheduledAt: number; delayMs: number };
  const pendingTimers = new WeakMap<Room, Partial<Record<TimerSlot, PendingTimer>>>();
  /** Logs only: call right before an existing clearTimeout of a timed() timer. */
  function timerCleared(room: Room, slot: TimerSlot, reason: string) {
    if (!timing.enabled) return;
    const slots = pendingTimers.get(room), pending = slots?.[slot];
    if (!slots || !pending) return;
    delete slots[slot];
    timing.emit('game_timer_cancelled', { trace: pending.trace, kind: pending.kind, reason, roomRef: roomRef(room), handRef: handRef(room.hand?.id),
      delayMs: pending.delayMs, afterMs: elapsed(pending.scheduledAt, timing.now()) });
  }
  function withTrace<T>(context: TraceContext | undefined, run: () => T): T {
    if (!timing.enabled || !context) return run();
    const previous = traceContext; traceContext = context;
    try { return run(); } finally { traceContext = previous; }
  }
  function timerKind(room: Room) {
    const phase = room.hand?.timingSnapshot().runoutPhase;
    return phase === 'dealing' ? 'runout' : phase === 'squeezing' ? 'river_squeeze' : 'turn';
  }
  /** Returns `run` itself when timing is disabled. `kind` is evaluated only when enabled. */
  function timed(room: Room, slot: TimerSlot, kindOf: string | (() => string), delayMs: number, run: () => void): () => void {
    if (!timing.enabled) return run;
    const kind = typeof kindOf === 'function' ? kindOf() : kindOf;
    const trace = `timer.${++timerSequence}`, scheduledAt = timing.now();
    timerCleared(room, slot, 'replaced');
    const slots = pendingTimers.get(room) ?? {};
    slots[slot] = { trace, kind, scheduledAt, delayMs: Math.round(delayMs) };
    pendingTimers.set(room, slots);
    timing.emit('game_timer_scheduled', { trace, kind, roomRef: roomRef(room), handRef: handRef(room.hand?.id), street: room.hand?.timingSnapshot().street, delayMs: Math.round(delayMs) });
    return () => {
      const firedAt = timing.now();
      if (slots[slot]?.trace === trace) delete slots[slot];
      timing.emit('game_timer_fired', { trace, kind, roomRef: roomRef(room), handRef: handRef(room.hand?.id), delayMs: Math.round(delayMs), lateMs: elapsed(scheduledAt + delayMs, firedAt) });
      withTrace({ trace, cause: kind, startedAt: firedAt }, run);
    };
  }
  function observeBroadcast(room: Room, startedAt: number, persistedAt: number, recipients: number) {
    const finishedAt = timing.now(), context = traceContext, state = room.hand?.timingSnapshot();
    const previous = lastBroadcast.get(room), handId = room.hand?.id;
    const common = { trace: context?.trace, cause: context?.cause ?? 'other', roomRef: roomRef(room), handRef: handRef(handId),
      sinceTriggerMs: context ? elapsed(context.startedAt, finishedAt) : undefined };
    if (state && previous && previous.handId === handId && (previous.street !== state.street || previous.boardCount !== state.boardCount)) {
      timing.emit('game_street_changed', { ...common, fromStreet: previous.street, toStreet: state.street, fromBoard: previous.boardCount, toBoard: state.boardCount, revision: state.revision });
    }
    let maxBufferedBytes = 0;
    for (const member of room.players) if (member.socket) maxBufferedBytes = Math.max(maxBufferedBytes, member.socket.bufferedAmount);
    timing.emit('game_state_broadcast', { ...common, revision: state?.revision, street: state?.street, boardCount: state?.boardCount, complete: room.hand?.complete,
      runoutPhase: state?.runoutPhase, recipients, persistMs: elapsed(startedAt, persistedAt), sendMs: elapsed(persistedAt, finishedAt), maxBufferedBytes });
    lastBroadcast.set(room, { handId, street: state?.street, boardCount: state?.boardCount ?? 0 });
  }
  /**
   * Only fixed events, numeric metadata and hashed identities; never payloads or tokens.
   * Debug-level events are guarded at the call site (`if (debugLog)`) so nothing is built when they are off.
   */
  function diagnostic(socket: WebSocket, event: string, detail: Partial<ConnectionDiagnostic> = {}, level: LogLevel = 'info') {
    try { (options.diagnostic ?? (entry => console.info(JSON.stringify(entry))))(logRecord({
      event, serverId, ...connections.get(socket), ...detail,
    }, level)); } catch { /* Diagnostics must never change connection lifecycle. */ }
  }
  function closeSocket(socket: WebSocket, code: number, reason: string) {
    diagnostic(socket, 'ws_close_requested', {code, reason: safeCloseReason(reason)});
    socket.close(code, reason);
  }
  function terminateSocket(socket: WebSocket, reason: string) {
    diagnostic(socket, 'ws_terminate', {reason}, reason === 'server_shutdown' ? 'info' : 'warn'); socket.terminate();
  }
  function replaceSocket(old: WebSocket | undefined, next: WebSocket, code: number, reason: string) {
    if (!old) return;
    diagnostic(next, 'ws_replaced', {code, reason, previousConnectionId: connections.get(old)?.connectionId});
    // 7-3-2 (D8): the previous connection's validity, timers and waits end now, not when its close handshake finishes.
    authStates.get(old)?.end('replaced');
    closeSocket(old, code, reason);
  }

  /** False = not delivered (held back by the auth gate, backpressure, or a closed socket). */
  function send(socket: WebSocket, message: ServerMessage): boolean {
    // 7-3-2 (D4): room data only to a connection whose verified auth is still valid at this very moment.
    if (!AUTH_FREE_MESSAGES.has(message.type) && !roomDataAllowed(socket)) {
      authCounters.sendBlocked++;
      const state = authStates.get(socket);
      if (state && !state.ended) state.missed = true;
      return false;
    }
    if (socket.bufferedAmount > 256 * 1024) { terminateSocket(socket, 'backpressure'); return false; }
    if (socket.readyState !== WebSocket.OPEN) return false;
    socket.send(JSON.stringify(message));
    return true;
  }
  // 9-1 friend presence and game invites (memory only). On only with verified accounts and a friend source.
  // R1 (C91-02): a room instance id, so an invite never follows a room code to a later room that reuses it.
  const roomIds = new WeakMap<Room, string>();
  const roomId = (room: Room) => { let id = roomIds.get(room); if (!id) roomIds.set(room, id = randomUUID()); return id; };
  const memberInfo = (room: Room, member: Member): MemberInfo => ({ code: room.code, roomId: roomId(room), connected: !!member.socket, nickname: member.nickname, full: room.players.length >= MAX_ROOM_MEMBERS });
  const presence = options.authorize && options.friends ? createPresence({
    send: (socket, message) => send(socket, message),
    memberOf: accountId => { for (const room of rooms.values()) { const member = room.players.find(p => p.accountId === accountId); if (member) return memberInfo(room, member); } return null; },
    friends: options.friends, inviteTtlMs: options.inviteTtlMs,
  }) : undefined;
  /** Membership or member sockets of this room may have changed: friends watching its members are told. */
  function touchRoom(room: Room) {
    if (!presence) return;
    presence.touch(room.players.map(p => p.accountId));
  }
  function snapshot(room: Room, viewer: string): LobbyRoom {
    return {
      ...(room.hand ? { holdem: { ...room.hand.viewFor(viewer, true), serverNow: Date.now() } } : {}),
      // Review details are never repeated in game updates for clients that fetch them on demand.
      ...(room.players.find(p => p.id === viewer)?.reviewIndex
        ? { handReviewIndex: (room.reviews ?? []).map(r => ({ handId: r.public.hand.id, number: r.public.hand.number, revision: r.public.hand.revision, smallBlind: r.public.hand.smallBlind, bigBlind: r.public.hand.bigBlind })) }
        : { handReviews: (room.reviews ?? []).map(r => reviewFor(r, viewer)) }),
      nextHandAt: room.nextHandAt ?? null, fundedPlayers: room.players.filter(p => p.seat !== null && p.stack > 0).length,
      code: room.code, game: room.game, hostId: room.hostId, maxPlayers: room.maxPlayers, seatCount: SEAT_COUNT, maxMembers: MAX_ROOM_MEMBERS,
      settingsRevision: room.settingsRevision, settings: room.settings, todayResults: room.daily.date === today() ? room.daily : {date:today(), players:[]},
      players: room.players.map(p => ({ id: p.id, nickname: p.nickname, connected: !!p.socket, seat: p.seat, stack: p.stack,
        seatHeldUntil: !p.socket && p.seatHeldUntil !== undefined ? p.seatHeldUntil : null, standingUp: !!p.standPending, pendingChips: p.pendingRebuy ?? 0,
        paidIn: p.paidIn ?? null, net: netResult(room, p) })),
      // Everyone sees which seats are reserved and by whom (nickname/chips are public); only the host may decide.
      seatRequests: room.seatRequests.map(r => { const chips = room.rebuyRequests.find(q => q.seatRequestId === r.id);
        return chips ? { ...seatRequestView(room, r), extraChips: chips.amount } : seatRequestView(room, r); }),
      // Seat of each player dealt into the hand on screen (public, like the seats themselves).
      ...(room.hand ? { handSeats: { ...(room.handSeats ?? {}) } } : {}),
      seatNotice: room.players.find(p => p.id === viewer)?.seatNotice ?? null,
      // Rebuy requests are visible to everyone (chips are public at the table); only the host decides.
      // Buy-in chips attached to a seat request are shown with that seat request, not as a separate rebuy.
      rebuyRequests: room.rebuyRequests.filter(r => !r.seatRequestId && (r.playerId !== room.hostId || viewer === room.hostId)).map(r => rebuyRequestView(room, r)),
      rebuyNotice: room.players.find(p => p.id === viewer)?.rebuyNotice ?? null,
      // Only the viewer's own reservation: other players' intentions stay private.
      // 7-5 PLAY-02: a check reservation goes out as CALL + checkOnly, so older clients still show their (check) button as reserved.
      preAction: ((r?: PreAction) => !r ? null : r.action === 'check' ? { handId: r.handId, action: 'call' as const, checkOnly: true as const } : { handId: r.handId, action: r.action === 'callAny' ? 'call' as const : r.action })(prunePreActions(room.preActions, room.hand).find(r => r.playerId === viewer)),
      seatRestore: room.players.find(p => p.id === viewer)?.seatRestore ?? null,
      chatSession: room.chatSession, cardVisibility: true, hostTransfer: true, checkReservation: true, callAnyReservation: true,
    };
  }
  /**
   * Net chips at the last hand boundary: a member dealt into an unfinished hand is measured with the
   * stack it started that hand with, so the ranking only moves when a hand ends. Rebuys add to both
   * stack and paidIn, so they never change the result. null = paidIn unknown (older checkpoint).
   */
  function netResult(room: Room, member: Member): number | null {
    if (member.paidIn === undefined) return null;
    const inHand = !!room.hand && !room.hand.complete && room.hand.players.some(p => p.id === member.id);
    const settled = inHand ? room.startingStacks?.[member.id] : member.stack;
    return settled === undefined ? null : settled - member.paidIn;
  }
  const seated = (room: Room) => seatedMembers(room.players);
  function broadcast(room: Room) {
    if (room.quarantine) return; // class B: an untrusted state is never sent or saved
    const startedAt = timing.enabled ? timing.now() : 0;
    dropOrphanRebuys(room, new Set(room.seatRequests.map(r => r.id)));
    if (!confirmSettlement(room)) return;
    options.faultHook?.('before_send');
    const persistedAt = timing.enabled ? timing.now() : 0;
    let recipients = 0;
    for (const member of room.players) if (member.socket) { send(member.socket, { type: 'room', room: snapshot(room, member.id) }); recipients++; }
    if (timing.enabled) observeBroadcast(room, startedAt, persistedAt, recipients);
    touchRoom(room);
  }
  function cancelNextHand(room: Room, reason = 'cancelled') {
    timerCleared(room, 'next', reason);
    clearTimeout(room.nextHandTimer);
    room.nextHandTimer = undefined;
    room.nextHandAt = undefined;
  }
  /**
   * Deal the next hand. 'players' = fewer than two seated, connected players with chips; 'chip_limit' = a
   * dealt stack (or the dealt stacks together) exceeds MAX_TABLE_CHIPS, possible only for balances restored
   * from a server version without the table limit (never cut: the room waits for a stand-up or chip reset).
   * FT-BUG-027: the hand is built before the room changes, so a refused or failed start leaves the room as it was.
   */
  function startNextHand(room: Room): 'started' | 'players' | 'chip_limit' {
    // Called only without a running hand, so every held grant is added before dealing. R711-01: the room is
    // checked with those grants counted and changes only once the new hand exists (a refusal changes nothing).
    const dealt = (p: Member) => p.stack + (p.pendingRebuy ?? 0);
    // Only seated players are dealt in, in clockwise seat order. Seats approved mid-hand join here.
    const players = seated(room).filter(p => p.socket && dealt(p) > 0 && !p.standPending).sort((a, b) => a.seat! - b.seat!);
    if (players.length < 2) return 'players';
    if (players.some(p => dealt(p) > MAX_TABLE_CHIPS) || players.reduce((sum, p) => sum + dealt(p), 0) > MAX_TABLE_CHIPS) return 'chip_limit';
    let dealerIndex = players.findIndex(p => p.seat! > room.dealerSeat);
    if (dealerIndex < 0) dealerIndex = 0;
    const hand = new HoldemHand(players.map(p => ({ id: p.id, nickname: p.nickname, stack: dealt(p) })),
      { dealerIndex, number: room.handNumber + 1, turnMs: options.turnMs ?? room.settings.turnSeconds * 1000, smallBlind: room.settings.smallBlind, bigBlind: room.settings.bigBlind, runoutMs: options.runoutMs, riverSqueezeMs: options.riverSqueezeMs, deck: options.deck?.() });
    options.faultHook?.('next_hand_built');
    const seeds = new Map(players.map(p => [p.id, dealt(p)]));
    applyRebuys(room);
    if (players.some(p => p.stack !== seeds.get(p.id))) throw new Error('Held grants did not match the dealt stacks');
    cancelNextHand(room);
    room.handNumber = hand.number;
    room.fault = undefined;
    room.startingStacks = Object.fromEntries(players.map(p => [p.id, p.stack]));
    room.handSeats = Object.fromEntries(players.map(p => [p.id, p.seat!]));
    room.preActions = []; // reservations never carry over to a new hand
    room.rabbit = undefined; room.handEndedAt = undefined; room.nextHandDue = undefined; // rabbit/wait state belongs to the settled hand only
    room.preActionSeen = [];
    room.handAccounts=Object.fromEntries(players.filter(p=>p.accountId).map(p=>[p.id,p.accountId!]));
    room.hand = hand;
    room.dealerSeat = players[dealerIndex].seat!;
    for (const member of room.players) member.seatRestore = undefined;
    return 'started';
  }
  const CHIP_LIMIT_START = '보유 칩이 테이블 칩 한도(' + MAX_TABLE_CHIPS.toLocaleString('en-US') + '칩)를 넘는 참가자가 있어 판을 시작할 수 없어요. 해당 참가자가 자리에서 일어나거나 방장이 칩을 초기화해 주세요.';
  /** Seats, stacks, held grants and the hand on the table: what a failed next-hand start depended on. */
  function faultSignature(room: Room) {
    return JSON.stringify([room.hand?.id ?? null, room.hand?.revision ?? null, room.chipRevision, room.settingsRevision,
      room.players.map(p => [p.id, p.seat, p.stack, p.pendingRebuy ?? 0, p.standPending ?? null])]);
  }
  const errorRefKey = randomBytes(32);
  /**
   * FT-BUG-027: a recoverable failure of one room's timer (or disconnect handling). The room's game timers
   * stop, the failure is logged with where it happened, members are told, and the room waits for a real
   * change before the next hand is tried again. Other rooms and the process keep running. Fatal storage
   * failures never reach here: persist()/recordResult() stop the server through onFatal as before.
   */
  function roomFailed(room: Room, where: string, error: unknown, reason = 'exception') {
    if (stopping || rooms.get(room.code) !== room) return;
    try {
      const err = error instanceof Error ? error : undefined;
      const entry = logRecord({ event: 'room_error', where, reason, roomRef: createHmac('sha256', errorRefKey).update(room.code).digest('hex').slice(0, 16),
        handRef: handRef(room.hand?.id), street: room.hand?.timingSnapshot().street, players: room.players.length,
        errorName: err?.name ?? typeof error, errorMessage: redactSecrets(err?.message ?? '').slice(0, 200),
        errorAt: stackFrames(err?.stack).slice(0, 400) }, 'error');
      (options.roomError ?? (e => console.error(JSON.stringify(e))))(entry);
    } catch { /* Logging never changes the room. */ }
    timerCleared(room, 'turn', 'room_error'); clearTimeout(room.turnTimer); room.turnTimer = undefined;
    clearTimeout(room.offlineTimer); room.offlineTimer = undefined;
    cancelNextHand(room, 'room_error');
    room.fault = { where, reason, signature: faultSignature(room), at: Date.now() };
    const message = reason === 'chip_limit' ? CHIP_LIMIT_START
      : where === 'next_hand' ? '서버 오류로 다음 판을 시작하지 못했어요. 자리나 칩이 바뀌면 다시 시도해요.'
      : '서버 오류로 이 방의 게임 진행이 멈췄어요. 다음 행동이나 자리 변경 때 다시 이어집니다.';
    // R711-R3-01: telling members is kept apart from settling. This path never copies a result (no
    // confirmSettlement/recordResult here, so no unprotected retry inside error handling): it saves the room
    // as it is (class A: unchanged, an owed result stays owed) and only then shows it. A room whose result is
    // still owed is not shown (its today's results would lag); the error message is enough until the retry.
    let saved = false;
    try { saved = persist(); } catch { /* not saved: the store keeps the last trustworthy state */ }
    if (!saved) return; // storage failure: onFatal already ran (class C)
    try {
      relay(room, { type: 'error', code: 'GAME_ERROR', message, recoverable: true });
      if (!resultOwed(room)) for (const member of room.players) if (member.socket) send(member.socket, { type: 'room', room: snapshot(room, member.id) });
    } catch { /* A send failure is a connection matter; the room is already saved and marked failed. */ }
  }
  /** Everything that defines the room's game: its checkpoint plus which hand result was copied to members. */
  function gameState(room: Room) { return JSON.stringify([roomCheckpoint(room), room.settledHandId ?? null]); }
  /**
   * FT-BUG-027 (R711-01): run one room operation (timer body, disconnect sync, restart rerun, game command).
   * A throw is classified by comparing the room with its state before the operation:
   *  A. unchanged (hand operations roll themselves back) → recoverable room error (roomFailed);
   *  B. changed (or a hand that could not roll back) → integrity not guaranteed → the room is stopped with its
   *     last saved state (roomQuarantined);
   *  C. storage failures never throw here: persist()/recordResult() stop the server through onFatal.
   * Returns the error for the caller (game commands answer the sender), or undefined on success.
   */
  function roomOperation(room: Room, where: string, run: () => void, report = true): unknown {
    if (stopping || room.quarantine) return undefined;
    let before: string;
    try { before = gameState(room); }
    catch (error) { roomQuarantined(room, where, error, undefined); return error; }
    try { run(); return undefined; }
    catch (error) {
      if (stopping || rooms.get(room.code) !== room) return error;
      let unchanged = false;
      // R711-R2-03: a hand whose rollback failed is never "unchanged", whatever it serializes to.
      try { unchanged = !(error instanceof HandIntegrityError) && !room.hand?.untrusted && gameState(room) === before; } catch { /* not even serializable: class B */ }
      if (!unchanged) roomQuarantined(room, where, error, (JSON.parse(before) as [LobbyCheckpoint['rooms'][number]])[0]);
      else if (report) roomFailed(room, where, error);
      return error;
    }
  }
  /** Run a room timer body as one room operation; a throw never reaches the process. */
  function guarded(room: Room, where: string, run: () => void): () => void {
    return () => { roomOperation(room, where, run); };
  }
  const ROOM_SUSPENDED = '서버 오류로 이 방의 진행을 멈췄어요. 칩과 기록은 오류 직전 상태로 보존되며 서버 점검 후 이어집니다.';
  /** R1 (C91-02): why a join with a game invite was refused (the invite is over in every case). */
  const INVITE_REFUSED: Record<JoinRefusal, string> = {
    unavailable: '초대가 더 이상 유효하지 않아요.', expired: '초대 시간이 지났어요.', not_friend: '친구인 사용자만 초대로 입장할 수 있어요.',
    busy: '이미 다른 방에 있어요.', full: '방이 가득 찼어요.',
  };
  /**
   * Class B (see roomOperation): stop the room and keep its last trustworthy state for checkpoints.
   * R711-R2-01: that state is the room as last *saved*, not the memory before the failed operation. A saved
   * settlement may already be referred to by the statistics database (recorded only after the save), so a
   * stopped room never goes back past it. Without a store nothing was ever durable: the pre-operation state is kept.
   */
  function roomQuarantined(room: Room, where: string, error: unknown, saved: LobbyCheckpoint['rooms'][number] | undefined) {
    if (stopping || room.quarantine) return;
    const durable = options.store ? (() => { try { return options.store!.load()?.rooms.find(r => r.code === room.code); } catch { return undefined; } })() : undefined;
    const fallback = durable ?? saved;
    try {
      const err = error instanceof Error ? error : undefined;
      (options.roomError ?? (e => console.error(JSON.stringify(e))))(logRecord({ event: 'room_error', where, reason: 'integrity', roomRef: createHmac('sha256', errorRefKey).update(room.code).digest('hex').slice(0, 16),
        handRef: handRef(room.hand?.id), players: room.players.length, kept: fallback ? 'previous_state' : 'none',
        errorName: err?.name ?? typeof error, errorMessage: redactSecrets(err?.message ?? '').slice(0, 200),
        errorAt: stackFrames(err?.stack).slice(0, 400) }, 'error'));
    } catch { /* Logging never changes the room. */ }
    timerCleared(room, 'turn', 'room_quarantine'); clearTimeout(room.turnTimer); room.turnTimer = undefined;
    clearTimeout(room.offlineTimer); room.offlineTimer = undefined; clearTimeout(room.recoveryTimer);
    cancelNextHand(room, 'room_quarantine');
    for (const member of room.players) { clearTimeout(member.expiry); clearSeatHold(member); }
    room.quarantine = { saved: fallback, where, at: Date.now() };
    if (!fallback && options.store) {
      // No trustworthy state of this room exists anywhere: class C, the existing fatal policy.
      stop(); console.error(JSON.stringify(logRecord({ event: 'room_state_lost' }, 'error'))); options.onFatal?.(); return;
    }
    try { relay(room, { type: 'error', code: 'GAME_ERROR', message: ROOM_SUSPENDED, recoverable: false }); } catch { /* already recorded */ }
    persist();
  }
  function scheduleNextHand(room: Room) {
    if (room.quarantine) { cancelNextHand(room, 'room_quarantine'); return; }
    // R711-01: a recoverable failure stopped a running hand's timers (class A, nothing changed). When the room
    // changes (seat, chips, connection), the hand's timers are armed again through one guarded sync.
    if (room.fault && room.hand && !room.hand.complete) {
      if (room.fault.signature === faultSignature(room)) return;
      room.fault = undefined;
      roomOperation(room, 'resume', () => syncGame(room));
      return;
    }
    if (!room.hand?.complete || seated(room).filter(p => p.stack > 0).length < 2) {
      cancelNextHand(room);
      return;
    }
    // FT-BUG-027: after a failed start, wait for a real change instead of retrying the same failure.
    if (room.fault) {
      if (room.fault.signature === faultSignature(room)) { cancelNextHand(room, 'room_fault'); return; }
      room.fault = undefined;
    }
    // Reveals and duplicate broadcasts must not extend the result/reveal window.
    if (room.nextHandTimer) return;
    if (seated(room).filter(p => p.socket && p.stack > 0).length < 2) return;
    const handId = room.hand.id, now = Date.now();
    // Before the settled hand's confirmed time, that time stands: a shortage and a return never shorten
    // (or restart) it. Once it has passed, the existing policy is unchanged: a kept deadline (players only
    // disconnected) starts at once; a cleared one (seat shortage) waits a fresh base wait from now.
    const due = room.nextHandDue;
    if (due !== undefined && due > now) room.nextHandAt = due;
    else room.nextHandAt ??= now + (options.nextHandMs ?? 5_000);
    const nextHandDelay = Math.max(1, room.nextHandAt - Date.now());
    room.nextHandTimer = setTimeout(timed(room, 'next', 'next_hand', nextHandDelay, guarded(room, 'next_hand', () => {
      room.nextHandTimer = undefined;
      if (stopping || rooms.get(room.code) !== room || room.hand?.id !== handId || !room.hand.complete) return;
      if (startNextHand(room) === 'chip_limit') { roomFailed(room, 'next_hand', undefined, 'chip_limit'); return; }
      syncGame(room);
    })), nextHandDelay);
    room.nextHandTimer.unref();
  }
  /** A settled hand whose result is not yet in the statistics database and today's results (R711-R2-01). */
  const resultOwed = (room: Room) => !!room.hand?.complete && room.scoredHandId !== room.hand.id;
  /**
   * R711-R2-01: copy a settled hand's result to the statistics database and today's results. Called only
   * once the checkpoint holding that settled hand has been saved (confirmSettlement, restart), so the database
   * never refers to a settlement a checkpoint can still undo. Everything is derived from the saved hand
   * (starting stacks, final stacks, payouts), so a repeat after a crash writes the same result: the database
   * accepts an identical repeat and refuses a different result for the same hand (STATS_CONFLICT → the room
   * stops, never silently ignored). Returns false when the room or the server stopped.
   */
  function recordResult(room: Room): boolean {
    const hand = room.hand;
    if (!hand?.complete || room.scoredHandId === hand.id) return true;
    const results:AccountResult[]=hand.players.flatMap(p=>{
      const accountId=room.handAccounts?.[p.id],starting=room.startingStacks?.[p.id];
      return accountId && starting!==undefined?[{accountId,netChips:p.stack-starting,won:hand.viewFor('').payouts.some(win=>win.playerId===p.id&&win.amount>0)}]:[];
    });
    // R711-R3-01: today's results for this hand are computed on a copy, apart from the room. The room's
    // results and the "copied" mark (scoredHandId) change together at the very end, in two plain assignments
    // that cannot throw: a failure anywhere before leaves the room exactly as saved (result still owed), and
    // the retry computes the same rows again from the saved hand (no row missing, none counted twice).
    const daily = dailyWith(room, hand);
    options.faultHook?.('before_stats');
    try{options.recordHand?.(hand.id,results);}catch(error){
      if ((error as { code?: unknown })?.code === 'STATS_CONFLICT') { roomQuarantined(room, 'stats_conflict', error, undefined); return false; }
      stop();console.error(JSON.stringify(logRecord({event:'stats_persistence_failed'}, 'error')));options.onFatal?.();return false;
    }
    options.faultHook?.('stats_recorded');
    options.faultHook?.('before_commit');
    room.daily = daily;
    room.scoredHandId = hand.id;
    return true;
  }
  /** Today's results with one settled hand added, built on copies: the room's own rows are never touched. */
  function dailyWith(room: Room, hand: HoldemHand): Room['daily'] {
    const date = today();
    const players = room.daily.date === date ? room.daily.players.map(row => ({ ...row })) : [];
    const payouts = hand.viewFor('').payouts;
    for (const p of hand.players) {
      const starting = room.startingStacks?.[p.id];
      if (starting === undefined) continue; // Legacy checkpoints have no trustworthy hand baseline.
      options.faultHook?.('daily_row');
      let row = players.find(r => r.playerId === p.id);
      if (!row) { row = { playerId:p.id, nickname:p.nickname, hands:0, wins:0, netChips:0 }; players.push(row); }
      row.hands++;
      // R711-03: added exactly; a total beyond the safe integer range moves to netChipsText (never rounded).
      const total = exactNetChips(row) + BigInt(p.stack - starting);
      delete row.netChips; delete row.netChipsText;
      Object.assign(row, netChipsWire(total));
      if (payouts.some(win => win.playerId === p.id && win.amount > 0)) row.wins++;
    }
    options.faultHook?.('daily_computed');
    return { date, players };
  }
  /**
   * R711-R2-01: the settlement commit. The checkpoint holding the settled hand is saved first: that save is
   * the moment a result becomes final (balances, payouts, review). Only then is the result copied to the
   * statistics database and today's results, and the room saved again. A crash between the two saves leaves
   * a saved settled hand with its result owed (scoredHandId ≠ hand id): the restart copies the same result.
   * False = nothing may be sent (the server or the room stopped).
   */
  function confirmSettlement(room: Room): boolean {
    if (!persist()) return false;
    if (!resultOwed(room)) return true;
    // R711-R3-01: a throw here leaves the room exactly as saved (results are committed only at the end of
    // recordResult, and the database accepts the identical repeat) and reaches the caller's room operation,
    // which classifies it as always (A/B). Nothing is sent and the result stays owed for the next try.
    if (!recordResult(room) || stopping || room.quarantine) return false;
    return persist();
  }
  function syncGame(room: Room) {
    if (room.quarantine) return;
    if (room.fault && room.hand && !room.hand.complete) room.fault = undefined; // this sync arms the hand's timers again
    timerCleared(room, 'turn', 'resync');
    clearTimeout(room.turnTimer);
    clearTimeout(room.offlineTimer); room.offlineTimer = undefined;
    let settledNow: string | undefined;
    autoActOffline(room);
    room.preActions = prunePreActions(room.preActions, room.hand);
    scheduleOfflineGrace(room);
    if (!room.recoveryUntil || Date.now() >= room.recoveryUntil) room.hand?.skipDisconnectedSqueeze(room.players.filter(p => p.socket).map(p => p.id));
    if (room.hand) {
      // Copy hand stacks to members until the hand's result has been copied once. After that the
      // members own their balance again (a rebuy applied after the hand must not be overwritten).
      if (room.settledHandId !== room.hand.id) {
        for (const p of room.hand.players) {
          const member = room.players.find(m => m.id === p.id);
          if (member) { member.stack = p.stack; continue; }
          // A departed all-in player can still win: keep the kept balance exact (assignment, never added twice).
          const accountId = room.handAccounts?.[p.id], entry = accountId ? room.chipLedger[accountId] : undefined;
          if (entry && entry.playerId === p.id) entry.stack = p.stack;
        }
        if (room.hand.complete) { room.settledHandId = room.hand.id; settledNow = room.hand.id; room.handEndedAt = Date.now(); room.nextHandDue = room.handEndedAt + (options.nextHandMs ?? 5_000); options.faultHook?.('hand_settled'); }
      }
      if (!room.hand.complete && room.hand.deadline !== null) {
        const turnDelay = Math.max(1, room.hand.deadline - Date.now());
        const timedHand = room.hand, timedRevision = timedHand.revision;
        room.turnTimer = setTimeout(timed(room, 'turn', () => timerKind(room), turnDelay, guarded(room, 'turn_timeout', () => timeoutTurn(room, timedHand, timedRevision))), turnDelay);
        room.turnTimer.unref();
      }
    }
    if(room.hand?.complete) {
      room.reviews ??= [];
      const saved = saveReview(room.hand);
      const existing = room.reviews.findIndex(r=>r.public.hand.id===room.hand!.id);
      if(existing>=0) room.reviews[existing]=saved;
      else room.reviews.unshift(saved);
      room.reviews = room.reviews.slice(0,10);
      options.faultHook?.('review_saved');
    }
    // R711-R2-01: the result is copied to statistics only after this state is saved (broadcast → confirmSettlement).
    settleStanding(room);
    applyRebuys(room);
    if (settledNow) auditChips(room, settledNow);
    scheduleNextHand(room);
    broadcast(room);
    // Memberships whose grace ran out while they were still in a hand leave now that it is over.
    for (const member of room.players.filter(m => !m.socket && m.expiresAt !== undefined && m.expiresAt <= Date.now() && !inCurrentHand(room, m))) remove(room, member);
  }
  // roomChips (chips.ts): members, their held grants and valid kept balances, outside a running pot.
  function expectChips(room: Room, delta: number) { if (room.chipExpected !== undefined) room.chipExpected += delta; }
  /** A legitimate reset of everyone's chips: the expected total starts again from what is there now. */
  function rebaseChips(room: Room, reason: string) {
    room.chipExpected = roomChips(room);
    seatLog.emit('chip_audit', room.code, { phase: 'baseline', reason, expected: room.chipExpected });
  }
  /** Once per settled hand: a surplus means chips were created (e.g. a grant applied twice), a shortfall means chips were lost. */
  function auditChips(room: Room, handId: string) {
    const actual = roomChips(room);
    if (room.chipExpected === undefined) { room.chipExpected = actual; seatLog.emit('chip_audit', room.code, { phase: 'baseline', reason: 'restored', expected: actual }); return; }
    const expected = room.chipExpected, delta = actual - expected;
    seatLog.emit('chip_audit', room.code, { phase: 'hand', handRef: handRef(handId), players: room.players.length, expected, actual, delta, ok: delta === 0,
      kind: delta > 0 ? 'excess' : delta < 0 ? 'missing' : undefined }, delta === 0 ? 'info' : 'error');
    if (delta !== 0) room.chipExpected = actual; // report once; later hands are measured from here
  }
  /** Held grants of members no longer in a running hand are added now (logged per member). */
  function applyRebuys(room: Room) {
    const held = room.players.filter(m => m.pendingRebuy).map(m => [m, m.pendingRebuy!] as const);
    if (!held.length) return;
    if (applyPendingRebuys(room, m => inCurrentHand(room, m as Member))) options.faultHook?.('rebuys_applied');
    for (const [m, amount] of held) if (!m.pendingRebuy) seatLog.emit('rebuy', room.code, { phase: 'applied', accountRef: seatLog.accountRef(m.accountId), amount });
  }
  /** Transport loss confirmed by the server (close/heartbeat), or still offline after restart recovery. */
  function confirmedOffline(room: Room, member: Member) {
    if (member.socket) return false;
    if (member.offlineConfirmed) return Date.now() - (member.offlineAt ?? 0) >= offlineGraceMs;
    return room.recoveryUntil !== undefined && Date.now() >= room.recoveryUntil;
  }
  /** The current actor dropped less than 2 s ago: come back when the grace ends (cancelled by any resync). */
  function scheduleOfflineGrace(room: Room) {
    const hand = room.hand, id = hand && !hand.complete ? hand.actorId : null;
    const member = id && hand!.legalFor(id) ? room.players.find(p => p.id === id) : undefined;
    if (!member || member.socket || !member.offlineConfirmed) return;
    const remaining = (member.offlineAt ?? 0) + offlineGraceMs - Date.now();
    if (remaining <= 0) return;
    room.offlineTimer = setTimeout(guarded(room, 'offline_grace', () => { room.offlineTimer = undefined; if (!stopping && rooms.get(room.code) === room) syncGame(room); }), remaining);
    room.offlineTimer.unref();
  }
  /**
   * A disconnected player's betting turn is played at once: check if allowed, otherwise fold.
   * Uses the normal action path, so pots, side pots, order and payouts follow the usual rules.
   * Each action needs the player to be the current actor, so a turn can never be played twice.
   */
  function autoActOffline(room: Room) {
    const hand = room.hand;
    for (let guard = 0; hand && !hand.complete && guard < 64; guard++) {
      // Re-evaluate after EVERY action, before checking connectivity or its grace timer.
      room.preActions = runPreActions(room.preActions, hand, (r, action) => {
        const member = room.players.find(p => p.id === r.playerId);
        seatLog.emit('pre_action', room.code, { accountRef: seatLog.accountRef(member?.accountId), handRef: handRef(r.handId), reserved: r.action, action, connected: !!member?.socket });
      });
      const id = hand.actorId, legal = id ? hand.legalFor(id) : null;
      const member = id ? room.players.find(p => p.id === id) : undefined;
      if (!id || !legal || !member || !confirmedOffline(room, member)) return;
      const action = legal.canCheck ? 'check' : 'fold';
      hand.act(id, action);
      seatLog.emit('auto_action', room.code, { accountRef: seatLog.accountRef(member.accountId), handRef: handRef(hand.id), action,
        offlineMs: member.offlineAt !== undefined ? Date.now() - member.offlineAt : undefined, afterRestart: !member.offlineConfirmed });
    }
  }
  /** Ignore a queued timeout from a superseded action opportunity. */
  function timeoutTurn(room: Room, hand: HoldemHand, revision: number) {
    if (stopping || rooms.get(room.code) !== room || room.hand !== hand || hand.revision !== revision || hand.complete) return;
    if (!prunePreActions(room.preActions, hand).some(r => r.handId === hand.id && r.playerId === hand.actorId)) hand.timeout();
    syncGame(room);
  }
  /** Socket gone: keep membership for the grace period and the seat for the hold. */
  function markOffline(room: Room, member: Member, confirmed: boolean) {
    member.socket = undefined;
    member.offlineConfirmed = confirmed || undefined;
    member.offlineAt = confirmed ? Date.now() : undefined;
    member.expiresAt = Date.now() + seatRetentionMs;
    scheduleExpiry(room, member);
    holdSeat(room, member);
    presence?.touch([member.accountId]);
  }
  /**
   * The same account signed in again (other device or browser) and is coming back to this room:
   * the membership moves to the new login. The old socket is closed and, because member.socket no
   * longer points at it, anything it still sends is dropped before it can touch the room.
   */
  function takeOver(room: Room, member: Member, loginId: string | undefined, next: WebSocket) {
    const old = member.socket;
    member.loginId = loginId;
    noteLogin(member.accountId, loginId);
    seatLog.emit('membership_takeover', room.code, { accountRef: seatLog.accountRef(member.accountId), previousConnected: !!old, seat: member.seat });
    if (!old) return;
    markOffline(room, member, false);
    replaceSocket(old, next, 4003, 'Account replaced');
  }
  /** Still dealt into an unfinished hand: the seat must stay until that hand settles. */
  function inCurrentHand(room: Room, member: Member) {
    return !!room.hand && !room.hand.complete && room.hand.players.some(p => p.id === member.id);
  }
  /** Release seats that were waiting for the hand to end. Chips stay with the member. */
  function settleStanding(room: Room) {
    for (const member of room.players) if (member.standPending && member.seat !== null && !inCurrentHand(room, member)) {
      const seat = member.seat, reason = member.standPending;
      releaseSeat(member);
      seatLog.emit('seat_released', room.code, { accountRef: seatLog.accountRef(member.accountId), seat, reason, stack: member.stack });
    }
  }
  function clearSeatHold(member: Member) { clearTimeout(member.seatHold); member.seatHold = undefined; }
  function expireSeatHold(member: Member) {
    member.seatHeldUntil = undefined;
    if (member.seat !== null && !member.standPending) member.standPending = 'expired';
  }
  function scheduleSeatHold(room: Room, member: Member) {
    clearSeatHold(member);
    if (member.seatHeldUntil === undefined) return;
    member.seatHold = setTimeout(guarded(room, 'seat_hold', () => {
      member.seatHold = undefined;
      if (stopping || member.socket || rooms.get(room.code) !== room || !room.players.includes(member) || member.seatHeldUntil === undefined) return;
      if (member.seatHeldUntil > Date.now()) { scheduleSeatHold(room, member); return; }
      expireSeatHold(member);
      seatLog.emit('seat_hold', room.code, { phase: 'expired', accountRef: seatLog.accountRef(member.accountId), seat: member.seat, inHand: inCurrentHand(room, member) });
      syncGame(room);
    }), Math.max(1, member.seatHeldUntil - Date.now()));
    member.seatHold.unref();
  }
  /** Transport lost: hold the seat for the same account (server clock). */
  function holdSeat(room: Room, member: Member) {
    if (member.seat === null || member.standPending) return;
    member.seatHeldUntil = Date.now() + seatHoldMs;
    scheduleSeatHold(room, member);
    seatLog.emit('seat_hold', room.code, { phase: 'started', accountRef: seatLog.accountRef(member.accountId), seat: member.seat, holdMs: seatHoldMs });
  }
  /** Same account back: inside the hold the seat returns without approval; after it, the release goes ahead. */
  function reclaimSeat(room: Room, member: Member) {
    clearSeatHold(member);
    if (member.seatHeldUntil === undefined) return;
    const within = member.seatHeldUntil > Date.now(), leftMs = member.seatHeldUntil - Date.now();
    if (within) {
      member.seatHeldUntil = undefined;
      if (member.seat !== null) member.seatRestore = { seat: member.seat, stack: member.stack, at: Date.now() };
    } else expireSeatHold(member);
    seatLog.emit('seat_hold', room.code, { phase: within ? 'reclaimed' : 'expired_on_return', accountRef: seatLog.accountRef(member.accountId), seat: member.seat, leftMs: Math.max(0, leftMs) });
    settleStanding(room);
  }
  /** One-time restore of a departed account's balance in this room. */
  function takeLedger(room: Room, accountId: string) {
    const entry = room.chipLedger[accountId];
    if (!entry) return undefined;
    delete room.chipLedger[accountId];
    if (entry.settingsRevision !== room.chipRevision) return undefined; // stale: not counted since the chip reset
    if (room.players.some(p => p.id === entry.playerId)) { expectChips(room, -(entry.stack + (entry.extra ?? 0))); return undefined; }
    return entry;
  }
  function scheduleExpiry(room: Room, member: Member) {
    clearTimeout(member.expiry);
    const remaining = (member.expiresAt ?? Infinity) - Date.now();
    member.expiry = setTimeout(guarded(room, 'membership_expiry', () => {
      if (stopping || member.socket || rooms.get(room.code) !== room || !room.players.includes(member)) return;
      if ((member.expiresAt ?? Infinity) > Date.now()) { scheduleExpiry(room, member); return; }
      // Still in a running hand: leave once it is over (syncGame), never by folding mid-hand.
      if (inCurrentHand(room, member)) return;
      remove(room, member);
    }), Math.max(1, remaining));
    member.expiry.unref();
  }
  function remove(room: Room, member: Member) {
    try { removeMember(room, member); } finally { presence?.touch([member.accountId]); }
  }
  function removeMember(room: Room, member: Member) {
    if (rooms.get(room.code) !== room || !room.players.includes(member)) return;
    // R711-R2-02: a stopped room's memory is not trustworthy: no departure, settlement, ledger or statistics
    // change and no deletion. Its saved state stays as it is for the restart.
    if (room.quarantine) return;
    room.hand?.depart(member.id);
    const handPlayer = room.hand?.players.find(p => p.id === member.id);
    if (handPlayer && room.settledHandId !== room.hand!.id) member.stack = handPlayer.stack;
    // The balance outlives the membership: the same account rejoining this room gets it back once.
    if (member.accountId) room.chipLedger[member.accountId] = { playerId: member.id, stack: member.stack, settingsRevision: room.chipRevision, savedAt: Date.now(),
      ...(member.pendingRebuy ? { extra: member.pendingRebuy } : {}), ...(member.paidIn !== undefined ? { paidIn: member.paidIn } : {}) };
    else expectChips(room, -(member.stack + (member.pendingRebuy ?? 0))); // no account, no kept balance: these chips leave the room
    dropMemberRebuys(room, member.id);
    clearTimeout(member.expiry);
    clearSeatHold(member);
    room.players = room.players.filter(p => p !== member);
    dropMemberRequests(room, member.id);
    // The last member leaving may have settled the hand: that result is saved and recorded before the room goes.
    if (room.players.length === 0 && resultOwed(room) && !confirmSettlement(room)) return;
    if (room.players.length === 0) { clearTimeout(room.recoveryTimer); clearTimeout(room.offlineTimer); timerCleared(room, 'turn', 'room_closed'); clearTimeout(room.turnTimer); cancelNextHand(room, 'room_closed'); rooms.delete(room.code); persist(); return; }
    if (room.hostId === member.id) {
      room.hostId = (room.players.find(p => p.socket) ?? room.players[0]).id;
    }
    syncGame(room);
  }

  /** One page of chat: seq n is at index n-1 within a session, so a page is a slice (never the whole chat at once). */
  function chatPage(room: Room, before?: number): ServerMessage {
    const end = before === undefined ? room.chat.length : Math.min(room.chat.length, Math.max(0, before - 1));
    const start = Math.max(0, end - CHAT_PAGE_SIZE);
    return { type: 'chatPage', session: room.chatSession, messages: room.chat.slice(start, end), hasMore: start > 0, ...(before !== undefined ? { before } : {}) };
  }
  function reject(socket: WebSocket, request: Extract<ServerMessage, { type: 'requestRejected' }>['request'], reason: string) {
    send(socket, { type: 'requestRejected', request, reason });
  }
  /** Message to everyone in the room without saving or a full snapshot: chat never waits for, or delays, game state. */
  function relay(room: Room, message: ServerMessage) {
    for (const member of room.players) if (member.socket) send(member.socket, message);
  }
  /** Seat shown for a member's reactions: the current seat, or the seat of the hand being shown. */
  function reactionSeat(room: Room, member: Member) {
    if (member.seat !== null) return member.seat;
    return room.hand && room.handSeats?.[member.id] !== undefined && room.hand.players.some(p => p.id === member.id) ? room.handSeats[member.id] : null;
  }
  /**
   * Rabbit requests are accepted until 8 s after the hand ended (and while that hand is still on the
   * table). This window is separate from when the next hand actually starts, which also needs players.
   */
  function rabbitDeadline(room: Room) {
    return (room.handEndedAt ?? 0) + (options.rabbitWaitMs ?? 8_000);
  }
  function handleSocial(room: Room, member: Member, socket: WebSocket, input: Extract<ClientMessage, { type: 'chat' | 'chatHistory' | 'reaction' | 'rabbitHunt' | 'showCard' | 'setShownCards' | 'handReview' }>) {
    const now = Date.now();
    if (input.type === 'handReview') {
      // Only saved hands of this room, built for this member: own hole cards plus cards made public.
      const saved = (room.reviews ?? []).find(r => r.public.hand.id === input.handId);
      if (!saved) { reject(socket, 'handReview', 'not_found'); return; }
      if (input.knownRevision === saved.public.hand.revision) { send(socket, { type: 'handReviewNotModified', handId: input.handId, revision: saved.public.hand.revision }); return; }
      send(socket, { type: 'handReview', review: reviewFor(saved, member.id) });
      return;
    }
    if (input.type === 'chat') {
      const text = cleanChat(input.text);
      if (!text) { reject(socket, 'chat', 'invalid'); return; }
      const recent = (member.chatTimes ?? []).filter(t => now - t < 1000);
      if (recent.length >= (options.chatRatePerSecond ?? 2)) { member.chatTimes = recent; reject(socket, 'chat', 'rate'); return; }
      member.chatTimes = [...recent, now];
      const message: ChatMessage = { seq: (room.chat.at(-1)?.seq ?? 0) + 1, senderId: member.id, nickname: member.nickname, text, at: now };
      room.chat.push(message);
      relay(room, { type: 'chat', message });
      return;
    }
    if (input.type === 'chatHistory') { send(socket, chatPage(room, input.before)); return; }
    if (input.type === 'reaction') {
      if (member.reactionAt !== undefined && now - member.reactionAt < REACTION_COOLDOWN_MS) { reject(socket, 'reaction', 'cooldown'); return; }
      const fromSeat = reactionSeat(room, member);
      if (fromSeat === null) { reject(socket, 'reaction', 'not_seated'); return; }
      let toSeat: number | undefined;
      if (input.targetId !== undefined) {
        const target = room.players.find(p => p.id === input.targetId);
        const seat = target && target !== member ? reactionSeat(room, target) : null;
        if (seat === null) { reject(socket, 'reaction', 'target'); return; }
        toSeat = seat;
      }
      member.reactionAt = now;
      relay(room, { type: 'reaction', reaction: { id: randomUUID(), kind: input.kind, fromId: member.id, fromSeat, ...(toSeat !== undefined ? { targetId: input.targetId, toSeat } : {}), at: now } });
      return;
    }
    const hand = room.hand;
    if (!hand || hand.id !== input.handId) { reject(socket, input.type, 'stale_hand'); return; }
    if (!hand.complete || room.settledHandId !== hand.id) { reject(socket, input.type, 'not_settled'); return; }
    if (input.type === 'showCard') {
      if (!hand.canShowCard(member.id, input.index)) { reject(socket, 'showCard', 'not_allowed'); return; }
      hand.showCard(member.id, input.index);
      // Shown cards go to everyone (and the saved review) through the normal snapshot; the wait is not extended.
      syncGame(room);
      return;
    }
    if (input.type === 'setShownCards') {
      // FT-UI-026: own cards only (the member comes from the socket), this settled hand only. Requests from one socket are
      // applied in order; a request that changes nothing (repeat) is dropped without a new revision or sound.
      const recent = (member.showTimes ?? []).filter(t => now - t < 1000);
      if (recent.length >= (options.showRatePerSecond ?? 12)) { member.showTimes = recent; reject(socket, 'setShownCards', 'rate'); return; }
      member.showTimes = [...recent, now];
      let changed: boolean;
      try { changed = hand.setShownCards(member.id, input.indexes, input.shown); } catch { reject(socket, 'setShownCards', 'not_allowed'); return; }
      if (changed) syncGame(room); // the wait for the next hand is not extended
      return;
    }
    const cards = hand.rabbitCards();
    if (!cards) { reject(socket, 'rabbitHunt', 'board_complete'); return; }
    if (room.handEndedAt === undefined || now >= rabbitDeadline(room)) { reject(socket, 'rabbitHunt', 'closed'); return; }
    const rabbit = room.rabbit?.handId === hand.id ? room.rabbit : (room.rabbit = { handId: hand.id, extended: false, requesters: [] });
    if (!rabbit.requesters.includes(member.id)) rabbit.requesters.push(member.id);
    // Only the requester gets the cards; nobody learns who asked.
    send(socket, { type: 'rabbit', handId: hand.id, cards });
    if (rabbit.extended) return;
    rabbit.extended = true;
    // The first valid request extends the confirmed wait once, to 8 s after the hand ended (never from
    // the request time, never beyond 8 s by repeated requests). It is kept through timer cancellations.
    const extendedAt = room.handEndedAt + (options.rabbitWaitMs ?? 8_000);
    room.nextHandDue = Math.max(room.nextHandDue ?? 0, extendedAt);
    if (room.nextHandTimer && room.nextHandAt !== undefined && room.nextHandAt < room.nextHandDue) {
      cancelNextHand(room, 'rabbit_extended'); // the old timer is cleared before the new one: never two next-hand timers
      scheduleNextHand(room);
      broadcast(room);
    }
  }

  wss.on('connection', (socket, request) => {
    const openedAt = Date.now();
    connections.set(socket, {connectionId: randomUUID()});
    transportTiming.set(socket, {pongAt: openedAt});
    diagnostic(socket, 'ws_open', {connections: wss.clients.size});
    // Register before admission checks so rejected connections also have close diagnostics.
    socket.on('close', (code, reason) => diagnostic(socket, 'ws_close', {
      code, reason: safeCloseReason(reason.toString()), durationMs: Date.now() - openedAt,
      connections: wss.clients.size,
    }));
    socket.on('error', () => terminateSocket(socket, 'socket_error'));
    send(socket, {type: 'connection', serverId, connectionId: connections.get(socket)!.connectionId});
    if (stopping || wss.clients.size > (options.maxConnections ?? 240)) { closeSocket(socket, 1013, 'Server busy'); return; }
    const ip = clientIp(request.socket.remoteAddress, request.headers['x-forwarded-for'], options.trustedProxies ?? []);
    const count = connectionsByIp.get(ip) ?? 0;
    // 7-3-3 A1: 60 per address (was 24): one Wi-Fi of 10 players + spectators, with the old sockets a network blip leaves
    // behind until the 15 s transport ping drops them. MAX_CONNECTIONS (240) stays the server-wide cap.
    if (count >= (options.maxConnectionsPerIp ?? 60)) { closeSocket(socket, 1013, 'Too many connections'); return; }
    connectionsByIp.set(ip, count + 1);
    diagnostic(socket, 'ws_admitted', {connectionsForIp: count + 1});
    alive.add(socket);
    let membership: { room: Room; member: Member } | undefined;
    /** 9-1: this connection is its account's presence connection (no room); the identity it registered with. */
    let presenceOwner: { accountId: string; loginId: string } | undefined;
    let messages = 0, heartbeats = 0;
    let windowStart = Date.now();
    // FT-BUG-033: set once this socket's auth was definitely refused. From then on it is no member's socket, gets no
    // room data and none of its requests (queued or in flight) are handled.
    let authRefused = false;
    const authTimeout = setTimeout(() => {
      if (!membership && !presenceOwner) closeSocket(socket, 1008, 'Join timeout');
    }, 15_000);
    authTimeout.unref();
    const fail = (code: ErrorCode, message: string, requestId?: string) => {
      diagnostic(socket, 'ws_request_rejected', {reason: code}, code === 'RATE_LIMITED' ? 'warn' : 'info');
      send(socket, { type: 'error', code, message, requestId, recoverable: !!membership && code !== 'RATE_LIMITED' });
    };

    socket.on('pong', () => {
      alive.add(socket);
      const timing = transportTiming.get(socket)!;
      const transportRttMs = timing.pingAt === undefined ? undefined : Date.now() - timing.pingAt;
      const slowPong = (transportRttMs ?? 0) >= DIAGNOSTIC_SLOW_MS;
      if (debugLog || slowPong) diagnostic(socket, 'ws_transport_pong', {transportRttMs}, slowPong ? 'warn' : 'debug');
      timing.pongAt = Date.now();
    });
    let queued=0;let requests=Promise.resolve();
    let receiveSequence = 0;
    socket.on('message',(data,isBinary)=>{
      if(++queued>30){closeSocket(socket, 1008, 'Too many pending requests');return;}
      const receivedAt=Date.now(), sequence=++receiveSequence, receivedMono=timing.enabled?timing.now():0;
      if (debugLog) diagnostic(socket, 'ws_message_enqueued', {receiveSequence: sequence, queueDepth: queued}, 'debug');
      requests=requests.then(()=>handle(data,isBinary,receivedAt,sequence,receivedMono)).catch(()=>closeSocket(socket, 1011, 'Request failed')).finally(()=>{queued--;});
    });
    /**
     * FT-BUG-033: this socket's token was definitely refused (401, no current session, missing, or another login/account).
     * Access ends now: the socket stops being the member's socket before anything else is sent, so no later room update,
     * hole cards, review or chat reaches it, and none of its requests are handled. The member itself is NOT removed:
     * it goes through the ordinary disconnect path (3-minute seat hold, 2 s turn grace, check-else-fold), exactly as if
     * the connection had dropped, and the same account can come back with a valid login (4004 = check login again).
     */
    function refuseAuthentication(cause: string, command: string) {
      diagnostic(socket, 'ws_auth_rejected', {command, reason: cause}, 'warn');
      const owned = detachForAuth('refused');
      // A member may retry with a refreshed login (recoverable); a non-member is told to sign in again.
      send(socket, owned ? { type: 'error', code: 'AUTH_REQUIRED', message: '로그인을 다시 확인하고 있어요.', recoverable: true }
        : { type: 'error', code: 'AUTH_REQUIRED', message: '다른 기기에서 로그인했거나 로그인이 만료됐어요. 다시 로그인해 주세요.', recoverable: false });
      closeSocket(socket, 4004, 'Authentication required');
    }
    /**
     * 7-3-2 (D5, D13): the verified validity ran out while the auth service could not answer. Same seat path as a
     * dropped connection (3-minute hold, 2 s turn grace, check-else-fold); 1013 = the app's ordinary reconnect
     * (no login refresh). Never a reason to keep sending, never an extension.
     */
    function expireUnavailable() {
      authCounters.expiredUnavailable++;
      diagnostic(socket, 'ws_auth_expired', {reason: 'unavailable'}, 'warn');
      detachForAuth('expired');
      closeSocket(socket, 1013, 'Authentication unavailable');
    }
    /**
     * FT-BUG-033 + 7-3-2: this socket loses access now. It stops being the member's socket before anything else is
     * sent, its auth state ends (timers, waits), and none of its later requests or late answers are handled. The member
     * itself is NOT removed: it takes the ordinary disconnect path. Returns the membership it owned, if any.
     */
    function detachForAuth(why: string) {
      authRefused = true;
      auth.end(why);
      if (presenceOwner) { presenceOwner = undefined; presence?.unregister(socket); }
      const owned = membership;
      membership = undefined;
      if (owned) {
        const { room, member } = owned;
        // R711-R2-02: a stopped room schedules nothing; only the connection ends (as in the close handler).
        if (room.quarantine) member.socket = undefined;
        else {
          markOffline(room, member, true);
          const closedAt = timing.enabled ? timing.now() : 0;
          roomOperation(room, 'disconnect', () => withTrace(timing.enabled ? { trace: `auth.${connections.get(socket)?.connectionId.slice(0, 8) ?? 'conn'}`, cause: 'disconnect', startedAt: closedAt } : undefined, () => syncGame(room)));
        }
      }
      return owned;
    }

    // ---------------------------------------------------------------- 7-3-2: this connection's auth state
    type Verdict = { kind: 'ok'; accountId: string; loginId: string; expiresAt: number | undefined; superseded: boolean }
      | { kind: 'rejected'; reason: string } | { kind: 'unavailable'; reason: string };
    const auth = {
      /** Newest token this client presented (re-checks use it). */
      presented: undefined as string | undefined,
      /** Last applied verified result (exact token, identity, start order). */
      token: undefined as string | undefined, accountId: undefined as string | undefined, loginId: undefined as string | undefined,
      order: 0, validUntil: -Infinity, startedMono: 0, expLimited: false,
      /** The last check for the current token could not be completed (outage): expiry then ends the connection. */
      unavailable: false,
      ended: false, missed: false,
      recheckTimer: undefined as ReturnType<typeof setTimeout> | undefined,
      expiryTimer: undefined as ReturnType<typeof setTimeout> | undefined,
      /** Checks this socket is waiting on (request or re-check), each with its own waiter key. */
      waits: new Map<object, AuthCheck>(),
      /** This connection's joinable checks (token -> newest unsettled check): merging never crosses connections. */
      checks: new Map<string, AuthCheck>(),
      end(why: string) {
        if (auth.ended) return;
        auth.ended = true; auth.validUntil = -Infinity;
        clearTimeout(auth.recheckTimer); clearTimeout(auth.expiryTimer); auth.recheckTimer = auth.expiryTimer = undefined;
        for (const [waiter, check] of auth.waits) releaseAuthCheck(check, waiter);
        auth.waits.clear();
        authStates.delete(socket);
        void why;
      },
    };
    if (options.authorize) authStates.set(socket, auth);
    /**
     * Start or join (when `joinable`) the check of `token` and wait for it. The waiter is released only here, after the
     * takeover order was read with the SHARED check's start order (R2 P1-01, invariant 6), or by auth.end().
     */
    async function verifyToken(token: string, joinable: boolean): Promise<{ check: AuthCheck; verdict: Verdict }> {
      const waiter = {};
      const check = acquireAuthCheck(auth.checks, token, waiter, joinable);
      auth.waits.set(waiter, check);
      const verdict = await awaitCheck(check, waiter);
      // Expiry deferred to this wait (onAuthExpiry saw it in flight). If its answer does not renew the validity (e.g. it
      // was for an older token), decide again once the caller has acted on it: re-check, 1013 or 4004. Never stuck.
      if (!auth.ended && auth.waits.size === 0 && !auth.expiryTimer && auth.validUntil <= monotonicNow()) {
        auth.expiryTimer = setTimeout(onAuthExpiry, 0); auth.expiryTimer.unref?.();
      }
      return { check, verdict };
    }
    async function awaitCheck(check: AuthCheck, waiter: object): Promise<Verdict> {
      try {
        const identity = await check.promise;
        if (isAuthRejection(identity)) return { kind: 'rejected', reason: identity.rejected };
        const accountId = typeof identity === 'string' ? identity : identity?.accountId;
        if (!accountId) return { kind: 'rejected', reason: 'invalid' };
        const loginId = typeof identity === 'string' ? identity : identity!.sessionId;
        const expiresAt = typeof identity === 'string' ? undefined : identity!.expiresAt;
        if (expiresAt === null) return { kind: 'unavailable', reason: 'malformed' }; // exp unusable: not trusted (D12)
        return { kind: 'ok', accountId, loginId, expiresAt, superseded: supersededLogin(accountId, loginId, check.order) };
      } catch (error) {
        return { kind: 'unavailable', reason: error instanceof AuthUnavailableError ? error.reason : 'unknown' };
      } finally {
        auth.waits.delete(waiter);
        releaseAuthCheck(check, waiter);
      }
    }
    /** A success becomes this socket's validity only for its current token and only if it started later (invariants 3, 5, 6). */
    function applyVerified(check: AuthCheck, verdict: Extract<Verdict, { kind: 'ok' }>) {
      if (auth.ended || check.token !== auth.presented || check.order <= auth.order) return false;
      const wasValid = auth.validUntil > monotonicNow();
      Object.assign(auth, { token: check.token, accountId: verdict.accountId, loginId: verdict.loginId, order: check.order,
        startedMono: check.startedMono, validUntil: authValidUntil(check, verdict.expiresAt), unavailable: false });
      auth.expLimited = auth.validUntil < check.startedMono + authValidityMs;
      scheduleAuthTimers();
      // Room data was withheld while expired: send the current room once (state frames are full snapshots).
      if (!wasValid && auth.missed && membership && membership.member.socket === socket && auth.validUntil > monotonicNow()) {
        auth.missed = false; authCounters.resynced++;
        send(socket, { type: 'room', room: snapshot(membership.room, membership.member.id) });
        send(socket, chatPage(membership.room));
      }
      // R3 (R2-02): a presence connection that missed frames gets, after a new friend read, what it may show now.
      if (!wasValid && auth.missed && presenceOwner && presence && auth.validUntil > monotonicNow()) {
        auth.missed = false; authCounters.resynced++;
        void presence.resume(socket);
      }
      return true;
    }
    function scheduleAuthTimers() {
      clearTimeout(auth.recheckTimer); clearTimeout(auth.expiryTimer); auth.recheckTimer = undefined;
      const now = monotonicNow();
      auth.expiryTimer = setTimeout(onAuthExpiry, Math.max(0, auth.validUntil - now));
      auth.expiryTimer.unref?.();
      // A token-limited result cannot be extended with the same token: only a newer token (a request) can (D12).
      if (auth.expLimited) return;
      const jitter = authJitterLow + Math.random() * (authJitterHigh - authJitterLow);
      const due = Math.min(auth.startedMono + authRecheckMs + jitter, auth.validUntil - authLeadMs);
      armRecheck(Math.max(0, due - now));
    }
    function armRecheck(delay: number) {
      clearTimeout(auth.recheckTimer);
      auth.recheckTimer = setTimeout(() => { auth.recheckTimer = undefined; void recheck(); }, delay);
      auth.recheckTimer.unref?.();
    }
    /** D0/D2: the server checks the login again, whether or not the client sends anything. */
    async function recheck() {
      if (auth.ended || authRefused || stopping || !authOwner() || !auth.presented) return;
      if ([...auth.waits.values()].some(c => c.token === auth.presented)) return; // already being checked
      authCounters.rechecks++;
      const { check, verdict } = await verifyToken(auth.presented, true);
      // Late answer: only for this still-open socket that still owns its membership (invariants 3, 4).
      const owner = authOwner();
      if (auth.ended || authRefused || stopping || socket.readyState !== WebSocket.OPEN || !owner) return;
      if (check.token !== auth.presented) return; // a newer token arrived; its own request decides
      if (verdict.kind === 'ok') {
        if (verdict.accountId !== owner.accountId || verdict.loginId !== owner.loginId) { authCounters.recheckRejected++; refuseAuthentication('session_mismatch', 'recheck'); return; }
        authCounters.recheckOk++;
        applyVerified(check, verdict);
        return;
      }
      if (verdict.kind === 'rejected') { authCounters.recheckRejected++; refuseAuthentication(verdict.reason, 'recheck'); return; } // D10: at once
      authCounters.recheckUnavailable++;
      auth.unavailable = true;
      const left = auth.validUntil - monotonicNow();
      if (left <= 0) { expireUnavailable(); return; }
      // One more try only if it can still finish before expiry; never an extension.
      if (left >= authLeadMs + 500) armRecheck(500);
    }
    /** D4/D5: validity ran out. Data is already blocked by send(); decide what happens to the connection. */
    function onAuthExpiry() {
      auth.expiryTimer = undefined;
      if (auth.ended || authRefused || stopping) return;
      const left = auth.validUntil - monotonicNow();
      if (left > 0) { auth.expiryTimer = setTimeout(onAuthExpiry, left); auth.expiryTimer.unref?.(); return; }
      authCounters.expired++;
      if (!authOwner()) return; // neither a member nor a presence connection: no protected data
      if (presenceOwner) presence?.touch([presenceOwner.accountId]); // counts as offline until verified again
      if (auth.waits.size > 0) return; // a check is in flight: its answer decides (success resumes, outage → 1013)
      if (auth.unavailable) { expireUnavailable(); return; }
      if (auth.expLimited) { authCounters.expiredToken++; refuseAuthentication('token_expired', 'expiry'); return; }
      void recheck(); // the re-check did not run (late timers): check now, data stays blocked meanwhile
    }

    /** The identity this connection's verified login must keep: its membership's, or (9-1) its presence registration's. */
    function authOwner(): { accountId: string | undefined; loginId: string | undefined } | undefined {
      if (membership && membership.member.socket === socket) return { accountId: membership.member.accountId, loginId: membership.member.loginId };
      return presenceOwner;
    }
    async function handle(data:import('ws').RawData,isBinary:boolean,receivedAt:number,sequence:number,receivedMono=0) {
      if (stopping || socket.readyState!==WebSocket.OPEN || authRefused) return;
      if (membership && membership.member.socket !== socket) return;
      if (Date.now() - windowStart >= 10_000) { messages = 0; heartbeats = 0; windowStart = Date.now(); }
      const input = isBinary ? null : parseMessage(data.toString());
      // 7-3-3 A2: 60 requests per 10 s (was 30), 1008 beyond. A well-formed ping is the app's heartbeat (one in flight,
      // every 5 s: about 2 per 10 s) and is free up to HEARTBEAT_FREE per window; pings past that count like any other
      // request, so a ping flood still ends in 1008. Malformed, binary and refused requests always count.
      const heartbeat = input?.type === 'ping' && ++heartbeats <= HEARTBEAT_FREE;
      if (!heartbeat && ++messages > MESSAGE_LIMIT) {
        fail('RATE_LIMITED', '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.');
        closeSocket(socket, 1008, 'Rate limit');
        return;
      }
      if (!input) { fail('INVALID_REQUEST', '닉네임·초대 코드 또는 방 설정의 허용 범위를 확인해 주세요.'); return; }

      const queueWaitMs = Date.now() - receivedAt;
      if (debugLog || queueWaitMs >= DIAGNOSTIC_SLOW_MS) diagnostic(socket, 'ws_request_started', {command: input.type, receiveSequence: sequence, queueDepth: queued, queueWaitMs,
        pingId: input.type === 'ping' ? input.id : undefined}, queueWaitMs >= DIAGNOSTIC_SLOW_MS ? 'warn' : 'debug');
      if (debugLog && input.type === 'ping') diagnostic(socket, 'ws_app_ping_received', {pingId: input.id, receiveSequence: sequence, queueWaitMs}, 'debug');
      const authStarted = Date.now();
      // Timing trace: connection ref + per-socket receive sequence (no payload, no identity).
      const traceId = timing.enabled ? `${connections.get(socket)?.connectionId.slice(0, 8) ?? 'conn'}.${sequence}` : '';
      const startedMono = timing.enabled ? timing.now() : 0;
      const gameCommand = input.type === 'startHand' || input.type === 'act' || input.type === 'resetChips' || input.type === 'revealCards' || input.type === 'revealRiver';
      const traced = timing.enabled && (gameCommand || input.type === 'ping');
      let authMono: number | undefined;
      if (traced && gameCommand) timing.emit('game_request_received', { trace: traceId, command: input.type, action: input.type === 'act' ? input.action : undefined,
        roomRef: membership ? roomRef(membership.room) : undefined, handRef: handRef(membership?.room.hand?.id),
        clientRevision: input.type === 'act' ? input.revision : undefined, serverRevision: membership?.room.hand?.revision, queueWaitMs: elapsed(receivedMono, startedMono) });
      const requestDone = (outcome: string) => { if (traced) timing.emit('game_request_done', { trace: traceId, command: input.type, outcome,
        queueWaitMs: elapsed(receivedMono, startedMono), authMs: authMono, handleMs: elapsed(startedMono, timing.now()), totalMs: elapsed(receivedMono, timing.now()) }); };
      let accountId:string|undefined,loginId:string|undefined,rejection:string|undefined;
      // FT-BUG-033 (R2 P1-01): another login took a membership after the check behind this request STARTED (for a
      // shared check: the shared RPC's start, never the moment this request joined it).
      let superseded = false;
      /** R2: the start order of the auth check behind this entry request (for the re-check after an invite's friend read). */
      let entryOrder: number | undefined;
      if(options.authorize) {
        let token:unknown;
        try { token=JSON.parse(data.toString()).accessToken; } catch { /* parser already validated */ }
        const presented = typeof token === 'string' ? token : '';
        // 7-3-2 (D15): entering, re-entering or taking over a membership always needs a check started for this request.
        const entry = input.type === 'create' || input.type === 'join' || input.type === 'resume' || input.type === 'currentRoom';
        if (!auth.ended) auth.presented = presented;
        if (!entry && !auth.ended && presented && auth.token === presented && auth.validUntil > monotonicNow()) {
          // Cache hit: the exact token verified within its validity. Nothing is renewed (invariant 5); no log line.
          authCounters.cacheHit++;
          accountId = auth.accountId; loginId = auth.loginId;
          if (traced) { authMono = 0; timing.emit('game_auth_started', { trace: traceId, command: input.type }); timing.emit('game_auth_finished', { trace: traceId, command: input.type, outcome: 'verified', source: 'cache', authMs: 0 }); }
          // Same ownership rule as a fresh answer (invariant 3): the result must still describe this member's login.
          if ((membership && (membership.member.accountId !== accountId || membership.member.loginId !== loginId))
            || (presenceOwner && (presenceOwner.accountId !== accountId || presenceOwner.loginId !== loginId))) {
            refuseAuthentication('session_mismatch', input.type); requestDone('auth_rejected'); return;
          }
        } else {
          authCounters.cacheMiss++;
          const authMonoStart = traced ? timing.now() : 0;
          if (traced) timing.emit('game_auth_started', { trace: traceId, command: input.type });
          // D3/D6: a request after expiry (or with a new token) joins a running check of the same token, if any.
          const { check, verdict } = await verifyToken(presented, !entry);
          entryOrder = check.order;
          if (verdict.kind === 'unavailable') {
            const reason = verdict.reason;
            if (traced) { authMono = elapsed(authMonoStart, timing.now()); timing.emit('game_auth_finished', { trace: traceId, command: input.type, outcome: 'unavailable', authMs: authMono }); requestDone('auth_unavailable'); }
            diagnostic(socket, 'ws_auth_unavailable', {command: input.type, reason, receiveSequence: sequence, pingId: input.type === 'ping' ? input.id : undefined, authMs: Date.now() - authStarted}, 'warn');
            if (stopping || authRefused || socket.readyState !== WebSocket.OPEN) return;
            if (check.token === auth.presented) auth.unavailable = true;
            // D5: the verified validity is over and the service cannot confirm it again: end the connection (1013).
            if (authOwner() && auth.validUntil <= monotonicNow()) { expireUnavailable(); return; }
            send(socket,{type:'error',code:'AUTH_UNAVAILABLE',message:'로그인 확인 서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.',recoverable:!!membership || !!presenceOwner});if(!membership && !presenceOwner)closeSocket(socket, 1013, 'Authentication unavailable');return;
          }
          if (verdict.kind === 'rejected') rejection = verdict.reason;
          else { accountId = verdict.accountId; loginId = verdict.loginId; superseded = verdict.superseded; }
          if (traced) { authMono = elapsed(authMonoStart, timing.now()); timing.emit('game_auth_finished', { trace: traceId, command: input.type, outcome: accountId ? 'verified' : 'no_account', source: 'rpc', authMs: authMono }); }
          const authMs = Date.now() - authStarted;
          if (debugLog || authMs >= DIAGNOSTIC_SLOW_MS) diagnostic(socket, 'ws_auth_completed', {command: input.type, receiveSequence: sequence, pingId: input.type === 'ping' ? input.id : undefined, authMs}, authMs >= DIAGNOSTIC_SLOW_MS ? 'warn' : 'debug');
          // The answer may be late: act only if this socket still owns what it owned (else a newer login took over).
          if(stopping || authRefused || socket.readyState!==WebSocket.OPEN || (membership && membership.member.socket!==socket)) { requestDone('stale_socket'); return; }
          if(!accountId || (membership && (membership.member.accountId!==accountId || membership.member.loginId!==loginId))
            || (presenceOwner && (presenceOwner.accountId!==accountId || presenceOwner.loginId!==loginId))) {
            refuseAuthentication(rejection ?? (accountId ? 'session_mismatch' : 'invalid'), input.type);
            requestDone('auth_rejected'); return;
          }
          // D12: a token already inside its 5 s expiry margin gives no validity at all: the client must refresh first
          // (nothing is entered or acted on with it; a member takes the ordinary disconnect path).
          if (verdict.kind === 'ok' && authValidUntil(check, verdict.expiresAt) <= monotonicNow()) {
            authCounters.expiredToken++; refuseAuthentication('token_expired', input.type); requestDone('auth_rejected'); return;
          }
          if (verdict.kind === 'ok') applyVerified(check, verdict);
        }
        const info = connections.get(socket)!;
        const accountRef = fingerprint(accountId!), sessionRef = fingerprint(loginId!);
        if (info.accountRef !== accountRef || info.sessionRef !== sessionRef) {
          Object.assign(info, {accountRef, sessionRef});
          diagnostic(socket, 'ws_authenticated', {command: input.type});
        }
      }
      if (input.type === 'ping') {
        if (!membership && !presenceOwner) { requestDone('no_membership'); fail('SESSION_EXPIRED', '방에 다시 입장해 주세요.'); return; }
        if (debugLog) diagnostic(socket, 'ws_app_pong_sent', {pingId: input.id, authMs: Date.now() - authStarted}, 'debug');
        send(socket, { type: 'pong', id: input.id });
        requestDone('pong');
        return;
      }
      // 9-1: a presence connection holds no room; a room connection never registers presence.
      if (input.type === 'presence' || input.type === 'gameInvite' || input.type === 'inviteResponse') {
        requestDone('presence');
        if (!presence || !accountId || membership) { fail('INVALID_REQUEST', '지원하지 않는 요청이에요.'); return; }
        if (input.type === 'presence') {
          if (presenceOwner) { await presence.sync(socket); return; }
          if (superseded) { diagnostic(socket, 'ws_auth_superseded', {command: input.type}, 'warn'); closeSocket(socket, 4003, 'Account replaced'); return; }
          presenceOwner = { accountId, loginId: loginId! };
          clearTimeout(authTimeout);
          const registered = await presence.register(socket, accountId, loginId!, () => !authRefused && !auth.ended && auth.validUntil > monotonicNow() ? auth.token : undefined);
          if (!registered && presenceOwner && socket.readyState === WebSocket.OPEN && !authRefused) {
            presenceOwner = undefined;
            send(socket, { type: 'error', code: 'AUTH_UNAVAILABLE', message: '친구 목록을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.', recoverable: false });
            closeSocket(socket, 1013, 'Friends unavailable');
          }
          return;
        }
        if (!presenceOwner) { fail('SESSION_EXPIRED', '먼저 친구 연결을 시작해 주세요.'); return; }
        if (input.type === 'gameInvite') await presence.invite(socket, input.friendId, input.requestId);
        else await presence.respond(socket, input.inviteId, input.accept);
        return;
      }
      if (presenceOwner) { requestDone('presence_connection'); fail('INVALID_REQUEST', '방 요청은 방 연결에서 보내 주세요.'); return; }
      if (membership?.room.quarantine && input.type !== 'leave') { requestDone('room_suspended'); fail('GAME_ERROR', ROOM_SUSPENDED); return; }
      if (input.type === 'leave') {
        if (membership) {
          const { room, member } = membership;
          membership = undefined;
          member.socket = undefined;
          // R711-R2-02: leaving a stopped room only ends this connection; the membership, chips and saved state
          // stay exactly as saved for the restart (remove() refuses stopped rooms as well).
          if (!room.quarantine) remove(room, member);
        }
        auth.end('left'); // 7-3-2 (D8): nothing of this connection needs a re-check any more
        if (!persist()) return;
        send(socket, { type: 'left' });
        closeSocket(socket, 1000, 'Left room');
        return;
      }
      if (input.type === 'updateSettings') {
        if (!membership || membership.room.hostId !== membership.member.id) { fail('GAME_ERROR', '방장만 방 설정을 바꿀 수 있어요.', input.requestId); return; }
        const room = membership.room;
        if (room.hand) { fail('GAME_ERROR', '새 경기 준비 후 대기실에서 설정을 바꿔 주세요.', input.requestId); return; }
        if (input.expectedRevision !== room.settingsRevision) { fail('GAME_ERROR', '설정 버전이 바뀌었어요. 최신 앱에서 편집기를 다시 열고 확인해 주세요.', input.requestId); return; }
        const previous = room.settings, stacks = room.players.map(p => p.stack), paid = room.players.map(p => p.paidIn), chipRevision = room.chipRevision;
        const requests = room.rebuyRequests, notices = room.players.map(p => p.rebuyNotice);
        // An older client sends no maxRebuy: keep the room's current limit.
        const next = settingsCopy({ ...input.settings, maxRebuy: input.settings.maxRebuy ?? previous.maxRebuy });
        // Changing only the rebuy limit keeps everyone's chips; any other save resets them as before.
        const limitOnly = next.maxRebuy !== previous.maxRebuy && (['startingChips', 'smallBlind', 'bigBlind', 'turnSeconds'] as const).every(k => next[k] === previous[k]);
        room.settingsRevision++;
        room.settings = next;
        const chipExpected = room.chipExpected;
        // A chip reset starts a new game: everyone's paid-in chips restart at the new buy-in.
        if (!limitOnly) { room.players.forEach(p => { p.stack = room.settings.startingChips; p.paidIn = room.settings.startingChips; }); room.chipRevision++; room.chipExpected = roomChips(room); }
        revalidateRebuys(room, rebuyLimit(room.settings));
        if (!persist()) {
          room.settingsRevision--;
          room.settings = previous;
          room.chipRevision = chipRevision;
          room.chipExpected = chipExpected;
          room.rebuyRequests = requests;
          room.players.forEach((p, i) => { p.stack = stacks[i]; p.paidIn = paid[i]; p.rebuyNotice = notices[i]; });
          return;
        }
        if (!limitOnly) seatLog.emit('chip_audit', room.code, { phase: 'baseline', reason: 'settings_reset', expected: room.chipExpected });
        for (const r of requests) if (!room.rebuyRequests.includes(r)) seatLog.emit('rebuy', room.code, { phase: 'dropped_limit', accountRef: seatLog.accountRef(room.players.find(p => p.id === r.playerId)?.accountId), amount: r.amount, limit: rebuyLimit(room.settings) });
        send(socket, { type: 'settingsUpdated', settings: room.settings, settingsRevision: room.settingsRevision, requestId: input.requestId });
        broadcast(room);
        return;
      }
      if (input.type === 'transferHost') {
        // 7-3 manual host transfer (user-approved policy): only the current host, only to another connected, seated
        // player (not standing up), effective at once. Only room.hostId changes: the hand, turn timer, bets, seats,
        // chips, settlement, pending seat/chip requests and records are untouched (no syncGame). The role is saved
        // with the room (checkpoint) like any automatic change, so it survives a reconnect and a server restart.
        if (!membership || membership.room.hostId !== membership.member.id) { fail('GAME_ERROR', '방장만 방장을 넘길 수 있어요.'); return; }
        const { room, member } = membership;
        const target = room.players.find(p => p.id === input.playerId);
        if (!target || target === member || !target.socket || target.seat === null || target.standPending) {
          fail('GAME_ERROR', '접속 중인 다른 착석 플레이어에게만 방장을 넘길 수 있어요.'); return;
        }
        room.hostId = target.id;
        if (!persist()) { room.hostId = member.id; return; }
        seatLog.emit('host_transferred', room.code, { from: seatLog.accountRef(member.accountId), to: seatLog.accountRef(target.accountId), inHand: !!room.hand && !room.hand.complete });
        broadcast(room);
        return;
      }
      if (input.type === 'chat' || input.type === 'chatHistory' || input.type === 'reaction' || input.type === 'rabbitHunt' || input.type === 'showCard' || input.type === 'setShownCards' || input.type === 'handReview') {
        // FT-FEAT-011. The sender always comes from the verified membership of this socket.
        if (!membership || membership.member.socket !== socket) { fail('SESSION_EXPIRED', '먼저 방에 입장해 주세요.'); return; }
        handleSocial(membership.room, membership.member, socket, input);
        return;
      }
      if (input.type === 'preAction') {
        // Stale sockets (replaced session, other device took over) are refused before touching the room.
        if (!membership || membership.member.socket !== socket) { fail('SESSION_EXPIRED', '먼저 방에 입장해 주세요.'); return; }
        const { room, member } = membership;
        const hand = room.hand;
        if (!hand || hand.id !== input.handId) { fail('PRE_ACTION_INVALID', '이미 끝났거나 지난 판이라 예약할 수 없어요.'); return; }
        if (hand.timingSnapshot().street !== input.street) { fail('PRE_ACTION_INVALID', '베팅 라운드가 바뀌었어요. 현재 상황에서 다시 예약해 주세요.'); return; }
        const requestKey = member.id + ':' + input.requestId;
        if (room.preActionSeen.includes(requestKey)) { broadcast(room); return; }
        // Keep every acknowledged ID for this hand, including cancellations (also across restart).
        // Refuse excess new requests rather than evicting an ID and allowing it to execute again.
        if (room.preActionSeen.length >= 1024) { fail('PRE_ACTION_INVALID', '이번 핸드의 예약 요청 한도를 초과했어요.'); return; }
        room.preActionSeen.push(requestKey);
        if (input.action === null) {
          // Cancel is idempotent: if the reservation already ran on the player's turn there is nothing left to cancel.
          room.preActions = room.preActions.filter(r => r.playerId !== member.id);
          broadcast(room);
          return;
        }
        const refusal = reserveRefusal(hand, member.id, input.handId);
        if (refusal) { fail('PRE_ACTION_INVALID', refusal); return; }
        // 7-5 PLAY-02 / R1: a check — or a legacy CALL, which older clients send for their check button — that arrives
        // after a bet or raise is refused (it must never become a call). Every refusal for the betting state also removes
        // the player's existing reservation (fold, check or call any): it is older than the choice just refused, and
        // nothing may run against the latest choice. Requests on one socket arrive in the order sent, and anything older
        // (other hand or street, replaced socket, repeated requestId) was refused above without touching reservations.
        // A check refused because chips are owed sends no error (PLAY-02): the snapshot just shows no reservation. The
        // player acts on the turn with the normal buttons. Nothing else changes (stacks, bets, revision, actor, timer).
        const decision = reservationFor(hand, member.id, input.action);
        if ('refusal' in decision) {
          room.preActions = room.preActions.filter(r => r.playerId !== member.id);
          broadcast(room);
          if (!decision.silent) fail('PRE_ACTION_INVALID', decision.refusal);
          return;
        }
        // One reservation per player (fold, call any and check replace each other). If the turn has just reached
        // this player, syncGame runs it at once through the normal action checks.
        room.preActions = [...room.preActions.filter(r => r.playerId !== member.id), decision.reservation];
        syncGame(room);
        return;
      }
      if (input.type === 'requestSeat' || input.type === 'cancelSeatRequest' || input.type === 'resolveSeatRequest' || input.type === 'standUp') {
        if (!membership || membership.member.socket !== socket) { fail('SESSION_EXPIRED', '먼저 방에 입장해 주세요.'); return; }
        const { room, member } = membership;
        // Seat decisions only: no chips move here (rebuy is a separate flow, see seating.ts).
        const seatBefore = member.seat;
        const inHand = (m: object) => inCurrentHand(room, m as Member);
        const limit = rebuyLimit(room.settings), topGrant = room.rebuyLog[0];
        // Seat + buy-in: every chip check runs before anything changes, so a refused buy-in leaves no seat request.
        if (input.type === 'requestSeat' && input.extraChips !== undefined) {
          const checked = checkRebuy(room, member, input.extraChips, limit);
          if (!checked.ok) { fail(checked.code, checked.message); return; }
        }
        const linked = input.type === 'resolveSeatRequest' ? room.rebuyRequests.find(r => r.seatRequestId === input.requestId) : undefined;
        const result = input.type === 'standUp' ? standUp(member, inCurrentHand(room, member))
          : input.type === 'requestSeat' ? requestSeat(room, member, input.seat)
          : input.type === 'cancelSeatRequest' ? cancelSeatRequest(room, member)
          : resolveSeatRequest(room, member, input.requestId, input.approve);
        if (result.ok && input.type === 'requestSeat' && input.extraChips !== undefined) {
          if (room.hostId === member.id) grantHostRebuy(room, member, input.extraChips, limit, inHand, Date.now(), input.clientRequestId); // host: seated at once, chips at once
          else {
            const seatRequest = room.seatRequests.find(r => r.playerId === member.id);
            const queued = requestRebuy(room, member, input.extraChips, limit, Date.now(), input.clientRequestId);
            const chips = room.rebuyRequests.find(r => r.playerId === member.id && !r.seatRequestId);
            if (!queued.ok || !seatRequest) { cancelSeatRequest(room, member); if (chips) room.rebuyRequests = room.rebuyRequests.filter(r => r !== chips); fail(queued.ok ? 'SEAT_REQUEST_INVALID' : queued.code, queued.ok ? '착석 요청을 만들지 못했어요.' : queued.message); broadcast(room); return; }
            if (chips) chips.seatRequestId = seatRequest.id;
          }
        }
        // The buy-in attached to a decided seat request: granted only when the seat was actually taken.
        if (linked && room.rebuyRequests.includes(linked) && room.hostId === member.id) {
          if (result.ok) resolveRebuyRequest(room, member, linked.id, input.type === 'resolveSeatRequest' && input.approve, inHand, Date.now(), limit, true);
          else if (result.changed) dropOrphanRebuys(room, new Set(room.seatRequests.map(r => r.id)));
        }
        const granted = room.rebuyLog[0] !== topGrant ? room.rebuyLog[0] : undefined;
        if (granted) {
          expectChips(room, granted.amount);
          seatLog.emit('rebuy', room.code, { phase: input.type === 'requestSeat' ? 'host_granted' : 'approved', accountRef: seatLog.accountRef(room.players.find(p => p.id === granted.playerId)?.accountId), amount: granted.amount, held: granted.appliedAt === undefined });
        }
        if (!result.ok) { if (result.changed) broadcast(room); fail(result.code, result.message); return; }
        if (input.type === 'standUp' && member.seat === null) seatLog.emit('seat_released', room.code, { accountRef: seatLog.accountRef(member.accountId), seat: seatBefore, reason: 'voluntary', stack: member.stack });
        scheduleNextHand(room);
        broadcast(room);
        return;
      }
      if (input.type === 'requestRebuy' || input.type === 'cancelRebuyRequest' || input.type === 'resolveRebuyRequest') {
        if (!membership || membership.member.socket !== socket) { fail('SESSION_EXPIRED', '먼저 방에 입장해 주세요.'); return; }
        const { room, member } = membership;
        // Chips move only here, on the host's approval, once; never through a seat decision.
        const inHand = (m: object) => inCurrentHand(room, m as Member);
        const limit = rebuyLimit(room.settings);
        const topGrant = room.rebuyLog[0], requestCount = room.rebuyRequests.length;
        const decided = input.type === 'resolveRebuyRequest' ? room.rebuyRequests.find(r => r.id === input.requestId) : undefined;
        const decidedFor = decided ? room.players.find(p => p.id === decided.playerId) : undefined;
        // The host's own rebuy needs no approval (same limit); everyone else queues for the host.
        const result = input.type === 'requestRebuy'
            ? (room.hostId === member.id ? grantHostRebuy(room, member, input.amount, limit, inHand, Date.now(), input.clientRequestId)
              : requestRebuy(room, member, input.amount, limit, Date.now(), input.clientRequestId))
          : input.type === 'cancelRebuyRequest' ? cancelRebuyRequest(room, member)
          : resolveRebuyRequest(room, member, input.requestId, input.approve, inHand, Date.now(), limit);
        // A grant is the only new entry at the head of rebuyLog: count it once in the chip audit.
        const granted = room.rebuyLog[0] !== topGrant ? room.rebuyLog[0] : undefined;
        if (granted) expectChips(room, granted.amount);
        if (seatLog.enabled) {
          const who = (m: Member | undefined) => seatLog.accountRef(m?.accountId);
          if (!result.ok) { if (decided) seatLog.emit('rebuy', room.code, { phase: 'rejected', reason: 'limit', accountRef: who(decidedFor), amount: decided.amount, limit }); }
          else if (input.type === 'requestRebuy' && granted) seatLog.emit('rebuy', room.code, { phase: 'host_granted', accountRef: who(member), amount: granted.amount, held: granted.appliedAt === undefined });
          else if (input.type === 'requestRebuy') seatLog.emit('rebuy', room.code, room.rebuyRequests.length > requestCount
            ? { phase: 'requested', accountRef: who(member), amount: input.amount } : { phase: 'duplicate_ignored', accountRef: who(member), amount: input.amount });
          else if (input.type === 'cancelRebuyRequest') seatLog.emit('rebuy', room.code, { phase: 'cancelled', accountRef: who(member) });
          else if (decided) seatLog.emit('rebuy', room.code, granted ? { phase: 'approved', accountRef: who(decidedFor), amount: granted.amount, held: granted.appliedAt === undefined }
            : { phase: 'rejected', reason: 'host', accountRef: who(decidedFor), amount: decided.amount });
        }
        if (!result.ok) { if (result.changed) broadcast(room); fail(result.code, result.message); return; }
        scheduleNextHand(room);
        broadcast(room);
        return;
      }
      if (input.type === 'startHand' || input.type === 'act' || input.type === 'resetChips' || input.type === 'revealCards' || input.type === 'revealRiver') {
        if (!membership || membership.member.socket !== socket) { requestDone('rejected'); fail('GAME_ERROR', '먼저 방에 입장해 주세요.'); return; }
        const { room, member } = membership;
        // FT-BUG-027 (R711-01): one room operation; a refusal leaves the room unchanged, a failure after a change stops the room.
        const error = roomOperation(room, 'command', () => {
          const before = traced ? room.hand?.timingSnapshot() : undefined, applyStarted = traced ? timing.now() : 0;
          if (room.game !== 'holdem') throw new Error('홀덤 방에서만 시작할 수 있어요.');
          if (input.type === 'revealRiver') {
            if (!room.hand || room.hand.id !== input.handId) throw new Error('이미 지난 판의 리버입니다.');
            // 7-5 PLAY-05: the squeezer's client publishes as soon as the card is fully open, which can cross the
            // server's own deadline reveal. A request for a river that is already on the board changes nothing.
            if (room.hand.timingSnapshot().boardCount >= 5) return;
            room.hand.revealRiver(member.id);
          } else if (input.type === 'revealCards') {
            if (!room.hand || room.hand.id !== input.handId) throw new Error('이미 끝난 판의 패는 공개할 수 없어요.');
            room.hand.revealCards(member.id);
          } else if (input.type === 'act') {
            if (!room.hand || room.hand.id !== input.handId || room.hand.revision !== input.revision) throw new Error('게임 상태가 바뀌었어요. 현재 차례를 확인해 주세요.');
            room.hand.act(member.id, input.action, input.amount);
          } else {
            if (room.hostId !== member.id) throw new Error('방장만 시작하거나 칩을 초기화할 수 있어요.');
            if (room.hand && !room.hand.complete) throw new Error('현재 판이 끝난 후 진행해 주세요.');
            if (input.type === 'resetChips') {
              if (!room.hand || room.hand.id !== input.handId) throw new Error('이미 초기화되었어요.');
              room.players.forEach(p => { p.stack = room.settings.startingChips; p.paidIn = room.settings.startingChips; });
              room.chipRevision++;
              room.hand = undefined;
              room.rabbit = undefined; room.handEndedAt = undefined; room.nextHandDue = undefined; room.fault = undefined;
              // The game session ends here (not at a hand's end): its chat is deleted.
              room.chat = []; room.chatSession = randomUUID();
              rebaseChips(room, 'chip_reset');
              room.settingsRevision++; // Drafts from a previous lobby are stale.
            } else {
              if (input.expectedSettingsRevision !== undefined && input.expectedSettingsRevision !== room.settingsRevision) throw new Error('방 설정이 바뀌었어요. 최신 설정을 확인하고 다시 시작해 주세요.');
              if ((room.hand?.id ?? null) !== input.previousHandId) throw new Error('게임 상태가 바뀌었어요.');
              if (room.hand) throw new Error('다음 판은 자동으로 시작됩니다.');
              const started = startNextHand(room);
              if (started === 'players') throw new Error('자리에 앉아 접속 중이며 칩이 있는 친구가 2명 이상 필요해요.');
              if (started === 'chip_limit') throw new Error(CHIP_LIMIT_START);
            }
          }
          if (traced) {
            const after = room.hand?.timingSnapshot();
            timing.emit('game_action_applied', { trace: traceId, command: input.type, action: input.type === 'act' ? input.action : undefined, roomRef: roomRef(room), handRef: handRef(room.hand?.id),
              revisionBefore: before?.revision, revisionAfter: after?.revision, streetBefore: before?.street, streetAfter: after?.street,
              boardBefore: before?.boardCount, boardAfter: after?.boardCount, runoutPhase: after?.runoutPhase, applyMs: elapsed(applyStarted, timing.now()) });
          }
          withTrace(traced ? { trace: traceId, cause: input.type === 'act' ? 'action' : input.type, startedAt: receivedMono } : undefined, () => syncGame(room));
        }, false);
        if (error === undefined) { requestDone('applied'); return; }
        requestDone('rejected');
        if (!room.quarantine) fail('GAME_ERROR', error instanceof Error ? error.message : '게임 요청에 실패했어요.');
        return;
      }
      if (membership) { fail('ALREADY_JOINED', '현재 방에서 먼저 나가 주세요.'); return; }
      // A newly verified login of the same account that comes back to its room (another device or
      // browser) takes the membership over: seat and chips stay, the previous login loses control at
      // once. Entering a different room still retires the previous membership immediately.
      // FT-BUG-027 (R711-01): a stopped room accepts no one until the server restarts it from its saved state.
      // R711-R2-02: an account that is a member of a stopped room cannot enter another room either: entering
      // would retire that membership (remove) and split the account across two rooms after the restart.
      if (((input.type === 'join' || input.type === 'resume') && rooms.get(input.code)?.quarantine)
        || (accountId && [...rooms.values()].some(r => r.quarantine && r.players.some(p => p.accountId === accountId)))) {
        requestDone('room_suspended'); fail('GAME_ERROR', ROOM_SUSPENDED); return;
      }
      let takenOver: { room: Room; member: Member } | undefined;
      // FT-BUG-033 (R1/R2 P1-01): another login of this account took a membership after this request's auth check
      // began, whether or not that membership still exists (it may have left, dropped or expired since). The (late)
      // answer may describe an older state, so it must not take the membership back, recreate it, retire it, or touch
      // the newer connection. This socket is told another device took over (4003, as for any replaced login). A login
      // that really is newer simply checks again (the user retries) and passes.
      if (accountId && superseded) {
        diagnostic(socket, 'ws_auth_superseded', {command: input.type}, 'warn');
        requestDone('auth_superseded'); closeSocket(socket, 4003, 'Account replaced'); return;
      }
      // R1 (C91-02) / R2 (R1-01, R1-02): a join that carries a game invite id (and no room code) is that invite's
      // acceptance. A friend read started for this request alone with its verified token; after it, this socket, its
      // login and the auth validity are checked again (the answer may be late), then, synchronously and right before the
      // existing join path below, every invite condition again and the invite is consumed. It never takes over or retires
      // another membership: an account that is a member anywhere is refused. The room code is known to the client only
      // from `joined`. The sender is told the outcome only after the join path ran.
      if (input.type === 'join' && input.inviteId) {
        if (!presence || !accountId || entryOrder === undefined) { requestDone('invite_unsupported'); fail('INVALID_REQUEST', '지원하지 않는 요청이에요.'); return; }
        const inviteId = input.inviteId;
        const watch = { loginId, moved: false };
        let watching = inviteJoins.get(accountId); if (!watching) inviteJoins.set(accountId, watching = new Set());
        watching.add(watch);
        let claim: Awaited<ReturnType<NonNullable<typeof presence>['prepareJoin']>>;
        try { claim = await presence.prepareJoin(accountId, inviteId, auth.token); }
        finally { watching.delete(watch); if (watching.size === 0 && inviteJoins.get(accountId) === watching) inviteJoins.delete(accountId); }
        if (stopping || authRefused || auth.ended || socket.readyState !== WebSocket.OPEN) { requestDone('stale_socket'); return; }
        // R3 (R2-03): only this invite's own recipient (prepareJoin accepted the ownership) may end it on a refusal below.
        const owner = typeof claim !== 'string';
        // The auth result still belongs to this login, and is still valid now (it may have run out during the read).
        if (auth.accountId !== accountId || auth.loginId !== loginId) {
          if (owner) presence.abandonJoin(accountId, inviteId); refuseAuthentication('session_mismatch', input.type); requestDone('auth_rejected'); return;
        }
        if (auth.validUntil <= monotonicNow()) {
          authCounters.expiredToken++; if (owner) presence.abandonJoin(accountId, inviteId); refuseAuthentication('token_expired', input.type); requestDone('auth_rejected'); return;
        }
        // Another login of this account took a membership since this request's auth check began (FT-BUG-033 rule).
        if (watch.moved || supersededLogin(accountId, loginId, entryOrder)) {
          if (owner) presence.abandonJoin(accountId, inviteId);
          diagnostic(socket, 'ws_auth_superseded', {command: input.type}, 'warn');
          requestDone('auth_superseded'); closeSocket(socket, 4003, 'Account replaced'); return;
        }
        if (membership) { fail('ALREADY_JOINED', '현재 방에서 먼저 나가 주세요.'); return; }
        const committed = presence.commitJoin(accountId, inviteId, claim);
        if ('refused' in committed) { requestDone('invite_refused'); fail('GAME_ERROR', INVITE_REFUSED[committed.refused]); return; }
        const invite = committed.invite;
        const target = rooms.get(invite.code);
        if (!target || roomId(target) !== invite.roomId) { presence.joinSettled(invite, false); requestDone('invite_refused'); fail('GAME_ERROR', INVITE_REFUSED.unavailable); return; }
        if (target.quarantine || [...rooms.values()].some(r => r.quarantine && r.players.some(p => p.accountId === accountId))) {
          presence.joinSettled(invite, false); requestDone('room_suspended'); fail('GAME_ERROR', ROOM_SUSPENDED); return;
        }
        input.code = invite.code; // the existing join path below, for this room
        // The rest of this request is synchronous (no await below): settle once it has run.
        queueMicrotask(() => presence.joinSettled(invite, !!membership && roomId(membership.room) === invite.roomId && !membership.room.quarantine));
      }
      if(accountId)for(const previousRoom of [...rooms.values()])for(const previous of [...previousRoom.players]) {
        if(previous.accountId!==accountId || previous.loginId===loginId) continue;
        const returning = input.type === 'currentRoom' || (input.type === 'join' && input.code === previousRoom.code)
          || (input.type === 'resume' && input.code === previousRoom.code && input.token === previous.token);
        if (returning) { takeOver(previousRoom, previous, loginId, socket); takenOver = { room: previousRoom, member: previous }; continue; }
        const old=previous.socket;previous.socket=undefined;remove(previousRoom,previous);replaceSocket(old, socket, 4003, 'Account replaced');
      }
      const restoreMembership = (existing: Room, previous: Member) => {
        const old = previous.socket;
        previous.socket = socket;
        previous.reviewIndex = 'reviewIndex' in input && input.reviewIndex === true;
        previous.offlineConfirmed = undefined; previous.offlineAt = undefined;
        clearTimeout(previous.expiry); previous.expiry = undefined; previous.expiresAt = undefined;
        membership = { room: existing, member: previous };
        clearTimeout(authTimeout);
        diagnostic(socket, 'ws_membership', {command: input.type});
        replaceSocket(old, socket, 4001, 'Session replaced');
        reclaimSeat(existing, previous);
        scheduleNextHand(existing);
        if (!persist()) return;
        // R711-R3-01: an owed result is copied before the room is shown, inside a room operation like every other
        // settlement path. If that fails the room is marked failed and still owes it; the member sees the settled
        // hand with today's results as last saved (never a partly counted hand); the next save or restart retries.
        if (resultOwed(existing)) roomOperation(existing, 'settlement', () => { confirmSettlement(existing); });
        if (stopping || existing.quarantine) return;
        send(socket, { type: 'joined', room: snapshot(existing, previous.id), playerId: previous.id, token: previous.token });
        send(socket, chatPage(existing)); // latest chat page only (FT-FEAT-011); older pages on request
        broadcast(existing);
      };
      // Invite link opened on the new device for the room this account is already in.
      if (takenOver && input.type === 'join') { restoreMembership(takenOver.room, takenOver.member); return; }
      // Resolve membership from the verified account/session, never a supplied user ID.
      if (input.type === 'currentRoom') {
        if (!accountId) { fail('AUTH_REQUIRED', '로그인이 필요해요.'); return; }
        for (const existing of rooms.values()) {
          const previous = existing.players.find(p => p.accountId === accountId && p.loginId === loginId);
          if (!previous) continue;
          if (previous.expiresAt !== undefined && previous.expiresAt <= Date.now() && !inCurrentHand(existing, previous)) { remove(existing, previous); continue; }
          restoreMembership(existing, previous);
          return;
        }
        diagnostic(socket, 'ws_no_room');
        send(socket, { type: 'noRoom', ...(input.previousCode ? { reason: rooms.has(input.previousCode) ? 'membership-ended' as const : 'room-closed' as const } : {}) });
        return;
      }
      if(accountId && input.type!=='resume' && [...rooms.values()].some(r=>r.players.some(p=>p.accountId===accountId))) {
        fail('ALREADY_JOINED','이 계정은 이미 방에 참여 중이에요. 기존 방으로 다시 접속하거나 먼저 나가 주세요.');return;
      }
      let room: Room;
      let member: Member;
      if (input.type === 'resume') {
        const existing = rooms.get(input.code);
        const previous = existing?.players.find(p => p.token === input.token && (p.expiresAt === undefined || p.expiresAt > Date.now()));
        if (!existing || !previous || (options.authorize && previous.accountId!==accountId)) { fail('SESSION_EXPIRED', '재접속 시간이 지났거나 방이 닫혔어요. 다시 입장해 주세요.'); return; }
        room = existing;
        member = previous;
        const oldSocket = member.socket;
        // Switch ownership before closing the old connection; its close must not evict the new one.
        member.socket = socket;
        clearTimeout(member.expiry);
        member.expiry = undefined;
        member.expiresAt = undefined;
        member.offlineConfirmed = undefined; member.offlineAt = undefined;
        replaceSocket(oldSocket, socket, 4001, 'Session replaced');
        reclaimSeat(room, member);
      } else {
        if (input.type === 'create') {
          if (input.game !== 'holdem') { fail('GAME_ERROR', '현재는 홀덤만 이용할 수 있어요.'); return; }
          if (rooms.size >= (options.maxRooms ?? 1000)) { fail('SERVER_FULL', '서버가 혼잡해요. 잠시 후 다시 시도해 주세요.'); return; }
          let code: string;
          do { code = Array.from({ length: 8 }, () => alphabet[randomInt(alphabet.length)]).join(''); } while (rooms.has(code));
          room = { code, maxPlayers: input.maxPlayers ?? DEFAULT_MAX_PLAYERS, game: input.game, hostId: '', players: [], seatRequests: [], chipLedger: Object.create(null), rebuyRequests: [], rebuyLog: [], preActions: [], preActionSeen: [], rebuySeen: [], chipRevision: 0, chipExpected: 0, nextSeat: 0, dealerSeat: -1, handNumber: 0, settingsRevision: 0, settings: settingsCopy(input.settings ?? DEFAULT_SETTINGS), daily: {date:today(), players:[]}, chat: [], chatSession: randomUUID() };
          rooms.set(code, room);
        } else {
          const existing = rooms.get(input.code);
          if (!existing) { fail('ROOM_NOT_FOUND', '초대 코드를 확인해 주세요. 방이 없거나 닫혔어요.'); return; }
          room = existing;
        }
        if (room.players.length >= MAX_ROOM_MEMBERS) { fail('ROOM_FULL', '방이 가득 찼어요. 최대 20명까지 입장할 수 있어요.'); return; }
        if (room.players.some(p => p.nickname.toLowerCase() === input.nickname.toLowerCase())) {
          fail('NICKNAME_TAKEN', '이 방에서 사용 중인 닉네임이에요. 다른 이름을 입력해 주세요.'); return;
        }
        // Everyone, the host included, joins unseated and picks one of the ten seats. The host's own
        // pick is immediate; other players need the host's approval. Legacy autoSeat seats on join.
        const seat = options.autoSeat ? freeSeat(room) : null;
        // FT-BUG-027: a new member's starting chips are new chips for the room; a returning account's kept
        // balance is not (it is already counted). Refused before anything changes.
        const keptEntry = accountId ? room.chipLedger[accountId] : undefined;
        const returning = !!keptEntry && keptEntry.settingsRevision === room.chipRevision && !room.players.some(p => p.id === keptEntry.playerId);
        if (!returning && chipGrantRefusal(room, undefined, room.settings.startingChips)) {
          fail('GAME_ERROR', '이 방의 칩 총량이 테이블 칩 한도에 도달해 새로 입장할 수 없어요. 방장이 칩을 초기화하면 입장할 수 있어요.'); return;
        }
        // Same account coming back to this room: its kept balance (and player id) return once, unseated.
        const kept = accountId ? takeLedger(room, accountId) : undefined;
        noteLogin(accountId, loginId);
        member = { accountId, loginId, id: kept?.playerId ?? randomUUID(), nickname: input.nickname, token: randomBytes(32).toString('hex'),
          stack: kept?.stack ?? room.settings.startingChips, seat: null, ...(kept ? { seatedBefore: true } : {}), ...(kept?.extra ? { pendingRebuy: kept.extra } : {}),
          // First buy-in, or the kept total of a returning account (unknown stays unknown).
          ...(kept ? (kept.paidIn !== undefined ? { paidIn: kept.paidIn } : {}) : { paidIn: room.settings.startingChips }), socket };
        if (seat !== null) takeSeat(room, member, seat);
        room.players.push(member);
        if (!room.hostId) room.hostId = member.id;
        if (!kept) expectChips(room, member.stack); // a kept balance only moves from the ledger back to the member
        applyRebuys(room);
      }
      member.reviewIndex = 'reviewIndex' in input && input.reviewIndex === true;
      membership = { room, member };
      diagnostic(socket, 'ws_membership', {command: input.type});
      clearTimeout(authTimeout);
      scheduleNextHand(room);
      if (!persist()) return;
      send(socket, { type: 'joined', room: snapshot(room, member.id), playerId: member.id, token: member.token });
      send(socket, chatPage(room)); // latest chat page only (FT-FEAT-011); older pages on request
      broadcast(room);
    }
    socket.on('close', () => {
      diagnostic(socket, 'ws_cleanup', {ownsMembership: membership?.member.socket === socket});
      clearTimeout(authTimeout);
      auth.end('closed'); // 7-3-2 (D7, D8): timers, waits (the last waiter cancels its RPC) and validity
      if (presenceOwner) { presenceOwner = undefined; presence?.unregister(socket); }
      const remaining = (connectionsByIp.get(ip) ?? 1) - 1;
      if (remaining <= 0) connectionsByIp.delete(ip); else connectionsByIp.set(ip, remaining);
      if (!membership || membership.member.socket !== socket || stopping) return;
      const { room, member } = membership;
      // R711-R2-02: a stopped room schedules nothing (no seat hold, expiry or sync): only the connection ends.
      if (room.quarantine) { member.socket = undefined; return; }
      markOffline(room, member, true);
      const closedAt = timing.enabled ? timing.now() : 0;
      if (timing.enabled) timing.emit('game_player_disconnected', { trace: `close.${connections.get(socket)?.connectionId.slice(0, 8) ?? 'conn'}`, roomRef: roomRef(room), handRef: handRef(room.hand?.id),
        street: room.hand?.timingSnapshot().street, isActor: !!room.hand && room.hand.actorId === member.id });
      // FT-BUG-027: an exception here would escape the socket's event emitter and end the process.
      roomOperation(room, 'disconnect', () => withTrace(timing.enabled ? { trace: `close.${connections.get(socket)?.connectionId.slice(0, 8) ?? 'conn'}`, cause: 'disconnect', startedAt: closedAt } : undefined, () => syncGame(room)));
    });
  });

  const heartbeat = setInterval(() => {
    for (const socket of wss.clients) {
      if (!alive.has(socket)) { diagnostic(socket, 'ws_transport_timeout', {pongAgeMs: Date.now() - transportTiming.get(socket)!.pongAt}, 'warn'); terminateSocket(socket, 'heartbeat_timeout'); continue; }
      alive.delete(socket);
      transportTiming.get(socket)!.pingAt = Date.now();
      if (debugLog) diagnostic(socket, 'ws_transport_ping', {}, 'debug');
      socket.ping();
    }
  }, options.heartbeatMs ?? 15_000);
  heartbeat.unref();

  function checkpoint(): LobbyCheckpoint {
    return { version: 1, savedAt: Date.now(), rooms: [...rooms.values()].flatMap(room => room.quarantine ? (room.quarantine.saved ? [room.quarantine.saved] : []) : [roomCheckpoint(room)]) };
  }
  function roomCheckpoint(room: Room): LobbyCheckpoint['rooms'][number] {
    return ({
      code: room.code, game: room.game, hostId: room.hostId, nextSeat: room.nextSeat,
      dealerSeat: room.dealerSeat, handNumber: room.handNumber,
      reviews: room.reviews, settingsRevision: room.settingsRevision, settings: room.settings, daily: room.daily, scoredHandId: room.scoredHandId, startingStacks: room.startingStacks, handAccounts:room.handAccounts, handSeats: room.handSeats, preActions: room.preActions, preActionSeen: room.preActionSeen,
      seatLayout: 10 as const, maxPlayers: room.maxPlayers, seatRequests: room.seatRequests, chipLedger: room.chipLedger, rebuyRequests: room.rebuyRequests, rebuyLog: room.rebuyLog, rebuySeen: room.rebuySeen, chipRevision: room.chipRevision, chipExpected: room.chipExpected,
      players: room.players.map(p => ({loginId:p.loginId, accountId:p.accountId, id:p.id, nickname:p.nickname, token:p.token, stack:p.stack, seat:p.seat, expiresAt:p.expiresAt,
        seatedBefore:p.seatedBefore, seatNotice:p.seatNotice, seatHeldUntil:p.seatHeldUntil, standPending:p.standPending,
        pendingRebuy:p.pendingRebuy, rebuyNotice:p.rebuyNotice, seatRestore:p.seatRestore, paidIn:p.paidIn})),
      hand: room.hand?.checkpoint(),
    });
  }
  function persist() {
    if (stopping) return false;
    if (!options.store) return true;
    options.faultHook?.('checkpoint_saving');
    try { options.store.save(checkpoint()); }
    catch {
      // Never acknowledge state that cannot be made durable.
      stop();
      console.error(JSON.stringify(logRecord({ event: 'persistence_failed' }, 'error')));
      options.onFatal?.();
      return false;
    }
    options.faultHook?.('checkpoint_saved');
    return true;
  }
  function stop() {
    if (stopping) return;
    stopping = true;
    loginChanges.clear(); // nothing is handled after stopping (handle checks it after every answer)
    presence?.clear(); // 9-1: invites and presence are memory only (never restored)
    // 7-3-2 (D8): every connection's auth timers and waits end; unfinished checks are cancelled.
    for (const state of [...authStates.values()]) state.end('server_shutdown');
    for (const check of [...liveChecks]) { check.cancelled = true; check.controller.abort(); check.home.clear(); }
    clearInterval(heartbeat);
    clearInterval(loopMetrics); loopDelay.disable();
    for (const room of rooms.values()) {
      cancelNextHand(room, 'shutdown'); timerCleared(room, 'turn', 'shutdown'); clearTimeout(room.turnTimer); clearTimeout(room.recoveryTimer); clearTimeout(room.offlineTimer);
      for (const member of room.players) { clearTimeout(member.expiry); clearSeatHold(member); }
    }
    for (const socket of wss.clients) terminateSocket(socket, 'server_shutdown');
    wss.close();
  }
  try {
    const saved = options.store?.load();
    if (saved) {
      if (saved.version !== 1 || !Number.isFinite(saved.savedAt) || !Array.isArray(saved.rooms)) throw new Error('Unsupported lobby checkpoint');
      const now = Date.now();
      // Abandoned rooms are not resurrected indefinitely after a long outage.
      const rerun: Room[] = [];
      if (now - saved.savedAt < 24 * 60 * 60 * 1000) for (const r of saved.rooms) {
        if (!/^[A-Z2-9]{8}$/.test(r.code) || r.game !== 'holdem' || !Array.isArray(r.players)) throw new Error('Invalid room checkpoint');
        if (r.maxPlayers !== undefined && !validMaxPlayers(r.maxPlayers)) throw new Error('Invalid room capacity checkpoint');
        // Balances are restored exactly as saved (never cut); a non-integer or negative balance is corrupt data.
        if (r.players.some(p => !Number.isSafeInteger(p.stack) || p.stack < 0)) throw new Error('Invalid room balance checkpoint');
        if (r.players.length > MAX_ROOM_MEMBERS || new Set(r.players.map(p => p.id)).size !== r.players.length
          || new Set(r.players.filter(p => p.accountId).map(p => p.accountId)).size !== r.players.filter(p => p.accountId).length) throw new Error('Invalid room membership checkpoint');
        const room: Room = { maxPlayers: r.maxPlayers ?? DEFAULT_MAX_PLAYERS, code:r.code, game:r.game, hostId:r.hostId, nextSeat:r.nextSeat, dealerSeat:r.dealerSeat, handNumber:r.handNumber,
          settingsRevision: r.settingsRevision ?? 0,
          settings: settingsCopy(r.settings && validRoomSettings(r.settings) ? r.settings : DEFAULT_SETTINGS),
          reviews:r.reviews ?? [], daily:r.daily ?? {date:today(), players:[]}, scoredHandId:r.scoredHandId, startingStacks:r.startingStacks, handAccounts:r.handAccounts,
          players:r.players.map(p => { const { paidIn, ...rest } = p; return validPaidIn(paidIn) ? { ...rest, paidIn } : rest; }), seatRequests: [], chipLedger: restoreLedger(r.chipLedger), rebuyRequests: [], rebuyLog: [], preActions: [], preActionSeen: [], rebuySeen: [],
          // Older checkpoints kept balances against settingsRevision; that value is the starting chip revision.
          chipRevision: Number.isSafeInteger(r.chipRevision) ? r.chipRevision! : r.settingsRevision ?? 0,
          // Older checkpoints have no audit baseline: it is set at the first settled hand after restart.
          chipExpected: Number.isSafeInteger(r.chipExpected) ? r.chipExpected : undefined,
          hand:r.hand ? HoldemHand.restore(r.hand) : undefined, recoveryUntil:now+(options.recoveryMs ?? 30_000),
          // Chat is not saved: a restarted server starts an empty chat session (losing it is accepted).
          chat: [], chatSession: randomUUID() };
        room.dealerSeat = restoreSeats(room, r, room.dealerSeat);
        if (seatedMembers(room.players).length > room.maxPlayers) throw new Error('Seated capacity exceeded in checkpoint');
        restoreRebuys(room, r);
        dropOrphanRebuys(room, new Set(room.seatRequests.map(q => q.id)));
        room.handSeats = restoreHandSeats(room, r.handSeats);
        room.preActions = restorePreActions(r.preActions, room.hand);
        room.preActionSeen = Array.isArray(r.preActionSeen) ? r.preActionSeen.filter((id): id is string => typeof id === 'string' && id.length <= 128).slice(0, 1024) : [];
        if (room.preActions.length) rerun.push(room);
        // Member stacks in the checkpoint already contain a finished hand's result (and any rebuy after it).
        if (room.hand?.complete) room.settledHandId = room.hand.id;
        // Grace timers are not carried over a restart: everyone is offline, and the 30-second recovery
        // window (longer than the 2-second grace) decides when unreturned players are auto-played.
        for (const member of room.players) { member.offlineConfirmed = undefined; member.offlineAt = undefined; member.socket = undefined; }
        rooms.set(room.code, room);
        room.hand?.recoverClock(now);
        for (const member of room.players) {
          member.expiresAt ??= saved.savedAt + seatRetentionMs; // Restart must not renew an offline seat.
          scheduleExpiry(room, member);
          // Nobody is connected after a restart: the 3-minute seat hold counts from the last save, never renewed.
          if (member.seat !== null && !member.standPending) { member.seatHeldUntil ??= saved.savedAt + seatHoldMs; scheduleSeatHold(room, member); }
        }
        settleStanding(room);
        // After the recovery window, players who did not come back count as disconnected (their turns auto-play).
        room.recoveryTimer = setTimeout(guarded(room, 'restart_recovery', () => { room.recoveryTimer = undefined; if (!stopping && rooms.get(room.code) === room) syncGame(room); }), options.recoveryMs ?? 30_000);
        room.recoveryTimer.unref();
        if (room.hand && !room.hand.complete) {
          const restoredDelay = Math.max(1, (room.hand.deadline ?? now + 30_000) - now);
          const timedHand = room.hand, timedRevision = timedHand.revision;
          room.turnTimer = setTimeout(timed(room, 'turn', () => 'restored_' + timerKind(room), restoredDelay, guarded(room, 'turn_timeout', () => timeoutTurn(room, timedHand, timedRevision))), restoredDelay);
          room.turnTimer.unref();
        }
      }
      // R711-R2-01: a saved settled hand whose result was not yet copied (crash between the two saves of
      // confirmSettlement) gets exactly that result now; an identical earlier write is accepted as is.
      for (const room of [...rooms.values()]) if (resultOwed(room)) roomOperation(room, 'restart_reconcile', () => { options.faultHook?.('restore_reconcile'); recordResult(room); });
      // A room saved with no member (its last member left while its result was recorded) is closed now.
      for (const room of [...rooms.values()]) if (!room.players.length && !room.quarantine && !resultOwed(room)) { clearTimeout(room.recoveryTimer); clearTimeout(room.turnTimer); rooms.delete(room.code); }
      // A restored reservation whose owner is already on turn runs now (once all rooms are back).
      // One room's failure must not keep the others (or the server) from starting.
      for (const room of rerun) roomOperation(room, 'restart_rerun', () => syncGame(room));
      if (!persist()) throw new Error('Checkpoint could not be persisted');
    }
  } catch (error) { stop(); throw error; }
  return {
    healthy: () => !stopping,
    // FT-BUG-033 (R2): counts only (no account or login), so the takeover record's bounded lifetime can be observed.
    stats: () => ({ rooms: rooms.size, connections: wss.clients.size, authPending: authPending.size,
      loginChanges: [...loginChanges.values()].reduce((n, changes) => n + changes.length, 0),
      // 7-3-2: counts only (no token, account or login). authStates = connections holding auth state;
      // authChecksJoinable = unsettled checks a request or re-check of the same connection may still join.
      ...(presence ? { friends: presence.stats() } : {}),
      authStates: authStates.size, authChecksJoinable: [...liveChecks].filter(c => !c.cancelled && c.home.get(c.token) === c).length, auth: { ...authCounters } }),
    close() { if (!stopping) persist(); stop(); },
  };
}

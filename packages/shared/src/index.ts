export { evaluate } from './handEvaluation.ts';
export { TABLE_SEAT_COUNT, DEFAULT_MAX_PLAYERS, MAX_ROOM_MEMBERS, validMaxPlayers } from './capacity.ts';
import type { RoomSettings } from './settings.ts';
export { exactNetChips, netChipsWire } from './chipTotals.ts';
export { DEFAULT_SETTINGS, validRoomSettings, SETTINGS_HELP, MAX_REBUY_CHIPS, MIN_STARTING_CHIPS, MAX_STARTING_CHIPS, MAX_TABLE_CHIPS, MAX_PAID_IN_CHIPS, rebuyLimit } from './settings.ts';
export type { RoomSettings } from './settings.ts';
import type { Card, HandReview, HoldemView, PokerAction } from './holdem.js';
export type { HandReview, HandReviewEvent, HandReviewAction, Card, HoldemView, LegalActions, PokerAction, HandPlayer } from './holdem.js';
// Public data contracts. The server alone owns room state and membership.
export type GameId = 'holdem' | 'seotda';

export interface HealthResponse {
  status: 'ok';
  service: 'boardgame-server';
}

export interface LobbyPlayer {
  id: string;
  nickname: string;
  connected: boolean;
  /** Fixed table seat 0..seatCount-1, or null when in the room but not seated. Absent from older servers. */
  seat?: number | null;
  /** Server-owned chip balance in this room (kept while unseated). Absent from older servers. */
  stack?: number;
  /** Disconnected but the seat is held until this server time (epoch ms); null otherwise. */
  seatHeldUntil?: number | null;
  /** The seat is released once the current hand ends (stood up, or the hold expired mid-hand). */
  standingUp?: boolean;
  /** Approved rebuy chips that will be added when this player's current hand ends. */
  pendingChips?: number;
  /** Chips handed to this player in the room since the last chip reset (buy-in + rebuys). null = unknown (older saved room). Absent from older servers. */
  paidIn?: number | null;
  /** Net result at the last hand boundary: settled stack − paidIn. null = unknown. Absent from older servers. */
  net?: number | null;
}

/** A pending rebuy (extra chips) request. The host decides; the server alone grants chips. */
export interface RebuyRequestView {
  id: string;
  playerId: string;
  nickname: string;
  /** Requested extra chips (positive integer). */
  amount: number;
  /** Requester's current balance (live). */
  stack: number;
  /** Already approved chips waiting for the requester's current hand to end. */
  pendingChips: number;
  /** stack + pendingChips + amount: the balance after approval. */
  expectedStack: number;
  requestedAt: number;
}
/** The viewer's most recent rebuy decision. `applied` = the chips are already in the balance. */
export interface RebuyNotice { requestId: string; amount: number; approved: boolean; applied: boolean; at: number;
  /** Set when the server dropped the request because the room's rebuy limit was lowered below it. */
  reason?: 'limit'; limit?: number }
/** The viewer's seat came back after a reconnect inside the hold (shown until the next hand starts). */
export interface SeatRestoreNotice { seat: number; stack: number; at: number }

/**
 * A pending seat request. The server is the only source of seat assignment.
 * Every member sees pending requests (the seat is reserved); only the host can approve or reject.
 */
export interface SeatRequestView {
  id: string;
  playerId: string;
  nickname: string;
  seat: number;
  /** 'sit' = first seat in this room, 'resit' = had a seat before (stood up, seat hold expired, or rejoined). */
  kind: 'sit' | 'resit';
  /** Requester's current chip balance (kept with the member, not the seat). Display only. */
  stack: number;
  requestedAt: number;
  /** Buy-in chips requested with this seat (granted only with the seat). Absent = none / older servers. */
  extraChips?: number;
}
/** The viewer's most recent seat decision, so a rejection survives refresh. */
export interface SeatNotice { requestId: string; seat: number; approved: boolean; at: number }

export interface DailyResult {
  playerId: string; nickname: string; hands: number; wins: number;
  /**
   * Today's exact net chips (FT-BUG-027, R711-03). Within the safe integer range it is `netChips`, as before;
   * beyond it a JSON number cannot hold it exactly, so `netChipsText` carries the exact decimal instead
   * (`netChips` absent). Never rounded.
   */
  netChips?: number; netChipsText?: string;
}
export interface LobbyRoom {
  handReviews?: HandReview[];
  settingsRevision?: number;
  settings?: RoomSettings;
  todayResults?: { date: string; players: DailyResult[] };

  code: string;
  game: GameId;
  hostId: string;
  /** Seated player capacity, independent of physical positions and membership. */
  maxPlayers: number;
  /** Absent on older servers (use maxPlayers for their physical layout). */
  seatCount?: number;
  maxMembers?: number;
  holdem?: HoldemView;
  nextHandAt?: number | null;
  fundedPlayers?: number;
  players: LobbyPlayer[];
  seatRequests?: SeatRequestView[];
  seatNotice?: SeatNotice | null;
  rebuyRequests?: RebuyRequestView[];
  rebuyNotice?: RebuyNotice | null;
  seatRestore?: SeatRestoreNotice | null;
  /** Seat of each player dealt into `holdem`, kept until the next hand (also for players who left mid-hand). Absent on older servers. */
  handSeats?: Record<string, number>;
  /** The viewer's own reservation for the running hand (never other players'). null = none; absent = older server. */
  // 7-5 PLAY-02: a check reservation is `action: 'call'` + `checkOnly` (older clients show it on their check/call button).
  preAction?: { handId: string; action: 'fold' | 'call'; checkOnly?: true } | null;
  /**
   * FT-FEAT-011 table chat session. Changes when the game session ends (new game / restart), so clients
   * drop the chat they hold. Absent = the server has no chat, reactions, rabbit hunting or card showing.
   */
  chatSession?: string;
  /** FT-UI-026: the server takes `setShownCards` (show / hide / show again a voluntarily shown card until the next hand). Absent = older server. */
  cardVisibility?: true;
  /** 7-3: the server takes `transferHost` (manual host transfer). Absent = older server. */
  hostTransfer?: true;
  /** 7-5 PLAY-02: the server takes `preAction` `check` (a check-only reservation). Absent = older server. */
  checkReservation?: true;
  /** 7-5 R1: the server takes `preAction` `callAny` (explicit unconditional call). A bare `call` is check-only there. Absent = older server. */
  callAnyReservation?: true;
  /**
   * FT-FEAT-011 review index (clients that asked for it): which saved hands exist, newest first, with the
   * revision that changes when a card is shown. Details are fetched with `handReview`. Clients that did
   * not ask keep receiving `handReviews` as before.
   */
  handReviewIndex?: HandReviewIndexEntry[];
}
export interface HandReviewIndexEntry { handId: string; number: number; revision: number; smallBlind: number; bigBlind: number }

/** Room chat message. The sender is set by the server from the verified membership. */
export interface ChatMessage { seq: number; senderId: string; nickname: string; text: string; at: number }
export const CHAT_MAX_LENGTH = 200;
export const CHAT_PAGE_SIZE = 30;
/** Free emotions shown next to the sender's own seat. */
export const EMOTE_IDS = ['heart', 'angry', 'laugh', 'sad', 'surprised', 'thumbs'] as const;
/** Free effects thrown from the sender's seat to another player's seat. */
export const THROW_IDS = ['water-gun', 'heart-throw', 'arrow', 'tomato', 'egg', 'rose'] as const;
export type EmoteId = typeof EMOTE_IDS[number];
export type ThrowId = typeof THROW_IDS[number];
export type ReactionId = EmoteId | ThrowId;
export const REACTION_COOLDOWN_MS = 3000;
export interface ReactionEvent { id: string; kind: ReactionId; fromId: string; fromSeat: number; targetId?: string; toSeat?: number; at: number }

/**
 * 9-1 friend presence, as the server sees it (sent only for the viewer's accepted friends; never a room code or game detail).
 * online = a verified presence connection and no room; playing = a member of a waiting room or a game; offline = otherwise.
 */
export type FriendStatus = 'online' | 'playing' | 'offline';
/** 9-1 direct game invite lifetime (server clock). */
export const GAME_INVITE_TTL_MS = 60_000;
/** A game invite as its recipient sees it. The room code is given only after an accepted answer. */
export interface GameInviteView { id: string; fromId: string; fromNickname: string; expiresAt: number; serverNow: number }
/** The sender's view of one invite attempt or of what became of it. */
export type InviteOutcome = 'sent' | 'duplicate' | 'accepted' | 'declined' | 'expired' | 'cancelled'
  | 'not_friend' | 'offline' | 'busy' | 'not_in_room' | 'limited' | 'unavailable';
/** The recipient's answer: `join` carries the room code for the ordinary join request. */
export type InviteAnswerOutcome = 'join' | 'declined' | 'expired' | 'unavailable' | 'not_friend' | 'busy' | 'full';

/** `reviewIndex`: this client fetches hand review details on demand (snapshots carry only the index). */
export type EntryRequest =
  | { type: 'create'; nickname: string; game: GameId; settings?: RoomSettings; maxPlayers?: number; reviewIndex?: boolean }
  /** `inviteId` is server-internal (set from `joinInvite`); a code join on the wire never carries one. */
  | { type: 'join'; nickname: string; code: string; reviewIndex?: boolean; inviteId?: string }
  /**
   * 9-1 R2: accept a game invite by joining with its id only. The server finds the room from the invite, checks the
   * invite and the friendship again and runs the ordinary join; the room code first reaches the client in `joined`.
   */
  | { type: 'joinInvite'; nickname: string; inviteId: string; reviewIndex?: boolean };

export type ClientMessage = EntryRequest
  | { type: 'currentRoom'; previousCode?: string; reviewIndex?: boolean }
  | { type: 'ping'; id: number }
  | { type: 'resume'; code: string; token: string; reviewIndex?: boolean }
  | { type: 'leave' }
  | { type: 'updateSettings'; settings: RoomSettings; expectedRevision?: number; requestId?: string }
  | { type: 'startHand'; previousHandId: string | null; expectedSettingsRevision?: number }
  | { type: 'revealCards'; handId: string }
  | { type: 'revealRiver'; handId: string }
  | { type: 'resetChips'; handId: string }
  // Seat selection (everyone, host included, picks a seat). The host's own pick is immediate;
  // others wait for host approval. A seat never grants chips itself. `extraChips` (FT-FEAT-008) asks
  // for a buy-in above the chips already held: the server queues it as an ordinary rebuy (same limit)
  // attached to this seat request, granted only if the seat is taken and dropped otherwise.
  | { type: 'requestSeat'; seat: number; extraChips?: number; clientRequestId?: string }
  // FT-FEAT-009: reserve FOLD or an unconditional CALL for this hand while it is not your turn
  // (null cancels). The server runs it once when the turn arrives, through the normal action checks.
  // 7-5 PLAY-02 (servers with `checkReservation`): CHECK only checks; a bet or raise, or a new street, cancels it.
  // 7-5 R1 (servers with `callAnyReservation`): CALL ANY is the explicit unconditional call; a bare CALL (older clients'
  // combined check/call button) is check-only and refused once chips are owed. Newer clients never send CALL.
  | { type: 'preAction'; handId: string; street: 'preflop' | 'flop' | 'turn' | 'river'; requestId: string; action: 'fold' | 'call' | 'check' | 'callAny' | null }
  | { type: 'cancelSeatRequest' }
  | { type: 'resolveSeatRequest'; requestId: string; approve: boolean }
  // Leave the seat but stay in the room as a spectator. Takes effect after the current hand;
  // the chip balance stays with the member. Re-seating needs the host's approval again.
  | { type: 'standUp' }
  // 7-3 manual host transfer (servers with `hostTransfer`): the host hands the role to another connected, seated
  // player at once (no acceptance step). Pending seat and chip requests stay; the game is not touched.
  | { type: 'transferHost'; playerId: string }
  // Rebuy (policy C): separate from seat requests. The amount is a request; the server grants it
  // only on the host's approval, once, and applies it after the requester's current hand.
  // clientRequestId (optional UUID) makes a resend idempotent: the same id never grants twice.
  | { type: 'requestRebuy'; amount: number; clientRequestId?: string }
  | { type: 'cancelRebuyRequest' }
  | { type: 'resolveRebuyRequest'; requestId: string; approve: boolean }
  | { type: 'act'; handId: string; revision: number; action: PokerAction; amount?: number }
  // FT-FEAT-011 (none of these touch game state, bets, chips or timers except the rabbit wait extension).
  | { type: 'chat'; text: string }
  /** Older chat page: messages with seq < before (latest page when absent). */
  | { type: 'chatHistory'; before?: number }
  | { type: 'reaction'; kind: ReactionId; targetId?: string }
  | { type: 'rabbitHunt'; handId: string }
  | { type: 'showCard'; handId: string; index: 0 | 1 }
  /** FT-UI-026 (servers with `cardVisibility`): show or hide one or both of my voluntarily shown cards as one event. */
  | { type: 'setShownCards'; handId: string; indexes: (0 | 1)[]; shown: boolean }
  /** One saved hand review for this viewer; `knownRevision` = the revision already cached. */
  | { type: 'handReview'; handId: string; knownRevision?: number }
  // 9-1 (servers that answer `friendPresence`). Sent on a connection that holds no room membership (the presence
  // connection): `presence` registers it (or asks for a fresh friend check); older servers answer INVALID_REQUEST.
  | { type: 'presence' }
  /** Invite an accepted, online friend (account id) to the room this account is a member of. */
  | { type: 'gameInvite'; friendId: string; requestId: string }
  | { type: 'inviteResponse'; inviteId: string; accept: boolean };

export { safeCloseReason, logRecord, validConnectionId, transportFailure, DIAGNOSTIC_SLOW_MS, redactSecrets, stackFrames } from './connectionDiagnostics.ts';
export type { LogLevel } from './connectionDiagnostics.ts';

export type ErrorCode = 'INVALID_REQUEST' | 'ROOM_NOT_FOUND' | 'ROOM_FULL'
  | 'AUTH_REQUIRED' | 'AUTH_UNAVAILABLE' | 'NICKNAME_TAKEN' | 'SESSION_EXPIRED' | 'ALREADY_JOINED' | 'RATE_LIMITED' | 'SERVER_FULL' | 'GAME_ERROR'
  | 'SEAT_UNAVAILABLE' | 'SEAT_REQUEST_INVALID' | 'REBUY_REQUEST_INVALID' | 'PRE_ACTION_INVALID';

export type ServerMessage =
  | { type: 'connection'; serverId: string; connectionId: string }
  | { type: 'pong'; id: number }
  | { type: 'joined'; room: LobbyRoom; playerId: string; token: string }
  | { type: 'room'; room: LobbyRoom }
  | { type: 'left' }
  | { type: 'noRoom'; reason?: 'room-closed' | 'membership-ended' }
  | { type: 'settingsUpdated'; settings: RoomSettings; settingsRevision?: number; requestId?: string }
  | { type: 'error'; code: ErrorCode; message: string; recoverable?: boolean; requestId?: string }
  | { type: 'chat'; message: ChatMessage }
  | { type: 'chatPage'; session: string; messages: ChatMessage[]; hasMore: boolean; before?: number }
  | { type: 'reaction'; reaction: ReactionEvent }
  /** Sent only to the requester: the cards that would have completed the board, in board order. */
  | { type: 'rabbit'; handId: string; cards: Card[] }
  /** Quiet refusal of a FT-FEAT-011 request (the client keeps the game error line clear). */
  | { type: 'handReview'; review: HandReview }
  | { type: 'handReviewNotModified'; handId: string; revision: number }
  | { type: 'requestRejected'; request: 'chat' | 'chatHistory' | 'reaction' | 'rabbitHunt' | 'showCard' | 'setShownCards' | 'handReview'; reason: string }
  // 9-1, presence connection only. `full` = every accepted friend (replaces the list); otherwise only changed ones.
  | { type: 'friendPresence'; statuses: Record<string, FriendStatus>; full: boolean; /** 9-1 R1: no longer authorized: show nothing for these. */ removed?: string[] }
  | { type: 'gameInvite'; invite: GameInviteView }
  /** The invite is gone for this recipient (expired, cancelled because a party lost eligibility, or answered elsewhere). */
  | { type: 'inviteClosed'; inviteId: string; reason: 'expired' | 'cancelled' | 'answered' }
  /**
   * 9-1 R4: every invite this account may still answer, in full, after frames were held back (auth gap). A card not in
   * it is gone. Never carries a room code. Older clients ignore it.
   */
  | { type: 'inviteList'; invites: GameInviteView[] }
  | { type: 'inviteResult'; friendId: string; outcome: InviteOutcome; requestId?: string; inviteId?: string; expiresAt?: number; serverNow?: number }
  | { type: 'inviteAnswer'; inviteId: string; outcome: InviteAnswerOutcome; code?: string };

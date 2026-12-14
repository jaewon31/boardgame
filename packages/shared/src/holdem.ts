export type Card = `${number}${'s' | 'h' | 'd' | 'c'}`;
export type PokerAction = 'fold' | 'check' | 'call' | 'raise' | 'allIn';
export interface HandPlayer {
  id: string;
  nickname: string;
  stack: number;
  roundBet: number;
  totalBet: number;
  folded: boolean;
  allIn: boolean;
  cards: Card[] | null;
  revealed: boolean;
  /**
   * FT-FEAT-011: hole cards this player chose to show one by one after the hand settled,
   * by index (null = still hidden). Only shown cards are ever filled in. Absent = none / older server.
   */
  shownCards?: Array<Card | null>;
  /** FT-BUG-015: indexes this player showed voluntarily after settlement (also when both are shown). */
  voluntaryShown?: number[];
}
export interface LegalActions {
  canCheck: boolean;
  callAmount: number;
  canRaise: boolean;
  minRaiseTo: number;
  maxRaiseTo: number;
  canAllIn: boolean;
}
export interface RunoutView {
  phase: 'dealing' | 'squeezing';
  nextStreet: 'flop' | 'turn' | 'river' | 'showdown';
  deadline: number;
  playerId: string | null;
  // Only the selected player receives this card before public river revelation.
  card: Card | null;
}
/** FT-FEAT-011 structured action record (optional: older saved reviews only have `text`). */
export interface HandReviewAction {
  playerId: string;
  kind: 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'allIn';
  /** Chips this action put into the pot (0 for fold/check). */
  amount: number;
  /** The player's total bet on this street after the action. */
  to: number;
  /** Stack right before the action. */
  stackBefore: number;
  /** Pot (all contributions so far, all streets) right before the action. */
  potBefore: number;
  /** Chips the player needed to call right before the action (0 = could check). */
  toCall: number;
  /** Played by the turn timer, or a fold caused by leaving the room. */
  reason?: 'timeout' | 'leave';
}
export interface HandReviewEvent { street: HoldemView['street']; text: string; board: Card[]; pot: number;
  action?: HandReviewAction;
  /** Blind posts on the opening event (absent on older reviews). */
  blinds?: { playerId: string; kind: 'sb' | 'bb'; amount: number }[] }
export interface HandReview { netChips?: Record<string, number>; hand: HoldemView; events: HandReviewEvent[];
  /** Stack of each dealt player when the hand started (absent on older reviews). */
  startingStacks?: Record<string, number>;
  /** true = `voluntaryShown` is recorded for this review, so a public hand without it was shown by the game (showdown/all-in). Absent = unknown (older review). */
  revealSourcesKnown?: boolean }
export interface HoldemView {
  /** Presentation-only public action metadata. No player identity or private cards. */
  audioAction?: { allIn?: boolean; revision: number; kind: 'check' | 'call' | 'bet' | 'raise' | 'fold' };
  /** Additive display metadata. No persistence or settlement dependency. */
  serverNow?: number;
  turnDurationMs?: number;
  allInShowdown?: boolean;
  potDisplay?: { phase: 'betting' | 'runout' | 'complete'; total: number; pending: number; pots: { amount: number; eligibleIds: string[]; winnerIds: string[]; settlementIndexes: number[] }[]; refunds: { playerId: string; amount: number }[] };
  potDetails?: { pots: { amount: number; eligibleIds: string[] }[]; refunds: { playerId: string; amount: number }[] };
  runout?: RunoutView | null;
  id: string;
  number: number;
  revision: number;
  street: 'preflop' | 'flop' | 'turn' | 'river' | 'complete';
  dealerId: string;
  smallBlindId: string;
  bigBlindId: string;
  smallBlind: number;
  bigBlind: number;
  board: Card[];
  players: HandPlayer[];
  pot: number;
  actorId: string | null;
  deadline: number | null;
  legal: LegalActions | null;
  canReveal: boolean;
  lastEvent: string;
  payouts: { playerId: string; amount: number; handName: string }[];
  refunds: { playerId: string; amount: number }[];
  /**
   * Settled pots (main pot first). `awards` (8-2 R3, optional): the chips each of `winnerIds` received from this pot, in
   * the same order (odd chips included, as the server paid them). Absent from servers and saved hands before it.
   */
  pots: { amount: number; winnerIds: string[]; awards?: number[] }[];
}

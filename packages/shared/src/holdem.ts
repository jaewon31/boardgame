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
export interface HandReviewEvent { street: HoldemView['street']; text: string; board: Card[]; pot: number }
export interface HandReview { netChips?: Record<string, number>; hand: HoldemView; events: HandReviewEvent[] }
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
  pots: { amount: number; winnerIds: string[] }[];
}

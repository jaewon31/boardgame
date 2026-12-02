import { evaluate, type Card, type HandReview, type HandReviewAction, type HoldemView } from '@boardgame/shared';

// FT-FEAT-011 hand review model (pure). Built only from what the server saved: nothing is guessed.

const STREETS = ['preflop', 'flop', 'turn', 'river'] as const;
export type ReviewStreet = typeof STREETS[number];
export const STREET_NAME: Record<ReviewStreet, string> = { preflop: '프리플랍', flop: '플랍', turn: '턴', river: '리버' };
export const ACTION_NAME: Record<HandReviewAction['kind'], string> = { fold: 'FOLD', check: 'CHECK', call: 'CALL', bet: 'BET', raise: 'RAISE', allIn: 'ALL-IN' };

/** Table positions from the hand's own dealer/blind ids and seat order (BTN, SB, BB, UTG … CO). */
export function positionLabels(hand: Pick<HoldemView, 'players' | 'dealerId' | 'smallBlindId' | 'bigBlindId'>): Record<string, string> {
  const ids = hand.players.map(p => p.id), n = ids.length, labels: Record<string, string> = {};
  if (n === 2) { labels[hand.dealerId] = 'BTN/SB'; labels[ids.find(id => id !== hand.dealerId)!] = 'BB'; return labels; }
  const bb = ids.indexOf(hand.bigBlindId);
  const rest = Array.from({ length: Math.max(0, n - 3) }, (_, i) => ids[(bb + 1 + i) % n]);
  const tailCount = Math.min(Math.max(rest.length - 1, 0), 3);
  const tailNames = tailCount ? ['LJ', 'HJ', 'CO'].slice(3 - tailCount) : [];
  const front = ['UTG', 'UTG+1', 'UTG+2', 'MP'];
  rest.forEach((id, i) => { const fromEnd = rest.length - i; labels[id] = fromEnd <= tailNames.length ? tailNames[tailNames.length - fromEnd] : front[i] ?? `UTG+${i}`; });
  labels[hand.dealerId] = 'BTN'; labels[hand.smallBlindId] = 'SB'; labels[hand.bigBlindId] = 'BB';
  return labels;
}

/** Stack at the start: saved value, or (older reviews) the final stack minus the saved net result — exact, not estimated. */
export function startingStack(review: HandReview, playerId: string): number | undefined {
  const saved = review.startingStacks?.[playerId];
  if (saved !== undefined) return saved;
  const net = review.netChips?.[playerId], player = review.hand.players.find(p => p.id === playerId);
  return net !== undefined && player ? player.stack - net : undefined;
}

export interface ReviewLine { playerId?: string; text: string; action?: HandReviewAction; blind?: 'sb' | 'bb'; amount?: number }
export interface ReviewStreetView { street: ReviewStreet; board: Card[]; potStart: number; lines: ReviewLine[] }
const SYSTEM = /^(공용 카드 공개|리버 공개|핸드 종료 · 결과 확정|올인 베팅 종료)/;
/** Streets in order with the board, pot at the street's start and its actions (text-only lines for older reviews). */
export function reviewStreets(review: HandReview): ReviewStreetView[] {
  const out: ReviewStreetView[] = [];
  for (const street of STREETS) {
    const events = review.events.filter(e => e.street === street);
    if (!events.length) continue;
    const lines: ReviewLine[] = [];
    for (const e of events) {
      if (e.blinds) { for (const b of e.blinds) lines.push({ playerId: b.playerId, blind: b.kind, amount: b.amount, text: '' }); continue; }
      if (e.action) { lines.push({ playerId: e.action.playerId, action: e.action, text: e.text }); continue; }
      if (!SYSTEM.test(e.text) && !/개인 패 배분/.test(e.text)) lines.push({ text: e.text });
    }
    out.push({ street, board: events.at(-1)!.board, potStart: events[0].pot, lines });
  }
  return out;
}
/** Amount shown with an action: the street total for bets/raises/all-ins, the paid amount for calls. */
export const actionAmount = (a: HandReviewAction) => a.kind === 'call' ? a.amount : a.kind === 'fold' || a.kind === 'check' ? 0 : a.to;

/** Cards a review shows for a player: own (viewer copy), revealed, or individually shown cards; never more. */
export const reviewCards = (player: HoldemView['players'][number]): (Card | undefined)[] => [0, 1].map(i => player.cards?.[i] ?? player.shownCards?.[i] ?? undefined);

/** Final hand name: the server's for winners; for other fully public hands on a full board, the shared evaluator. */
export function finalHandName(hand: HoldemView, playerId: string, viewer: string | null): string | null {
  const payout = hand.payouts.find(p => p.playerId === playerId && p.amount > 0);
  if (payout && hand.payouts.some(p => p.handName !== '상대 폴드')) return payout.handName;
  const player = hand.players.find(p => p.id === playerId);
  const publicCards = player && (player.revealed || player.id === viewer) && !player.folded ? player.cards : null;
  if (!publicCards || publicCards.length !== 2 || hand.board.length !== 5) return payout ? payout.handName : null;
  // Display only: impossible input (a repeated card) must not take the review down (6-4-6).
  try { return evaluate([...publicCards, ...hand.board]).name; } catch { return null; }
}
/** Main and side pots with winners (display merge from the server when present). */
export function reviewPots(hand: HoldemView): { amount: number; winnerIds: string[] }[] {
  if (hand.potDisplay?.phase === 'complete' && hand.potDisplay.pots.length) return hand.potDisplay.pots.map(p => ({ amount: p.amount, winnerIds: p.winnerIds }));
  return hand.pots;
}
export const signed = (value: number, format: (v: number) => string) => `${value > 0 ? '+' : value < 0 ? '−' : '±'}${format(Math.abs(value))}`;

/**
 * Why a player's cards are public in a review (FT-BUG-015): 'voluntary' = shown by the player after
 * settlement, 'game' = showdown / all-in exposure, 'own' = the viewer, 'hidden', 'unknown' = an older
 * review that did not record the source (never guessed).
 */
export function revealSource(review: HandReview, player: HoldemView['players'][number], viewer: string | null): 'voluntary' | 'game' | 'own' | 'hidden' | 'unknown' {
  if (player.voluntaryShown?.length) return 'voluntary';
  if (player.id === viewer) return 'own';
  if (!player.cards && !player.shownCards) return 'hidden';
  return review.revealSourcesKnown ? 'game' : 'unknown';
}

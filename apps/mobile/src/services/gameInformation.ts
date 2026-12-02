import type { Card, HoldemView } from '@boardgame/shared';
import { evaluate as evaluateStrict } from '@boardgame/shared';

/** Display-only evaluation: impossible input (a repeated card) yields null instead of throwing (6-4-6). The server settles hands itself. */
function evaluate(cards: Card[]) { try { return evaluateStrict(cards); } catch { return null; } }

export function currentHand(hand: HoldemView, playerId: string | null, boardCount = hand.board.length) {
  const player = hand.players.find(p => p.id === playerId);
  if (player?.folded || hand.street === 'preflop' || boardCount < 3 || player?.cards?.length !== 2) return null;
  return evaluate([...player.cards, ...hand.board.slice(0, boardCount)]);
}
export function winningHands(hand: HoldemView) {
  if (hand.street !== 'complete' || hand.board.length !== 5) return [];
  return hand.payouts.flatMap(payout => {
    const player = hand.players.find(p => p.id === payout.playerId);
    if (payout.amount <= 0 || !player?.revealed || player.cards?.length !== 2) return [];
    const best = evaluate([...player.cards, ...hand.board]);
    if (!best || best.name !== payout.handName) return [];
    return [{ player, best, pots: (hand.potDisplay?.pots ?? hand.pots).flatMap((p, i) => p.winnerIds.includes(player.id) ? [i] : []) }];
  });
}
export function turnRemaining(hand: HoldemView, serverNow: number) {
  return hand.actorId && hand.street !== 'complete' && !hand.runout && hand.deadline !== null ? Math.max(0, Math.ceil((hand.deadline - serverNow) / 1000)) : 0;
}
export function turnVisual(seconds: number, durationMs: number) {
  const ratio = Math.max(0, Math.min(1, seconds * 1000 / Math.max(1, durationMs)));
  return { ratio, color: ratio <= .2 ? '#FF847C' : ratio <= .5 ? '#F0C97A' : '#C9A75A' };
}

/** Server epoch plus monotonic elapsed time; a local wall-clock correction cannot move a turn. */
export function serverClockNow(serverAtReceipt: number | undefined, receivedMono: number, nowMono: number, localNow: number) {
  return serverAtReceipt === undefined ? localNow : serverAtReceipt + Math.max(0, nowMono - receivedMono);
}

/**
 * 6-4-5 winning-hand emphasis on the table. Same five cards as winningHands (the shared evaluator the server settles with,
 * on the server's public cards, only when the server's hand name matches), so no protocol change is needed.
 * - null: nothing to emphasise (no showdown, board not complete, or a paid winner whose five cannot be confirmed).
 * - board: board cards used by the winning five, or null when winners use different board cards (split/side pots
 *   with different hands): then the board stays as it is rather than suggesting one winner's five for all.
 * - hole: per winner, which of their own two cards are in their five (board-only fives use none).
 */
export interface WinHighlight { board: Card[] | null; hole: Record<string, Card[]> }
export function winningHighlight(hand: HoldemView): WinHighlight | null {
  const winners = winningHands(hand);
  const paid = hand.payouts.filter(p => p.amount > 0);
  if (!winners.length || winners.length !== paid.length) return null;
  // Equal fives can differ in cards (e.g. the board plays but a hole card ties a board card): show the one using the fewest
  // hole cards, the board alone first. Same score as the server's five, so the hand shown never changes.
  const fives = winners.map(w => fewestHole(w.player.cards!, hand.board, w.best));
  const onBoard = fives.map(five => hand.board.filter(c => five.includes(c)));
  const same = onBoard.every(cards => cards.length === onBoard[0].length && cards.every(c => onBoard[0].includes(c)));
  return { board: same ? onBoard[0] : null, hole: Object.fromEntries(winners.map((w, i) => [w.player.id, w.player.cards!.filter(c => fives[i].includes(c))])) };
}
function fewestHole(hole: Card[], board: Card[], best: { score: number; cards: Card[] }): Card[] {
  if (evaluate(board)?.score === best.score) return board;
  for (const card of hole) { const one = evaluate([card, ...board]); if (one?.score === best.score) return one.cards; }
  return best.cards;
}
/** Look of one card under the emphasis: in the five, outside it (dimmed, still readable), or untouched. */
export type WinMarkKind = 'used' | 'dim' | null;
export const boardMark = (win: WinHighlight | null, card: Card | undefined): WinMarkKind =>
  !win?.board || !card ? null : win.board.includes(card) ? 'used' : 'dim';
export const holeMark = (win: WinHighlight | null, playerId: string, card: Card | undefined): WinMarkKind =>
  !win || !card || !(playerId in win.hole) ? null : win.hole[playerId].includes(card) ? 'used' : 'dim';

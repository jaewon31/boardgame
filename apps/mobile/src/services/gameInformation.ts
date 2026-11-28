import type { HoldemView } from '@boardgame/shared';
import { evaluate } from '@boardgame/shared';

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
    if (best.name !== payout.handName) return [];
    return [{ player, best, pots: (hand.potDisplay?.pots ?? hand.pots).flatMap((p, i) => p.winnerIds.includes(player.id) ? [i] : []) }];
  });
}
export function turnRemaining(hand: HoldemView, serverNow: number) {
  return hand.actorId && hand.street !== 'complete' && !hand.runout && hand.deadline !== null ? Math.max(0, Math.ceil((hand.deadline - serverNow) / 1000)) : 0;
}
export function turnVisual(seconds: number, durationMs: number) {
  const ratio = Math.max(0, Math.min(1, seconds * 1000 / Math.max(1, durationMs)));
  return { ratio, color: ratio <= .2 ? '#FF847C' : ratio <= .5 ? '#FFD479' : '#D6FF94' };
}

/** Server epoch plus monotonic elapsed time; a local wall-clock correction cannot move a turn. */
export function serverClockNow(serverAtReceipt: number | undefined, receivedMono: number, nowMono: number, localNow: number) {
  return serverAtReceipt === undefined ? localNow : serverAtReceipt + Math.max(0, nowMono - receivedMono);
}

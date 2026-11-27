import type { LegalActions, PokerAction } from '@boardgame/shared';

/**
 * Pre-actions (FT-FEAT-009): a player who is not on turn may reserve FOLD or an unconditional CALL.
 *
 * Server-owned and tied to one hand id. When the player's turn arrives the reservation is turned
 * into an ordinary action and sent through the hand's own `act` (same validation as a button press),
 * exactly once, and then removed. It never invents a rule:
 *  - fold → fold (as reserved);
 *  - call → check when nothing is owed, otherwise call; the hand's call already caps the amount at the
 *    remaining stack (all-in call), and the amount is whatever is owed when the turn arrives, so
 *    later raises are called too ("unconditional call").
 * Reservations of players who can no longer act (folded, all-in, out of the hand) or of another hand
 * are dropped. Execution happens before the disconnect auto check/fold, never after it.
 */
export type PreActionKind = 'fold' | 'call';
export interface PreAction { playerId: string; handId: string; action: PreActionKind; setAt: number }
export interface PreActionHand {
  id: string;
  complete: boolean;
  actorId: string | null;
  players: ReadonlyArray<{ id: string; folded: boolean; stack: number }>;
  legalFor(id: string): LegalActions | null;
  act(id: string, action: PokerAction, amount?: number): void;
}

/** Why a reservation cannot be set now (undefined = it can). */
export function reserveRefusal(hand: PreActionHand | undefined, playerId: string, handId: string): string | undefined {
  if (!hand || hand.id !== handId || hand.complete) return '이미 끝났거나 지난 판이라 예약할 수 없어요.';
  const player = hand.players.find(p => p.id === playerId);
  if (!player) return '이번 판에 참여하지 않아 예약할 수 없어요.';
  if (player.folded) return '이미 폴드해서 예약할 수 없어요.';
  if (player.stack === 0) return '올인 상태라 더 할 수 있는 액션이 없어요.';
  return undefined;
}

/** Keep only reservations that can still run in this hand. */
export function prunePreActions(list: PreAction[], hand: PreActionHand | undefined): PreAction[] {
  if (!hand || hand.complete) return [];
  return list.filter(r => r.handId === hand.id && reserveRefusal(hand, r.playerId, r.handId) === undefined);
}

/** The concrete action a reservation turns into for the legal actions now on offer. */
export function resolvePreAction(kind: PreActionKind, legal: LegalActions): PokerAction {
  if (kind === 'fold') return 'fold';
  return legal.canCheck ? 'check' : 'call';
}

/**
 * Run every reservation whose owner is now on turn (several players in a row may have one).
 * Each runs once through `hand.act`; it is removed before acting, so a failure cannot repeat it.
 */
export function runPreActions(list: PreAction[], hand: PreActionHand | undefined, onRun?: (r: PreAction, action: PokerAction) => void): PreAction[] {
  let pending = prunePreActions(list, hand);
  for (let guard = 0; hand && !hand.complete && guard < 64; guard++) {
    const actor = hand.actorId;
    const reservation = actor ? pending.find(r => r.playerId === actor) : undefined;
    const legal = actor ? hand.legalFor(actor) : null;
    if (!reservation || !legal) break;
    pending = pending.filter(r => r !== reservation);
    const action = resolvePreAction(reservation.action, legal);
    try { hand.act(reservation.playerId, action); } catch { break; } // validation refused: leave the turn to the player/timer
    onRun?.(reservation, action);
    pending = prunePreActions(pending, hand);
  }
  return pending;
}

/** Checkpoint validation: well-formed entries of the restored hand only, one per player. */
export function restorePreActions(saved: unknown, hand: PreActionHand | undefined): PreAction[] {
  if (!Array.isArray(saved)) return [];
  const seen = new Set<string>();
  const list: PreAction[] = [];
  for (const r of saved as Partial<PreAction>[]) {
    if (!r || typeof r.playerId !== 'string' || typeof r.handId !== 'string' || (r.action !== 'fold' && r.action !== 'call') || seen.has(r.playerId)) continue;
    seen.add(r.playerId);
    list.push({ playerId: r.playerId, handId: r.handId, action: r.action, setAt: Number.isFinite(r.setAt) ? r.setAt! : Date.now() });
  }
  return prunePreActions(list, hand);
}

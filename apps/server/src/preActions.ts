import type { LegalActions, PokerAction } from '@boardgame/shared';

/**
 * Pre-actions (FT-FEAT-009): a player who is not on turn may reserve FOLD, an unconditional CALL (`callAny`, 7-5 R1) or
 * (7-5 PLAY-02) a CHECK.
 *
 * Server-owned and tied to one hand id. When the player's turn arrives the reservation is turned
 * into an ordinary action and sent through the hand's own `act` (same validation as a button press),
 * exactly once, and then removed. It never invents a rule:
 *  - fold → fold (as reserved);
 *  - callAny → call; the hand's call already caps the amount at the remaining stack (all-in call), and the amount is
 *    whatever is owed when the turn arrives, so later raises are called too ("unconditional call").
 * Reservations of players who can no longer act (folded, all-in, out of the hand) or of another hand
 * are dropped. Execution happens before the disconnect auto check/fold, never after it.
 *
 * 7-5 PLAY-02 check reservation: only ever a check. It belongs to the street it was made on and is dropped the moment
 * its owner owes chips (a bet or raise after it was made) or the street changes, so it can never call, fold or call
 * all-in.
 *
 * 7-5 R1 (C75-01): clients before 7-5 send the same `call` for their combined check/call button, so a `call` request
 * never says "call whatever is owed". It is a LEGACY request: stored as a check when nothing is owed and refused when
 * chips are owed (in any arrival order — also after a bet or all-in that reached the server first), so it can never
 * commit chips. Only the explicit `callAny` request (newer clients, servers advertising `callAnyReservation`) reserves
 * an unconditional call. Reservations are stored as `callAny`; any saved `call` (written before 7-5 or before R1)
 * is legacy and restored as a check or dropped.
 */
/** What a client may request. `call` = legacy (check only). */
export type PreActionRequest = 'fold' | 'check' | 'call' | 'callAny';
/** What the server stores and runs. */
export type PreActionKind = 'fold' | 'check' | 'callAny';
export interface PreAction { playerId: string; handId: string; action: PreActionKind; setAt: number; street?: string }
export interface PreActionHand {
  id: string;
  complete: boolean;
  actorId: string | null;
  players: ReadonlyArray<{ id: string; folded: boolean; stack: number }>;
  legalFor(id: string): LegalActions | null;
  act(id: string, action: PokerAction, amount?: number): void;
  /** Chips this player must still put in to stay in this betting round (0 = could check). */
  owedBy(id: string): number;
  timingSnapshot(): { street: string };
}
/** A check reservation is valid only on its own street while nothing is owed. */
const checkStale = (r: PreAction, hand: PreActionHand) => r.action === 'check' && (r.street !== hand.timingSnapshot().street || hand.owedBy(r.playerId) > 0);
/**
 * A refusal here is about the betting state (chips owed or not), for a valid request of the current hand and street:
 * the player's existing reservation (fold, check or call any) is removed too, so nothing they had chosen before runs
 * against their latest choice (7-5 R1 follow-up). `silent`: a CHECK that chips are now owed for (7-5 PLAY-02 final
 * policy) sends no error; the cleared selection in the room snapshot is the only feedback.
 */
export type ReservationDecision = { reservation: PreAction } | { refusal: string; silent: boolean };
/**
 * The reservation to store for a request, or why it is refused. CHECK and legacy CALL are check-only: refused once chips
 * are owed. CALL ANY needs chips owed. Nothing here acts.
 */
export function reservationFor(hand: PreActionHand, playerId: string, action: PreActionRequest, setAt = Date.now()): ReservationDecision {
  const street = hand.timingSnapshot().street, owed = hand.owedBy(playerId);
  if (action === 'check' || action === 'call') {
    if (owed > 0) return { refusal: action === 'check' ? '상대가 베팅해서 체크 예약이 취소됐어요.' : '상대가 베팅해서 예약하지 않았어요. 차례에 직접 선택해 주세요.', silent: action === 'check' };
    return { reservation: { playerId, handId: hand.id, action: 'check', setAt, street } };
  }
  if (action === 'callAny' && owed === 0) return { refusal: '콜할 칩이 없어 무조건 콜을 예약할 수 없어요.', silent: false };
  return { reservation: { playerId, handId: hand.id, action, setAt, street } };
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
  return list.filter(r => r.handId === hand.id && reserveRefusal(hand, r.playerId, r.handId) === undefined && !checkStale(r, hand));
}

/** The concrete action a reservation turns into for the legal actions now on offer. */
export function resolvePreAction(kind: PreActionKind, legal: LegalActions): PokerAction {
  if (kind === 'fold') return 'fold';
  if (kind === 'callAny') return legal.canCheck ? 'check' : 'call';
  return 'check';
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
    if (reservation.action === 'check' && !legal.canCheck) continue; // never turns into a call or fold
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
    const action = (r as { action?: unknown } | null)?.action;
    if (!r || typeof r.playerId !== 'string' || typeof r.handId !== 'string' || (action !== 'fold' && action !== 'call' && action !== 'check' && action !== 'callAny') || seen.has(r.playerId)) continue;
    seen.add(r.playerId);
    const setAt = Number.isFinite(r.setAt) ? r.setAt! : Date.now();
    const street = typeof r.street === 'string' ? r.street : undefined;
    // Legacy CALL (saved before 7-5 without a street, or before R1 with one): it may have been the old combined
    // check button, so it is only ever a check of its street (the current one when unknown) and is dropped below
    // when chips are owed or the street has moved on. A restart never commits chips nobody explicitly chose to.
    if (action === 'call') { if (hand) list.push({ playerId: r.playerId, handId: r.handId, action: 'check', setAt, street: street ?? hand.timingSnapshot().street }); continue; }
    if (street) { list.push({ playerId: r.playerId, handId: r.handId, action, setAt, street }); continue; }
    // No street: a legacy FOLD keeps folding (current street); a CHECK or CALL ANY without its street is not trusted.
    if (hand && action === 'fold') list.push({ playerId: r.playerId, handId: r.handId, action, setAt, street: hand.timingSnapshot().street });
  }
  return prunePreActions(list, hand);
}

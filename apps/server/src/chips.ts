import { MAX_PAID_IN_CHIPS, MAX_TABLE_CHIPS } from '@boardgame/shared';

/**
 * FT-BUG-027 (7-1-1): one place that counts a room's chips and decides whether new chips may enter.
 * See MAX_TABLE_CHIPS / MAX_PAID_IN_CHIPS in @boardgame/shared for the range analysis.
 *
 * New chips enter a room only through a join's starting chips and an approved (or host) rebuy grant.
 * Everything else moves existing chips (bets, pots, refunds, payouts, kept balances), so the table total
 * can never pass MAX_TABLE_CHIPS once every entry point asks `chipGrantRefusal` first.
 */
export interface ChipMember { stack: number; pendingRebuy?: number; paidIn?: number }
export interface ChipLedgerView { stack: number; extra?: number; settingsRevision: number }
export interface ChipRoomView {
  players: ReadonlyArray<ChipMember>;
  /** Kept balances of departed accounts; only those of the current chip revision still exist. */
  chipLedger?: Readonly<Record<string, ChipLedgerView>>;
  chipRevision?: number;
  hand?: { readonly complete: boolean; readonly players: ReadonlyArray<{ readonly totalBet: number }> };
}

/** Chips outside a running pot: member stacks, their held grants and valid kept balances (the chip audit total). */
export function roomChips(room: ChipRoomView): number {
  let total = 0;
  for (const m of room.players) total += m.stack + (m.pendingRebuy ?? 0);
  if (room.chipLedger) for (const e of Object.values(room.chipLedger)) if (e.settingsRevision === room.chipRevision) total += e.stack + (e.extra ?? 0);
  return total;
}
/** Every chip of the room right now: `roomChips` plus what is committed to an unfinished hand's pot. */
export function chipsInPlay(room: ChipRoomView): number {
  let pot = 0;
  if (room.hand && !room.hand.complete) for (const p of room.hand.players) pot += p.totalBet;
  return roomChips(room) + pot;
}
export const tableLimitMessage = `테이블 칩 한도(${MAX_TABLE_CHIPS.toLocaleString('en-US')}칩)를 넘어 칩을 추가할 수 없어요.`;
/**
 * Why `amount` new chips may not be handed to `member` (undefined = allowed). Checked before any state
 * changes. `member` is undefined for a joiner who has no paid-in history yet.
 */
export function chipGrantRefusal(room: ChipRoomView, member: ChipMember | undefined, amount: number): string | undefined {
  if (!Number.isSafeInteger(amount) || amount <= 0) return '칩 수량이 올바르지 않아요.';
  if (chipsInPlay(room) + amount > MAX_TABLE_CHIPS) return tableLimitMessage;
  // R711-02: approved grants still held for the member (pendingRebuy) already count, as they will be added to paidIn.
  if (member && (member.paidIn ?? 0) + (member.pendingRebuy ?? 0) + amount > MAX_PAID_IN_CHIPS) return '누적 지급 칩 한도를 넘어 칩을 추가할 수 없어요. 방장이 칩을 초기화하면 다시 받을 수 있어요.';
  return undefined;
}

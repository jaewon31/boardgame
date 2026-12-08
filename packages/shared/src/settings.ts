export interface RoomSettings {
  startingChips: number;
  smallBlind: number;
  bigBlind: number;
  turnSeconds: number;
  /**
   * Largest chip amount one rebuy request may ask for (host included). Optional for older rooms
   * and clients: absent means the starting chips (see rebuyLimit).
   */
  maxRebuy?: number;
}
/** Technical ceiling for one rebuy request and for the maxRebuy setting. */
export const MAX_REBUY_CHIPS = 1_000_000_000;
/** Smallest and largest starting chip setting (also the chips a newly joined member receives). 7-1-1: max 1,000,000 (user decision). */
export const MIN_STARTING_CHIPS = 100;
export const MAX_STARTING_CHIPS = 1_000_000;
/**
 * FT-BUG-027 internal chip range (7-1-1). Every chip of one room — member stacks, held rebuy grants,
 * kept balances of departed accounts and the running pot — stays at or below this total, so any single
 * stack, bet, contribution, pot, side pot, refund or payout does too. It is checked only where new chips
 * enter a room (a join's starting chips, a rebuy grant): such a request is refused before anything
 * changes. Chips already held or won are never cut, rounded or corrected.
 *  - 100 × MAX_REBUY_CHIPS and 10^5 × MAX_STARTING_CHIPS (20 members at the largest start use 0.02%):
 *    far above any friendly game.
 *  - ≤ 999,999,999,999: the 12-digit amount inputs (raise, buy-in, rebuy) can enter any legal amount.
 *  - Sums of at most 20 members + kept balances + one pot are bounded by this total, ~90,000× below
 *    Number.MAX_SAFE_INTEGER, so every addition stays an exact integer.
 */
export const MAX_TABLE_CHIPS = 100_000_000_000;
/**
 * Cumulative chips handed to one member in one chip session (first buy-in + every rebuy, `paidIn`).
 * Unlike the table total it only grows, so it has its own ceiling: a member's net result (stack − paidIn)
 * and per-hand results stay within ±(MAX_PAID_IN_CHIPS + MAX_TABLE_CHIPS), still exact. Totals over many
 * hands or chip sessions (today's results, lifetime friend statistics) have no such bound: they are summed
 * exactly as BigInt and sent as `netChipsText` beyond the safe integer range (chipTotals.ts, R711-03).
 */
export const MAX_PAID_IN_CHIPS = 1_000_000_000_000_000;
/** Effective per-request rebuy limit of a room. */
export const rebuyLimit = (s: RoomSettings) => s.maxRebuy ?? Math.min(s.startingChips, MAX_REBUY_CHIPS);
export const DEFAULT_SETTINGS: Readonly<RoomSettings> = Object.freeze({ startingChips: 1000, smallBlind: 10, bigBlind: 20, turnSeconds: 30 });
export function validRoomSettings(value: unknown): value is RoomSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const s = value as RoomSettings;
  return [s.startingChips, s.smallBlind, s.bigBlind, s.turnSeconds].every(Number.isSafeInteger)
    && s.startingChips >= MIN_STARTING_CHIPS && s.startingChips <= MAX_STARTING_CHIPS
    && s.smallBlind >= 1 && s.bigBlind > s.smallBlind && s.bigBlind <= 10000
    && s.startingChips >= s.bigBlind * 10 && s.turnSeconds >= 10 && s.turnSeconds <= 120
    && (s.maxRebuy === undefined || (Number.isSafeInteger(s.maxRebuy) && s.maxRebuy >= 1 && s.maxRebuy <= MAX_REBUY_CHIPS));
}
export const SETTINGS_HELP = `시작 칩 ${MIN_STARTING_CHIPS}~${MAX_STARTING_CHIPS.toLocaleString('en-US')} · BB는 SB보다 크고 최대 10,000 · 시작 칩은 10BB 이상 · 제한 시간 10~120초`;

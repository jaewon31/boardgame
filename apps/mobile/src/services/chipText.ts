import { signed } from './handReview';

/**
 * FT-BUG-027 (R711-03): a signed net chip total from its exact value. Within the safe integer range the text
 * is exactly what the number formatting gave before; beyond it the exact digits are grouped by thousands
 * (a JS number could no longer hold the value without rounding). `zeroSign`: '±' (results, reviews) or '' (friend statistics).
 */
export function signedChips(value: bigint, zeroSign = '±'): string {
  if (value === 0n) return zeroSign + (0).toLocaleString();
  if (value >= BigInt(Number.MIN_SAFE_INTEGER) && value <= BigInt(Number.MAX_SAFE_INTEGER)) return signed(Number(value), v => v.toLocaleString());
  const digits = (value < 0n ? -value : value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (value > 0n ? '+' : '−') + digits;
}
/** -1, 0 or 1: the sign of an exact total, for gain / loss colors. */
export const chipSign = (value: bigint) => (value > 0n ? 1 : value < 0n ? -1 : 0);
/** Descending order of exact totals (sort comparator). */
export const byChipsDescending = (a: bigint, b: bigint) => (b > a ? 1 : b < a ? -1 : 0);

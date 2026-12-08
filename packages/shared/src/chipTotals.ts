// FT-BUG-027 (R711-03): exact net chip totals (daily results, friend statistics) beyond the safe integer range.
/** Exact value of a net chip total in the DailyResult / friend statistics wire form (0n if absent or malformed). */
export function exactNetChips(line: { netChips?: number; netChipsText?: string }): bigint {
  if (typeof line.netChipsText === 'string' && /^-?\d{1,40}$/.test(line.netChipsText)) return BigInt(line.netChipsText);
  return Number.isSafeInteger(line.netChips) ? BigInt(line.netChips!) : 0n;
}
/** The wire form of an exact net chip total: `netChips` when it is a safe integer, else `netChipsText`. */
export function netChipsWire(value: bigint): { netChips: number } | { netChipsText: string } {
  return value >= BigInt(Number.MIN_SAFE_INTEGER) && value <= BigInt(Number.MAX_SAFE_INTEGER) ? { netChips: Number(value) } : { netChipsText: value.toString() };
}

// Presentation only: turns an amount the server already settled into a pile of chip denominations to draw.
// It never changes, rounds or validates chips; the amount text next to a pile stays the source of truth.

/** Denominations, largest first. 100~50K follow the concept board; 1·5·25 cover small blinds (preview proposal). */
export const CHIP_VALUES = [50000, 10000, 5000, 1000, 500, 100, 25, 5, 1] as const;
export type ChipValue = typeof CHIP_VALUES[number];
export interface ChipCount { value: ChipValue; count: number }

/** Greedy split into denominations (exact for any non-negative integer amount). */
export function chipBreakdown(amount: number): ChipCount[] {
  let rest = Number.isFinite(amount) ? Math.max(0, Math.floor(amount)) : 0;
  const out: ChipCount[] = [];
  for (const value of CHIP_VALUES) {
    const count = Math.floor(rest / value);
    if (count > 0) { out.push({ value, count }); rest -= count * value; }
  }
  return out;
}

export interface StackColumn { value: ChipValue; count: number; shown: number }
/**
 * Columns to draw for a pile: the largest denominations first, at most `maxColumns` columns and `maxPerColumn`
 * chips each, so a large amount costs a bounded number of drawn chips (performance cap; the amount label is exact).
 */
export function stackColumns(amount: number, { maxColumns = 3, maxPerColumn = 8 }: { maxColumns?: number; maxPerColumn?: number } = {}): StackColumn[] {
  return chipBreakdown(amount).slice(0, Math.max(0, maxColumns))
    .map(({ value, count }) => ({ value, count, shown: Math.min(count, Math.max(1, maxPerColumn)) }));
}

export function chipValueLabel(value: number) {
  return value >= 1000 ? `${value / 1000}K` : String(value);
}

// Geometry for the fixed physical seats around the table (presentation only).
// Seats run clockwise in ascending seat number: up the left side, across the top, down the right side.
// The viewer's own seat (anchor) is drawn separately at the bottom centre.

export interface RingSlot { seat: number; x: number; row: number }

/** Physical seats to draw around the table, clockwise starting after the anchor seat. */
export function seatRing(count: number, anchor: number | null): number[] {
  const start = anchor === null ? 0 : anchor + 1;
  return Array.from({ length: anchor === null ? count : count - 1 }, (_, i) => (start + i) % count);
}

/** Column/row position of each ring seat: x is 0 (left edge) … 1 (right edge); row 0 is the top. */
export function ringSlots(seats: number[]): RingSlot[] {
  const n = seats.length;
  if (n === 0) return [];
  const sides = Math.floor((n - 1) / 2), top = n - 2 * sides;
  return seats.map((seat, i) => {
    if (i < sides) return { seat, x: 0, row: sides - i };
    if (i < sides + top) return { seat, x: top === 1 ? 0.5 : (i - sides + 1) / 3, row: 0 };
    return { seat, x: 1, row: i - sides - top + 1 };
  });
}
export const rowCount = (slots: RingSlot[]) => slots.reduce((max, s) => Math.max(max, s.row + 1), 0);

/**
 * Top offset of each row. Rows holding a player get `full` height, rows with only empty seats
 * `empty`; when there is spare room the rows are stretched to fill `available`.
 */
export function rowTops(slots: RingSlot[], occupied: (seat: number) => boolean, full: number, empty: number, available: number) {
  const rows = rowCount(slots);
  const heights = Array.from({ length: rows }, (_, r) => slots.some(s => s.row === r && occupied(s.seat)) ? full : empty);
  const needed = heights.reduce((a, b) => a + b, 0);
  const scale = needed > 0 && available > needed ? available / needed : 1;
  const tops: number[] = [];
  let y = 0;
  for (const h of heights) { tops.push(y); y += h * scale; }
  return { tops, needed, heights: heights.map(h => h * scale) };
}

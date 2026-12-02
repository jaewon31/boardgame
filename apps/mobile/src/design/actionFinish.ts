// 6-4-3 (FT-UI-017) raise sheet and 6-4-4 (FT-UI-023) action button finish — preview stage, not wired into the game.
// Reference: docs/design/references/raise-panel-prototype.png. React-free so unit tests can load it directly.
// Gem buttons: radial body (centre raised like a polished cabochon) inside the champagne metal rim of the 6-4-2 icons.
// Pressed = darker only: no translate, no size or thickness change.
import { ICON_LOOKS } from './functionIcons';

export type GemTone = 'fold' | 'call' | 'raise' | 'allIn' | 'approve' | 'decline' | 'neutral';
export interface GemLook {
  /** Radial body stops, centre → edge. */
  body: readonly string[];
  /** Diagonal metal rim and the thin inner line just inside the dark gap. */
  rim: readonly string[]; inner: readonly string[]; gap: string;
  /** Upper reflection strength (0–1) and the soft light line near the bottom edge. */
  sheen: number; reflect: string;
  ink: { color: string; shadow: string; shadowY: number };
  /** Text under the main label (amounts, 예약). */
  sub: string;
}
const RIM = ICON_LOOKS.default.rim, INNER = ICON_LOOKS.default.inner;
export const GEM_LOOKS: Record<GemTone, GemLook> = {
  // Bright ruby: user-specified stops (centre #E64A50 → #BF293C → #93182D → #490C1C).
  fold: { body: ['#E64A50', '#BF293C', '#93182D', '#490C1C'], rim: RIM, inner: INNER, gap: '#1A0508', sheen: 0.34, reflect: '#FF9A9A',
    ink: { color: '#FFF8F2', shadow: 'rgba(40,0,6,0.75)', shadowY: 1 }, sub: 'rgba(255,240,236,0.9)' },
  // Exactly the 6-4-2 MetalIcon/MetalFrame deep-green body and gold rim.
  call: { body: ICON_LOOKS.default.body, rim: RIM, inner: INNER, gap: ICON_LOOKS.default.gap, sheen: 0.22, reflect: '#9FE3C0',
    ink: { color: '#F2EBD9', shadow: 'rgba(0,0,0,0.6)', shadowY: 1 }, sub: 'rgba(242,235,217,0.86)' },
  // Champagne gold with dark flat ink (#E6CFA0 → #C5A66B → #A88A50 → #806032).
  raise: { body: ['#E6CFA0', '#C5A66B', '#A88A50', '#806032'], rim: RIM, inner: ['#FFF4D2', '#C9A75A', '#6E5322'], gap: '#2A1C08', sheen: 0.4, reflect: '#FFF1C8',
    ink: { color: '#1A140A', shadow: 'rgba(255,240,205,0.45)', shadowY: 1 }, sub: 'rgba(26,20,10,0.82)' },
  // ALL-IN keeps today's amethyst family (tokens.gradients.allIn); only the finish changes.
  allIn: { body: ['#A45CC6', '#7A3A9E', '#5A2680', '#2E1042'], rim: RIM, inner: INNER, gap: '#14061C', sheen: 0.3, reflect: '#E3B8F5',
    ink: { color: '#FBF6FF', shadow: 'rgba(20,0,30,0.7)', shadowY: 1 }, sub: 'rgba(251,246,255,0.88)' },
  // 6-4-4 wrap-up host approval: approve = the raise champagne gold; decline = a darker, muted ruby than FOLD (no bright red).
  approve: { body: ['#E6CFA0', '#C5A66B', '#A88A50', '#806032'], rim: RIM, inner: ['#FFF4D2', '#C9A75A', '#6E5322'], gap: '#2A1C08', sheen: 0.4, reflect: '#FFF1C8',
    ink: { color: '#1A140A', shadow: 'rgba(255,240,205,0.45)', shadowY: 1 }, sub: 'rgba(26,20,10,0.82)' },
  decline: { body: ['#A2434A', '#7E2A35', '#5E1C27', '#300B13'], rim: RIM, inner: INNER, gap: '#160407', sheen: 0.26, reflect: '#E6A0A4',
    ink: { color: '#FBEDEA', shadow: 'rgba(30,0,6,0.75)', shadowY: 1 }, sub: 'rgba(251,237,234,0.88)' },
  // 6-4-5 (FT-UI-028) general buttons (닫기, 요청 취소, 이전/다음): deep green fading to black, quieter than CALL.
  neutral: { body: ['#22382C', '#172A20', '#0F1D16', '#060E0A'], rim: RIM, inner: INNER, gap: '#040A07', sheen: 0.18, reflect: '#7FB79A',
    ink: { color: '#F2EBD9', shadow: 'rgba(0,0,0,0.6)', shadowY: 1 }, sub: 'rgba(242,235,217,0.86)' },
};
/** Radial stop offsets: the centre colour holds over the crown, the edge colour only at the rim (wide buttons stay coloured). */
export const GEM_BODY_STOPS = [0, 0.42, 0.78, 1] as const;
/** v2 finish: the same four stops laid top → bottom (vertical curvature reads the same at any button width). */
export const GEM_BODY_STOPS_V2 = [0, 0.12, 0.7, 1] as const;
/**
 * v2 finish layers. crown: [offset, alpha × look.sheen] of the highlight that follows the rounded outline and fades
 * out above the label. endWidth/endShade: how far (px) and how dark the left/right ends turn away. glintIn/glint: the
 * thin rim light just inside each end. bevel: light top edge / dark bottom edge line around the corners. bounce: the
 * reflected light line near the bottom, faded at the ends over the same pixel width.
 */
export const GEM_FINISH = {
  crown: [[0, 1], [0.06, 0.5], [0.14, 0.1], [0.24, 0]] as readonly (readonly [number, number])[],
  endWidth: 22, endShade: 0.36, glintIn: 5, glint: 0.3, bevelLight: 0.55, bevelDark: 0.42, bounce: 0.5,
} as const;
/** Darkening layer while a gem is held (the only pressed cue). */
export const GEM_PRESSED = { shade: 0.26, sheenScale: 0.45 } as const;
/** Reserved (pre-action) ring: brighter champagne line just outside the rim, static. */
export const GEM_RESERVED = '#F6E3AE';
/** Rim thickness for a button of the given size (same proportions as MetalFrame, capped for wide buttons). */
export function gemRim(width: number, height: number) {
  const s = Math.min(width, height);
  return { rim: Math.min(2.6, Math.max(1.6, s * 0.045)), gap: Math.min(1.4, Math.max(0.8, s * 0.018)), inner: Math.min(1.2, Math.max(0.8, s * 0.016)) };
}

// ── Raise sheet ────────────────────────────────────────────────────────────────────────────────────
export const RAISE_SHEET = {
  /** Deep green → black body (top → bottom), double champagne border: outer rim, dark gap, thin inner line. */
  body: ['#123726', '#0B2419', '#07150F', '#040906'],
  rim: RIM, inner: INNER, gap: '#050B08', sheen: 0.16,
  radius: 16, pad: 10, gap8: 8,
  /** Gauge column width (touch strip 44 px + pill overhang). */
  gaugeWidth: 64,
  title: '#F2EBD9', label: '#B9C7BE', amount: '#F0D89C', warn: '#FFB4A3',
  field: { fill: '#050D09', border: '#8E6A2D', focus: '#F0D89C', text: '#FBEFC9' },
  /** Layout heights used for planning the footer: header row, preset row, amount row. */
  rows: { header: 44, preset: 44, amount: 46 },
} as const;
/** Height the sheet adds above the action bar. `panel` confirm mode adds the in-panel confirm row. */
export function raiseSheetHeight(confirm: 'bar' | 'panel', compact = false) {
  const { pad, gap8, rows } = RAISE_SHEET;
  return pad * 2 + (compact ? 0 : rows.header + gap8) + rows.preset + gap8 + rows.amount + (confirm === 'panel' ? gap8 + 48 : 0);
}

// ── Detached gauge (6-4-3 revision) ───────────────────────────────────────────────────────────────
export interface DockBox { x: number; y: number; w: number; h: number }
/** col: gauge column width · pills: max/min pills + their gaps · min/max: wanted track length · margin: from the screen edge. */
export const GAUGE_DOCK = { col: 64, pills: 48, min: 160, max: 220, margin: 4, gap: 6 } as const;
/**
 * Where the stand-alone gauge goes: a 64 px column whose bottom sits at `bottom`, as far right as possible, clear of
 * every obstacle (seats, bets, board, pot, the viewer's block, the status row). `xs` lists the column positions to try
 * (right first). Returns the first spot giving at least `min` px of track (capped at `max`), else the longest one.
 * Pure geometry: the table is never moved or resized to make room.
 */
export function gaugeDock({ bottom, top, xs, obstacles, min = GAUGE_DOCK.min, max = GAUGE_DOCK.max, col = GAUGE_DOCK.col, pills = GAUGE_DOCK.pills }:
  { bottom: number; top: number; xs: number[]; obstacles: DockBox[]; min?: number; max?: number; col?: number; pills?: number }) {
  let best = { x: xs[0] ?? 0, length: -Infinity };
  for (const x of xs) {
    let ceiling = top;
    for (const o of obstacles) {
      if (o.x >= x + col || o.x + o.w <= x || o.y >= bottom) continue;
      ceiling = Math.max(ceiling, o.y + o.h);
    }
    const length = Math.floor(bottom - ceiling - pills);
    if (length >= min) { best = { x, length }; break; }
    if (length > best.length) best = { x, length };
  }
  const length = Math.max(0, Math.min(max, best.length));
  return { x: best.x, y: bottom - length - pills, length, height: length + pills, ok: length >= min };
}

// ── Gold metal gauge ───────────────────────────────────────────────────────────────────────────────
export const GAUGE_METAL = {
  groove: 10, thumbW: 30, thumbH: 18,
  grooveFill: ['#020504', '#0A1712'], rim: ['#F4E4B8', '#A9853F', '#7C5C26'],
  fill: ['#F4DFA6', '#C9A75A', '#8E6A2D'],
  thumb: ['#FFF6DC', '#EBD39A', '#B8964F', '#7C5C26'], thumbEdge: '#3B2A0E',
  tick: 'rgba(227,201,138,0.42)',
  pill: { fill: '#07130D', border: 'rgba(201,167,90,0.7)', text: '#E6D3A3' },
} as const;

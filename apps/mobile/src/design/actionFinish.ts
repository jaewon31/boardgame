// 6-4-3 (FT-UI-017) raise sheet and gauge, 6-5-1 (FT-UI-031) unified button face tokens.
// References: docs/design/references/raise-panel-prototype.png (sheet), unified-button-system.png (buttons). React-free so unit
// tests can load it directly. Pressed = darker only: no translate, no size or thickness change.
import { ICON_LOOKS } from './functionIcons';
import { outsideGame } from './outsideGame';

export type GemTone = 'fold' | 'call' | 'raise' | 'allIn' | 'approve' | 'decline' | 'neutral';
export interface GemLook {
  /** Body stops, top → bottom (6-5-1 flat face). */
  body: readonly string[];
  /** 6-5-1: the one thin champagne border of the face. */
  edge: string;
  ink: { color: string; shadow: string; shadowY: number };
  /** Text under the main label (amounts, 예약). */
  sub: string;
}
export const ACTION_MATTE = {
  fold: { fill: '#8C303E', pressed: '#772735', ink: '#F5E9E2' },
  call: { fill: '#39444F', pressed: '#303A44', ink: '#F0ECE2' },
  raise: { fill: outsideGame.primary, pressed: '#B2A07E', ink: outsideGame.primaryText },
  allIn: { fill: '#5B4669', pressed: '#4F3C5E', ink: '#F4ECF7' },
  neutral: { fill: '#303439', pressed: '#292D32', ink: '#E9E4D8' },
  disabled: { fill: '#292C30', pressed: '#292C30', ink: '#A5A29A' },
} as const;
export type ActionMatteTone = Exclude<keyof typeof ACTION_MATTE, 'disabled'>;
export const ACTION_SELECTION = outsideGame.selection;

/** Thin champagne border shared by every dark face (tokens.gold.base). */
export const FACE_EDGE = '#C9A75A';
/** 6-5-1 (FT-UI-031) general / approve green: the same deep green as the icon tiles (MetalFrame). */
const GENERAL = ICON_LOOKS.default.body;
const LIGHT_INK = { color: '#F2EBD9', shadow: 'rgba(0,0,0,0.55)', shadowY: 1 };
// 6-5-1 (FT-UI-031): reference docs/design/references/unified-button-system.png — square face, restrained vertical
// gradient, one thin champagne border. Ruby FOLD / deep-green CALL / champagne RAISE / amethyst ALL-IN; every general
// button (approve included) is the deep green; decline / leave / delete are ruby.
export const GEM_LOOKS: Record<GemTone, GemLook> = {
  fold: { body: ['#B7303A', '#A2232F', '#8A1A26', '#6C1220'], edge: FACE_EDGE,
    ink: { color: '#FFF8F2', shadow: 'rgba(40,0,6,0.7)', shadowY: 1 }, sub: 'rgba(255,240,236,0.9)' },
  call: { body: ['#1E6B4A', '#16593D', '#104A32', '#0B3A27'], edge: FACE_EDGE,
    ink: { color: '#F4EEDD', shadow: 'rgba(0,0,0,0.55)', shadowY: 1 }, sub: 'rgba(244,238,221,0.86)' },
  raise: { body: ['#E9D6A3', '#D9BF83', '#C6A76A', '#A98A50'], edge: '#F1E2B6',
    ink: { color: '#1E170B', shadow: 'rgba(255,244,214,0.4)', shadowY: 1 }, sub: 'rgba(30,23,11,0.82)' },
  // ALL-IN keeps the amethyst family; only the finish changes.
  allIn: { body: ['#8D4CB2', '#783C9C', '#632F84', '#4C2266'], edge: FACE_EDGE,
    ink: { color: '#FBF6FF', shadow: 'rgba(20,0,30,0.7)', shadowY: 1 }, sub: 'rgba(251,246,255,0.88)' },
  approve: { body: GENERAL, edge: FACE_EDGE, ink: LIGHT_INK, sub: 'rgba(242,235,217,0.86)' },
  decline: { body: ['#A92A35', '#93202C', '#7A1824', '#5D101B'], edge: FACE_EDGE,
    ink: { color: '#FBEDEA', shadow: 'rgba(30,0,6,0.7)', shadowY: 1 }, sub: 'rgba(251,237,234,0.88)' },
  neutral: { body: GENERAL, edge: FACE_EDGE, ink: LIGHT_INK, sub: 'rgba(242,235,217,0.86)' },
};
/**
 * 6-5-1 flat face (one shared look for gem, table, icon and lobby buttons). radius 5; a soft light band in the upper
 * half (highlight alpha, fading out by highlightTo of the height), a 1 px top bevel line, a gentle base shade; pressed =
 * one dark layer (no move, no size change); selected = a 2 px bright champagne ring inside the border; disabled = the
 * face mixed toward grey with a grey border and the whole button at `disabled.opacity` (label still readable).
 */
export const BUTTON_FACE = {
  radius: 5, border: 1, highlight: 0.13, highlightTo: 0.5, bevel: 0.2, baseShade: 0.2, pressed: 0.3,
  selected: { color: '#F6E3AE', width: 2 },
  disabled: { mix: '#2A2C2B', alpha: 0.62, edge: '#6A6D6B', opacity: 0.78 },
} as const;
// ── Raise sheet ────────────────────────────────────────────────────────────────────────────────────
export const RAISE_SHEET = {
  fill: '#24272B', edge: '#76694F', inset: 4.5,
  radius: 16, pad: 10, gap8: 8,
  /** Gauge column width (touch strip 44 px + pill overhang). */
  gaugeWidth: 64,
  title: '#F2EBD9', label: '#B9C7BE', amount: '#F0D89C', warn: '#FFB4A3',
  field: { fill: '#1A1C1F', border: '#8E6A2D', focus: '#F0D89C', text: '#E9E4D8' },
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
  grooveFill: '#1A1C1F', rim: '#625A49', fill: '#A79673',
  thumb: outsideGame.primary, thumbEdge: '#3B2A0E',
  tick: 'rgba(227,201,138,0.42)',
  pill: { fill: outsideGame.input, border: 'rgba(201,167,90,0.7)', text: '#E6D3A3' },
} as const;

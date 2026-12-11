// 6-4-2 (FT-UI-012) function icon set — symbols and looks only (no React, no platform code).
// Reference: docs/design/references/icon-design-prototype.png (gold metal symbol on a deep-green round tile,
// double gold rim). Symbols are original 24×24 shapes drawn for Table Mate. Presentation only: icons never decide
// what a button does; callers keep their own handlers, accessibility labels and testIDs.

/** One symbol: filled shapes (even-odd, so inner paths cut holes) and/or round-capped strokes. 24×24 grid. */
export interface Glyph { fill?: string; stroke?: string; strokeWidth?: number }

const circle = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const ellipse = (cx: number, cy: number, rx: number, ry: number) => `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0Z`;
const r1 = (n: number) => Math.round(n * 100) / 100;
/** Gear: `teeth` flat-topped teeth around a hub with a round hole. */
function gear(teeth: number, outer: number, inner: number, hole: number) {
  const pts: string[] = [], step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step - Math.PI / 2;
    // root → tooth flank → flat top → flank → next root (tooth covers ~44 % of the step)
    for (const [r, t] of [[inner, -0.5], [outer, -0.22], [outer, 0.22], [inner, 0.5]] as const) {
      const ang = a + t * step;
      pts.push(`${r1(12 + r * Math.cos(ang))} ${r1(12 + r * Math.sin(ang))}`);
    }
  }
  return `M${pts.join('L')}Z${circle(12, 12, hole)}`;
}
const chipBand = (y: number) => `M2.5 ${y}Q8.75 ${y + 3.2} 15 ${y}V${y + 2.4}Q8.75 ${y + 5.6} 2.5 ${y + 2.4}Z`;
const plus = (cx: number, cy: number, arm: number, half: number) =>
  `M${cx - half} ${cy - arm}H${cx + half}V${cy - half}H${cx + arm}V${cy + half}H${cx + half}V${cy + arm}H${cx - half}V${cy + half}H${cx - arm}V${cy - half}H${cx - half}Z`;

export const GLYPHS = {
  settings: { fill: gear(8, 10.6, 8.1, 3.3) },
  friends: { fill: circle(12, 8, 3.5) + 'M5.6 20.6C5.6 15.9 8.5 13.5 12 13.5C15.5 13.5 18.4 15.9 18.4 20.6Z'
    + circle(5, 8.9, 2.6) + 'M0.8 18.2C0.8 14.7 2.6 12.9 5 12.9C5.8 12.9 6.5 13.05 7.1 13.4C5.5 14.6 4.5 16.2 4.3 18.2Z'
    + circle(19, 8.9, 2.6) + 'M23.2 18.2C23.2 14.7 21.4 12.9 19 12.9C18.2 12.9 17.5 13.05 16.9 13.4C18.5 14.6 19.5 16.2 19.7 18.2Z' },
  chat: { fill: 'M12 3.4C17.3 3.4 21.6 6.8 21.6 11C21.6 15.2 17.3 18.6 12 18.6C10.9 18.6 9.9 18.45 8.9 18.2L4 20.8L5.3 16.5C3.5 15.1 2.4 13.1 2.4 11C2.4 6.8 6.7 3.4 12 3.4Z'
    + 'M12 5.7C16.1 5.7 19.3 8.1 19.3 11C19.3 13.9 16.1 16.3 12 16.3C10.9 16.3 9.9 16.1 9 15.8L7.2 16.8L7.6 15.2C5.8 14.1 4.7 12.6 4.7 11C4.7 8.1 7.9 5.7 12 5.7Z'
    + circle(8.3, 11, 1.35) + circle(12, 11, 1.35) + circle(15.7, 11, 1.35) },
  review: { fill: 'M4.5 4.2H19.5Q21.6 4.2 21.6 6.3V17.7Q21.6 19.8 19.5 19.8H4.5Q2.4 19.8 2.4 17.7V6.3Q2.4 4.2 4.5 4.2Z'
    + 'M5.4 7.9H18.6V16.1H5.4Z' + [4.1, 7.6, 11.1, 14.6, 18.1].map(x => `M${x} 5.3h1.8v1.5h-1.8Z M${x} 17.2h1.8v1.5h-1.8Z`).join('')
    + 'M10.2 9.3L15.2 12L10.2 14.7Z' },
  invite: { fill: circle(9, 7.4, 3.8) + 'M1.8 20.4C1.8 15.6 5 13 9 13C10.9 13 12.6 13.6 13.8 14.6V20.4Z' + plus(18.6, 14.6, 3.6, 1.3) },
  rebuy: { fill: ellipse(8.75, 6, 6.25, 2.7) + ellipse(8.75, 6, 3.4, 1.25) + chipBand(7.6) + chipBand(11.6) + chipBand(15.6) + plus(18.6, 16.8, 3.6, 1.3) },
  rank: { fill: 'M3.4 14.2H7.6V20.6H3.4Z M9.9 9.6H14.1V20.6H9.9Z M16.4 12.4H20.6V20.6H16.4Z M2.6 21.2H21.4V22.4H2.6Z'
    + 'M9.6 7.8L9.9 3.4L11.2 5.3L12 2.6L12.8 5.3L14.1 3.4L14.4 7.8Z' },
  leave: { fill: 'M3.6 2.8H14.8V8.2H12.3V5.3H6.1V18.7H12.3V15.8H14.8V21.2H3.6Z M9 10.6H15.6V7.4L21.6 12L15.6 16.6V13.4H9Z' },
  soundOn: { fill: 'M2.6 8.9H6.8L12.4 4.4V19.6L6.8 15.1H2.6Z', stroke: 'M15.4 8.9Q17.2 12 15.4 15.1M18.2 6.3Q21.6 12 18.2 17.7', strokeWidth: 2 },
  soundOff: { fill: 'M2.6 8.9H6.8L12.4 4.4V19.6L6.8 15.1H2.6Z', stroke: 'M15.6 9.2L21 14.8M21 9.2L15.6 14.8', strokeWidth: 2.1 },
  emoji: { fill: circle(12, 12, 9.6) + ellipse(8.8, 9.6, 1.4, 1.9) + ellipse(15.2, 9.6, 1.4, 1.9) + 'M6.9 13.1C8.1 17.7 15.9 17.7 17.1 13.1C15 14.5 9 14.5 6.9 13.1Z' },
  seat: { fill: 'M8.2 3.8H15.8Q17.8 3.8 17.8 5.8V11.3H6.2V5.8Q6.2 3.8 8.2 3.8Z M2 10.6Q2 8.8 3.8 8.8Q5.6 8.8 5.6 10.6V16.8H2Z M22 10.6Q22 8.8 20.2 8.8Q18.4 8.8 18.4 10.6V16.8H22Z'
    + 'M6.2 12.2H17.8V16.8H6.2Z M2 17.5H22V19.2H2Z M3.4 19.2H5.6V21.4H3.4Z M18.4 19.2H20.6V21.4H18.4Z' },
  spectate: { fill: 'M1.4 12C4.2 6.8 7.9 4.7 12 4.7C16.1 4.7 19.8 6.8 22.6 12C19.8 17.2 16.1 19.3 12 19.3C7.9 19.3 4.2 17.2 1.4 12Z' + circle(12, 12, 4.7) + circle(12, 12, 2.4) },
  standUp: { fill: circle(8.4, 5.4, 2.8) + 'M4.4 21V13Q4.4 9.3 8.4 9.3Q12.4 9.3 12.4 13V21H9.6V16.2H7.2V21Z M18 2.8L22.6 8.6H19.4V20.8H16.6V8.6H13.4Z' },
  approve: { fill: 'M12 2.4L20.2 5.4V11.4C20.2 16.4 16.7 19.9 12 21.6C7.3 19.9 3.8 16.4 3.8 11.4V5.4Z M7.6 11.7L10.7 14.8L16.3 9.2L17.9 10.8L10.7 18L6 13.3Z' },
  menu: { stroke: 'M4.2 6.4H19.8M4.2 12H19.8M4.2 17.6H19.8', strokeWidth: 2.5 },
  close: { stroke: 'M6.4 6.4L17.6 17.6M17.6 6.4L6.4 17.6', strokeWidth: 2.6 },
  chevronLeft: { stroke: 'M14.6 5.2L7.8 12L14.6 18.8', strokeWidth: 2.8 },
  chevronRight: { stroke: 'M9.4 5.2L16.2 12L9.4 18.8', strokeWidth: 2.8 },
  unitSwap: { stroke: 'M4 8.2H18.4M14.8 4.6L18.4 8.2L14.8 11.8M20 15.8H5.6M9.2 12.2L5.6 15.8L9.2 19.4', strokeWidth: 2.2 },
  retry: { fill: 'M20.4 3.6L20 9.8L14 8.2Z', stroke: 'M18.8 8.4A7.6 7.6 0 1 0 19.6 13.4', strokeWidth: 2.4 },
  send: { fill: 'M2.6 10.4L21.4 3L14.4 21.2L11.4 13.2Z' },
  copy: { fill: 'M8.4 2.8H19Q21.2 2.8 21.2 5V15.8H18.7V5.3H8.4Z M4.8 7.2H14.6Q16.6 7.2 16.6 9.2V19.2Q16.6 21.2 14.6 21.2H4.8Q2.8 21.2 2.8 19.2V9.2Q2.8 7.2 4.8 7.2Z' },
  // 6-5-6 (R656-11): rabbit hunting (was the 🐇 emoji). One sitting-rabbit outline (no overlaps: even-odd), an eye hole and a tail.
  rabbit: { fill: 'M3.6 11.6C3.6 9.4 5 7.8 6.8 7.4C6 4.6 6 2.2 7.2 2C8.4 1.8 9 4.4 9 7.2C9.6 4.2 10.8 2.4 11.8 2.8C12.8 3.2 12 6 10.4 8.4C11.4 9.2 12 10 12.4 10.8C17.4 10.2 21 12.8 21 16.6C21 19.4 19.2 21.2 16.4 21.2H8.6C7.6 21.2 7.2 20.4 7.8 19.8L9.6 18.4C8.8 17.2 8.6 15.8 8.8 14.6C6 15 3.6 13.8 3.6 11.6Z' + circle(6.6, 10.2, 0.85) + circle(22.2, 14, 1.3) },
  // 7-3: host (same shape as the player-panel crown): header mark of a host without a seat, and host transfer in the menu.
  crown: { fill: 'M2.5 7.2L7.6 11.6L12 4L16.4 11.6L21.5 7.2L19.4 17.6H4.6ZM4.6 19.2H19.4V21H4.6Z' },
} satisfies Record<string, Glyph>;
export type FunctionIconName = keyof typeof GLYPHS;
export const FUNCTION_ICONS = Object.keys(GLYPHS) as FunctionIconName[];

/** Korean names for the set (preview captions and default accessibility labels; callers pass their own labels). */
export const ICON_LABELS: Record<FunctionIconName, string> = {
  settings: '설정', friends: '친구', chat: '채팅', review: '복기', invite: '초대', rebuy: '리바이', rank: '칩 순위',
  leave: '방 나가기', soundOn: '사운드 켜짐', soundOff: '사운드 꺼짐', emoji: '이모티콘', seat: '착석', spectate: '관전',
  standUp: '자리 일어나기', approve: '방장 승인', menu: '메뉴', close: '닫기', chevronLeft: '패널 열기', chevronRight: '패널 닫기',
  unitSwap: '칩·BB 전환', retry: '다시 불러오기', send: '보내기', copy: '코드 복사', rabbit: '래빗 헌팅', crown: '방장',
};

// ── Looks ─────────────────────────────────────────────────────────────────────────────────────────
// Champagne/bronze family of tokens.gold (#E3C98A / #C9A75A / #8E6A2D), not a yellow gold. Stops run top → bottom
// except the rim, which runs diagonally so the light catches the upper-left edge like a rail.
export type IconState = 'default' | 'active' | 'disabled' | 'danger';
export interface IconLook {
  /** Face body (top → bottom) and the engraved symbol. */
  body: string[]; glyph: string[]; glyphEdge: string;
  /** 6-5-1 (FT-UI-031): the thin border of the square face. */
  edge: string;
  /** Static outer ring (active only). No animation: the turn neon stays the strongest signal on the table. */
  halo: string | null;
}
const GLYPH = ['#FBEFC9', '#E6CD8F', '#C4A060', '#8E6A2D'];
// 6-5-1: one deep green for every general button and icon tile (top → bottom, restrained), ruby for danger (leave).
const GREEN = ['#1B4733', '#153C2B', '#103123', '#0B261B'];
export const ICON_LOOKS: Record<IconState, IconLook> = {
  default: { body: GREEN, glyph: GLYPH, glyphEdge: '#3B2A0E', edge: '#C9A75A', halo: null },
  active: {
    body: ['#2B5C44', '#22513B', '#1A4531', '#123827'], glyph: ['#FFF8E2', '#F6E2AE', '#DDBE78', '#B08B45'], glyphEdge: '#2A1C06', edge: '#F6E3AE', halo: '#F0D89C' },
  disabled: {
    body: ['#2F3432', '#262A28', '#1E2120', '#161817'], glyph: ['#C4C8C5', '#A0A5A2', '#7F8481', '#5E6360'], glyphEdge: '#1A1C1B', edge: '#6A6D6B', halo: null },
  danger: { body: ['#A92A35', '#93202C', '#7A1824', '#5D101B'],
    glyph: ['#FFF3E4', '#F6DDB8', '#E9C48C', '#C9A75A'], glyphEdge: '#3A0E08', edge: '#C9A75A', halo: null },
};
export const iconLook = (state: IconState = 'default') => ICON_LOOKS[state];

/** Label ink beside / under icons: one flat ivory, no metal gradient, no heavy shadow (readability first). */
export const ICON_INK = { label: '#F2EBD9', labelDisabled: '#9EA39F', labelDanger: '#FFB4A3' } as const;
/** Red notification badge (unread / pending approvals). */
export const ICON_BADGE = { fill: '#D9382C', light: '#FF7A68', ring: '#1B0705', text: '#FFFFFF' } as const;

/** Visual tile size → glyph size and the 44 px touch target (pads small tiles with hitSlop). */
export function iconMetrics(size: number) {
  const glyph = Math.round(size * 0.6);
  const slop = Math.max(0, Math.ceil((44 - size) / 2));
  // 6-5-1: square tiles (radius 6 at any size), same glyph size and 44 px target.
  return { glyph, slop, rimWidth: 1, radius: 6 };
}

/** WCAG contrast ratio of two #RRGGBB colours. */
export function contrast(a: string, b: string) {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

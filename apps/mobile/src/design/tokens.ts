import { Platform, type TextStyle, type ViewStyle } from 'react-native';

// Reference: Table Mate Poker UI Concept Board + Luxury Table Mate Poker Room.
// Presentation only. Never derive legal actions, seating or timing from these tokens.
// 6-2-1: gold moved from yellow/mustard (#E9B766) to a low-saturation champagne/bronze family.
export const gold = {
  base: '#C9A75A', light: '#E3C98A', deep: '#8E6A2D', border: '#B9924A',
} as const;
export const colors = {
  background: '#070D0C', surface: '#101414', surfaceRaised: '#1C2220', table: '#093223',
  gold: gold.base, text: '#F4F0E6', textSecondary: '#9CA7A3', ink: '#17130B',
  border: '#48504A', borderGold: gold.border, highlight: gold.light,
  fold: '#982523', call: '#0A5936', raise: '#A07A36', allIn: '#511F6E',
  goldLight: gold.light, goldDeep: gold.deep, amount: gold.light,
  overlay: 'rgba(0,0,0,0.76)', success: '#76D8A2', danger: '#FF9690',
} as const;
// Stops are spread evenly top → bottom. Metallic look = bright lip, champagne body, bronze base.
export const gradients = {
  gold: ['#E6CF98', '#CDAD66', '#B08B45', '#8E6A2D'],
  fold: ['#D74542', '#B63230', '#881D1D'],
  call: ['#168956', '#086741', '#034729'],
  raise: ['#D9BD7E', '#B9944D', '#9A7636', '#765725'],
  allIn: ['#8D43B1', '#6B2D8A', '#491B64'],
  neutral: ['#292E2B', '#191D1B', '#101414'],
  panel: ['#1C2220', '#101414', '#0B100E'],
} as const;
export const buttonBorders = { gold: gold.border, fold: '#E56A64', call: '#38A777', raise: gold.border, allIn: '#A466C0', neutral: '#48504A' } as const;
export type ButtonTone = 'gold' | 'fold' | 'call' | 'raise' | 'allIn' | 'neutral';
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { badge: 6, button: 12, panel: 16, modal: 20, round: 999 } as const;
export const border = { thin: 1, selected: 2 } as const;
export const opacity = { disabled: 0.45, pressed: 0.84 } as const;

/**
 * Bundled families (assets/fonts, SIL OFL 1.1, no CDN):
 * - TM Inter: Latin UI / action labels / numbers (Pretendard's own Latin design is Inter).
 * - TM Sans KR: web-only Hangul (KS X 1001 subset of Noto Sans CJK KR). Native uses the OS Korean font.
 * - TM Display: Libre Baskerville (steadier weight than the 6-2-1 Italiana), brand title only.
 * Installed Pretendard is preferred on web for Hangul. See docs/table-mate-design-system.md.
 */
export type FontWeightName = 'regular' | 'medium' | 'semibold' | 'bold';
const cssWeight: Record<FontWeightName, TextStyle['fontWeight']> = { regular: '400', medium: '500', semibold: '600', bold: '700' };
export const nativeFontFamily: Record<FontWeightName, string> = {
  regular: 'TMInter-Regular', medium: 'TMInter-Medium', semibold: 'TMInter-SemiBold', bold: 'TMInter-Bold',
};
export const fontStacks = {
  sans: '"TM Inter", Pretendard, "Pretendard Variable", "TM Sans KR", -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", system-ui, sans-serif',
  display: '"TM Display", Marcellus, "Cormorant Garamond", Georgia, "TM Sans KR", serif',
} as const;
/** Font family + weight for a text role. Native custom faces carry their weight in the file, so fontWeight stays normal. */
export function font(weight: FontWeightName = 'regular'): TextStyle {
  return Platform.OS === 'web' ? { fontFamily: fontStacks.sans, fontWeight: cssWeight[weight] }
    : { fontFamily: nativeFontFamily[weight], fontWeight: 'normal' };
}
export function displayFont(): TextStyle {
  return Platform.OS === 'web' ? { fontFamily: fontStacks.display, fontWeight: '400' } : { fontFamily: 'TMDisplay-Regular', fontWeight: 'normal' };
}
// Weights differ by role on purpose: titles/amounts/buttons carry weight, supporting text stays regular.
export const typography = {
  display: { ...displayFont(), fontSize: 30, lineHeight: 40, letterSpacing: 0.4 },
  title: { ...font('semibold'), fontSize: 20, lineHeight: 28, letterSpacing: -0.2 },
  body: { ...font('regular'), fontSize: 15, lineHeight: 22 },
  button: { ...font('semibold'), fontSize: 15, lineHeight: 20 },
  action: { ...font('semibold'), fontSize: 15, lineHeight: 20, letterSpacing: 0.8 },
  nickname: { ...font('medium'), fontSize: 15, lineHeight: 20 },
  caption: { ...font('regular'), fontSize: 12, lineHeight: 18 },
  label: { ...font('semibold'), fontSize: 11, lineHeight: 16, letterSpacing: 0.6 },
  amount: { ...font('semibold'), fontSize: 16, lineHeight: 22, fontVariant: ['tabular-nums'] },
} satisfies Record<string, TextStyle>;
export const shadows = {
  panel: { shadowColor: '#000000', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.24, shadowRadius: 6, elevation: 2 },
  // Restrained: a thin champagne halo, not a yellow bloom.
  turn: { shadowColor: gold.base, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.38, shadowRadius: 7, elevation: 4 },
} satisfies Record<string, ViewStyle>;
export const layout = { touchTarget: 44, buttonHeight: 52, compact: 360, tablet: 768, desktop: 1200, contentMax: 1120, modalMax: 480 } as const;
export function responsiveLayout(width: number) {
  return { compact: width < layout.compact, wide: width >= layout.tablet,
    padding: width < layout.compact ? space.md : width >= layout.tablet ? space.xl : space.lg,
    contentMax: layout.contentMax };
}

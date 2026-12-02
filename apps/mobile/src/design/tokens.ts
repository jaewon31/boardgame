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
// Stops are spread evenly top → bottom. 6-3-1 (concept-board buttons): five stops from a lit top to a
// shaded base; the button finish in Gradient adds sheen, inner highlight edge, base shade and a reflection.
export const gradients = {
  gold: ['#E6CF98', '#D2B26C', '#BC9752', '#9E7A3B', '#86652C'],
  fold: ['#E0605C', '#C93B39', '#A92D2B', '#8C201F', '#7A1A19'],
  call: ['#2BA36E', '#17895A', '#0E6E46', '#075536', '#05472C'],
  raise: ['#E2C887', '#CDAA63', '#B58F4B', '#977337', '#7E5E29'],
  allIn: ['#A45CC6', '#8442AA', '#6A2F8E', '#532273', '#461C61'],
  neutral: ['#3A3E3B', '#2A2E2C', '#1F2321', '#171A19', '#121514'],
  panel: ['#1C2220', '#101414', '#0B100E'],
} as const;
export const buttonBorders = { gold: gold.border, fold: '#E56A64', call: '#38A777', raise: gold.border, allIn: '#A466C0', neutral: '#555A56' } as const;
/** Soft reflection line along the bottom edge of a button, per tone (kept below neon intensity). */
export const buttonGlow = { gold: '#F3DFA8', fold: '#FF9A90', call: '#6FE3AE', raise: '#F3DFA8', allIn: '#DDB0F2', neutral: '#9A9F9C' } as const;
/** Label colour and shadow per tone: light text sits on a dark shadow; ink on champagne gets a faint engraved light edge. */
export const buttonInk = {
  light: { color: '#FBF8F1', textShadowColor: 'rgba(0,0,0,0.5)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 },
  dark: { color: '#1A140A', textShadowColor: 'rgba(255,240,205,0.45)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 0 },
} satisfies Record<string, TextStyle>;
export const inkFor = (tone: string) => tone === 'gold' || tone === 'raise' ? buttonInk.dark : buttonInk.light;
export type ButtonTone = 'gold' | 'fold' | 'call' | 'raise' | 'allIn' | 'neutral';
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { badge: 6, button: 12, panel: 16, modal: 20, round: 999 } as const;
export const border = { thin: 1, selected: 2 } as const;
export const opacity = { disabled: 0.45, pressed: 0.84 } as const;
/** Pressed buttons only darken: no position, size or opacity change (6-4-5, FT-UI-028). Kept at 0 for older imports. */
export const pressedShift = 0;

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

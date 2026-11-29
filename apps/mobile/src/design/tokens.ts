import type { TextStyle, ViewStyle } from 'react-native';

// Reference: Table Mate Poker UI Concept Board + Luxury Table Mate Poker Room.
// Presentation only. Never derive legal actions, seating or timing from these tokens.
export const colors = {
  background: '#070D0C', surface: '#101414', surfaceRaised: '#1C2220', table: '#093223',
  gold: '#E9B766', text: '#F4F0E6', textSecondary: '#9CA7A3', ink: '#17130B',
  border: '#48504A', borderGold: '#C59851', highlight: '#F9DEA5',
  fold: '#982523', call: '#0A5936', raise: '#AB7326', allIn: '#511F6E',
  overlay: 'rgba(0,0,0,0.76)', success: '#76D8A2', danger: '#FF9690',
} as const;
export const gradients = {
  gold: ['#F0BF6E', '#E9B766', '#955E16'],
  fold: ['#D74542', '#B63230', '#881D1D'],
  call: ['#168956', '#086741', '#034729'],
  raise: ['#F0BF6E', '#C9923C', '#955E16'],
  allIn: ['#8D43B1', '#6B2D8A', '#491B64'],
  neutral: ['#292E2B', '#191D1B', '#101414'],
  panel: ['#1C2220', '#101414', '#0B100E'],
} as const;
export const buttonBorders = { gold: '#E9B766', fold: '#E56A64', call: '#38A777', raise: '#E9B766', allIn: '#A466C0', neutral: '#48504A' } as const;
export type ButtonTone = 'gold' | 'fold' | 'call' | 'raise' | 'allIn' | 'neutral';
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { badge: 6, button: 12, panel: 16, modal: 20, round: 999 } as const;
export const border = { thin: 1, selected: 2 } as const;
export const opacity = { disabled: 0.45, pressed: 0.84 } as const;
export const typography = {
  display: { fontSize: 28, lineHeight: 36, fontWeight: '700' },
  title: { fontSize: 20, lineHeight: 28, fontWeight: '700' },
  body: { fontSize: 15, lineHeight: 22, fontWeight: '400' },
  button: { fontSize: 15, lineHeight: 20, fontWeight: '700' },
  caption: { fontSize: 12, lineHeight: 18, fontWeight: '500' },
  amount: { fontSize: 16, lineHeight: 22, fontWeight: '700', fontVariant: ['tabular-nums'] },
} satisfies Record<string, TextStyle>;
export const shadows = {
  panel: { shadowColor: '#000000', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.24, shadowRadius: 6, elevation: 2 },
  turn: { shadowColor: colors.gold, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.72, shadowRadius: 9, elevation: 5 },
} satisfies Record<string, ViewStyle>;
export const layout = { touchTarget: 44, buttonHeight: 52, compact: 360, tablet: 768, desktop: 1200, contentMax: 1120, modalMax: 480 } as const;
export function responsiveLayout(width: number) {
  return { compact: width < layout.compact, wide: width >= layout.tablet,
    padding: width < layout.compact ? space.md : width >= layout.tablet ? space.xl : space.lg,
    contentMax: layout.contentMax };
}

import type { ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import type { WinMarkKind } from '../services/gameInformation';

// Winning-hand emphasis (6-4-5, stick redesigned in 6-4-6). Static: no motion, so Reduce Motion and low-power devices see the same.
// - used: a champagne stick as wide as the card, 1 px under its lower edge (never over the rank or suit), with a bright core
//   and a soft gold glow. Absolutely positioned: the card, its seat panel, the board and the pot keep their coordinates.
// - dim:  a dark veil over the card (the rank and suit stay readable).
// Deliberately unlike a voluntary show (gold border + halo all round + lift): only a line under the card.

export const WIN_MARK = { core: '#FFF1C6', stick: '#E8C77A', edge: '#9A7432', darkEdge: '#1E1508', glow: 'rgba(232,199,122,0.55)', veil: 'rgba(4,8,6,0.46)' } as const;
/** Stick thickness: board cards 3–4 px, hole cards (the hero's and the seat mini cards) 3 px. */
export const stickThickness = (kind: 'board' | 'hole', width: number) => kind === 'board' && width >= 44 ? 4 : 3;

export function WinMark({ mark, width, kind = 'hole', children }: { mark: WinMarkKind; width: number; kind?: 'board' | 'hole'; children: ReactNode }) {
  if (!mark) return <>{children}</>;
  const t = stickThickness(kind, width), top = width * 1.4 + 1;
  return <View testID={mark === 'used' ? 'win-card' : 'win-dim'} style={{ width, height: width * 1.4 }}>
    {children}
    {mark === 'dim' && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: width * 0.06, backgroundColor: WIN_MARK.veil }]} />}
    {mark === 'used' && <View testID="win-stick" pointerEvents="none" style={{ position: 'absolute', left: 0, width, top, height: t }}>
      {/* Soft glow: a wider translucent band behind the stick (every platform); web/iOS add a blurred shadow. */}
      <View style={[styles.glow, { left: -1, right: -1, top: -1.5, bottom: -1.5, borderRadius: t }]} />
      {/* Seat mini cards end on the panel's champagne rim: a dark outline keeps the stick apart from it. */}
      <View style={[styles.stick, { borderRadius: t / 2 }, kind === 'hole' && width < 44 && { borderColor: WIN_MARK.darkEdge, borderWidth: 0.75 }]}>
        <View style={[styles.core, { borderRadius: t / 2, top: t * 0.25, bottom: t * 0.25 }]} />
      </View>
    </View>}
  </View>;
}
const styles = StyleSheet.create({
  glow: { position: 'absolute', backgroundColor: WIN_MARK.glow, ...Platform.select({ web: { boxShadow: `0 0 5px 1px ${WIN_MARK.glow}` } as object, ios: { shadowColor: WIN_MARK.stick, shadowOpacity: 0.8, shadowRadius: 3, shadowOffset: { width: 0, height: 0 } }, default: {} }) as object },
  stick: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: WIN_MARK.stick, borderWidth: 0.5, borderColor: WIN_MARK.edge, overflow: 'hidden' },
  core: { position: 'absolute', left: '8%', right: '8%', backgroundColor: WIN_MARK.core, opacity: 0.9 },
});

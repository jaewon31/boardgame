import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import type { WinMarkKind } from '../services/gameInformation';

// 6-4-5 winning-hand emphasis (static, no motion, so Reduce Motion shows the same thing):
// - used: the card stays at full strength with a short champagne bar along its lower edge (inside the card, so nothing
//   around it moves and the seat panel rim below stays clear);
// - dim:  a dark veil over the card (the rank and suit stay readable).
// It is deliberately unlike a voluntary show (gold border + halo + lift): no border, no halo, no lift.

export const WIN_MARK = { bar: '#C9A75A', barEdge: 'rgba(23,19,11,0.75)', veil: 'rgba(4,8,6,0.46)' } as const;

export function WinMark({ mark, width, children }: { mark: WinMarkKind; width: number; children: ReactNode }) {
  if (!mark) return <>{children}</>;
  const bar = Math.max(3, Math.round(width * 0.07));
  return <View testID={mark === 'used' ? 'win-card' : 'win-dim'} style={{ width, height: width * 1.4 }}>
    {children}
    {mark === 'dim' && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: width * 0.06, backgroundColor: WIN_MARK.veil }]} />}
    {mark === 'used' && <View testID="win-bar" pointerEvents="none" style={{ position: 'absolute', left: width * 0.22, right: width * 0.22, bottom: Math.max(2, width * 0.05), height: bar,
      borderRadius: bar / 2, backgroundColor: WIN_MARK.bar, borderWidth: 0.75, borderColor: WIN_MARK.barEdge }} />}
  </View>;
}

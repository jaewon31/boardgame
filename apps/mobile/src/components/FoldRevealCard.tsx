// FT-UI-026 fold / card-show presentation for one hole card. Everything is drawn with transforms and overlays, so the
// card's layout box, the seat panel and the table never move:
//   live      normal card
//   folded    grey layer, scaled to FOLD_SCALE (own face stays readable; others keep the back)
//   reserved  (own view, during the hand) normal colour and size, lifted CARD_LIFT px, gold border + halo
//   shown     the card is public (fold or win without showdown): same lift, border and halo; a short sparkle when it
//             becomes public (not on mount / restore)
// The gold is static and thinner than the turn neon (no breathing, two faint rims instead of three).
// Motion: CARD_STATE_MS (~220 ms). Reduce Motion: end states at once, no sparkle; grey / gold still tell the states apart.
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import type { Card } from '@boardgame/shared';
import { CardFace, useReducedMotion } from './PokerCards';

export type CardLook = 'live' | 'folded' | 'reserved' | 'shown';
export const CARD_STATE_MS = 220;
export const SPARKLE_MS = 320;
export const FOLD_SCALE = 0.88;
export const CARD_LIFT = 6;
const GOLD = '#E9D29A';
/** Gold border in proportion to the card, whole px (browsers floor fractions): 3 px on my 42–54 px cards, 2 px on seat cards. */
export const goldBorder = (width: number) => Math.min(3, Math.max(2, Math.round(width * 0.06)));
/** Halo rims outside the border (spread px, alpha): fainter and closer than the turn neon's 2 / 4.5 / 8 px rims. */
export const goldHalo = (width: number) => { const b = goldBorder(width); return [{ spread: b, width: b, alpha: 0.7 }, { spread: b * 2.2, width: b * 1.2, alpha: 0.26 }]; };
const GREY = { color: '#3E4446', opacity: 0.55 } as const;

/**
 * `card` = what this viewer may see: the face for the owner, nothing (back) for others until it is public.
 * `children` replaces the drawn face (the game passes its PlayingCard so deal / reveal motions stay as they were);
 * then the game's own motion does the flip and `flip` should stay false.
 * `flipBack` (settled hand): a shown card hidden again turns face → back for viewers who lose the face (the old face is
 * drawn over the child for the first half of the turn). Never on a new hand or for the owner, who keeps the face.
 */
export function FoldRevealCard({ card, look, width, onPress, onFlip, testID, children, flip = !children, flipBack = false, accessibilityLabel }: { card?: Card; look: CardLook; width: number; onPress?: () => void; onFlip?: () => void;
  testID?: string; children?: ReactNode; flip?: boolean; flipBack?: boolean; accessibilityLabel?: string }) {
  const reduced = useReducedMotion();
  const lifted = look === 'reserved' || look === 'shown', grey = look === 'folded';
  const scale = useRef(new Animated.Value(grey ? FOLD_SCALE : 1)).current;
  const lift = useRef(new Animated.Value(lifted ? -CARD_LIFT : 0)).current;
  const dim = useRef(new Animated.Value(grey ? 1 : 0)).current;
  const gold = useRef(new Animated.Value(lifted ? 1 : 0)).current;
  const sparkle = useRef(new Animated.Value(0)).current;
  const turn = useRef(new Animated.Value(1)).current; // 1 = flat; a flip runs 0 → 1 with the face swapped in at the edge
  const [face, setFace] = useState<Card | undefined>(card);
  /** The face still drawn during the first half of a hide flip. */
  const [cover, setCover] = useState<Card | undefined>();
  const prev = useRef({ card, look });
  useLayoutEffect(() => {
    const t = (v: Animated.Value, to: number) => Animated.timing(v, { toValue: to, duration: CARD_STATE_MS, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    const was = prev.current;
    const flipping = flip && !was.card && !!card; // back → face (became public)
    const becameShown = look === 'shown' && was.look !== 'shown';
    const hiding = flipBack && was.look === 'shown' && look !== 'shown' && !!was.card && !card; // face → back (hidden again)
    prev.current = { card, look };
    if (reduced) {
      scale.setValue(grey ? FOLD_SCALE : 1); lift.setValue(lifted ? -CARD_LIFT : 0); dim.setValue(grey ? 1 : 0); gold.setValue(lifted ? 1 : 0);
      sparkle.setValue(0); turn.setValue(1); setFace(card); setCover(undefined); if (flipping || hiding) onFlip?.(); return;
    }
    const parts: Animated.CompositeAnimation[] = [t(scale, grey ? FOLD_SCALE : 1), t(lift, lifted ? -CARD_LIFT : 0), t(dim, grey ? 1 : 0), t(gold, lifted ? 1 : 0)];
    // Sparkle: one short bright pass right after the card becomes public (after the flip when there is one).
    if (becameShown) parts.push(Animated.sequence([Animated.delay(flipping || !flip ? CARD_STATE_MS / 2 : 0),
      Animated.timing(sparkle, { toValue: 1, duration: SPARKLE_MS * 0.3, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(sparkle, { toValue: 0, duration: SPARKLE_MS * 0.7, easing: Easing.in(Easing.quad), useNativeDriver: true })]));
    let id: ReturnType<typeof setTimeout> | undefined;
    if (flipping) {
      onFlip?.();
      turn.setValue(0);
      // First half shows the back edge-on, then the face opens: one ~220 ms turn in total.
      id = setTimeout(() => setFace(card), CARD_STATE_MS / 2);
      parts.push(t(turn, 1));
    } else if (hiding) {
      onFlip?.();
      setFace(card); setCover(was.card);
      turn.setValue(0);
      // First half: the old face turns edge-on; then the back (the child) opens. Same ~220 ms turn as a show.
      id = setTimeout(() => setCover(undefined), CARD_STATE_MS / 2);
      parts.push(t(turn, 1));
    } else { setFace(card); setCover(undefined); }
    const a = Animated.parallel(parts); a.start();
    return () => { if (id) clearTimeout(id); a.stop(); };
  }, [card, look, reduced]);
  const rotateY = turn.interpolate({ inputRange: [0, 0.5, 0.5001, 1], outputRange: ['0deg', '90deg', '-90deg', '0deg'] });
  const r = width * 0.06, b = goldBorder(width);
  const body = <Animated.View {...({ dataSet: { cardLook: look } } as object)} testID={testID}
    style={[styles.card, { width, height: width * 1.4, transform: [{ perspective: 800 }, { translateY: lift }, { scale }, { rotateY }] }]}>
    {lifted && <Animated.View testID="card-halo" pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: gold }]}>
      {goldHalo(width).map(h => <View key={h.spread} style={{ position: 'absolute', left: -h.spread, top: -h.spread, right: -h.spread, bottom: -h.spread,
        borderRadius: r + h.spread, borderWidth: h.width, borderColor: `rgba(240,214,140,${h.alpha})` }} />)}
      {/* Soft glow where shadows render (web, iOS); Android keeps the two rims. */}
      <View style={[StyleSheet.absoluteFill, { borderRadius: r, shadowColor: '#F0D68C', shadowOpacity: 0.55, shadowRadius: b * 2.5, shadowOffset: { width: 0, height: 0 } }]} />
    </Animated.View>}
    {children ?? <CardFace card={face} back={!face} width={width} />}
    {cover && <View pointerEvents="none" style={StyleSheet.absoluteFill}><CardFace card={cover} width={width} /></View>}
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: r, backgroundColor: GREY.color, opacity: Animated.multiply(dim, GREY.opacity) }]} />
    {lifted && <Animated.View testID="card-gold" pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: r, borderWidth: b, borderColor: GOLD, opacity: gold }]} />}
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: r, backgroundColor: '#FFF4D2', opacity: Animated.multiply(sparkle, 0.55) }]} />
  </Animated.View>;
  // The touch target is the card's own (unscaled) box, so touches never depend on the motion.
  return onPress ? <Pressable testID={testID ? `${testID}-touch` : undefined} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? (lifted ? '공개할 카드' : '카드 공개')} accessibilityState={{ selected: lifted }}
    android_disableSound onPress={onPress} style={{ width, height: width * 1.4 }}>{body}</Pressable> : <View style={{ width, height: width * 1.4 }}>{body}</View>;
}
const styles = StyleSheet.create({ card: { position: 'relative' } });

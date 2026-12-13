import { ClassicCardArtwork } from './ClassicCard';
import { useLayoutEffect, useRef, type ComponentType } from 'react';
import { Animated, Easing, View } from 'react-native';
import { useReducedMotion } from '../hooks/useReducedMotion';
// Kept here too so existing imports (`./PokerCards`) keep working; the hook itself lives in hooks/useReducedMotion.
export { useReducedMotion };
import type { CardMotion } from '../services/cardPresentation';
import type { Card } from '@boardgame/shared';

/** Card artwork renderer. Default: the Table Mate classic card (FT-UI-021); the preview can pass another one to compare. */
export type CardArtworkComponent = ComponentType<{ card?: Card; back?: boolean; width: number }>;

export function CardFace({ card, width = 42, back = false, Artwork = ClassicCardArtwork }: { card?: Card; width?: number; back?: boolean; Artwork?: CardArtworkComponent }) {
  const rank = card?.slice(0, -1) ?? '';
  const label = ({ '11': 'J', '12': 'Q', '13': 'K', '14': 'A' } as Record<string, string>)[rank] ?? rank;
  const suit = ({ s: '스페이드', h: '하트', d: '다이아', c: '클로버' } as Record<string, string>)[card?.slice(-1) ?? ''];
  return <View accessible accessibilityLabel={back || !card ? '비공개 카드' : `${label} ${suit}`} style={{ width, height: width * 1.4, borderRadius: width * .06, shadowColor: '#000', shadowOpacity: .2, shadowRadius: 3, elevation: 2 }}><Artwork card={card} width={width} back={back} /></View>;
}

export function PlayingCard({ card, width = 42, motion, Artwork }: { card?: Card; width?: number; motion?: CardMotion; Artwork?: CardArtworkComponent }) {
  const progress = useRef(new Animated.Value(1)).current;
  const reduced = useReducedMotion();
  useLayoutEffect(() => {
    const elapsed = motion ? performance.now() - motion.startedAt : 0;
    const remaining = motion ? Math.max(0, motion.durationMs - Math.max(0, elapsed)) : 0;
    if (reduced || remaining === 0) { progress.setValue(1); return; }
    // 7-5 PLAY-07: a motion may start a little later (the 2nd and 3rd flop cards); until then the card stays edge-on.
    progress.setValue(1 - remaining / motion!.durationMs);
    const animation = Animated.timing(progress, { toValue: 1, duration: remaining, delay: Math.max(0, -elapsed), easing: Easing.out(Easing.cubic), useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [motion, reduced, progress]);
  return <Animated.View style={{ opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [.4, 1] }), transform: [{ perspective: 800 }, { rotateY: progress.interpolate({ inputRange: [0, 1], outputRange: ['90deg', '0deg'] }) }, { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [-12, 0] }) }] }}><CardFace card={card} width={width} Artwork={Artwork} /></Animated.View>;
}

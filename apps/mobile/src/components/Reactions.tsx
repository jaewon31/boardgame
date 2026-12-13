import { useEffect, useRef, useState } from 'react';
import { outsideGame } from '../design/outsideGame';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { EMOTE_IDS, THROW_IDS, type ReactionId } from '@boardgame/shared';
import { REACTION_EMOJI, REACTION_LABEL } from '../services/social';
import { REACTION_SHOW_MS, type LiveReaction } from '../services/RoomClient';
import { useReducedMotion } from './PokerCards';
import { withUiClick } from '../services/uiSound';

// FT-FEAT-011 reactions: simple emoji and movement only (dedicated artwork comes in steps 6~8).
// The layer never takes touches, so cards, betting buttons and timers stay usable underneath.

export type SeatPoints = Record<number, { x: number; y: number }>;
const THROW_MS = 650, SIZE = 28;

function Bubble({ reaction, points }: { reaction: LiveReaction; points: SeatPoints }) {
  const reduced = useReducedMotion();
  const from = points[reaction.fromSeat], to = reaction.toSeat !== undefined ? points[reaction.toSeat] : undefined;
  const elapsed = Math.max(0, Date.now() - reaction.receivedAt);
  const progress = useRef(new Animated.Value(Math.min(1, elapsed / REACTION_SHOW_MS))).current;
  useEffect(() => {
    const animation = Animated.timing(progress, { toValue: 1, duration: Math.max(0, REACTION_SHOW_MS - elapsed), easing: Easing.linear, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [progress]);
  // A thrown effect needs both seats on this screen; if the target seat is gone it is shown at the sender only.
  const start = from ?? to;
  if (!start) return null;
  const end = to ?? start;
  const throwPart = reaction.toSeat !== undefined && !reduced && from && to ? THROW_MS / REACTION_SHOW_MS : 0;
  const range = throwPart > 0 ? [0, throwPart, 1] : [0, 1];
  const translateX = progress.interpolate({ inputRange: range, outputRange: throwPart > 0 ? [0, end.x - start.x, end.x - start.x] : [end.x - start.x, end.x - start.x] });
  const translateY = progress.interpolate({ inputRange: range, outputRange: throwPart > 0 ? [0, end.y - start.y, end.y - start.y] : [end.y - start.y, end.y - start.y] });
  const opacity = progress.interpolate({ inputRange: [0, 0.08, 0.85, 1], outputRange: [0, 1, 1, 0] });
  const scale = progress.interpolate({ inputRange: [0, 0.12, 1], outputRange: [0.6, 1.15, 1] });
  return <Animated.View pointerEvents="none" style={[styles.bubble, { left: start.x - SIZE / 2, top: start.y - SIZE, opacity, transform: [{ translateX }, { translateY }, { scale }] }]}>
    <Text accessibilityLabel={REACTION_LABEL[reaction.kind]} style={styles.emoji}>{REACTION_EMOJI[reaction.kind]}</Text>
  </Animated.View>;
}

/** Live reactions over the table (dedup and expiry are handled by RoomClient; this only draws them). */
export function ReactionLayer({ reactions, points }: { reactions: LiveReaction[]; points: SeatPoints }) {
  const [, tick] = useState(0);
  const live = reactions.filter(r => Date.now() - r.receivedAt < REACTION_SHOW_MS);
  useEffect(() => {
    if (!live.length) return;
    const next = Math.min(...live.map(r => r.receivedAt + REACTION_SHOW_MS)) - Date.now();
    const timer = setTimeout(() => tick(v => v + 1), Math.max(16, next));
    return () => clearTimeout(timer);
  });
  return <View pointerEvents="none" style={StyleSheet.absoluteFill}>{live.map(r => <Bubble key={r.id} reaction={r} points={points} />)}</View>;
}

/** Emoji choices next to a touched seat: emotions for your own seat, throws for another player's. */
export function ReactionPicker({ mode, at, width, ready, onPick, onClose }: { mode: 'emote' | 'throw'; at: { x: number; y: number }; width: number; ready: boolean;
  onPick: (kind: ReactionId) => void; onClose: () => void }) {
  const ids: readonly ReactionId[] = mode === 'emote' ? EMOTE_IDS : THROW_IDS;
  const menuWidth = ids.length * 44 + 12;
  const left = Math.max(4, Math.min(width - menuWidth - 4, at.x - menuWidth / 2));
  return <>
    <Pressable android_disableSound testID="reaction-backdrop" accessibilityLabel="닫기" onPress={onClose} style={StyleSheet.absoluteFill} />
    <View testID={`reaction-picker-${mode}`} style={[styles.picker, { left, top: Math.max(4, at.y - 58), width: menuWidth }]}>
      {ids.map(id => <Pressable android_disableSound key={id} testID={`reaction-${id}`} accessibilityRole="button" accessibilityLabel={REACTION_LABEL[id]} accessibilityState={{ disabled: !ready }}
        disabled={!ready} onPress={withUiClick(() => { onPick(id); onClose(); })} style={[styles.choice, !ready && styles.cooling]}>
        <Text style={styles.emoji}>{REACTION_EMOJI[id]}</Text>
      </Pressable>)}
    </View>
  </>;
}
const styles = StyleSheet.create({
  bubble: { position: 'absolute', width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center', zIndex: 20 },
  emoji: { fontSize: 24, lineHeight: 30, textAlign: 'center' },
  picker: { position: 'absolute', zIndex: 25, flexDirection: 'row', padding: 6, borderRadius: 24, backgroundColor: outsideGame.panel, borderWidth: 1, borderColor: outsideGame.border },
  choice: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  cooling: { opacity: .35 },
});

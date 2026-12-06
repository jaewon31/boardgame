import { useMemo, useRef, useState, type ReactNode } from 'react';
import { PanResponder, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { gaugeRatio, gaugeValue } from '../services/betting';

// Vertical drag gauge: bottom = minimum legal total, top = maximum (all-in). Dragging only changes the
// selected amount; the parent's confirm button submits. The responder keeps the gesture (no scroll or
// screen movement while dragging), for touch and mouse alike.

/** 6-4-3 preview skin (RaiseGaugeMetal): replaces only the drawing; gesture, values and accessibility stay here. */
export interface GaugeLook {
  wrap: StyleProp<ViewStyle>; track: StyleProp<ViewStyle>;
  edge: (text: string, which: 'min' | 'max') => ReactNode;
  /** Drawn inside the track at its measured height; `pad` = where the thumb centre stops at either end. */
  body: (height: number, ratio: number, pad: number) => ReactNode;
}
interface Props {
  min: number; max: number; value: number;
  disabled?: boolean;
  /** Label for the current value (already in the chosen unit). */
  label: (value: number) => string;
  onChange: (value: number) => void;
  /** The drawing (6-5-6: required; every caller passes the metal look, the unused green default skin was removed). */
  look: GaugeLook;
}
/** Thumb half-height: the thumb centre travels between these insets, so the very ends snap to min/max. */
const PAD = 7;
const ratioAt = (y: number, h: number) => 1 - (y - PAD) / Math.max(1, h - 2 * PAD);
export function RaiseGauge({ min, max, value, disabled, label, onChange, look }: Props) {
  const [height, setHeight] = useState(0);
  const start = useRef(0);
  const live = useRef({ min, max, height, onChange, disabled });
  live.current = { min, max, height, onChange, disabled };
  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => !live.current.disabled,
    onMoveShouldSetPanResponder: () => !live.current.disabled,
    onPanResponderTerminationRequest: () => false,
    onShouldBlockNativeResponder: () => true,
    onPanResponderGrant: e => {
      // The thumb ignores pointer events, so the location is always measured on the track itself.
      start.current = e.nativeEvent.locationY;
      const { min: lo, max: hi, height: h } = live.current;
      if (h > 0) live.current.onChange(gaugeValue(ratioAt(start.current, h), lo, hi));
    },
    onPanResponderMove: (_e, g) => {
      const { min: lo, max: hi, height: h } = live.current;
      if (h > 0) live.current.onChange(gaugeValue(ratioAt(start.current + g.dy, h), lo, hi));
    },
  }), []);
  const ratio = gaugeRatio(value, min, max);
  // The skinned look also exposes the value to web screen readers (react-native-web drops accessibilityValue).
  const webValue = Platform.OS === 'web' ? { 'aria-valuemin': min, 'aria-valuemax': max, 'aria-valuenow': value, 'aria-valuetext': label(value) } : {};
  return <View style={look.wrap}>
    {look.edge(label(max), 'max')}
    <View testID="raise-gauge" accessibilityRole="adjustable" accessibilityLabel="베팅 금액 게이지" accessibilityValue={{ min, max, now: value, text: label(value) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={e => { const step = Math.max(1, Math.round((max - min) / 20)); onChange(Math.min(max, Math.max(min, value + (e.nativeEvent.actionName === 'increment' ? step : -step)))); }}
      {...webValue}
      onLayout={e => setHeight(e.nativeEvent.layout.height)} style={[look.track, disabled && styles.disabled, Platform.OS === 'web' && styles.webNoScroll]} {...responder.panHandlers}>
      {height > 0 && look.body(height, ratio, PAD)}
    </View>
    {look.edge(label(min), 'min')}
  </View>;
}
const styles = StyleSheet.create({
  disabled: { opacity: .4 },
  // Web: keep touch drags on the gauge from scrolling or zooming the page.
  webNoScroll: { touchAction: 'none', userSelect: 'none', cursor: 'ns-resize' } as object,
});

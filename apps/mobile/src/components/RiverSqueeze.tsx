import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { Modal, PanResponder, Platform, StyleSheet, Text, View } from 'react-native';
import Svg, { ClipPath, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Card } from '@boardgame/shared';
import { ClassicCardDrawing as CardDrawing } from './ClassicCard';
import { TableButton } from '../design/TableButton';
import { outsideGame } from '../design/outsideGame';
import { font } from '../design/tokens';

interface Props { card: Card; deadline: number; connected: boolean; onReveal: () => void }
const clamp = (value: number) => Math.max(0, Math.min(1, value));

export function RiverSqueeze({ card, deadline, connected, onReveal }: Props) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion(); // Reduce Motion: the sheet appears without the fade
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [opening, setOpening] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [pending, setPending] = useState(false);
  const sent = useRef(false);
  const retry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const gestureStart = useRef({ opening: 0 });
  const cardWidth = Math.max(1, Math.min(size.width - 32, (size.height - 24) / 1.4, 500));
  const latest = useRef({ connected, onReveal, cardWidth, opening });
  latest.current = { connected, onReveal, cardWidth, opening };
  useEffect(() => {
    const clock = setInterval(() => setNow(Date.now()), 250);
    return () => { clearInterval(clock); clearTimeout(retry.current); };
  }, []);

  function reveal() {
    if (!latest.current.connected || sent.current) return;
    sent.current = true;
    setPending(true);
    latest.current.onReveal();
    // Keep the private peek position if the server acknowledgement is delayed.
    retry.current = setTimeout(() => { sent.current = false; setPending(false); }, 2500);
  }
  // 7-5 PLAY-05: a card squeezed fully open is published at once through the same request as the button (once; the
  // server still decides). A partial squeeze or a released drag keeps the private peek position as before.
  useEffect(() => { if (opening >= 1 && connected) reveal(); }, [opening, connected]);
  const bodyResponder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => latest.current.connected && !sent.current,
    onMoveShouldSetPanResponder: () => latest.current.connected && !sent.current,
    onPanResponderGrant: () => { gestureStart.current.opening = latest.current.opening; },
    onPanResponderMove: (_, gesture) => {
      setOpening(clamp(gestureStart.current.opening + gesture.dx / (latest.current.cardWidth * .82)));
    },
    // Releasing or an OS interruption keeps the exact peek position.
    onPanResponderTerminationRequest: () => true,
  })).current;

  const edge = opening * 100;
  const bend = Math.sin(opening * Math.PI) * 9;
  const face = `M0 0H${edge} Q${edge - bend} 70 ${edge} 140H0Z`;
  const curl = `M${edge} 0 Q${edge - bend} 70 ${edge} 140 L${edge + bend} 140 Q${edge + bend * .2} 70 ${edge + bend} 0Z`;
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));

  return <Modal visible statusBarTranslucent navigationBarTranslucent animationType={reduced ? 'none' : 'fade'} presentationStyle="fullScreen" onRequestClose={() => { /* Back must not accidentally publish the river. */ }}>
    <View testID="river-squeeze" style={[styles.screen, WEB_NO_SELECT, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8 }]}>
      <View style={styles.header}><Text style={styles.eyebrow}>RIVER</Text><Text style={styles.clock}>{seconds}초</Text></View>
      <View style={styles.stage} onLayout={e => setSize(e.nativeEvent.layout)}>
        {size.width > 0 && <View style={{ width: cardWidth, height: cardWidth * 1.4 }}>
          <View {...bodyResponder.panHandlers} accessible accessibilityRole="adjustable" accessibilityLabel="카드 세로 가장자리 벌리기" accessibilityHint="오른쪽으로 천천히 밀어 카드를 확인합니다."
            accessibilityActions={[{ name: 'increment', label: '조금 더 벌리기' }, { name: 'decrement', label: '조금 덮기' }]}
            onAccessibilityAction={e => { if (connected && !pending) setOpening(value => clamp(value + (e.nativeEvent.actionName === 'increment' ? .15 : -.15))); }}
            style={StyleSheet.absoluteFill}>
            <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Svg width={cardWidth} height={cardWidth * 1.4} viewBox="0 0 100 140">
                <Defs>
                  <ClipPath id="squeezeOutline"><Rect x={.5} y={.5} width={99} height={139} rx={6} /></ClipPath>
                  <ClipPath id="squeezeFace" key={`clip-${opening.toFixed(4)}`}><Path d={face} /></ClipPath>
                  <LinearGradient id="paperCurl" x1="0%" y1="0%" x2="100%" y2="0%">
                    <Stop offset="0" stopColor="#8C8D86" /><Stop offset="30%" stopColor="#FFFDF3" />
                    <Stop offset="65%" stopColor="#E8E2D4" /><Stop offset="1" stopColor="#888E8A" />
                  </LinearGradient>
                </Defs>
                <G clipPath="url(#squeezeOutline)">
                  <CardDrawing back />
                  {opening > 0 && <>
                    <Path d={curl} fill="#000" opacity={.3} transform="translate(2 0)" />
                    <G key={`face-${opening.toFixed(4)}`} clipPath="url(#squeezeFace)">
                      <CardDrawing card={card} />
                    </G>
                    {bend > .05 && <Path d={curl} fill="url(#paperCurl)" />}
                    <Path d={`M${edge} 0Q${edge - bend} 70 ${edge} 140`} fill="none" stroke="#FFFDF5" strokeWidth={.45} />
                  </>}
                </G>
              </Svg>
            </View>
          </View>
        </View>}
      </View>
      <Text style={styles.hint}>{pending ? '공개 중…' : !connected ? '연결 복구 중 · 시간 종료 시 자동 공개' : '→ 밀어서 확인'}</Text>
      {/* 8-1 R1 (C81-02): the manual reveal is the real reveal → only the game riverReveal sound, no UI click. */}
      <TableButton matte="primary" role="primary" title="공개" accessibilityLabel="모두에게 리버 공개" clickSound={false} disabled={!connected || pending} onPress={reveal} style={styles.publish} />
    </View>
  </Modal>;
}
// 7-5 PLAY-03: a mouse drag on the squeeze sheet (web) must not select text (blue highlight). Only
// this sheet: inputs, chat and the invite code elsewhere keep normal selection.
const WEB_NO_SELECT = Platform.OS === 'web' ? ({ userSelect: 'none' } as object) : null;
const styles = StyleSheet.create({
  // 6-5-6 (R656-01): D-plan dark charcoal (was green #071B17); the card asset, gesture, clock and auto reveal are unchanged.
  screen: { flex: 1, backgroundColor: outsideGame.background, paddingHorizontal: 16 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  eyebrow: { ...font('semibold'), color: outsideGame.primary, fontSize: 12, lineHeight: 16, letterSpacing: 3 },
  clock: { ...font('bold'), color: outsideGame.text, fontSize: 16, lineHeight: 20, fontVariant: ['tabular-nums'] },
  stage: { flex: 1, minHeight: 0, justifyContent: 'center', alignItems: 'center' },
  hint: { ...font('regular'), color: outsideGame.textMuted, textAlign: 'center', fontSize: 12, lineHeight: 18 },
  publish: { marginTop: 8 },
});
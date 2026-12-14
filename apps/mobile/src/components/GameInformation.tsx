import { outsideGame } from '../design/outsideGame';
import { font } from '../design/tokens';
import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { HoldemView } from '@boardgame/shared';
import { chipLabel } from '../services/betting';
import { currentHand, turnVisual, winningHands } from '../services/gameInformation';
import { latestEquityRunner, equityKey, publicEquityInput, type EquityResult } from '../services/showdownEquity';
import { PlayingCard } from './PokerCards';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TableButton } from '../design/TableButton';
import { withUiClick } from '../services/uiSound';

export function CurrentHandLabel({ hand, playerId, boardCount, hidden }: { hand: HoldemView; playerId: string | null; boardCount?: number; hidden?: boolean }) {
  const best = hidden ? null : currentHand(hand, playerId, boardCount);
  return best ? <Text testID="current-hand" style={styles.handLabel}>{hand.street === 'complete' ? '최종' : '현재'} · {best.name}</Text> : null;
}
export function TurnTimer({ hand, playerId, seconds, durationMs = 30000, compact = false }: { hand: HoldemView; playerId: string; seconds: number; durationMs?: number; compact?: boolean }) {
  if (hand.actorId !== playerId || hand.runout || hand.street === 'complete') return null;
  const { ratio, color } = turnVisual(seconds, hand.turnDurationMs ?? durationMs);
  // Seat panels (6-3): a thin bar along the bottom edge of the panel (the seconds are in the status line), so the panel never grows.
  if (compact) return <View testID="turn-timer" accessibilityLabel={`${seconds}초 남음`} pointerEvents="none" style={{ position: 'absolute', left: 6, right: 6, bottom: 2, height: 3, borderRadius: 2, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.14)' }}>
    <View style={{ height: 3, width: `${ratio * 100}%`, backgroundColor: color }} />
  </View>;
  return <View testID="turn-timer" accessibilityLabel={`${seconds}초 남음`} style={{ width: '100%', alignItems: 'center' }}>
    <Text style={{ color, fontSize: 9, lineHeight: 11, fontWeight: '600', fontVariant: ['tabular-nums'] }}>행동 중 · {seconds}초</Text>
    <View style={styles.track}><View style={{ height: 3, width: `${ratio * 100}%`, backgroundColor: color }} /></View>
  </View>;
}
function Sheet({ title, close, children }: { title: string; close: () => void; children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return <Modal visible transparent animationType="none" onRequestClose={close}><View testID="web-modal-overlay" style={[styles.backdrop, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}><View testID="web-modal-panel" accessibilityViewIsModal style={styles.sheet}>
    <Text style={styles.title}>{title}</Text><ScrollView testID="modal-scroll-body" style={{ flexGrow: 0, flexShrink: 1 }}>{children}</ScrollView>
    <TableButton matte="secondary" title="닫기" accessibilityLabel={`${title} 닫기`} onPress={close} />
  </View></View></Modal>;
}
export function PotDetails({ hand, inBB }: { hand: HoldemView; inBB: boolean }) {
  const [opened, setOpened] = useState<string | null>(null);
  const name = (id: string) => hand.players.find(p => p.id === id)?.nickname ?? '플레이어';
  return <>
    <Pressable android_disableSound accessibilityRole="button" accessibilityLabel="팟 상세 정보" onPress={withUiClick(() => setOpened(hand.id))} style={styles.potTouch}><Text style={styles.pot}>POT  {chipLabel(hand.potDisplay?.total ?? hand.pot, hand.bigBlind, inBB)}</Text></Pressable>
    {opened === hand.id && <Sheet title="팟 상세 정보" close={() => setOpened(null)}>
      <View style={styles.section}><Text style={styles.label}>전체 팟 · {chipLabel(hand.potDisplay?.total ?? hand.pot, hand.bigBlind, inBB)}</Text></View>
      {!hand.potDisplay && <Text style={styles.label}>서버 업데이트 후 상세 정보를 볼 수 있어요.</Text>}
      {hand.potDisplay?.pots.map((pot, i) => <View key={i} style={styles.section}><Text style={styles.label}>{i ? `사이드팟 ${i}` : '메인팟'} · {chipLabel(pot.amount, hand.bigBlind, inBB)}</Text><Text style={styles.detail}>승리 자격 · {pot.eligibleIds.map(name).join(', ')}</Text></View>)}
      {hand.potDisplay?.refunds.map((refund, i) => <Text key={i} style={styles.detail}>{name(refund.playerId)} · {hand.street === 'complete' ? '반환' : '베팅 종료 · 반환 확정 (정산 시 반영)'} {chipLabel(refund.amount, hand.bigBlind, inBB)} · 팟에서 제외</Text>)}
      {hand.street === 'complete' && <WinningFiveDetail hand={hand} />}
      {hand.potDisplay?.phase === 'betting' && <><Text testID="pending-bets" style={styles.detail}>진행 중 베팅 · {chipLabel(hand.potDisplay.pending, hand.bigBlind, inBB)}</Text></>}
    </Sheet>}
  </>;
}
/** 8-2 R2 (UX-R3): whether the all-in equity line is shown for this state (the table keeps the ALL IN splash above it). */
export const showsAllInEquity = (hand: HoldemView) => publicEquityInput(hand) !== null;
export function AllInEquity({ hand }: { hand: HoldemView }) {
  const runner = useMemo(() => latestEquityRunner(), []);
  const input = publicEquityInput(hand), key = equityKey(input);
  const [state, setState] = useState<{ key: string; result: EquityResult | null; failed?: boolean } | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    // Recreate the exact whitelisted snapshot represented by the key.
    runner.run(JSON.parse(key), result => {
      if (!cancelled) setState({ key, result });
    }).catch(() => { if (!cancelled) setState({ key, result: null, failed: true }); });
    return () => { cancelled = true; runner.cancel(); };
  }, [key, runner]);
  if (!key) return null;
  const result = state?.key === key ? state.result : null;
  const name = (id: string) => hand.players.find(p => p.id === id)?.nickname ?? '플레이어';
  const percent = (n: number) => `${result?.mode === 'sampled' ? '약 ' : ''}${(n * 100).toFixed(1)}%`;
  return <View testID="all-in-equity">
    <Pressable android_disableSound accessibilityRole="button" accessibilityLabel="올인 승률 상세" onPress={withUiClick(() => setOpened(hand.id))}><Text numberOfLines={2} style={styles.equity}>{result ? `기대 팟 지분 · ${result.shares.map(p => `${name(p.id)} ${percent(p.share)}`).join(' / ')}` : state?.key === key && state.failed ? '승률 계산 불가' : '공개 카드로 승률 계산 중…'}</Text></Pressable>
    {opened === hand.id && <Sheet title="올인 승률 상세" close={() => setOpened(null)}>
      <Text style={styles.detail}>승리: 단독 1위 · 무승부: 공동 1위 · 지분: 나눔을 반영한 기대 팟 비율(홀수 칩 제외)</Text>
      <Text style={styles.detail}>{result ? result.mode === 'exact' ? `전수 계산 · ${result.samples}개 보드` : `근사 계산 · ${result.samples}회 · 개별 비율의 95% 오차 약 ±2.2%p 이하 (통계적 추정)` : state?.key === key && state.failed ? '승률 계산 불가' : '계산 중…'}</Text>
      {result?.pots.map((pot, i) => <View key={i} style={styles.section}><Text style={styles.label}>{i ? `사이드팟 ${i}` : '메인팟'}</Text>{pot.players.map(p => <Text key={p.id} style={styles.detail}>{name(p.id)} · 승리 {percent(p.win)} · 무승부 {percent(p.tie)} · 지분 {percent(p.share)}</Text>)}</View>)}
    </Sheet>}
  </View>;
}
/**
 * 6-4-6: the winning five per winner (hole + board, cards in the five marked), inside the pot details sheet once the hand
 * is settled. The table already marks a single winner's five; this keeps the per-winner and per-pot detail (split pots,
 * side pots won with different hands) that the separate "승리 카드 5장 보기" button used to show.
 */
function WinningFiveDetail({ hand }: { hand: HoldemView }) {
  const winners = useMemo(() => winningHands(hand), [hand]);
  if (!winners.length) return null;
  return <View testID="winning-five-detail" style={styles.section}><Text style={styles.label}>승리 카드</Text>
    {winners.map(({ player, best, pots }) => <View key={player.id} testID="winning-five" style={styles.section}>
      <Text style={styles.label}>{player.nickname} · {best.name}</Text><Text style={styles.detail}>{pots.map(i => i ? `사이드팟 ${i}` : '메인팟').join(' · ')}</Text>
      {[{ title: '홀 카드', cards: player.cards! }, { title: '커뮤니티 카드', cards: hand.board }].map(group => <View key={group.title}><Text style={styles.detail}>{group.title}</Text><View style={{ flexDirection: 'row', gap: 6 }}>{group.cards.map(card => {
        const used = best.cards.includes(card);
        return <View key={card} testID={used ? 'winning-card' : 'unused-card'} accessibilityLabel={used ? '족보에 사용' : '사용 안 함'} style={{ padding: 2, borderWidth: 2, borderColor: used ? '#E3C98A' : 'transparent', opacity: used ? 1 : .3 }}><PlayingCard card={card} width={36} /></View>;
      })}</View></View>)}
    </View>)}
  </View>;
}
const styles = StyleSheet.create({
  label: { ...font('regular'), color: '#E3C98A', fontSize: 12, textAlign: 'center' }, title: { ...font('bold'), color: outsideGame.text, fontSize: 18, textAlign: 'center' },
  // 6-3 on-table pieces: pot pill text, all-in share line and the hand-name tag under the hero cards.
  pot: { ...font('semibold'), color: '#E3C98A', fontSize: 14, lineHeight: 18, textAlign: 'center', letterSpacing: 0.3, fontVariant: ['tabular-nums'] },
  equity: { ...font('regular'), color: '#F4F0E6', fontSize: 11, lineHeight: 15, textAlign: 'center', backgroundColor: 'rgba(6,10,9,0.62)', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, overflow: 'hidden' },
  // 6-4-6 (FT-UI-016): 11 → 12 px (own 19 px slot under the hero cards; nothing else moves).
  handLabel: { ...font('semibold'), color: '#E3C98A', fontSize: 12, lineHeight: 15, textAlign: 'center', backgroundColor: 'rgba(6,10,9,0.72)', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 1, marginTop: 2, overflow: 'hidden' },
  detail: { ...font('regular'), color: outsideGame.textMuted, fontSize: 11, textAlign: 'center', marginVertical: 3 }, section: { gap: 5, marginVertical: 12, alignItems: 'center' },
  backdrop: { flex: 1, backgroundColor: '#0009', justifyContent: 'center', alignItems: 'center', padding: 16 }, sheet: { width: '100%', maxWidth: 480, maxHeight: '90%', padding: 16, borderRadius: 16, backgroundColor: outsideGame.panel },
  // 6-4-5 (FT-UI-013): 44 px touch box; the negative margins keep the drawn pill (28 px) exactly where it was.
  // Web hit-tests the whole box; native (parent bounds) keeps at least the drawn pill.
  potTouch: { minHeight: 44, marginVertical: -8, justifyContent: 'center' }, track: { height: 3, width: '100%', backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 2, overflow: 'hidden', marginTop: 1 },
});

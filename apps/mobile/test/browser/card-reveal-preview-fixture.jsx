// 6-4 fold / card-show presentation — independent preview (test fixture, not an app route; the game is untouched).
// Simulates the policy on top of today's server behaviour: showCard is accepted only after the hand is settled
// (any dealt player, folded or not), so a reservation made during the hand stays on this device and is sent once,
// for each chosen card, when the hand settles. Others never receive a face before that.
import React, { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import { FoldRevealCard } from '../../src/components/FoldRevealCard';
import { PlayingCard } from '../../src/components/PokerCards';
// 6-4-6: cards are drawn like the game draws them — FoldRevealCard around a PlayingCard whose reveal motion (the game's
// useRevealMotions timing, 540 ms) does the back → face flip. FoldRevealCard has no flip of its own any more.
const revealMotion = idx => ({ id: `preview-show-${idx}-${Date.now()}`, startedAt: performance.now(), durationMs: 540 });
import { PlayerPanel } from '../../src/components/PlayerPanel';
import { heroMetrics, panelMetrics } from '../../src/services/playerPanel';
import { colors, gold, typography, loadDesignFonts } from '../../src/design';

void loadDesignFonts();
const MY = ['14s', '13d'];
const Caption = ({ children, style }) => <Text style={[typography.caption, { color: colors.textSecondary, fontSize: 11, lineHeight: 15 }, style]}>{children}</Text>;
const Btn = ({ id, children, onPress }) => <Pressable testID={id} accessibilityRole="button" onPress={onPress}
  style={{ minHeight: 44, minWidth: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: gold.border, justifyContent: 'center' }}>
  <Text style={{ color: gold.light, fontSize: 13 }}>{children}</Text></Pressable>;

/**
 * One hand seen from two screens. `mode`: 'fold' (I fold, then may reserve cards) or 'win' (everyone else folds).
 * phase: live → folded (fold mode) → ended (settled, before the next hand) → live again on "다음 핸드".
 */
function Hand({ id, mode }) {
  const [phase, setPhase] = useState('live'), [picked, setPicked] = useState([]), [sent, setSent] = useState([]);
  const flips = useRef(0), [, rerender] = useState(0);
  const [motions, setMotions] = useState({});
  const log = useRef([]);
  const send = idx => { if (sent.includes(idx)) return; log.current.push(`showCard ${idx}`); setSent(s => [...s, idx]); setMotions(m => ({ ...m, [idx]: revealMotion(idx) })); };
  const sound = () => { flips.current += 1; rerender(n => n + 1); };
  const tap = idx => {
    // While the hand runs: reserve / cancel freely (this device only, nothing sent).
    if (mode === 'fold' && phase === 'folded') { setPicked(p => p.includes(idx) ? p.filter(x => x !== idx) : [...p, idx]); return; }
    // Settled: a touch shows the card (one request, one flip sound). A shown card stays shown (the server has no hide).
    if (phase === 'ended' && !picked.includes(idx)) { setPicked(p => [...p, idx]); send(idx); sound(); }
  };
  // The hand settles: the still-reserved cards are sent once and flip together (one sound).
  const end = () => { setPhase('ended'); picked.forEach(send); if (picked.length) sound(); };
  const next = () => { setPhase('live'); setPicked([]); setSent([]); setMotions({}); flips.current = 0; log.current = []; rerender(n => n + 1); };
  const folded = mode === 'fold' && phase !== 'live';
  const canTap = (mode === 'fold' && (phase === 'folded' || phase === 'ended')) || (mode === 'win' && phase === 'ended');
  const selfLook = i => picked.includes(i) ? (sent.includes(i) ? 'shown' : 'reserved') : folded ? 'folded' : 'live';
  const otherLook = i => sent.includes(i) ? 'shown' : folded ? 'folded' : 'live';
  const { width } = useWindowDimensions(), narrow = width < 700;
  const hm = heroMetrics(360), pm = panelMetrics(360), heroCard = 44, seatCard = Math.round(pm.card * 1.4);
  return <View testID={id} style={{ gap: 10 }}>
    <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      {mode === 'fold' && <Btn id={`${id}-fold`} onPress={() => phase === 'live' && setPhase('folded')}>폴드</Btn>}
      {mode === 'win' && <Btn id={`${id}-win`} onPress={() => phase === 'live' && setPhase('ended')}>모두 폴드 → 승리</Btn>}
      {mode === 'fold' && <Btn id={`${id}-end`} onPress={() => phase === 'folded' && end()}>핸드 종료</Btn>}
      <Btn id={`${id}-next`} onPress={next}>다음 핸드</Btn>
      <Text testID={`${id}-state`} style={{ color: colors.text, fontSize: 12 }}>단계: {phase} · 서버 요청: {log.current.join(', ') || '없음'} · 뒤집기 소리: {flips.current}</Text>
    </View>
    <View style={{ flexDirection: narrow ? 'column' : 'row', gap: 16 }}>
      <View testID={`${id}-self`} style={{ flex: 1, gap: 6, alignItems: 'center', padding: 12, borderRadius: 14, backgroundColor: '#0F2A1F' }}>
        <Caption>내 화면</Caption>
        <View testID={`${id}-self-cards`} style={{ flexDirection: 'row', gap: 5 }}>
          {MY.map((c, i) => <FoldRevealCard key={i} testID={`${id}-self-${i}`} card={c} look={selfLook(i)} width={heroCard} onPress={canTap ? () => tap(i) : undefined}><PlayingCard card={c} width={heroCard} /></FoldRevealCard>)}
        </View>
        <View testID={`${id}-self-panel`}><PlayerPanel variant="hero" name="나" stack="26,400" metrics={hm} state={{ connected: true, folded }} animal="dog" badges={['D']} cards={[]} durationMs={30000} /></View>
      </View>
      <View testID={`${id}-other`} style={{ flex: 1, gap: 6, alignItems: 'center', padding: 12, borderRadius: 14, backgroundColor: '#0F2A1F' }}>
        <Caption>상대·관전자 화면 (내 자리)</Caption>
        <View testID={`${id}-other-cards`} style={{ flexDirection: 'row', gap: 3 }}>
          {MY.map((c, i) => <FoldRevealCard key={i} testID={`${id}-other-${i}`} card={sent.includes(i) ? c : undefined} look={otherLook(i)} width={seatCard}>
            <PlayingCard card={sent.includes(i) ? c : undefined} width={seatCard} motion={motions[i]} /></FoldRevealCard>)}
        </View>
        <View testID={`${id}-other-panel`}><PlayerPanel name="나" stack="26,400" metrics={pm} state={{ connected: true, folded }} animal="dog" badges={['D']} cards={[]} durationMs={30000} /></View>
      </View>
    </View>
  </View>;
}

function Grid() {
  const looks = [['live', '평소'], ['folded', '폴드'], ['reserved', '공개 예약 (본인만)'], ['shown', '공개됨']];
  return <View testID="cr-grid" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 18 }}>
    {looks.map(([look, name]) => <View key={look} style={{ alignItems: 'center', gap: 6, minWidth: 120 }}>
      <Caption>{name}</Caption>
      <View style={{ flexDirection: 'row', gap: 6, alignItems: 'flex-end' }}>
        <FoldRevealCard testID={`cr-grid-self-${look}`} card="12h" look={look} width={44}><PlayingCard card="12h" width={44} /></FoldRevealCard>
        <FoldRevealCard testID={`cr-grid-other-${look}`} card={look === 'shown' ? '12h' : undefined} look={look === 'reserved' ? 'folded' : look} width={30}><PlayingCard card={look === 'shown' ? '12h' : undefined} width={30} /></FoldRevealCard>
      </View>
      <Caption style={{ fontSize: 10 }}>왼쪽 본인 · 오른쪽 상대</Caption>
    </View>)}
  </View>;
}

function Preview() {
  return <View style={{ backgroundColor: colors.background, minHeight: '100vh', padding: 16, gap: 22 }}>
    <Text accessibilityRole="header" style={[typography.display, { color: colors.goldLight }]}>폴드 · 카드 공개 프리뷰</Text>
    <Caption>게임 미적용 · 서버 변경 없음. 공개 요청은 핸드가 끝난 뒤에만 보냅니다(현재 서버 규칙). 모션 220ms, 축소 88%, 상승 6px.</Caption>
    <View style={{ gap: 8 }}><Text style={[typography.title, { color: colors.text }]}>상태별 모습</Text><Grid /></View>
    <View style={{ gap: 8 }}><Text style={[typography.title, { color: colors.text }]}>폴드한 플레이어: 폴드 → 카드 터치로 공개 예약 → 핸드 종료 시 공개</Text><Hand id="cr-fold" mode="fold" /></View>
    <View style={{ gap: 8 }}><Text style={[typography.title, { color: colors.text }]}>쇼다운 없이 승리: 핸드 종료 후 카드 터치로 공개</Text><Hand id="cr-win" mode="win" /></View>
  </View>;
}
createRoot(document.getElementById('root')).render(<Preview />);

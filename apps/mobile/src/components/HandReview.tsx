import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { LobbyRoom } from '@boardgame/shared';
import { CardFace } from './PokerCards';
import { chipLabel } from '../services/betting';
import { ACTION_NAME, STREET_NAME, actionAmount, finalHandName, positionLabels, reviewCards, reviewPots, reviewStreets, signed, startingStack } from '../services/handReview';

// Right slide hand review (FT-FEAT-011): one hand at a time with previous/next, built from saved data only.
export function HandReviewButton({ room, playerId = null, inBB = false }: { room: LobbyRoom; playerId?: string | null; inBB?: boolean }) {
  const [open, setOpen] = useState(false), [selected, setSelected] = useState<string | null>(null);
  const insets = useSafeAreaInsets();
  const reviews = (room.handReviews ?? []).filter(r => r.hand.street === 'complete').slice().sort((a, b) => b.hand.number - a.hand.number);
  const index = Math.max(0, reviews.findIndex(r => r.hand.id === selected));
  const review = reviews[index], hand = review?.hand;
  const chips = (v: number) => chipLabel(v, hand?.bigBlind ?? 20, inBB);
  const name = (id: string) => hand?.players.find(p => p.id === id)?.nickname ?? '—';
  const positions = hand ? positionLabels(hand) : {};
  return <View pointerEvents="box-none" style={styles.layer}>
    {open && <View testID="web-review" style={[styles.panel, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
      <View style={styles.row}>
        <Pressable testID="review-older" accessibilityRole="button" accessibilityLabel="이전 핸드" disabled={!hand || index >= reviews.length - 1} onPress={() => setSelected(reviews[index + 1].hand.id)} style={[styles.button, (!hand || index >= reviews.length - 1) && styles.off]}><Text style={styles.heading}>‹</Text></Pressable>
        <Text testID="review-title" style={styles.title}>{hand ? `#${hand.number} · ${chips(hand.smallBlind)}/${chips(hand.bigBlind)}` : '—'}</Text>
        <Pressable testID="review-newer" accessibilityRole="button" accessibilityLabel="다음 핸드" disabled={!hand || index === 0} onPress={() => setSelected(reviews[index - 1].hand.id)} style={[styles.button, (!hand || index === 0) && styles.off]}><Text style={styles.heading}>›</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="히스토리 닫기" onPress={() => setOpen(false)} style={styles.button}><Text style={styles.text}>✕</Text></Pressable>
      </View>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        {review && hand && <>
          <View style={styles.block}>{hand.players.map(p => { const start = startingStack(review, p.id), net = review.netChips?.[p.id], best = finalHandName(hand, p.id, playerId);
            return <View key={p.id} testID="review-player" style={styles.player}>
              <Text style={styles.position}>{positions[p.id] ?? ''}</Text>
              <View style={styles.grow}>
                <Text numberOfLines={1} style={[styles.text, p.folded && styles.dim]}>{p.nickname}{hand.payouts.some(w => w.playerId === p.id && w.amount > 0) ? ' ★' : ''}</Text>
                <Text style={styles.note}>{start === undefined ? '—' : chips(start)}{best ? ` · ${best}` : ''}</Text>
              </View>
              <View style={styles.cards}>{reviewCards(p).map((card, i) => <CardFace key={i} card={card} back={!card} width={22} />)}</View>
              <Text style={[styles.net, net !== undefined && net > 0 && styles.gain]}>{net === undefined ? '—' : signed(net, chips)}</Text>
            </View>; })}</View>
          {reviewStreets(review).map(s => <View key={s.street} testID="review-street" style={styles.block}>
            <View style={styles.row}><Text style={styles.heading}>{STREET_NAME[s.street]}</Text><Text style={styles.note}>POT {chips(s.potStart)}</Text></View>
            {s.board.length > 0 && <View style={styles.cards}>{s.board.map((card, i) => <CardFace key={i} card={card} width={26} />)}</View>}
            {s.lines.map((line, i) => <Text key={i} testID="review-action" style={styles.text}>
              {line.blind ? `${name(line.playerId!)} · ${line.blind.toUpperCase()} ${chips(line.amount!)}`
                : line.action ? `${name(line.action.playerId)} · ${ACTION_NAME[line.action.kind]}${actionAmount(line.action) ? ' ' + chips(actionAmount(line.action)) : ''}${line.action.reason === 'timeout' ? ' ⏱' : line.action.reason === 'leave' ? ' ↗' : ''}`
                : line.text}
            </Text>)}
          </View>)}
          <View testID="review-result" style={styles.block}>
            {reviewPots(hand).map((pot, i) => <Text key={i} style={styles.text}>{i === 0 ? 'MAIN' : `SIDE ${i}`} {chips(pot.amount)} → {pot.winnerIds.map(name).join(', ')}</Text>)}
            {hand.payouts.filter(p => p.amount > 0).map(p => <Text key={p.playerId} style={[styles.text, styles.gain]}>{name(p.playerId)} +{chips(p.amount)} · {p.handName}</Text>)}
            {hand.refunds.map((r, i) => <Text key={i} style={styles.note}>{name(r.playerId)} ↩ {chips(r.amount)}</Text>)}
          </View>
        </>}
      </ScrollView>
    </View>}
    <Pressable testID="history-toggle" accessibilityRole="button" accessibilityLabel={open ? '핸드 히스토리 접기' : '핸드 히스토리 열기'} accessibilityState={{ expanded: open }} onPress={() => setOpen(v => !v)} style={styles.toggle}><Text style={styles.heading}>{open ? '›' : '‹'}</Text></Pressable>
  </View>;
}
const styles = StyleSheet.create({
  layer: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 30 },
  panel: { position: 'absolute', right: 0, top: 0, bottom: 0, width: '92%', maxWidth: 400, backgroundColor: '#0D171D', paddingHorizontal: 12, paddingRight: 44, gap: 10, borderLeftWidth: 1, borderLeftColor: '#456054' },
  toggle: { position: 'absolute', right: 0, top: '45%', width: 36, minHeight: 56, backgroundColor: '#263F3C', borderTopLeftRadius: 12, borderBottomLeftRadius: 12, alignItems: 'center', justifyContent: 'center' },
  scroll: { flex: 1 }, content: { gap: 10, paddingBottom: 20 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  title: { color: '#FAF6E9', fontSize: 15, fontWeight: '800', flex: 1, textAlign: 'center' },
  text: { color: '#E8DBB9', fontSize: 12 }, note: { color: '#A8B6AD', fontSize: 11 }, dim: { opacity: .55 },
  heading: { color: '#D6FF94', fontSize: 16, fontWeight: '700' },
  button: { minHeight: 44, minWidth: 40, alignItems: 'center', justifyContent: 'center' }, off: { opacity: .3 },
  block: { backgroundColor: '#172A2D', padding: 10, borderRadius: 8, gap: 6 },
  player: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  position: { color: '#D6FF94', fontSize: 10, fontWeight: '700', width: 44 },
  grow: { flex: 1, minWidth: 0 }, cards: { flexDirection: 'row', gap: 3 },
  net: { color: '#E8DBB9', fontSize: 12, fontWeight: '700', minWidth: 52, textAlign: 'right' }, gain: { color: '#D6FF94' },
});

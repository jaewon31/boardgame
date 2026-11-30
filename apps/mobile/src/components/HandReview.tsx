import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { HandReview, LobbyRoom } from '@boardgame/shared';
import { CardFace } from './PokerCards';
import { MetalIconButton } from '../design/MetalIcon';
import { chipLabel } from '../services/betting';
import { ACTION_NAME, STREET_NAME, actionAmount, finalHandName, positionLabels, revealSource, reviewCards, reviewPots, reviewStreets, signed, startingStack } from '../services/handReview';

// Right slide hand review (FT-FEAT-011): one hand at a time with previous/next, built from saved data only.
// Newer servers send only an index; the selected hand's details are fetched when the panel shows it
// (cached by revision). Older servers still send every review in each update (`handReviews`).
interface Props {
  /** 6-3: the in-game screen places the toggle at the table's lower-right corner. */
  toggleStyle?: StyleProp<ViewStyle>; room: LobbyRoom; playerId?: string | null; inBB?: boolean; details?: Record<string, HandReview>; onRequest?: (handId: string) => void;
  /** The panel closed: the client stops wanting a detail (no retry after reconnect). */
  onRelease?: () => void;
  /** Hand whose detail request failed or timed out (FT-BUG-016). */
  failed?: string | null;
  /** 6-4-2: in-game metal icons (toggle, previous/next, close, retry). */
  metal?: boolean }
export function HandReviewButton({ room, playerId = null, inBB = false, details = {}, onRequest, onRelease, failed = null, toggleStyle, metal = false }: Props) {
  const [open, setOpen] = useState(false), [selected, setSelected] = useState<string | null>(null);
  const insets = useSafeAreaInsets();
  const lazy = !!room.handReviewIndex;
  const entries = (lazy ? room.handReviewIndex! : (room.handReviews ?? []).filter(r => r.hand.street === 'complete').map(r => ({ handId: r.hand.id, number: r.hand.number, revision: r.hand.revision, smallBlind: r.hand.smallBlind, bigBlind: r.hand.bigBlind })))
    .slice().sort((a, b) => b.number - a.number);
  const index = Math.max(0, entries.findIndex(e => e.handId === selected));
  const entry = entries[index];
  const review = !entry ? undefined : lazy ? details[entry.handId] : room.handReviews!.find(r => r.hand.id === entry.handId);
  const hand = review?.hand;
  // Fetch only what is shown, and again only when the hand's revision changed (e.g. a card was shown).
  useEffect(() => { if (open && lazy && entry) onRequest?.(entry.handId); }, [open, lazy, entry?.handId, entry?.revision]);
  useEffect(() => { if (!open && lazy) onRelease?.(); }, [open, lazy]);
  const chips = (v: number) => chipLabel(v, entry?.bigBlind ?? hand?.bigBlind ?? 20, inBB);
  const name = (id: string) => hand?.players.find(p => p.id === id)?.nickname ?? '—';
  const positions = hand ? positionLabels(hand) : {};
  return <View pointerEvents="box-none" style={styles.layer}>
    {open && <View testID="web-review" style={[styles.panel, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
      <View style={styles.row}>
        {metal ? <MetalIconButton testID="review-older" icon="chevronLeft" label="이전 핸드" shape="round" size={36} disabled={!entry || index >= entries.length - 1} onPress={() => setSelected(entries[index + 1].handId)} />
          : <Pressable testID="review-older" accessibilityRole="button" accessibilityLabel="이전 핸드" disabled={!entry || index >= entries.length - 1} onPress={() => setSelected(entries[index + 1].handId)} style={[styles.button, (!entry || index >= entries.length - 1) && styles.off]}><Text style={styles.heading}>‹</Text></Pressable>}
        <Text testID="review-title" style={styles.title}>{entry ? `#${entry.number} · ${chips(entry.smallBlind)}/${chips(entry.bigBlind)}` : '—'}</Text>
        {metal ? <>
          <MetalIconButton testID="review-newer" icon="chevronRight" label="다음 핸드" shape="round" size={36} disabled={!entry || index === 0} onPress={() => setSelected(entries[index - 1].handId)} />
          <MetalIconButton icon="close" label="히스토리 닫기" shape="round" size={36} onPress={() => setOpen(false)} />
        </> : <>
        <Pressable testID="review-newer" accessibilityRole="button" accessibilityLabel="다음 핸드" disabled={!entry || index === 0} onPress={() => setSelected(entries[index - 1].handId)} style={[styles.button, (!entry || index === 0) && styles.off]}><Text style={styles.heading}>›</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="히스토리 닫기" onPress={() => setOpen(false)} style={styles.button}><Text style={styles.text}>✕</Text></Pressable>
        </>}
      </View>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        {/* FT-BUG-016: the latest revision could not be fetched → retry; an older cached copy stays visible below. */}
        {entry && failed === entry.handId && metal && <MetalIconButton testID="review-retry" icon="retry" label="다시 불러오기" shape="round" size={36} onPress={() => onRequest?.(entry.handId)} style={{ alignSelf: 'center' }} />}
        {entry && failed === entry.handId && !metal && <Pressable testID="review-retry" accessibilityRole="button" accessibilityLabel="다시 불러오기" onPress={() => onRequest?.(entry.handId)} style={[styles.button, { alignSelf: "center" }]}><Text style={styles.heading}>↻</Text></Pressable>}
        {entry && !review && failed !== entry.handId && <Text testID="review-loading" style={[styles.note, styles.center]}>…</Text>}
        {review && hand && <>
          <View style={styles.block}>{hand.players.map(p => { const start = startingStack(review, p.id), net = review.netChips?.[p.id], best = finalHandName(hand, p.id, playerId);
            return <View key={p.id} testID="review-player" style={styles.player}>
              <Text style={styles.position}>{positions[p.id] ?? ''}</Text>
              <View style={styles.grow}>
                <Text numberOfLines={1} style={[styles.text, p.folded && styles.dim]}>{p.nickname}{hand.payouts.some(w => w.playerId === p.id && w.amount > 0) ? ' ★' : ''}</Text>
                <Text style={styles.note}>{start === undefined ? '—' : chips(start)}{best ? ` · ${best}` : ''}</Text>
              </View>
              {revealSource(review, p, playerId) === 'voluntary' && <Text testID="review-show" style={styles.show}>SHOW</Text>}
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
    {metal ? <MetalIconButton testID="history-toggle" icon={open ? 'chevronRight' : 'chevronLeft'} shape="round" size={40} label={open ? '핸드 히스토리 접기' : '핸드 히스토리 열기'}
        accessibilityState={{ expanded: open }} onPress={() => setOpen(v => !v)} style={[styles.metalToggle, toggleStyle]} />
      : <Pressable testID="history-toggle" accessibilityRole="button" accessibilityLabel={open ? '핸드 히스토리 접기' : '핸드 히스토리 열기'} accessibilityState={{ expanded: open }} onPress={() => setOpen(v => !v)} style={[styles.toggle, toggleStyle]}><Text style={styles.heading}>{open ? '›' : '‹'}</Text></Pressable>}
  </View>;
}
const styles = StyleSheet.create({
  layer: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 30 },
  panel: { position: 'absolute', right: 0, top: 0, bottom: 0, width: '92%', maxWidth: 400, backgroundColor: '#0D171D', paddingHorizontal: 12, paddingRight: 44, gap: 10, borderLeftWidth: 1, borderLeftColor: '#456054' },
  metalToggle: { position: 'absolute', right: 0, top: '45%' },
  toggle: { position: 'absolute', right: 0, top: '45%', width: 36, minHeight: 56, backgroundColor: '#263F3C', borderTopLeftRadius: 12, borderBottomLeftRadius: 12, alignItems: 'center', justifyContent: 'center' },
  scroll: { flex: 1 }, content: { gap: 10, paddingBottom: 20 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  title: { color: '#FAF6E9', fontSize: 15, fontWeight: '800', flex: 1, textAlign: 'center' },
  text: { color: '#E8DBB9', fontSize: 12 }, note: { color: '#A8B6AD', fontSize: 11 }, dim: { opacity: .55 },
  heading: { color: '#E3C98A', fontSize: 16, fontWeight: '700' },
  button: { minHeight: 44, minWidth: 40, alignItems: 'center', justifyContent: 'center' }, off: { opacity: .3 },
  block: { backgroundColor: '#172A2D', padding: 10, borderRadius: 8, gap: 6 },
  player: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  position: { color: '#E3C98A', fontSize: 10, fontWeight: '700', width: 44 },
  grow: { flex: 1, minWidth: 0 }, cards: { flexDirection: 'row', gap: 3 },
  center: { textAlign: 'center' }, show: { color: '#E3C98A', fontSize: 9, fontWeight: '700' },
  net: { color: '#E8DBB9', fontSize: 12, fontWeight: '700', minWidth: 52, textAlign: 'right' }, gain: { color: '#E3C98A' },
});

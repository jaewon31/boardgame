import { outsideGame } from '../design/outsideGame';
import { font } from '../design/tokens';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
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
  open?: boolean; onOpenChange?: (open: boolean) => void; hideToggle?: boolean;
  toggleStyle?: StyleProp<ViewStyle>; room: LobbyRoom; playerId?: string | null; inBB?: boolean; details?: Record<string, HandReview>; onRequest?: (handId: string) => void;
  /** The panel closed: the client stops wanting a detail (no retry after reconnect). */
  onRelease?: () => void;
  /** Hand whose detail request failed or timed out (FT-BUG-016). */
  failed?: string | null }
// Toggle, previous/next, close and retry use the shared metal icon buttons (6-4-2; the only look since 6-5-1).
export function HandReviewButton({ room, playerId = null, inBB = false, details = {}, onRequest, onRelease, failed = null, toggleStyle, open: controlledOpen, onOpenChange, hideToggle }: Props) {
  const [localOpen, setLocalOpen] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const open = controlledOpen ?? localOpen;
  const setOpen = onOpenChange ?? setLocalOpen;
  const insets = useSafeAreaInsets();
  const lazy = !!room.handReviewIndex;
  const entries = (lazy ? room.handReviewIndex! : (room.handReviews ?? []).filter(r => r.hand.street === 'complete').map(r => ({ handId: r.hand.id, number: r.hand.number, revision: r.hand.revision, smallBlind: r.hand.smallBlind, bigBlind: r.hand.bigBlind })))
    .slice().sort((a, b) => b.number - a.number);
  const index = Math.max(0, entries.findIndex(e => e.handId === selected));
  const entry = entries[index];
  const review = !entry ? undefined : lazy ? details[entry.handId] : room.handReviews!.find(r => r.hand.id === entry.handId);
  const hand = review?.hand;
  const payouts = hand?.payouts.filter(p => p.amount > 0) ?? [];
  // Fetch only what is shown, and again only when the hand's revision changed (e.g. a card was shown).
  useEffect(() => { if (open && lazy && entry) onRequest?.(entry.handId); }, [open, lazy, entry?.handId, entry?.revision]);
  useEffect(() => { if (!open && lazy) onRelease?.(); }, [open, lazy]);
  const chips = (v: number) => chipLabel(v, entry?.bigBlind ?? hand?.bigBlind ?? 20, inBB);
  const name = (id: string) => hand?.players.find(p => p.id === id)?.nickname ?? '—';
  const positions = hand ? positionLabels(hand) : {};
  return <View pointerEvents="box-none" style={styles.layer}>
    {open && <View testID="web-review" style={[styles.panel, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
      <View style={styles.row}>
        <MetalIconButton matte="normal" testID="review-older" icon="chevronLeft" label="이전 핸드" shape="round" size={36} disabled={!entry || index >= entries.length - 1} onPress={() => setSelected(entries[index + 1].handId)} />
        <Text testID="review-title" style={styles.title}>{entry ? `#${entry.number} · ${chips(entry.smallBlind)}/${chips(entry.bigBlind)}` : '—'}</Text>
        <MetalIconButton matte="normal" testID="review-newer" icon="chevronRight" label="다음 핸드" shape="round" size={36} disabled={!entry || index === 0} onPress={() => setSelected(entries[index - 1].handId)} />
        <MetalIconButton matte="normal" icon="close" label="히스토리 닫기" shape="round" size={36} onPress={() => setOpen(false)} />
      </View>
      <ScrollView key={entry?.handId} style={styles.scroll} contentContainerStyle={styles.content}>
        {!entry && <Text testID="review-empty" style={styles.note}>완료된 핸드가 없어요.</Text>}
        {/* FT-BUG-016: the latest revision could not be fetched → retry; an older cached copy stays visible below. */}
        {entry && failed === entry.handId && <><Text accessibilityRole="alert" style={styles.note}>핸드 상세를 불러오지 못했어요.</Text><MetalIconButton matte="normal" testID="review-retry" icon="retry" label="다시 불러오기" shape="round" size={36} onPress={() => onRequest?.(entry.handId)} style={{ alignSelf: 'center' }} /></>}
        {entry && !review && failed !== entry.handId && <Text testID="review-loading" style={[styles.note, styles.center]}>핸드 불러오는 중…</Text>}
        {review && hand && <>
          {hand.board.length > 0 && <View style={styles.block}>
            <Text style={styles.heading}>커뮤니티 카드</Text>
            <View style={styles.cards}>{hand.board.map((card, i) => <CardFace key={i} card={card} width={30} />)}</View>
          </View>}
          <View style={styles.block}><Text style={styles.heading}>핸드 결과 · 칩 증감</Text>{hand.players.map(p => { const start = startingStack(review, p.id), net = review.netChips?.[p.id], best = finalHandName(hand, p.id, playerId);
            return <View key={p.id} testID="review-player" style={styles.player}>
              <Text style={styles.position}>{positions[p.id] ?? ''}</Text>
              <View style={styles.grow}>
                <Text numberOfLines={1} style={[styles.text, p.folded && styles.dim]}>{p.nickname}{hand.payouts.some(w => w.playerId === p.id && w.amount > 0) ? ' ★' : ''}</Text>
                <Text style={styles.note}>{start === undefined ? '—' : chips(start)}{best ? ` · ${best}` : ''}</Text>
              </View>
              {revealSource(review, p, playerId) === 'voluntary' && <Text testID="review-show" style={styles.show}>SHOW</Text>}
              <View style={styles.cards}>{reviewCards(p).map((card, i) => <CardFace key={i} card={card} back={!card} width={22} />)}</View>
              <Text style={[styles.net, net !== undefined && (net > 0 ? styles.gain : net < 0 ? styles.loss : undefined)]}>{net === undefined ? '—' : signed(net, chips)}</Text>
            </View>; })}</View>
          {reviewStreets(review).map(s => <View key={s.street} testID="review-street" style={styles.block}>
            <View style={styles.row}><Text style={styles.heading}>{STREET_NAME[s.street]}</Text><Text style={styles.note}>POT {chips(s.potStart)}</Text></View>
            {s.lines.map((line, i) => {
              const action = line.action;
              const amount = action ? actionAmount(action) : line.amount ?? 0;
              if (!line.blind && !action) return <Text key={i} testID="review-action" style={styles.text}>{line.text}</Text>;
              const label = action ? ACTION_NAME[action.kind] : line.blind?.toUpperCase();
              const tone = action?.kind === 'allIn' ? styles.allIn : action?.kind === 'fold' ? styles.loss : action?.kind === 'raise' || action?.kind === 'bet' ? styles.gold : undefined;
              return <View key={i} testID="review-action" style={styles.row}>
                <Text style={[styles.text, styles.grow]}>{name(line.playerId!)}</Text>
                <Text style={[styles.text, tone]}>{label}{action?.reason === 'timeout' ? ' ⏱' : action?.reason === 'leave' ? ' ↗' : ''}</Text>
                <Text style={[styles.text, styles.net]}>{amount ? chips(amount) : '—'}</Text>
              </View>;
            })}
          </View>)}
          <View testID="review-result" style={styles.block}>
            <Text style={styles.heading}>팟 · 지급 내역</Text>
            {reviewPots(hand).map((pot, i) => <Text key={i} style={styles.text}>{i === 0 ? '메인 팟' : `사이드 팟 ${i}`} {chips(pot.amount)} → {pot.winnerIds.map(name).join(', ')}</Text>)}
            {payouts.map(p => <Text key={p.playerId} style={[styles.text, styles.gain]}>{name(p.playerId)} +{chips(p.amount)} · {p.handName}</Text>)}
            {hand.refunds.map((r, i) => <Text key={i} style={styles.note}>{name(r.playerId)} ↩ {chips(r.amount)}</Text>)}
          </View>
        </>}
      </ScrollView>
    </View>}
    {!hideToggle && !open && <MetalIconButton matte="normal" testID="history-toggle" icon="chevronLeft" shape="round" size={40} label="핸드 히스토리 열기"
        accessibilityState={{ expanded: false }} onPress={() => setOpen(true)} style={[styles.toggle, toggleStyle]} />}
  </View>;
}
const styles = StyleSheet.create({
  layer: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 30 },
  panel: { position: 'absolute', right: 0, top: 0, bottom: 0, width: '92%', maxWidth: 400, backgroundColor: outsideGame.background, paddingHorizontal: 12, gap: 10, borderLeftWidth: 1, borderLeftColor: outsideGame.border },
  toggle: { position: 'absolute', right: 0, top: '45%' },
  scroll: { flex: 1 }, content: { gap: 10, paddingBottom: 20 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  title: { ...font('bold'), color: '#FAF6E9', fontSize: 15, flex: 1, textAlign: 'center' },
  text: { ...font('regular'), color: '#E8DBB9', fontSize: 12 }, note: { ...font('regular'), color: outsideGame.textMuted, fontSize: 11 }, dim: { opacity: .55 },
  heading: { ...font('bold'), color: '#E3C98A', fontSize: 16 },
  block: { backgroundColor: outsideGame.panel, padding: 10, borderRadius: 8, gap: 6 },
  player: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  position: { ...font('bold'), color: '#E3C98A', fontSize: 10, width: 44 },
  grow: { flex: 1, minWidth: 0 }, cards: { flexDirection: 'row', gap: 3 },
  center: { textAlign: 'center' }, show: { ...font('bold'), color: '#E3C98A', fontSize: 9 },
  net: { ...font('bold'), color: '#E8DBB9', fontSize: 12, minWidth: 52, textAlign: 'right' }, gain: { color: '#9BE38B' }, loss: { color: '#FF9C9C' }, allIn: { color: '#E0B8F3' }, gold: { color: '#E3C98A' },
});

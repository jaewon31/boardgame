import { outsideGame } from '../design/outsideGame';
import { font } from '../design/tokens';
import { BRAND_NAME } from '../brand';
import { byChipsDescending, chipSign, signedChips } from '../services/chipText';
import { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Share } from '../services/platformUI';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { exactNetChips, type LobbyRoom } from '@boardgame/shared';
import { ActionButton } from './ActionButton';
import { MetalIconButton, MetalLabelButton } from '../design/MetalIcon';
export function RoomRecords({ room, iconOnly = false, onReview }: { room: LobbyRoom; iconOnly?: boolean; onReview?: () => void }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const [error, setError] = useState('');
  const insets = useSafeAreaInsets();
  // R711-03: exact totals (a value beyond the safe integer range arrives as netChipsText).
  const rows = (room.todayResults?.players ?? []).map(p => ({ ...p, exact: exactNetChips(p) }))
    .sort((a, b) => byChipsDescending(a.exact, b.exact) || b.wins - a.wins || a.nickname.localeCompare(b.nickname));
  const pages = Math.max(1, Math.ceil(rows.length / 3));
  const current = Math.min(page, pages - 1);
  const hasHands = !!(room.handReviewIndex ?? room.handReviews)?.length;
  function openResults() {
    setPage(0);
    setOpen(true);
  }
  async function shareResults() {
    setError('');
    const title = `${BRAND_NAME} · 오늘의 게임 결과 (${room.todayResults?.date ?? ''}, 한국 시간)`;
    const lines = rows.map((p, i) => `${i + 1}. ${p.nickname} · ${signedChips(p.exact)}칩 · ${p.wins}/${p.hands}판 승리`);
    try {
      await Share.share({ message: [title, ...lines].join('\n') });
    } catch {
      setError('공유 창을 열지 못했어요. 다시 시도해 주세요.');
    }
  }
  return <>
    {iconOnly
      ? <MetalIconButton matte="normal" testID="records-toggle" icon="rank" label="오늘 결과" size={36} onPress={openResults} />
      : <MetalLabelButton matte="normal" testID="records-toggle" icon="rank" title="오늘 결과" height={34} compact onPress={openResults} />}
    <Modal visible={open} transparent animationType="none" onRequestClose={() => setOpen(false)}>
      <View testID="web-modal-overlay" style={[styles.overlay, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8 }]}>
        <View testID="web-modal-panel" accessibilityViewIsModal style={styles.panel}>
          <View style={styles.row}>
            <Text accessibilityRole="header" style={styles.title}>오늘의 게임 결과</Text>
            <MetalIconButton matte="normal" icon="close" label="닫기" shape="round" size={36} onPress={() => setOpen(false)} />
          </View>
          <ScrollView testID="modal-scroll-body" style={styles.body} contentContainerStyle={styles.entries}>
            <Text style={styles.note}>{room.todayResults?.date ?? ''} · 한국 시간 · 이 방의 완료 핸드</Text>
            {rows.length ? rows.slice(current * 3, current * 3 + 3).map((p, i) =>
              <View key={p.playerId} style={styles.entry}>
                <Text numberOfLines={1} style={styles.name}>{current * 3 + i + 1}. {p.nickname}</Text>
                <View style={styles.row}>
                  <Text style={[styles.net, chipSign(p.exact) > 0 && styles.gain, chipSign(p.exact) < 0 && styles.loss]}>{signedChips(p.exact)}칩</Text>
                  <Text style={styles.note}>{p.hands}판 · {p.wins}승</Text>
                </View>
              </View>
            ) : <Text style={styles.empty}>첫 판이 끝나면 기록이 쌓여요.</Text>}
            <Text style={styles.note}>공동 승리 포함 · 칩 초기화는 수익에 포함하지 않아요.</Text>
          </ScrollView>
          {pages > 1 && <View style={styles.row}>
            <View style={styles.grow}><ActionButton matte="secondary" compact secondary title="이전" disabled={current === 0} onPress={() => setPage(current - 1)} /></View>
            <Text style={styles.note}>{current + 1}/{pages}</Text>
            <View style={styles.grow}><ActionButton matte="secondary" compact secondary title="다음" disabled={current + 1 >= pages} onPress={() => setPage(current + 1)} /></View>
          </View>}
          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          <View style={styles.row}>
            {onReview && <View style={styles.grow}><ActionButton matte="secondary" secondary compact title="핸드 복기" disabled={!hasHands}
              onPress={() => { setOpen(false); onReview(); }} /></View>}
            <View style={styles.grow}><ActionButton matte="primary" compact title="결과 공유" disabled={!rows.length} onPress={shareResults} /></View>
          </View>
        </View>
      </View>
    </Modal>
  </>;
}
const styles = StyleSheet.create({
  net: { ...font('bold'), color: outsideGame.text, fontSize: 14, fontVariant: ['tabular-nums'] },
  gain: { color: '#9BE38B' }, loss: { color: '#FF9C9C' },
  body: { flexGrow: 0, flexShrink: 1 }, entries: { gap: 8 },
  overlay: { flex: 1, backgroundColor: '#000B', paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  panel: { width: '100%', maxWidth: 480, maxHeight: '100%', backgroundColor: outsideGame.panel, borderRadius: 16, padding: 12, gap: 8 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'space-between' },
  grow: { flex: 1 },
  title: { ...font('bold'), color: '#FAF6E9', fontSize: 17 },
  note: { ...font('regular'), color: outsideGame.textMuted, fontSize: 11 },
  entry: { backgroundColor: outsideGame.input, borderRadius: 8, padding: 8, gap: 3 },
  name: { ...font('semibold'), color: '#FAF6E9', fontSize: 14 },
  empty: { color: outsideGame.textMuted, paddingVertical: 20, textAlign: 'center' },
  error: { ...font('regular'), color: '#FFC09E', fontSize: 12 },
});

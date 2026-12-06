import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { font } from '../design/tokens';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { outsideGame } from '../design/outsideGame';
import { TableButton } from '../design/TableButton';

export function LeaveRoomDialog({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: () => void }) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion(); // 6-5-6 (R656-12): Reduce Motion opens without the fade
  return <Modal visible transparent animationType={reduced ? 'none' : 'fade'} onRequestClose={onCancel}>
    <View testID="web-modal-overlay" style={[styles.overlay, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
      <View testID="web-modal-panel" accessibilityViewIsModal accessibilityLabel="방에서 나갈까요?" style={styles.panel}>
        <Text accessibilityRole="header" style={styles.title}>방에서 나갈까요?</Text>
        <ScrollView testID="modal-scroll-body" style={styles.body}>
          <Text style={styles.text}>참여 상태가 정리됩니다. 방장이 나가면 다른 참여자에게 위임되고, 마지막 참여자가 나가면 방이 닫힙니다. 진행 중인 패는 폴드됩니다.</Text>
        </ScrollView>
        <View style={styles.actions}>
          <View style={styles.action}><TableButton matte="secondary" title="취소" onPress={onCancel} /></View>
          <View style={styles.action}><TableButton matte="danger" role="danger" title="방 나가기" onPress={onConfirm} /></View>
        </View>
      </View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16, backgroundColor: '#000B' },
  panel: { width: '100%', maxWidth: 480, maxHeight: '100%', padding: 16, gap: 12, borderRadius: 16, backgroundColor: outsideGame.panel },
  title: { ...font('bold'), fontSize: 18, color: outsideGame.text },
  body: { flexGrow: 0, flexShrink: 1 },
  text: { ...font('regular'), fontSize: 14, lineHeight: 21, color: outsideGame.text },
  actions: { flexDirection: 'row', gap: 8 },
  action: { flex: 1 },
});

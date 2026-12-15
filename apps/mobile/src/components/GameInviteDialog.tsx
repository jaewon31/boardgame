// 9-1 received game invite: who invited, accept / decline. Same modal as LeaveRoomDialog (no new sound or motion
// beyond the existing fade). It appears only outside a room: anyone in a room is "playing" and cannot be invited,
// and an invite is withdrawn when its recipient enters a room, so it never covers game actions or seat approvals.
import { useEffect } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { usePresenceContext } from '../hooks/usePresence';
import { font } from '../design/tokens';
import { outsideGame } from '../design/outsideGame';
import { TableButton } from '../design/TableButton';

export function GameInviteDialog({ hidden }: { hidden?: boolean }) {
  const presence = usePresenceContext();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const invite = presence.invites.find(i => i.until > Date.now());
  // The card leaves when its lifetime ends (server lifetime, local clock offset removed); the server refuses it anyway.
  useEffect(() => {
    const due = presence.invites.filter(i => i.until <= Date.now());
    due.forEach(i => presence.forget(i.id));
    if (!invite) return;
    const timer = setTimeout(() => presence.forget(invite.id), Math.max(0, invite.until - Date.now()));
    return () => clearTimeout(timer);
  }, [invite?.id, presence.invites.length]);
  if (!invite || hidden) return null;
  // R5 (R4-01): waiting exactly while the connection waits for this answer (it ends with the answer, the card, or the
  // server's list showing the answer was not processed).
  const busy = presence.answering.includes(invite.id);
  const answer = (accept: boolean) => { if (!busy) presence.respond(invite.id, accept); };
  return <Modal visible transparent animationType={reduced ? 'none' : 'fade'} onRequestClose={() => answer(false)}>
    <View testID="web-modal-overlay" style={[styles.overlay, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
      <View testID="game-invite-dialog" accessibilityViewIsModal accessibilityLabel={`${invite.fromNickname}님의 게임 초대`} style={styles.panel}>
        <Text accessibilityRole="header" numberOfLines={2} style={styles.title}>{invite.fromNickname}</Text>
        <Text style={styles.text}>게임에 초대했어요.</Text>
        <View style={styles.actions}>
          <View style={styles.action}><TableButton matte="secondary" title="거절" disabled={busy} onPress={() => answer(false)} /></View>
          <View style={styles.action}><TableButton matte="primary" role="primary" title="수락" disabled={busy} onPress={() => answer(true)} /></View>
        </View>
      </View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16, backgroundColor: '#000B' },
  panel: { width: '100%', maxWidth: 360, padding: 16, gap: 10, borderRadius: 16, backgroundColor: outsideGame.panel },
  title: { ...font('bold'), fontSize: 18, color: outsideGame.text },
  text: { ...font('regular'), fontSize: 14, lineHeight: 21, color: outsideGame.textMuted },
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  action: { flex: 1 },
});

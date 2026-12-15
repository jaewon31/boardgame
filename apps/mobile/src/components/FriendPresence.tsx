// 9-1 friend status (dot + short label: never colour alone) and the direct game invite list of the room menu.
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { FriendStatus } from '@boardgame/shared';
import { outsideGame } from '../design/outsideGame';
import { colors, font } from '../design/tokens';
import { useFriends } from '../hooks/useFriends';
import { usePresenceContext } from '../hooks/usePresence';
import type { SentInvite } from '../services/presenceClient';
import { ActionButton } from './ActionButton';

export const STATUS_LABEL: Record<FriendStatus, string> = { online: '온라인', playing: '게임 중', offline: '오프라인' };
const STATUS_COLOR: Record<FriendStatus, string> = { online: colors.success, playing: outsideGame.primary, offline: '#6E6B66' };
const ORDER: Record<FriendStatus, number> = { online: 0, playing: 1, offline: 2 };

export function FriendStatusBadge({ status, testID }: { status: FriendStatus; testID?: string }) {
  return <View testID={testID} style={styles.badge} accessibilityLabel={STATUS_LABEL[status]}>
    <View style={[styles.dot, { backgroundColor: STATUS_COLOR[status] }]} />
    <Text style={[styles.badgeText, status === 'offline' && styles.offlineText]}>{STATUS_LABEL[status]}</Text>
  </View>;
}

/** What the sender sees after an attempt (short; the button itself shows "보냄" while the invite is open). */
export const SENT_TEXT: Partial<Record<SentInvite['status'], string>> = {
  accepted: '수락했어요', declined: '거절했어요', expired: '응답이 없었어요', cancelled: '초대가 취소됐어요',
  not_friend: '친구만 초대할 수 있어요', offline: '오프라인이에요', busy: '이미 게임 중이에요', not_in_room: '방에 있을 때 초대할 수 있어요',
  limited: '잠시 후 다시 초대해 주세요', unavailable: '지금은 초대할 수 없어요',
};

/** Accepted friends with their status, inside the existing invite section of the room menu. */
export function FriendInviteList({ connected }: { connected: boolean }) {
  const presence = usePresenceContext();
  const friends = useFriends(presence.accountId);
  const [, tick] = useState(0);
  const rows = friends.rows.filter(r => r.status === 'accepted')
    .map(r => ({ id: r.other_id, name: r.display_name, status: presence.statuses[r.other_id] ?? 'offline' as FriendStatus }))
    .sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.name.localeCompare(b.name, 'ko'));
  const ids = rows.map(r => r.id).sort().join(',');
  // The server reads the friend list itself; this only asks it to read again when this device saw the list change.
  useEffect(() => { if (ids) presence.sync(); }, [ids, friends.rows]);
  // "보냄" turns back into "초대" when the invite's lifetime ends (one timer for the earliest open invite).
  const next = Math.min(...Object.values(presence.sent).map(s => s.status === 'sent' && s.until ? s.until : Infinity));
  useEffect(() => {
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(() => tick(n => n + 1), Math.max(0, next - Date.now()) + 50);
    return () => clearTimeout(timer);
  }, [next]);
  if (!presence.connected) return null;
  if (friends.loading && rows.length === 0) return null;
  if (rows.length === 0) return <Text style={styles.empty}>초대할 친구가 없어요.</Text>;
  return <View testID="friend-invite-list" style={styles.list}>
    {rows.map(row => {
      const sent = presence.sent[row.id];
      const open = sent?.status === 'sending' || (sent?.status === 'sent' && (sent.until ?? 0) > Date.now());
      // An unanswered invite ends on its own lifetime (the server ends it too; it only reports it at its next check).
      const note = sent && !open ? sent.status === 'sent' ? SENT_TEXT.expired : SENT_TEXT[sent.status] : undefined;
      return <View key={row.id} testID="friend-invite-row" style={styles.row}>
        <View style={styles.who}>
          <Text numberOfLines={1} style={styles.name}>{row.name}</Text>
          <FriendStatusBadge status={row.status} />
          {note && <Text accessibilityLiveRegion="polite" style={styles.note}>{note}</Text>}
        </View>
        <ActionButton matte="normal" compact title={open ? '보냄' : '초대'} busy={sent?.status === 'sending'}
          accessibilityLabel={`${row.name} 게임 초대${open ? ' 보냄' : ''}`}
          disabled={!connected || open || row.status !== 'online'} onPress={() => { presence.invite(row.id); }} />
      </View>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  badgeText: { ...font('regular'), fontSize: 12, color: outsideGame.textMuted },
  offlineText: { color: '#8E8A82' },
  list: { gap: 6, marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, backgroundColor: outsideGame.panel },
  who: { flex: 1, minWidth: 0, gap: 2 },
  name: { ...font('bold'), fontSize: 14, color: outsideGame.text },
  note: { ...font('regular'), fontSize: 11, color: outsideGame.textMuted },
  empty: { ...font('regular'), fontSize: 12, color: outsideGame.textMuted, marginTop: 4 },
});

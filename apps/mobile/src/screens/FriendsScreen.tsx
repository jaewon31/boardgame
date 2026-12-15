import { useEffect, useState } from 'react';
import { usePresenceContext } from '../hooks/usePresence';
import { FriendStatusBadge } from '../components/FriendPresence';
import { font } from '../design/tokens';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { outsideGame } from '../design/outsideGame';
import { BRAND_NAME } from '../brand';
import { Alert, shareFriendCode } from '../services/platformUI';
import type { Profile } from '../hooks/useAccount';
import { useFriends } from '../hooks/useFriends';
import { normalizeFriendCode } from '../services/friendTypes';
import { ActionButton } from '../components/ActionButton';
import { AnimalAvatar } from '../components/AnimalAvatar';
import { animalFor } from '../services/playerPanel';
import { MetalLabelButton } from '../design/MetalIcon';
import { FriendComparisonScreen } from './FriendComparisonScreen';
import { FriendStatsScreen } from './FriendStatsScreen';
import { withUiClick } from '../services/uiSound';

const tabs = [['friends', '친구'], ['incoming', '받은 요청'], ['outgoing', '보낸 요청']] as const;
type Tab = typeof tabs[number][0];
const batch = 16;

export function FriendsScreen({ profile, onClose }: { profile: Profile; onClose: () => void }) {
  const state = useFriends(profile.id);
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>('friends');
  const [adding, setAdding] = useState(false);
  const [code, setCode] = useState('');
  const [limit, setLimit] = useState(batch);
  const [menu, setMenu] = useState<string | null>(null);
  const [shareError, setShareError] = useState('');
  const [submittedCode, setSubmittedCode] = useState<string | null>(null);
  const [comparing, setComparing] = useState(false);
  const [selected, setSelected] = useState<{ id: string; name: string } | null>(null);
  const groups = {
    friends: state.rows.filter(r => r.status === 'accepted'),
    incoming: state.rows.filter(r => r.status === 'pending' && r.incoming),
    outgoing: state.rows.filter(r => r.status === 'pending' && !r.incoming),
  };
  const rows = groups[tab];
  // 9-1: statuses come from the server (accepted friends only); after this list changes, ask it to read the list again.
  const presence = usePresenceContext();
  const friendIds = groups.friends.map(r => r.other_id).sort().join(',');
  // R1: also after each list refresh while this screen is open (the server reads again at most every 3 s per login).
  useEffect(() => { presence.sync(); }, [friendIds, state.rows]);
  const normalized = normalizeFriendCode(code);
  const valid = /^[A-F0-9]{12}$/.test(normalized);
  const self = { id: profile.id, name: profile.display_name };
  const feedback = submittedCode === normalized ? state.message : '';
  const invalid = normalized.length > 0 && !valid;
  const inputMessage = invalid ? '영문 A–F와 숫자로 된 코드 12자리를 입력해 주세요.' : feedback;

  function remove(id: string, name: string) {
    const outgoing = tab === 'outgoing';
    setMenu(null);
    Alert.alert(outgoing ? '요청을 취소할까요?' : '친구를 삭제할까요?', name, [
      { text: '유지', style: 'cancel' },
      { text: outgoing ? '취소하기' : '삭제', style: 'destructive', onPress: () => void state.remove(id) },
    ]);
  }

  async function share() {
    setShareError('');
    try {
      await shareFriendCode(`${BRAND_NAME}에서 친구가 되어 주세요.\n내 친구 코드: ${profile.friend_code}`);
    } catch {
      setShareError('공유 창을 열지 못했어요.');
    }
  }

  function requestFriend() {
    if (!state.busy && valid) {
      setSubmittedCode(normalized);
      void state.request(normalized);
    }
  }

  if (comparing) return <FriendComparisonScreen selfId={self.id}
    people={[self, ...groups.friends.map(r => ({ id: r.other_id, name: r.display_name }))]} onClose={() => setComparing(false)} />;
  if (selected) return <FriendStatsScreen friendId={selected.id} name={selected.name}
    firstName={self.name} firstAccountId={self.id} secondAccountId={selected.id} onClose={() => setSelected(null)} />;

  return <KeyboardAvoidingView enabled={Platform.OS !== 'web'} testID="web-page" style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
    <View style={[styles.content, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8 }]}>
      <View style={styles.row}>
        <MetalLabelButton matte="normal" icon="chevronLeft" title="뒤로" height={44} compact onPress={() => adding ? setAdding(false) : onClose()} />
        <Text accessibilityRole="header" style={styles.title}>{adding ? '친구 추가' : '내 친구'}</Text>
        {adding ? <View style={styles.headerSpacer} /> : <MetalLabelButton matte="normal" icon="friends" title="＋ 추가" height={44} compact
          disabled={state.busy} onPress={() => { setSubmittedCode(null); setAdding(true); }} />}
      </View>
      <View style={styles.myCode}>
        <View><Text style={styles.note}>내 친구 코드</Text><Text selectable style={styles.code}>{profile.friend_code}</Text></View>
        <ActionButton matte="secondary" compact secondary title="공유" onPress={() => void share()} />
      </View>
      {!!shareError && <Text accessibilityRole="alert" style={styles.message}>{shareError}</Text>}
      {adding ? <ScrollView keyboardShouldPersistTaps="handled" style={styles.list} contentContainerStyle={styles.listContent}>
        <View style={styles.add}>
          <Text style={styles.label}>친구 코드</Text>
          <TextInput accessibilityLabel="친구 코드" aria-describedby={inputMessage ? 'friend-code-feedback' : undefined}
            placeholder="12자리 친구 코드" placeholderTextColor={outsideGame.disabledText} value={code}
            onChangeText={value => { setSubmittedCode(null); setCode(Platform.OS === 'web' ? value : normalizeFriendCode(value).replace(/[^A-F0-9]/g, '')); }}
            autoCapitalize="characters" autoCorrect={false} maxLength={12} returnKeyType="send" onSubmitEditing={requestFriend}
            editable={!state.busy} style={styles.input} />
          {!!inputMessage && <Text nativeID="friend-code-feedback" accessibilityRole={invalid ? 'alert' : 'status'}
            accessibilityLiveRegion="polite" style={styles.message}>{inputMessage}</Text>}
          <ActionButton matte="primary" title="친구 요청 보내기" disabled={!valid} busy={state.busy} onPress={requestFriend} />
        </View>
      </ScrollView> : <>
        {tab === 'friends' && <ActionButton matte="primary" compact title="상대 전적 비교" onPress={() => setComparing(true)} />}
        <View accessibilityRole="tablist" style={styles.tabs}>
          {tabs.map(([id, label]) => <Pressable android_disableSound key={id} accessibilityRole="tab" accessibilityState={{ selected: tab === id }}
            onPress={withUiClick(() => { setTab(id); setLimit(batch); setMenu(null); })} style={[styles.tab, tab === id && styles.selected]}>
            <Text style={styles.note}>{label} {groups[id].length}</Text>
          </Pressable>)}
        </View>
        {!!state.message && <Text accessibilityLiveRegion="polite" style={styles.message}>{state.message}</Text>}
        <ScrollView key={tab} testID="friends-list" style={styles.list} contentContainerStyle={styles.listContent}
          onScroll={({ nativeEvent: e }) => {
            if (limit < rows.length && e.contentSize.height - e.layoutMeasurement.height - e.contentOffset.y < 160) {
              setLimit(Math.min(rows.length, limit + batch));
            }
          }} scrollEventThrottle={100}>
          {state.loading ? <ActivityIndicator color="#DFC98D" /> : !rows.length
            ? <Text style={styles.empty}>{tab === 'friends' ? '아직 친구가 없어요. 위의 추가 버튼으로 친구를 초대해 보세요.'
              : tab === 'incoming' ? '받은 요청이 없어요.' : '보낸 요청이 없어요.'}</Text>
            : rows.slice(0, limit).map(row => <View key={row.id} style={styles.friend}>
              <View style={styles.friendRow}>
                <AnimalAvatar kind={animalFor(row.other_id)} size={36} />
                <View style={styles.identity}>
                  <Text numberOfLines={2} style={styles.name}>{row.display_name}</Text>
                  {tab !== 'friends' && <Text style={styles.note}>{tab === 'incoming' ? '수락 대기' : '상대 응답 대기'}</Text>}
                  {tab === 'friends' && presence.connected && <FriendStatusBadge testID="friend-status" status={presence.statuses[row.other_id] ?? 'offline'} />}
                </View>
                {tab === 'friends' ? <>
                  <ActionButton matte="normal" compact title="전적" onPress={() => setSelected({ id: row.other_id, name: row.display_name })} />
                  <Pressable android_disableSound accessibilityRole="button" accessibilityLabel={`${row.display_name} 더보기`}
                    accessibilityState={{ expanded: menu === row.id }} onPress={withUiClick(() => setMenu(menu === row.id ? null : row.id))}
                    style={styles.more}><Text style={styles.moreText}>⋯</Text></Pressable>
                </> : tab === 'incoming' ? <>
                  <ActionButton matte="normal" compact title="수락" disabled={state.busy} onPress={() => void state.respond(row.id, true)} />
                  <ActionButton matte="danger" compact danger title="거절" disabled={state.busy} onPress={() => void state.respond(row.id, false)} />
                </> : <ActionButton matte="danger" compact danger title="취소" disabled={state.busy} onPress={() => remove(row.id, row.display_name)} />}
              </View>
              {tab === 'friends' && menu === row.id && <ActionButton matte="danger" compact danger title="친구 삭제"
                disabled={state.busy} onPress={() => remove(row.id, row.display_name)} />}
            </View>)}
        </ScrollView>
        <ActionButton matte="secondary" compact secondary title="새로고침" disabled={state.busy || state.loading} onPress={() => void state.refresh()} />
      </>}
    </View>
  </KeyboardAvoidingView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: outsideGame.background },
  content: { flex: 1, minHeight: 0, paddingHorizontal: 12, width: '100%', maxWidth: 600, alignSelf: 'center', gap: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  title: { ...font('bold'), fontSize: 21, color: outsideGame.text },
  headerSpacer: { width: 52 },
  label: { ...font('bold'), fontSize: 14, color: outsideGame.text },
  note: { ...font('regular'), fontSize: 12, color: outsideGame.text, lineHeight: 18 },
  myCode: { backgroundColor: outsideGame.panel, padding: 12, borderRadius: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  code: { ...font('bold'), fontSize: 17, letterSpacing: 1, color: '#DFC98D' },
  tabs: { flexDirection: 'row', gap: 6 },
  tab: { flex: 1, minHeight: 44, justifyContent: 'center', alignItems: 'center', backgroundColor: outsideGame.input, borderRadius: 8, borderWidth: 1, borderColor: outsideGame.border },
  selected: { backgroundColor: outsideGame.panel, borderColor: '#C4B28C' },
  list: { flex: 1, minHeight: 0 },
  listContent: { gap: 8, paddingBottom: 4 },
  friend: { backgroundColor: outsideGame.panel, borderRadius: 8, padding: 8, gap: 8 },
  friendRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 },
  identity: { flex: 1, minWidth: 0 },
  name: { ...font('bold'), color: outsideGame.text, fontSize: 14 },
  more: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: '#303439', borderRadius: 7 },
  moreText: { ...font('regular'), color: outsideGame.text, fontSize: 21 },
  empty: { ...font('regular'), backgroundColor: outsideGame.panel, borderRadius: 8, padding: 14, color: outsideGame.text, fontSize: 13, lineHeight: 21 },
  add: { backgroundColor: outsideGame.panel, padding: 12, borderRadius: 8, gap: 8 },
  input: { ...font('regular'), minHeight: 50, color: outsideGame.text, fontSize: 17, letterSpacing: 1.5, backgroundColor: outsideGame.input, borderColor: outsideGame.border, borderWidth: 1, borderRadius: 8, padding: 12 },
  message: { ...font('regular'), fontSize: 12, lineHeight: 18, color: '#E7D4A8' },
});

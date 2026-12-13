import { useState } from 'react';
import { font } from '../design/tokens';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { outsideGame } from '../design/outsideGame';
import { ActionButton } from '../components/ActionButton';
import { AnimalAvatar } from '../components/AnimalAvatar';
import { animalFor } from '../services/playerPanel';
import { FriendStatsScreen } from './FriendStatsScreen';
import { withUiClick } from '../services/uiSound';

type Slot = 0 | 1;

export function FriendComparisonScreen({ people, selfId, onClose }: { people: { id: string; name: string }[]; selfId: string; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [ids, setIds] = useState<[string, string | null]>([selfId, null]);
  const [slot, setSlot] = useState<Slot>(1);
  const [showResult, setShowResult] = useState(false);
  const left = people.find(p => p.id === ids[0]);
  const right = people.find(p => p.id === ids[1]);
  const otherId = ids[slot === 0 ? 1 : 0];

  function choose(id: string) {
    if (id === otherId) return;
    setIds(slot === 0 ? [id, ids[1]] : [ids[0], id]);
    if (slot === 0 && !ids[1]) setSlot(1);
  }

  function change(target: Slot) {
    setSlot(target);
    setShowResult(false);
  }

  if (showResult && left && right) {
    const reversed = right.id === selfId;
    return <FriendStatsScreen key={JSON.stringify(ids)}
      friendId={reversed ? left.id : right.id} firstId={left.id !== selfId && !reversed ? left.id : undefined}
      firstName={left.name} name={right.name} firstAccountId={left.id} secondAccountId={right.id} reverse={reversed}
      onClose={() => setShowResult(false)} onChangeTarget={change} />;
  }

  return <ScrollView testID="web-stats" contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }]}>
    <View style={styles.header}>
      <ActionButton matte="secondary" compact secondary title="‹ 친구 목록" onPress={onClose} />
      <Text accessibilityRole="header" style={styles.title}>상대 전적 비교</Text>
    </View>
    <View style={styles.slots}>
      {([left, right] as const).map((person, i) => <Pressable android_disableSound key={i} accessibilityRole="button"
        accessibilityLabel={i === 0 ? '첫 번째 대상 선택' : '두 번째 대상 선택'} accessibilityState={{ selected: i === slot }}
        onPress={withUiClick(() => setSlot(i === 0 ? 0 : 1))} style={[styles.slot, i === slot && styles.selected]}>
        <Text style={styles.note}>{i === 0 ? '첫 번째 대상' : '두 번째 대상'}</Text>
        <Text numberOfLines={2} style={styles.name}>{person ? `${person.name}${person.id === selfId ? ' (나)' : ''}` : '선택하세요'}</Text>
      </Pressable>)}
    </View>
    <ActionButton matte="primary" title="전적 비교하기" disabled={!left || !right} onPress={() => setShowResult(true)} />
    <Text style={styles.note}>친구 두 명을 비교하려면 두 사람도 서로 친구여야 해요.</Text>
    <Text accessibilityRole="header" style={styles.label}>{slot === 0 ? '첫 번째 대상' : '두 번째 대상'} 고르기</Text>
    {people.length < 2 && <Text style={styles.note}>수락된 친구가 아직 없어요.</Text>}
    {people.map(p => <Pressable android_disableSound key={p.id} accessibilityRole="button"
      accessibilityState={{ selected: p.id === ids[slot], disabled: p.id === otherId }}
      disabled={p.id === otherId} onPress={withUiClick(() => choose(p.id))}
      style={[styles.person, p.id === ids[slot] && styles.selected, p.id === otherId && styles.unavailable]}>
      <AnimalAvatar kind={animalFor(p.id)} size={32} />
      <Text style={styles.personName}>{p.name}{p.id === selfId ? ' (나)' : ''}</Text>
      {p.id === otherId && <Text style={styles.note}>다른 대상에 선택됨</Text>}
    </Pressable>)}
  </ScrollView>;
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 12, gap: 8, backgroundColor: outsideGame.background, flexGrow: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { ...font('bold'), fontSize: 19, color: outsideGame.text },
  note: { ...font('regular'), fontSize: 12, lineHeight: 18, color: outsideGame.text },
  label: { ...font('bold'), fontSize: 15, color: outsideGame.text },
  slots: { flexDirection: 'row', gap: 8 },
  slot: { flex: 1, minWidth: 0, minHeight: 64, padding: 10, gap: 4, borderRadius: 8, backgroundColor: outsideGame.panel, borderWidth: 1, borderColor: outsideGame.border },
  selected: { borderColor: '#C4B28C' },
  name: { ...font('bold'), fontSize: 14, color: outsideGame.text },
  person: { minHeight: 48, padding: 8, gap: 8, flexDirection: 'row', alignItems: 'center', borderRadius: 8, backgroundColor: outsideGame.panel, borderWidth: 1, borderColor: outsideGame.border },
  personName: { ...font('regular'), flex: 1, minWidth: 0, fontSize: 14, color: outsideGame.text },
  unavailable: { backgroundColor: outsideGame.input },
});

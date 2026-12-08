import { useEffect, useRef, useState } from 'react';
import { font } from '../design/tokens';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { outsideGame } from '../design/outsideGame';
import { authClient } from '../services/authClient';
import { getServerUrl } from '../services/serverUrl';
import { ActionButton } from '../components/ActionButton';
import { AnimalAvatar } from '../components/AnimalAvatar';
import { animalFor } from '../services/playerPanel';
import { chipSign, signedChips } from '../services/chipText';
import { exactNetChips } from '@boardgame/shared';

/** R711-03: netChips within the safe integer range, else the exact netChipsText (older servers: netChips only). */
type RecordLine = { wins: number; netChips?: number; netChipsText?: string };
interface Stats { hands: number; mine: RecordLine; friend: RecordLine }
interface Props {
  friendId: string;
  name: string;
  firstId?: string;
  firstName?: string;
  firstAccountId: string;
  secondAccountId: string;
  reverse?: boolean;
  onClose: () => void;
  onChangeTarget?: (index: 0 | 1) => void;
}

function Metric({ title, values, ratios, amounts }: {
  title: string; values: [string, string]; ratios?: [number, number]; amounts?: [number, number];
}) {
  return <View style={styles.metric}>
    <Text accessibilityRole="header" style={styles.label}>{title}</Text>
    <View style={styles.columns}>{values.map((value, i) => {
      const ratio = ratios?.[i];
      const amount = amounts?.[i] ?? 0;
      return <View key={i} style={styles.cell}>
        <Text style={[styles.value, amount > 0 && styles.gain, amount < 0 && styles.loss]}>{value}</Text>
        {ratio !== undefined && <View style={styles.track}><View style={[styles.fill,
          i === 1 && styles.secondFill, { width: `${Math.min(1, Math.max(0, ratio)) * 100}%` }]} /></View>}
      </View>;
    })}</View>
  </View>;
}

export function FriendStatsScreen({ friendId, name, firstId, firstName = '나', firstAccountId, secondAccountId, reverse, onClose, onChangeTarget }: Props) {
  const insets = useSafeAreaInsets();
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const fetching = useRef(true);
  function refresh() {
    if (fetching.current) return;
    fetching.current = true;
    setLoading(true);
    setReload(value => value + 1);
  }
  useEffect(() => {
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 8000);
    let active = true;
    fetching.current = true;
    setLoading(true);
    setError('');
    setStats(null);
    void (async () => {
      try {
        const session = await authClient?.auth.getSession();
        if (!session?.data.session) throw Error('로그인이 필요해요.');
        const base = getServerUrl().replace(/^ws/, 'http').replace(/\/lobby\/?$/, '');
        const response = await fetch(base + '/friends/' + (firstId ? encodeURIComponent(firstId) + '/' : '') + encodeURIComponent(friendId) + '/stats', {
          headers: { Authorization: 'Bearer ' + session.data.session.access_token }, signal: abort.signal,
        });
        if (!response.ok) throw Error(response.status === 403
          ? '선택한 두 사람과 나 사이의 모든 친구 관계가 수락 상태인지 확인해 주세요.'
          : response.status === 401 ? '다시 로그인해 주세요.' : '전적을 불러오지 못했어요. 게임 서버 연결을 확인해 주세요.');
        const data = await response.json();
        if (active) setStats(data);
      } catch (e) {
        if (active) setError(e instanceof Error && e.name !== 'AbortError' ? e.message : '응답이 늦어지고 있어요. 다시 시도해 주세요.');
      } finally {
        clearTimeout(timeout);
        if (active) {
          fetching.current = false;
          setLoading(false);
        }
      }
    })();
    return () => { active = false; abort.abort(); clearTimeout(timeout); };
  }, [friendId, firstId, reload]);
  const first = reverse ? stats?.friend : stats?.mine;
  const second = reverse ? stats?.mine : stats?.friend;
  const hands = stats?.hands ?? 0;
  const ratios: [number, number] = hands && first && second ? [first.wins / hands, second.wins / hands] : [0, 0];

  return <ScrollView testID="web-stats" contentContainerStyle={[styles.screen, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }]}>
    <View style={styles.header}>
      <ActionButton matte="secondary" compact secondary title={onChangeTarget ? '‹ 대상 선택' : '‹ 친구 목록'} onPress={onClose} />
      <Text accessibilityRole="header" style={styles.title}>함께한 기록</Text>
    </View>
    <View style={styles.columns}>
      {[firstName, name].map((person, index) => <View key={index} style={styles.person}>
        <AnimalAvatar kind={animalFor(index === 0 ? firstAccountId : secondAccountId)} size={36} />
        <Text numberOfLines={2} style={styles.name}>{person}</Text>
        {onChangeTarget && <ActionButton matte="secondary" compact secondary
          title={index === 0 ? '첫 대상 변경' : '둘째 대상 변경'} onPress={() => onChangeTarget(index === 0 ? 0 : 1)} />}
      </View>)}
    </View>
    {loading ? <View style={styles.metric}><ActivityIndicator color="#DFC98D" /><Text style={styles.note}>전적을 불러오는 중이에요.</Text></View>
      : error ? <View style={styles.metric}>
        <Text accessibilityRole="alert" style={styles.note}>{error}</Text>
        <ActionButton matte="normal" title="다시 시도" onPress={refresh} />
      </View> : stats && <>
        <View style={styles.summary}>
          <Text style={styles.label}>함께 플레이한 핸드</Text>
          <Text style={styles.total}>{hands.toLocaleString()}판</Text>
        </View>
        {!hands || !first || !second ? <Text style={styles.note}>아직 함께한 기록이 없어요. 같은 방에서 한 판을 끝내면 여기에 쌓여요.</Text> : <>
          <Metric title="팟 획득 횟수" values={[`${first.wins.toLocaleString()}회`, `${second.wins.toLocaleString()}회`]} ratios={ratios} />
          <Metric title="팟 획득률" values={ratios.map(r => `${(r * 100).toFixed(1)}%`) as [string, string]} ratios={ratios} />
          <Metric title="칩 순손익" values={[signedChips(exactNetChips(first), ''), signedChips(exactNetChips(second), '')]} amounts={[chipSign(exactNetChips(first)), chipSign(exactNetChips(second))]} />
        </>}
        <Text style={styles.note}>함께한 판만 집계해요. 나눈 팟은 둘 다 획득으로 세요(일대일 승률과 다름). 칩 순손익은 각자의 전체 손익이에요.</Text>
      </>}
    {!loading && !error && <ActionButton matte="secondary" compact secondary title="새로고침" onPress={refresh} />}
  </ScrollView>;
}

const styles = StyleSheet.create({
  screen: { flexGrow: 1, backgroundColor: outsideGame.background, paddingHorizontal: 12, gap: 8 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { ...font('bold'), color: outsideGame.text, fontSize: 20 },
  columns: { flexDirection: 'row', gap: 8 },
  person: { flex: 1, minWidth: 0, padding: 8, gap: 6, alignItems: 'center', backgroundColor: outsideGame.panel, borderRadius: 8 },
  name: { ...font('bold'), color: outsideGame.text, fontSize: 15, textAlign: 'center' },
  note: { ...font('regular'), color: outsideGame.text, fontSize: 12, lineHeight: 20 },
  summary: { alignItems: 'center', backgroundColor: outsideGame.panel, padding: 12, borderRadius: 8 },
  total: { ...font('bold'), color: '#DFC98D', fontSize: 36, fontVariant: ['tabular-nums'] },
  metric: { padding: 10, gap: 6, backgroundColor: outsideGame.panel, borderRadius: 8 },
  label: { ...font('bold'), color: outsideGame.text, textAlign: 'center', fontSize: 13 },
  cell: { flex: 1, minWidth: 0, gap: 4 },
  value: { ...font('bold'), color: outsideGame.text, textAlign: 'center', fontSize: 16, fontVariant: ['tabular-nums'] },
  gain: { color: '#9BE38B' }, loss: { color: '#FF9C9C' },
  track: { height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: outsideGame.border },
  fill: { height: '100%', backgroundColor: '#C4B28C' },
  secondFill: { backgroundColor: '#9EAFBC' },
});

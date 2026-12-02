import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { GemSurface } from '../design/GemSurface';
import { GEM_LOOKS } from '../design/actionFinish';
import { font } from '../design/tokens';

// 6-4-4 wrap-up: host approve / decline pair for seat and chip requests (Table Mate gem finish).
// - approve: champagne gold (same finish as RAISE); decline: muted dark ruby.
// - Same height (44), corner, type size; pressing only darkens (GemSurface never moves or shrinks).
// - Offline: both dimmed. Processing: after one tap both are locked (aria-disabled) and the chosen one stays at full
//   strength with "… 중" until the server removes the request, so a second tap never sends a second decision.
//   The server keeps one decision per request anyway; a lock that sees no answer opens again after LOCK_MS.

export const LOCK_MS = 8_000;
type Choice = 'approve' | 'decline';

/** Per-request decision lock shared by one list of requests. */
export function useDecisionLock(ids: readonly string[]) {
  const [locked, setLocked] = useState<Record<string, Choice>>({});
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const key = ids.join('|');
  // A request that is gone (decided) drops its lock.
  useEffect(() => {
    setLocked(old => { const kept = Object.fromEntries(Object.entries(old).filter(([id]) => ids.includes(id))); return Object.keys(kept).length === Object.keys(old).length ? old : kept; });
  }, [key]);
  useEffect(() => () => { for (const t of timers.current.values()) clearTimeout(t); }, []);
  function lock(id: string, choice: Choice) {
    setLocked(old => ({ ...old, [id]: choice }));
    clearTimeout(timers.current.get(id));
    timers.current.set(id, setTimeout(() => { timers.current.delete(id); setLocked(old => { const { [id]: _, ...rest } = old; return rest; }); }, LOCK_MS));
  }
  return { locked, lock };
}

interface Props {
  id: string; connected: boolean; approveTitle: string;
  choice: Choice | undefined; onLock: (id: string, choice: Choice) => void;
  onDecide: (approve: boolean) => void;
}
export function ApprovalButtons({ id, connected, approveTitle, choice, onLock, onDecide }: Props) {
  // The ref guards the same frame (two taps before the re-render).
  const sent = useRef<string | null>(null);
  if (!choice && sent.current === id) sent.current = null;
  const decide = (c: Choice) => {
    if (!connected || choice || sent.current === id) return;
    sent.current = id; onLock(id, c); onDecide(c === 'approve');
  };
  const button = (c: Choice, title: string) => {
    const busy = choice === c, locked = !!choice || !connected;
    return <GemSurface tone={c} disabled={locked} dim={!connected || (!!choice && !busy)} style={styles.button}
      {...({ dataSet: { tone: c } } as object)} testID={busy ? 'approval-busy' : undefined}
      accessibilityLabel={busy ? `${title} 처리 중` : title} accessibilityState={{ disabled: locked, busy }} onPress={() => decide(c)}>
      <Text numberOfLines={1} style={[styles.text, { color: GEM_LOOKS[c].ink.color, textShadowColor: GEM_LOOKS[c].ink.shadow }]}>{busy ? `${title} 중…` : title}</Text>
    </GemSurface>;
  };
  return <View style={styles.row}>
    <View style={styles.grow}>{button('decline', '거절')}</View>
    <View style={styles.grow}>{button('approve', approveTitle)}</View>
  </View>;
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  grow: { flex: 1 },
  button: { height: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 10 },
  text: { ...font('semibold'), fontSize: 15, lineHeight: 20, textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 1 },
});

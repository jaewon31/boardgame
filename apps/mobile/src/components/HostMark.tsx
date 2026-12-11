import { StyleSheet, Text, View } from 'react-native';
import type { LobbyRoom } from '@boardgame/shared';
import { MetalGlyph } from '../design/MetalIcon';
import { font, gold } from '../design/tokens';

/**
 * 7-3: the host as a member without a seat (spectating). Seated hosts carry the crown on their player panel only, so
 * this returns null for them, for an unknown host id, and for older servers that send no seat (`seat` absent ≠ unseated).
 */
export function spectatingHost(room: LobbyRoom) {
  const host = room.players.find(p => p.id === room.hostId);
  return host && host.seat === null ? host : null;
}

/** Small champagne-gold crown + nickname at the end of the room info line, only while the host has no seat. Static. */
export function HostMark({ room }: { room: LobbyRoom }) {
  const host = spectatingHost(room);
  if (!host) return null;
  return <View testID="host-mark" accessible accessibilityLabel={`방장 ${host.nickname}`} style={styles.row}>
    <MetalGlyph name="crown" size={12} />
    <Text numberOfLines={1} ellipsizeMode="tail" style={styles.name}>{host.nickname}</Text>
  </View>;
}
const styles = StyleSheet.create({
  // Shrinks before the room info it follows; the name ends with an ellipsis.
  // Never narrower than the crown + a few letters and the ellipsis.
  row: { flexDirection: 'row', alignItems: 'center', gap: 3, flexShrink: 1, minWidth: 40, marginLeft: 6 },
  name: { ...font('semibold'), color: gold.light, fontSize: 11, lineHeight: 14, flexShrink: 1 },
});

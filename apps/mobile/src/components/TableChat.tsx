import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { CHAT_MAX_LENGTH } from '@boardgame/shared';
import type { ChatState } from '../services/RoomClient';
import { unreadCount } from '../services/social';
import { MetalGlyph, MetalIconButton } from '../design/MetalIcon';

// FT-FEAT-011 table chat. The panel is a modal over the table: the table keeps its layout while the
// keyboard is open (useWebLayout holds the table viewport for focused inputs).

interface Props { chat: ChatState | null | undefined; playerId: string | null; connected: boolean;
  onSend: (text: string) => boolean; onLoadOlder: () => void;
  /** 6-4-2: in-game metal icons (toggle, close, send). The lobby keeps the previous look until 6-5. */
  metal?: boolean }

export function TableChat({ chat, playerId, connected, onSend, onLoadOlder, metal = false }: Props) {
  const [open, setOpen] = useState(false);
  const reduced = useReducedMotion(); // Reduce Motion: the sheet appears without the fade
  const [text, setText] = useState('');
  const seen = useRef<{ session?: string; seq: number }>({ seq: 0 });
  const list = useRef<{ scrollToEnd: (options?: { animated?: boolean }) => void } | null>(null);
  const atBottom = useRef(true);
  const messages = chat?.messages ?? [];
  const latest = messages.at(-1)?.seq ?? 0;
  // History that was already there when joining is not "new"; a new chat session starts from zero.
  if (chat && seen.current.session !== chat.session && !chat.loading) seen.current = { session: chat.session, seq: latest };
  if (open && chat) seen.current = { session: chat.session, seq: latest };
  const unread = chat ? unreadCount(messages, seen.current.seq, playerId) : 0;
  useEffect(() => { if (open && atBottom.current) list.current?.scrollToEnd({ animated: false }); }, [open, latest]);
  if (!chat) return null;
  function send() { if (onSend(text)) setText(''); }
  return <>
    {metal ? <MetalIconButton testID="chat-toggle" icon="chat" shape="round" size={40} label={unread ? `채팅 새 메시지 ${unread}개` : '채팅'}
        badge={unread > 0} badgeTestID="chat-unread" onPress={() => setOpen(true)} />
      : <Pressable testID="chat-toggle" android_disableSound accessibilityRole="button" accessibilityLabel={unread ? `채팅 새 메시지 ${unread}개` : '채팅'} onPress={() => setOpen(true)} style={styles.toggle}>
      <Text style={styles.icon}>💬</Text>
      {unread > 0 && <View testID="chat-unread" style={styles.dot} />}
    </Pressable>}
    <Modal visible={open} transparent animationType={reduced ? 'none' : 'fade'} onRequestClose={() => setOpen(false)}>
      <View testID="web-modal-overlay" style={styles.overlay}>
        <Pressable accessibilityLabel="채팅 닫기" style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
        {/* FT-BUG-014: on web the panel fits the visible viewport (useWebLayout: min(280px, 100%)); only the list shrinks. */}
        <View testID="web-modal-panel" {...({ dataSet: { chatPanel: 'true' } } as object)} style={[styles.panel, Platform.OS !== 'web' && styles.nativeMin]}>
          <View style={styles.head}>{metal ? <View accessibilityLabel="채팅"><MetalGlyph name="chat" size={22} /></View> : <Text style={styles.title}>💬</Text>}{metal ? <MetalIconButton icon="close" label="채팅 닫기" shape="round" size={36} onPress={() => setOpen(false)} />
            : <Pressable accessibilityRole="button" accessibilityLabel="채팅 닫기" onPress={() => setOpen(false)} style={styles.close}><Text style={styles.closeText}>✕</Text></Pressable>}</View>
          <ScrollView testID="chat-list" ref={list as never} style={styles.list} contentContainerStyle={styles.items} scrollEventThrottle={100}
            onScroll={e => { const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
              atBottom.current = contentOffset.y + layoutMeasurement.height >= contentSize.height - 40;
              if (contentOffset.y < 40 && chat.hasMore && !chat.loading) onLoadOlder(); }}>
            {chat.hasMore && <Pressable testID="chat-older" accessibilityRole="button" accessibilityLabel="이전 메시지" disabled={chat.loading} onPress={onLoadOlder} style={styles.older}><Text style={styles.meta}>{chat.loading ? '…' : '︿'}</Text></Pressable>}
            {messages.map(m => { const mine = m.senderId === playerId;
              return <View key={m.seq} testID="chat-message" style={[styles.message, mine && styles.mine]}>
                {!mine && <Text numberOfLines={1} style={styles.name}>{m.nickname}</Text>}
                <Text selectable style={styles.text}>{m.text}</Text>
              </View>; })}
          </ScrollView>
          <View style={styles.inputRow}>
            <TextInput testID="chat-input" value={text} onChangeText={setText} maxLength={CHAT_MAX_LENGTH} placeholder="메시지" placeholderTextColor="#6F877B"
              returnKeyType="send" onSubmitEditing={send} blurOnSubmit={false} editable={connected} style={styles.input} />
            {metal ? <MetalIconButton testID="chat-send" icon="send" label="보내기" shape="round" size={44} disabled={!connected || !text.trim()} onPress={send} />
              : <Pressable testID="chat-send" accessibilityRole="button" accessibilityLabel="보내기" disabled={!connected || !text.trim()} onPress={send} style={[styles.send, (!connected || !text.trim()) && styles.disabled]}><Text style={styles.sendText}>➤</Text></Pressable>}
          </View>
        </View>
      </View>
    </Modal>
  </>;
}
const styles = StyleSheet.create({
  toggle: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  icon: { fontSize: 18 },
  dot: { position: 'absolute', top: 9, right: 8, width: 8, height: 8, borderRadius: 4, backgroundColor: '#D6FF94' },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#0006', paddingHorizontal: 12, paddingBottom: 12 },
  panel: { width: '100%', maxWidth: 480, alignSelf: 'center', height: '62%', maxHeight: '100%', backgroundColor: '#14271F', borderRadius: 18, padding: 12, gap: 8 },
  nativeMin: { minHeight: 280 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 16 },
  close: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  closeText: { color: '#D6FF94', fontSize: 16, fontWeight: '700' },
  list: { flex: 1, minHeight: 0 }, items: { gap: 6, paddingVertical: 4 },
  older: { alignSelf: 'center', minHeight: 32, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  message: { alignSelf: 'flex-start', maxWidth: '86%', backgroundColor: '#1F3A2F', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6 },
  mine: { alignSelf: 'flex-end', backgroundColor: '#2F5240' },
  name: { color: '#D6FF94', fontSize: 11, fontWeight: '700', marginBottom: 2 },
  text: { color: '#F3F7F2', fontSize: 14, lineHeight: 19 },
  meta: { color: '#9CB6A9', fontSize: 14 },
  inputRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: { flex: 1, minHeight: 44, backgroundColor: '#091B12', color: '#F3F7F2', paddingHorizontal: 12, borderRadius: 12, fontSize: 16 },
  send: { width: 48, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#D6FF94' },
  sendText: { color: '#14251B', fontSize: 18, fontWeight: '800' },
  disabled: { opacity: .4 },
});

import { outsideGame } from '../design/outsideGame';
import { font } from '../design/tokens';
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { CHAT_MAX_LENGTH } from '@boardgame/shared';
import type { ChatState } from '../services/RoomClient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { unreadCount } from '../services/social';
import { MetalGlyph, MetalIconButton } from '../design/MetalIcon';
import { withUiClick } from '../services/uiSound';

// FT-FEAT-011 table chat. The panel is a modal over the table: the table keeps its layout while the
// keyboard is open (useWebLayout holds the table viewport for focused inputs).

interface Props { chat: ChatState | null | undefined; playerId: string | null; connected: boolean;
  onSend: (text: string) => boolean; onLoadOlder: () => void }
// Icon buttons (toggle, close, send) use the shared metal icon look in the lobby and the game (6-4-2, 6-5-1).

export function TableChat({ chat, playerId, connected, onSend, onLoadOlder }: Props) {
  const insets = useSafeAreaInsets();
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
    <MetalIconButton matte="normal" testID="chat-toggle" icon="chat" shape="round" size={40} label={unread ? `채팅 새 메시지 ${unread}개` : '채팅'}
      badge={unread > 0} badgeTestID="chat-unread" onPress={() => setOpen(true)} />
    <Modal visible={open} transparent animationType={reduced ? 'none' : 'fade'} onRequestClose={() => setOpen(false)}>
      <KeyboardAvoidingView testID="web-modal-overlay" enabled={Platform.OS !== 'web'} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={[styles.overlay, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 12 }]}>
        <Pressable android_disableSound accessibilityLabel="채팅 닫기" style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
        {/* FT-BUG-014: on web the panel fits the visible viewport (useWebLayout: min(280px, 100%)); only the list shrinks. */}
        <View testID="web-modal-panel" {...({ dataSet: { chatPanel: 'true' } } as object)} style={[styles.panel, Platform.OS !== 'web' && styles.nativeMin]}>
          <View style={styles.head}><View accessibilityLabel="채팅"><MetalGlyph name="chat" size={22} /></View><MetalIconButton matte="normal" icon="close" label="채팅 닫기" shape="round" size={36} onPress={() => setOpen(false)} /></View>
          <ScrollView testID="chat-list" ref={list as never} style={styles.list} contentContainerStyle={styles.items} scrollEventThrottle={100}
            onScroll={e => { const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
              atBottom.current = contentOffset.y + layoutMeasurement.height >= contentSize.height - 40;
              if (contentOffset.y < 40 && chat.hasMore && !chat.loading) onLoadOlder(); }}>
            {chat.hasMore && <Pressable android_disableSound testID="chat-older" accessibilityRole="button" accessibilityLabel="이전 메시지" disabled={chat.loading} onPress={withUiClick(onLoadOlder)} style={styles.older}><Text style={styles.meta}>{chat.loading ? '…' : '︿'}</Text></Pressable>}
            {!messages.length && !chat.loading && <Text style={styles.meta}>아직 메시지가 없어요.</Text>}
            {messages.map(m => { const mine = m.senderId === playerId;
              return <View key={m.seq} testID="chat-message" style={[styles.message, mine && styles.mine]}>
                {!mine && <Text numberOfLines={1} style={styles.name}>{m.nickname}</Text>}
                <Text selectable style={styles.text}>{m.text}</Text>
              </View>; })}
          </ScrollView>
          <View style={styles.inputRow}>
            <TextInput testID="chat-input" value={text} onChangeText={setText} maxLength={CHAT_MAX_LENGTH} accessibilityLabel="채팅 메시지" placeholder="메시지" placeholderTextColor={outsideGame.disabledText}
              returnKeyType="send" onSubmitEditing={send} blurOnSubmit={false} editable={connected} style={styles.input} />
            <MetalIconButton matte="primary" testID="chat-send" icon="send" label="보내기" shape="round" size={44} disabled={!connected || !text.trim()} onPress={send} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  </>;
}
const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#0006', paddingHorizontal: 12, paddingBottom: 12 },
  panel: { width: '100%', maxWidth: 480, alignSelf: 'center', height: '62%', maxHeight: '100%', backgroundColor: outsideGame.panel, borderRadius: 18, padding: 12, gap: 8 },
  nativeMin: { minHeight: 280 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  list: { flex: 1, minHeight: 0 }, items: { gap: 6, paddingVertical: 4 },
  // 6-5-6 (R656-11): 44 px touch box (was 32); −6 px margins keep the list spacing.
  older: { alignSelf: 'center', minHeight: 44, minWidth: 44, marginVertical: -6, alignItems: 'center', justifyContent: 'center' },
  message: { alignSelf: 'flex-start', maxWidth: '86%', backgroundColor: outsideGame.input, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6 },
  mine: { alignSelf: 'flex-end', backgroundColor: outsideGame.border },
  name: { ...font('bold'), color: '#DFCCA0', fontSize: 11, marginBottom: 2 },
  text: { ...font('regular'), color: outsideGame.text, fontSize: 14, lineHeight: 19 },
  meta: { ...font('regular'), color: outsideGame.disabledText, fontSize: 14 },
  inputRow: { borderTopWidth: 1, borderTopColor: outsideGame.border, paddingTop: 8, flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: { ...font('regular'), flex: 1, minHeight: 44, backgroundColor: outsideGame.input, color: outsideGame.text, paddingHorizontal: 12, borderRadius: 12, fontSize: 16 },
});

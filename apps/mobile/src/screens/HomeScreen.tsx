import { outsideGame } from '../design/outsideGame';
import { font } from '../design/tokens';
import { BRAND_SLOGAN } from '../brand';
import { BrandLogo } from '../components/BrandLogo';
import type { RoomPhase } from '../services/roomView';
import { DEFAULT_SETTINGS, DEFAULT_MAX_PLAYERS, type RoomSettings } from '@boardgame/shared';
import { RoomSettingsEditor, settingsLabel } from '../components/RoomSettingsEditor';
import type { EntryRequest, GameId, LobbyRoom } from '@boardgame/shared';
import { useEffect, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionButton } from '../components/ActionButton';
import { GemSurface } from '../design/GemSurface';
import { MetalGlyph, MetalLabelButton } from '../design/MetalIcon';
import { isInviteCode, normalizeInviteInput } from '../services/invite';
import { withUiClick } from '../services/uiSound';

interface Props { phase: RoomPhase; notice?: 'room-closed' | 'membership-ended'; onDismissNotice?: () => void; activeRoom?: LobbyRoom | null; playerId?: string | null; onReturn?: () => void; onLeave?: () => void; onRetry?: () => void; connected?: boolean; onFriends?: () => void; accountName?: string; onAccount?: () => void; invite?: { code: string }; onEnter: (request: EntryRequest) => void; busy: boolean; error: string | null; onCancel?: () => void }

export default function HomeScreen({ phase, notice, onDismissNotice, activeRoom, playerId, onReturn, onLeave, onRetry, connected, onEnter, busy, error, onCancel, invite, accountName, onAccount, onFriends }: Props) {
  const [settings, setSettings] = useState<RoomSettings>({...DEFAULT_SETTINGS});
  const [maxPlayers, setMaxPlayers] = useState(DEFAULT_MAX_PLAYERS);
  const [editing, setEditing] = useState(false);
  const [draftCapacity, setDraftCapacity] = useState(6);
  useEffect(() => { if (invite) { setCode(invite.code); setMode('join'); setValidation(null); } }, [invite?.code]);
  const [game, setGame] = useState<GameId>('holdem');
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [nickname, setNickname] = useState('');
  useEffect(()=>{if(accountName)setNickname(accountName);},[accountName]);
  const [code, setCode] = useState('');
  const [validation, setValidation] = useState<string | null>(null);
  const insets = useSafeAreaInsets();
  const [availableHeight, setAvailableHeight] = useState(0);
  const tight = availableHeight < 380;
  function submit(action: 'create' | 'join') {
    if (busy) return;
    setMode(action);
    if (activeRoom) { onReturn?.(); return; }
    const name = nickname.trim().normalize('NFC');
    if ([...name].length < 1 || [...name].length > 12 || /[\p{Cc}\p{Cf}]/u.test(name)) {
      setValidation('닉네임은 1~12자로 입력해 주세요.'); return;
    }
    // 7-5 PLAY-01: read the code back from Korean/full-width keyboard modes, spaces and a pasted link before the same check.
    const joinCode = normalizeInviteInput(code);
    if (action === 'join' && !isInviteCode(joinCode)) {
      setValidation('8자리 초대 코드를 입력해 주세요.'); return;
    }
    if (action === 'join' && joinCode !== code) setCode(joinCode);
    setValidation(null);
    Keyboard.dismiss();
    onEnter(action === 'create' ? { type: 'create', nickname: name, game, settings, maxPlayers } : { type: 'join', nickname: name, code: joinCode });
  }
  return (
    <KeyboardAvoidingView enabled={Platform.OS !== 'web'} testID="web-page" style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <View testID="web-page-content" onLayout={e => setAvailableHeight(e.nativeEvent.layout.height - insets.top - insets.bottom)} style={[styles.content, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8 }]}>
        {(Platform.OS === 'web' || !tight) && <View style={styles.header}><BrandLogo variant="header" />{/* 6-5-1 (FT-UI-031): header actions use the shared square button face. */}
          <View style={styles.headerActions}>{accountName&&<MetalLabelButton matte="normal" icon="friends" title="친구" height={34} compact disabled={busy} onPress={()=>onFriends?.()} />}<MetalLabelButton matte="normal" title={accountName ? '내 프로필' : '로그인'} height={34} compact disabled={busy} onPress={()=>onAccount?.()} /></View></View>}

        {availableHeight >= 620 && <Text style={styles.title}>친구들 모이면,{ '\n' }여기가 테이블.</Text>}
        {availableHeight >= 780 && <View style={styles.hero}><Text style={styles.suits}>♠  ♥  ♣  ♦</Text><Text style={styles.heroCaption}>{BRAND_SLOGAN}</Text></View>}
        {activeRoom ? <View style={styles.activeRoom}>
          <Text style={styles.selection}>참여 중인 방 · {activeRoom.hostId === playerId ? '방장' : '참여자'}</Text>
          <Text style={styles.gameName}>{activeRoom.game === 'holdem' ? '텍사스 홀덤' : '섯다'} · {activeRoom.code}</Text>
          <Text style={styles.label}>참여 인원: {activeRoom.players.length}/{activeRoom.maxMembers ?? activeRoom.maxPlayers}명 · 착석 정원 {activeRoom.maxPlayers}명</Text>
          <Text style={styles.selection}>{settingsLabel(activeRoom.settings ?? DEFAULT_SETTINGS)}</Text>
          {!connected && <Text style={styles.hint}>연결 확인 중</Text>}
          {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          <ActionButton matte="primary" compact title="방 복귀" onPress={()=>onReturn?.()} />
          <ActionButton matte="danger" compact danger title="방 나가기" disabled={!connected} onPress={()=>onLeave?.()} />
          {!connected && <ActionButton matte="secondary" compact secondary title="연결 재시도" onPress={()=>onRetry?.()} />}
        </View> : notice ? <View style={styles.activeRoom}>
          <Text accessibilityRole="alert" style={styles.label}>{notice === 'room-closed' ? '참여 중이던 방이 종료되었어요.' : '이전 방의 참여 유예시간이 끝났거나 참여가 종료되었어요.'}</Text>
          <ActionButton matte="normal" compact title="홈으로 이동" onPress={()=>onDismissNotice?.()} />
        </View> : phase !== 'NO_ROOM' && !(phase === 'ERROR' && error && !busy) ? <View style={styles.activeRoom}>
          <Text accessibilityRole="alert" style={styles.label}>{phase === 'CHECKING_ROOM' ? '참여 중인 방을 확인하고 있어요.' : '방 정보를 확인하지 못했어요.'}</Text>
          {error && <Text style={styles.error}>{error}</Text>}
          <ActionButton matte="secondary" compact secondary title="다시 시도" disabled={phase === 'CHECKING_ROOM' || phase === 'RECONNECTING'} onPress={()=>onRetry?.()} />
          {busy && onCancel && <ActionButton matte="secondary" compact secondary title="연결 취소" onPress={onCancel} />}
        </View> : <>
        {!accountName && !tight && <Text style={styles.label}>닉네임</Text>}
        {accountName ? <View style={styles.identity}><Text style={styles.identityName}>{accountName}님, 반가워요.</Text></View> : <TextInput accessibilityLabel="닉네임" value={nickname} onChangeText={text => { setNickname(text); setValidation(null); }} editable={!busy}
          placeholder="닉네임 1~12자" placeholderTextColor="#7F9287" maxLength={24} autoCorrect={false} autoCapitalize="none"
          style={styles.input} returnKeyType="done" onSubmitEditing={() => submit(mode)} />}
        <View style={styles.formSection}>

          <View style={styles.gameRow}>
            {([{ id: 'holdem', symbol: '♠', name: '텍사스 홀덤' }] as const).map(item => (
              <Pressable android_disableSound key={item.id} disabled={busy} onPress={withUiClick(() => setGame(item.id))} accessibilityRole="radio" accessibilityState={{ checked: game === item.id }} style={[styles.game, tight && { minHeight: 44, justifyContent: 'center' }, game === item.id && styles.selectedGame]}>
                <Text style={styles.gameName}>{item.symbol} {item.name}</Text>

              </Pressable>
            ))}
          </View>
          <Text accessibilityLiveRegion="polite" style={styles.label}>착석 정원 {maxPlayers}명 · 입장 최대 20명</Text>
          <GemSurface matte="secondary" tone="neutral" disabled={busy} onPress={()=>{Keyboard.dismiss();setDraftCapacity(maxPlayers);setEditing(true);}} style={styles.settings}><MetalGlyph name="settings" size={20} /><Text numberOfLines={2} style={styles.settingsText}>방 설정 ›  {settingsLabel(settings)}</Text></GemSurface>
          {mode === 'create' && (validation || error) && <Text accessibilityRole="alert" style={styles.error}>{validation || error}</Text>}
          <ActionButton matte="primary" compact title="방 만들기" onPress={() => submit('create')} busy={busy && mode === 'create'} disabled={busy && mode !== 'create'} />
        </View>
        <View style={styles.formSection}>
          {!tight && <Text style={styles.label}>초대 코드</Text>}
          <TextInput accessibilityLabel="초대 코드" value={code} onChangeText={text => { setCode(Platform.OS === 'web' ? text : text.toUpperCase().replace(/\s/g, '')); setValidation(null); }}
            editable={!busy} placeholder="예: AB3D5FGH" placeholderTextColor="#7F9287" maxLength={Platform.OS === 'web' ? 96 : 8} autoCapitalize="characters" autoCorrect={false}
            style={[styles.input, styles.codeInput]} returnKeyType="go" onSubmitEditing={() => submit('join')} />

          {mode === 'join' && (validation || error) && <Text accessibilityRole="alert" style={styles.error}>{validation || error}</Text>}
          <ActionButton matte="primary" compact title="방 입장" onPress={() => submit('join')} busy={busy && mode === 'join'} disabled={busy && mode !== 'join'} />
        </View>
        {busy && onCancel && <ActionButton matte="secondary" compact title="연결 취소" secondary onPress={onCancel} />}
        {busy && !tight && <Text style={styles.hint}>연결 중…</Text>}
        {error && !busy && onRetry && <ActionButton matte="secondary" compact secondary title="참여 상태 다시 확인" onPress={onRetry} />}
        </>}

      </View>
      {editing && <RoomSettingsEditor initial={settings} capacity={{ value: draftCapacity, onChange: setDraftCapacity }} onClose={()=>setEditing(false)} onSave={value=>{setSettings(value);setMaxPlayers(draftCapacity);setEditing(false);}} />}
    </KeyboardAvoidingView>
  );
}
const styles = StyleSheet.create({
  formSection: { gap: 6, padding: 10, backgroundColor: outsideGame.panel, borderColor: outsideGame.border, borderWidth: 1, borderRadius: 10 },
  activeRoom:{padding:18,gap:12,borderRadius:20,backgroundColor: outsideGame.panel,borderWidth:1,borderColor:'#D5BD7F'},
  identity:{paddingVertical:8,gap:4},identityName:{...font('bold'), color:outsideGame.text,fontSize:18},
  settings: { minHeight: 48, minWidth:44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12 },
  settingsText: { ...font('semibold'), flexShrink: 1, color:outsideGame.text, fontSize: 12 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  container: { flex: 1, backgroundColor: outsideGame.background },
  content: { flex: 1, gap: 6, justifyContent: 'flex-start', paddingTop: 24, paddingHorizontal: 20, width: '100%', maxWidth: 560, alignSelf: 'center' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  title: { ...font('bold'), color:outsideGame.text, fontSize: 24, lineHeight: 30, letterSpacing: -1 },
  hero: { backgroundColor: outsideGame.panel, borderRadius: 50, padding: 16, alignItems: 'center', marginVertical: 10, borderWidth: 1, borderColor: outsideGame.border },
  suits: { ...font('regular'), color: '#DDC88F', fontSize: 28, letterSpacing: 5 },
  heroCaption: { ...font('regular'), color: outsideGame.textMuted, fontSize: 9, letterSpacing: 2, marginTop: 7 },
  label: { ...font('semibold'), color:outsideGame.text, fontSize: 13, marginTop: 2, marginBottom: 2 },
  input: { ...font('regular'), color:outsideGame.text, backgroundColor: outsideGame.input, borderWidth: 1, borderColor: outsideGame.border, borderRadius: 12, paddingHorizontal: 15, paddingVertical: 8, minHeight: 44, fontSize: 16 },
  codeInput: { letterSpacing: 3 },
  gameRow: { flexDirection: 'row', gap: 12 },
  game: { flex: 1, padding: 10, borderRadius: 16, borderWidth: 1, borderColor: outsideGame.border, backgroundColor: outsideGame.panel },
  selectedGame: { borderColor: '#D5BD7F', backgroundColor: outsideGame.panel },
  gameName: { ...font('bold'), color:outsideGame.text, fontSize: 15 },
  selection: { ...font('regular'), color: '#D5BD7F', fontSize: 11, marginTop: 4 },
  hint: { ...font('regular'), color: outsideGame.textMuted, fontSize: 11, lineHeight: 18, marginVertical: 14 },
  error: { ...font('regular'), color: '#FFC09E', fontSize: 13, lineHeight: 21, marginBottom: 2 },
});

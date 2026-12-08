import { outsideGame } from '../design/outsideGame';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { font } from '../design/tokens';
import { useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MAX_REBUY_CHIPS, MAX_STARTING_CHIPS, MIN_STARTING_CHIPS, rebuyLimit, validRoomSettings, type RoomSettings } from '@boardgame/shared';
import { ActionButton } from './ActionButton';
import { GemSurface } from '../design/GemSurface';
import { MetalLabelButton } from '../design/MetalIcon';
const fields = [
  { key: 'startingChips', title: '시작 칩', note: `${MIN_STARTING_CHIPS}~${MAX_STARTING_CHIPS.toLocaleString('en-US')} · 빅 블라인드의 10배 이상`, presets: [1000, 5000, 10000] },
  { key: 'smallBlind', title: '스몰 블라인드', note: '1 이상 · 빅 블라인드보다 작게', presets: [10, 25, 50] },
  { key: 'bigBlind', title: '빅 블라인드', note: '스몰 블라인드보다 크게 · 최대 10,000', presets: [20, 50, 100] },
  { key: 'turnSeconds', title: '차례당 제한 시간', note: '10~120초 · 리버 째기 시간은 별도', presets: [15, 30, 60] },
  { key: 'maxRebuy', title: '리바이 1회 최대', note: '칩 추가 요청 1회 한도 · 방장 포함 · 1 이상', presets: [1000, 5000, 10000] },
] as const;
export function settingsLabel(s: RoomSettings) { return s.startingChips.toLocaleString() + '칩 · ' + s.smallBlind + '/' + s.bigBlind + ' · ' + s.turnSeconds + '초 · 리바이 최대 ' + rebuyLimit(s).toLocaleString(); }
/** Same rule as the server: any change other than the rebuy limit resets everyone's chips (and the chip ranking). */
export const resetsChips = (initial: RoomSettings, values: Record<string, string>) =>
  (['startingChips', 'smallBlind', 'bigBlind', 'turnSeconds'] as const).some(k => String(initial[k]) !== values[k]);
type SettingsKey = typeof fields[number]['key'];
/** Client-side field check; same ranges as the shared validRoomSettings (the server decides). */
export function settingsFieldError(key: SettingsKey, values: Record<string, string>) {
  const value = Number(values[key]);
  if (!/^\d+$/.test(values[key] ?? '') || !Number.isSafeInteger(value)) return '정수를 입력해 주세요.';
  switch (key) {
    case 'startingChips': return value < MIN_STARTING_CHIPS || value > MAX_STARTING_CHIPS || value < 10 * Number(values.bigBlind) ? `${MIN_STARTING_CHIPS}~${MAX_STARTING_CHIPS.toLocaleString('en-US')}칩, 빅 블라인드의 10배 이상이어야 해요.` : '';
    case 'smallBlind': return value < 1 || value >= Number(values.bigBlind) ? '1 이상이고 빅 블라인드보다 작아야 해요.' : '';
    case 'bigBlind': return value <= Number(values.smallBlind) || value > 10000 ? '스몰 블라인드보다 크고 10,000 이하여야 해요.' : '';
    case 'turnSeconds': return value < 10 || value > 120 ? '10~120초를 입력해 주세요.' : '';
    case 'maxRebuy': return value < 1 || value > MAX_REBUY_CHIPS ? '리바이 한도 범위를 확인해 주세요.' : '';
  }
}
/** Input length: enough digits for the largest legal value of the field. */
const fieldMaxLength = (key: SettingsKey) => key === 'maxRebuy' ? String(MAX_REBUY_CHIPS).length : key === 'startingChips' ? String(MAX_STARTING_CHIPS).length : 6;
export function RoomSettingsEditor({ initial, onSave, onClose, existingRoom, capacity }: { initial: RoomSettings; onSave: (settings: RoomSettings) => void | Promise<void>; onClose: () => void;
  /** Editing a running room (not creating one): warn before a save that resets chips. */ existingRoom?: boolean; capacity?: { value: number; onChange?: (value: number) => void } }) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion(); // 6-5-6 (R656-12): Reduce Motion opens without the fade
  // maxRebuy may be absent (older rooms): show the effective limit (starting chips) as the value.
  const [values, setValues] = useState(() => Object.fromEntries(Object.entries({ ...initial, maxRebuy: rebuyLimit(initial) }).map(([k,v]) => [k, String(v)])));
  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [attempted, setAttempted] = useState(false);
  const fieldError = (key: SettingsKey) => settingsFieldError(key, values);
  async function save() {
    if (savingRef.current) return;
    const settings = Object.fromEntries(fields.map(f => [f.key, Number(values[f.key])])) as unknown as RoomSettings;
    if (fields.some(f => fieldError(f.key)) || !validRoomSettings(settings)) { setAttempted(true); return; }
    Keyboard.dismiss(); savingRef.current = true; setSaving(true); setError('');
    try { await onSave(settings); onClose(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : '설정을 저장하지 못했어요. 다시 시도해 주세요.'); }
    finally { savingRef.current = false; setSaving(false); }
  }
  return <Modal visible transparent animationType={reduced ? 'none' : 'fade'} onRequestClose={()=>{if(!savingRef.current)onClose();}}>
    <KeyboardAvoidingView enabled={Platform.OS !== 'web'} testID="web-modal-overlay" behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={[styles.overlay, { paddingTop:insets.top + 8, paddingBottom:insets.bottom + 8 }]}>
      <View testID="web-modal-panel" style={styles.panel}>
        <View style={styles.row}><Text style={styles.heading}>방 설정</Text><MetalLabelButton matte="secondary" icon="close" title="취소" height={34} compact disabled={saving} onPress={onClose} /></View>
        <ScrollView keyboardShouldPersistTaps="handled" style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 12 }}>
          {capacity && <View style={styles.row}>
            <Text style={styles.text}>최대 착석 인원 · {capacity.value}명</Text>
            {capacity.onChange && <View style={styles.row}>
              <ActionButton matte="stepper" compact title="−" disabled={capacity.value <= 2} onPress={() => capacity.onChange?.(capacity.value - 1)} />
              <ActionButton matte="stepper" compact title="＋" disabled={capacity.value >= 10} onPress={() => capacity.onChange?.(capacity.value + 1)} />
            </View>}
          </View>}
          {fields.map(field => {
            const problem = attempted ? fieldError(field.key) : '';
            return <View key={field.key} style={{ gap: 4 }}>
              <Text style={styles.heading}>{field.title}</Text>
              <Text style={styles.note}>{field.note}</Text>
              <TextInput accessibilityLabel={field.title} editable={!saving} value={values[field.key]}
                onChangeText={v => { setValues(old => ({ ...old, [field.key]: Platform.OS === 'web' ? v : v.replace(/[^0-9]/g, '') })); setError(''); }}
                keyboardType="number-pad" returnKeyType="done" onSubmitEditing={save} maxLength={fieldMaxLength(field.key)} style={styles.input} />
              {!!problem && <Text accessibilityRole="alert" style={styles.error}>{problem}</Text>}
              <View style={styles.row}>{field.presets.map(v => <GemSurface matte="normal" tone="neutral" key={v} disabled={saving}
                selected={values[field.key] === String(v)} accessibilityState={{ selected: values[field.key] === String(v) }}
                style={styles.preset} onPress={() => { setValues(old => ({ ...old, [field.key]: String(v) })); setError(''); }}>
                <Text style={styles.text}>{v.toLocaleString()}</Text>
              </GemSurface>)}</View>
            </View>;
          })}
        </ScrollView>
        {existingRoom && resetsChips(initial, values) && <Text accessibilityRole="alert" style={styles.warn}>적용하면 모두의 칩이 시작 칩으로 초기화되고 칩 증감 순위표(순수익)도 0부터 다시 시작해요. 리바이 한도만 바꾸면 초기화되지 않아요.</Text>}
        {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        <ActionButton matte="primary" compact busy={saving} title="설정 적용" onPress={save} />
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}
const styles = StyleSheet.create({
  overlay:{flex:1,backgroundColor:'#000B',justifyContent:'center',alignItems:'center',paddingHorizontal:16}, panel:{width:'100%',maxWidth:480,maxHeight:'100%',padding:12,borderRadius:16,backgroundColor:outsideGame.panel,gap:6}, row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}, heading:{...font('bold'), color:'#FAF6E9',fontSize:17}, text:{...font('regular'), color:'#DFCCA0',fontSize:13},note:{...font('regular'), color:outsideGame.textMuted,fontSize:11}, input:{...font('regular'), backgroundColor:outsideGame.input,color:outsideGame.text,borderRadius:8,padding:8,minHeight:44,fontSize:20}, preset:{flex:1,minHeight:44,alignItems:'center',justifyContent:'center',backgroundColor:'transparent',borderRadius:8},error:{...font('regular'), color:'#FFC09E',fontSize:12}, warn:{...font('regular'), color:'#F2C38A',fontSize:12,lineHeight:17},
});

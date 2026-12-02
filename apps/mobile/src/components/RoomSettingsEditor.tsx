import { useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Modal, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { rebuyLimit, validRoomSettings, type RoomSettings } from '@boardgame/shared';
import { ActionButton } from './ActionButton';
import { GemSurface } from '../design/GemSurface';
import { MetalLabelButton } from '../design/MetalIcon';
const fields = [
  { key: 'startingChips', title: '시작 칩', note: '100~100,000 · 빅 블라인드의 10배 이상', presets: [1000, 5000, 10000] },
  { key: 'smallBlind', title: '스몰 블라인드', note: '1 이상 · 빅 블라인드보다 작게', presets: [10, 25, 50] },
  { key: 'bigBlind', title: '빅 블라인드', note: '스몰 블라인드보다 크게 · 최대 10,000', presets: [20, 50, 100] },
  { key: 'turnSeconds', title: '차례당 제한 시간', note: '10~120초 · 리버 째기 시간은 별도', presets: [15, 30, 60] },
  { key: 'maxRebuy', title: '리바이 1회 최대', note: '칩 추가 요청 1회 한도 · 방장 포함 · 1 이상', presets: [1000, 5000, 10000] },
] as const;
export function settingsLabel(s: RoomSettings) { return s.startingChips.toLocaleString() + '칩 · ' + s.smallBlind + '/' + s.bigBlind + ' · ' + s.turnSeconds + '초 · 리바이 최대 ' + rebuyLimit(s).toLocaleString(); }
/** Same rule as the server: any change other than the rebuy limit resets everyone's chips (and the chip ranking). */
export const resetsChips = (initial: RoomSettings, values: Record<string, string>) =>
  (['startingChips', 'smallBlind', 'bigBlind', 'turnSeconds'] as const).some(k => String(initial[k]) !== values[k]);
export function RoomSettingsEditor({ initial, onSave, onClose, existingRoom }: { initial: RoomSettings; onSave: (settings: RoomSettings) => void | Promise<void>; onClose: () => void;
  /** Editing a running room (not creating one): warn before a save that resets chips. */ existingRoom?: boolean }) {
  const insets = useSafeAreaInsets();
  // maxRebuy may be absent (older rooms): show the effective limit (starting chips) as the value.
  const [values, setValues] = useState(() => Object.fromEntries(Object.entries({ ...initial, maxRebuy: rebuyLimit(initial) }).map(([k,v]) => [k, String(v)])));
  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [step, setStep] = useState(0);
  const [error, setError] = useState('');
  const field = fields[step];
  async function save() {
    if (savingRef.current) return;
    const settings = Object.fromEntries(fields.map(f => [f.key, Number(values[f.key])])) as unknown as RoomSettings;
    if (fields.some(f => !/^\d+$/.test(values[f.key])) || !validRoomSettings(settings)) { setError('시작 칩은 10BB 이상, BB는 SB보다 커야 해요. 입력 범위를 확인해 주세요.'); return; }
    Keyboard.dismiss(); savingRef.current = true; setSaving(true); setError('');
    try { await onSave(settings); onClose(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : '설정을 저장하지 못했어요. 다시 시도해 주세요.'); }
    finally { savingRef.current = false; setSaving(false); }
  }
  return <Modal visible transparent animationType="fade" onRequestClose={()=>{if(!savingRef.current)onClose();}}>
    <KeyboardAvoidingView enabled={Platform.OS !== 'web'} testID="web-modal-overlay" behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={[styles.overlay, { paddingTop:insets.top + 8, paddingBottom:insets.bottom + 8 }]}>
      <View testID="web-modal-panel" style={styles.panel}>
        <View style={styles.row}><Text style={styles.heading}>방 설정 · {step + 1}/{fields.length}</Text><MetalLabelButton icon="close" title="취소" height={34} compact disabled={saving} onPress={onClose} /></View>
        <Text style={styles.heading}>{field.title}</Text><Text style={styles.note}>{field.note}</Text>
        <TextInput key={field.key} accessibilityLabel={field.title} editable={!saving} value={values[field.key]} onChangeText={v => { setValues(old => ({...old, [field.key]:Platform.OS === 'web' ? v : v.replace(/[^0-9]/g,'')})); setError(''); }} keyboardType="number-pad" maxLength={field.key === 'maxRebuy' ? 10 : 6} returnKeyType={step === fields.length - 1 ? 'done' : 'next'} onSubmitEditing={() => { if (!savingRef.current) { if (step === fields.length - 1) void save(); else { Keyboard.dismiss(); setStep(s=>s+1); } } }} style={styles.input} />
        <View style={styles.row}>{field.presets.map(v => <GemSurface tone="neutral" key={v} disabled={saving} selected={values[field.key] === String(v)} accessibilityState={{ selected: values[field.key] === String(v) }} style={styles.preset} onPress={() => { setValues(old => ({...old,[field.key]:String(v)})); setError(''); }}><Text style={styles.text}>{v.toLocaleString()}</Text></GemSurface>)}</View>
        {existingRoom && resetsChips(initial, values) && <Text accessibilityRole="alert" style={styles.warn}>적용하면 모두의 칩이 시작 칩으로 초기화되고 칩 증감 순위표(순수익)도 0부터 다시 시작해요. 리바이 한도만 바꾸면 초기화되지 않아요.</Text>}
        {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        <View style={styles.row}><View style={styles.grow}><ActionButton compact secondary title="이전" disabled={saving || step === 0} onPress={() => { Keyboard.dismiss(); setStep(s=>s-1); }} /></View><View style={styles.grow}><ActionButton compact busy={saving} title={step === fields.length - 1 ? '설정 적용' : '다음'} onPress={() => { if(step === fields.length - 1) save(); else { Keyboard.dismiss(); setStep(s=>s+1); } }} /></View></View>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}
const styles = StyleSheet.create({
  overlay:{flex:1,backgroundColor:'#000B',justifyContent:'center',alignItems:'center',paddingHorizontal:16}, panel:{width:'100%',maxWidth:480,padding:12,borderRadius:16,backgroundColor:'#172A2D',gap:6}, row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},grow:{flex:1}, heading:{color:'#FAF6E9',fontSize:17,fontWeight:'700'}, text:{color:'#DFCCA0',fontSize:13},note:{color:'#A8B6AD',fontSize:11}, input:{backgroundColor:'#101C18',color:'#FAF6E9',borderRadius:8,padding:8,minHeight:44,fontSize:20}, preset:{flex:1,minHeight:44,alignItems:'center',justifyContent:'center',backgroundColor:'#34483E',borderRadius:8},error:{color:'#FFC09E',fontSize:12}, warn:{color:'#F2C38A',fontSize:12,lineHeight:17},
});

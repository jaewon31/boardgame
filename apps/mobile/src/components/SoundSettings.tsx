import { useState } from 'react';
import { font } from '../design/tokens';
import { Modal, Platform, ScrollView, StyleSheet, Text, View, type PressableProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { matteFace, matteInk, outsideGame } from '../design/outsideGame';
import { GemSurface } from '../design/GemSurface';
import { MetalIconButton } from '../design/MetalIcon';
import { TableButton } from '../design/TableButton';
import type { GameAudio } from '../hooks/useGameAudio';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { DEFAULT_MASTER_LEVEL } from '../services/soundCatalog';
import { playUiClick } from '../services/uiSound';

function SoundSwitch({ label, checked, disabled, onToggle }: {
  label: string; checked: boolean; disabled: boolean; onToggle?: () => void;
}) {
  const finish = checked ? 'primary' : 'normal';
  const keyboard = Platform.OS === 'web' ? {
    onKeyDown(event: Parameters<NonNullable<PressableProps['onKeyDown']>>[0]) {
      const { key, repeat } = event.nativeEvent as unknown as Pick<KeyboardEvent, 'key' | 'repeat'>;
      if (key !== ' ') return;
      event.preventDefault();
      // Space is handled here (not by the Pressable), so the UI click is played here too: one per toggle.
      if (!disabled && !repeat) { playUiClick(); onToggle?.(); }
    },
  } : undefined;
  return <GemSurface {...keyboard} tone="neutral" matte="normal" accessibilityRole="switch"
    accessibilityLabel={label}
    accessibilityState={{ checked, disabled }} aria-checked={checked} aria-disabled={disabled} disabled={disabled} onPress={onToggle} style={styles.row}>
    <View style={styles.labels}>
      <Text style={[styles.label, disabled && styles.note]}>{label}</Text>
    </View>
    <View aria-hidden style={[styles.indicator, matteFace(finish), disabled && styles.locked]}>
      <Text style={[styles.switchText, matteInk(finish)]}>{checked ? 'ON' : 'OFF'}</Text>
    </View>
  </GemSurface>;
}

export function SoundSettings({ audio }: { audio: GameAudio }) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const master = !audio.muted && audio.level > 0;
  const game = audio.gameEnabled !== false;
  const ui = audio.uiEnabled !== false;
  // 8-1: the icon shows sound off only when nothing can sound (master off, or both the game and the UI sound off).
  const silent = !master || (!game && !ui);
  const close = () => setOpen(false);

  function toggleMaster() {
    if (!master && audio.level === 0) audio.setLevel(DEFAULT_MASTER_LEVEL);
    audio.setMuted(master);
  }

  return <>
    <MetalIconButton matte="normal" testID="sound-toggle" icon={silent ? 'soundOff' : 'soundOn'}
      label={silent ? '소리 꺼짐' : '소리'} shape="round" size={38} disabled={!audio.loaded} onPress={() => setOpen(true)} />
    <Modal visible={open} transparent animationType={reduced ? 'none' : 'fade'} onRequestClose={close}>
      <View testID="web-modal-overlay" style={[styles.overlay, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
        <View testID="web-modal-panel" accessibilityViewIsModal accessibilityLabel="사운드 설정" style={styles.panel}>
          <View style={styles.header}>
            <Text accessibilityRole="header" style={styles.title}>사운드 설정</Text>
            <MetalIconButton matte="normal" icon="close" label="사운드 설정 닫기" size={44} onPress={close} />
          </View>
          <ScrollView testID="modal-scroll-body" style={styles.body} contentContainerStyle={styles.options}>
            <SoundSwitch label="전체 사운드" checked={master} disabled={!audio.loaded} onToggle={toggleMaster} />
            <SoundSwitch label="게임 사운드" checked={game} disabled={!audio.loaded || !master} onToggle={() => audio.setGameEnabled(!game)} />
            <SoundSwitch label="UI 효과음" checked={ui} disabled={!audio.loaded || !master} onToggle={() => audio.setUiEnabled(!ui)} />
            {!!audio.error && <Text accessibilityRole="alert" style={styles.note}>{audio.error}</Text>}
          </ScrollView>
          <TableButton matte="secondary" title="닫기" onPress={close} />
        </View>
      </View>
    </Modal>
  </>;
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#000B', paddingHorizontal: 16 },
  panel: { width: '100%', maxWidth: 440, maxHeight: '100%', backgroundColor: outsideGame.panel, borderRadius: 16, padding: 14, gap: 10 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { ...font('bold'), color: outsideGame.text, fontSize: 19 },
  body: { flexGrow: 0, flexShrink: 1 },
  options: { gap: 8 },
  row: { minHeight: 48, paddingHorizontal: 10, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  labels: { flex: 1, minWidth: 0 },
  label: { ...font('bold'), color: outsideGame.text, fontSize: 14 },
  note: { ...font('regular'), color: outsideGame.disabledText, fontSize: 12, lineHeight: 17 },
  indicator: { width: 52, minHeight: 28, alignItems: 'center', justifyContent: 'center' },
  locked: { opacity: 0.72 },
  switchText: { ...font('bold'), fontSize: 12 },
});

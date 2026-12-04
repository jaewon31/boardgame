import { outsideGame } from '../design/outsideGame';
import { soundCatalog, type GameSound } from '../services/soundCatalog';
import { useEffect, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { GameAudio } from '../hooks/useGameAudio';
import { MetalIconButton } from '../design/MetalIcon';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GemSurface } from '../design/GemSurface';
/** Speaker icon button (6-4-2 metal icon; label stays 소리 / 소리 꺼짐 as the accessible name). */
export function SoundSettings({audio}:{audio:GameAudio}) {
  const insets = useSafeAreaInsets();
  const [open,setOpen]=useState(false);
  const {setPreviewMode} = audio;
  useEffect(() => () => setPreviewMode(false), [setPreviewMode]);
  function changeOpen(value: boolean) { setPreviewMode(value); setOpen(value); }
  // 6-5-1 (FT-UI-031): shared square face; selected = champagne ring (layout and handlers unchanged).
  const button=(label:string,action:()=>void,selected=false,accessibilityLabel=label)=><GemSurface matte="normal" tone="neutral" accessibilityLabel={accessibilityLabel} accessibilityState={{selected}} selected={selected} disabled={!audio.loaded} onPress={action} style={styles.button}><Text style={styles.text}>{label}</Text></GemSurface>;
  return <>
    <MetalIconButton matte="normal" testID="sound-toggle" icon={audio.muted || audio.level===0?'soundOff':'soundOn'} label={audio.muted || audio.level===0?'소리 꺼짐':'소리'} shape="round" size={38} disabled={!audio.loaded} onPress={()=>changeOpen(true)} />
    <Modal visible={open} transparent animationType="fade" onRequestClose={()=>changeOpen(false)}>
      <View testID="web-modal-overlay" style={[styles.overlay, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}><View testID="web-modal-panel" accessibilityViewIsModal style={styles.panel}>
        <Text style={styles.title}>게임 효과음</Text>
        <ScrollView testID="modal-scroll-body" style={styles.body} contentContainerStyle={styles.bodyContent}>
        <Text style={styles.text}>카드 · 칩 · 내 차례 · 시간 경고 · 승리</Text>
        {button(audio.muted?'음소거 해제':'음소거',()=>audio.setMuted(!audio.muted),audio.muted)}
        <View style={styles.row}>{[0.25,0.5,0.75,1].map(value=><View key={value} style={{flex:1}}>{button(`${value*100}%`,()=>{audio.setLevel(value);audio.setMuted(false);},audio.level===value&&!audio.muted)}</View>)}</View>
        <Text style={styles.note}>휴대폰 미디어 볼륨을 확인해 주세요. iPhone 무음 모드에서는 소리가 나지 않아요.</Text>
        <View>
          {(Object.keys(soundCatalog) as GameSound[]).map(sound=><View key={sound} style={styles.gainRow}>
            <Text style={styles.text}>{soundCatalog[sound].label} · {Math.round(audio.gains[sound]*100)}%</Text>
            <View style={styles.row}>
              {button('−',()=>audio.setSoundGain(sound,audio.gains[sound]-0.1))}
              {button('+',()=>audio.setSoundGain(sound,audio.gains[sound]+0.1))}
              {button('듣기',()=>audio.preview(sound),false,`${soundCatalog[sound].label} 미리듣기`)}
            </View>
          </View>)}
        </View>
        {!!audio.error&&<Text style={styles.text}>{audio.error}</Text>}
        </ScrollView>
        <View style={styles.row}>{button('닫기',()=>changeOpen(false))}{button('미리 듣기',()=>audio.preview())}</View>
      </View></View>
    </Modal>
  </>;
}
const styles=StyleSheet.create({body:{flexGrow:0,flexShrink:1},bodyContent:{gap:10},gainRow:{paddingVertical:6,gap:4},button:{minHeight:44,paddingHorizontal:10,justifyContent:'center',alignItems:'center'},text:{color:'#E8DBB9',fontSize:12},title:{color:'#FAF6E9',fontSize:18,fontWeight:'700'},note:{color:'#A8B6AD',fontSize:11,lineHeight:17},row:{flexDirection:'row',gap:6,justifyContent:'space-between'},overlay:{flex:1,backgroundColor:'#000B',justifyContent:'center',alignItems:'center',paddingHorizontal:16},panel:{width:'100%',maxWidth:480,maxHeight:'100%',backgroundColor:outsideGame.panel,borderRadius:16,padding:16,gap:12}});

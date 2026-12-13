import { outsideGame } from '../design/outsideGame';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { font } from '../design/tokens';
import { useState, useSyncExternalStore } from 'react';
import { Modal, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { TableButton } from '../design/TableButton';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AlertButton } from 'react-native';

type Dialog = { title: string; message: string; buttons: AlertButton[]; copy?: string; primaryShare?: boolean };
let current: Dialog | null = null;
const queue: Dialog[] = [], listeners = new Set<() => void>();
const emit = () => listeners.forEach(fn => fn());
function show(dialog: Dialog) { if(current) queue.push(dialog); else {current=dialog;emit();} }
function finish(button?: AlertButton) {
  current=queue.shift() ?? null;emit();button?.onPress?.();
}
export const Alert = {
  alert(title: string, message = '', buttons: AlertButton[] = [{text:'확인'}]) {
    show({title,message,buttons});
  },
};
async function copyFallback(text:string, primaryShare = false):Promise<void> {
  return new Promise(resolve=>show({title:'복사·공유',message:'아래 내용을 복사해서 친구에게 전달해 주세요.',copy:text,primaryShare,buttons:[{text:'닫기',onPress:resolve}]}));
}
export function shareFriendCode(text: string) { return copyFallback(text, true); }
async function writeClipboard(text:string) {
  let timer:ReturnType<typeof setTimeout>|undefined;
  try { await Promise.race([navigator.clipboard.writeText(text),new Promise<never>((_resolve,reject)=>{timer=setTimeout(()=>reject(new Error('Clipboard unavailable')),1500);})]); }
  finally {clearTimeout(timer);}
}
export async function copyText(text:string) {
  try { await writeClipboard(text); Alert.alert('복사 완료','클립보드에 복사했어요.'); }
  catch { await copyFallback(text); }
}
export const Share = {
  async share(content:{message?:string;url?:string;title?:string}) {
    const text=[content.message,content.url].filter(Boolean).join('\n');
    await copyFallback(text);return {action:'sharedAction'};
  },
};
const subscribe=(fn:()=>void)=>{listeners.add(fn);return()=>{listeners.delete(fn);};};
export function WebDialogs({ outside = false }: { outside?: boolean } = {}) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion(); // 6-5-6 (R656-12): Reduce Motion opens without the fade
  const dialog=useSyncExternalStore(subscribe,()=>current,()=>null);
  const [copyStatus,setCopyStatus]=useState('');
  if(!dialog)return null;
  // The betting confirmation stays with the game action styling.
  const allIn = dialog.title === '올인할까요?';
  const matte = outside || !allIn;
  const close=(button?:AlertButton)=>{setCopyStatus('');finish(button);};
  const cancel=()=>{const button=dialog.buttons.find(b=>b.style==='cancel');if(button||dialog.copy||dialog.buttons.length===1)close(button??dialog.buttons[0]);};
  const body = <><Text style={styles.text}>{dialog.message}</Text>
      {dialog.copy!==undefined&&<><TextInput accessibilityLabel="복사할 내용" multiline readOnly value={dialog.copy} style={styles.input}/>
        <TableButton matte={matte ? "secondary" : undefined} title="내용 복사" onPress={()=>{void writeClipboard(dialog.copy!).then(()=>setCopyStatus('복사했어요.')).catch(()=>setCopyStatus('내용을 선택한 뒤 직접 복사해 주세요.'));}} />
        {typeof navigator.share==='function'&&<TableButton matte={dialog.primaryShare ? "primary" : matte ? "secondary" : undefined} role={dialog.primaryShare ? "primary" : "secondary"} title="기기 공유" onPress={()=>{void navigator.share({text:dialog.copy}).catch(()=>setCopyStatus('공유를 완료하지 못했어요. 내용을 복사해 전달할 수 있어요.'));}} />}
        {!!copyStatus&&<Text accessibilityRole="status" style={styles.text}>{copyStatus}</Text>}</>}
    </>;
  return <Modal visible transparent animationType={reduced ? 'none' : 'fade'} onRequestClose={cancel}>
    <View testID="web-modal-overlay" style={[styles.overlay, !allIn && { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}><View testID="web-modal-panel" accessibilityViewIsModal accessibilityLabel={dialog.title} style={[styles.panel, !allIn && styles.commonPanel]}>
      <Text style={styles.title}>{dialog.title}</Text>
      {allIn ? body : <ScrollView testID="modal-scroll-body" style={styles.body} contentContainerStyle={styles.bodyContent}>{body}</ScrollView>}
      <View style={styles.row}>{dialog.buttons.map((button,i)=><TableButton key={i} actionMatte={allIn ? button.style === "destructive" ? "fold" : "neutral" : undefined} matte={matte ? button.style === "destructive" ? "danger" : "secondary" : undefined} role={button.style==='destructive'?'danger':'secondary'} title={button.text??'확인'} clickSound={!(allIn && button.style === 'destructive')} onPress={()=>close(button)} style={styles.button} />)}</View>
    </View></View>
  </Modal>;
}
const styles=StyleSheet.create({commonPanel:{padding:16,gap:12},body:{flexGrow:0,flexShrink:1},bodyContent:{gap:12},overlay:{flex:1,backgroundColor:'#000B',alignItems:'center',justifyContent:'center',padding:20},panel:{width:'100%',maxWidth:480,maxHeight:'90%',backgroundColor:outsideGame.panel,borderRadius:16,padding:20,gap:16},title:{...font('bold'), color:'#FAF6E9',fontSize:19},text:{...font('regular'), color:'#E8DBB9',fontSize:14},input:{...font('regular'), color:'#FAF6E9',backgroundColor:outsideGame.input,padding:12,minHeight:100,fontSize:16},row:{flexDirection:'row',justifyContent:'flex-end',gap:12},button:{minWidth:88}});

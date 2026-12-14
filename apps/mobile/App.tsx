import { BrandLoading } from './src/components/BrandLogo';
import { useBrandSplash } from './src/services/useBrandSplash';
import { useWebLayout } from './src/services/useWebLayout';
import { FriendsScreen } from './src/screens/FriendsScreen';
import { needsNickname, showAccountEntry } from './src/services/accountFlow';
import { useAccount } from './src/hooks/useAccount';
import { AccountScreen } from './src/screens/AccountScreen';
import { useGameAudio } from './src/hooks/useGameAudio';
import { useEffect, useState } from 'react';
import { BackHandler, Linking, Platform } from 'react-native';
import { Alert, WebDialogs } from './src/services/platformUI';
import { inviteCode } from './src/services/invite';
import { consumeInvite } from './src/services/consumeInvite';
import { LeaveRoomDialog } from './src/components/LeaveRoomDialog';
import { GameScreen } from './src/screens/GameScreen';
import { useTableMotion } from './src/hooks/useTableMotion';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useRoom } from './src/hooks/useRoom';
import HomeScreen from './src/screens/HomeScreen';
import { useDesignFonts } from './src/design/fonts';
import { LobbyScreen } from './src/screens/LobbyScreen';

function Screens() {
  const account = useAccount();
  const setup = needsNickname(account.profile);
  const room = useRoom(!account.loading && !!account.user && !!account.profile && !setup && !account.sessionBlocked ? account.user.id : null);
  const [roomOpen, setRoomOpen] = useState(true);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!room.room || !roomOpen) return false;
      setRoomOpen(false); return true;
    });
    return () => sub.remove();
  }, [room.room?.code, roomOpen]);
  function returnToRoom() { room.refresh(); setRoomOpen(true); }
  const [leaveRoomCode, setLeaveRoomCode] = useState<string | null>(null);
  useEffect(() => setLeaveRoomCode(null), [room.room?.code]);
  function leaveRoom() {
    setLeaveRoomCode(room.room?.code ?? null);
  }
  function confirmLeave() {
    setLeaveRoomCode(null);
    room.leave();
  }
  const [accountOpen,setAccountOpen] = useState(false);
  const [friendsOpen,setFriendsOpen] = useState(false);
  useEffect(()=>setFriendsOpen(false),[account.user?.id]);
  useEffect(()=>{if(account.user)setAccountOpen(false);},[account.user?.id]);
  const audio = useGameAudio(room.room?.holdem ?? null, room.playerId, room.status === 'connected', room.room?.nextHandAt, !!room.room, account.user?.id ?? null,
    room.status === 'connecting' || room.status === 'reconnecting');
  // 8-2: chip / all-in / rebuy motion, from the same room snapshots (display only).
  const motion = useTableMotion(room.room, room.status === 'connected', audio.presentation, audio.payoutStarted);
  const [incoming,setIncoming] = useState<string | null>(null);
  const [afterLeave,setAfterLeave] = useState<string | null>(null);
  const [invite,setInvite] = useState<{code:string} | undefined>();
  useEffect(() => {
    let mounted=true;
    const receive=(url:string | null)=>{ const code=inviteCode(url); if(!mounted)return;if(code)setIncoming(code);else if(url?.includes('/join/'))Alert.alert('초대 링크 확인','잘못된 초대 링크예요. 친구에게 8자리 방 코드를 다시 받아 주세요.'); };
    const sub=Linking.addEventListener('url',event=>receive(event.url));
    void Linking.getInitialURL().then(url=>receive(url ?? null)).catch(()=>{});
    return ()=>{mounted=false;sub.remove();};
  },[]);
  useEffect(() => {
    if(!incoming || account.loading || !account.profile || setup || account.sessionBlocked || !room.checked || room.status==='connecting' || room.status==='reconnecting') return;
    const code=incoming;
    if(!room.room && room.status!=='idle')return;
    setIncoming(null);
    consumeInvite();
    if(room.room?.code===code) { returnToRoom(); return; }
    if(room.room) Alert.alert('초대받은 방으로 이동할까요?', '현재 방을 나가면 진행 중인 패는 폴드됩니다.',[
      {text:'취소',style:'cancel'}, {text:'이동',onPress:()=>{setAfterLeave(code);room.leave();setRoomOpen(false);}},
    ]);
    else {setInvite({code});setRoomOpen(true);audio.prepareRoom();room.enter({type:'join',code,nickname:account.profile.display_name});}
  },[incoming,room.status,room.room?.code,room.checked,account.loading,account.profile,setup,account.sessionBlocked]);
  useEffect(()=>{if(afterLeave&&!room.room&&room.status==='idle'&&room.checked){setIncoming(afterLeave);setAfterLeave(null);}},[afterLeave,room.room,room.status,room.checked]);
  const seatActions = { onRequest: (seat: number, extraChips?: number) => room.requestSeat(seat, extraChips), onCancel: () => room.cancelSeatRequest(), onResolve: (id: string, approve: boolean) => room.resolveSeatRequest(id, approve), onStandUp: () => room.standUp() };
  const rebuyActions = { onRequest: (amount: number) => room.requestRebuy(amount), onCancel: () => room.cancelRebuyRequest(), onResolve: (id: string, approve: boolean) => room.resolveRebuyRequest(id, approve) };
  // Seats are picked on the table; stand-up, chips, invites, approvals and the ranking live in the left menu.
  const social = { chat: room.chat, reactions: room.reactions, rabbit: room.rabbit, sendChat: room.sendChat, loadOlderChat: room.loadOlderChat,
    react: room.react, reactionReady: room.reactionReady, rabbitHunt: room.rabbitHunt, showCard: room.showCard, setShownCards: room.setShownCards,
    reviewDetails: room.reviewDetails, requestReview: room.requestReview,
    releaseReview: room.releaseReview, reviewFailed: room.reviewFailed };
  const roomActions = { onRequestSeat: seatActions.onRequest, onCancelSeat: seatActions.onCancel, onResolveSeat: seatActions.onResolve, onStandUp: seatActions.onStandUp, onTransferHost: (playerId: string) => room.transferHost(playerId),
    onRequestRebuy: rebuyActions.onRequest, onCancelRebuy: rebuyActions.onCancel, onResolveRebuy: rebuyActions.onResolve };
  if(showAccountEntry({hasRoom:!!room.room && roomOpen,configured:account.configured,loading:account.loading,user:!!account.user,profile:!!account.profile,setup,blocked:account.sessionBlocked,opened:accountOpen})) return <><StatusBar style="light"/><AccountScreen account={account} setup={setup} onClose={()=>{account.clearMessage();setAccountOpen(false);}} /><WebDialogs outside /></>;
  if(friendsOpen && account.profile && (!room.room || !roomOpen)) return <><StatusBar style="light"/><FriendsScreen profile={account.profile} onClose={()=>setFriendsOpen(false)}/><WebDialogs outside /></>;
  return <>
    <StatusBar style="light" />
    {roomOpen && room.room?.holdem ? <GameScreen audio={audio} motion={motion} room={room.room} playerId={room.playerId} connected={room.status === 'connected'} error={room.error} onLeave={leaveRoom} onReset={room.resetChips} onAct={room.act} onRevealRiver={room.revealRiver} onPreAction={room.preAction} social={social} {...roomActions} /> : roomOpen && room.room ? <LobbyScreen key={`${account.user?.id}:${room.room.code}`} onRetry={room.refresh} onHome={()=>setRoomOpen(false)} room={room.room} playerId={room.playerId} connected={room.status === 'connected'} error={room.error} onLeave={leaveRoom} onStart={room.startHand} onSettings={room.updateSettings} social={social} {...roomActions} />
      : <HomeScreen phase={room.phase} notice={room.notice} onDismissNotice={room.clearNotice} activeRoom={room.room} playerId={room.playerId} connected={room.status === 'connected'} onReturn={returnToRoom} onLeave={leaveRoom} onRetry={room.refresh} onFriends={()=>setFriendsOpen(true)} accountName={account.profile?.display_name} onAccount={()=>setAccountOpen(true)} invite={invite} onCancel={room.cancel} onEnter={request=>{if(!account.user||!account.profile||setup||account.sessionBlocked){setAccountOpen(true);return;}setRoomOpen(true);audio.prepareRoom();room.enter(request);}} busy={room.status === 'connecting' || room.status === 'reconnecting'} error={room.error} />}
    {leaveRoomCode && leaveRoomCode === room.room?.code && <LeaveRoomDialog onCancel={() => setLeaveRoomCode(null)} onConfirm={confirmLeave} />}
    <WebDialogs outside={!(roomOpen && room.room)} />
  </>;
}
export default function App() {
  useWebLayout();
  // Table Mate typefaces (local files). Native waits briefly; web swaps in without blocking.
  const fontsReady = useDesignFonts();
  useBrandSplash(fontsReady);
  if (!fontsReady) return <BrandLoading />;
  return <SafeAreaProvider><Screens /></SafeAreaProvider>;
}

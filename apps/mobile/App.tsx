import { BrandLoading } from './src/components/BrandLogo';
import { useBrandSplash } from './src/services/useBrandSplash';
import { useWebLayout } from './src/services/useWebLayout';
import { FriendsScreen } from './src/screens/FriendsScreen';
import { needsNickname, showAccountEntry } from './src/services/accountFlow';
import { useAccount } from './src/hooks/useAccount';
import { AccountScreen } from './src/screens/AccountScreen';
import { useGameAudio } from './src/hooks/useGameAudio';
import { useEffect, useRef, useState, type ReactNode } from 'react';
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
import { PresenceProvider, usePresence } from './src/hooks/usePresence';
import { GameInviteDialog } from './src/components/GameInviteDialog';
import type { PresenceAnswer } from './src/services/presenceClient';

// 9-1: why an accepted invite could not be used (a decline needs no message).
const INVITE_REFUSED: Record<string, string> = {
  expired: '초대 시간이 지났어요.', unavailable: '초대가 더 이상 유효하지 않아요.', not_friend: '친구인 사용자만 초대로 입장할 수 있어요.',
  busy: '이미 다른 방에 있어요.', full: '방이 가득 찼어요.',
};

function Screens() {
  const account = useAccount();
  const setup = needsNickname(account.profile);
  const signedIn = !account.loading && !!account.user && !!account.profile && !setup && !account.sessionBlocked ? account.user.id : null;
  const room = useRoom(signedIn);
  // 9-1 R2 (R1-01): an accepted invite enters with a join that carries only the invite id (the app is never told the
  // room code before it is in); the server checks the invite and the friendship again and runs the existing join path
  // (capacity, unseated entry, seat approval).
  const presence = usePresence(signedIn, (answer: PresenceAnswer) => {
    if (answer.outcome === 'join') setInvited({ inviteId: answer.inviteId });
    else if (INVITE_REFUSED[answer.outcome]) Alert.alert('게임 초대', INVITE_REFUSED[answer.outcome]);
  });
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
  const [invited,setInvited] = useState<{inviteId:string} | null>(null);
  /** An invite join in progress: its refusal is shown like the other invite answers. */
  const inviteEntry = useRef(false);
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
  // 9-1 R1: an invite never leaves another room (its seat and chips stay); the server refuses such a join as well.
  useEffect(() => {
    if(!invited || account.loading || !account.profile || setup || account.sessionBlocked || !room.checked || room.status==='connecting' || room.status==='reconnecting') return;
    // Same states as an ordinary entry (RoomClient.enter): idle, or after a refused/ended attempt.
    if(!room.room && room.status!=='idle' && room.status!=='error' && room.status!=='disconnected')return;
    const target=invited;
    setInvited(null);
    if(room.room) { Alert.alert('게임 초대','이미 다른 방에 있어요.'); return; }
    inviteEntry.current=true;setRoomOpen(true);audio.prepareRoom();
    room.enter({type:'joinInvite',nickname:account.profile.display_name,inviteId:target.inviteId});
  },[invited,room.status,room.room?.code,room.checked,account.loading,account.profile,setup,account.sessionBlocked]);
  useEffect(()=>{
    if(!inviteEntry.current)return;
    if(room.room){inviteEntry.current=false;return;}
    if(room.status==='error'&&room.error){inviteEntry.current=false;Alert.alert('게임 초대',room.error);}
  },[room.room,room.status,room.error]);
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
  const wrap = (node: ReactNode) => <PresenceProvider value={presence}>{node}<GameInviteDialog hidden={!!room.room} /></PresenceProvider>;
  if(showAccountEntry({hasRoom:!!room.room && roomOpen,configured:account.configured,loading:account.loading,user:!!account.user,profile:!!account.profile,setup,blocked:account.sessionBlocked,opened:accountOpen})) return wrap(<><StatusBar style="light"/><AccountScreen account={account} setup={setup} onClose={()=>{account.clearMessage();setAccountOpen(false);}} /><WebDialogs outside /></>);
  if(friendsOpen && account.profile && (!room.room || !roomOpen)) return wrap(<><StatusBar style="light"/><FriendsScreen profile={account.profile} onClose={()=>setFriendsOpen(false)}/><WebDialogs outside /></>);
  return wrap(<>
    <StatusBar style="light" />
    {roomOpen && room.room?.holdem ? <GameScreen audio={audio} motion={motion} room={room.room} playerId={room.playerId} connected={room.status === 'connected'} error={room.error} onLeave={leaveRoom} onReset={room.resetChips} onAct={room.act} onRevealRiver={room.revealRiver} onPreAction={room.preAction} social={social} {...roomActions} /> : roomOpen && room.room ? <LobbyScreen key={`${account.user?.id}:${room.room.code}`} onRetry={room.refresh} onHome={()=>setRoomOpen(false)} room={room.room} playerId={room.playerId} connected={room.status === 'connected'} error={room.error} onLeave={leaveRoom} onStart={room.startHand} onSettings={room.updateSettings} social={social} {...roomActions} />
      : <HomeScreen phase={room.phase} notice={room.notice} onDismissNotice={room.clearNotice} activeRoom={room.room} playerId={room.playerId} connected={room.status === 'connected'} onReturn={returnToRoom} onLeave={leaveRoom} onRetry={room.refresh} onFriends={()=>setFriendsOpen(true)} accountName={account.profile?.display_name} onAccount={()=>setAccountOpen(true)} invite={invite} onCancel={room.cancel} onEnter={request=>{if(!account.user||!account.profile||setup||account.sessionBlocked){setAccountOpen(true);return;}setRoomOpen(true);audio.prepareRoom();room.enter(request);}} busy={room.status === 'connecting' || room.status === 'reconnecting'} error={room.error} />}
    {leaveRoomCode && leaveRoomCode === room.room?.code && <LeaveRoomDialog onCancel={() => setLeaveRoomCode(null)} onConfirm={confirmLeave} />}
    <WebDialogs outside={!(roomOpen && room.room)} />
  </>);
}
export default function App() {
  useWebLayout();
  // Table Mate typefaces (local files). Native waits briefly; web swaps in without blocking.
  const fontsReady = useDesignFonts();
  useBrandSplash(fontsReady);
  if (!fontsReady) return <BrandLoading />;
  return <SafeAreaProvider><Screens /></SafeAreaProvider>;
}

// 7-3 host crown / host transfer: the real LobbyScreen (waiting room) with a synthetic room. Verification fixture only, not an app route.
// URL: ?host=me|p1|p2|w1 (default p1) &seats=6|10 &full=1 (every seat taken, long names) &w1name=… (spectator nickname)
// A host transfer from the menu (onTransferHost) moves room.hostId locally, as the server's next snapshot would;
// window.setHost(id) stands in for an automatic succession.
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { LobbyScreen } from '../../../../apps/mobile/src/screens/LobbyScreen';
import { WebDialogs } from '../../../../apps/mobile/src/services/platformUI';

const q = new URLSearchParams(location.search);
const noop = () => {};
const maxPlayers = Number(q.get('seats') ?? 6);
const NAMES = ['나', '아주긴닉네임플레이어', '민수', 'VeryLongNickname_01', '지훈', '서연', '하은', '도운', '유나', '태오'];
const players = q.get('full') === '1'
  ? NAMES.slice(0, maxPlayers).map((nickname, i) => ({ id: i ? `p${i}` : 'me', nickname, connected: i !== 2, ...(i === 2 ? { seatHeldUntil: Date.now() + 120_000 } : {}), seat: i, stack: 100_000 + i * 12_345 }))
  : [{ id: 'me', nickname: '나', connected: true, seat: 0, stack: 100_000 },
     { id: 'p1', nickname: '아주긴닉네임플레이어', connected: true, seat: 2, stack: 1_234_567 },
     { id: 'p2', nickname: '민수', connected: false, seatHeldUntil: Date.now() + 120_000, seat: 4, stack: 98_000 }];
players.push({ id: 'w1', nickname: q.get('w1name') ?? '관전친구', connected: true, seat: null, stack: 100_000 });
window.actions = [];
function Fixture() {
  const [hostId, setHostId] = useState(q.get('host') ?? 'p1');
  window.setHost = setHostId;
  const room = {
    code: 'ABCD2345', game: 'holdem', hostId, maxPlayers, seatCount: maxPlayers, chatSession: 'chat-1', hostTransfer: true,
    settings: { startingChips: 100_000, smallBlind: 100, bigBlind: 200, turnSeconds: 30 }, seatRequests: [], rebuyRequests: [], players,
  };
  return <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: innerWidth, height: innerHeight }, insets: { top: 0, bottom: 0, left: 0, right: 0 } }}>
    <LobbyScreen room={room} playerId="me" connected error={null} onHome={noop} onRetry={noop} onLeave={noop} onStart={noop}
      onSettings={async () => {}} onRequestSeat={noop} onCancelSeat={noop} onResolveSeat={noop} onStandUp={noop}
      onTransferHost={id => { window.actions.push(['transferHost', id]); setHostId(id); }} />
    <WebDialogs />
  </SafeAreaProvider>;
}
createRoot(document.getElementById('root')).render(<Fixture />);

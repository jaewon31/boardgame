// LOCAL E2E ONLY. Bundled exclusively by scripts/test-game-e2e.cjs; never imported by the app.
// The harness replaces `authClient` and `serverUrl` at bundle time and serves this page on
// 127.0.0.1 next to a local game server. Everything below is the real web app code path:
// useRoom (RoomClient/WebSocket) → useGameAudio (SoundEvents/CardPresentation/AudioScheduler/expo-audio)
// → LobbyScreen/GameScreen, wired the same way as App.tsx.
import { useWebLayout } from '../../src/services/useWebLayout';
import HomeScreen from '../../src/screens/HomeScreen';
import { createRoot } from 'react-dom/client';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useRoom } from '../../src/hooks/useRoom';
import { useGameAudio } from '../../src/hooks/useGameAudio';
import { GameScreen } from '../../src/screens/GameScreen';
import { useTableMotion } from '../../src/hooks/useTableMotion';
import { LobbyScreen } from '../../src/screens/LobbyScreen';
import { WebDialogs } from '../../src/services/platformUI';
import { uiClick } from '../../src/services/uiSound';

const identity = window.__friendsTableE2E;

function E2EApp() {
  useWebLayout();
  const room = useRoom(identity?.accountId ?? null);
  const audio = useGameAudio(room.room?.holdem ?? null, room.playerId, room.status === 'connected', room.room?.nextHandAt, !!room.room);
  const motion = useTableMotion(room.room, room.status === 'connected', audio.presentation, audio.payoutStarted);
  // 8-2 R3 (C82-F02): read-only record of the award flights drawn (amount = chip picture input), for the E2E.
  useEffect(() => {
    const drawn = (window.__awardFlights ??= {});
    for (const b of motion.batches) for (const f of b.flights) if (f.kind === 'award') drawn[f.id] = { handId: b.handId, playerId: f.playerId, amount: f.amount, pot: f.pot };
  }, [motion]);
  // Read-only view for the test driver plus the same commands the app's buttons call.
  useEffect(() => {
    window.e2e = { room, audio, enter: request => room.enter(request), revealRiver: id => room.revealRiver(id), resetChips: () => room.resetChips(),
      setMuted: value => audio.setMuted(value),
      // 8-1: UI click counters (played / skipped / created), read-only diagnostics for scripts/test-sound-8-1-e2e.cjs.
      uiClick: () => ({ played: uiClick.played, skipped: uiClick.skipped, created: uiClick.created, active: uiClick.active }) };
  });
  if (!identity) return <div>E2E identity missing</div>;
  // Seat wiring mirrors App.tsx.
  const seats = { onRequest: (seat, extraChips) => room.requestSeat(seat, extraChips), onCancel: () => room.cancelSeatRequest(), onResolve: (id, approve) => room.resolveSeatRequest(id, approve), onStandUp: () => room.standUp() };
  const rebuys = { onRequest: amount => room.requestRebuy(amount), onCancel: () => room.cancelRebuyRequest(), onResolve: (id, approve) => room.resolveRebuyRequest(id, approve) };
  // FT-FEAT-011 social wiring, same as App.tsx.
  const social = { chat: room.chat, reactions: room.reactions, rabbit: room.rabbit, sendChat: room.sendChat, loadOlderChat: room.loadOlderChat,
    react: room.react, reactionReady: room.reactionReady, rabbitHunt: room.rabbitHunt, showCard: room.showCard, setShownCards: room.setShownCards,
    reviewDetails: room.reviewDetails, requestReview: room.requestReview,
    releaseReview: room.releaseReview, reviewFailed: room.reviewFailed };
  const actions = { onRequestSeat: seats.onRequest, onCancelSeat: seats.onCancel, onResolveSeat: seats.onResolve, onStandUp: seats.onStandUp,
    onRequestRebuy: rebuys.onRequest, onCancelRebuy: rebuys.onCancel, onResolveRebuy: rebuys.onResolve };
  if (room.room?.holdem) return <GameScreen audio={audio} motion={motion} room={room.room} playerId={room.playerId} connected={room.status === 'connected'} error={room.error}
    onLeave={room.leave} onReset={room.resetChips} onAct={room.act} onRevealRiver={room.revealRiver} onPreAction={room.preAction} social={social} {...actions} />;
  if (room.room) return <LobbyScreen room={room.room} playerId={room.playerId} connected={room.status === 'connected'} error={room.error}
    onLeave={room.leave} onHome={() => {}} onRetry={room.refresh} onStart={room.startHand} onSettings={room.updateSettings}
    social={social} {...actions} />;
  return <HomeScreen phase="NO_ROOM" onEnter={room.enter} busy={false} error={room.error} accountName={identity?.nickname ?? "방장"} />;
}

createRoot(document.getElementById('root')).render(<SafeAreaProvider><E2EApp /><WebDialogs /></SafeAreaProvider>);

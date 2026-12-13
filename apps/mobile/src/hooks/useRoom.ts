import { logRecord } from '@boardgame/shared';
import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import { authClient } from '../services/authClient';
import { createSessionStore } from '../services/sessionStore';
import { watchRoomLifecycle } from '../services/roomLifecycle';
import { useEffect, useRef, useState } from 'react';
import type { RoomSettings, EntryRequest, PokerAction, ReactionId } from '@boardgame/shared';
import { RoomClient, emptyState, type RoomState } from '../services/RoomClient';
import { roomPhase, roomStateForAccount } from '../services/roomView';
import { getServerUrl } from '../services/serverUrl';

export function useRoom(accountId: string | null) {
  const [snapshot, setSnapshot] = useState<{accountId: string | null; state: RoomState}>({ accountId: null, state: emptyState });
  const client = useRef<{accountId: string; connection: RoomClient} | null>(null);
  useEffect(() => {
    if (!accountId) return;
    let active = true;
    const endpoint = getServerUrl();
    const connection = new RoomClient(endpoint, state => {
      if (active) setSnapshot({ accountId, state });
    }, {}, createSessionStore(endpoint));
    // Same SHA-256 prefix as the server: compare identities without logging UUIDs/JWTs.
    void digestStringAsync(CryptoDigestAlgorithm.SHA256, accountId).then(hash => {
      if (active) console.info(JSON.stringify(logRecord({event: 'client_account', clientId: connection.diagnosticId, accountRef: hash.slice(0, 16)})));
    }).catch(() => {});
    connection.accessToken = async () => {
      const result = await authClient?.auth.getSession();
      const session = result?.data.session;
      if (!active || session?.user.id !== accountId || !session.access_token) throw Error('AUTH_REQUIRED');
      return session.access_token;
    };
    // FT-BUG-033: one refresh after the server asked to check the login again (4004). Supabase single-flights
    // refreshes; this only refuses a missing session, another account, or a hook that is gone (logout/account change).
    connection.refreshAccessToken = async () => {
      const result = await authClient?.auth.refreshSession();
      const session = result?.data.session;
      if (!active || result?.error || session?.user.id !== accountId || !session.access_token) throw Error('AUTH_REQUIRED');
    };
    client.current = { accountId, connection };
    const stopLifecycle=watchRoomLifecycle(connection);
    void connection.restore();
    return () => { active = false; stopLifecycle(); connection.dispose(); client.current = null; };
  }, [accountId]);
  // Mask old account data synchronously, before the new effect has run.
  const state = roomStateForAccount(accountId, snapshot);
  const current = () => client.current?.accountId === accountId ? client.current.connection : null;
  return {
    ...state, phase: roomPhase(state),
    enter: (request: EntryRequest) => current()?.enter(request),
    updateSettings: (settings: RoomSettings, revision?: number) => current()?.updateSettings(settings, revision) ?? Promise.reject(new Error('서버에 연결해 주세요.')),
    startHand: () => current()?.startHand(),
    revealRiver: (handId: string) => current()?.revealRiver(handId),
    resetChips: () => current()?.resetChips(),
    requestSeat: (seat: number, extraChips?: number) => current()?.requestSeat(seat, extraChips),
    cancelSeatRequest: () => current()?.cancelSeatRequest(),
    resolveSeatRequest: (requestId: string, approve: boolean) => current()?.resolveSeatRequest(requestId, approve),
    standUp: () => current()?.standUp(),
    transferHost: (playerId: string) => current()?.transferHost(playerId),
    requestRebuy: (amount: number) => current()?.requestRebuy(amount),
    cancelRebuyRequest: () => current()?.cancelRebuyRequest(),
    resolveRebuyRequest: (requestId: string, approve: boolean) => current()?.resolveRebuyRequest(requestId, approve),
    act: (action: PokerAction, amount?: number) => current()?.act(action, amount),
    preAction: (action: 'fold' | 'check' | 'callAny' | null) => current()?.preAction(action),
    // FT-FEAT-011 social and post-hand requests (the server decides).
    sendChat: (text: string) => current()?.sendChat(text) ?? false,
    loadOlderChat: () => current()?.loadOlderChat(),
    react: (kind: ReactionId, targetId?: string) => current()?.react(kind, targetId) ?? false,
    reactionReady: () => current()?.reactionReady() ?? false,
    rabbitHunt: () => current()?.rabbitHunt(),
    showCard: (index: 0 | 1) => current()?.showCard(index),
    setShownCards: (indexes: (0 | 1)[], shown: boolean) => current()?.setShownCards(indexes, shown),
    requestReview: (handId: string) => current()?.requestReview(handId),
    releaseReview: () => current()?.releaseReview(),
    refresh: () => current()?.refresh(),
    cancel: () => current()?.cancel(),
    clearNotice: () => current()?.clearNotice(),
    leave: () => current()?.leave(),
  };
}

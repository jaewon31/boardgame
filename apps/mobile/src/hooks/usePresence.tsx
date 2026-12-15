// 9-1: one presence connection for the signed-in account (friend statuses and direct game invites), shared by the
// friends screen, the invite menu and the invite card through PresenceContext. Off (initialPresence) without an
// account; on native it leaves while the app is in the background (web keeps it: a hidden tab is still signed in).
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import { authClient } from '../services/authClient';
import { getServerUrl } from '../services/serverUrl';
import { PresenceClient, initialPresence, type PresenceAnswer, type PresenceState } from '../services/presenceClient';

export interface PresenceApi extends PresenceState {
  /** The signed-in account this state belongs to (null = off). */
  accountId: string | null;
  invite: (friendId: string) => boolean;
  respond: (inviteId: string, accept: boolean) => boolean;
  forget: (inviteId: string) => void;
  sync: () => void;
}
const idle: PresenceApi = { ...initialPresence, accountId: null, invite: () => false, respond: () => false, forget: () => {}, sync: () => {} };
const PresenceContext = createContext<PresenceApi>(idle);
export const usePresenceContext = () => useContext(PresenceContext);
export function PresenceProvider({ value, children }: { value: PresenceApi; children: ReactNode }) {
  return <PresenceContext.Provider value={value}>{children}</PresenceContext.Provider>;
}

export function usePresence(accountId: string | null, onAnswer: (answer: PresenceAnswer) => void): PresenceApi {
  const [state, setState] = useState<{ accountId: string | null; value: PresenceState }>({ accountId: null, value: initialPresence });
  const client = useRef<PresenceClient | null>(null);
  const answer = useRef(onAnswer);
  answer.current = onAnswer;
  useEffect(() => {
    if (!accountId) return;
    let active = true;
    const token = async () => {
      const session = (await authClient?.auth.getSession())?.data.session;
      if (!active || session?.user.id !== accountId || !session.access_token) throw Error('AUTH_REQUIRED');
      return session.access_token;
    };
    const refresh = async () => {
      const result = await authClient?.auth.refreshSession();
      if (!active || result?.error || result?.data.session?.user.id !== accountId) throw Error('AUTH_REQUIRED');
    };
    const connection = new PresenceClient(getServerUrl(), token, value => { if (active) setState({ accountId, value }); }, refresh);
    connection.onAnswer = result => { if (active) answer.current(result); };
    client.current = connection;
    connection.start();
    const sub = Platform.OS === 'web' ? undefined : AppState.addEventListener('change', next => {
      if (next === 'active') connection.start(); else if (next === 'background') connection.stop();
    });
    return () => { active = false; sub?.remove(); connection.dispose(); client.current = null; };
  }, [accountId]);
  // Another account's state is never shown, even for the render before the effect runs.
  const value = state.accountId === accountId && accountId ? state.value : initialPresence;
  const current = () => client.current;
  return {
    ...value, accountId,
    invite: friendId => current()?.invite(friendId) ?? false,
    respond: (inviteId, accept) => current()?.respond(inviteId, accept) ?? false,
    forget: inviteId => current()?.forget(inviteId),
    sync: () => current()?.sync(),
  };
}

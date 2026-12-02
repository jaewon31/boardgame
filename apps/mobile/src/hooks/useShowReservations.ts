import { useCallback, useEffect, useRef, useState } from 'react';
import type { LobbyRoom } from '@boardgame/shared';
import * as settingsStorage from '../services/settingsStorage';
import { canShowCard, cardVisibilitySupported, chosenOpen, forcedPublic } from '../services/social';
import { canReserve, readReserve, reserveKey, RESERVE_STORAGE_KEY, writeReserve } from '../services/showReserve';

type Pair = [boolean, boolean];
export interface ShowSend { showCard: (index: 0 | 1) => void; setShownCards?: (indexes: (0 | 1)[], shown: boolean) => void }

/**
 * FT-UI-026: my cards' "show" state for the current hand (services/showReserve).
 * - Folded, hand running: `toggle(i)` flips the local reservation (nothing is sent; others see nothing; kept in storage
 *   for a reload).
 * - Hand settled: the still-reserved cards are sent once as ONE event (both cards = one request = one flip sound), then
 *   the stored reservation is dropped (the server owns the state from here).
 * - After that, until the next hand, `tap(i)` shows a hidden card or hides a shown one (one event per touch). The
 *   server state is the truth: `cards` only carries what I asked for until the snapshot confirms it, so rapid touches
 *   follow my last intent and a repeated request changes nothing on the server.
 * Older servers (no `cardVisibility`) keep the per-card showCard request and have no hiding.
 * A new hand clears everything; a late request for an old hand is refused by the server (handId).
 */
export function useShowReservations(room: LobbyRoom, playerId: string | null, connected: boolean, enabled: boolean, send: ShowSend) {
  const hand = room.holdem, me = hand?.players.find(p => p.id === playerId);
  const key = hand && playerId ? reserveKey(playerId, room.code, hand.id) : null;
  const [state, setState] = useState<{ key: string | null; loaded: boolean; cards: Pair }>({ key: null, loaded: false, cards: [false, false] });
  const batched = useRef<string | null>(null);
  /** Last show / hide I asked for per card, until the server snapshot matches it. */
  const pending = useRef(new Map<number, boolean>());
  const sendRef = useRef(send);
  sendRef.current = send;
  const cards: Pair = state.key === key ? state.cards : [false, false];
  const supported = cardVisibilitySupported(room) && !!send.setShownCards;
  const settled = !!hand && hand.street === 'complete';
  // Restore this hand's reservation after a reload; a stale entry (other hand / room / player) is dropped.
  useEffect(() => {
    pending.current.clear();
    setState({ key, loaded: false, cards: [false, false] });
    if (!key) return;
    let live = true;
    void settingsStorage.getItemAsync(RESERVE_STORAGE_KEY).then(raw => {
      if (!live) return;
      const saved = readReserve(raw, key, Date.now());
      setState(s => s.key === key ? { key, loaded: true, cards: saved ?? s.cards } : s);
      if (!saved && raw) void settingsStorage.deleteItemAsync(RESERVE_STORAGE_KEY).catch(() => {});
    }).catch(() => { if (live) setState(s => s.key === key ? { ...s, loaded: true } : s); });
    return () => { live = false; };
  }, [key]);
  const reserving = enabled && canReserve(hand, me);
  const toggle = useCallback((i: 0 | 1) => {
    if (!reserving || !key) return;
    const next: Pair = i ? [cards[0], !cards[1]] : [!cards[0], cards[1]];
    setState({ key, loaded: true, cards: next });
    const write = next[0] || next[1] ? settingsStorage.setItemAsync(RESERVE_STORAGE_KEY, writeReserve(key, next, Date.now())) : settingsStorage.deleteItemAsync(RESERVE_STORAGE_KEY);
    void write.catch(() => {});
  }, [reserving, cards, key]);
  // Settlement: the reserved cards go out once, as one event.
  useEffect(() => {
    if (!enabled || !connected || !settled || !hand || !me?.cards || !state.loaded || state.key !== key || batched.current === hand.id) return;
    batched.current = hand.id;
    const indexes = ([0, 1] as const).filter(i => cards[i] && canShowCard(room, playerId, i));
    if (cards[0] || cards[1]) void settingsStorage.deleteItemAsync(RESERVE_STORAGE_KEY).catch(() => {});
    if (!indexes.length) return;
    for (const i of indexes) pending.current.set(i, true);
    if (supported) sendRef.current.setShownCards!(indexes, true);
    else for (const i of indexes) sendRef.current.showCard(i);
  });
  // Drop a pending intent once the server shows it.
  useEffect(() => {
    if (!me || !hand) return;
    for (const [i, want] of pending.current) if (chosenOpen(me, hand, i) === want) pending.current.delete(i);
  });
  const open = (i: 0 | 1) => !!me && !!hand && chosenOpen(me, hand, i);
  /** A settled hand's own card I may show or hide by touch now. */
  const canTap = useCallback((i: 0 | 1) => {
    if (!enabled || !connected || !settled || !hand || !me || !me.cards?.[i] || forcedPublic(me, hand)) return false;
    return supported ? true : canShowCard(room, playerId, i);
  }, [enabled, connected, settled, hand, me, supported, room, playerId]);
  const tap = useCallback((i: 0 | 1) => {
    if (!canTap(i) || !key) return;
    const now = pending.current.get(i) ?? open(i);
    if (!supported) {
      if (now) return; // older server: no hiding
      pending.current.set(i, true); sendRef.current.showCard(i);
    } else {
      pending.current.set(i, !now); sendRef.current.setShownCards!([i], !now);
    }
    setState(s => s.key === key ? { ...s, cards: i ? [s.cards[0], !now] : [!now, s.cards[1]] } : s);
  }, [canTap, key, supported, me, hand]);
  return { cards, reserving, toggle, tap, canTap };
}

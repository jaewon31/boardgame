// FT-UI-026: a folded player's "show this card after the hand" choice. It stays on this device only: nothing is sent
// while the hand runs (the server would refuse it anyway), and at settlement the still-chosen cards are shown as one event
// (setShownCards; per-card showCard on older servers). Storage keeps one entry (player | room | hand → two flags, no card values); any other
// hand's entry is stale and replaced. Another device does not see the choice (out of scope).

export const RESERVE_STORAGE_KEY = 'table-show-reserve';
/** An entry older than this is ignored even for the same key (a hand never lasts this long). */
export const RESERVE_TTL_MS = 6 * 60 * 60 * 1000;
export type ShowReserve = { key: string; cards: [boolean, boolean]; at: number };

export const reserveKey = (playerId: string, roomCode: string, handId: string) => `${playerId}|${roomCode}|${handId}`;

export function validReserve(value: string): boolean {
  try {
    const v = JSON.parse(value);
    return !!v && typeof v === 'object' && typeof v.key === 'string' && v.key.length > 0 && v.key.length <= 200
      && Array.isArray(v.cards) && v.cards.length === 2 && v.cards.every((c: unknown) => typeof c === 'boolean')
      && typeof v.at === 'number' && Number.isFinite(v.at) && Object.keys(v).length === 3;
  } catch { return false; }
}
/** The saved flags for `key`, or null when the entry is missing, malformed, for another hand or too old. */
export function readReserve(raw: string | null | undefined, key: string, now: number): [boolean, boolean] | null {
  if (!raw || !validReserve(raw)) return null;
  const v = JSON.parse(raw) as ShowReserve;
  return v.key === key && now - v.at >= 0 && now - v.at < RESERVE_TTL_MS ? [v.cards[0], v.cards[1]] : null;
}
export const writeReserve = (key: string, cards: [boolean, boolean], now: number) => JSON.stringify({ key, cards, at: now } satisfies ShowReserve);

/** Folded during a running hand: the card is a reservation toggle (local only). */
export const canReserve = (hand: { street: string } | null | undefined, me: { folded: boolean; cards?: unknown[] | null } | undefined) =>
  !!hand && hand.street !== 'complete' && !!me && me.folded && me.cards?.length === 2;


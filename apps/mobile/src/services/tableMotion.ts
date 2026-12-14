import type { HandPlayer, HoldemView, LobbyRoom } from '@boardgame/shared';
import type { CardPresentationState } from './cardPresentation';

// 8-2 (FT-ANIM-005~009 · 006 · 013): chip and all-in motion, derived from two consecutive authoritative snapshots.
// Display only. The table always draws the server state at once (stacks, bet pills, POT); these motions only play
// over it. Every amount, winner and refund comes from the snapshot as the server sent it: nothing here decides who
// won or how much anyone gets, and a snapshot without the needed fields simply has no motion.
//  • A first snapshot, a reconnect, a return from the background or another room is a restore: no motion.
//  • An older or repeated snapshot (hand number / revision not newer) never plays anything again.
//  • 8-2 R1 (AN82-01): the server settles a hand in the same snapshot that shows the river and the showdown cards, so a
//    payout never starts from that snapshot alone. It waits until the cards are on this screen (the client's card
//    presentation) and the winner look has been visible for a moment; a win without showdown does not wait for a board.
//  • 8-2 R1 (AN82-02): chips go to the pot only when the server ends the betting round (a new street or the end of the
//    hand); a bet, a raise or a call with players still to act only moves chips to the bettor's own bet spot. When an
//    all-in runout starts, the part of a bet nobody called (the server's confirmed return, potDisplay.refunds) goes
//    back to its owner instead of into the pot, and is not shown again when the hand is settled.

/** Motion lengths (ms): 8-2 R1 (AN82-03·04, user approved). */
export const MOTION_MS = { bet: 120, collect: 150, award: 220, allIn: 1000, rebuy: 250 } as const;
/** ALL IN splash and seat light (1,000 ms): in 150 ms, hold 650 ms, out 200 ms (fractions of the length). */
export const ALL_IN_KEYS = { in: 0.15, out: 0.8 } as const;
/** Showdown: the payout starts this long after the last card is fully on screen (the WINNER look is seen first). */
export const SHOWDOWN_HOLD_MS = 400;
/** Upper bound of a batch's life in the state (a payout may wait for the river card before it starts). */
export const MOTION_KEEP_MS = 2000;

export type MotionPoint = 'seat' | 'bet' | 'pot';
export interface Flight {
  id: string;
  kind: 'bet' | 'collect' | 'award' | 'refund';
  playerId: string;
  /** Chip picture only (denominations of this amount, a capped number of chips); never shown as a number. */
  amount: number;
  from: MotionPoint; to: MotionPoint;
  /** Start after the batch begins, and length (ms). */
  delay: number; duration: number;
  /** Shown at its start point during the delay (a bet pill that just disappeared) or only from its start. */
  early: boolean;
  /** Award: index of the settled pot (main pot 0, side pots after it). */
  pot?: number;
}
export interface MotionBatch {
  /** `${handId}:${revision}`: one batch per new snapshot. */
  id: string; handId: string; startedAt: number;
  /** Street bet of each player for this batch's bet spots (the pills as they were before the street closed). */
  bets: Record<string, number>;
  flights: Flight[];
  /** A started payout (8-2 R2): the moment it starts (page clock), also when it has no chips to draw. */
  payoutAt?: number;
}
export interface PanelFlash { id: string; playerId: string; kind: 'allIn' | 'rebuy'; startedAt: number; durationMs: number }
/** `from` (8-2 R2, UX-R2): opacity it starts at when it replaces a splash still on screen (no fade to nothing and back). */
export interface AllInSplash { id: string; playerId: string; startedAt: number; durationMs: number; from?: number }
export interface MotionUpdate { batch: MotionBatch | null; flashes: PanelFlash[]; splash: AllInSplash | null }
/** What the screen shows of a hand's cards (the client's card presentation). */
export type CardsOnScreen = Pick<CardPresentationState, 'handId' | 'boardCount' | 'board' | 'holePending'>;
/** A settled hand's payout, waiting until it may start (once per hand). */
export interface PendingPayout {
  id: string; handId: string;
  /** More than one player still in: the cards are shown down first. */
  showdown: boolean;
  /** Board cards the settled hand has (all of them must be on screen). */
  boardCount: number;
  /** When the settlement arrived and when its collection ends (page clock). */
  completeAt: number; after: number;
  flights: Flight[];
}

const NONE: MotionUpdate = { batch: null, flashes: [], splash: null };
/** Most flights one snapshot may start (10 bets collected + their payouts stay well under it). */
export const MAX_FLIGHTS = 24;

const byId = (hand: HoldemView) => new Map(hand.players.map(p => [p.id, p]));
const goneAllIn = (before: HandPlayer | undefined, after: HandPlayer) => after.allIn && !before?.allIn;

export class TableMotionTracker {
  /** undefined = nothing seen since the last restore. */
  private hand: HoldemView | null | undefined;
  private room: string | null = null;
  private paidIn = new Map<string, number>();
  /** Approved rebuys already in the balance, shown once the seat's displayed stack includes them (key per credit). */
  private pending = new Map<string, { key: string; handId: string }>();
  private seenRebuy = new Set<string>();
  private payout: PendingPayout | null = null;
  /** Uncalled returns already shown in this hand (`hand:player`). */
  private returned = new Set<string>();

  reset() { this.hand = undefined; this.room = null; this.paidIn.clear(); this.pending.clear(); this.payout = null; this.returned.clear(); }

  /** The waiting payout, if any (read only). */
  get pendingPayout(): PendingPayout | null { return this.payout; }

  /**
   * Starts the waiting payout once it may: a showdown when every card of the hand is on this screen (no hole deal
   * pending, all board cards shown and their reveal finished) plus SHOWDOWN_HOLD_MS; never before the collection ends.
   * A payout of another hand than the one on screen is dropped. `cards` absent: the host has no card presentation.
   */
  armPayout(cards: CardsOnScreen | undefined, now: number): MotionBatch | null {
    const p = this.payout;
    if (!p) return null;
    if (!this.hand || this.hand.id !== p.handId) { this.payout = null; return null; }
    let start = p.after;
    if (p.showdown) {
      if (cards && (cards.handId !== p.handId || cards.holePending || cards.boardCount < p.boardCount)) return null;
      const shown = Math.max(p.completeAt, ...Object.values(cards?.board ?? {}).map(m => m.startedAt + m.durationMs));
      start = Math.max(start, shown + SHOWDOWN_HOLD_MS);
    }
    this.payout = null;
    return { id: p.id, handId: p.handId, startedAt: now, bets: {}, payoutAt: Math.max(now, start), flights: p.flights.map(f => ({ ...f, delay: Math.max(0, Math.round(start - now)) })) };
  }

  update(room: LobbyRoom | null, live: boolean, now: number): MotionUpdate {
    if (!live || !room) { this.reset(); return NONE; }
    const hand = room.holdem ?? null;
    if (this.hand === undefined || this.room !== room.code) {
      this.reset();
      this.room = room.code; this.hand = hand; this.notePaidIn(room);
      return NONE;
    }
    const before = this.hand;
    // A payout never outlives its hand.
    if (this.payout && hand?.id !== this.payout.handId) this.payout = null;
    if (hand?.id !== before?.id) this.returned.clear();
    // An older snapshot (or a later hand already seen) changes nothing and plays nothing.
    if (before && hand && (hand.number < before.number || (hand.id === before.id && hand.revision < before.revision))) return NONE;
    const flashes: PanelFlash[] = [];
    let batch: MotionBatch | null = null, splash: AllInSplash | null = null;
    if (hand && (!before || before.id !== hand.id || hand.revision > before.revision)) {
      const out = this.handMotion(before, hand, now);
      batch = out.batch; splash = out.splash; flashes.push(...out.flashes);
      if (out.payout) this.payout = out.payout;
    }
    this.hand = hand;
    flashes.push(...this.rebuys(room, hand, now));
    return batch || splash || flashes.length ? { batch, flashes, splash } : NONE;
  }

  private handMotion(before: HoldemView | null, hand: HoldemView, now: number) {
    const flights: Flight[] = [], flashes: PanelFlash[] = [];
    let payout: PendingPayout | null = null;
    const bets: Record<string, number> = {};
    let allIn: string[] = [];
    const id = `${hand.id}:${hand.revision}`;
    const fly = (f: Omit<Flight, 'id'>) => { if (flights.length < MAX_FLIGHTS) flights.push({ ...f, id: `${id}:${f.kind}:${f.playerId}:${f.pot ?? 0}` }); };
    if (!before || before.id !== hand.id) {
      // A new hand seen from its very first state: the blinds go out. Joined later: nothing (no guessing).
      if (hand.revision !== 0 || hand.street !== 'preflop') return { batch: null, splash: null, flashes, payout };
      for (const p of hand.players) if (p.roundBet > 0) {
        bets[p.id] = p.roundBet;
        fly({ kind: 'bet', playerId: p.id, amount: p.roundBet, from: 'seat', to: 'bet', delay: 0, duration: MOTION_MS.bet, early: false });
        if (p.allIn) allIn.push(p.id);
      }
    } else {
      const was = byId(before);
      const closed = hand.street !== before.street;
      const complete = closed && hand.street === 'complete';
      // Chips this snapshot put in (totalBet only grows during a hand; at settlement an unmatched bet is taken back
      // from it, which shows as a decrease and is returned below).
      const delta = new Map(hand.players.map(p => [p.id, p.totalBet - (was.get(p.id)?.totalBet ?? p.totalBet)]));
      const added = (p: HandPlayer) => Math.max(0, delta.get(p.id)!);
      for (const p of hand.players) {
        if (added(p) > 0) fly({ kind: 'bet', playerId: p.id, amount: added(p), from: 'seat', to: 'bet', delay: 0, duration: MOTION_MS.bet, early: false });
        if (added(p) > 0 && goneAllIn(was.get(p.id), p)) allIn.push(p.id);
      }
      const betEnd = flights.length ? MOTION_MS.bet : 0;
      // Same street: the bets fly to the pills the table now draws (this snapshot's street bets).
      if (!closed) for (const p of hand.players) if (p.roundBet > 0) bets[p.id] = p.roundBet;
      if (closed) {
        // The street's bets: the pills as they stood (the street-ending call included, which the server sends in the
        // same snapshot as the next street). A left/disconnected player's "pot contribution" label is not a bet.
        const taken = new Map<string, number>();
        for (const p of hand.players) {
          const street = (was.get(p.id)?.roundBet ?? 0) + added(p);
          if (street > 0) bets[p.id] = street;
          // Taken back from this street's bet (only as much as that bet holds; the rest was collected on an earlier street).
          if (complete && delta.get(p.id)! < 0 && street > 0) taken.set(p.id, Math.min(street, -delta.get(p.id)!));
        }
        // All-in runout: the server already names the uncalled part (it is returned at settlement, not in the pot).
        if (!complete && hand.potDisplay?.phase === 'runout') for (const r of hand.potDisplay.refunds ?? []) {
          const street = bets[r.playerId] ?? 0, back = Math.min(street, r.amount);
          if (back <= 0 || this.returned.has(`${hand.id}:${r.playerId}`)) continue;
          this.returned.add(`${hand.id}:${r.playerId}`);
          taken.set(r.playerId, back);
          fly({ kind: 'refund', playerId: r.playerId, amount: back, from: 'bet', to: 'seat', delay: betEnd, duration: MOTION_MS.award, early: true });
        }
        let collected = false;
        for (const [pid, street] of Object.entries(bets)) {
          const amount = street - (taken.get(pid) ?? 0);
          if (amount <= 0) continue;
          collected = true;
          // Pills vanished with this snapshot (8-2 R2 UX-M2: also when the hand ends): their chips wait at the spot until they move.
          fly({ kind: 'collect', playerId: pid, amount, from: 'bet', to: 'pot', delay: betEnd, duration: MOTION_MS.collect, early: !(added(hand.players.find(p => p.id === pid)!) > 0) });
        }
        if (complete) {
          const collectEnd = betEnd + (collected ? MOTION_MS.collect : 0);
          // Returned chips go back to their owner at once, never styled, timed or held as a win: from the bet they came
          // off (with the collection), else from the pot when the collection ends.
          for (const r of hand.refunds ?? []) if (r.amount > 0 && hand.players.some(p => p.id === r.playerId) && !this.returned.has(`${hand.id}:${r.playerId}`)) {
            const fromBet = (taken.get(r.playerId) ?? 0) > 0;
            if (fromBet) taken.set(r.playerId, 0);
            fly({ kind: 'refund', playerId: r.playerId, amount: r.amount, from: fromBet ? 'bet' : 'pot', to: 'seat', delay: fromBet ? betEnd : collectEnd, duration: MOTION_MS.award, early: false });
          }
          const list = awardFlights(hand, MAX_FLIGHTS - flights.length);
          // Held until the cards are on screen (armPayout); started then, all together. Also kept without chips to draw
          // (8-2 R2): its start is the moment the pot sound is heard.
          payout = { id: `${hand.id}:payout`, handId: hand.id, showdown: hand.players.filter(p => !p.folded).length > 1,
            boardCount: hand.board.length, completeAt: now, after: now + collectEnd,
            flights: list.map(({ w, index, amount }) => ({ id: `${hand.id}:payout:award:${w}:${index}`, kind: 'award' as const, playerId: w, amount, from: 'pot' as const, to: 'seat' as const, delay: 0, duration: MOTION_MS.award, early: false, pot: index })) };
        }
      }
    }
    // Several all-ins in one snapshot (blinds, or a missed snapshot): every seat glows, the newest splash is shown.
    allIn = [...new Set(allIn)];
    for (const pid of allIn) flashes.push({ id: `${id}:allIn:${pid}`, playerId: pid, kind: 'allIn', startedAt: now, durationMs: MOTION_MS.allIn });
    const splash = allIn.length ? { id: `${id}:splash`, playerId: allIn[allIn.length - 1], startedAt: now, durationMs: MOTION_MS.allIn } : null;
    return { batch: flights.length ? { id, handId: hand.id, startedAt: now, bets, flights } : null, splash, flashes, payout };
  }

  /**
   * An approved rebuy is in the balance when the player's `paidIn` grows (the server adds a grant to stack and paidIn
   * together; a request, a wait or a refusal changes neither, and a chip reset sets paidIn back to the starting chips).
   * A seat in the hand on screen shows that hand's stack, so its highlight waits until that hand is replaced.
   */
  private rebuys(room: LobbyRoom, hand: HoldemView | null, now: number): PanelFlash[] {
    const out: PanelFlash[] = [];
    const start = room.settings?.startingChips;
    // C82-F03: a chip reset in this snapshot first forgets the credits it took out of the balance (and their waiting highlight).
    for (const p of room.players ?? []) if (typeof p.paidIn === 'number') this.forgetAbove(p.id, p.paidIn);
    for (const p of room.players ?? []) {
      const was = this.paidIn.get(p.id), paid = p.paidIn;
      if (typeof paid === 'number' && typeof was === 'number' && paid > was && typeof start === 'number' && paid > start) {
        const key = `rebuy:${p.id}:${paid}`;
        if (!this.seenRebuy.has(key)) {
          this.seenRebuy.add(key);
          if (this.seenRebuy.size > 64) this.seenRebuy.delete(this.seenRebuy.values().next().value!);
          if (hand && hand.players.some(x => x.id === p.id)) this.pending.set(p.id, { key, handId: hand.id });
          else out.push({ id: key, playerId: p.id, kind: 'rebuy', startedAt: now, durationMs: MOTION_MS.rebuy });
        }
      }
    }
    for (const [pid, wait] of [...this.pending]) {
      if (hand && hand.id === wait.handId && hand.players.some(x => x.id === pid)) continue;
      this.pending.delete(pid);
      // Shown where the new stack is drawn: the next hand's seat, or the seat panel outside a hand.
      if (room.players?.some(x => x.id === pid && x.seat !== null && x.seat !== undefined)) out.push({ id: wait.key, playerId: pid, kind: 'rebuy', startedAt: now, durationMs: MOTION_MS.rebuy });
    }
    this.notePaidIn(room);
    return out;
  }
  private notePaidIn(room: LobbyRoom) {
    this.paidIn.clear();
    for (const p of room.players ?? []) if (typeof p.paidIn === 'number') { this.paidIn.set(p.id, p.paidIn); this.forgetAbove(p.id, p.paidIn); }
  }
  /**
   * 8-2 R3 (C82-F03): `paidIn` only grows within a chip session; a chip reset (or new settings) sets it back to the
   * starting chips. A credit that reached a total above the current `paidIn` is no longer in the balance, so its key is
   * forgotten and the next rebuy to that same total is a new credit (shown once). A highlight still waiting for such a
   * credit is dropped: the reset itself is never shown as a rebuy. Also applied on a restore (reconnect), which may come
   * after a reset this client did not see. Keys of credits still in the balance stay (no repeat for a repeated snapshot).
   */
  private forgetAbove(playerId: string, paid: number) {
    const prefix = `rebuy:${playerId}:`, above = (key: string) => key.startsWith(prefix) && Number(key.slice(prefix.length)) > paid;
    for (const key of [...this.seenRebuy]) if (above(key)) this.seenRebuy.delete(key);
    const wait = this.pending.get(playerId);
    if (wait && above(wait.key)) this.pending.delete(playerId);
  }
}

/**
 * 8-2 R3 (C82-F02): the payout chips of a settled hand, with the amounts the server paid (never re-computed here).
 *  • Each (pot, winner): that winner's share of that pot — the server's `pots[].awards` (odd chips included), or the
 *    whole pot when it has one winner. A zero share draws nothing.
 *  • A split pot without its shares (a server before R3, or a saved hand), or more pairs than the table may draw: one
 *    flight per recipient with the total the server paid them (`payouts`), from the first pot they won. Never an
 *    even split guessed from the pot.
 * Uncalled returns are separate (refund flights); only the server's winners still at the table receive chips.
 */
export function awardFlights(hand: HoldemView, room: number): { w: string; index: number; amount: number }[] {
  const here = (id: string) => hand.players.some(p => p.id === id);
  const pots = (hand.pots ?? []).map((pot, index) => ({ pot, index })).filter(({ pot }) => pot.amount > 0 && pot.winnerIds?.length);
  const shares = (pot: HoldemView['pots'][number]): number[] | null => {
    if (pot.winnerIds.length === 1) return [pot.amount];
    const a = pot.awards;
    return Array.isArray(a) && a.length === pot.winnerIds.length && a.every(v => Number.isSafeInteger(v) && v >= 0)
      && a.reduce((s, v) => s + v, 0) === pot.amount ? a : null;
  };
  const exact = pots.every(({ pot }) => shares(pot) !== null);
  const pairs = exact ? pots.flatMap(({ pot, index }) => pot.winnerIds.map((w, i) => ({ w, index, amount: shares(pot)![i] }))).filter(x => x.amount > 0 && here(x.w)) : null;
  if (pairs && pairs.length <= room) return pairs;
  // One flight per recipient: the server's total for each (first pot they won gives the pot index).
  const first = new Map<string, number>();
  for (const { pot, index } of pots) for (const w of pot.winnerIds) if (!first.has(w)) first.set(w, index);
  const paid = new Map((hand.payouts ?? []).map(p => [p.playerId, p.amount]));
  return [...first].filter(([w]) => here(w) && (paid.get(w) ?? 0) > 0).slice(0, Math.max(0, room)).map(([w, index]) => ({ w, index, amount: paid.get(w)! }));
}

/** Ends (ms after its batch starts) of a batch's last flight. */
export const batchEnd = (b: MotionBatch) => Math.max(0, ...b.flights.map(f => f.delay + f.duration));

/** Live motion state: what is still playing, newest last; older hands and finished motions are dropped. */
export interface MotionState { batches: MotionBatch[]; flashes: Record<string, PanelFlash>; splash: AllInSplash | null }
export const EMPTY_MOTION: MotionState = { batches: [], flashes: {}, splash: null };
/** ALL IN splash / all-in light opacity at a point of its run (keyframes in 150 · hold · out 200 of 1,000 ms). */
export function allInOpacity(progress: number, from = 0) {
  if (progress <= 0) return from;
  if (progress < ALL_IN_KEYS.in) return from + (1 - from) * progress / ALL_IN_KEYS.in;
  if (progress <= ALL_IN_KEYS.out) return 1;
  return Math.max(0, (1 - progress) / (1 - ALL_IN_KEYS.out));
}
const ofHand = (id: string, handId: string | null) => !!handId && id.startsWith(handId + ':');
export function mergeMotion(state: MotionState, update: MotionUpdate, handId: string | null, now: number): MotionState {
  const batches = state.batches.filter(b => b.handId === handId && now - b.startedAt < Math.min(MOTION_KEEP_MS, batchEnd(b)));
  if (update.batch) batches.push(update.batch);
  const flashes: Record<string, PanelFlash> = {};
  // An all-in light of another hand is dropped (a rebuy light belongs to no hand).
  for (const f of Object.values(state.flashes)) if (now - f.startedAt < f.durationMs && (f.kind !== 'allIn' || ofHand(f.id, handId))) flashes[f.playerId] = f;
  for (const f of update.flashes) flashes[f.playerId] = f; // the newest flash of a seat replaces an older one
  // One splash at a time: a newer all-in replaces the one still showing. 8-2 R2 (UX-R2): it carries on from the shown
  // opacity (never fades to nothing and back) and runs its full length from the newest all-in. Another hand's is dropped.
  const shown = state.splash && now - state.splash.startedAt < state.splash.durationMs && ofHand(state.splash.id, handId) ? state.splash : null;
  const splash = update.splash
    ? (shown ? { ...update.splash, from: allInOpacity((now - shown.startedAt) / shown.durationMs, shown.from) } : update.splash)
    : shown;
  const same = batches.length === state.batches.length && batches.every((b, i) => b === state.batches[i])
    && splash === state.splash && Object.keys(flashes).length === Object.keys(state.flashes).length && Object.entries(flashes).every(([k, v]) => state.flashes[k] === v);
  return same ? state : { batches, flashes, splash };
}

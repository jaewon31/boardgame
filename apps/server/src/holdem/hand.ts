import { displayPotStructure } from './potDisplay.ts';
import { potStructure } from './pots.ts';
import { MAX_TABLE_CHIPS, TABLE_SEAT_COUNT } from '@boardgame/shared';
import { randomUUID } from 'node:crypto';
import type { Card, HoldemView, LegalActions, PokerAction } from '@boardgame/shared';
import { evaluate, newDeck, shuffledDeck } from './cards.ts';

/** Hands inside an atomic operation (nested operations join the outermost one). */
const inAtomic = new WeakSet<object>();
/** R711-R2-03: hands whose rollback itself failed. Kept outside the hand, whose own fields can no longer be trusted. */
const broken = new WeakSet<object>();
/**
 * The hand could not be restored after a failed operation (or was already in that state): its state is not
 * trustworthy, so it must not be saved, shown or played on. The lobby stops the room (never a recoverable error).
 */
export class HandIntegrityError extends Error {
  constructor(message: string, options?: { cause?: unknown }) { super(message, options); this.name = 'HandIntegrityError'; }
}

interface Seat {
  id: string;
  nickname: string;
  stack: number;
  hole: Card[];
  roundBet: number;
  totalBet: number;
  folded: boolean;
  actedAt: number | null;
}
export interface PlayerSeed { id: string; nickname: string; stack: number }
interface Options { smallBlind?: number; bigBlind?: number; runoutMs?: number; riverSqueezeMs?: number; dealerIndex?: number; deck?: Card[]; turnMs?: number; number?: number }

export class HoldemHand {
  private initialStacks: Record<string,number> = {};
  private reviewEvents: import('@boardgame/shared').HandReviewEvent[] = [];
  private recordReview(text: string, extra: Pick<import('@boardgame/shared').HandReviewEvent, 'action' | 'blinds'> = {}) {
    this.reviewEvents.push({street:this.street, text, board:[...this.board], pot:this.players.reduce((sum,p)=>sum+p.totalBet,0), ...extra});
    if(this.reviewEvents.length > 150) this.reviewEvents.splice(1,1);
  }
  reviewFor(id: string): import('@boardgame/shared').HandReview {
    if(!this.complete) throw new Error('완료된 핸드만 복기할 수 있어요.');
    return {netChips:Object.fromEntries(this.players.filter(p=>this.initialStacks[p.id]!==undefined).map(p=>[p.id,p.stack-this.initialStacks[p.id]])), hand:this.viewFor(id, false, true), events:structuredClone(this.reviewEvents),
      ...(Object.keys(this.initialStacks).length ? { startingStacks: { ...this.initialStacks } } : {}), ...(this.sourcesKnown ? { revealSourcesKnown: true } : {})};
  }
  readonly id = randomUUID();
  readonly number: number;
  readonly players: Seat[];
  readonly dealerIndex: number;
  readonly smallBlindIndex: number;
  readonly bigBlindIndex: number;
  readonly smallBlind: number;
  readonly bigBlind: number;
  private deck: Card[];
  private turnMs: number;
  private runoutMs: number;
  private riverSqueezeMs: number;
  private runout: NonNullable<HoldemView['runout']> | null = null;
  private board: Card[] = [];
  private currentBet = 20;
  private fullRaise = 20;
  private street: HoldemView['street'] = 'preflop';
  private actorIndex = -1;
  private showdown = false;
  private revealed = new Set<string>();
  /** FT-FEAT-011: hole card indexes a player ever showed after the hand settled (history: kept for the review). */
  private shown = new Map<string, number[]>();
  /** FT-UI-026: indexes of those voluntarily shown cards that are on the table right now (hide / show again until the next hand). */
  private visible = new Map<string, number[]>();
  /**
   * FT-BUG-015: every voluntary reveal of this hand was recorded in `shown` (true for hands created by
   * this server version). A restored older checkpoint of a settled hand may hold reveals whose source
   * was never recorded, so its review says "unknown" instead of guessing.
   */
  private sourcesKnown = true;
  // Ephemeral presentation metadata; intentionally excluded from checkpoints.
  private audioAction?: HoldemView['audioAction'];
  revision = 0;
  deadline: number | null = null;
  private lastEvent = '개인 패를 배분하고 블라인드를 냈습니다.';
  private payouts: HoldemView['payouts'] = [];
  private refunds: HoldemView['refunds'] = [];
  private pots: HoldemView['pots'] = [];

  constructor(seeds: PlayerSeed[], options: Options = {}) {
    if (seeds.length < 2 || seeds.length > TABLE_SEAT_COUNT || new Set(seeds.map(p => p.id)).size !== seeds.length
      || seeds.some(p => !Number.isSafeInteger(p.stack) || p.stack <= 0)) throw new Error('칩이 있는 참가자 2~10명이 필요합니다.');
    // FT-BUG-027: one stack may hold up to the room's whole chip total (MAX_TABLE_CHIPS), and so may all the
    // stacks together, which keeps every bet, pot and payout sum exact. The old 1,000,000 cap rejected legal stacks.
    if (seeds.some(p => p.stack > MAX_TABLE_CHIPS) || seeds.reduce((sum, p) => sum + p.stack, 0) > MAX_TABLE_CHIPS) throw new Error('보유 칩이 테이블 칩 한도를 넘어 핸드를 시작할 수 없어요.');
    this.smallBlind = options.smallBlind ?? 10;
    this.bigBlind = options.bigBlind ?? 20;
    if (!Number.isSafeInteger(this.smallBlind) || !Number.isSafeInteger(this.bigBlind) || this.smallBlind < 1 || this.bigBlind <= this.smallBlind || this.bigBlind > 10000) throw new Error('Invalid blinds');
    this.currentBet = this.bigBlind;
    this.fullRaise = this.bigBlind;
    this.deck = options.deck ? [...options.deck] : shuffledDeck();
    const valid = new Set(newDeck());
    if (this.deck.length !== 52 || new Set(this.deck).size !== 52 || this.deck.some(c => !valid.has(c))) throw new Error('Invalid deck');
    this.dealerIndex = options.dealerIndex ?? 0;
    if (!Number.isInteger(this.dealerIndex) || this.dealerIndex < 0 || this.dealerIndex >= seeds.length) throw new Error('Invalid dealer');
    this.turnMs = options.turnMs ?? 30_000;
    this.runoutMs = options.runoutMs ?? 2_000;
    this.riverSqueezeMs = options.riverSqueezeMs ?? 15_000;
    this.number = options.number ?? 1;
    this.initialStacks = Object.fromEntries(seeds.map(p=>[p.id,p.stack]));
    this.players = seeds.map(p => ({ ...p, hole: [], roundBet: 0, totalBet: 0, folded: false, actedAt: null }));
    this.smallBlindIndex = seeds.length === 2 ? this.dealerIndex : this.next(this.dealerIndex);
    this.bigBlindIndex = this.next(this.smallBlindIndex);
    for (let round = 0; round < 2; round++) {
      for (let i = 1; i <= this.players.length; i++) this.players[(this.dealerIndex + i) % this.players.length].hole.push(this.draw());
    }
    this.pay(this.players[this.smallBlindIndex], Math.min(this.smallBlind, this.players[this.smallBlindIndex].stack));
    this.pay(this.players[this.bigBlindIndex], Math.min(this.bigBlind, this.players[this.bigBlindIndex].stack));
    this.recordReview(`블라인드 ${this.smallBlind}/${this.bigBlind} · 개인 패 배분`, { blinds: [
      { playerId: this.players[this.smallBlindIndex].id, kind: 'sb', amount: this.players[this.smallBlindIndex].totalBet },
      { playerId: this.players[this.bigBlindIndex].id, kind: 'bb', amount: this.players[this.bigBlindIndex].totalBet }] });
    this.advance(this.bigBlindIndex);
  }

  // Server-only durable state. Never send this object to a client.
  checkpoint() {
    return structuredClone({ initialStacks:this.initialStacks, reviewEvents: this.reviewEvents, version: 1 as const, id: this.id, number: this.number, players: this.players, dealerIndex: this.dealerIndex, smallBlindIndex: this.smallBlindIndex, bigBlindIndex: this.bigBlindIndex, smallBlind: this.smallBlind, bigBlind: this.bigBlind, deck: this.deck, turnMs: this.turnMs, runoutMs: this.runoutMs, riverSqueezeMs: this.riverSqueezeMs, runout: this.runout, board: this.board, currentBet: this.currentBet, fullRaise: this.fullRaise, street: this.street, actorIndex: this.actorIndex, showdown: this.showdown, revision: this.revision, deadline: this.deadline, lastEvent: this.lastEvent, payouts: this.payouts, refunds: this.refunds, pots: this.pots, revealed: [...this.revealed],
      shown: this.shown.size ? Object.fromEntries(this.shown) as Record<string, number[]> : undefined,
      visible: Object.fromEntries(this.visible) as Record<string, number[]>, sourcesKnown: this.sourcesKnown });
  }
  static restore(saved: ReturnType<HoldemHand['checkpoint']>) {
    if (saved.version !== 1 || !Array.isArray(saved.players) || saved.players.length < 2 || saved.players.length > TABLE_SEAT_COUNT
      || !Array.isArray(saved.deck) || !Array.isArray(saved.board) || !Array.isArray(saved.revealed)
      || !Number.isSafeInteger(saved.revision) || typeof saved.id !== 'string') throw new Error('Invalid hand checkpoint');
    const hand = Object.create(HoldemHand.prototype) as HoldemHand;
    Object.assign(hand, structuredClone({ id: saved.id, number: saved.number, players: saved.players, dealerIndex: saved.dealerIndex, smallBlindIndex: saved.smallBlindIndex, bigBlindIndex: saved.bigBlindIndex, smallBlind: saved.smallBlind, bigBlind: saved.bigBlind, deck: saved.deck, turnMs: saved.turnMs, runoutMs: saved.runoutMs, riverSqueezeMs: saved.riverSqueezeMs, runout: saved.runout, board: saved.board, currentBet: saved.currentBet, fullRaise: saved.fullRaise, street: saved.street, actorIndex: saved.actorIndex, showdown: saved.showdown, revision: saved.revision, deadline: saved.deadline, lastEvent: saved.lastEvent, payouts: saved.payouts, refunds: saved.refunds, pots: saved.pots }));
    hand.initialStacks = structuredClone(saved.initialStacks ?? {});
    hand.reviewEvents = structuredClone(saved.reviewEvents ?? []);
    hand.revealed = new Set(saved.revealed);
    // FT-FEAT-011: older checkpoints have no shown cards. Keep only valid indexes of real players.
    hand.shown = new Map();
    if (saved.shown && typeof saved.shown === 'object') for (const [id, list] of Object.entries(saved.shown)) {
      if (!hand.players.some(p => p.id === id) || !Array.isArray(list)) continue;
      const indexes = [...new Set(list.filter(i => i === 0 || i === 1))].sort();
      if (indexes.length) hand.shown.set(id, indexes);
    }
    // FT-UI-026: older checkpoints had no hiding, so every shown card is still on the table. A visible card must be a shown one.
    hand.visible = new Map();
    if (saved.visible && typeof saved.visible === 'object') {
      for (const [id, list] of Object.entries(saved.visible)) {
        const shown = hand.shown.get(id);
        if (!shown || !Array.isArray(list)) continue;
        const indexes = [...new Set(list.filter(i => shown.includes(i)))].sort();
        if (indexes.length) hand.visible.set(id, indexes);
      }
    } else for (const [id, list] of hand.shown) hand.visible.set(id, [...list]);
    // Only an explicit marker makes the sources known. Without it (older checkpoint) a settled hand may
    // carry unrecorded voluntary reveals; an unfinished one cannot (reveals need a settled hand), so
    // everything it reveals from now on is recorded exactly.
    hand.sourcesKnown = saved.sourcesKnown === true || saved.street !== 'complete';
    if (hand.runout) hand.exposeAllInHands();
    return hand;
  }
  recoverClock(now: number) {
    if (this.complete) return;
    this.deadline = now + (this.runout ? 30_000 : this.turnMs);
    if (this.runout) this.runout.deadline = this.deadline;
  }

  get complete() { return this.street === 'complete'; }
  /** Observation only (timing logs): no cards, players or deck. */
  timingSnapshot() { return { street: this.street, boardCount: this.board.length, revision: this.revision, runoutPhase: this.runout?.phase ?? null }; }
  get actorId() { return this.actorIndex < 0 ? null : this.players[this.actorIndex].id; }
  private next(index: number) { return (index + 1) % this.players.length; }
  private draw() { const card = this.deck.shift(); if (!card) throw new Error('Empty deck'); return card; }
  private live() { return this.players.filter(p => !p.folded); }
  private pay(player: Seat, amount: number) { player.stack -= amount; player.roundBet += amount; player.totalBet += amount; }
  private targetBet() {
    const active = this.live().filter(p => p.stack > 0);
    // No full blind needs to be completed when the sole opponent is already all-in for less.
    return active.length <= 1 ? Math.max(...this.live().map(p => p.roundBet)) : this.currentBet;
  }
  /** 7-5 PLAY-02 (observation only): chips a live player still owes this betting round, on turn or not (0 = could check). */
  owedBy(id: string): number {
    const p = this.players.find(q => q.id === id);
    if (!p || p.folded || this.complete) return 0;
    return Math.max(0, this.targetBet() - p.roundBet);
  }
  legalFor(id: string): LegalActions | null {
    if (this.complete || this.actorId !== id) return null;
    const p = this.players[this.actorIndex];
    const target = this.targetBet();
    const owed = Math.max(0, target - p.roundBet);
    const reopened = p.actedAt === null || p.actedAt === 0 || this.currentBet - p.actedAt >= this.fullRaise;
    const opponentCanBet = this.live().some(other => other !== p && other.stack > 0);
    const canRaise = reopened && opponentCanBet && p.stack > owed;
    const maxRaiseTo = p.roundBet + p.stack;
    return {
      canCheck: owed === 0, callAmount: Math.min(owed, p.stack), canRaise,
      minRaiseTo: this.currentBet < this.bigBlind ? this.bigBlind : this.currentBet + this.fullRaise,
      maxRaiseTo, canAllIn: p.stack <= owed || canRaise,
    };
  }

  act(id: string, action: PokerAction, amount?: number) { return this.atomic(() => this.actNow(id, action, amount)); }
  private actNow(id: string, action: PokerAction, amount?: number) {
    const legal = this.legalFor(id);
    if (!legal) throw new Error('지금은 내 차례가 아닙니다.');
    const p = this.players[this.actorIndex];
    const index = this.actorIndex;
    const previousBet = this.currentBet;
    const before = { stack: p.stack, total: p.totalBet, pot: this.players.reduce((sum, q) => sum + q.totalBet, 0), toCall: legal.canCheck ? 0 : legal.callAmount };
    if (action === 'fold') {
      p.folded = true;
      this.lastEvent = `${p.nickname}: 폴드`;
    } else if (action === 'check') {
      if (!legal.canCheck) throw new Error('콜할 금액이 있어 체크할 수 없습니다.');
      p.actedAt = this.currentBet;
      this.lastEvent = `${p.nickname}: 체크`;
    } else if (action === 'call') {
      if (legal.canCheck) throw new Error('콜할 금액이 없습니다. 체크해 주세요.');
      this.pay(p, legal.callAmount);
      p.actedAt = this.currentBet;
      this.lastEvent = `${p.nickname}: ${legal.callAmount} 콜${p.stack === 0 ? ' (올인)' : ''}`;
    } else {
      if (action !== 'raise' && action !== 'allIn') throw new Error('알 수 없는 행동입니다.');
      if (action === 'allIn' && !legal.canAllIn) throw new Error('지금은 올인 레이즈가 허용되지 않습니다.');
      const to = action === 'allIn' ? legal.maxRaiseTo : amount;
      if (to === undefined || !Number.isSafeInteger(to) || to <= p.roundBet || to > legal.maxRaiseTo) throw new Error('보유 칩 이내의 정수 금액을 입력해 주세요.');
      if (to <= this.currentBet && action === 'allIn') {
        this.pay(p, p.stack);
      } else {
        if (!legal.canRaise) throw new Error('이번 행동에서는 레이즈할 수 없습니다.');
        if (to < legal.minRaiseTo && to !== legal.maxRaiseTo) throw new Error(`최소 ${legal.minRaiseTo}까지 올려야 합니다.`);
        if (to <= this.currentBet) throw new Error('현재 베팅보다 높게 올려 주세요.');
        const increment = to - this.currentBet;
        const full = to >= legal.minRaiseTo;
        this.pay(p, to - p.roundBet);
        if (full) this.fullRaise = this.currentBet < this.bigBlind ? to : increment;
        this.currentBet = to;
      }
      p.actedAt = this.currentBet;
      this.lastEvent = `${p.nickname}: ${p.roundBet}까지 ${p.stack === 0 ? '올인' : '레이즈'}`;
    }
    this.revision++;
    this.audioAction = { ...(p.stack === 0 && action !== 'fold' && action !== 'check' ? { allIn: true } : {}), revision: this.revision, kind: action === 'fold' || action === 'check' || action === 'call'
      ? action : p.roundBet <= previousBet ? 'call' : previousBet === 0 ? 'bet' : 'raise' };
    // Review record (FT-FEAT-011): what happened, measured from the same engine values; never changes play.
    this.recordReview(this.lastEvent, { action: { playerId: p.id, kind: this.audioAction.allIn ? 'allIn' : this.audioAction.kind,
      amount: p.totalBet - before.total, to: p.roundBet, stackBefore: before.stack, potBefore: before.pot, toCall: before.toCall } });
    this.advance(index);
  }

  timeout() { this.atomic(() => this.timeoutNow()); }
  private timeoutNow() {
    if (this.runout) { this.advanceRunout(); return; }
    if (!this.actorId) return;
    const id = this.actorId;
    this.act(id, this.legalFor(id)!.canCheck ? 'check' : 'fold');
    const event = [...this.reviewEvents].reverse().find(e => e.text.startsWith(this.players.find(p=>p.id===id)!.nickname + ':'));
    if(event) { event.text = '시간 초과 · ' + event.text; if (event.action?.playerId === id) event.action.reason = 'timeout'; }
    this.lastEvent = `시간 초과 · ${this.lastEvent}`;
  }

  depart(id: string) { this.atomic(() => this.departNow(id)); }
  private departNow(id: string) {
    // Once betting is locked, every live hand keeps showdown eligibility.
    if (this.runout) {
      if (this.runout.phase === 'squeezing' && this.runout.playerId === id) this.publishRiver();
      return;
    }
    const index = this.players.findIndex(p => p.id === id);
    const p = this.players[index];
    if (!p || this.complete || p.folded || p.stack === 0) return; // All-in hands remain eligible.
    const pot = this.players.reduce((sum, q) => sum + q.totalBet, 0);
    p.folded = true;
    this.lastEvent = `${p.nickname}: 퇴장으로 폴드`;
    this.recordReview(this.lastEvent, { action: { playerId: p.id, kind: 'fold', amount: 0, to: p.roundBet, stackBefore: p.stack, potBefore: pot,
      toCall: Math.max(0, Math.min(this.targetBet() - p.roundBet, p.stack)), reason: 'leave' } });
    this.revision++;
    this.audioAction = { revision: this.revision, kind: 'fold' };
    // Preserve the current actor when somebody else leaves out of turn.
    this.advance(index === this.actorIndex ? index : (this.actorIndex - 1 + this.players.length) % this.players.length);
  }

  private advance(after: number) {
    if (this.live().length === 1) { this.finish(false); return; }
    const active = this.live().filter(p => p.stack > 0);
    const need = active.filter(p => p.actedAt === null || p.roundBet < this.targetBet());
    const aloneMatched = active.length <= 1 && (active.length === 0 || active[0].roundBet >= this.targetBet());
    if (!aloneMatched && need.length > 0) {
      for (let i = 1; i <= this.players.length; i++) {
        const index = (after + i) % this.players.length;
        if (need.includes(this.players[index])) {
          // Don't extend another player's clock due to an out-of-turn departure.
          if (this.actorIndex !== index || this.deadline === null) this.deadline = Date.now() + this.turnMs;
          this.actorIndex = index;
          return;
        }
      }
    }
    this.actorIndex = -1;
    this.deadline = null;
    if (this.street === 'river') { this.finish(true); return; }
    if (aloneMatched) { this.queueRunout(); return; }
    this.draw(); // burn
    if (this.street === 'preflop') { this.board.push(this.draw(), this.draw(), this.draw()); this.street = 'flop'; }
    else { this.board.push(this.draw()); this.street = this.street === 'flop' ? 'turn' : 'river'; }
    for (const p of this.players) { p.roundBet = 0; p.actedAt = null; }
    this.currentBet = 0;
    this.fullRaise = this.bigBlind;
    this.recordReview('공용 카드 공개');
    this.advance(this.dealerIndex);
  }

  private exposeAllInHands() {
    const live = this.live();
    if (live.length < 2 || !live.some(p => p.stack === 0)) return;
    const newlyExposed = live.some(p => !this.revealed.has(p.id));
    for (const p of live) this.revealed.add(p.id);
    if (newlyExposed) this.recordReview('올인 베팅 종료 · 참가자 패 모두 공개');
  }
  private queueRunout() {
    this.exposeAllInHands();
    const nextStreet = this.street === 'preflop' ? 'flop' : this.street === 'flop' ? 'turn' : this.street === 'turn' ? 'river' : 'showdown';
    this.actorIndex = -1;
    this.deadline = Date.now() + this.runoutMs;
    this.runout = { phase: 'dealing', nextStreet, deadline: this.deadline, playerId: null, card: null };
    this.lastEvent = nextStreet === 'showdown' ? '리버 공개 · 결과를 확인합니다.' : '베팅 종료 · 공용 카드를 차례로 공개합니다.';
  }
  private advanceRunout() {
    const pending = this.runout!;
    if (pending.phase === 'squeezing') { this.publishRiver(); return; }
    if (pending.nextStreet === 'showdown') { this.revision++; this.finish(true); return; }
    this.draw(); // Exactly one burn for each street, including the privately held river.
    if (pending.nextStreet === 'river') {
      const river = this.draw();
      const scores = this.live().map(p => ({ player: p, score: evaluate([...p.hole, ...this.board]).score }));
      const best = Math.max(...scores.map(p => p.score));
      // Use the TURN board only. Never select based on the hidden river or final result.
      const trailing = scores.filter(p => p.score < best).sort((a,b) => this.distance(a.player) - this.distance(b.player));
      if (trailing.length) {
        this.deadline = Date.now() + this.riverSqueezeMs;
        this.runout = { phase: 'squeezing', nextStreet: 'river', deadline: this.deadline, playerId: trailing[0].player.id, card: river };
        this.lastEvent = trailing[0].player.nickname + '님이 리버 카드를 확인하고 있어요.';
        this.revision++;
        return;
      }
      this.board.push(river);
      this.street = 'river';
    } else if (pending.nextStreet === 'flop') {
      this.board.push(this.draw(), this.draw(), this.draw()); this.street = 'flop';
    } else { this.board.push(this.draw()); this.street = 'turn'; }
    for (const p of this.players) { p.roundBet = 0; p.actedAt = null; }
    this.currentBet = 0;
    this.fullRaise = this.bigBlind;
    this.recordReview('공용 카드 공개');
    this.revision++;
    this.queueRunout();
  }
  revealRiver(id: string) {
    if (this.runout?.phase !== 'squeezing' || this.runout.playerId !== id) throw new Error('지정된 플레이어만 이번 리버를 공개할 수 있어요.');
    this.atomic(() => this.publishRiver());
  }
  private publishRiver() {
    if (this.runout?.phase !== 'squeezing' || !this.runout.card) return;
    this.board.push(this.runout.card);
    this.street = 'river';
    this.recordReview('리버 공개');
    for (const p of this.players) p.roundBet = 0;
    this.revision++;
    this.queueRunout();
  }
  skipDisconnectedSqueeze(connectedIds: string[]) {
    if (this.runout?.phase === 'squeezing' && !connectedIds.includes(this.runout.playerId!)) this.atomic(() => this.publishRiver());
  }

  /**
   * FT-BUG-027 (R711-01): settlement is computed completely (refunds, hand evaluation, pots, payouts,
   * final stacks) and checked before anything changes; only then is it committed with plain assignments.
   * A failure anywhere in the computation leaves the hand exactly as it was (never "complete but unpaid").
   */
  private finish(showdown: boolean) {
    // Return an unmatched overbet before building main/side pots, including fold wins.
    const structure = potStructure(this.players);
    const stacks = new Map(this.players.map(p => [p.id, p.stack]));
    for (const refund of structure.refunds) stacks.set(refund.playerId, stacks.get(refund.playerId)! + refund.amount);
    const scores = new Map(this.live().map(p => [p.id, showdown ? evaluate([...p.hole, ...this.board]) : { score: 0, name: '상대 폴드' }]));
    const pots: HoldemView['pots'] = [], payouts: HoldemView['payouts'] = [];
    for (const { amount, eligibleIds } of structure.pots) {
      const eligible = this.players.filter(p => eligibleIds.includes(p.id));
      const best = Math.max(...eligible.map(p => scores.get(p.id)!.score));
      const winners = eligible.filter(p => scores.get(p.id)!.score === best);
      // Odd chips go clockwise from the button; suits never break ties.
      winners.sort((a, b) => this.distance(a) - this.distance(b));
      // 8-2 R3 (C82-F02): each winner's share of this pot is recorded as paid (same order as winnerIds), for display only.
      const awards: number[] = [];
      pots.push({ amount, winnerIds: winners.map(p => p.id), awards });
      winners.forEach((p, index) => {
        const award = Math.floor(amount / winners.length) + (index < amount % winners.length ? 1 : 0);
        awards.push(award);
        stacks.set(p.id, stacks.get(p.id)! + award);
        const existing = payouts.find(result => result.playerId === p.id);
        if (existing) existing.amount += award;
        else payouts.push({ playerId: p.id, amount: award, handName: scores.get(p.id)!.name });
      });
    }
    // Invariants of the result: every chip committed to the pot is refunded or paid out exactly once.
    const committed = this.players.reduce((sum, p) => sum + p.totalBet, 0);
    const refunded = structure.refunds.reduce((sum, r) => sum + r.amount, 0);
    const potTotal = pots.reduce((sum, p) => sum + p.amount, 0), paid = payouts.reduce((sum, p) => sum + p.amount, 0);
    const before = this.players.reduce((sum, p) => sum + p.stack + p.totalBet, 0);
    const after = [...stacks.values()].reduce((sum, v) => sum + v, 0);
    if (!pots.every(p => p.winnerIds.length > 0) || paid !== potTotal || refunded + potTotal !== committed || after !== before
      || ![...stacks.values(), ...pots.map(p => p.amount), ...payouts.map(p => p.amount), ...structure.refunds.map(r => r.amount)].every(v => Number.isSafeInteger(v) && v >= 0))
      throw new Error('Settlement invariant violated');
    // Commit: assignments only.
    if (showdown) this.exposeAllInHands();
    this.runout = null;
    this.showdown = showdown;
    this.street = 'complete';
    this.actorIndex = -1;
    this.deadline = null;
    if (structure.excess > 0) {
      const p = this.players.find(p => p.id === structure.excessPlayerId)!;
      p.totalBet -= structure.excess;
      p.roundBet = Math.max(0, p.roundBet - structure.excess);
    }
    for (const p of this.players) p.stack = stacks.get(p.id)!;
    this.refunds.push(...structure.refunds);
    this.pots.push(...pots);
    this.payouts.push(...payouts);
    this.recordReview('핸드 종료 · 결과 확정');
  }
  /** Chips this hand holds: stacks plus what is still committed to an unsettled pot. Never changes. */
  private chipTotal() { return this.players.reduce((sum, p) => sum + p.stack + (this.complete ? 0 : p.totalBet), 0); }
  /**
   * FT-BUG-027 (R711-01): every public operation that changes the hand runs here. If it throws, or leaves
   * the chip total changed or a chip amount that is not a safe non-negative integer, the hand is restored
   * exactly to its state before the call and the error is passed on. Callers therefore see either the whole
   * change or none of it.
   */
  private atomic<T>(run: () => T): T {
    if (broken.has(this)) throw new HandIntegrityError('Hand state is not trustworthy after a failed rollback');
    if (inAtomic.has(this)) return run(); // nested call: the outermost operation owns the rollback
    inAtomic.add(this);
    // R711-R2-03: everything after add() is inside try/finally, so no failure (snapshot, chip total, the
    // operation, its check or the rollback) can leave the hand marked as inside an operation.
    try {
      // Preparation changes nothing: if the snapshot or the chip total fails, the error is passed on as is.
      const saved = structuredClone({ ...this }), total = this.chipTotal();
      try {
        const result = run();
        const amounts = this.players.flatMap(p => [p.stack, p.roundBet, p.totalBet]);
        if (this.chipTotal() !== total || !amounts.every(v => Number.isSafeInteger(v) && v >= 0)) throw new Error('Hand chip invariant violated');
        return result;
      } catch (error) {
        try {
          for (const key of Object.keys(this)) if (!(key in saved)) delete (this as unknown as Record<string, unknown>)[key];
          Object.assign(this, saved);
        } catch (restoreError) {
          // Neither the change nor the previous state can be guaranteed: never treat this as a normal recovery.
          broken.add(this);
          throw new HandIntegrityError('Hand rollback failed', { cause: { operation: error, rollback: restoreError } });
        }
        throw error;
      }
    } finally { inAtomic.delete(this); }
  }
  /** True once a rollback failed (R711-R2-03): the hand refuses every further change. */
  get untrusted() { return broken.has(this); }
  private distance(p: Seat) { return (this.players.indexOf(p) - this.dealerIndex - 1 + this.players.length) % this.players.length; }

  canReveal(id: string) {
    const player = this.players.find(p => p.id === id);
    return this.complete && this.showdown && !!player && !player.folded && !this.isRevealed(id);
  }
  /** Made public by the game (all-in exposure, showdown winner): never hidden again. */
  private forced(id: string) {
    return this.revealed.has(id) || (this.showdown && this.payouts.some(p => p.playerId === id));
  }
  /** `history` (the saved review) counts every card ever shown; the live table only the ones shown right now. */
  private isRevealed(id: string, history = false) {
    return this.forced(id) || ((history ? this.shown : this.visible).get(id)?.length ?? 0) >= 2;
  }
  revealCards(id: string) { this.atomic(() => this.revealCardsNow(id)); }
  private revealCardsNow(id: string) {
    if (this.isRevealed(id)) return;
    if (!this.canReveal(id)) throw new Error('쇼다운에 참여한 자신의 패만 공개할 수 있어요.');
    // FT-BUG-015: the legacy whole-hand reveal is a voluntary show of both cards (one may already be shown).
    // 6-4-4 wrap-up: kept only for older clients (new ones touch the cards). It is the same voluntary show as
    // setShownCards([0, 1]) — not a game reveal — so a newer client can hide / show those cards again. A reveal saved in
    // an older checkpoint's `revealed` set cannot be told apart from an all-in exposure and stays fixed.
    this.shown.set(id, [0, 1]);
    this.visible.set(id, [0, 1]);
    this.revision++;
    this.lastEvent = this.players.find(p => p.id === id)!.nickname + ': 패 공개';
  }

  /**
   * FT-FEAT-011: after the hand settled, a dealt player may show one hole card at a time (winner,
   * loser or folded). Cards already public (showdown/all-in exposure) cannot be shown again. The card
   * value always comes from the server's own hole cards.
   * FT-UI-026: a voluntarily shown card can be hidden and shown again until the next hand. Hiding only
   * changes the table (`visible`); the review keeps every card that was ever shown (`shown`).
   */
  canShowCard(id: string, index: number) {
    const player = this.players.find(p => p.id === id);
    return this.complete && !!player && (index === 0 || index === 1) && player.hole.length === 2 && !this.forced(id)
      && !(this.visible.get(id) ?? []).includes(index);
  }
  canHideCard(id: string, index: number) {
    return this.complete && (index === 0 || index === 1) && !this.forced(id) && (this.visible.get(id) ?? []).includes(index);
  }
  showCard(id: string, index: number) {
    if (!this.canShowCard(id, index)) throw new Error('공개할 수 없는 카드예요.');
    this.setShownCards(id, [index], true);
  }
  /**
   * FT-UI-026: one show / hide event for one or both cards (one revision, so clients play one flip).
   * Cards already in the asked state are skipped, so a repeated request changes nothing (returns false).
   * Throws when the cards may not change (hand running, forced public, not dealt, bad index).
   */
  setShownCards(id: string, indexes: number[], shown: boolean) { return this.atomic(() => this.setShownCardsNow(id, indexes, shown)); }
  private setShownCardsNow(id: string, indexes: number[], shown: boolean) {
    const want = [...new Set(indexes)].sort();
    if (!want.length || want.some(i => i !== 0 && i !== 1)) throw new Error('공개할 수 없는 카드예요.');
    if (!this.complete || this.forced(id) || !this.players.some(p => p.id === id && p.hole.length === 2)) throw new Error('공개할 수 없는 카드예요.');
    const now = this.visible.get(id) ?? [];
    const change = want.filter(i => now.includes(i) !== shown);
    if (!change.length) return false;
    const next = shown ? [...now, ...change].sort() : now.filter(i => !change.includes(i));
    if (next.length) this.visible.set(id, next); else this.visible.delete(id);
    if (shown) this.shown.set(id, [...new Set([...(this.shown.get(id) ?? []), ...change])].sort());
    this.revision++;
    return true;
  }
  /**
   * FT-FEAT-011 rabbit hunting: the community cards this deck would have dealt after the hand ended
   * before the river, following the same consumption as play (one burn before each street). Reads a
   * copy of the remaining deck; never draws, so the board, settlement and checkpoint stay unchanged.
   */
  rabbitCards(): Card[] | null {
    if (!this.complete || this.board.length >= 5) return null;
    const deck = [...this.deck], cards: Card[] = [];
    let board = this.board.length;
    while (board < 5) {
      deck.shift(); // burn
      const count = board === 0 ? 3 : 1;
      for (let i = 0; i < count; i++) { const card = deck.shift(); if (!card) return null; cards.push(card); }
      board += count;
    }
    return cards;
  }

  viewFor(id: string, includeAudio = false, history = false): HoldemView {
    const open = history ? this.shown : this.visible;
    const structure = potStructure(this.players);
    // Derive completion metadata from existing settlement fields so old checkpoints need no migration.
    const allInShowdown = !!this.runout || (this.complete && this.showdown && this.players.some(p => {
      const awarded = this.payouts.find(a => a.playerId === p.id)?.amount ?? 0;
      const returned = this.refunds.filter(a => a.playerId === p.id).reduce((s, a) => s + a.amount, 0);
      return !p.folded && p.stack - awarded - returned === 0;
    }));
    return {
      turnDurationMs: this.turnMs,
      allInShowdown,
      potDisplay: displayPotStructure(this.players, this.complete ? 'complete' : this.runout ? 'runout' : 'betting', this.pots, this.refunds),
      potDetails: { pots: structure.pots, refunds: this.complete ? this.refunds.map(r => ({ ...r })) : structure.refunds },
      id: this.id, number: this.number, revision: this.revision, street: this.street,
      ...(includeAudio && this.audioAction ? { audioAction: { ...this.audioAction } } : {}),
      dealerId: this.players[this.dealerIndex].id, smallBlindId: this.players[this.smallBlindIndex].id,
      bigBlindId: this.players[this.bigBlindIndex].id, smallBlind: this.smallBlind, bigBlind: this.bigBlind,
      board: [...this.board], actorId: this.actorId, deadline: this.deadline, legal: this.legalFor(id),
      canReveal: this.canReveal(id),
      runout: this.runout ? { ...this.runout, card: this.runout.playerId === id ? this.runout.card : null } : null,
      pot: this.players.reduce((sum, p) => sum + p.totalBet, 0), lastEvent: this.lastEvent,
      players: this.players.map(p => ({ id: p.id, nickname: p.nickname, stack: p.stack, roundBet: p.roundBet,
        totalBet: p.totalBet, folded: p.folded, allIn: p.stack === 0 && !p.folded,
        revealed: this.isRevealed(p.id, history),
        cards: p.id === id || this.isRevealed(p.id, history) ? [...p.hole] : null,
        // Only the shown indexes carry a value; the other card is never sent (FT-FEAT-011). A hidden card is not sent again (FT-UI-026).
        ...(open.has(p.id) && !this.isRevealed(p.id, history) ? { shownCards: [0, 1].map(i => open.get(p.id)!.includes(i) ? p.hole[i] : null) } : {}),
        ...(this.shown.has(p.id) ? { voluntaryShown: [...this.shown.get(p.id)!] } : {}) })),
      payouts: this.payouts.map(p => ({ ...p })), refunds: this.refunds.map(p => ({ ...p })),
      pots: this.pots.map(p => ({ ...p, winnerIds: [...p.winnerIds], ...(p.awards ? { awards: [...p.awards] } : {}) })),
    };
  }
}

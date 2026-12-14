import type { HoldemView } from '@boardgame/shared';
import type { SoundCue, GameSound } from './soundCatalog.ts';
export type { GameSound } from './soundCatalog.ts';

/** FT-UI-026: which of a player's two hole cards are face up for everyone ('1' = public). */
const publicCards = (p: HoldemView['players'][number]) => [0, 1].map(i => p.revealed || !!p.shownCards?.[i] ? '1' : '0').join('');
// State restoration is silent. Only newly observed authoritative transitions play.
export class SoundEvents {
  private previous: HoldemView | null | undefined;
  private warned = '';
  private completedHand = '';
  private shuffledHand = '';
  update(hand: HoldemView | null, playerId: string | null, connected: boolean, now: number, nextHandAt?: number | null): SoundCue[] {
    if (!connected) { this.previous = undefined; this.warned = ''; this.completedHand = ''; this.shuffledHand = ''; return []; }
    const before = this.previous;
    if (before && hand && (hand.number < before.number || (hand.id === before.id && hand.revision < before.revision))) return [];
    this.previous = hand;
    if (before === undefined) {
      // Restore (reload, reconnect, foreground return) is silent: a warning already due is not played late. 8-1
      // (FT-ANIM-018): a turn restored with more than 5 s left keeps its warning for later (it used to be lost).
      this.warned = hand?.actorId === playerId && hand?.deadline && hand.deadline - now <= 5000 ? `${hand.id}:${hand.deadline}` : '';
      return [];
    }
    if (!hand) { this.warned = ''; return []; }
    const cues: SoundCue[] = [];
    const emit = (sound: GameSound, key: string | number = hand.revision, presentation?: SoundCue['presentation']) => cues.push({ id: `${hand.id}:${key}:${sound}`, sound, ...(presentation ? { presentation } : {}) });
    if (!before || before.id !== hand.id) {
      if (hand.street === 'preflop' && hand.revision === 0) emit('deal', 'hole', { kind: 'hole' });
    } else if (hand.revision > before.revision) {
      // Optional metadata supports old servers without guessing actions from display text.
      const action = hand.audioAction;
      if (action && action.revision > before.revision && action.revision <= hand.revision) emit(action.allIn ? 'allIn' : action.kind, action.revision);
      // Independent transitions: a street-ending call must not hide the card sound.
      // One reveal sound per street (the flop is one unit). If several streets arrive at once,
      // only the latest street is announced; the earlier ones are already stale.
      if (hand.board.length > before.board.length) {
        const index = hand.board.length <= 3 ? 0 : hand.board.length - 1;
        emit(index === 0 ? 'flopReveal' : index === 3 ? 'turnReveal' : 'riverReveal', 'board:' + index, { kind: 'board', index });
      }
      // FT-UI-026: after settlement a player showed or hid cards (fold / win without showdown). The server makes each
      // request one event with its own revision (both reserved cards = one request), so one flip sound per changed
      // revision, however close together: no time grouping. A repeated or older snapshot never gets here.
      if (hand.street === 'complete' && before.street === 'complete'
        && hand.players.some(p => { const was = before.players.find(x => x.id === p.id); return !!was && publicCards(was) !== publicCards(p); }))
        emit('cardShow', 'show:' + hand.revision);
      if (hand.street === 'complete' && before.street !== 'complete') {
        this.completedHand = hand.id;
        // 8-2 R2 (UX-M1): heard when the payout starts on the table (the motion tracker's start time), not on receipt.
        cues.push({ id: `${hand.id}:${hand.revision}:potCollect`, sound: 'potCollect', waitFor: 'payout' });
        if (hand.payouts.some(p => p.playerId === playerId && p.amount > 0)) emit('victory');
      }
    }
    if (hand.street === 'complete' && this.completedHand === hand.id && this.shuffledHand !== hand.id
      && nextHandAt && nextHandAt - now <= 5000 && nextHandAt - now > 0) {
      this.shuffledHand = hand.id;
      emit('shuffle', 'between-hands');
    }
    const myTurn = hand.actorId === playerId && !!hand.legal;
    const turnKey = `${hand.id}:${hand.deadline}`;
    if (myTurn && (!before || before.id !== hand.id || before.actorId !== playerId || before.deadline !== hand.deadline)) emit('myTurn', `turn:${hand.deadline}`);
    if (myTurn && hand.deadline && hand.deadline > now && hand.deadline - now <= 5000 && this.warned !== turnKey) {
      this.warned = turnKey; emit('warning', `turn:${hand.deadline}`);
    }
    return cues;
  }
}

import type { HandPlayer, HoldemView, LegalActions, PokerAction } from '@boardgame/shared';

// Betting amounts for the UI. The server's legal actions are the only rules used here; amounts are
// integer chips and a raise/bet amount is the street TOTAL ("raise to"), exactly what `act` expects
// (hand.ts: `to` = the player's roundBet after the action; never an increment added on top).

export function chipLabel(value: number, bigBlind: number, inBB: boolean): string {
  return inBB ? `${bbNumber(value, bigBlind)} BB` : value.toLocaleString();
}
/** BB value shown for a chip amount (two decimals at most). */
export const bbNumber = (chips: number, bigBlind: number) => Number((chips / bigBlind).toFixed(2));

/** Highest bet on the current street among players still in the hand (what a raise must exceed). */
export function streetBet(hand: Pick<HoldemView, 'players'>): number {
  return Math.max(0, ...hand.players.filter((p: HandPlayer) => !p.folded).map(p => p.roundBet));
}
/** BET when nobody has bet this street after the flop; RAISE otherwise (blinds count as a bet). */
export const raiseKind = (hand: Pick<HoldemView, 'players' | 'street'>): 'bet' | 'raise' => hand.street !== 'preflop' && streetBet(hand) === 0 ? 'bet' : 'raise';

/** Allowed totals: minimum legal raise (or the all-in total when that is smaller) up to all-in. */
export function raiseRange(legal: LegalActions) {
  return { min: Math.min(legal.minRaiseTo, legal.maxRaiseTo), max: legal.maxRaiseTo };
}

export interface RaisePreset { label: string; value: number; /** The ratio fell outside the legal range and was moved to its edge. */ clamped: boolean }
/**
 * Preflop, or facing a bet: 2x/3x/4x of the current street bet (BB when nobody has raised preflop).
 * After the flop with no bet yet: 1/3 pot, 1/2 pot, pot. Every value is clamped to the legal range,
 * so the amount shown is the amount submitted.
 */
export function raisePresets(hand: HoldemView): RaisePreset[] {
  const legal = hand.legal;
  if (!legal || !legal.canRaise) return [];
  const { min, max } = raiseRange(legal);
  const clamp = (raw: number) => Math.min(max, Math.max(min, raw));
  const facing = streetBet(hand);
  const raw: Array<[string, number]> = hand.street === 'preflop' || facing > 0
    ? [2, 3, 4].map(x => [`${x}x`, x * (hand.street === 'preflop' ? Math.max(facing, hand.bigBlind) : facing)])
    : [['1/3 팟', Math.round(hand.pot / 3)], ['1/2 팟', Math.round(hand.pot / 2)], ['팟', hand.pot]];
  return raw.map(([label, value]) => ({ label, value: clamp(value), clamped: clamp(value) !== value }));
}

/** Text typed in the amount box → integer chips (BB mode converts, rounding to the nearest chip). */
export function parseAmount(text: string, inBB: boolean, bigBlind: number): number | null {
  const t = text.trim();
  if (inBB) {
    if (!/^\d{1,9}(\.\d{1,2})?$/.test(t)) return null;
    const chips = Math.round(Number(t) * bigBlind);
    return Number.isSafeInteger(chips) && chips > 0 ? chips : null;
  }
  if (!/^\d{1,12}$/.test(t)) return null;
  const chips = Number(t);
  return Number.isSafeInteger(chips) && chips > 0 ? chips : null;
}
/** The amount box text for a chip amount in the current unit. */
export const amountText = (chips: number, inBB: boolean, bigBlind: number) => inBB ? String(bbNumber(chips, bigBlind)) : String(chips);
/** Characters accepted while typing (digits; one decimal point in BB mode). */
export const sanitizeAmount = (text: string, inBB: boolean) => inBB ? text.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1') : text.replace(/[^0-9]/g, '');

export type RaiseCheck = { ok: true; action: PokerAction; amount: number } | { ok: false; reason: string };
/** Whether a typed/selected total can be submitted as a raise (same limits as the server). */
export function checkRaise(total: number | null, legal: LegalActions, inBB: boolean, bigBlind: number): RaiseCheck {
  const { min, max } = raiseRange(legal);
  const show = (v: number) => chipLabel(v, bigBlind, inBB);
  if (!legal.canRaise) return { ok: false, reason: '지금은 올릴 수 없어요. 올인만 가능해요.' };
  if (total === null) return { ok: false, reason: inBB ? '금액을 BB 단위 숫자로 입력해 주세요 (소수점 둘째 자리까지).' : '금액을 칩 단위 정수로 입력해 주세요.' };
  if (total > max) return { ok: false, reason: `최대 ${show(max)}까지 가능해요.` };
  if (total < min && total !== max) return { ok: false, reason: `최소 ${show(min)} 이상이어야 해요.` };
  return { ok: true, action: 'raise', amount: total };
}

/** Vertical gauge: 0 = bottom (minimum) … 1 = top (maximum). Whole chips only. */
export function gaugeValue(ratio: number, min: number, max: number) {
  const r = Math.min(1, Math.max(0, Number.isFinite(ratio) ? ratio : 0));
  return max <= min ? max : Math.round(min + r * (max - min));
}
export const gaugeRatio = (value: number, min: number, max: number) => max <= min ? 1 : Math.min(1, Math.max(0, (value - min) / (max - min)));

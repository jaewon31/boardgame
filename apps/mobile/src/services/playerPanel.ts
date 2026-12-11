// 6-4-1 (FT-UI-022) player panel: pure geometry and status selection. Presentation only — every value shown
// comes from existing server state (hand, room, server-clock seconds); nothing here decides game state.

/** Default animal avatars (code-drawn SVG, components/AnimalAvatar.tsx). */
export const ANIMALS = ['cat', 'dog', 'fox', 'bear', 'panda', 'rabbit', 'tiger', 'owl', 'raccoon', 'chick', 'koala', 'penguin'] as const;
export type AnimalKind = typeof ANIMALS[number];

/** Stable default avatar for a player id (until profile avatars exist). Same id → same animal on every client. */
export function animalFor(id: string): AnimalKind {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ANIMALS[(h >>> 0) % ANIMALS.length];
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** Height of the status pill. It sits across the panel's bottom rim (prototype), so only half of it adds height. */
export const STATUS_ROW = 13;
/** Footprint below the panel row taken by the status pill (always reserved, so the seat never changes height). */
export const STATUS_BELOW = 7;
/** Space the avatar ring/neon may use outside the avatar (drawn as an overlay; 1 px is reserved in the row). */
export const GLOW = 3;

export interface PanelMetrics {
  /** Whole seat footprint (avatar + panel + status row); stageLayout uses width/height for spacing and bets. */
  width: number; height: number;
  avatar: number; panelHeight: number; rowHeight: number; card: number;
  /** Diameter of the empty-seat circle. */
  empty: number;
  /** Space reserved above the panel for the card backs (inside the footprint, so bets keep clear of them). */
  overhang: number;
  /** Footprint centre relative to the seat anchor, so the panel row (not the card strip) sits on the anchor. */
  offset: number;
}
/** Seat panel size for a table artwork of `imageWidth` px. Text sizes stay fixed (FT-UI-016: no blanket enlargement). */
export function panelMetrics(imageWidth: number): PanelMetrics {
  const avatar = clamp(Math.round(imageWidth * 0.085), 26, 38);
  // Name (11/13) + stack (12/14) + the upper half of the status pill that crosses the bottom rim + border.
  const panelHeight = Math.max(36, Math.round(avatar * 1.0));
  const rowHeight = Math.max(avatar, panelHeight) + 2;
  // Wide enough for a 7-digit stack at 11 px beside the avatar; narrow enough for the 10-seat top row at 320 px.
  const width = clamp(Math.round(imageWidth * 0.30), 88, 118);
  const card = Math.round(avatar * 0.52), overhang = Math.round(card * 1.4) - 1;
  return { width, avatar, panelHeight, rowHeight, height: overhang + rowHeight + STATUS_BELOW, card, overhang, offset: (STATUS_BELOW - overhang) / 2, empty: clamp(Math.round(imageWidth * 0.12), 44, 56) };
}
/** The viewer's own panel: larger avatar and stack, same structure. */
export function heroMetrics(imageWidth: number): PanelMetrics {
  const avatar = clamp(Math.round(imageWidth * 0.11), 36, 46);
  const panelHeight = Math.max(42, Math.round(avatar * 0.95));
  const rowHeight = Math.max(avatar, panelHeight) + 2;
  const width = clamp(Math.round(imageWidth * 0.34), 120, 160);
  return { width, avatar, panelHeight, rowHeight, height: rowHeight + STATUS_BELOW, card: 0, overhang: 0, offset: 0, empty: 0 };
}

/** Turn ring ratio and colour: the existing server-clock policy (gameInformation.turnVisual thresholds). */
export function turnRing(seconds: number, durationMs: number) {
  const ratio = Math.max(0, Math.min(1, seconds * 1000 / Math.max(1, durationMs)));
  return { ratio, low: ratio <= 0.2, color: ratio <= 0.2 ? '#FF847C' : ratio <= 0.5 ? '#F0C97A' : '#F2CF6B' };
}

export type LastAction = 'check' | 'call' | 'bet' | 'raise';
export interface PanelState {
  winner?: boolean; folded?: boolean; allIn?: boolean; active?: boolean;
  /** Seconds left on the server turn clock (only meaningful while active). */
  seconds?: number;
  /** false = disconnected; `held` = the seat is kept for a reconnect. */
  connected?: boolean; held?: boolean;
  /** The player left the room during this hand. */
  left?: boolean;
  standingUp?: boolean;
  /** 7-3 (FT-BUG-035): waiting-room seat state ("착석"), shown in the status row only when nothing else is. */
  note?: string;
  /** Pot contribution label for players whose own client may not show their bets (handStatus.showContribution). */
  contribution?: string;
  /** Last betting action this street (presentation only). */
  action?: LastAction;
}
export type StatusKind = 'winner' | 'timer' | 'allin' | 'fold' | 'contribution' | 'action' | 'presence' | 'none';
export interface PanelStatus { kind: StatusKind; label: string; tone: 'gold' | 'neon' | 'red' | 'muted' | 'plain' }
const ACTION_LABEL: Record<LastAction, string> = { check: 'CHECK', call: 'CALL', bet: 'BET', raise: 'RAISE' };

/**
 * One status for the single status row, most important first, so extra states never add lines.
 * Connection (disconnected / reconnecting / left) is shown on the avatar instead (`presence()`), which is why
 * the former second line ("팟 기여 …" under "ALL IN · 연결 끊김") no longer grows the seat.
 */
export function panelStatus(s: PanelState): PanelStatus {
  if (s.winner) return { kind: 'winner', label: 'WINNER', tone: 'gold' };
  if (s.active && !s.folded) return { kind: 'timer', label: String(Math.max(0, s.seconds ?? 0)), tone: 'neon' };
  // A player who left during the hand: "퇴장" first (the old seat line read "퇴장 · 폴드" / "퇴장 · ALL IN").
  if (s.left) return s.allIn ? { kind: 'presence', label: '퇴장 · ALL-IN', tone: 'red' } : s.folded ? { kind: 'presence', label: '퇴장 · FOLD', tone: 'muted' } : { kind: 'presence', label: '퇴장', tone: 'muted' };
  if (s.allIn) return { kind: 'allin', label: 'ALL-IN', tone: 'red' };
  if (s.folded) return { kind: 'fold', label: 'FOLD', tone: 'muted' };
  if (s.contribution) return { kind: 'contribution', label: `기여 ${s.contribution}`, tone: 'plain' };
  if (s.action) return { kind: 'action', label: ACTION_LABEL[s.action], tone: 'plain' };
  if (s.standingUp) return { kind: 'presence', label: '판 후 일어남', tone: 'muted' };
  // Nothing more important: say the connection state in words too (the avatar mark alone is easy to miss).
  if (s.connected === false) return { kind: 'presence', label: s.held ? '자리 보존' : '연결 끊김', tone: 'muted' };
  if (s.note) return { kind: 'presence', label: s.note, tone: 'muted' };
  return { kind: 'none', label: '', tone: 'plain' };
}
/** Connection mark on the avatar (icon + accessible text). */
export function presence(s: PanelState): { mark: 'offline' | 'reconnect' | 'left' | null; text: string } {
  if (s.left) return { mark: 'left', text: '퇴장' };
  if (s.connected === false) return s.held ? { mark: 'reconnect', text: '재접속 대기' } : { mark: 'offline', text: '연결 끊김' };
  return { mark: null, text: '' };
}
/** Accessible description of the whole seat (the visible row is shortened, the label is complete). */
export function panelLabel(name: string, stack: string, s: PanelState, host = false) {
  const st = panelStatus(s), p = presence(s);
  return [name, host ? '방장' : '', `보유 ${stack}`, st.kind === 'timer' ? `차례 · ${st.label}초 남음` : st.label, p.text].filter(Boolean).join(', ');
}

/** Text width estimate (Inter, tabular figures) used to pick a stack size that never needs an ellipsis. */
export function textWidth(label: string, fontSize: number) {
  let w = 0;
  for (const ch of label) w += /[0-9]/.test(ch) ? 0.66 : /[,.]/.test(ch) ? 0.3 : ch === ' ' ? 0.28 : /[A-Z]/.test(ch) ? 0.66 : 0.6;
  return w * fontSize;
}
/** Largest stack size (12 → 11 → 10 px) whose label fits `available`; null = even 10 px does not fit. */
export function stackFont(label: string, available: number, sizes: number[] = [12, 11, 10]): number | null {
  return sizes.find(size => textWidth(label, size) + 1 <= available) ?? null;
}
/** Short form for very large stacks, used only when the full number does not fit (2026-11-30 decision): 1M, 12.5M, 123.5M. */
export function compactChips(value: number) {
  if (value >= 1e9) return `${+(value / 1e9).toFixed(value >= 1e10 ? 0 : 1)}B`;
  if (value >= 1e6) return `${+(value / 1e6).toFixed(1)}M`;
  if (value >= 1e4) return `${+(value / 1e3).toFixed(1)}K`;
  return value.toLocaleString();
}

/** Turn-glow look (6-4-1 round 2). `basic` = first preview, `strong` = core rim + wide soft halo, `animated` = strong + slow pulse/sweep. */
export type GlowStyle = 'basic' | 'strong' | 'animated';
export interface TurnGlow {
  phase: 'calm' | 'half' | 'low';
  /** Sharp rim, timer arc and timer pill colour. */
  core: string;
  /** Halo colour as "r,g,b" (alpha is applied per layer). */
  rgb: string;
  /** Halo strength multiplier: grows as time runs out. */
  intensity: number;
  /** One full breath of the pulse (ms); ≥ 1.4 s, never a blink. */
  pulseMs: number;
}
/** Colour and strength by remaining time: same 50 % / 20 % thresholds as the server-clock turn timer. */
export function turnGlow(seconds: number, durationMs: number): TurnGlow {
  const { ratio } = turnRing(seconds, durationMs);
  if (ratio <= 0.2) return { phase: 'low', core: '#FF7A5C', rgb: '255,96,70', intensity: 1.3, pulseMs: 1400 };
  if (ratio <= 0.5) return { phase: 'half', core: '#FFC24F', rgb: '255,170,48', intensity: 1.15, pulseMs: 2000 };
  return { phase: 'calm', core: '#FFE08A', rgb: '255,204,84', intensity: 1, pulseMs: 2600 };
}
/** Halo layers outside a rim: distance (px), stroke (px) and alpha, scaled by the phase intensity. */
export function haloLayers(intensity: number) {
  return [{ spread: 2, width: 1.5, alpha: 0.6 }, { spread: 4.5, width: 3, alpha: 0.3 }, { spread: 8, width: 4, alpha: 0.13 }]
    .map(l => ({ ...l, alpha: Math.min(1, +(l.alpha * intensity).toFixed(3)) }));
}

/** Low-power hint (web): few cores, little memory or data saver. Native has no reliable signal yet → false. */
export function lowPowerHint(nav?: { hardwareConcurrency?: number; deviceMemory?: number; connection?: { saveData?: boolean } } | null) {
  if (!nav) return false;
  return (nav.hardwareConcurrency !== undefined && nav.hardwareConcurrency <= 2) || (nav.deviceMemory !== undefined && nav.deviceMemory <= 2) || !!nav.connection?.saveData;
}
/** Adopted look (2026-11-30): animated; reduce-motion or low-power falls back to the static strong look. */
export function resolveGlow(glow: GlowStyle, env: { reducedMotion: boolean; lowPower: boolean }): GlowStyle {
  return glow === 'animated' && (env.reducedMotion || env.lowPower) ? 'strong' : glow;
}

/**
 * Panel state of a dealt player from the server state only (FT-UI-022 game application). Same rules as the
 * former seat line (removed in 6-4-6) and TurnTimer: the clock shows only for the actor, outside a
 * runout and before settlement. `contribution` is the caller's chip/BB label when showContribution() is true.
 */
export function panelStateFor(player: { id: string; folded: boolean; allIn: boolean }, hand: { actorId: string | null; runout?: unknown; street: string; payouts: { playerId: string; amount: number }[] },
  room: { players: { id: string; connected: boolean; seatHeldUntil?: number | null; standingUp?: boolean }[] }, seconds: number, contribution?: string): PanelState {
  const member = room.players.find(m => m.id === player.id);
  return {
    winner: hand.payouts.some(p => p.playerId === player.id && p.amount > 0),
    folded: player.folded, allIn: player.allIn,
    active: player.id === hand.actorId && !hand.runout && hand.street !== 'complete', seconds,
    left: !member, connected: member ? member.connected : undefined, held: !!member?.seatHeldUntil,
    standingUp: !!member?.standingUp, contribution,
  };
}

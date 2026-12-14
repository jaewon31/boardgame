import { memo, useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { Animated, AppState, Easing, Platform, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';
import type { Card } from '@boardgame/shared';
import { CardFace, useReducedMotion } from './PokerCards';
import { AnimalAvatar } from './AnimalAvatar';
import { GLOW, STATUS_ROW, haloLayers, lowPowerHint, panelLabel, resolveGlow, panelStatus, presence, stackFont, turnGlow, turnRing, type AnimalKind, type GlowStyle, type PanelMetrics, type PanelState, type TurnGlow } from '../services/playerPanel';
import { font } from '../design/tokens';
import { ALL_IN_KEYS, type PanelFlash } from '../services/tableMotion';

// 6-4-1 (FT-UI-022) player panel — PREVIEW STAGE, not used by the game screen yet.
// Layout (prototype docs/design/references/player-panel-prototype.png): round avatar overlapping the left end of
// a black rounded panel (ivory name over gold stack), card backs tucked over the avatar/panel joint, D/SB/BB
// discs at the avatar's lower left, and ONE fixed status row underneath. Every seat has the same footprint
// (PanelMetrics.width × height) whatever its state, so badges and states never push neighbours.

export const panelInk = {
  panel: 'rgba(10,12,11,0.92)', heroPanel: 'rgba(14,18,16,0.95)',
  name: '#F4EEDD', stack: '#E3C98A', mutedName: '#B9B2A2', mutedStack: '#A8956A',
  rim: 'rgba(201,167,90,0.5)', heroRim: '#C9A75A', mutedRim: 'rgba(110,104,90,0.38)',
  neon: '#F2CF6B', neonHalo: 'rgba(242,207,107,0.32)', winner: '#E3C98A',
  // 6-4-5 winner: soft champagne line outside the rim and a warmer panel body (static; the turn look is bright neon + timer).
  winnerHalo: 'rgba(227,201,138,0.42)', winnerPanel: 'rgba(34,28,16,0.94)',
} as const;
export type Badge = 'D' | 'SB' | 'BB';
export type RingTone = 'subtle' | 'hero' | 'neon' | 'winner' | 'muted';

// ── Small code icons (SVG, no emoji) ────────────────────────────────────────────────────────────────
const Icon = ({ d, size, color, stroke = false }: { d: string; size: number; color: string; stroke?: boolean }) =>
  <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
    <Path d={d} fill={stroke ? 'none' : color} stroke={stroke ? color : 'none'} strokeWidth={stroke ? 2.6 : 0} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>;
const ICONS = {
  offline: 'M3 3L21 21M8.5 16.5A5 5 0 0 1 15.5 16.5M5 13A10 10 0 0 1 11 10.1M19 13A10 10 0 0 0 16.6 11.4M12 20H12.01',
  reconnect: 'M20 12A8 8 0 1 1 17.7 6.3M20 4V9H15',
  left: 'M14 4H19V20H14M10 8L6 12L10 16M6 12H15',
  hourglass: 'M7 3H17M7 21H17M8 3C8 8 16 9 16 12C16 15 8 16 8 21M16 3C16 8 8 9 8 12',
  plus: 'M12 5V19M5 12H19',
  clock: 'M12 7V12L15 14M21 12A9 9 0 1 1 3 12A9 9 0 0 1 21 12Z',
  // 7-3 host mark: filled crown (three points on a band), drawn in the champagne stack gold.
  crown: 'M2.5 7.2L7.6 11.6L12 4L16.4 11.6L21.5 7.2L19.4 17.6H4.6ZM4.6 19.2H19.4V21H4.6Z',
};
/** 7-3 host crown: fixed size (seat / hero), inside the panel's top-right corner. */
const CROWN = { seat: 10, hero: 12 } as const;

// ── Turn glow motion (round 2): slow breathing + a light sweep. Opacity/rotation only (native driver, no layout). ──
function useLoop(active: boolean, ms: number, mode: 'breath' | 'spin') {
  const value = useRef(new Animated.Value(mode === 'breath' ? 1 : 0)).current;
  useEffect(() => {
    if (!active) { value.setValue(mode === 'breath' ? 1 : 0); return; }
    value.setValue(0);
    const loop = mode === 'breath'
      ? Animated.loop(Animated.sequence([
        Animated.timing(value, { toValue: 1, duration: ms / 2, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(value, { toValue: 0, duration: ms / 2, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]))
      : Animated.loop(Animated.timing(value, { toValue: 1, duration: ms, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [active, ms, mode, value]);
  return value;
}
/** Halo opacity for the turn glow: steady for `strong`, breathing 0.55 ↔ 1 for `animated` (static if reduce motion). */
type Pulse = { animate: boolean; opacity: Animated.AnimatedInterpolation<number> | number; css?: object };
const WEB = Platform.OS === 'web';
/**
 * Web: the browser animates opacity/rotation itself (CSS keyframes on the compositor) — no JS work per frame.
 * react-native-web only turns `animationKeyframes` into @keyframes through StyleSheet.create, so the three breath
 * speeds (turnGlow.pulseMs: 2600 / 2000 / 1400 ms) and the sweep are compiled once here (web only).
 * FT-BUG-022: stepped timing. A smooth curve makes the page composite a new frame on every display refresh; with
 * steps it only redraws when the glow actually changes (breath ≈ 8 updates/s with 0.045 opacity steps, sweep ≈ 15/s),
 * measured 1.57 → ~0.2 CPU cores for 21 tables in one headless Chrome. Colours, sizes and strength are unchanged.
 */
export const GLOW_STEPS = { breath: 10, sweep: 48 } as const;
const breathOf = (ms: number) => ({ animationKeyframes: [{ '0%': { opacity: 0.55 }, '100%': { opacity: 1 } }], animationDuration: `${ms / 2}ms`,
  animationIterationCount: 'infinite', animationDirection: 'alternate', animationTimingFunction: `steps(${GLOW_STEPS.breath}, end)` });
const webAnim: Record<string, object> = WEB ? StyleSheet.create({
  b2600: breathOf(2600), b2000: breathOf(2000), b1400: breathOf(1400),
  spin: { animationKeyframes: [{ '0%': { transform: [{ rotate: '0deg' }] }, '100%': { transform: [{ rotate: '360deg' }] } }], animationDuration: '3200ms', animationIterationCount: 'infinite', animationTimingFunction: `steps(${GLOW_STEPS.sweep}, end)` },
} as never) : {};
const webBreath = (ms: number) => webAnim[`b${ms}`] ?? webAnim.b2600;
const webSpin = webAnim.spin;
/**
 * Is the page on screen? Web/PWA: document.visibilityState; native: AppState. One shared subscription. Only the
 * decorative glow motion stops while hidden — game state, sockets and the server-clock timer are not touched, and
 * the glow resumes from the current state on return.
 */
const visibility = {
  get: () => WEB ? typeof document === 'undefined' || document.visibilityState !== 'hidden' : AppState.currentState !== 'background',
  subscribe: (onChange: () => void) => {
    if (WEB) { if (typeof document === 'undefined') return () => {}; document.addEventListener('visibilitychange', onChange); return () => document.removeEventListener('visibilitychange', onChange); }
    const sub = AppState.addEventListener('change', onChange); return () => sub.remove();
  },
};
export const usePageVisible = () => useSyncExternalStore(visibility.subscribe, visibility.get, () => true);
function useGlowOpacity(glow: GlowStyle, look: TurnGlow | null): Pulse {
  const reduced = useReducedMotion(), visible = usePageVisible();
  const animate = glow === 'animated' && !!look && !reduced && visible;
  // Native: one native-driver loop (UI thread). Web: CSS keyframes instead of a JS loop.
  const breath = useLoop(animate && !WEB, look?.pulseMs ?? 2600, 'breath');
  if (!animate) return { animate, opacity: 1 };
  return WEB ? { animate, opacity: 1, css: webBreath(look!.pulseMs) } : { animate, opacity: breath.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }) };
}
const PAD = 11; // room for the widest avatar halo layer

/** Ring, neon halo and turn arc around any avatar art (animal now, profile photo later). */
export function AvatarFrame({ size, tone = 'subtle', ring, dim = false, mark, glow = 'basic', look = null, pulse, children }: {
  size: number; tone?: RingTone; ring?: { ratio: number; color: string } | null; dim?: boolean;
  mark?: 'offline' | 'reconnect' | 'left' | null;
  /** Turn glow style and its colour/strength (only used with tone 'neon'). */
  glow?: GlowStyle; look?: TurnGlow | null;
  /** The panel's breath, shared so a seat runs one pulse (standalone frames make their own). */
  pulse?: Pulse; children: ReactNode;
}) {
  const outer = size + GLOW * 2, c = outer / 2, r = size / 2 + 0.75;
  const strong = tone === 'neon' && glow !== 'basic' && !!look;
  const rim = strong ? look!.core : tone === 'neon' ? panelInk.neon : tone === 'winner' ? panelInk.winner : tone === 'hero' ? panelInk.heroRim : tone === 'muted' ? panelInk.mutedRim : panelInk.rim;
  const arc = ring ? 2 * Math.PI * (r + 0.5) : 0;
  const own = useGlowOpacity(pulse ? 'strong' : glow, strong && !pulse ? look : null);
  const { animate, opacity, css } = strong && pulse ? pulse : own;
  const spin = useLoop(animate && !WEB, 3200, 'spin');
  const big = outer + PAD * 2, bc = big / 2;
  return <View style={{ width: outer, height: outer }}>
    {/* Strong glow: soft halo rings spreading outward (same layers as the panel), drawn behind the art. */}
    {strong && <Animated.View testID="avatar-halo" pointerEvents="none" style={[{ position: 'absolute', left: -PAD, top: -PAD, width: big, height: big, opacity }, css]}>
      <Svg width={big} height={big} accessible={false}>
        {haloLayers(look!.intensity).map((l, i) => <Circle key={i} cx={bc} cy={bc} r={r + l.spread} stroke={`rgba(${look!.rgb},${l.alpha})`} strokeWidth={l.width} fill="none" />)}
      </Svg>
    </Animated.View>}
    <View style={{ position: 'absolute', left: GLOW, top: GLOW, width: size, height: size, borderRadius: size / 2, overflow: 'hidden' }}>
      {children}
      {dim && <View testID="avatar-dim" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(8,10,9,0.5)' }]} />}
    </View>
    <Svg width={outer} height={outer} style={StyleSheet.absoluteFill} accessible={false} pointerEvents="none">
      {tone === 'neon' && !strong && <Circle cx={c} cy={c} r={r + 1.5} stroke={panelInk.neonHalo} strokeWidth={3} fill="none" />}
      <Circle cx={c} cy={c} r={r} stroke={rim} strokeWidth={strong ? 2.2 : tone === 'subtle' || tone === 'muted' ? 1.2 : 1.6} fill="none" opacity={strong && ring ? 0.45 : 1} />
      {/* Remaining turn time, clockwise from 12 o'clock (server clock seconds → turnRing). */}
      {ring && <G transform={`rotate(-90 ${c} ${c})`}>
        <Circle testID="turn-ring" cx={c} cy={c} r={r + 0.5} stroke={strong ? look!.core : ring.color} strokeWidth={strong ? 2.8 : 2.4} fill="none" strokeLinecap="round"
          strokeDasharray={`${arc * ring.ratio} ${arc}`} />
      </G>}
    </Svg>
    {/* Animated variant: a short bright glint travelling round the rim (one lap per 3.2 s). */}
    {animate && <Animated.View testID="avatar-sweep" pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, width: outer, height: outer },
      WEB ? webSpin : { transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }]}>
      <Svg width={outer} height={outer} accessible={false}>
        <Circle cx={c} cy={c} r={r + 0.5} stroke="rgba(255,246,216,0.95)" strokeWidth={2.2} fill="none" strokeLinecap="round" strokeDasharray={`${2 * Math.PI * (r + 0.5) * 0.08} ${2 * Math.PI * (r + 0.5)}`} />
      </Svg>
    </Animated.View>}
    {mark && <View testID={`avatar-mark-${mark}`} style={[styles.mark, { left: GLOW - 3, top: GLOW - 3 }]}>
      <Icon d={ICONS[mark]} size={9} color="#F4EEDD" stroke />
    </View>}
  </View>;
}

function BadgeDisc({ badge, big }: { badge: Badge; big?: boolean }) {
  return <View style={[styles.badge, badge === 'D' ? styles.dealer : styles.blind]}><Text style={[styles.badgeText, big && styles.badgeTextBig, badge === 'D' && { color: '#17130B' }]}>{badge}</Text></View>;
}

/** The single status row: one pill, the most important state (services/playerPanel.panelStatus). */
function StatusPill({ state, durationMs, mine, glowLook }: { state: PanelState; durationMs: number; mine?: boolean; glowLook?: TurnGlow | null }) {
  const st = panelStatus(state);
  if (st.kind === 'none') return null;
  if (st.kind === 'timer') {
    // Strong glow: the pill uses the same core colour as the rims; its dark fill keeps the seconds readable.
    const color = glowLook ? glowLook.core : turnRing(state.seconds ?? 0, durationMs).color;
    return <View testID="turn-timer" accessibilityLabel={`${st.label}초 남음`}><View testID="status-timer" style={[styles.pill, { borderColor: color, borderWidth: glowLook ? 1.5 : 1, backgroundColor: 'rgba(10,12,11,0.95)' }]}>
      <Icon d={ICONS.clock} size={9} color={color} stroke />
      <Text style={[styles.pillText, { color, fontVariant: ['tabular-nums'] }]}>{st.label}</Text>
    </View></View>;
  }
  const look = st.tone === 'gold' ? { bg: panelInk.winner, fg: '#17130B' } : st.tone === 'red' ? { bg: '#8E2230', fg: '#FFE7E3' }
    : st.tone === 'muted' ? { bg: 'rgba(58,58,55,0.92)', fg: '#D3CDBF' } : { bg: 'rgba(6,10,9,0.82)', fg: mine ? panelInk.name : '#E8E2D3' };
  return <View testID={`status-${st.kind}`} style={[styles.pill, { backgroundColor: look.bg }]}><Text numberOfLines={1} style={[styles.pillText, { color: look.fg }]}>{st.label}</Text></View>;
}

export interface PlayerPanelProps {
  name: string; stack: string;
  /** Shorter stack text used only when even 10 px cannot show `stack` (see compactChips; decision pending). */
  stackShort?: string;
  metrics: PanelMetrics; state: PanelState;
  /** Default animal (used when no `avatar` art is given). */
  animal: AnimalKind;
  /** Custom art (e.g. a profile photo) drawn inside the same frame. */
  avatar?: ReactNode;
  badges?: Badge[];
  /** Hole cards for opponents: undefined entries draw backs; omit/empty to hide (game policy decides). */
  cards?: (Card | undefined)[];
  durationMs?: number;
  variant?: 'seat' | 'hero';
  /** Which end of the panel the card backs sit on: 'end' for right-hand seats keeps them off the board. */
  cardSide?: 'start' | 'end';
  /** Turn glow look. Adopted default (2026-11-30): 'animated'; 'strong' and 'basic' remain for comparison. Only the player on the clock uses it. */
  glow?: GlowStyle;
  /** Low-power override (preview/tests). Omitted: web hint from navigator (cores, memory, data saver); native: false. */
  lowPower?: boolean;
  /** Draws one hole card (the table passes PlayingCard with its deal/reveal motion). Default: a static CardFace. */
  renderCard?: (card: Card | undefined, index: number, width: number) => ReactNode;
  /** Fade the card strip with a folded / left panel (default). The table passes false: FoldRevealCard greys the cards itself. */
  dimCards?: boolean;
  /** Inside a labelled button (seat press targets): the button carries the label, the panel stays out of the tree. */
  decorative?: boolean;
  /** 7-3: this player is the room's host (room.hostId): a small crown in the panel's top-right corner. */
  host?: boolean;
  /** 8-2: a short highlight over the panel (all-in purple rim + halo, or the rebuy's brighter stack area). Display only. */
  flash?: PanelFlash | null;
}

/**
 * 8-2 panel highlight, drawn in the panel's own footprint (no size or position change) and gone after its time.
 * All-in: amethyst rim and halo (the ALL-IN button family), distinct from the gold turn neon and the champagne winner.
 * Rebuy: the panel body lights up once (250 ms). Runs from the flash's own start time, so a re-render does not restart it.
 */
function PanelFlashView({ flash, left, top, right, height, radius }: { flash: PanelFlash; left: number; top: number; right: number; height: number; radius: number }) {
  const p = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const elapsed = Math.max(0, performance.now() - flash.startedAt);
    if (elapsed >= flash.durationMs) { p.setValue(1); return; }
    p.setValue(elapsed / flash.durationMs);
    const run = Animated.timing(p, { toValue: 1, duration: flash.durationMs - elapsed, easing: Easing.linear, useNativeDriver: true });
    run.start();
    return () => run.stop();
  }, [p, flash]);
  const allIn = flash.kind === 'allIn';
  // 8-2 R1 (AN82-03): the all-in light follows the splash (in 150 · hold 650 · out 200 of 1,000 ms).
  const opacity = p.interpolate(allIn ? { inputRange: [0, ALL_IN_KEYS.in, ALL_IN_KEYS.out, 1], outputRange: [0, 1, 1, 0] } : { inputRange: [0, 0.2, 1], outputRange: [0, 1, 0] });
  return <Animated.View testID={`panel-flash-${flash.kind}`} {...({ dataSet: { start: Math.round(flash.startedAt) } } as object)} pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity }]}>
    {allIn ? <>
      {[{ spread: 2, width: 1.5, alpha: 0.7 }, { spread: 5, width: 3, alpha: 0.32 }, { spread: 9, width: 4, alpha: 0.14 }].map((l, i) =>
        <View key={i} style={{ position: 'absolute', left: left - l.spread, top: top - l.spread, right: right - l.spread, height: height + l.spread * 2, borderRadius: radius + l.spread, borderWidth: l.width, borderColor: `rgba(${FLASH_INK.halo},${l.alpha})` }} />)}
      <View style={[{ position: 'absolute', left, top, right, height, borderRadius: radius, borderWidth: 2, borderColor: FLASH_INK.rim }, styles.allInShadow]} />
    </> : <View style={{ position: 'absolute', left, top, right, height, borderRadius: radius, borderWidth: 1.5, borderColor: FLASH_INK.rebuyRim, backgroundColor: FLASH_INK.rebuyFill }} />}
  </Animated.View>;
}
/** 8-2 highlight colours: all-in amethyst (actionFinish GEM_LOOKS.allIn family), rebuy warm light. */
export const FLASH_INK = { rim: '#B57AD8', halo: '160,96,204', rebuyRim: 'rgba(255,230,170,0.9)', rebuyFill: 'rgba(255,232,180,0.22)' } as const;

/** Strong turn glow around the panel: sharp core rim is the panel border; these soft rims spread outward. */
function PanelHalo({ left, top, right, height, radius, look, pulse }: { left: number; top: number; right: number; height: number; radius: number; look: TurnGlow; pulse: Pulse }) {
  return <Animated.View testID="panel-halo" pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: pulse.opacity }, pulse.css]}>
    {haloLayers(look.intensity).map((l, i) => <View key={i} style={{ position: 'absolute', left: left - l.spread, top: top - l.spread, right: right - l.spread, height: height + l.spread * 2,
      borderRadius: radius + l.spread, borderWidth: l.width, borderColor: `rgba(${look.rgb},${l.alpha})` }} />)}
  </Animated.View>;
}

export const PlayerPanel = memo(function PlayerPanel({ name, stack, stackShort, metrics: m, state, animal, avatar, badges = [], cards, durationMs = 30000, variant = 'seat', cardSide = 'start', glow = 'animated', lowPower, renderCard, dimCards = true, decorative = false, host = false, flash }: PlayerPanelProps) {
  const hero = variant === 'hero';
  // 6-4-6 (FT-UI-016): roomier seat panels (360 px+ tables) get 12 px names and larger D/SB/BB letters; 320 px keeps 11 px.
  const roomy = !hero && m.panelHeight >= 38 && m.width >= 104;
  const st = panelStatus(state), p = presence(state);
  const turn = st.kind === 'timer';
  const muted = !!state.folded || !!state.left;
  const winner = !turn && !!state.winner;
  const tone: RingTone = turn ? 'neon' : state.winner ? 'winner' : muted ? 'muted' : hero ? 'hero' : 'subtle';
  const ring = turn ? turnRing(state.seconds ?? 0, durationMs) : null;
  const A = m.avatar, P = m.panelHeight;
  // Card backs sit in the reserved strip above the panel and only touch its top rim, so they never cover the name.
  const avatarTop = m.overhang + (m.rowHeight - A) / 2 - GLOW, panelTop = m.overhang + (m.rowHeight - P) / 2;
  const panelLeft = GLOW + A * 0.6, textLeft = GLOW + A + 4 - panelLeft;
  const available = m.width - GLOW - panelLeft - textLeft - 6;
  const sizes = hero ? [15, 14, 13, 12] : [12, 11, 10];
  const fitted = stackFont(stack, available, sizes);
  const stackText = fitted ? stack : stackShort ?? stack, stackSize = fitted ?? sizes[sizes.length - 1];
  const faceUp = !!cards?.some(Boolean), cw = Math.round(m.card * (faceUp ? 1.3 : 1));
  // Reduce motion or a low-power device: the animated look falls back to the static strong look.
  const reduced = useReducedMotion();
  const effective = resolveGlow(glow, { reducedMotion: reduced, lowPower: lowPower ?? (Platform.OS === 'web' && lowPowerHint(globalThis.navigator as never)) });
  const look = turn && effective !== 'basic' ? turnGlow(state.seconds ?? 0, durationMs) : null;
  const pulse = useGlowOpacity(effective, look);
  const radius = Math.min(12, P / 2), crown = hero ? CROWN.hero : CROWN.seat;
  const rim = look ? look.core : turn ? panelInk.neon : state.winner ? panelInk.winner : muted ? panelInk.mutedRim : hero ? panelInk.heroRim : panelInk.rim;
  return <View testID={hero ? 'panel-hero' : 'player-panel'} accessible={!decorative} accessibilityLabel={decorative ? undefined : panelLabel(name, stack, state, host)}
    style={{ width: m.width, height: m.height }}>
    {/* Basic neon halo: a second, wider rim inside the seat footprint (web/iOS add a soft shadow). */}
    {turn && !look && <View pointerEvents="none" style={[styles.halo, { left: panelLeft - GLOW, top: panelTop - GLOW, right: 0, height: P + GLOW * 2, borderRadius: P / 2 + GLOW }]} />}
    {/* Strong glow: three soft rims spreading 2/4.5/8 px outward (every platform), breathing in the animated look. */}
    {look && <PanelHalo left={panelLeft} top={panelTop} right={GLOW} height={P} radius={radius} look={look} pulse={pulse} />}
    {/* Winner (hand over until the next deal): static champagne halo in the same footprint as the basic turn halo — no size or position change. */}
    {winner && <View testID="winner-halo" pointerEvents="none" style={[styles.winHalo, { left: panelLeft - GLOW, top: panelTop - GLOW, right: 0, height: P + GLOW * 2, borderRadius: radius + GLOW }]} />}
    <View testID="panel-box" style={[styles.panel, hero && { backgroundColor: panelInk.heroPanel }, winner && { backgroundColor: panelInk.winnerPanel }, {
      left: panelLeft, right: GLOW, top: panelTop, height: P, borderRadius: radius, borderColor: rim,
      borderWidth: look ? 2 : turn || state.winner || hero ? 1.5 : 1, paddingLeft: textLeft, paddingBottom: STATUS_ROW / 2 - 1,
    }, turn && !look && styles.neonShadow, look && strongShadow(look), winner && styles.winShadow]}>
      <Text testID="panel-name" numberOfLines={1} style={[styles.name, (hero || roomy) && styles.heroName, muted && { color: panelInk.mutedName }, host && { marginRight: crown - 2 }]}>{name}</Text>
      <Text testID="panel-stack" numberOfLines={1} style={[styles.stack, { fontSize: stackSize, lineHeight: stackSize + 2 }, muted && { color: panelInk.mutedStack }]}>{stackText}</Text>
    </View>
    <View testID="panel-avatar" style={{ position: 'absolute', left: 0, top: avatarTop }}>
      <AvatarFrame size={A} tone={tone} ring={ring} dim={muted} mark={p.mark} glow={effective} look={look} pulse={pulse}>{avatar ?? <AnimalAvatar kind={animal} size={A} />}</AvatarFrame>
    </View>
    {!!cards?.length && <View testID="panel-cards" pointerEvents="none" style={[{ position: 'absolute', flexDirection: 'row', top: panelTop - cw * 1.4 + 1, opacity: muted && dimCards ? 0.55 : 1 }, cardSide === 'end' ? { right: GLOW + 6 } : { left: GLOW + A * 0.78 }]}>
      {/* 6-4-6 (FT-BUG-020): face-up cards sit side by side (1 px apart) so the second card's rank index is never covered; backs still overlap. */}
      {cards.map((card, i) => <View key={i} style={i ? { marginLeft: faceUp ? 1 : -cw * 0.45 } : undefined}>{renderCard ? renderCard(card, i, cw) : <CardFace card={card} back={!card} width={cw} />}</View>)}
    </View>}
    {/* Host crown: inside the rim at the top-right, above the stack line and below the card strip; the name stops before it. */}
    {host && <View testID="panel-host" pointerEvents="none" style={{ position: 'absolute', right: GLOW + 3, top: panelTop + 2, width: crown, height: crown }}>
      <Icon d={ICONS.crown} size={crown} color={muted ? panelInk.mutedStack : panelInk.stack} /></View>}
    {badges.length > 0 && <View testID="panel-badges" pointerEvents="none" style={[styles.badges, { left: 0, top: avatarTop + GLOW + A - 12 }]}>{badges.map(b => <BadgeDisc key={b} badge={b} big={roomy || hero} />)}</View>}
    {/* 8-2 R2 (UX82-01): the all-in light is drawn under the status row, so its rim never crosses the ALL-IN / FOLD / WINNER pill. */}
    {flash && <PanelFlashView key={flash.id} flash={flash} left={panelLeft} top={panelTop} right={GLOW} height={P} radius={radius} />}
    <View testID="panel-status" pointerEvents="none" style={[styles.statusRow, { top: panelTop + P - STATUS_ROW / 2, left: panelLeft, right: GLOW, height: STATUS_ROW }]}>
      <StatusPill state={state} durationMs={durationMs} mine={hero} glowLook={look} />
    </View>
  </View>;
});

/** Empty physical seat: a ring the viewer can take (gold dashed + plus), a pending request (hourglass), or idle. */
export function EmptySeatPanel({ metrics: m, kind, decorative = false }: { metrics: PanelMetrics; kind: 'open' | 'pending' | 'idle'; decorative?: boolean }) {
  const d = Math.min(m.empty, m.rowHeight), color = kind === 'open' ? panelInk.neon : kind === 'pending' ? panelInk.stack : panelInk.mutedRim;
  return <View testID={`empty-seat-${kind}`} accessible={!decorative} accessibilityLabel={decorative ? undefined : kind === 'open' ? '빈자리, 착석 가능' : kind === 'pending' ? '착석 승인 대기' : '빈자리'}
    style={{ width: m.width, height: m.height, alignItems: 'center' }}>
    <View testID="empty-ring" style={{ marginTop: m.overhang + (m.rowHeight - d) / 2, width: d, height: d, borderRadius: d / 2, borderWidth: 1.5, borderStyle: kind === 'open' ? 'dashed' : 'solid',
      borderColor: color, backgroundColor: 'rgba(10,12,11,0.6)', alignItems: 'center', justifyContent: 'center' }}>
      {kind !== 'idle' && <Icon d={kind === 'open' ? ICONS.plus : ICONS.hourglass} size={Math.round(d * 0.42)} color={color} stroke />}
    </View>
    {kind === 'pending' && <View style={[styles.statusRow, { position: 'absolute', top: m.overhang + m.rowHeight - STATUS_ROW / 2, left: 0, right: 0, height: STATUS_ROW }]}>
      <View style={[styles.pill, { backgroundColor: 'rgba(6,10,9,0.82)' }]}><Text style={[styles.pillText, { color: panelInk.stack }]}>승인 대기</Text></View></View>}
  </View>;
}

/** Extra soft shadow on web/iOS for the strong glow (Android keeps the drawn rims only). */
function strongShadow(look: TurnGlow): object {
  const k = look.intensity;
  return Platform.select({
    web: { boxShadow: `0 0 4px rgba(${look.rgb},${Math.min(1, 0.85 * k)}), 0 0 12px rgba(${look.rgb},${Math.min(1, 0.5 * k)}), 0 0 24px rgba(${look.rgb},${Math.min(1, 0.28 * k)})` },
    ios: { shadowColor: look.core, shadowOpacity: Math.min(1, 0.7 * k), shadowRadius: 10, shadowOffset: { width: 0, height: 0 } },
    default: {},
  }) as object;
}

const styles = StyleSheet.create({
  panel: { position: 'absolute', backgroundColor: panelInk.panel, justifyContent: 'center', paddingRight: 6 },
  halo: { position: 'absolute', borderWidth: 2, borderColor: panelInk.neonHalo },
  winHalo: { position: 'absolute', borderWidth: 1.5, borderColor: panelInk.winnerHalo },
  winShadow: Platform.select({ web: { boxShadow: '0 0 10px rgba(227,201,138,0.32)' } as object, ios: { shadowColor: panelInk.winner, shadowOpacity: 0.32, shadowRadius: 8, shadowOffset: { width: 0, height: 0 } }, default: {} }) as object,
  allInShadow: Platform.select({ web: { boxShadow: '0 0 6px rgba(160,96,204,0.75), 0 0 16px rgba(160,96,204,0.4)' } as object, ios: { shadowColor: '#A060CC', shadowOpacity: 0.7, shadowRadius: 8, shadowOffset: { width: 0, height: 0 } }, default: {} }) as object,
  neonShadow: Platform.select({ web: { boxShadow: '0 0 8px rgba(242,207,107,0.45)' } as object, ios: { shadowColor: panelInk.neon, shadowOpacity: 0.45, shadowRadius: 6, shadowOffset: { width: 0, height: 0 } }, default: {} }) as object,
  name: { color: panelInk.name, fontSize: 11, lineHeight: 13, ...font('medium') },
  heroName: { fontSize: 12, lineHeight: 14 },
  stack: { color: panelInk.stack, ...font('semibold'), fontVariant: ['tabular-nums'] },
  badges: { position: 'absolute', flexDirection: 'row', gap: 1 },
  badge: { minWidth: 15, height: 15, borderRadius: 8, paddingHorizontal: 2, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(10,12,11,0.9)' },
  dealer: { backgroundColor: '#F4F0E6' }, blind: { backgroundColor: '#C9A75A' },
  badgeText: { fontSize: 7.5, lineHeight: 10, color: '#17130B', ...font('bold') },
  badgeTextBig: { fontSize: 8.5, lineHeight: 11 },
  mark: { position: 'absolute', width: 14, height: 14, borderRadius: 7, backgroundColor: '#8E2230', borderWidth: 1, borderColor: 'rgba(10,12,11,0.9)', alignItems: 'center', justifyContent: 'center' },
  statusRow: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  pill: { height: 13, minWidth: 30, paddingHorizontal: 6, borderRadius: 7, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2 },
  // 6-4-5 (FT-UI-016): 9 → 10 px inside the same 13 px pill (no position or size change of the panel or the pill row).
  pillText: { fontSize: 10, lineHeight: 12, letterSpacing: 0.2, ...font('bold') },
});

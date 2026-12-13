// 6-4-3 (FT-UI-017, A): action bar + raise sheet + stand-alone gauge. Everything here is a layer anchored to the
// action bar, so opening, typing, dragging or closing never changes the table's size, position or scroll
// (table-fixed policy, decisions 2026-12-01). Amount rules are unchanged: useRaiseDraft = the betting service functions
// (raiseRange · raisePresets · checkRaise · parseAmount · gaugeValue); the server still validates every action.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import { Keyboard, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import type { HoldemView, PokerAction } from '@boardgame/shared';
import { ActionBar, type PreActionKind } from './ActionBar';
import { RaiseSheet, useRaiseDraft } from './RaiseSheet';
import { RaiseGaugeDock } from './RaiseGaugeMetal';
import { GAUGE_DOCK, gaugeDock, raiseSheetHeight, type DockBox } from '../design/actionFinish';

const BAR = 52, LIFT = 6, ROW = 66;
/** Footer padding around the bar (GameScreen footer: 10 px sides, 8 px top/bottom). */
const SIDE = 10;
interface Props {
  hand: HoldemView; playerId: string | null; connected: boolean; inBB: boolean; preAction: PreActionKind | null; checkReservation?: boolean; callAnyReservation?: boolean;
  open: boolean; onOpen: () => void; onClose: () => void;
  onAct: (action: PokerAction, amount?: number) => void;
  onPreAction: (action: PreActionKind | null) => void;
}
/** The bar; on the viewer's turn with the sheet open, the sheet, gauge and confirming third button. */
export function TurnActions(props: Props) {
  const { hand, open } = props, legal = hand.legal;
  if (!open || !legal) return <ActionBar hand={hand} playerId={props.playerId} connected={props.connected} inBB={props.inBB} preAction={props.preAction} checkReservation={props.checkReservation} callAnyReservation={props.callAnyReservation}
    onAct={a => props.onAct(a)} onOpenRaise={props.onOpen} onPreAction={props.onPreAction} />;
  // A new street / limits = a fresh draft at the minimum (as the old panel's key did).
  return <RaiseTurn key={`${hand.id}:${hand.street}:${legal.minRaiseTo}:${legal.maxRaiseTo}`} {...props} />;
}

/** Web: what the gauge must not cover, measured on the drawn table (the table never moves, so this is exact). */
function tableObstacles(): { all: DockBox[]; key: DockBox[]; top: number } | null {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return null;
  const t = document.querySelector('[data-testid="web-game-table"]'); if (!t) return null;
  const rect = (e: Element) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
  const deep = (e: Element) => [e, ...Array.from(e.querySelectorAll('*'))].map(rect).filter(b => b.w > 0 && b.h > 0)
    .reduce<DockBox | null>((u, b) => !u ? b : { x: Math.min(u.x, b.x), y: Math.min(u.y, b.y), w: Math.max(u.x + u.w, b.x + b.w) - Math.min(u.x, b.x), h: Math.max(u.y + u.h, b.y + b.h) - Math.min(u.y, b.y) }, null);
  const all = (sel: string) => Array.from(t.querySelectorAll(sel)).map(deep).filter((b): b is DockBox => !!b);
  // The drawn pot pill (6-4-6): its 44 px touch box reaches past the pill and is not something the gauge must avoid.
  const pot = t.querySelector('[data-testid="pot-pill"]'), potBox = pot ? rect(pot) : null;
  // Board, pot and my cards are never covered; seats, bets and the status row are avoided while there is room.
  const key = [...all('[data-testid="board-cards"]'), ...all('[data-testid="web-hero"]'), ...(potBox ? [potBox] : [])];
  return { key, all: [...key, ...all('[data-testid="web-seat"]'), ...all('[data-testid="seat-bet"]'), ...all('[data-testid="hero-bet"]'), ...all('[data-testid="web-game-ribbon"]')], top: rect(t).y + 4 };
}
/** Gauge length: the longest clear column (160–220 where it fits, shorter on crowded tables); with almost no room, a
 * short gauge that may touch a seat edge but never the board, the pot or my cards. */
export function pickGaugeLength(x: number, bottom: number, obs: NonNullable<ReturnType<typeof tableObstacles>>) {
  const clear = gaugeDock({ bottom, top: obs.top, xs: [x], obstacles: obs.all, min: 80 });
  if (clear.length >= 80) return { length: clear.length, clear: true };
  const loose = gaugeDock({ bottom, top: obs.top, xs: [x], obstacles: obs.key, min: 60, max: 110 });
  return { length: Math.max(60, loose.length), clear: false };
}

function RaiseTurn({ hand, playerId, connected, inBB, preAction, onClose, onAct, onPreAction, onOpen }: Props) {
  const legal = hand.legal!;
  const draft = useRaiseDraft(hand, legal, inBB);
  const { width: winW, height: winH } = useWindowDimensions();
  const box = useRef<ComponentRef<typeof View>>(null);
  const [measured, setW] = useState(0);
  // Until the bar is measured, assume the usual full-width bar (window − footer padding), so the sheet shows at once.
  const w = measured || Math.max(0, winW - SIDE * 2);
  const [typing, setTyping] = useState(false);
  const [lift, setLift] = useState(0);
  const [gauge, setGauge] = useState<{ length: number; clear: boolean } | null>(null);
  const grid = w < 300; // landscape phone layout: the bar is a narrow column at the right
  const wide = !grid && winW >= 600;
  const gaugeW = GAUGE_DOCK.col + GAUGE_DOCK.gap;
  const sheetW = grid ? Math.max(0, Math.min(520, winW - w - SIDE * 2 - LIFT - gaugeW - SIDE)) : wide ? Math.min(520, w - gaugeW) : Math.max(0, w - gaugeW);
  const oneRow = grid || wide;
  const sheetH = oneRow ? ROW : raiseSheetHeight('bar', true);
  // Where the sheet's bottom edge is, relative to the bar container: above the bar, or (landscape) beside it.
  const baseBottom = grid ? 0 : BAR + LIFT;
  const measure = useCallback(() => {
    if (Platform.OS !== 'web') { setGauge({ length: 160, clear: true }); return; }
    const el = box.current as unknown as HTMLElement | null, obs = tableObstacles();
    if (!el || !obs) return;
    const r = el.getBoundingClientRect();
    const x = grid ? r.left - SIDE - LIFT - GAUGE_DOCK.col : r.right - GAUGE_DOCK.col, bottom = r.bottom - baseBottom;
    setGauge(pickGaugeLength(x, bottom, obs));
  }, [grid, baseBottom]);
  useLayoutEffect(() => { if (measured > 0) measure(); }, [measured, measure, hand.revision]);
  // Keep the whole sheet in the visible area: above the on-screen keyboard while typing (the table itself is held by
  // webViewport and never moves), and never above the top edge on a very short screen. `lift` = extra offset upward
  // (positive) or downward (negative) from the normal spot.
  useEffect(() => {
    if (Platform.OS === 'web') {
      const vv = typeof window !== 'undefined' ? window.visualViewport : null, el = box.current as unknown as HTMLElement | null;
      if (!vv || !el) return;
      const update = () => {
        const r = el.getBoundingClientRect(), top = vv.offsetTop + LIFT, bottom = vv.offsetTop + vv.height - LIFT;
        let y = r.bottom - baseBottom; // sheet bottom edge, normal spot
        if (y > bottom) y = bottom;
        if (y - sheetH < top) y = top + sheetH;
        setLift(Math.round(r.bottom - baseBottom - y));
      };
      update(); vv.addEventListener('resize', update); vv.addEventListener('scroll', update);
      return () => { vv.removeEventListener('resize', update); vv.removeEventListener('scroll', update); };
    }
    if (!typing) { setLift(0); return; }
    const sub = Keyboard.addListener('keyboardDidShow', e => box.current?.measureInWindow((_x: number, y: number, _w: number, h: number) => setLift(Math.max(0, y + h - baseBottom - (winH - e.endCoordinates.height - LIFT)))));
    const hide = Keyboard.addListener('keyboardDidHide', () => setLift(0));
    return () => { sub.remove(); hide.remove(); };
  }, [typing, baseBottom, winH, sheetH, measured]);
  const confirm = () => { if (connected && draft.check.ok) { onClose(); onAct(draft.check.action, draft.check.amount); } };
  const { min, max, chips, show, pick } = draft;
  const showGauge = !!gauge && !typing && legal.canRaise && max > min;
  return <View ref={box} testID="raise-turn" onLayout={e => { const x = Math.round(e.nativeEvent.layout.width); setW(o => o === x ? o : x); }} style={styles.wrap}>
    <ActionBar hand={hand} playerId={playerId} connected={connected} inBB={inBB} preAction={preAction} onAct={a => onAct(a)} onOpenRaise={onOpen} onPreAction={onPreAction}
      raise={{ amount: draft.check.ok ? draft.check.amount : null, onConfirm: confirm }} />
    {<View pointerEvents="box-none" style={[styles.sheet, { width: sheetW, bottom: baseBottom + lift, right: grid ? w + SIDE + LIFT + gaugeW : gaugeW, minHeight: sheetH }]}>
      <RaiseSheet hand={hand} legal={legal} inBB={inBB} connected={connected} draft={draft} confirm="bar" compact oneRow={oneRow} gaugeOutside
        onSubmit={(a, n) => { onClose(); onAct(a, n); }} onClose={onClose} onFocusChange={setTyping} />
    </View>}
    {showGauge && <RaiseGaugeDock length={gauge!.length} min={min} max={max} value={chips !== null ? Math.min(max, Math.max(min, chips)) : min} label={show} disabled={!connected} onChange={pick}
      style={[styles.gauge, { bottom: baseBottom, right: grid ? w + SIDE + LIFT : 0 }]} />}
  </View>;
}
const styles = StyleSheet.create({
  wrap: { position: 'relative' },
  sheet: { position: 'absolute', zIndex: 2 },
  gauge: { position: 'absolute', zIndex: 2 },
});

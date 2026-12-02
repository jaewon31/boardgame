// 6-4-3 / 6-4-4 revision — interactive table preview (test fixture, not an app route; GameScreen is untouched).
// The real PokerTable is drawn at a size fixed by the window alone (48 px header, 68 px action footer, as GameScreen)
// and nothing that opens or closes may change it: raise sheet, stand-alone gauge, keyboard layer, chat, hand review,
// menu and result card are all layers over the table. window.__geom() reports the table geometry for the checks.
// URL: /frame?seats=6|10[&state=turn|wait]
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PokerTable } from '../../src/components/PokerTable';
import { RaiseSheet, useRaiseDraft } from '../../src/components/RaiseSheet';
import { RaiseGaugeDock } from '../../src/components/RaiseGaugeMetal';
import { TableChat } from '../../src/components/TableChat';
import { HandReviewButton } from '../../src/components/HandReview';
import { SideMenuButton, SideMenuDrawer } from '../../src/components/SideMenu';
import { RoomRecords } from '../../src/components/RoomRecords';
import { SoundSettings } from '../../src/components/SoundSettings';
import { MetalIconButton, MetalLabelButton } from '../../src/design/MetalIcon';
import { GAUGE_DOCK, gaugeDock, raiseSheetHeight } from '../../src/design/actionFinish';
import { stageScrolls } from '../../src/services/tableStage';
import { tableSkinFor } from '../../src/design/tableSkins';
import { useWebLayout } from '../../src/services/useWebLayout.web';
import { loadDesignFonts, gold } from '../../src/design';
import { GemBar, noop } from './raise-preview-parts';

void loadDesignFonts();
const q = new URLSearchParams(location.search);
const SEATS = Math.max(2, Math.min(10, Number(q.get('seats') ?? 6)));
const HEADER = 48, BAR = 52, PAD = 8, FOOTER = PAD + BAR + PAD, EDGE = 10, LIFT = 6;
const NAMES = ['나', '민수', '하은', 'BlueShark', 'LuckyFox', '유나', 'NovaWin', 'RiverCat', 'MintBear', '태오'];
const STACKS = [26_400, 40_000, 9_000, 18_400, 19_200, 21_400, 17_900, 24_800, 22_600, 7_600];
const HOLE = [['13s', '12d'], ['12h', '12c'], ['9s', '9h'], ['7d', '7c'], ['14c', '3h'], ['11s', '10s'], ['6h', '5h'], ['3c', '3d'], ['13c', '4c'], ['10d', '9d']];
const ids = Array.from({ length: SEATS }, (_, i) => i ? `p${i}` : 'me');
const now = Date.now();

/** The reference spot: flop, pot 6,000, 민수 bet 400 (and in 10-seat games one caller), my stack 26,400. `mine` = what I did. */
function mkRoom(mine) {
  const bets = ids.map((_, i) => i === 1 ? 400 : SEATS >= 8 && i === 5 ? 400 : 0);
  const players = ids.map((id, i) => {
    const myBet = i === 0 && mine ? (mine.kind === 'call' ? 400 : mine.kind === 'raise' ? mine.amount : 0) : 0;
    return { id, nickname: NAMES[i], stack: STACKS[i] - myBet, roundBet: bets[i] + myBet, totalBet: bets[i] + myBet, folded: i === 2 || (i === 0 && mine?.kind === 'fold'), allIn: false,
      cards: id === 'me' ? HOLE[0] : null, revealed: false };
  });
  const actorId = mine ? ids[3 % SEATS] : 'me';
  const pending = players.reduce((a, p) => a + p.roundBet, 0), live = players.filter(p => !p.folded).map(p => p.id);
  const hand = { id: 'h12', number: 12, revision: 1, street: 'flop', board: ['14s', '13h', '12c'], players, pot: 6_000 + pending,
    smallBlind: 100, bigBlind: 200, dealerId: 'me', smallBlindId: ids[1], bigBlindId: ids[2 % SEATS],
    actorId, deadline: now + 600_000, serverNow: now, turnDurationMs: 30_000,
    legal: mine ? null : { canCheck: false, callAmount: 400, canRaise: true, minRaiseTo: 800, maxRaiseTo: 26_400, canAllIn: true },
    canReveal: false, lastEvent: '', allInShowdown: false, runout: null, payouts: [], refunds: [], pots: [],
    potDisplay: { phase: 'betting', total: 6_000 + pending, pending, pots: [{ amount: 6_000, eligibleIds: live, winnerIds: [], settlementIndexes: [] }], refunds: [] } };
  const prev = { ...hand, id: 'h11', number: 11, street: 'complete', legal: null, actorId: null, board: ['14s', '13h', '12c', '5d', '2s'],
    players: players.slice(0, 3).map((p, i) => ({ ...p, roundBet: 0, folded: false, revealed: true, cards: HOLE[i] })),
    payouts: [{ playerId: 'p1', amount: 8_400, handName: '트리플' }], pots: [{ amount: 8_400, winnerIds: ['p1'] }] };
  return { code: 'AB3D5FGH', game: 'holdem', hostId: 'me', maxPlayers: SEATS, seatCount: SEATS, chatSession: 'chat-1',
    settings: { startingChips: 30_000, smallBlind: 100, bigBlind: 200, turnSeconds: 30 },
    players: players.map((p, i) => ({ id: p.id, nickname: p.nickname, connected: true, seat: i, stack: p.stack })),
    handSeats: Object.fromEntries(ids.map((id, i) => [id, i])), holdem: hand, nextHandAt: null, fundedPlayers: SEATS,
    handReviews: [{ hand: prev, events: [{ street: 'preflop', text: '민수: 레이즈 600', board: [], pot: 900 }, { street: 'river', text: '쇼다운', board: prev.board, pot: 8_400 }], netChips: { me: -4_200, p1: 4_200 } }] };
}

const box = el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
/** Union of an element and everything drawn inside it (cards above a panel, badges, pills). */
const deep = el => [el, ...el.querySelectorAll('*')].map(box).filter(b => b.w > 0 && b.h > 0)
  .reduce((u, b) => !u ? b : { x: Math.min(u.x, b.x), y: Math.min(u.y, b.y), w: Math.max(u.x + u.w, b.x + b.w) - Math.min(u.x, b.x), h: Math.max(u.y + u.h, b.y + b.h) - Math.min(u.y, b.y) }, null);
/** What the gauge must not cover, in screen coordinates (the table never moves, so measuring once per open is exact). */
function tableObstacles(root) {
  const t = root.querySelector('[data-testid="pv-table"]');
  const sel = ['[data-testid="web-seat"]', '[data-testid="seat-bet"]', '[data-testid="hero-bet"]', '[data-testid="board-cards"]', '[data-testid="web-hero"]', '[data-testid="web-game-ribbon"]'];
  const list = sel.flatMap(s => [...t.querySelectorAll(s)]).map(deep).filter(Boolean);
  const pot = t.querySelector('[data-testid="web-community"] > div'); if (pot) list.push(deep(pot));
  return list;
}

function Shell() {
  useWebLayout();
  const { width: W, height: H } = useWindowDimensions();
  // The table size depends on the window only — never on what is open.
  const tableH = H - HEADER - FOOTER;
  const [mine, setMine] = useState(q.get('state') === 'wait' ? { kind: 'call' } : null);
  const room = useMemo(() => mkRoom(mine), [mine]);
  const hand = room.holdem;
  const [inBB, setInBB] = useState(false), [raise, setRaise] = useState(false), [typing, setTyping] = useState(false);
  const [menu, setMenu] = useState(false), [result, setResult] = useState(false), [pre, setPre] = useState(null), [log, setLog] = useState([]);
  const [chat, setChat] = useState({ session: 'chat-1', loading: false, hasMore: false, messages: [{ seq: 1, senderId: 'p1', nickname: '민수', text: '좋은 패 나와라', at: now }] });
  const say = useCallback(entry => setLog(l => [...l, entry]), []);
  const scrolls = stageScrolls(W, tableH, tableSkinFor('holdem')), inset = Math.max(6, (W - 900) / 2);
  const footerW = Math.min(900, W), footerL = (W - footerW) / 2;
  const act = (kind, amount) => { say(amount === undefined ? kind : `${kind} ${amount}`); setRaise(false); setTyping(false); setMine(kind === 'allIn' ? { kind: 'raise', amount: 26_400 } : { kind, amount }); };
  window.__preview = { reset: () => { setMine(null); setRaise(false); setTyping(false); setMenu(false); setResult(false); setPre(null); }, result: setResult, log: () => log, unit: setInBB };
  const chatEl = <TableChat metal chat={chat} playerId="me" connected onSend={text => { setChat(c => ({ ...c, messages: [...c.messages, { seq: c.messages.length + 1, senderId: 'me', nickname: '나', text, at: Date.now() }] })); return true; }} onLoadOlder={noop} />;
  const tableTop = HEADER;
  return <View testID="pv-screen" style={{ width: W, height: H, backgroundColor: '#0B0908', overflow: 'hidden' }}>
    <View testID="pv-header" style={[st.header, { left: footerL, width: footerW }]}>
      <SideMenuButton metal room={room} playerId="me" onOpen={() => setMenu(true)} />
      <View style={{ flex: 1, minWidth: 0 }}><Text numberOfLines={1} style={st.title}>홀덤 #{hand.number} · 플롭</Text><Text numberOfLines={1} style={st.meta}>{room.code} · 100/200 · 착석 {SEATS}/{SEATS}</Text></View>
      <RoomRecords metal iconOnly={W < 400} room={room} />
      {W < 400 ? <MetalIconButton testID="game-leave" icon="leave" label="나가기" size={36} danger onPress={noop} /> : <MetalLabelButton testID="game-leave" icon="leave" title="나가기" height={34} compact danger onPress={noop} />}
    </View>
    <View testID="pv-table" style={{ position: 'absolute', left: 0, top: tableTop, width: W, height: tableH }}>
      <PokerTable room={room} playerId="me" width={W} height={tableH} seconds={18} inBB={inBB} connected onReveal={noop} />
      <View testID="web-game-ribbon" pointerEvents="box-none" style={[st.ribbon, { left: inset, right: inset + (scrolls ? 48 : 0) }]}>
        <Text numberOfLines={1} style={st.status}>{hand.legal ? '● 내 차례' : 'BlueShark님 차례 · 18초'}</Text><View style={{ flex: 1 }} />{scrolls && chatEl}
        <SoundSettings metal audio={{ loaded: true, level: .5, muted: false, gains: {}, setPreviewMode: noop, setMuted: noop, setLevel: noop, setSoundGain: noop, preview: noop }} />
        <MetalLabelButton testID="unit-toggle" icon="unitSwap" title={inBB ? 'BB' : '칩'} height={34} compact accessibilityLabel="칩과 BB 표시 전환" onPress={() => setInBB(v => !v)} />
      </View>
      {!scrolls && <View style={[st.chat, { left: inset }]}>{chatEl}</View>}
    </View>
    <HandReviewButton metal room={room} playerId="me" inBB={inBB} toggleStyle={[{ right: inset, top: scrolls ? tableTop + 4 : tableTop + tableH - 52 }]} />
    {hand.legal
      ? <MyTurn key={hand.id + ':' + (mine ? 1 : 0)} hand={hand} W={W} H={H} inBB={inBB} raise={raise} typing={typing} footerL={footerL} footerW={footerW}
          onRaise={setRaise} onTyping={setTyping} onAct={act} />
      : <View testID="pv-footer" style={[st.footer, { left: footerL, width: footerW }]}>
          <GemBar hand={hand} inBB={inBB} preAction={pre} testID="pv-bar" onReserve={k => setPre(p => p === k ? null : k)} /></View>}
    {result && <View testID="pv-result" style={st.resultLayer} pointerEvents="box-none">
      <View style={st.resultCard}><View style={st.row}><Text style={st.title}>이번 판 결과</Text>
        <MetalIconButton testID="result-close" icon="close" label="닫기" shape="round" size={34} onPress={() => setResult(false)} /></View>
        <Text style={st.resultLine}>민수 · 트리플 · +8,400</Text><Text style={st.resultLine}>메인 팟 8,400 · 민수</Text></View></View>}
    <SideMenuDrawer metal room={room} playerId="me" connected open={menu} onClose={() => setMenu(false)} onLeave={noop} onStandUp={noop} onResolveSeat={noop} />
    <Text testID="pv-log" style={{ position: 'absolute', left: -9999, top: 0 }}>{log.join(',') || '—'}</Text>
  </View>;
}

/** My turn: the action bar plus — only while 레이즈 is open — the sheet and the stand-alone gauge, both over the table. */
function MyTurn({ hand, W, H, inBB, raise, typing, footerL, footerW, onRaise, onTyping, onAct }) {
  const legal = hand.legal;
  const draft = useRaiseDraft(hand, legal, inBB);
  const [, force] = useState(0);
  const wide = W >= 600, compact = true;
  const sheetH = wide ? RAISE_ROW_H : raiseSheetHeight('bar', compact);
  const kbH = Math.round(H * (W > H ? 0.55 : 0.4));
  // Sheet: right above the bar (bottom), or above the keyboard layer while typing. Width: the bar's width, minus the
  // gauge column at its right; on wide screens the sheet keeps to 520 px at the bar's right end.
  const gaugeW = GAUGE_DOCK.col + GAUGE_DOCK.gap;
  const sheetBottom = typing ? kbH + LIFT : FOOTER - PAD + LIFT;
  const barRight = footerL + footerW - EDGE;
  const sheetW = Math.min(wide ? 520 : 10_000, footerW - EDGE * 2 - gaugeW), sheetL = barRight - gaugeW - sheetW;
  const [dock, setDock] = useState(null);
  useLayoutEffect(() => {
    if (!raise) { setDock(null); return; }
    const measure = () => {
      const root = document.querySelector('[data-testid="pv-screen"]'); if (!root) return;
      const sheetTop = H - sheetBottom - sheetH;
      // Beside the sheet at its right (bottom = sheet bottom); if that column is blocked, try further left above the sheet.
      const besides = gaugeDock({ bottom: H - sheetBottom, top: HEADER + 4, xs: [barRight - GAUGE_DOCK.col], obstacles: tableObstacles(root) });
      const xs = []; for (let x = barRight - GAUGE_DOCK.col; x >= W / 2; x -= 4) xs.push(x);
      const above = gaugeDock({ bottom: sheetTop - LIFT, top: HEADER + 4, xs, obstacles: tableObstacles(root) });
      const best = besides.ok || besides.length >= above.length ? { ...besides, mode: 'beside' } : { ...above, mode: 'above' };
      // Compact screens with no clear spot of COMPACT_MIN: a COMPACT_LEN gauge beside the sheet anyway (it may cover a
      // seat edge — reported by the checks); the table still does not move.
      const forced = { ...gaugeDock({ bottom: H - sheetBottom, top: HEADER + 4, xs: [barRight - GAUGE_DOCK.col], obstacles: [], min: COMPACT_LEN, max: COMPACT_LEN }), mode: 'forced' };
      const pick = best.length >= COMPACT_MIN ? best : forced; window.__dockMode = pick.mode; setDock(pick);
    };
    measure(); const id = requestAnimationFrame(measure); return () => cancelAnimationFrame(id);
  }, [raise, typing, W, H, sheetBottom, sheetH]);
  useEffect(() => { if (!raise) onTyping(false); }, [raise]);
  const close = useCallback(() => onRaise(false), [onRaise]);
  const confirm = () => { if (draft.check.ok) onAct(draft.check.action, draft.check.amount); };
  const { min, max, chips, show, pick } = draft;
  return <>
    <View testID="pv-footer" style={[st.footer, { left: footerL, width: footerW }]}>
      <GemBar hand={hand} inBB={inBB} draft={raise ? draft : undefined} testID="pv-bar" onOpen={() => { force(n => n + 1); onRaise(true); }} onConfirm={confirm} onAct={onAct} />
    </View>
    {raise && <View testID="pv-raise-layer" pointerEvents="box-none" style={[StyleSheet.absoluteFill, { zIndex: 30 }]}>
      <View style={{ position: 'absolute', left: sheetL, width: sheetW, bottom: sheetBottom }}>
        <RaiseSheet hand={hand} legal={legal} inBB={inBB} connected draft={draft} confirm="bar" compact={compact} oneRow={wide} gaugeOutside
          onSubmit={(a, n) => onAct(a, n)} onClose={close} onFocusChange={onTyping} />
      </View>
      {dock && !typing && legal.canRaise && max > min && dock.length > 0 &&
        <RaiseGaugeDock length={dock.length} min={min} max={max} value={chips !== null ? Math.min(max, Math.max(min, chips)) : min} label={show} onChange={pick}
          style={{ position: 'absolute', left: dock.x, top: dock.y }} />}
    </View>}
    {typing && <View testID="pv-keyboard" style={[st.keyboard, { height: kbH }]}><Text style={st.kbText}>화면 키보드 (가정 · 높이 {kbH}px)</Text>
      <Text style={st.kbHint}>입력란의 [완료]로 키보드만 닫힙니다 · 확정은 레이즈 버튼</Text></View>}
  </>;
}
/** One-row sheet height on wide screens (pad 10 + 46 row + pad 10). */
const RAISE_ROW_H = 66;
/** Shortest useful clear gauge; below it the compact fallback length is used beside the sheet. */
const COMPACT_MIN = 110, COMPACT_LEN = 130;

const st = StyleSheet.create({
  header: { position: 'absolute', top: 0, height: HEADER, paddingHorizontal: 4, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#0B0908', borderBottomWidth: 1, borderBottomColor: 'rgba(185,146,74,0.18)', zIndex: 5 },
  title: { color: '#F4F0E6', fontSize: 14, lineHeight: 18, fontWeight: '600' }, meta: { color: '#9CA7A3', fontSize: 10, lineHeight: 13 },
  ribbon: { position: 'absolute', top: 4, flexDirection: 'row', alignItems: 'center', gap: 4, zIndex: 4 },
  status: { flexShrink: 1, color: gold.light, fontSize: 12, lineHeight: 16, fontWeight: '600', backgroundColor: 'rgba(6,10,9,0.66)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, overflow: 'hidden' },
  chat: { position: 'absolute', bottom: 4, zIndex: 4 },
  footer: { position: 'absolute', bottom: 0, height: FOOTER, paddingHorizontal: EDGE, paddingVertical: PAD, backgroundColor: '#0B0908', zIndex: 20 },
  keyboard: { position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 40, backgroundColor: '#2B2F2E', alignItems: 'center', justifyContent: 'center', gap: 4 },
  kbText: { color: '#C8CCCA', fontSize: 12 }, kbHint: { color: '#9AA19E', fontSize: 11 },
  resultLayer: { ...StyleSheet.absoluteFillObject, zIndex: 50, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  resultCard: { width: '100%', maxWidth: 420, backgroundColor: 'rgba(20,39,31,0.97)', borderRadius: 18, borderWidth: 1, borderColor: 'rgba(201,167,90,0.5)', padding: 14, gap: 6 },
  resultLine: { color: '#DCE9DF', fontSize: 13, lineHeight: 20 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});

/** Geometry the checks compare before/after every button: must not change at all. */
window.__geom = () => {
  const t = document.querySelector('[data-testid="pv-table"]'), r = e => { if (!e) return null; const b = e.getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map(v => Math.round(v * 100) / 100); };
  const scroll = t.querySelector('[data-testid="table-seat-scroll"]');
  return { table: r(t), art: r(t.querySelector('[data-testid="table-art"]')), scrollTop: scroll ? (scroll.scrollTop ?? 0) : 0,
    seats: [...t.querySelectorAll('[data-testid="web-seat"]')].map(r), board: r(t.querySelector('[data-testid="board-cards"]')),
    pot: (() => { const b = t.querySelector('[data-testid="web-community"] > div')?.getBoundingClientRect(); return b ? [Math.round((b.left + b.width / 2) * 100) / 100, Math.round(b.top * 100) / 100, Math.round(b.height * 100) / 100] : null; })(),
    heroCards: r(t.querySelector('[data-testid="web-hero"] > div')), heroPanel: r(t.querySelector('[data-testid="hero-emote"]')), hero: r(t.querySelector('[data-testid="web-hero"]')),
    betSlots: [...t.querySelectorAll('[data-testid="seat-bet"]')].map(e => r(e.parentElement)) };
};
window.__obstacles = () => tableObstacles(document.querySelector('[data-testid="pv-screen"]'));
createRoot(document.getElementById('root')).render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: innerWidth, height: innerHeight }, insets: { top: 0, bottom: 0, left: 0, right: 0 } }}><Shell /></SafeAreaProvider>);

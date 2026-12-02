// 6-4-3 (FT-UI-017) raise sheet + 6-4-4 (FT-UI-023) gem action buttons — independent preview (test fixture, not an
// app route). Reference: docs/design/references/raise-panel-prototype.png. The game screen is untouched: "기존" blocks
// render today's real RaisePanel / ActionBar; "신규" blocks render RaiseSheet / GemSurface with the same betting functions.
import React, { useCallback, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import { Panel, colors, gold, typography, responsiveLayout, loadDesignFonts, font } from '../../src/design';
import { RaisePanel } from '../../src/components/RaisePanel';
import { RaiseSheet, useRaiseDraft } from '../../src/components/RaiseSheet';
import { RaiseGaugeDock } from '../../src/components/RaiseGaugeMetal';
import { ActionBar } from '../../src/components/ActionBar';
import { GemBar, Label, PressedGem, btn, noop } from './raise-preview-parts';
import { chipLabel } from '../../src/services/betting';

void loadDesignFonts();
const Caption = ({ children, style }) => <Text style={[typography.caption, { color: colors.textSecondary, fontSize: 11, lineHeight: 15 }, style]}>{children}</Text>;
function Section({ id, title, children }) {
  // Narrow screens: no card padding, so every sheet / bar is exactly as wide as in GameScreen (screen − 20 px).
  const { width } = useWindowDimensions();
  if (width < 600) return <View testID={id} style={{ paddingHorizontal: 10, paddingVertical: 14, gap: 12, borderTopWidth: 1, borderTopColor: 'rgba(185,146,74,0.25)' }}>
    <Text accessibilityRole="header" style={[typography.title, { color: colors.text }]}>{title}</Text>{children}</View>;
  return <Panel testID={id}><View style={{ gap: 12 }}><Text accessibilityRole="header" style={[typography.title, { color: colors.text }]}>{title}</Text>{children}</View></Panel>;
}

// ── Hand states (HoldemView subset used by ActionBar / RaisePanel / RaiseSheet) ─────────────────────────────
// Default = the reference: flop, pot 6,000, an opponent bet 400, my stack 26,400, blinds 100/200.
function mkHand({ street = 'flop', facing = 400, stack = 26_400, actor = true, folded = false } = {}) {
  const players = [
    { id: 'me', nickname: '나', stack, roundBet: 0, totalBet: 0, folded, allIn: false, cards: ['13s', '12d'] },
    { id: 'p1', nickname: '민수', stack: 40_000, roundBet: facing, totalBet: facing, folded: false, allIn: false, cards: null },
    { id: 'p2', nickname: '하은', stack: 9_000, roundBet: 0, totalBet: 0, folded: true, allIn: false, cards: null },
  ];
  const canRaise = facing < stack;
  const legal = actor && !folded ? { canCheck: facing === 0, callAmount: Math.min(facing, stack), canRaise,
    minRaiseTo: canRaise ? Math.min(stack, facing ? facing * 2 : 200) : stack, maxRaiseTo: stack, canAllIn: true } : null;
  return { id: 'h1', number: 12, street, bigBlind: 200, smallBlind: 100, pot: 6_000, board: ['14s', '13h', '12c'], players, legal,
    actorId: actor ? 'me' : 'p1', deadline: null, serverNow: Date.now(), turnDurationMs: 30_000 };
}
const HAND = mkHand(), CHECK = mkHand({ facing: 0 }), SHOVE = mkHand({ facing: 30_000 }), OFF = mkHand({ actor: false }), OUT = mkHand({ actor: false, folded: true });

/** Today's bar (real component). */
const LegacyBar = ({ hand, connected = true, preAction = null }) => <ActionBar hand={hand} playerId="me" connected={connected} inBB={false} preAction={preAction} onAct={noop} onOpenRaise={noop} onPreAction={noop} />;

// ── Today's raise panel: centre modal card, title + "닫기 ✕", real RaisePanel ───────────────────────────────
function LegacyPanel({ hand = HAND, inBB = false, testID = 'rp-legacy-panel' }) {
  return <View testID={testID} style={{ width: '100%', maxWidth: 480, backgroundColor: '#14271F', padding: 16, borderRadius: 22, gap: 10 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Text style={{ color: '#F4F0E6', fontSize: 14, lineHeight: 18, fontWeight: '600' }}>레이즈 금액</Text>
      <View style={{ paddingHorizontal: 8, minHeight: 44, justifyContent: 'center' }}><Text style={{ color: gold.light, fontSize: 13, fontWeight: '600' }}>닫기 ✕</Text></View></View>
    <RaisePanel hand={hand} legal={hand.legal} inBB={inBB} connected onSubmit={noop} />
  </View>;
}
/** A RaiseSheet pinned to one state. */
/** Adopted A layout: sheet without the gauge column + the stand-alone gauge at its right (bottoms aligned). */
function Detached({ hand, draft, connected = true, length = 160, children }) {
  const { min, max, chips, show, pick } = draft, gauge = hand.legal.canRaise && max > min;
  return <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6 }}>
    <View style={{ flex: 1, minWidth: 0 }}>{children}</View>
    {gauge && <RaiseGaugeDock length={length} min={min} max={max} value={chips !== null ? Math.min(max, Math.max(min, chips)) : min} label={show} disabled={!connected} onChange={pick} />}
  </View>;
}
function SheetState({ hand = HAND, inBB = false, connected = true, initial, confirm = 'bar', bar = false, compact = true }) {
  const draft = useRaiseDraft(hand, hand.legal, inBB, initial);
  const sheet = <RaiseSheet hand={hand} legal={hand.legal} inBB={inBB} connected={connected} draft={draft} confirm={confirm} compact={confirm === 'bar' ? compact : false} gaugeOutside={confirm === 'bar'} onSubmit={noop} onClose={noop} escapeCloses={false} />;
  return <View style={{ gap: 6 }}>
    {confirm === 'bar' ? <Detached hand={hand} draft={draft} connected={connected}>{sheet}</Detached> : sheet}
    {bar && <GemBar hand={hand} inBB={inBB} connected={connected} draft={draft} />}
  </View>;
}

// ── Live sheet: preset ⇄ gauge ⇄ input sync, Enter only closes the keyboard, Escape closes, BB toggle (checked by the script) ──
function Live() {
  const [open, setOpen] = useState(true), [inBB, setInBB] = useState(false), [log, setLog] = useState('—');
  const close = useCallback(() => setOpen(false), []);
  return <View testID="rp-live" style={{ gap: 8 }}>
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      <Pressable testID="rp-live-unit" accessibilityRole="button" accessibilityLabel="칩과 BB 표시 전환" onPress={() => setInBB(v => !v)} style={{ minHeight: 44, minWidth: 44, paddingHorizontal: 12, borderRadius: 22, borderWidth: 1, borderColor: gold.border, justifyContent: 'center' }}>
        <Text style={{ color: gold.light, fontSize: 13 }}>단위: {inBB ? 'BB' : '칩'}</Text></Pressable>
      <Text testID="rp-log" style={{ color: colors.text, fontSize: 12 }}>전송: {log}</Text>
    </View>
    <LiveBody key={String(open)} open={open} inBB={inBB} onOpen={() => setOpen(true)} onClose={close} onLog={setLog} />
  </View>;
}
function LiveBody({ open, inBB, onOpen, onClose, onLog }) {
  const draft = useRaiseDraft(HAND, HAND.legal, inBB);
  const submit = (action, amount) => { onLog(amount === undefined ? action : `${action} ${amount}`); onClose(); };
  return <View style={{ gap: 6 }}>
    {open && <Detached hand={HAND} draft={draft}><RaiseSheet hand={HAND} legal={HAND.legal} inBB={inBB} connected draft={draft} confirm="bar" compact gaugeOutside onSubmit={submit} onClose={onClose} /></Detached>}
    <GemBar testID="rp-live-bar" hand={HAND} inBB={inBB} draft={open ? draft : undefined} onOpen={onOpen} onAct={a => onLog(a)}
      onConfirm={() => { if (draft.check.ok) submit(draft.check.action, draft.check.amount); }} />
  </View>;
}

const AMOUNTS = [
  ['최소 베팅 (800)', { chips: 800 }], ['중간 베팅 (13,600)', { chips: 13_600 }], ['최대 베팅 (26,400)', { chips: 26_400 }],
  ['2× 선택', { chips: 800 }], ['3× 선택', { chips: 1_200 }], ['4× 선택', { chips: 1_600 }],
  ['직접 입력 1,350', { chips: 1_350, text: '1350' }], ['범위 밖 입력 500', { chips: 500, text: '500' }],
];
function Preview() {
  const { width, height } = useWindowDimensions(), responsive = responsiveLayout(width);
  const narrow = width < 600, cell = { width: narrow ? '100%' : 'calc(50% - 8px)', gap: 6 };
  const bleed = null;
  return <View style={{ backgroundColor: colors.background, minHeight: '100vh' }}>
    <View style={{ padding: narrow ? 0 : responsive.padding, paddingTop: responsive.padding, width: '100%', maxWidth: responsive.contentMax, alignSelf: 'center', gap: 20 }}>
      <Text accessibilityRole="header" style={[typography.display, { color: colors.goldLight, paddingHorizontal: narrow ? 10 : 0 }]}>레이즈 패널 · 액션 버튼 프리뷰</Text>
      <Caption style={{ paddingHorizontal: narrow ? 10 : 0 }}>6-4-3 FT-UI-017 · 6-4-4 FT-UI-023 · 게임 화면 미적용 · 기준 docs/design/references/raise-panel-prototype.png</Caption>

      <Section id="rp-compare" title="기존 / 신규 레이즈 패널 (플롭 · 상대 베팅 400 · 보유 26,400)">
        <View style={[{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }, bleed]}>
          <View style={cell}><Caption>기존 (실제 RaisePanel · 가운데 모달 카드)</Caption><LegacyPanel /></View>
          <View style={cell}><Caption>신규 A (채택) · 세 번째 버튼으로 확정 · 게이지는 패널 밖 오른쪽</Caption><SheetState initial={{ chips: 1_200 }} bar /></View>
          <View style={cell}><Caption>신규 B · 패널 안에 확정·올인 줄 유지 (현재 방식)</Caption><SheetState initial={{ chips: 1_200 }} confirm="panel" /></View>
        </View>
      </Section>

      <Section id="rp-amounts" title="금액 상태 (신규 A)">
        <View style={[{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }, bleed]}>
          {AMOUNTS.map(([name, initial]) => <View key={name} testID="rp-amount" style={cell}><Caption>{name}</Caption><SheetState initial={initial} bar /></View>)}
          <View testID="rp-amount" style={cell}><Caption>BB 단위 (3× = 6 BB)</Caption><SheetState inBB initial={{ chips: 1_200 }} bar /></View>
          <View testID="rp-amount" style={cell}><Caption>체크 가능 · 베팅 (1/3·1/2·팟)</Caption><SheetState hand={CHECK} initial={{ chips: 2_000 }} bar /></View>
          <View testID="rp-amount" style={cell}><Caption>레이즈 불가 · 올인만 (상대 30,000)</Caption><SheetState hand={SHOVE} bar /></View>
          <View testID="rp-amount" style={cell}><Caption>연결 끊김 (모두 비활성)</Caption><SheetState connected={false} initial={{ chips: 1_200 }} bar /></View>
          <View testID="rp-amount" style={cell}><Caption>머리 줄 있는 형태 (참고 · 채택안은 머리 줄 없음)</Caption><SheetState compact={false} initial={{ chips: 1_200 }} bar /></View>
          <View testID="rp-amount" style={cell}><Caption>범위 밖 입력 500 (입력란 안 경고)</Caption><SheetState initial={{ chips: 500, text: '500' }} bar /></View>
        </View>
      </Section>

      <Section id="rp-live-section" title="직접 조작 (프리셋 · 게이지 · 입력 동기화, Enter·완료 = 키보드만 닫기, 확정은 레이즈 버튼, Esc 닫기)">
        <View style={bleed}><Live /></View>
      </Section>

      <Section id="rp-buttons" title="기존 / 신규 액션 버튼 (크기·위치·두께 동일)">
        {[['내 차례 · 콜', HAND], ['내 차례 · 체크', CHECK], ['레이즈 불가 · 세 번째 버튼 올인', SHOVE], ['연결 끊김', HAND, { connected: false }],
          ['상대 차례 · 예약 없음', OFF], ['폴드 예약', OFF, { preAction: 'fold' }], ['무조건 콜 예약', OFF, { preAction: 'call' }], ['행동 불가 (폴드함)', OUT]].map(([name, hand, o = {}]) =>
          <View key={name} testID="rp-button-row" style={{ gap: 6, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' }}>
            <Caption>{name}</Caption>
            <View style={[{ flexDirection: narrow ? 'column' : 'row', gap: narrow ? 6 : 16 }, bleed]}>
              <View testID="rp-legacy-bar" style={{ flex: 1, gap: 4 }}><Caption style={{ fontSize: 10 }}>기존</Caption><LegacyBar hand={hand} {...o} /></View>
              <View style={{ flex: 1, gap: 4 }}><Caption style={{ fontSize: 10 }}>신규</Caption><GemBar hand={hand} {...o} /></View>
            </View>
          </View>)}
        <View testID="rp-button-row" style={{ gap: 6 }}>
          <Caption>누르는 순간 (신규: 위치·크기 그대로, 명암만 어두워짐)</Caption>
          <View style={[{ flexDirection: 'row', gap: 8 }, bleed]}>
            <PressedGem tone="fold"><Label tone="fold">폴드</Label></PressedGem>
            <PressedGem tone="call"><Label tone="call" sub="400">콜</Label></PressedGem>
            <PressedGem tone="raise"><Label tone="raise">레이즈</Label></PressedGem>
          </View>
        </View>
      </Section>
      <Section id="rp-finish" title="버튼 광택 개선 전 / 후 (v1 첫 프리뷰 → v2 보완)">
        <Caption>색상·크기·위치·두께는 같고 명암 구조만 바꿨습니다. v2: 위→아래 곡면 명암, 테두리를 따라가는 윗면 반사광, 좌우 끝 곡면 그늘과 가장자리 반사광, 모서리 베벨.</Caption>
        {[['v1', '개선 전 (v1)'], ['v2', '개선 후 (v2)']].map(([finish, name]) => <View key={finish} testID={`rp-finish-${finish}`} style={{ gap: 6 }}>
          <Caption>{name} · 휴대폰 폭</Caption>
          <View testID="rp-finish-phone" style={{ maxWidth: 370, width: '100%', gap: 6 }}>
            <GemBar hand={HAND} finish={finish} testID={`rp-finish-bar-${finish}`} />
            <GemBar hand={OFF} preAction="call" finish={finish} testID={`rp-finish-off-${finish}`} />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <PressedGem tone="fold" finish={finish}><Label tone="fold">폴드</Label></PressedGem>
              <PressedGem tone="call" finish={finish}><Label tone="call" sub="400">콜</Label></PressedGem>
              <PressedGem tone="raise" finish={finish}><Label tone="raise">레이즈</Label></PressedGem>
            </View>
          </View>
          <Caption>{name} · PC 폭 (900px 액션 바)</Caption>
          <View testID="rp-finish-pc" style={{ width: 900, maxWidth: '100%', gap: 6 }}><GemBar hand={HAND} finish={finish} testID={`rp-finish-pc-${finish}`} /></View>
        </View>)}
      </Section>
      <Section id="rp-game-title" title="실제 테이블 위 동작 (별도 인터랙티브 프리뷰)">
        <Caption>테이블 고정·오버레이 배치, 분리된 세로 게이지, 키보드 [완료]는 /table 에서 직접 조작합니다 (실제 PokerTable·좌석 배치 계산 사용).</Caption>
      </Section>
    </View>
  </View>;
}
createRoot(document.getElementById('root')).render(<Preview />);

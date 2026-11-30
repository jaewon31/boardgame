// 6-4-1 (FT-UI-022) player panel preview (test fixture, not an app route). Compares the current seat pod
// (copied from PokerTable's Seat styles) with the proposed PlayerPanel / AnimalAvatar, state by state and on the
// real table artwork with stageLayout. Nothing here is used by the game screen.
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Image, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { Panel, colors, gold, typography, responsiveLayout, loadDesignFonts } from '../../src/design';
import { CardFace } from '../../src/components/PokerCards';
import { ChipStack } from '../../src/components/PokerChip';
import { AnimalAvatar } from '../../src/components/AnimalAvatar';
import { AvatarFrame, EmptySeatPanel, PlayerPanel } from '../../src/components/PlayerPanel';
import { TableSeat } from '../../src/components/TableSeat';
import { ANIMALS, compactChips, heroMetrics, panelMetrics, turnRing } from '../../src/services/playerPanel';
import { tableSkinFor } from '../../src/design/tableSkins';
import { stageLayout, podMetrics, BET_PILL } from '../../src/services/tableStage';

void loadDesignFonts();
const label = [typography.label, { color: colors.textSecondary }];
const row = { flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' };
const ANIMAL_KO = { cat: '고양이', dog: '강아지', fox: '여우', bear: '곰', panda: '판다', rabbit: '토끼', tiger: '호랑이', owl: '부엉이', raccoon: '너구리', chick: '병아리', koala: '코알라', penguin: '펭귄' };
const DURATION = 30000;
// 2026-11-30 decision: 'animated' adopted; 'strong' is its reduce-motion / low-power fallback; 'basic' kept for comparison.
const GLOWS = [{ key: 'animated', name: '강화 + 애니메이션 (채택)' }, { key: 'fallback', name: '저사양·동작 줄이기 대체 (정적 강화)', glow: 'animated', lowPower: true }, { key: 'strong', name: '강화 시안' }, { key: 'basic', name: '기존 시안' }];

function Section({ id, title, children }) {
  return <Panel testID={id}><View style={{ gap: 12 }}><Text accessibilityRole="header" style={[typography.title, { color: colors.text }]}>{title}</Text>{children}</View></Panel>;
}
const Caption = ({ children }) => <Text style={[typography.caption, { color: colors.textSecondary, fontSize: 11 }]}>{children}</Text>;
function Toggle({ id, value, options, onChange }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{options.map(o => <Pressable key={o.key} testID={`${id}-${o.key}`} accessibilityRole="button" accessibilityState={{ selected: value === o.key }} onPress={() => onChange(o.key)}
    style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: value === o.key ? gold.base : colors.border, backgroundColor: value === o.key ? 'rgba(185,146,74,0.16)' : 'transparent' }}>
    <Text style={[typography.label, { color: value === o.key ? colors.goldLight : colors.textSecondary }]}>{o.name}</Text></Pressable>)}</View>;
}

// ── Current seat pod (copied from PokerTable Seat, for comparison) ────────────────────────────────────
const fmt = n => n.toLocaleString();
function legacyStatus(s) {
  if (s.winner) return '★ WINNER';
  if (s.left) return s.folded ? '퇴장 · 폴드' : s.allIn ? '퇴장 · ALL IN' : '퇴장';
  if (s.folded) return s.connected === false ? '폴드 · 연결 끊김' : '폴드';
  if (s.connected === false) return s.allIn ? 'ALL IN · 연결 끊김' : s.active ? `연결 끊김 · ${s.seconds}초` : '연결 끊김';
  if (s.active) return `${s.seconds}초 · 생각 중`;
  if (s.allIn) return 'ALL IN';
  return '';
}
function LegacySeat({ p, pod }) {
  const s = p.state, card = Math.round(pod.avatar * 0.5), active = s.active && !s.folded, status = legacyStatus(s);
  const t = active ? turnRing(s.seconds, DURATION) : null;
  return <View testID="legacy-seat" style={{ width: pod.width, alignItems: 'center', opacity: s.folded ? 0.45 : 1 }}>
    <View style={{ width: '100%', height: pod.avatar / 2, zIndex: 2 }}>
      <View style={{ position: 'absolute', left: 0, right: 0, alignItems: 'center' }}>
        <View style={{ width: pod.avatar, height: pod.avatar, borderRadius: pod.avatar / 2, backgroundColor: '#1B2A24', borderWidth: active || s.winner ? 1.5 : 1, borderColor: active || s.winner ? gold.base : 'rgba(185,146,74,0.55)', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: gold.light, fontSize: Math.round(pod.avatar * 0.42), lineHeight: Math.round(pod.avatar * 0.5) }}>{p.name.slice(0, 1).toUpperCase()}</Text></View></View>
      {!!p.cards?.length && <View style={{ position: 'absolute', flexDirection: 'row', left: pod.width / 2 + pod.avatar / 2 - 4, top: -card * 0.2 }}>
        <CardFace back width={card} /><View style={{ marginLeft: -card * 0.55 }}><CardFace back width={card} /></View></View>}
      {!!p.badges?.length && <View style={{ position: 'absolute', top: -4, right: pod.width / 2 + pod.avatar / 2 - 6, flexDirection: 'row', gap: 2 }}>{p.badges.map(b => <Text key={b} style={{ minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 3, backgroundColor: b === 'D' ? '#F4F0E6' : '#14201C', color: b === 'D' ? '#17130B' : gold.light, fontSize: 8, lineHeight: 15, textAlign: 'center', overflow: 'hidden', borderWidth: 1, borderColor: b === 'D' ? '#F4F0E6' : 'rgba(227,201,138,0.5)' }}>{b}</Text>)}</View>}
    </View>
    <View style={{ width: '100%', backgroundColor: 'rgba(9,12,11,0.86)', borderRadius: 8, borderWidth: active || s.winner ? 1.5 : 1, borderColor: s.winner ? gold.light : active ? gold.base : 'rgba(110,104,90,0.45)', paddingHorizontal: 4, paddingBottom: 5, paddingTop: pod.avatar / 2 }}>
      <Text numberOfLines={1} style={{ color: colors.text, fontSize: 11, lineHeight: 13, textAlign: 'center' }}>{p.name}</Text>
      <Text numberOfLines={1} style={{ color: gold.light, fontSize: 11, lineHeight: 13, textAlign: 'center', fontVariant: ['tabular-nums'] }}>{fmt(p.stack)}</Text>
      {t && <View style={{ position: 'absolute', left: 6, right: 6, bottom: 2, height: 3, borderRadius: 2, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.12)' }}><View style={{ height: 3, width: `${t.ratio * 100}%`, backgroundColor: t.color }} /></View>}
    </View>
    {!!status && <Text numberOfLines={1} style={{ color: s.winner ? gold.light : colors.textSecondary, fontSize: 9, lineHeight: 12, marginTop: 1 }}>{status}</Text>}
    {!!p.state.contribution && <Text numberOfLines={1} style={{ color: colors.textSecondary, fontSize: 9, lineHeight: 12, marginTop: 1 }}>팟 기여 {p.state.contribution}</Text>}
  </View>;
}
const legacyPod = w => podMetrics(w);

// ── Players and states ─────────────────────────────────────────────────────────────────────────────
const P = (name, animal, stack, state = {}, extra = {}) => ({ name, animal, stack, state: { connected: true, ...state }, cards: [undefined, undefined], ...extra });
const STATES = [
  ['일반', P('민수', 'cat', 12800)],
  ['현재 턴 · 충분', P('서연', 'fox', 9600, { active: true, seconds: 24 })],
  ['현재 턴 · 종료 직전', P('지훈', 'bear', 3150, { active: true, seconds: 4 })],
  ['폴드', P('하은', 'rabbit', 5000, { folded: true }, { cards: [] })],
  ['올인', P('도운', 'tiger', 0, { allIn: true })],
  ['승리', P('유나', 'owl', 21400, { winner: true }, { cards: ['14h', '13h'] })],
  ['연결 끊김', P('태오', 'raccoon', 760, { connected: false })],
  ['재접속 대기', P('지우', 'chick', 8420, { connected: false, held: true })],
  ['연결 끊김 · 팟 기여', P('예준', 'koala', 3200, { connected: false, contribution: '2,400' }, { cards: [] })],
  ['퇴장 · FOLD', P('은우', 'penguin', 1200, { left: true, folded: true }, { cards: [] })],
  ['CHECK', P('시우', 'penguin', 10000, { action: 'check' })],
  ['CALL', P('민호', 'dog', 9400, { action: 'call' })],
  ['BET', P('서진', 'panda', 7600, { action: 'bet' })],
  ['RAISE', P('하린', 'cat', 6100, { action: 'raise' })],
  ['D · SB · BB', P('수아', 'fox', 5000, {}, { badges: ['D', 'SB'] })],
  ['긴 닉네임 · 최대 금액', P('아주긴닉네임플레이어', 'tiger', 1000000)],
  ['아주 큰 보유 칩(공간 부족 시 줄임)', P('VeryLongNickname_01', 'owl', 123456789)],
];
const newPanel = (p, m, extra = {}) => <PlayerPanel name={p.name} stack={fmt(p.stack)} stackShort={compactChips(p.stack)} metrics={m} state={p.state} animal={p.animal} badges={p.badges} cards={p.cards} durationMs={DURATION} {...extra} />;

function BetPill({ amount }) {
  return <View testID="pp-bet" style={{ flexDirection: 'row', alignItems: 'center', gap: BET_PILL.gap, paddingLeft: BET_PILL.padLeft, paddingRight: BET_PILL.padRight, height: BET_PILL.h, borderRadius: BET_PILL.h / 2, backgroundColor: 'rgba(6,10,9,0.72)' }}>
    <ChipStack amount={amount} chipSize={BET_PILL.chip} maxColumns={BET_PILL.columns} maxPerColumn={BET_PILL.perColumn} label={false} />
    <Text numberOfLines={1} style={{ color: colors.text, fontSize: 10, lineHeight: 13, fontVariant: ['tabular-nums'] }}>{fmt(amount)}</Text></View>;
}
function betPlace(side, align, pod) {
  const half = BET_PILL.h / 2, alignItems = align === 'start' ? 'flex-start' : align === 'end' ? 'flex-end' : 'center';
  return side === 'right' ? { left: pod.width + 2, top: pod.height / 2 - half } : side === 'left' ? { right: pod.width + 2, top: pod.height / 2 - half }
    : side === 'below' ? { top: pod.height + 2, left: 0, right: 0, alignItems } : { bottom: pod.height + 2, left: 0, right: 0, alignItems };
}

// Table occupants (clockwise from lower-left). `kind: 'empty'|'pending'` = physical seat without a player.
const RING10 = [
  P('민수', 'cat', 12800, { contribution: undefined }, { bet: 200, badges: ['SB'] }),
  P('아주긴닉네임플레이어', 'tiger', 1000000, {}, { bet: 600, badges: ['BB'] }),
  P('하은', 'rabbit', 5000, { folded: true }, { cards: [] }),
  P('도운', 'tiger', 0, { allIn: true, connected: false, contribution: '2,400' }, { bet: 2400 }),
  P('유나', 'owl', 21400, { action: 'call' }, { bet: 600 }),
  { kind: 'empty' },
  P('태오', 'raccoon', 760, { connected: false, held: true }),
  P('지우', 'chick', 8420, { action: 'check' }),
  { kind: 'pending' },
];
const RING6 = [RING10[0], RING10[1], RING10[2], RING10[3], RING10[4]];
const ACTOR = 4; // seat index that is on the clock when it is not the viewer's turn

function PhoneTable({ seats, width, height, design, turn, glow }) {
  const skin = tableSkinFor('holdem'), ring = seats === 6 ? RING6 : RING10;
  const next = design === 'new';
  const tableH = height - 48 - 128;
  const stage = stageLayout(width, tableH, skin, ring.length, true, next ? panelMetrics : undefined);
  const { image, pod, board, hero } = stage, hm = heroMetrics(image.width);
  const gap = board.cards[1].left - board.cards[0].left - board.cardWidth;
  const mine = turn === 'mine';
  const people = ring.map((p, i) => p.kind ? p : { ...p, state: { ...p.state, active: !mine && i === ACTOR, seconds: 12 } });
  return <View testID={`pp-table-${seats}`} style={{ width, backgroundColor: '#0B0908' }}>
    <View style={{ height: 48, justifyContent: 'center', paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: 'rgba(185,146,74,0.18)' }}>
      <Text style={[typography.label, { color: colors.text }]}>홀덤 #12 · 턴 · {seats}인 · {next ? '신규 패널' : '기존 패널'} · {mine ? '내 차례' : '상대 차례'}</Text></View>
    <View testID={`pp-stage-${seats}`} style={{ width, height: stage.height, position: 'relative', overflow: 'hidden' }}>
      <Image source={skin.asset.source} resizeMode="contain" style={{ position: 'absolute', left: image.left, top: image.top, width: image.width, height: image.height }} />
      {stage.slots.map((slot, i) => { const p = people[i];
        const box = { position: 'absolute', zIndex: 2, width: pod.width, left: slot.x - pod.width / 2, top: slot.y + (pod.offset ?? 0) - pod.height / 2 };
        if (p.kind) return <View key={i} testID="pp-seat" style={box}>{next ? <EmptySeatPanel metrics={pod} kind={p.kind === 'empty' ? 'open' : 'pending'} />
          : <View style={{ alignItems: 'center' }}><TableSeat variant="table" info={{ seat: i, label: p.kind === 'empty' ? '빈자리' : '하린 요청 중', detail: p.kind === 'empty' ? '' : '승인 대기 · 예약됨', occupied: false, reserved: p.kind === 'pending', mine: false }} pickable={p.kind === 'empty'} width={pod.empty} onPress={() => {}} /></View>}</View>;
        return <View key={i} testID="pp-seat" style={box}>
          {next ? newPanel(p, pod, { cardSide: slot.betAlign === 'end' ? 'end' : 'start', glow }) : <LegacySeat p={p} pod={pod} />}
          {p.bet > 0 && <View pointerEvents="none" style={[{ position: 'absolute' }, betPlace(slot.bet, slot.betAlign, pod)]}><View style={{ alignSelf: slot.bet === 'left' ? 'flex-end' : undefined }}><BetPill amount={p.bet} /></View></View>}
        </View>; })}
      <View testID="pp-board" style={{ position: 'absolute', left: board.cards[0].left, top: board.cards[0].top, flexDirection: 'row', gap }}>
        {['13h', '9c', '2d', '5s'].map(c => <CardFace key={c} card={c} width={board.cardWidth} />)}<CardFace back width={board.cardWidth} /></View>
      <View style={{ position: 'absolute', left: 0, right: 0, top: board.bottom + Math.max(4, image.height * 0.008), alignItems: 'center' }}>
        <View testID="pp-pot" style={{ borderRadius: 999, backgroundColor: 'rgba(6,10,9,0.62)', borderWidth: 1, borderColor: 'rgba(185,146,74,0.45)', paddingHorizontal: 12, paddingVertical: 2 }}>
          <Text style={{ color: gold.light, fontSize: 12, fontVariant: ['tabular-nums'] }}>POT  4,825</Text></View></View>
      <View testID="pp-hero" style={{ position: 'absolute', zIndex: 3, alignItems: 'center', width: Math.max(hero.width, hm.width), left: hero.centerX - Math.max(hero.width, hm.width) / 2, bottom: stage.height - hero.bottom }}>
        <View style={{ marginBottom: 4 }}><BetPill amount={600} /></View>
        <View style={{ flexDirection: 'row', gap: Math.round(hero.cardWidth * 0.12), marginBottom: 2 }}><CardFace card="14s" width={hero.cardWidth} /><CardFace card="13d" width={hero.cardWidth} /></View>
        {next ? newPanel(P('나', 'dog', 11240, { active: mine, seconds: 21 }, { badges: ['D'], cards: [] }), hm, { variant: 'hero', glow })
          : <View style={{ alignItems: 'center', backgroundColor: 'rgba(9,12,11,0.86)', borderRadius: 10, borderWidth: mine ? 1.5 : 1, borderColor: mine ? gold.base : 'rgba(110,104,90,0.5)', paddingHorizontal: 10, paddingVertical: 3, marginTop: 3, minWidth: pod.width + 16 }}>
            <Text style={{ color: colors.text, fontSize: 11, lineHeight: 13 }}>나</Text><Text style={{ color: gold.light, fontSize: 13, lineHeight: 17 }}>11,240</Text>
            {mine && <Text style={{ color: gold.light, fontSize: 9 }}>행동 중 · 21초</Text>}</View>}
      </View>
    </View>
    <View style={{ height: 128, alignItems: 'center', justifyContent: 'center', borderTopWidth: 1, borderTopColor: 'rgba(185,146,74,0.12)' }}>
      <Text style={[typography.caption, { color: colors.textSecondary }]}>액션 버튼 영역 (변경 없음)</Text></View>
  </View>;
}

function Preview() {
  const { width, height } = useWindowDimensions(), responsive = responsiveLayout(width);
  const [design, setDesign] = useState('new');
  const [turn, setTurn] = useState('other');
  const [glow, setGlow] = useState('animated');
  const m = panelMetrics(Math.min(420, Math.max(260, width - 40)));
  const lp = legacyPod(Math.min(420, Math.max(260, width - 40)));
  const hm = heroMetrics(Math.min(420, Math.max(260, width - 40)));
  return <View style={{ backgroundColor: colors.background, minHeight: '100vh' }}>
    <View style={{ padding: responsive.padding, width: '100%', maxWidth: responsive.contentMax, alignSelf: 'center', gap: 20 }}>
      <Text accessibilityRole="header" style={[typography.display, { color: colors.goldLight }]}>플레이어 패널 프리뷰</Text>
      <Text style={label}>6-4-1 · 게임 화면 미적용 · 기존(좌석 포드) / 신규(PlayerPanel)</Text>
      <Section id="pp-avatars" title={`동물 아바타 ${ANIMALS.length}종`}>
        <View style={row}>{ANIMALS.map(k => <View key={k} testID={`avatar-${k}`} style={{ alignItems: 'center', gap: 4 }}>
          <AvatarFrame size={52}><AnimalAvatar kind={k} size={52} /></AvatarFrame><Caption>{ANIMAL_KO[k]}</Caption></View>)}</View>
        <View style={row}>{ANIMALS.map(k => <AvatarFrame key={k} size={28}><AnimalAvatar kind={k} size={28} /></AvatarFrame>)}<Caption>28px(10인 320px 크기)</Caption></View>
        <View style={[row, { alignItems: 'center' }]}>
          <View testID="avatar-photo-slot" style={{ alignItems: 'center', gap: 4 }}><AvatarFrame size={52} tone="hero"><View style={{ flex: 1, backgroundColor: '#5A6B78', alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#F4EEDD', fontSize: 18 }}>사진</Text></View></AvatarFrame><Caption>프로필 사진 자리(같은 프레임)</Caption></View>
          {['subtle', 'hero', 'neon', 'winner', 'muted'].map(t => <View key={t} style={{ alignItems: 'center', gap: 4 }}><AvatarFrame size={52} tone={t} ring={t === 'neon' ? turnRing(12, DURATION) : null} dim={t === 'muted'}><AnimalAvatar kind="dog" size={52} /></AvatarFrame><Caption>{t}</Caption></View>)}
        </View>
      </Section>
      <Section id="pp-states" title="상태별 비교 (기존 / 신규)">
        <View style={[row, { gap: 16 }]}>{STATES.map(([name, p]) => <View key={name} testID="pp-state" style={{ alignItems: 'center', gap: 6, width: Math.max(m.width, lp.width) + 8 }}>
          <View style={{ height: lp.avatar + 62, justifyContent: 'flex-end' }}><LegacySeat p={p} pod={lp} /></View>
          <View style={{ paddingTop: 18 }}>{newPanel(p, m)}</View>
          <Caption>{name}</Caption></View>)}
          {['open', 'pending', 'idle'].map(k => <View key={k} testID="pp-state" style={{ alignItems: 'center', gap: 6, width: m.width + 8 }}>
            <EmptySeatPanel metrics={m} kind={k} /><Caption>{k === 'open' ? '빈 좌석(착석 가능)' : k === 'pending' ? '착석 승인 대기' : '빈 좌석'}</Caption></View>)}
        </View>
      </Section>
      <Section id="pp-glow-compare" title="현재 턴 강조 비교 (기존 · 강화 · 강화+애니메이션)">
        <Caption>왼쪽부터 남은 시간 충분(24초) · 50% 이하(12초) · 20% 이하(4초), 맨 오른쪽은 비교용 일반 플레이어입니다. 애니메이션은 2.6초(충분)~1.4초(20% 이하) 주기의 느린 호흡과 3.2초에 한 바퀴 도는 반짝임이며, OS 동작 줄이기 설정에서는 정지합니다.</Caption>
        {GLOWS.map(g => <View key={g.key} testID={`glow-row-${g.key}`} style={{ gap: 6 }}>
          <Text style={label}>{g.name}</Text>
          <View style={[row, { gap: 22, paddingVertical: 10, paddingHorizontal: 8, backgroundColor: colors.table, borderRadius: 12 }]}>
            {[24, 12, 4].map(sec => <View key={sec} testID="glow-cell" style={{ alignItems: 'center', gap: 4 }}>
              {newPanel(P('서연', 'fox', 9600, { active: true, seconds: sec }), m, { glow: g.glow ?? g.key, lowPower: g.lowPower })}<Caption>{sec}초</Caption></View>)}
            <View style={{ alignItems: 'center', gap: 4 }}>{newPanel(P('민수', 'cat', 12800), m, { glow: g.glow ?? g.key, lowPower: g.lowPower })}<Caption>일반</Caption></View>
            <View style={{ alignItems: 'center', gap: 4 }}>{newPanel(P('나', 'dog', 11240, { active: true, seconds: 12 }, { badges: ['D'], cards: [] }), hm, { variant: 'hero', glow: g.glow ?? g.key, lowPower: g.lowPower })}<Caption>내 차례 12초</Caption></View>
          </View>
        </View>)}
      </Section>
      <Section id="pp-hero-compare" title="내 플레이어 (내 차례 / 상대 차례)">
        <View style={[row, { gap: 20 }]}>
          {[['상대 차례(내 패널은 발광 없음)', false], ['내 차례(네온 + 타이머)', true], ['내 차례 · 종료 직전', 'low']].map(([n, t]) => <View key={n} testID="pp-hero-state" style={{ alignItems: 'center', gap: 6 }}>
            {newPanel(P('나', 'dog', 11240, { active: !!t, seconds: t === 'low' ? 3 : 21 }, { badges: ['D'], cards: [] }), hm, { variant: 'hero', glow })}<Caption>{n}</Caption></View>)}
        </View>
      </Section>
      <Section id="pp-table-controls" title="실제 테이블 (6인 · 10인)">
        <Caption>실제 테이블 이미지와 stageLayout 좌석 계산을 그대로 쓰고, 좌석 크기만 신규 패널 기준으로 넘깁니다. 액션 버튼 영역은 자리 표시입니다.</Caption>
        <Toggle id="pp-design" value={design} onChange={setDesign} options={[{ key: 'legacy', name: '기존 패널' }, { key: 'new', name: '신규 패널' }]} />
        <Toggle id="pp-glow" value={glow} onChange={setGlow} options={GLOWS.filter(g => g.key !== 'fallback').map(g => ({ key: g.key, name: g.name }))} />
        <Toggle id="pp-turn" value={turn} onChange={setTurn} options={[{ key: 'other', name: '상대 차례' }, { key: 'mine', name: '내 차례' }]} />
      </Section>
    </View>
    <View style={{ gap: 16, marginBottom: 24 }}>{[6, 10].map(n => <PhoneTable key={n} seats={n} width={width} height={Math.max(568, height)} glow={glow} design={design} turn={turn} />)}</View>
  </View>;
}
createRoot(document.getElementById('root')).render(<Preview />);

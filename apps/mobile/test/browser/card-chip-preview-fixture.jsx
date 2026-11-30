// Card & chip design preview (test fixture, not an app route). Compares the current CardArtwork / bet dot with the
// proposed ClassicCardArtwork / PokerChip / ChipStack. Nothing here is used by the game screen.
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Image, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { Panel, colors, gold, typography, responsiveLayout, loadDesignFonts } from '../../src/design';
import { CardArtwork } from '../../src/components/CardArtwork';
import { ClassicCardArtwork, ClassicCardArtworkRound1 } from '../../src/components/ClassicCard';
import { tableSkinFor } from '../../src/design/tableSkins';
import { stageLayout } from '../../src/services/tableStage';
import { CardFace, PlayingCard } from '../../src/components/PokerCards';
import { ChipStack, PokerChip } from '../../src/components/PokerChip';
import { CHIP_VALUES, chipBreakdown, chipValueLabel } from '../../src/services/chipStack';

void loadDesignFonts();
const SUITS = ['s', 'h', 'd', 'c'], RANKS = [14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2];
const SAMPLE = ['14s', '13h', '12d', '11c', '10s', '9h', '2c'];
const SIZES = [24, 32, 44, 60, 84, 120];
const row = { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end' };
const label = [typography.label, { color: colors.textSecondary }];
const felt = { backgroundColor: colors.table, borderRadius: 12, padding: 12 };

function Section({ id, title, children }) {
  return <Panel testID={id}><View style={{ gap: 12 }}><Text accessibilityRole="header" style={[typography.title, { color: colors.text }]}>{title}</Text>{children}</View></Panel>;
}
function Labeled({ text, children }) { return <View style={{ gap: 4, alignItems: 'center' }}>{children}<Text style={[typography.caption, { color: colors.textSecondary, fontSize: 11 }]}>{text}</Text></View>; }

function LegacyBet({ amount }) {
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 5, height: 18, borderRadius: 9, backgroundColor: 'rgba(6,10,9,0.72)' }}>
    <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: gold.base, borderWidth: 1.5, borderColor: '#F4F0E6' }} />
    <Text style={{ color: colors.text, fontSize: 10, lineHeight: 13, fontVariant: ['tabular-nums'] }}>{amount.toLocaleString()}</Text></View>;
}
function NewBet({ amount }) {
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 3, paddingRight: 6, height: 22, borderRadius: 11, backgroundColor: 'rgba(6,10,9,0.72)' }}>
    <ChipStack amount={amount} chipSize={14} maxColumns={2} maxPerColumn={4} />
    <Text style={{ color: colors.text, fontSize: 11, lineHeight: 14, fontVariant: ['tabular-nums'] }}>{amount.toLocaleString()}</Text></View>;
}

// Round 1 face vs the adopted face (round 2 tuning + bold index, 2026-11-30); the table preview can switch between them.
const VARIANTS = [
  { key: 'round1', name: '1차 신규', Art: ClassicCardArtworkRound1 },
  { key: 'adopted', name: '채택 (조정 + 숫자 굵게)', Art: ClassicCardArtwork },
];
const TUNE_SAMPLE = ['14s', '10h', '12d', '8c', '13h', '3s'];

function Toggle({ id, value, options, onChange }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{options.map(o => <Pressable key={o.key} testID={`${id}-${o.key}`} accessibilityRole="button" accessibilityState={{ selected: value === o.key }} onPress={() => onChange(o.key)}
    style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: value === o.key ? gold.base : colors.border, backgroundColor: value === o.key ? 'rgba(185,146,74,0.16)' : 'transparent' }}>
    <Text style={[typography.label, { color: value === o.key ? colors.goldLight : colors.textSecondary }]}>{o.name}</Text></Pressable>)}</View>;
}

// ── Static in-game table (6 / 10 seats) ─────────────────────────────────────────────────────────────
// Uses the real table artwork (tableSkinFor) and the real seat/board/hero geometry (stageLayout), drawn at
// a phone's actual size. Seat pods copy PokerTable's sizes and colours; nothing here is wired into the game.
const NAMES = ['민준', '서연', '지호', '하린', '도윤', '수아', '예준', '지우', '시우'];
const STACKS = [8420, 12800, 3150, 9600, 21400, 5000, 14250, 760, 10000];
const BETS6 = [0, 200, 0, 600, 600], BETS10 = [0, 200, 0, 600, 0, 1800, 600, 0, 25];
const BOARD = ['13h', '9s', '9d', '2c', '14h'], HERO = ['14s', '13d'];
const panelBg = 'rgba(9,12,11,0.86)';
const FOOTER = 128, HEADER = 48;

function BetBadge({ amount, legacy }) { return legacy ? <LegacyBet amount={amount} /> : <NewBet amount={amount} />; }
function TableSeatPod({ name, stack, active, folded, Art, pod }) {
  const card = Math.round(pod.avatar * 0.5);
  return <View style={{ width: pod.width, alignItems: 'center', opacity: folded ? 0.45 : 1 }}>
    <View style={{ width: '100%', height: pod.avatar / 2, zIndex: 2 }}>
      <View style={{ position: 'absolute', left: 0, right: 0, alignItems: 'center' }}>
        <View style={{ width: pod.avatar, height: pod.avatar, borderRadius: pod.avatar / 2, backgroundColor: '#1B2A24', borderWidth: active ? 1.5 : 1, borderColor: active ? gold.base : 'rgba(185,146,74,0.55)', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: gold.light, fontSize: Math.round(pod.avatar * 0.42), lineHeight: Math.round(pod.avatar * 0.5) }}>{name.slice(0, 1)}</Text></View></View>
      {!folded && <View testID="table-back" style={{ position: 'absolute', flexDirection: 'row', left: pod.width / 2 + pod.avatar / 2 - 4, top: -card * 0.2 }}>
        <CardFace back width={card} Artwork={Art} /><View style={{ marginLeft: -card * 0.55 }}><CardFace back width={card} Artwork={Art} /></View></View>}
    </View>
    <View style={{ width: '100%', backgroundColor: panelBg, borderRadius: 8, borderWidth: active ? 1.5 : 1, borderColor: active ? gold.base : 'rgba(110,104,90,0.45)', paddingHorizontal: 4, paddingBottom: 5, paddingTop: pod.avatar / 2 }}>
      <Text numberOfLines={1} style={{ color: colors.text, fontSize: 11, lineHeight: 13, textAlign: 'center' }}>{name}</Text>
      <Text numberOfLines={1} style={{ color: gold.light, fontSize: 11, lineHeight: 13, textAlign: 'center', fontVariant: ['tabular-nums'] }}>{stack.toLocaleString()}</Text></View>
    <Text numberOfLines={1} style={{ color: colors.textSecondary, fontSize: 9, lineHeight: 12, marginTop: 1 }}>{folded ? '폴드' : active ? '생각 중' : ' '}</Text>
  </View>;
}
/** Same placement rule as PokerTable's BetChip (the side facing the felt, chosen by stageLayout). */
function betPlace(side, pod) {
  return side === 'right' ? { left: pod.width + 2, top: pod.height / 2 - 11 } : side === 'left' ? { right: pod.width + 2, top: pod.height / 2 - 11 }
    : side === 'below' ? { top: pod.height + 2, left: 0, right: 0, alignItems: 'center' } : { bottom: pod.height + 2, left: 0, right: 0, alignItems: 'center' };
}
function TablePreview({ seats, width, height, Art, legacy }) {
  const skin = tableSkinFor('holdem'), stage = stageLayout(width, height, skin, seats - 1, true), { image, pod, board, hero } = stage;
  const bets = seats === 6 ? BETS6 : BETS10;
  const gap = board.cards[1].left - board.cards[0].left - board.cardWidth;
  return <View testID={`table-stage-${seats}`} style={{ width, height: stage.height, position: 'relative', overflow: 'hidden', backgroundColor: '#0B0908' }}>
    <Image source={skin.asset.source} resizeMode="contain" style={{ position: 'absolute', left: image.left, top: image.top, width: image.width, height: image.height }} />
    {stage.slots.map((slot, i) => <View key={i} testID="table-seat" style={{ position: 'absolute', zIndex: 2, width: pod.width, left: slot.x - pod.width / 2, top: slot.y - pod.height / 2 }}>
      <TableSeatPod name={NAMES[i]} stack={STACKS[i]} active={i === 1} folded={bets[i] === 0 && i % 2 === 0} Art={Art} pod={pod} />
      {bets[i] > 0 && <View pointerEvents="none" style={[{ position: 'absolute' }, betPlace(slot.bet, pod)]}><View testID="table-bet" style={{ alignSelf: 'center' }}><BetBadge amount={bets[i]} legacy={legacy} /></View></View>}
    </View>)}
    <View testID="table-board" style={{ position: 'absolute', left: board.cards[0].left, top: board.cards[0].top, flexDirection: 'row', gap }}>
      {BOARD.map(c => <CardFace key={c} card={c} width={board.cardWidth} Artwork={Art} />)}</View>
    <View style={{ position: 'absolute', left: 0, right: 0, top: board.bottom + Math.max(4, image.height * 0.008), alignItems: 'center' }}>
      <View style={{ borderRadius: 999, backgroundColor: 'rgba(6,10,9,0.62)', borderWidth: 1, borderColor: 'rgba(185,146,74,0.45)', paddingHorizontal: 12, paddingVertical: 2 }}>
        <Text style={{ color: gold.light, fontSize: 12, fontVariant: ['tabular-nums'] }}>팟 {(4825).toLocaleString()}</Text></View></View>
    <View testID="table-hero" style={{ position: 'absolute', zIndex: 3, alignItems: 'center', width: hero.width, left: hero.centerX - hero.width / 2, bottom: stage.height - hero.bottom }}>
      <View style={{ marginBottom: 4 }}><BetBadge amount={600} legacy={legacy} /></View>
      <View testID="table-hero-cards" style={{ flexDirection: 'row', gap: Math.round(hero.cardWidth * 0.12), marginBottom: 2 }}>{HERO.map(c => <CardFace key={c} card={c} width={hero.cardWidth} Artwork={Art} />)}</View>
      <View style={{ alignItems: 'center', backgroundColor: panelBg, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(110,104,90,0.5)', paddingHorizontal: 10, paddingVertical: 3, marginTop: 3, minWidth: pod.width + 16 }}>
        <Text style={{ color: colors.text, fontSize: 11, lineHeight: 13 }}>나</Text>
        <Text style={{ color: gold.light, fontSize: 13, lineHeight: 17, fontVariant: ['tabular-nums'] }}>{(11240).toLocaleString()}</Text></View>
    </View>
  </View>;
}
/** Phone-sized frame: the real header height, the table, and a placeholder for the unchanged action bar. */
function PhoneTable({ seats, width, height, Art, legacy }) {
  const phone = width < 600;
  return <View testID={`table-${seats}`} style={{ width, borderRadius: phone ? 0 : 18, overflow: 'hidden', borderWidth: phone ? 0 : 1, borderColor: colors.border, backgroundColor: '#0B0908' }}>
    <View style={{ height: HEADER, justifyContent: 'center', paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: 'rgba(185,146,74,0.18)' }}>
      <Text style={[typography.label, { color: colors.text }]}>홀덤 #12 · 리버 · {seats}인 정적 프리뷰</Text></View>
    <TablePreview seats={seats} width={width} height={height - HEADER - FOOTER} Art={Art} legacy={legacy} />
    <View style={{ height: FOOTER, alignItems: 'center', justifyContent: 'center', borderTopWidth: 1, borderTopColor: 'rgba(185,146,74,0.12)' }}>
      <Text style={[typography.caption, { color: colors.textSecondary }]}>액션 버튼 영역 (이번 작업 범위 밖 · 변경 없음)</Text></View>
  </View>;
}
const largeCard = width => width < 600 ? Math.max(24, Math.min(84, Math.floor((width - 96) / 6))) : 96;

function Preview() {
  const { width, height } = useWindowDimensions(), responsive = responsiveLayout(width);
  const [motion, setMotion] = useState(undefined);
  const flip = () => setMotion({ id: `flip-${Date.now()}`, startedAt: performance.now(), durationMs: 360 });
  const [variant, setVariant] = useState('adopted');
  const TableArt = variant === 'legacy' ? CardArtwork : VARIANTS.find(v => v.key === variant).Art;
  // Phones: each frame is the whole screen. Wider screens: two 390 × 844 phones side by side.
  const phone = width < 600, frameW = phone ? width : 390, frameH = phone ? Math.max(640, height) : 844;
  return <View style={{ backgroundColor: colors.background, minHeight: '100vh', padding: responsive.padding }}>
    <View style={{ width: '100%', maxWidth: responsive.contentMax, alignSelf: 'center', gap: 20 }}>
      <Text accessibilityRole="header" style={[typography.display, { color: colors.goldLight }]}>카드 · 칩 프리뷰</Text>
      <Text style={label}>CARD & CHIP PREVIEW · 게임 화면 미적용 · 기존(위) / 신규(아래)</Text>

      <Section id="compare-cards" title="카드 비교">
        {[['기존 CardArtwork', CardArtwork, 'legacy'], ['신규 ClassicCardArtwork', ClassicCardArtwork, 'classic']].map(([name, Art, key]) => <View key={key} testID={`compare-${key}`} style={{ gap: 6 }}>
          <Text style={label}>{name}</Text>
          <View style={row}>{SAMPLE.map(card => <CardFace key={card} card={card} width={52} Artwork={Art} />)}<CardFace back width={52} Artwork={Art} /></View>
        </View>)}
      </Section>

      <Section id="tune-compare" title="카드 앞면 1차 → 채택 비교 (뒷면은 단순화된 공통 디자인)">
        {VARIANTS.map(v => <View key={v.key} testID={`tune-${v.key}`} style={{ gap: 6 }}><Text style={label}>{v.name}</Text>
          <View style={row}>{TUNE_SAMPLE.map(card => <CardFace key={card} card={card} width={52} Artwork={v.Art} />)}
            {[24, 32].map(w => <View key={w} style={{ flexDirection: 'row', gap: 2, marginLeft: 6 }}><CardFace card="10h" width={w} Artwork={v.Art} /><CardFace card="12s" width={w} Artwork={v.Art} /></View>)}</View></View>)}
        <View testID="tune-large" style={[row, { gap: 12 }]}>{VARIANTS.map(v => <Labeled key={v.key} text={v.name}><View style={{ flexDirection: 'row', gap: 4 }}>
          <CardFace card="13h" width={largeCard(width)} Artwork={v.Art} /><CardFace card="10c" width={largeCard(width)} Artwork={v.Art} /></View></Labeled>)}</View>
      </Section>

      <Section id="card-sizes" title="크기별 (24 · 32 · 44 · 60 · 84 · 120px)">
        {[['기존', CardArtwork], ['신규', ClassicCardArtwork]].map(([name, Art]) => <View key={name} style={{ gap: 6 }}><Text style={label}>{name}</Text>
          <View style={row}>{SIZES.map(w => <Labeled key={w} text={`${w}`}><View style={{ flexDirection: 'row', gap: 3 }}>
            <CardFace card="10h" width={w} Artwork={Art} /><CardFace card="12c" width={w} Artwork={Art} /><CardFace back width={w} Artwork={Art} /></View></Labeled>)}</View></View>)}
      </Section>

      <Section id="classic-deck" title="신규 52장 · 수트별">
        {SUITS.map(s => <View key={s} style={[row, { gap: 4 }]}>{RANKS.map(r => <View key={r} testID="classic-card"><CardFace card={`${r}${s}`} width={40} Artwork={ClassicCardArtwork} /></View>)}</View>)}
      </Section>

      <Section id="card-context" title="테이블 위 (펠트 · 커뮤니티 · 내 카드 · 상대 카드)">
        <View style={[felt, { gap: 14, alignItems: 'center' }]}>
          <View style={{ flexDirection: 'row', gap: 4 }}>{['14h', '13s', '12d', '11c', '10s'].map(c => <CardFace key={c} card={c} width={Math.max(28, Math.min(54, (width - 120) / 5))} Artwork={ClassicCardArtwork} />)}</View>
          <View style={{ flexDirection: 'row', gap: 20, alignItems: 'flex-end' }}>
            <Labeled text="상대 (뒷면 · 겹침)"><View style={{ flexDirection: 'row' }}><CardFace back width={26} Artwork={ClassicCardArtwork} /><View style={{ marginLeft: -14 }}><CardFace back width={26} Artwork={ClassicCardArtwork} /></View></View></Labeled>
            <Labeled text="내 카드"><View style={{ flexDirection: 'row', gap: 6 }}><CardFace card="14s" width={64} Artwork={ClassicCardArtwork} /><CardFace card="14h" width={64} Artwork={ClassicCardArtwork} /></View></Labeled>
          </View>
        </View>
      </Section>

      <Section id="card-features" title="기존 기능 유지 (뒤집기 · 승리 카드 강조 · 폴드)">
        <View style={row}>
          <Labeled text="뒤집기 360ms"><PlayingCard card="13h" width={56} motion={motion} Artwork={ClassicCardArtwork} /></Labeled>
          {['14s', '13s', '7d'].map((c, i) => <Labeled key={c} text={i < 2 ? '족보 사용' : '사용 안 함'}>
            <View testID={i < 2 ? 'winning-card' : 'unused-card'} style={{ padding: 2, borderWidth: 2, borderColor: i < 2 ? '#E3C98A' : 'transparent', opacity: i < 2 ? 1 : .3 }}><CardFace card={c} width={44} Artwork={ClassicCardArtwork} /></View></Labeled>)}
          <Labeled text="폴드"><View style={{ opacity: 0.45 }}><CardFace card="9c" width={44} Artwork={ClassicCardArtwork} /></View></Labeled>
        </View>
        <Pressable accessibilityRole="button" onPress={flip} style={{ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: colors.borderGold }}>
          <Text style={[typography.button, { color: colors.goldLight }]}>다시 뒤집기</Text></Pressable>
      </Section>

      <Section id="table-controls" title="인게임 테이블 정적 프리뷰 (6인 · 10인)">
        <Text style={label}>실제 테이블 이미지와 좌석 배치 계산(stageLayout)을 그대로 쓰고 카드와 베팅 칩만 바꿔 그립니다. 게임 화면에는 적용하지 않았습니다.</Text>
        <Toggle id="table-variant" value={variant} onChange={setVariant} options={[{ key: 'legacy', name: '기존 카드·점' }, ...VARIANTS.map(v => ({ key: v.key, name: v.name }))]} />
      </Section>
    </View>
    <View style={{ flexDirection: phone ? 'column' : 'row', justifyContent: 'center', gap: phone ? 0 : 24, marginVertical: 20, marginHorizontal: phone ? -responsive.padding : 0 }}>
      {[6, 10].map(n => <PhoneTable key={n} seats={n} width={frameW} height={frameH} Art={TableArt} legacy={variant === 'legacy'} />)}
    </View>
    <View style={{ width: '100%', maxWidth: responsive.contentMax, alignSelf: 'center', gap: 20 }}>
      <Section id="chips-single" title="칩 단독 (16 · 24 · 36 · 56px)">
        {[16, 24, 36, 56].map(size => <View key={size} style={[row, { alignItems: 'center' }]}><Text style={[label, { width: 32 }]}>{size}</Text>
          {CHIP_VALUES.slice().reverse().map(v => <View key={v} testID={size === 36 ? 'chip-single' : undefined}><PokerChip value={v} size={size} /></View>)}</View>)}
        <Text style={label}>{CHIP_VALUES.slice().reverse().map(chipValueLabel).join(' · ')} — 1·5·25는 작은 블라인드용 보완 액면(2026-11-30 승인)</Text>
      </Section>

      <Section id="chips-stacks" title="칩 적층 (1 · 3 · 5 · 8개)">
        <View style={[felt, row, { gap: 16 }]}>{[100, 500, 1000, 5000, 10000, 50000].map(v => <Labeled key={v} text={chipValueLabel(v)}><View style={{ flexDirection: 'row', gap: 6, alignItems: 'flex-end' }}>
          {[1, 3, 5, 8].map(n => <ChipStack key={n} columns={[{ value: v, count: n, shown: n }]} chipSize={28} />)}</View></Labeled>)}</View>
        <View style={[felt, row, { gap: 18 }]}>{[20, 150, 1240, 12500, 98765].map(a => <Labeled key={a} text={`${a.toLocaleString()} = ${chipBreakdown(a).map(c => `${chipValueLabel(c.value)}×${c.count}`).join(' ')}`}>
          <View testID="mixed-stack"><ChipStack amount={a} chipSize={40} /></View></Labeled>)}</View>
      </Section>

      <Section id="bet-compare" title="베팅 금액 표시 (기존 점 / 신규 칩)">
        <View style={[felt, { gap: 10 }]}>{[20, 340, 4800, 25000].map(a => <View key={a} style={[row, { alignItems: 'center', gap: 16 }]}>
          <LegacyBet amount={a} /><NewBet amount={a} /></View>)}</View>
      </Section>

      <Section id="chips-perf" title="다수 렌더링 (10개 좌석 × 최대 3열·8개)">
        <View style={[felt, row, { gap: 10 }]}>{Array.from({ length: 10 }, (_, i) => <View key={i} testID="perf-stack"><ChipStack amount={98765 - i * 7919} chipSize={22} /></View>)}</View>
      </Section>
    </View>
  </View>;
}
createRoot(document.getElementById('root')).render(<Preview />);

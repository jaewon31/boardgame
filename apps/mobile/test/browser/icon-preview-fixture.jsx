// 6-4-2 (FT-UI-012) function icon preview (test fixture, not an app route). Reference:
// docs/design/references/icon-design-prototype.png. Shows the full set, current vs proposed icons, states, sizes,
// icon + text buttons, the in-game chrome on the real table and both slide panels. The game screen is untouched:
// "current" blocks copy today's styles from GameScreen / SideMenu / TableChat / HandReview for comparison.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { Image, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { Panel, colors, gold, typography, responsiveLayout, loadDesignFonts } from '../../src/design';
import { MetalFrame, MetalGlyph, MetalIconButton, MetalLabelButton } from '../../src/design/MetalIcon';
import { FUNCTION_ICONS, ICON_LABELS, iconMetrics } from '../../src/design/functionIcons';
import { PlayerPanel } from '../../src/components/PlayerPanel';
import { CardFace } from '../../src/components/PokerCards';
import { compactChips, heroMetrics, panelMetrics } from '../../src/services/playerPanel';
import { tableSkinFor } from '../../src/design/tableSkins';
import { stageLayout } from '../../src/services/tableStage';

void loadDesignFonts();
const noop = () => {};
const row = { flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' };
const Caption = ({ children, style }) => <Text style={[typography.caption, { color: colors.textSecondary, fontSize: 11, lineHeight: 15 }, style]}>{children}</Text>;
function Section({ id, title, children }) {
  return <Panel testID={id}><View style={{ gap: 12 }}><Text accessibilityRole="header" style={[typography.title, { color: colors.text }]}>{title}</Text>{children}</View></Panel>;
}

// ── Current (legacy) controls, styles copied from the game code ─────────────────────────────────────
const L = {
  link: { paddingHorizontal: 8, minHeight: 44, justifyContent: 'center' },
  text: { color: '#B2C4B8', fontSize: 12 },
  gold: { color: gold.light, fontSize: 13, fontWeight: '600' },
  unit: { minHeight: 44, minWidth: 44, paddingHorizontal: 8, justifyContent: 'center', alignItems: 'center' },
  menu: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center' },
  badge: { position: 'absolute', top: 4, right: 2, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: '#E5735F', alignItems: 'center', justifyContent: 'center' },
  soundBtn: { minHeight: 44, minWidth: 44, paddingHorizontal: 10, borderRadius: 10, backgroundColor: '#263D32', justifyContent: 'center', alignItems: 'center' },
  history: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(9,12,11,0.82)', borderWidth: 1, borderColor: 'rgba(185,146,74,0.5)', alignItems: 'center', justifyContent: 'center' },
  drawerBtn: { minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: '#555A56', backgroundColor: '#1F2321', justifyContent: 'center', alignItems: 'center', paddingHorizontal: 12 },
};
const LegacyMenu = ({ count }) => <View style={L.menu}><Text style={{ color: '#F3F7F2', fontSize: 22 }}>☰</Text>
  {count > 0 && <View style={L.badge}><Text style={{ color: '#FFF', fontSize: 10, fontWeight: '700' }}>{count}</Text></View>}</View>;
const LegacyChat = ({ unread }) => <View style={L.menu}><Text style={{ fontSize: 18 }}>💬</Text>
  {unread && <View style={{ position: 'absolute', top: 9, right: 8, width: 8, height: 8, borderRadius: 4, backgroundColor: '#E5735F' }} />}</View>;
const LegacyText = ({ children, style = L.gold }) => <View style={L.link}><Text style={style}>{children}</Text></View>;
const LegacySound = ({ off }) => <View style={L.soundBtn}><Text style={{ color: '#E7F2EA', fontSize: 13 }}>{off ? '소리 꺼짐' : '소리'}</Text></View>;
const LegacyHistory = ({ open }) => <View style={L.history}><Text style={{ color: '#F4F0E6', fontSize: 16, fontWeight: '700' }}>{open ? '›' : '‹'}</Text></View>;
const LegacyDrawerButton = ({ title }) => <View style={L.drawerBtn}><Text style={{ color: '#FBF8F1', fontSize: 15, fontWeight: '600' }}>{title}</Text></View>;

// Where each current control lives and what replaces it. `kind`: tile/round = icon only (label = accessibility name),
// pill = icon + the word the screen already shows.
const MAP = [
  { where: '게임 헤더 왼쪽 · 좌측 메뉴 열기', legacy: <LegacyMenu count={2} />, next: <MetalIconButton legacyMetal icon="menu" label="메뉴 열기 · 승인 요청 2건" size={40} badge={2} onPress={noop} /> },
  { where: '게임 헤더 · 오늘 결과', legacy: <LegacyText>초대·기록</LegacyText>, next: <MetalLabelButton legacyMetal icon="rank" title="초대·기록" height={34} compact onPress={noop} /> },
  { where: '게임 헤더 · 방 나가기', legacy: <LegacyText style={L.text}>나가기 ↗</LegacyText>, next: <MetalLabelButton legacyMetal icon="leave" title="나가기" height={34} compact danger onPress={noop} /> },
  { where: '상단 리본 · 효과음 설정', legacy: <LegacySound />, next: <MetalIconButton legacyMetal icon="soundOn" label="소리" shape="round" size={38} onPress={noop} /> },
  { where: '상단 리본 · 효과음 꺼짐', legacy: <LegacySound off />, next: <MetalIconButton legacyMetal icon="soundOff" label="소리 꺼짐" shape="round" size={38} onPress={noop} /> },
  { where: '상단 리본 · 칩/BB 전환', legacy: <LegacyText>칩 ⇄</LegacyText>, next: <MetalLabelButton legacyMetal icon="unitSwap" title="칩" height={34} compact onPress={noop} accessibilityLabel="칩과 BB 표시 전환" /> },
  { where: '테이블 왼쪽 아래 · 채팅', legacy: <LegacyChat unread />, next: <MetalIconButton legacyMetal icon="chat" label="채팅 새 메시지 3개" shape="round" size={40} badge onPress={noop} /> },
  { where: '테이블 오른쪽 아래 · 복기 패널 열기', legacy: <LegacyHistory />, next: <MetalIconButton legacyMetal icon="chevronLeft" label="핸드 히스토리 열기" shape="round" size={40} onPress={noop} /> },
  { where: '복기 패널 · 접기', legacy: <LegacyHistory open />, next: <MetalIconButton legacyMetal icon="chevronRight" label="핸드 히스토리 접기" shape="round" size={40} onPress={noop} /> },
  { where: '메뉴·기록·채팅·복기 · 닫기', legacy: <LegacyText>닫기 ✕</LegacyText>, next: <MetalIconButton legacyMetal icon="close" label="닫기" shape="round" size={36} onPress={noop} /> },
  { where: '복기 · 다시 불러오기', legacy: <LegacyText>↻</LegacyText>, next: <MetalIconButton legacyMetal icon="retry" label="다시 불러오기" shape="round" size={36} onPress={noop} /> },
  { where: '채팅 · 보내기', legacy: <View style={[L.menu, { backgroundColor: '#C9A75A', borderRadius: 22 }]}><Text style={{ color: '#17130B' }}>➤</Text></View>, next: <MetalIconButton legacyMetal icon="send" label="보내기" shape="round" size={40} onPress={noop} /> },
  { where: '대기실 · 방 설정 변경', legacy: <LegacyText style={{ color: '#E7F2EA', fontSize: 14 }}>⚙ 방 설정 변경</LegacyText>, next: <MetalLabelButton legacyMetal icon="settings" title="방 설정 변경" onPress={noop} /> },
  { where: '홈 · 친구', legacy: <LegacyText>친구</LegacyText>, next: <MetalLabelButton legacyMetal icon="friends" title="친구" onPress={noop} /> },
  { where: '좌측 메뉴 · 칩 추가', legacy: <LegacyDrawerButton title="칩 추가" />, next: <MetalLabelButton legacyMetal icon="rebuy" title="칩 추가" onPress={noop} /> },
  { where: '좌측 메뉴 · 자리에서 일어나기', legacy: <LegacyDrawerButton title="자리에서 일어나기" />, next: <MetalLabelButton legacyMetal icon="standUp" title="자리에서 일어나기" onPress={noop} /> },
  { where: '좌측 메뉴 · 초대 링크 공유', legacy: <LegacyDrawerButton title="초대 링크 공유" />, next: <MetalLabelButton legacyMetal icon="invite" title="초대 링크 공유" onPress={noop} /> },
  { where: '좌측 메뉴 · 초대 코드 복사', legacy: <LegacyDrawerButton title="초대 코드 복사" />, next: <MetalLabelButton legacyMetal icon="copy" title="초대 코드 복사" onPress={noop} /> },
  { where: '좌측 메뉴 · 방 나가기', legacy: <LegacyDrawerButton title="방 나가기" />, next: <MetalLabelButton legacyMetal icon="leave" title="방 나가기" danger onPress={noop} /> },
];

/** A pressed tile drawn statically (the live buttons darken and sink 1 px while held). */
function PressedTile({ icon, size = 56 }) {
  const m = iconMetrics(size);
  return <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center', transform: [{ translateY: 1 }] }}>
    <MetalFrame width={size} height={size} radius={m.radius} pressed /><MetalGlyph name={icon} size={m.glyph} /></View>;
}
const StateCell = ({ name, children }) => <View testID="ic-state" style={{ alignItems: 'center', gap: 6, minWidth: 64 }}>{children}<Caption>{name}</Caption></View>;

// ── In-game chrome on the real table (GameScreen layout: 48 px header, table, 128 px action area) ────
const P = (name, animal, stack, state = {}, extra = {}) => ({ name, animal, stack, state: { connected: true, ...state }, cards: [undefined, undefined], ...extra });
const RING = [P('민수', 'cat', 12800, {}, { badges: ['SB'] }), P('하은', 'rabbit', 5000, { folded: true }, { cards: [] }), P('도운', 'tiger', 9200), P('유나', 'owl', 21400, { active: true, seconds: 12 }), P('지우', 'chick', 8420)];
function GameMock({ width, height, design }) {
  const next = design === 'new', skin = tableSkinFor('holdem'), tableH = height - 48 - 128;
  const stage = stageLayout(width, tableH, skin, RING.length, true, panelMetrics);
  const { image, pod, board, hero } = stage, hm = heroMetrics(image.width), inset = Math.max(6, (width - 900) / 2);
  const gap = board.cards[1].left - board.cards[0].left - board.cardWidth;
  return <View testID={`ic-game-${design}`} style={{ width, backgroundColor: '#0B0908' }}>
    <View testID="ic-game-header" style={{ height: 48, paddingHorizontal: 4, flexDirection: 'row', alignItems: 'center', gap: next ? 4 : 2, borderBottomWidth: 1, borderBottomColor: 'rgba(185,146,74,0.18)' }}>
      {next ? <MetalIconButton legacyMetal testID="ic-h-menu" icon="menu" label="메뉴 열기 · 승인 요청 2건" size={40} badge={2} onPress={noop} /> : <LegacyMenu count={2} />}
      <View testID="ic-h-title" style={{ flex: 1, minWidth: 0 }}><Text numberOfLines={1} style={{ color: '#F4F0E6', fontSize: 14, lineHeight: 18, fontWeight: '600' }}>홀덤 #12 · 턴</Text>
        <Text numberOfLines={1} style={{ color: '#9CA7A3', fontSize: 10, lineHeight: 13 }}>AB3D5FGH · 10/20 · 착석 6/6</Text></View>
      {next ? <><MetalLabelButton legacyMetal testID="ic-h-records" icon="rank" title="초대·기록" height={34} compact onPress={noop} />
        <MetalLabelButton legacyMetal testID="ic-h-leave" icon="leave" title="나가기" height={34} compact danger onPress={noop} /></>
        : <><LegacyText>초대·기록</LegacyText><LegacyText style={L.text}>나가기 ↗</LegacyText></>}
    </View>
    <View testID="ic-game-stage" style={{ width, height: stage.height, position: 'relative', overflow: 'hidden' }}>
      <Image source={skin.asset.source} resizeMode="contain" style={{ position: 'absolute', left: image.left, top: image.top, width: image.width, height: image.height }} />
      {stage.slots.map((slot, i) => { const p = RING[i];
        return <View key={i} testID="ic-seat" style={{ position: 'absolute', zIndex: 2, width: pod.width, left: slot.x - pod.width / 2, top: slot.y + (pod.offset ?? 0) - pod.height / 2 }}>
          <PlayerPanel name={p.name} stack={p.stack.toLocaleString()} stackShort={compactChips(p.stack)} metrics={pod} state={p.state} animal={p.animal} badges={p.badges} cards={p.cards} durationMs={30000} cardSide={slot.betAlign === 'end' ? 'end' : 'start'} glow="strong" />
        </View>; })}
      <View style={{ position: 'absolute', left: board.cards[0].left, top: board.cards[0].top, flexDirection: 'row', gap }}>
        {['13h', '9c', '2d', '5s'].map(c => <CardFace key={c} card={c} width={board.cardWidth} />)}<CardFace back width={board.cardWidth} /></View>
      <View style={{ position: 'absolute', zIndex: 3, alignItems: 'center', width: Math.max(hero.width, hm.width), left: hero.centerX - Math.max(hero.width, hm.width) / 2, bottom: stage.height - hero.bottom }}>
        <View style={{ flexDirection: 'row', gap: Math.round(hero.cardWidth * 0.12), marginBottom: 2 }}><CardFace card="14s" width={hero.cardWidth} /><CardFace card="13d" width={hero.cardWidth} /></View>
        <PlayerPanel name="나" stack="11,240" metrics={hm} state={{ connected: true }} animal="dog" badges={['D']} cards={[]} variant="hero" glow="strong" />
      </View>
      {/* Ribbon: status + sound + unit (top); chat lower-left; history toggle lower-right — same spots as GameScreen. */}
      <View testID="ic-ribbon" style={{ position: 'absolute', top: 4, left: inset, right: inset, flexDirection: 'row', alignItems: 'center', gap: 4, zIndex: 4 }}>
        <Text testID="ic-status" numberOfLines={1} style={{ flexShrink: 1, color: gold.light, fontSize: 12, lineHeight: 16, fontWeight: '600', backgroundColor: 'rgba(6,10,9,0.66)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, overflow: 'hidden' }}>유나님 차례 · 12초</Text>
        <View style={{ flex: 1 }} />
        {next ? <><MetalIconButton legacyMetal testID="ic-r-sound" icon="soundOn" label="소리" shape="round" size={38} onPress={noop} />
          <MetalLabelButton legacyMetal testID="ic-r-unit" icon="unitSwap" title="칩" height={34} compact onPress={noop} accessibilityLabel="칩과 BB 표시 전환" /></>
          : <><LegacySound /><LegacyText>칩 ⇄</LegacyText></>}
      </View>
      <View testID="ic-chat" style={{ position: 'absolute', bottom: 4, left: inset, zIndex: 4 }}>
        {next ? <MetalIconButton legacyMetal icon="chat" label="채팅 새 메시지 3개" shape="round" size={40} badge onPress={noop} /> : <LegacyChat unread />}</View>
      <View testID="ic-history" style={{ position: 'absolute', bottom: 4, right: inset, zIndex: 4 }}>
        {next ? <MetalIconButton legacyMetal icon="chevronLeft" label="핸드 히스토리 열기" shape="round" size={40} onPress={noop} /> : <LegacyHistory />}</View>
    </View>
    <View style={{ height: 128, alignItems: 'center', justifyContent: 'center', borderTopWidth: 1, borderTopColor: 'rgba(185,146,74,0.12)' }}>
      <Caption>액션 버튼 영역 (변경 없음)</Caption></View>
  </View>;
}

// ── Slide panels: left menu (SideMenuDrawer) and right hand history header (HandReview) ─────────────
function Drawer({ design, width, avail }) {
  // Game drawer = 86 % of the screen (max 360); inside the preview card it is also capped by the card width.
  const next = design === 'new', panelW = Math.min(360, Math.round(width * 0.86), avail);
  const heading = (icon, text, badge) => <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
    {next && <View style={{ width: 22, alignItems: 'center' }}><MetalGlyph name={icon} size={20} /></View>}
    <Text style={{ color: '#FAF6E9', fontSize: 14, fontWeight: '700' }}>{text}{badge ? ` ${badge}건` : ''}</Text></View>;
  const btn = (icon, title, extra = {}) => next ? <MetalLabelButton legacyMetal icon={icon} title={title} onPress={noop} style={{ alignSelf: 'stretch' }} {...extra} /> : <LegacyDrawerButton title={title} />;
  return <View testID={`ic-drawer-${design}`} style={{ width: panelW, backgroundColor: '#0E1C16', paddingHorizontal: 14, paddingVertical: 12, gap: 12, borderRightWidth: 1, borderRightColor: next ? 'rgba(185,146,74,0.45)' : '#456054', borderRadius: 4 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
      <View style={{ flexShrink: 1 }}><Text style={{ color: '#FAF6E9', fontSize: 17, fontWeight: '800' }}>메뉴</Text><Text style={{ color: '#9CB6A9', fontSize: 11, marginTop: 2 }}>AB3D5FGH · 착석 6/6 · 입장 8/20</Text></View>
      {next ? <MetalIconButton legacyMetal testID="ic-drawer-close" icon="close" label="메뉴 닫기" shape="round" size={36} onPress={noop} /> : <LegacyText style={{ color: '#D6FF94', fontSize: 13, fontWeight: '700' }}>닫기 ✕</LegacyText>}
    </View>
    <Text style={{ color: '#D5BD7F', fontSize: 12, lineHeight: 18 }}>게임 참여 중이에요.</Text>
    {heading('approve', '승인 요청', 2)}
    <View style={{ borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.04)', padding: 10, gap: 8 }}>
      <Text style={{ color: '#E2EDE5', fontSize: 13 }}>하린 · 7번 자리 · 보유 5,000칩</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}><View style={{ flex: 1 }}><LegacyDrawerButton title="거절" /></View><View style={{ flex: 1 }}><LegacyDrawerButton title="승인" /></View></View>
      <Caption>승인·거절 버튼은 기존 공통 버튼 유지(이번 범위 아님)</Caption>
    </View>
    {heading('seat', '내 자리 · 칩')}
    {btn('rebuy', '칩 추가')}{btn('standUp', '자리에서 일어나기')}
    {heading('invite', '초대')}
    {btn('invite', '초대 링크 공유')}{btn('copy', '초대 코드 복사')}
    {heading('rank', '칩 증감 순위표')}
    <View style={{ gap: 4 }}>{[['1. 유나', '+9,400'], ['2. 민수', '+800'], ['3. 나', '−760']].map(([n, v]) => <View key={n} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={{ color: '#E2EDE5', fontSize: 13 }}>{n}</Text><Text style={{ color: gold.light, fontSize: 13, fontVariant: ['tabular-nums'] }}>{v}</Text></View>)}</View>
    {btn('leave', '방 나가기', { danger: true })}
  </View>;
}
function HistoryHeader({ design, avail }) {
  const next = design === 'new';
  return <View testID={`ic-history-${design}`} style={{ width: Math.min(360, avail), backgroundColor: 'rgba(9,12,11,0.94)', borderRadius: 14, borderWidth: 1, borderColor: 'rgba(185,146,74,0.35)', padding: 8, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
    {next ? <MetalIconButton legacyMetal icon="chevronLeft" label="이전 핸드" shape="round" size={36} onPress={noop} /> : <LegacyText style={{ color: '#F4F0E6', fontSize: 16 }}>‹</LegacyText>}
    <Text numberOfLines={1} style={{ flex: 1, textAlign: 'center', color: '#F4F0E6', fontSize: 14, fontWeight: '600' }}>핸드 #12 복기</Text>
    {next ? <MetalIconButton legacyMetal icon="chevronRight" label="다음 핸드" shape="round" size={36} disabled onPress={noop} /> : <LegacyText style={{ color: '#F4F0E6', fontSize: 16, opacity: 0.4 }}>›</LegacyText>}
    {next ? <MetalIconButton legacyMetal icon="close" label="히스토리 닫기" shape="round" size={36} onPress={noop} /> : <LegacyText style={{ color: '#B2C4B8', fontSize: 14 }}>✕</LegacyText>}
  </View>;
}

function Preview() {
  const { width, height } = useWindowDimensions(), responsive = responsiveLayout(width);
  const avail = Math.min(responsive.contentMax, width) - responsive.padding * 2 - 34; // card padding 16 + border 1 per side
  return <View style={{ backgroundColor: colors.background, minHeight: '100vh' }}>
    <View style={{ padding: responsive.padding, width: '100%', maxWidth: responsive.contentMax, alignSelf: 'center', gap: 20 }}>
      <Text accessibilityRole="header" style={[typography.display, { color: colors.goldLight }]}>기능성 아이콘 프리뷰</Text>
      <Caption>6-4-2 · FT-UI-012 · 게임 화면 미적용 · 기준 docs/design/references/icon-design-prototype.png</Caption>

      <Section id="ic-set" title={`아이콘 세트 ${FUNCTION_ICONS.length}종 (기본 상태)`}>
        <View style={[row, { gap: 14 }]}>{FUNCTION_ICONS.map(k => <MetalIconButton legacyMetal key={k} testID={`ic-set-${k}`} icon={k} label={ICON_LABELS[k]} caption={ICON_LABELS[k]} size={56} onPress={noop} style={{ width: 76 }} />)}</View>
        <Caption>이모티콘·착석·관전·방장 승인 아이콘은 세트에만 있습니다. 현재 게임에는 이 기능의 독립 버튼이 없어 새로 만들지 않았습니다(아래 '결정 필요' 참조).</Caption>
      </Section>

      <Section id="ic-compare" title="기존 / 신규 비교 (위치·메뉴 구조 그대로)">
        <View style={{ gap: 2 }}>{MAP.map(m => <View key={m.where} testID="ic-compare-row" style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' }}>
          <Text style={[typography.caption, { color: colors.text, width: width < 480 ? '100%' : 220 }]}>{m.where}</Text>
          <View testID="ic-legacy" style={{ minWidth: 120, alignItems: 'flex-start' }}>{m.legacy}</View>
          <Text style={{ color: colors.textSecondary }}>→</Text>
          <View testID="ic-new">{m.next}</View>
        </View>)}</View>
      </Section>

      <Section id="ic-states" title="상태 (채팅 아이콘 기준)">
        <View style={[row, { gap: 16 }]}>
          <StateCell name="기본"><MetalIconButton legacyMetal icon="chat" label="채팅" size={56} onPress={noop} /></StateCell>
          <StateCell name="활성(선택)"><MetalIconButton legacyMetal icon="chat" label="채팅" size={56} active onPress={noop} /></StateCell>
          <StateCell name="비활성"><MetalIconButton legacyMetal icon="chat" label="채팅" size={56} disabled onPress={noop} /></StateCell>
          <StateCell name="알림(미확인)"><MetalIconButton legacyMetal icon="chat" label="채팅 새 메시지 3개" size={56} badge onPress={noop} /></StateCell>
          <StateCell name="알림(건수)"><MetalIconButton legacyMetal icon="menu" label="메뉴 열기 · 승인 요청 12건" size={56} badge={12} onPress={noop} /></StateCell>
          <StateCell name="위험 동작"><MetalIconButton legacyMetal icon="leave" label="방 나가기" size={56} danger onPress={noop} /></StateCell>
          <StateCell name="누르는 순간"><PressedTile icon="chat" /></StateCell>
        </View>
        <View style={[row, { gap: 16 }]}>
          <StateCell name="원형 기본"><MetalIconButton legacyMetal icon="soundOn" label="소리" shape="round" size={40} onPress={noop} /></StateCell>
          <StateCell name="원형 활성"><MetalIconButton legacyMetal icon="soundOn" label="소리" shape="round" size={40} active onPress={noop} /></StateCell>
          <StateCell name="원형 비활성"><MetalIconButton legacyMetal icon="soundOff" label="소리 꺼짐" shape="round" size={40} disabled onPress={noop} /></StateCell>
          <StateCell name="원형 알림"><MetalIconButton legacyMetal icon="chat" label="채팅" shape="round" size={40} badge onPress={noop} /></StateCell>
          <StateCell name="원형 위험"><MetalIconButton legacyMetal icon="leave" label="나가기" shape="round" size={40} danger onPress={noop} /></StateCell>
        </View>
        <Caption>활성은 밝은 테두리와 정적 후광만 쓰고 움직이지 않습니다. 현재 턴 플레이어의 네온(호흡·회전)이 화면에서 가장 강한 신호로 남습니다.</Caption>
      </Section>

      <Section id="ic-sizes" title="아이콘 단독 버튼 (크기별 · 터치 영역 44px 이상)">
        <View style={[row, { gap: 10, alignItems: 'center' }]}>{[36, 40, 44, 48, 56, 64].map(s => <View key={s} style={{ alignItems: 'center', gap: 4 }}>
          <View style={{ borderWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(227,201,138,0.35)' }}><MetalIconButton legacyMetal testID={`ic-size-${s}`} icon="settings" label="설정" size={s} onPress={noop} /></View>
          <Caption>{s}px</Caption></View>)}</View>
        <Caption>점선은 실제 누르는 영역입니다. 그림이 44px보다 작아도 누르는 영역은 44px입니다.</Caption>
      </Section>

      <Section id="ic-labels" title="아이콘 + 텍스트 버튼">
        <View style={[row, { gap: 10, alignItems: 'center' }]}>
          <MetalLabelButton legacyMetal icon="chat" title="채팅" onPress={noop} />
          <MetalLabelButton legacyMetal icon="chat" title="채팅" active onPress={noop} />
          <MetalLabelButton legacyMetal icon="chat" title="채팅" disabled onPress={noop} />
          <MetalLabelButton legacyMetal icon="leave" title="방 나가기" danger onPress={noop} />
          <MetalLabelButton legacyMetal icon="approve" title="승인 요청" badge={2} onPress={noop} />
        </View>
        <View style={[row, { gap: 6, alignItems: 'center' }]}>
          <MetalLabelButton legacyMetal icon="rank" title="초대·기록" height={34} compact onPress={noop} />
          <MetalLabelButton legacyMetal icon="leave" title="나가기" height={34} compact danger onPress={noop} />
          <MetalLabelButton legacyMetal icon="unitSwap" title="BB" height={34} compact onPress={noop} />
          <Caption>헤더용 compact (그림 34px · 글자 13px · 누르는 영역 44px)</Caption>
        </View>
        <Caption>글자는 TM Inter + 한글 산세리프 SemiBold 14px, 아이보리 단색(#F2EBD9)입니다. 금속 그라데이션이나 강한 그림자는 넣지 않았습니다.</Caption>
      </Section>

      <Section id="ic-panels" title="좌우 슬라이드 패널">
        <View style={[row, { alignItems: 'flex-start', gap: 16 }]}>
          <View style={{ gap: 6 }}><Caption>좌측 메뉴 · 신규</Caption><Drawer design="new" width={width} avail={avail} /></View>
          <View style={{ gap: 6 }}><Caption>좌측 메뉴 · 기존</Caption><Drawer design="legacy" width={width} avail={avail} /></View>
          <View style={{ gap: 6 }}><Caption>우측 복기 패널 머리 · 신규 / 기존</Caption><HistoryHeader design="new" avail={avail} /><HistoryHeader design="legacy" avail={avail} /></View>
        </View>
      </Section>
      <Section id="ic-game-title" title="인게임 적용 모습 (신규 / 기존)">
        <Caption>실제 테이블 이미지와 stageLayout 좌석 계산, 확정 플레이어 패널을 그대로 씁니다. 현재 턴(유나)은 게임과 같은 강화 발광입니다(캡처 고정을 위해 정적 시안).</Caption>
      </Section>
    </View>
    <View style={{ gap: 16, marginBottom: 24 }}>
      <GameMock width={width} height={Math.max(568, height)} design="new" />
      <GameMock width={width} height={Math.max(568, height)} design="legacy" />
    </View>
  </View>;
}
createRoot(document.getElementById('root')).render(<Preview />);

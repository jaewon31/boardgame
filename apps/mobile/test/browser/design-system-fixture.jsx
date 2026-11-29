import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Text, View, useWindowDimensions } from 'react-native';
import { Button, IconButton, Panel, PlayerPanel, Badge, Dialog, TurnTimer, colors, typography, responsiveLayout, loadDesignFonts } from '../../src/design';

void loadDesignFonts();
const swatches = ['background', 'surface', 'table', 'gold', 'goldLight', 'goldDeep', 'borderGold', 'text', 'textSecondary', 'ink'];
const specimens = [['display', 'Table Mate'], ['title', '테이블 설정 · Table'], ['nickname', '재원 · Jaewon'], ['amount', '1,234,567'],
  ['action', 'FOLD  CALL  RAISE'], ['button', '방 만들기'], ['body', '친구와 함께 즐기는 홀덤 테이블'], ['caption', '보조 정보 · 12:30'], ['label', 'ALL-IN · SB · BB']];
import { ActionButton } from '../../src/components/ActionButton';

function Gallery() {
  const [selected, setSelected] = useState(false), [open, setOpen] = useState(false), [count, setCount] = useState(0);
  const { width } = useWindowDimensions(), responsive = responsiveLayout(width);
  const row = { flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' };
  return <View style={{ backgroundColor: colors.background, minHeight: '100vh', padding: responsive.padding }}>
    <View style={{ width: '100%', maxWidth: responsive.contentMax, alignSelf: 'center', gap: 24 }}>
      <Text testID="brand" accessibilityRole="header" style={[typography.display, { color: colors.goldLight }]}>Table Mate</Text>
      <Text style={[typography.label, { color: colors.textSecondary }]}>6-2-1 · COMPONENT REFERENCE · PLAY · LEARN · IMPROVE</Text>
      <View style={row}>{swatches.map(name => <View key={name} style={{ gap: 4 }}>
        <View style={{ backgroundColor: colors[name], height: 32, width: 72, borderRadius: 6, borderWidth: 1, borderColor: colors.border }} />
        <Text style={[typography.caption, { color: colors.textSecondary, fontSize: 10, lineHeight: 14 }]}>{name}</Text>
        <Text style={[typography.caption, { color: colors.textSecondary, fontSize: 10, lineHeight: 14 }]}>{colors[name]}</Text></View>)}</View>
      <Panel><View testID="type-specimens" style={{ gap: 10 }}>
        <Text style={[typography.title, { color: colors.text }]}>타이포그래피 / TYPE</Text>
        {specimens.map(([role, sample]) => <View key={role} style={{ flexDirection: 'row', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
          <Text style={[typography.label, { color: colors.textSecondary, width: 72 }]}>{role.toUpperCase()}</Text>
          <Text testID={`type-${role}`} style={[typography[role], { color: role === 'amount' || role === 'display' ? colors.goldLight : colors.text, flexShrink: 1 }]}>{sample}</Text>
        </View>)}
      </View></Panel>
      <Panel><View style={{ gap: 12 }}>
        <Text style={[typography.title, { color: colors.text }]}>액션 / ACTIONS</Text>
        <View testID="three-actions" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Button style={{ flex: 1, minWidth: 64, flexBasis: 64 }} title="FOLD" tone="fold" onPress={() => setCount(c => c + 1)} />
          <Button style={{ flex: 1, minWidth: 64, flexBasis: 64 }} title="CHECK" tone="call" onPress={() => setCount(c => c + 1)} />
          <Button style={{ flex: 1, minWidth: 64, flexBasis: 64 }} title="RAISE" tone="raise" onPress={() => setCount(c => c + 1)} />
        </View>
        <View style={row}><Button compact title="CALL" tone="call" /><Button compact title="BET" tone="raise" />
          <Button compact title="ALL-IN" tone="allIn" /><Button compact title="2x" tone="neutral" /><Button compact title="3x" tone="neutral" /><Button compact title="4x" tone="neutral" /></View>
        <View style={row}><Button title="폴드 예약" tone="fold" selected={selected} onPress={() => setSelected(s => !s)} />
          <Button title="비활성" disabled onPress={() => setCount(c => c + 1)} /><Button title="처리 중" busy onPress={() => setCount(c => c + 1)} /></View>
        <Text testID="count" style={[typography.caption, { color: colors.textSecondary }]}>입력 {count}</Text>
      </View></Panel>
      <View style={{ flexDirection: responsive.wide ? 'row' : 'column', gap: 16 }}>
        <View style={{ flex: 1, gap: 12 }}><PlayerPanel name="재원" chips="184,000" active status="내 차례"><TurnTimer remaining={15} total={30} active /></PlayerPanel>
          <PlayerPanel name="아주 긴 플레이어 닉네임 · Table Mate" chips="96,000" status="대기" /></View>
        <View style={{ flex: 1, gap: 12 }}><Panel><View style={{ gap: 12 }}>
          <Text style={[typography.title, { color: colors.text }]}>상태 / CONTROLS</Text>
          <View style={row}><Badge label="D" tone="gold" /><Badge label="SB" /><Badge label="BB" /><Badge label="ALL-IN" tone="allIn" /><Badge label="예약" selected /></View>
          <View style={row}><IconButton icon="menu" label="메뉴" /><IconButton icon="review" label="복기" /><IconButton icon="settings" label="설정" />
            <IconButton icon="minus" label="줄이기" /><IconButton icon="plus" label="늘리기" /></View>
          <ActionButton title="공통 모달 열기" onPress={() => setOpen(true)} />
          <ActionButton title="보조 버튼" secondary onPress={() => setCount(c => c + 1)} />
        </View></Panel></View>
      </View>
      <View testID="long-label"><Button title="긴 한국어 버튼 이름과 123,456,789 금액 표시" detail="큰 글꼴에서도 내용 높이 확장" /></View>
      <Dialog visible={open} title="공통 모달" onClose={() => setOpen(false)}>
        <View style={{ gap: 16 }}><Text style={[typography.body, { color: colors.text }]}>Table Mate · 패널과 버튼 스타일 확인</Text>
          <Button title="확인" onPress={() => setOpen(false)} /></View>
      </Dialog>
    </View>
  </View>;
}
createRoot(document.getElementById('root')).render(<Gallery />);

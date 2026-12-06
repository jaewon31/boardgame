// FT-UI-021 in-game edge states (test fixture, not an app route): the real GameScreen with synthetic room/hand
// state, so extreme cases render deterministically without a server — max bets (1,000,000), long nicknames,
// everyone betting at once, all-in with side pots, all-in runout, showdown, rabbit hunting and the review panel.
// URL: ?seats=2..10&scenario=bets|sidepot|runout|squeeze|showdown|rabbit|raise (squeeze = 6-5-6: my river squeeze sheet) (raise = 6-4-3 table-fixed checks: my turn, raisable;
// window.setMine('fold'|'call'|null) applies my action locally, as the server's next snapshot would)
// ?approvals=1 (6-4-4 menu / host approval checks): one pending seat request and one chip request for me (the host), rebuy and
// stand-up entries in the menu. A decision is recorded in window.actions and the request disappears 700 ms later (the server's
// next snapshot); window.holdRequests = true keeps it (the processing state stays on screen).
// 6-4-5 winner look (scenario=showdown): &win=single (default: one winner, trips) | split (the board plays, three winners share)
// | side (main pot: p2 straight to the queen with a 9; side pot: me, straight to the ace — different board cards); hand names come from the shared evaluator like the server's.
// window.setScenario(name) swaps the scene live (e.g. showdown → bets = the next hand is dealt; the winner look must go).
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GameScreen } from '../../src/screens/GameScreen';
import { useWebLayout } from '../../src/services/useWebLayout.web';
import { evaluate } from '../../../../packages/shared/src/handEvaluation';

const q = new URLSearchParams(location.search);
const seats = Math.max(2, Math.min(10, Number(q.get('seats') ?? 6)));
let scenario = q.get('scenario') ?? 'bets';
const noop = () => {};
const NAMES = ['나', '아주긴닉네임플레이어', 'VeryLongNickname_01', '민수', '지훈', '서연', '하은', '도운', '유나', '태오'];
const HOLE = [['14s', '13d'], ['12h', '12c'], ['9s', '9h'], ['7d', '7c'], ['14c', '3h'], ['11s', '10s'], ['6h', '5h'], ['3c', '3d'], ['13s', '4c'], ['10d', '9d']];
const ids = Array.from({ length: seats }, (_, i) => i ? `p${i}` : 'me');
const now = Date.now();

/** Per-scenario player state: [roundBet, totalBet, stack, allIn, folded, revealed]. */
let mine = null;
const done = new Set();
window.actions = [];
function playerRows() {
  const pick = (list, i) => list[i % list.length];
  if (scenario === 'raise') // Flop, seat 1 bet 400, seat 2 folded, my stack 26,400 (my bet after a local fold/call).
    return ids.map((_, i) => i === 0 ? [mine === 'call' ? 400 : 0, mine === 'call' ? 400 : 0, mine === 'call' ? 26_000 : 26_400, false, mine === 'fold'] : i === 1 ? [400, 400, 39_600, false, false] : i === 2 ? [0, 0, 9_000, false, true] : [0, 0, 20_000 + i * 300, false, false]);
  if (scenario === 'bets') // Everyone still in the hand has a bet in front of them; seat 1 shoves the maximum stack.
    return ids.map((_, i) => i === 1 ? [1_000_000, 1_000_000, 0, true, false] : [pick([600, 0, 2400, 12500, 600, 98765, 25, 3000, 600, 150], i), 0, pick([999_400, 0, 997_600, 987_500, 999_400, 901_235, 999_975, 997_000, 999_400, 999_850], i), false, false]);
  if (scenario === 'sidepot') // Three different all-in amounts plus callers → main pot and side pots.
    return ids.map((_, i) => i === 0 ? [45_000, 45_000, 955_000, false, false] : i === 1 ? [45_000, 45_000, 0, true, false] : i === 2 ? [2_400, 2_400, 0, true, false] : i === 3 ? [300, 300, 0, true, false]
      : i % 2 ? [45_000, 45_000, 12_000, false, false] : [0, 0, 8_000, false, true]);
  if (scenario === 'runout' || scenario === 'squeeze') return ids.map((_, i) => i < 3 ? [0, [52_000, 52_000, 9_800][i], 0, true, false, true] : [0, 0, 7_000, false, true]);
  // showdown / rabbit: settled hand.
  return ids.map((_, i) => scenario === 'rabbit' ? (i === 0 ? [0, 400, 2_400, false, false] : [0, 200, 1_800, false, true])
    : i < 3 ? [0, [120_000, 120_000, 40_000][i], [0, 280_000, 0][i], false, false, true] : [0, 0, 5_000, false, true]);
}
function build(actorOverride) {
  const rows = playerRows();
  const players = ids.map((id, i) => {
    const [roundBet, totalBet, stack, allIn, folded, revealed = false] = rows[i];
    const visible = id === 'me' || revealed;
    return { id, nickname: NAMES[i], stack, roundBet, totalBet: totalBet || roundBet, folded, allIn, cards: visible ? HOLE[i] : null, revealed };
  });
  const winMode = q.get('win') ?? 'single';
  const board = { raise: ['2c', '8h', '11d'], bets: ['13h', '9c', '2d', '5s'], sidepot: ['13h', '9c', '2d'], runout: ['13h', '9c', '2d', '12d'],
    showdown: winMode === 'split' ? ['6c', '7s', '8d', '9c', '10h'] : winMode === 'side' ? ['10h', '11d', '4c', '12d', '8s'] : ['13h', '9c', '2d', '12d', '8s'], rabbit: ['13h', '9c', '2d'] }[scenario === 'squeeze' ? 'runout' : scenario];
  const street = { raise: 'flop', bets: 'turn', sidepot: 'flop', runout: 'turn', showdown: 'complete', rabbit: 'complete' }[scenario === 'squeeze' ? 'runout' : scenario];
  const live = players.filter(p => !p.folded).map(p => p.id);
  const total = players.reduce((a, p) => a + p.totalBet, 0) + (scenario === 'bets' ? 4_000 : 0);
  const pots = scenario === 'sidepot' ? [{ amount: 300 * live.length, eligibleIds: live }, { amount: 2_100 * (live.length - 1), eligibleIds: live.filter(id => id !== 'p3') }, { amount: total - 300 * live.length - 2_100 * (live.length - 1), eligibleIds: live.filter(id => id !== 'p3' && id !== 'p2') }]
    : scenario === 'runout' || scenario === 'squeeze' || scenario === 'showdown' ? [{ amount: 120_000, eligibleIds: live }, { amount: Math.max(0, total - 120_000), eligibleIds: live.slice(0, 2) }] : [{ amount: total, eligibleIds: live }];
  const settled = street === 'complete';
  // Showdown winners per pot: single = p1 takes both pots; split = me, p1, p2 share both (the board plays); side = p2 wins the main pot (an
  // all-in short stack in this variant), me the side pot.
  const potWinners = winMode === 'split' ? [['me', 'p1', 'p2'], ['me', 'p1']] : winMode === 'side' ? [['p2'], ['me']] : [['p1'], ['p1']];
  const nameOf = id => evaluate([...players.find(p => p.id === id).cards, ...board]).name;
  const showdownPay = () => { const paid = {}; pots.forEach((p, i) => potWinners[i].forEach(id => { paid[id] = (paid[id] ?? 0) + Math.floor(p.amount / potWinners[i].length); }));
    return Object.entries(paid).map(([playerId, amount]) => ({ playerId, amount, handName: nameOf(playerId) })); };
  const payouts = scenario === 'showdown' ? showdownPay() : scenario === 'rabbit' ? [{ playerId: 'me', amount: total, handName: '폴드 승리' }] : [];
  const actorId = actorOverride !== undefined ? actorOverride : scenario === 'raise' ? (mine ? ids[Math.min(3, seats - 1)] : 'me') : scenario === 'bets' ? 'me' : scenario === 'sidepot' ? (ids[4] && !players[4].folded ? ids[4] : null) : null;
  const hand = {
    id: `h-${scenario}`, number: 12, revision: 1, street, board, players, pot: total,
    smallBlind: 100, bigBlind: 200, dealerId: ids[seats - 1], smallBlindId: 'me', bigBlindId: ids[1],
    actorId, deadline: actorId ? now + 600_000 : null, serverNow: now, turnDurationMs: 30_000,
    legal: actorId !== 'me' ? null : scenario === 'raise' ? { canCheck: false, callAmount: 400, canRaise: true, minRaiseTo: 800, maxRaiseTo: 26_400, canAllIn: true }
      : { canCheck: false, callAmount: 999_400, canRaise: false, minRaiseTo: 0, maxRaiseTo: 0, canAllIn: true },
    canReveal: false, lastEvent: '', allInShowdown: scenario === 'runout' || scenario === 'squeeze' || scenario === 'showdown',
    runout: scenario === 'squeeze' ? { phase: 'squeezing', nextStreet: 'river', deadline: now + 600_000, playerId: 'me', card: '8s' } : scenario === 'runout' ? { phase: 'dealing', nextStreet: 'river', deadline: now + 600_000, playerId: null, card: null } : null,
    payouts, refunds: [], pots: settled ? pots.map((p, i) => ({ amount: p.amount, winnerIds: scenario === 'showdown' ? potWinners[i] : [payouts[0]?.playerId ?? 'me'] })) : [],
    potDisplay: { phase: settled ? 'complete' : scenario === 'runout' || scenario === 'squeeze' ? 'runout' : 'betting', total, pending: players.reduce((a, p) => a + p.roundBet, 0),
      pots: pots.map((p, i) => ({ ...p, winnerIds: settled ? scenario === 'showdown' ? potWinners[i] : [payouts[0]?.playerId ?? 'me'] : [], settlementIndexes: settled ? [i] : [] })), refunds: [] },
  };
  // A previous settled hand for the review panel (showdown with side pot, shown cards).
  const reviewHand = { ...hand, id: 'h-prev', number: 11, street: 'complete', legal: null, actorId: null, runout: null, board: ['13h', '9c', '2d', '12d', '8s'],
    players: players.slice(0, Math.min(3, seats)).map((p, i) => ({ ...p, roundBet: 0, folded: false, allIn: i > 0, revealed: true, cards: HOLE[i] })),
    payouts: [{ playerId: ids[1], amount: 8_400, handName: '트리플' }], pots: [{ amount: 8_400, winnerIds: [ids[1]] }] };
  const review = { hand: reviewHand, events: [{ street: 'preflop', text: `${NAMES[1]}: 올인 4,200`, board: [], pot: 4_200 }, { street: 'river', text: '쇼다운', board: reviewHand.board, pot: 8_400 }], netChips: { me: -4_200, [ids[1]]: 4_200 } };
  const room = { code: 'ABCD2345', game: 'holdem', hostId: 'me', maxPlayers: seats, seatCount: seats, chatSession: 'chat-1',
    settings: { startingChips: 100_000, smallBlind: 100, bigBlind: 200, turnSeconds: 30 },
    players: players.map((p, i) => ({ id: p.id, nickname: p.nickname, connected: true, seat: i, stack: p.stack })),
    handSeats: Object.fromEntries(ids.map((id, i) => [id, i])), holdem: hand, handReviews: [review], nextHandAt: null, fundedPlayers: seats };
  if (q.get('approvals') === '1') {
    room.players = [...room.players.map(p => ({ ...p, standingUp: false })), { id: 'w1', nickname: '관전친구', connected: true, seat: null, stack: 100_000 }];
    room.maxPlayers = 10; room.maxMembers = 20;
    room.seatRequests = done.has('s1') ? [] : [{ id: 's1', playerId: 'w1', nickname: '관전친구', seat: seats < 10 ? seats : 9, kind: 'sit', stack: 100_000, requestedAt: now }];
    room.rebuyRequests = done.has('r1') ? [] : [{ id: 'r1', playerId: ids[1], nickname: NAMES[1], amount: 50_000, stack: 12_000, pendingChips: 0, expectedStack: 62_000, requestedAt: now }];
  }
  return room;
}

function Fixture() {
  window.renders = (window.renders ?? 0) + 1;
  useWebLayout();
  // FT-UI-022 turn checks: window.setActor(id) moves the clock live (no reload), like a server update.
  const [actor, setActor] = useState(q.has('actor') ? q.get('actor') : undefined);
  window.setActor = setActor;
  const [, setMineState] = useState(null);
  const [, setDone] = useState(0);
  const resolve = kind => (id, approve) => { window.actions.push([kind, id, approve]);
    if (!window.holdRequests) setTimeout(() => { done.add(id); setDone(n => n + 1); }, 700); };
  window.setMine = v => { mine = v; setMineState(v); };
  window.setScenario = v => { scenario = v; setMineState({ scenario: v }); };
  const room = build(actor);
  // 6-5-6: off-turn reservations echo locally (stands in for the server's preAction snapshot).
  const [pre, setPre] = useState(null);
  if (pre) room.preAction = { handId: room.holdem.id, action: pre };
  // 6-4-2: ?chat=1 adds a chat with one message from another player (chat button + unread badge on the table).
  const [chat, setChat] = useState(q.get('chat') === '1' ? { session: 'chat-1', loading: false, hasMore: false, messages: [] } : null);
  window.addChat = text => setChat(c => c && { ...c, messages: [...c.messages, { seq: c.messages.length + 1, senderId: 'p1', nickname: 'B', text, at: Date.now() }] });
  const social = { chat, reactions: [], rabbit: scenario === 'rabbit' && q.get('rabbit') !== '0' ? { handId: room.holdem.id, cards: ['12d', '8s'] } : null,
    sendChat: () => true, loadOlderChat: noop, react: () => true, reactionReady: () => true, rabbitHunt: noop, showCard: noop };
  return <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: innerWidth, height: innerHeight }, insets: { top: 0, bottom: 0, left: 0, right: 0 } }}>
    <GameScreen room={room} playerId="me" connected audio={{ loaded: true, level: .5, muted: false, gameEnabled: true, gains: {}, setPreviewMode: noop, setMuted: v => window.actions.push(['muted', v]), setGameEnabled: v => window.actions.push(['game', v]), setLevel: noop }} social={social}
      error={null} onPreAction={setPre} onAct={noop} onLeave={noop} onReveal={noop} onRevealRiver={noop} onReset={noop} onRequestSeat={noop} onCancelSeat={noop} onResolveSeat={resolve('seat')}
      {...(q.get('approvals') === '1' ? { onResolveRebuy: resolve('rebuy'), onRequestRebuy: noop, onCancelRebuy: noop, onStandUp: noop } : {})} />
  </SafeAreaProvider>;
}
createRoot(document.getElementById('root')).render(<Fixture />);

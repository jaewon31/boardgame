// 7-5 PLAY-04 independent reference (no product code): direct 7-card ranking + exact enumeration + own pot split.
// ---------- independent 7-card ranking (category << 20 | kickers) ----------
const RANKS = '23456789TJQKA';
const parse = c => ({ r: Number(c.slice(0, -1)) - 2, s: 'shdc'.indexOf(c.slice(-1)) }); // r 0..12 (2..A)
function straightTop(mask) { // mask of ranks (bit r); returns top rank index or -1; wheel = 3 (5-high)
  for (let top = 12; top >= 4; top--) { const need = 0b11111 << (top - 4); if ((mask & need) === need) return top; }
  return (mask & 0b1000000001111) === 0b1000000001111 ? 3 : -1;
}
export function rank7(cards) {
  const count = new Array(13).fill(0), suitMask = [0, 0, 0, 0], suitN = [0, 0, 0, 0];
  let all = 0;
  for (const c of cards) { const { r, s } = parse(c); count[r]++; suitMask[s] |= 1 << r; suitN[s]++; all |= 1 << r; }
  const enc = (cat, ...k) => k.reduce((v, x) => v * 16 + x, cat) * Math.pow(16, 5 - k.length);
  const flushSuit = suitN.findIndex(n => n >= 5);
  if (flushSuit >= 0) { const sf = straightTop(suitMask[flushSuit]); if (sf >= 0) return enc(8, sf); }
  const by = n => { const out = []; for (let r = 12; r >= 0; r--) if (count[r] === n) out.push(r); return out; };
  const quads = by(4), trips = by(3), pairs = by(2), singles = by(1);
  const high = (exclude, n) => { const out = []; for (let r = 12; r >= 0 && out.length < n; r--) if (count[r] && !exclude.includes(r)) out.push(r); return out; };
  if (quads.length) return enc(7, quads[0], ...high([quads[0]], 1));
  if (trips.length && (trips.length > 1 || pairs.length)) { const t = trips[0]; const p = Math.max(trips[1] ?? -1, pairs[0] ?? -1); return enc(6, t, p); }
  if (flushSuit >= 0) { const ks = []; for (let r = 12; r >= 0 && ks.length < 5; r--) if (suitMask[flushSuit] & (1 << r)) ks.push(r); return enc(5, ...ks); }
  const st = straightTop(all); if (st >= 0) return enc(4, st);
  if (trips.length) return enc(3, trips[0], ...high([trips[0]], 2));
  if (pairs.length >= 2) return enc(2, pairs[0], pairs[1], ...high([pairs[0], pairs[1]], 1));
  if (pairs.length === 1) return enc(1, pairs[0], ...high([pairs[0]], 3));
  return enc(0, ...singles.slice(0, 5));
}
// ---------- independent exact equity ----------
export const DECK = [...'shdc'].flatMap(s => Array.from({ length: 13 }, (_, i) => `${i + 2}${s}`));
export function exact(input) {
  const known = new Set([...input.board, ...input.players.flatMap(p => p.cards), ...input.knownExtra]);
  const rest = DECK.filter(c => !known.has(c)), need = 5 - input.board.length;
  const acc = Object.fromEntries(input.players.map(p => [p.id, input.pots.map(() => ({ win: 0, tie: 0, share: 0 }))]));
  let boards = 0; const pick = [];
  const visit = start => {
    if (pick.length === need) {
      boards++;
      const board = [...input.board, ...pick], score = Object.fromEntries(input.players.map(p => [p.id, rank7([...p.cards, ...board])]));
      input.pots.forEach((pot, i) => {
        const best = Math.max(...pot.eligibleIds.map(id => score[id])), top = pot.eligibleIds.filter(id => score[id] === best);
        for (const id of top) { const a = acc[id][i]; if (top.length === 1) a.win++; else a.tie++; a.share += 1 / top.length; }
      });
      return;
    }
    for (let i = start; i < rest.length; i++) { pick.push(rest[i]); visit(i + 1); pick.pop(); }
  };
  visit(0);
  const total = input.pots.reduce((s, p) => s + p.amount, 0);
  return { boards, players: input.players.map(p => {
    const pots = acc[p.id].map(a => ({ win: a.win / boards, tie: a.tie / boards, share: a.share / boards }));
    return { id: p.id, pots, equity: input.pots.reduce((s, pot, i) => s + pot.amount * pots[i].share, 0) / total };
  }) };
}

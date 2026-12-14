// Timeline + metrics from review-8-2 samples. Usage: node analyze-8-2.cjs <t3> [user] [--timeline]
const fs = require('fs'), path = require('path');
const dir = path.join(path.resolve(__dirname, '../../../../..'), '.qa-web/ux-review-8-2', process.argv[2]);
const S = JSON.parse(fs.readFileSync(path.join(dir, 'samples.json'), 'utf8'));
const only = process.argv[3] && !process.argv[3].startsWith('--') ? process.argv[3] : null;
const showTimeline = process.argv.includes('--timeline');
const f1 = x => x == null ? null : +x.toFixed(0);
const SOUND = {
  bet: ['chips-bet', 'chips-raise', 'chips', 'bet-user', 'raise-user', 'allin-user', 'check-user'],
  collect: ['pot-collect', 'collect'], award: ['win', 'chips', 'pot-collect'], refund: ['chips', 'collect'],
  'allin-splash': ['allin-user'], board: ['card-reveal', 'card', 'turn', 'deal', 'card-deal'],
};
const out = {};
for (const u of Object.keys(S.data)) {
  if (only && u !== only) continue;
  const d = S.data[u]; if (!d.motion.length && !d.plays.length) continue;
  const ev = [];
  for (const m of d.motion) ev.push({ t: m.begin, what: `${m.kind}${m.player ? ':' + (S.idOf[m.player] ?? '?') : ''}`, end: m.lastVisible, first: m.firstVisible, m });
  for (const b of d.board) ev.push({ t: b.t, what: `board=${b.faces}` });
  for (const p of d.plays) ev.push({ t: p.t, what: `♪${p.name}` });
  for (const [h, t] of Object.entries(d.complete)) ev.push({ t, what: `COMPLETE ${h.slice(0, 4)}` });
  for (const [h, t] of Object.entries(d.winner)) ev.push({ t, what: `WINNER ${h.slice(0, 4)}` });
  ev.sort((a, b) => a.t - b.t);
  if (showTimeline) { let last = 0; for (const e of ev) { const gap = e.t - last; if (gap > 1500) console.log('   ...', f1(gap), 'ms'); last = e.t; console.log(u, String(f1(e.t)).padStart(7), e.what.padEnd(22), e.end ? `→${f1(e.end - e.t)}ms (first ${f1(e.first - e.t)})` : ''); } }
  // Sound ↔ motion offsets: nearest candidate sound within ±250 ms of the motion's start (one per motion batch start).
  const sync = {};
  const near = (t, names) => { let best = null; for (const p of d.plays) if (names.includes(p.name) && Math.abs(p.t - t) <= 250 && (!best || Math.abs(p.t - t) < Math.abs(best.t - t))) best = p; return best; };
  const starts = new Map();
  for (const m of d.motion) { const k = m.kind === 'panel-flash-allIn' || m.kind === 'panel-flash-rebuy' ? null : m.kind; if (!k) continue; const key = k + '@' + Math.round(m.begin / 30); if (!starts.has(key)) starts.set(key, { k, t: m.begin }); }
  for (const { k, t } of starts.values()) { const s = near(t, SOUND[k] ?? []); (sync[k] ??= []).push(s ? +(s.t - t).toFixed(0) + ':' + s.name : 'none'); }
  for (let i = 1; i < d.board.length; i++) if (d.board[i].faces > d.board[i - 1].faces) { const s = near(d.board[i].t, SOUND.board); (sync.board ??= []).push(s ? +(s.t - d.board[i].t).toFixed(0) + ':' + s.name : 'none'); }
  // Frame smoothness of chip flights: longest frame gap while visible, moved distance per frame.
  const chips = d.motion.filter(m => m.series && ['bet', 'collect', 'award', 'refund'].includes(m.kind));
  const gaps = chips.map(m => { let g = 0; for (let i = 1; i < m.series.length; i++) g = Math.max(g, m.series[i][0] - m.series[i - 1][0]); return g; });
  const frames = chips.map(m => m.series.length);
  // Concurrency: most chip flights visible in one frame.
  const pts = []; for (const m of chips) { pts.push([m.firstVisible, 1]); pts.push([m.lastVisible + 0.01, -1]); } pts.sort((a, b) => a[0] - b[0]); let c = 0, peak = 0; for (const [, v] of pts) { c += v; peak = Math.max(peak, c); }
  out[u] = { sync, chipFlights: chips.length, framesPerFlight: frames.length ? [Math.min(...frames), Math.max(...frames)] : null, worstFrameGap: gaps.length ? f1(Math.max(...gaps)) : null, peakConcurrentChips: peak };
}
console.log(JSON.stringify(out, null, 1));

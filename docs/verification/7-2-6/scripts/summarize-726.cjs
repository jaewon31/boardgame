// LOCAL MEASUREMENT ONLY (7-2-6). Summarizes the raw results listed in a runs file (run-726.cjs) into markdown tables.
//   node docs/verification/7-2-6/scripts/summarize-726.cjs <runs.json> > docs/verification/7-2-6/results/SUMMARY.md
// Paths inside runs.json are relative to the repository root. Values: per version, the mean of its samples and,
// in brackets, the individual samples (A1, A2 for before; B1, B2 for after). A change is given as a percentage only
// when the before value is not 0; when the before and after sample ranges overlap the cell says "겹침" (no claim).
'use strict';
const fs = require('node:fs'), path = require('node:path');
const repo = path.resolve(__dirname, '../../../..');
const runs = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const load = p => JSON.parse(fs.readFileSync(path.join(repo, p), 'utf8'));
const mean = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN;
const median = xs => { const s = [...xs].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN; };
const pct = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : NaN; };
const f = (x, d = 1) => x === undefined || x === null || Number.isNaN(x) ? '–' : Number(x).toFixed(d);
const out = [];
const V = ['before', 'after'];

// cell: before mean [samples] → after mean [samples] (change)
function cell(b, a, d = 1, opts = {}) {
  const mb = mean(b), ma = mean(a);
  if (!b.length && !a.length) return '–';
  let ch = '';
  if (b.length && a.length) {
    const overlap = Math.max(...b) >= Math.min(...a) && Math.max(...a) >= Math.min(...b);
    if (mb === 0 && ma === 0) ch = '';
    else if (mb === 0) ch = ' (기존 0)';
    else if (overlap && !opts.noOverlap) ch = ' (겹침)';
    else ch = ` (${ma >= mb ? '+' : ''}${(100 * (ma - mb) / mb).toFixed(0)}%)`;
  }
  const s = xs => xs.length > 1 ? ` [${xs.map(x => f(x, d)).join(', ')}]` : '';
  return `${f(mb, d)}${s(b)} → ${f(ma, d)}${s(a)}${ch}`;
}

// ---------------------------------------------------------------- client
const clientRuns = { before: [], after: [] }, throttleRuns = { before: [], after: [] };
for (const r of runs) {
  if (r.kind !== 'client' && r.kind !== 'throttle') continue;
  for (const p of r.saved) for (const x of load(p).runs) (r.kind === 'client' ? clientRuns : throttleRuns)[r.version].push({ ...x, slot: r.slot });
}
const pm = (x, v) => 60 * (v ?? 0) / x.seconds;
const CM = {
  'App 루트(Screens)/분': x => pm(x, x.renders.Screens),
  'GameScreen/분': x => pm(x, x.renders.GameScreen),
  'Seat/분': x => pm(x, x.renders.Seat),
  'React commit/분': x => pm(x, x.commits),
  'GameScreen/수락 액션': x => x.acceptedActions ? (x.renders.GameScreen ?? 0) / x.acceptedActions : NaN,
  'commit/수락 액션': x => x.acceptedActions ? x.commits / x.acceptedActions : NaN,
  'CPU proxy %': x => x.cpuPercent,
  'Script ms/분': x => pm(x, x.scriptMs),
  'heap MB(GC 후)': x => x.heapAfterMB,
  '16ms tick/분': x => pm(x, x.intervalTicks?.[16]),
  '250ms tick/분': x => pm(x, x.intervalTicks?.[250]),
  'timeout 설정/분': x => pm(x, x.timeoutsSet),
  'rAF/분': x => pm(x, x.rafCalls),
  '오디오 요소 생성': x => x.audio?.created,
  '오디오 요청': x => x.audioServed?.requests,
  '오디오 KB': x => x.audioServed ? x.audioServed.bytes / 1024 : NaN,
  '효과음 play()': x => x.audio?.plays,
  'playing 도달': x => x.audio?.playing,
  '로드 전 재생': x => x.audio?.playedUnloaded,
  'console 호출/분': x => x.logs ? pm(x, x.logs.calls) : NaN,
  'console KB/분': x => x.logs ? pm(x, x.logs.chars) / 1024 : NaN,
  '수락 액션/분': x => x.acceptedActions === undefined ? NaN : pm(x, x.acceptedActions),
  '완료 핸드(표본)': x => x.completedHands,
  'A 액션 지연 중앙값 ms': x => x.actionLatencyMs?.length ? median(x.actionLatencyMs) : NaN,
  'A 액션 지연 p95 ms': x => x.actionLatencyMs?.length ? pct(x.actionLatencyMs, 0.95) : NaN,
  '화면 전환 ms': x => x.navigationLatencyMs,
  'pageerror': x => x.pageErrors?.length ?? 0,
};
const DEC = { 'CPU proxy %': 2, 'heap MB(GC 후)': 2, 'GameScreen/수락 액션': 2, 'commit/수락 액션': 2, 'console KB/분': 2, '오디오 요소 생성': 0, '오디오 요청': 0, '오디오 KB': 0, pageerror: 0, '효과음 play()': 0, 'playing 도달': 0, '로드 전 재생': 0, '완료 핸드(표본)': 0 };
const SCENE_LABEL = { login: '최초 로그인(닉네임 설정)', home: '홈', lobby: '대기실(방장)', 'game6-static': '6인 정적 게임', 'game6-active': '6인 진행 게임', 'game10-active': '10인 진행 게임' };
function sceneTable(title, before, after, scenes, throttle) {
  out.push(`### ${title}`, '');
  const head = ['지표', ...scenes.map(s => SCENE_LABEL[s] ?? s)];
  out.push('| ' + head.join(' | ') + ' |', '|' + '---|'.repeat(head.length));
  for (const [k, fn] of Object.entries(CM)) {
    const cells = scenes.map(s => {
      const pick = v => (v === 'before' ? before : after).filter(x => x.scenario === s && (x.throttle ?? 1) === throttle).map(fn).filter(x => x !== undefined && !Number.isNaN(x));
      return cell(pick('before'), pick('after'), DEC[k] ?? 1);
    });
    if (cells.every(c => c === '–')) continue;
    out.push(`| ${k} | ${cells.join(' | ')} |`);
  }
  const timers = scenes.map(s => V.map(v => [...new Set((v === 'before' ? before : after).filter(x => x.scenario === s && (x.throttle ?? 1) === throttle).map(x => `${x.timersAtEnd.intervals.join('/') || '-'}·${x.timersAtEnd.timeouts}·${x.timersAtEnd.framesPending}`))].join(' ')).join(' → '));
  out.push(`| 표본 끝 interval(ms)·대기 timeout·rAF | ${timers.join(' | ')} |`, '');
}
out.push('# 7-2-6 Before(1ea3831) / After(c17f5e9) 직접 비교 — 원시 집계 요약', '',
  '자동 생성: `node docs/verification/7-2-6/scripts/summarize-726.cjs docs/verification/7-2-6/results/runs.json`. 값 = 버전별 표본 평균 [표본값]. 변화율은 before ≠ 0이고 두 버전 표본 범위가 겹치지 않을 때만 표시. "겹침" = 표본 범위가 겹쳐 차이를 주장하지 않음. "기존 0" = before가 0이라 비율 없음.', '');
out.push('## C. 클라이언트 (실제 App.tsx production 번들, 390×844, 장면마다 새 브라우저 컨텍스트·새 로컬 서버, 3초 안정 후 25초)', '');
sceneTable('C-1. 대표 장면 (CPU 제한 없음)', clientRuns.before, clientRuns.after, ['login', 'home', 'lobby', 'game6-static', 'game6-active', 'game10-active'], 1);
sceneTable('C-2. 6인 진행 게임 — CPU 4배 제한 (`Emulation.setCPUThrottlingRate`) 과 같은 실행의 제한 없음 표본', throttleRuns.before, throttleRuns.after, ['game6-active'], 4);
sceneTable('C-2b. (같은 throttle 실행 안의 제한 없음 표본, 오디오 계측만)', throttleRuns.before, throttleRuns.after, ['game6-active'], 1);
const firstPlays = V.map(v => clientRuns[v].filter(x => x.scenario.startsWith('game')).map(x => `${x.scenario}/${x.slot}:${x.audio?.firstPlay ? `${x.audio.firstPlay.src} ws→play ${f(x.audio.firstPlay.sinceWsMs)} play→playing ${f(x.audio.firstPlay.playingMs)}${x.audio.firstPlay.loaded ? '' : ' (로드 전)'}` : '없음'}`));
out.push('첫 효과음(장면/표본: 파일, 마지막 WebSocket 메시지→play(), play()→playing ms):', '', '- before: ' + firstPlays[0].join('; '), '- after: ' + firstPlays[1].join('; '), '');
const sounds = V.map(v => { const c = {}; for (const x of clientRuns[v].filter(x => x.scenario === 'game6-active')) for (const s of x.audio?.sounds ?? []) c[s] = (c[s] ?? 0) + 1; return c; });
out.push('6인 진행 효과음 종류별 play() 합계(2표본): ', '', '| 파일 | before | after |', '|---|---|---|',
  ...[...new Set([...Object.keys(sounds[0]), ...Object.keys(sounds[1])])].sort().map(s => `| ${s} | ${sounds[0][s] ?? 0} | ${sounds[1][s] ?? 0} |`), '');

// ---------------------------------------------------------------- server (7-2-4 harness, durable)
const srv = { before: [], after: [] };
for (const r of runs.filter(r => r.kind === 'server')) for (const p of r.saved) for (const x of load(p).runs) srv[r.version].push({ ...x, slot: r.slot });
const SM = {
  '수락 액션(서버)': x => x.progress.acceptedActsServer ?? (x.progress.actsSentByBots - x.progress.rejectedByServer), // mode=off: bot-sent minus server rejections
  '액션/초': x => x.progress.actsPerSec,
  '완료 핸드': x => x.progress.completedHandsSeen,
  '서버 거절': x => x.progress.rejectedByServer,
  '응답 p50 ms': x => x.clientLatencyMs.p50, '응답 p95 ms': x => x.clientLatencyMs.p95, '응답 p99 ms': x => x.clientLatencyMs.p99,
  'CPU %': x => x.server.cpuPercent, 'CPU ms/수락 액션': x => (x.server.cpuUserMs + x.server.cpuSystemMs) / (x.progress.acceptedActsServer ?? (x.progress.actsSentByBots - x.progress.rejectedByServer)),
  'ELU %': x => 100 * x.server.eventLoopUtilization,
  'loop 지연 p95 ms': x => x.server.loopDelayMs.p95, 'loop 지연 p99 ms': x => x.server.loopDelayMs.p99, 'loop 지연 max ms': x => x.server.loopDelayMs.max,
  'RSS MB(끝)': x => x.server.rssMB, 'RSS MB(최대)': x => x.server.rssMaxMB, 'heap MB(최대)': x => x.server.heapMaxMB,
  'checkpoint 저장/분': x => x.server.checkpoint?.savesPerMin, '저장/수락 액션': x => x.server.checkpoint ? x.server.checkpoint.saves / x.progress.acceptedActsServer : NaN,
  '저장 p50 ms': x => x.server.checkpoint?.totalMs.p50, '저장 p95 ms': x => x.server.checkpoint?.totalMs.p95, 'SQLite p50 ms': x => x.server.checkpoint?.sqliteMs.p50,
  'payload KB p50': x => x.server.checkpoint ? x.server.checkpoint.bytes.p50 / 1024 : NaN, '저장 실패': x => x.server.checkpoint?.saveFail,
  '전적 tx': x => x.server.stats?.tx,
  'stdout 줄(표본+준비 전체)': x => x.childStdoutLines, 'stdout 줄/수락 액션(근사)': x => x.childStdoutLines / x.progress.acceptedActsServer,
  'stderr 줄': x => x.childStderr?.length ?? 0, '치명 오류': x => x.server.fatal ? 1 : 0, '클라이언트 오류 수신': x => Object.values(x.clientErrors ?? {}).reduce((a, b) => a + b, 0),
};
const SDEC = { '수락 액션(서버)': 0, '완료 핸드': 0, '서버 거절': 0, 'CPU %': 2, 'CPU ms/수락 액션': 3, 'ELU %': 2, '저장/수락 액션': 3, '저장 실패': 0, '전적 tx': 0, 'stdout 줄(표본+준비 전체)': 0, 'stdout 줄/수락 액션(근사)': 3, 'stderr 줄': 0, '치명 오류': 0, '클라이언트 오류 수신': 0, 'SQLite p50 ms': 2, '저장 p50 ms': 2, '저장 p95 ms': 2 };
out.push('## S. 서버 — 7-2-4 도구(실제 SQLite `synchronous=FULL` + 전적 DB, WebSocket 봇, 가짜 인증, 계측 mode=timing), 장면당 워밍업 10핸드 후 40초', '');
const sScenes = ['s1x6', 's5x6'];
out.push('| 지표 | 1방 × 6인 진행 (s1x6) | 5방 × 6인 진행 (s5x6) |', '|---|---|---|');
for (const [k, fn] of Object.entries(SM)) {
  const cells = sScenes.map(s => cell(srv.before.filter(x => x.scene === s).map(fn).filter(x => x !== undefined && !Number.isNaN(x)), srv.after.filter(x => x.scene === s).map(fn).filter(x => x !== undefined && !Number.isNaN(x)), SDEC[k] ?? 1));
  out.push(`| ${k} | ${cells.join(' | ')} |`);
}
out.push('', '- stdout 줄은 7-2-4 도구가 세는 자식 프로세스 전체 출력(워밍업 포함, 바이트 미측정). 정상 로그의 양·바이트·액션당 비교는 아래 L표(7-2-3 도구)를 기준으로 한다.', '');
const off = { before: [], after: [] };
for (const r of runs.filter(r => r.kind === 'serveroff')) for (const p of r.saved) for (const x of load(p).runs) off[r.version].push({ ...x, slot: r.slot });
if (off.before.length || off.after.length) {
  out.push('### S-off. 같은 장면, 7-2-4 도구 계측 끔(`--mode off`: JSON.stringify·ws·HoldemHand·store 래퍼 없음), ABBA 후속 측정', '', '| 지표 | 1방 × 6인 진행 (s1x6) | 5방 × 6인 진행 (s5x6) |', '|---|---|---|');
  for (const k of ['수락 액션(서버)', '완료 핸드', '서버 거절', '응답 p50 ms', '응답 p95 ms', '응답 p99 ms', 'CPU %', 'CPU ms/수락 액션', 'ELU %', 'loop 지연 p95 ms', 'loop 지연 p99 ms', 'loop 지연 max ms', 'RSS MB(최대)', 'heap MB(최대)', 'stdout 줄(표본+준비 전체)', '치명 오류', '클라이언트 오류 수신']) {
    const fn = SM[k];
    out.push(`| ${k} | ${sScenes.map(s => cell(off.before.filter(x => x.scene === s).map(fn).filter(x => !Number.isNaN(x)), off.after.filter(x => x.scene === s).map(fn).filter(x => !Number.isNaN(x)), SDEC[k] ?? 1)).join(' | ')} |`);
  }
  out.push('');
}

// ---------------------------------------------------------------- server logs (7-2-3 harness, in-memory)
const lg = runs.find(r => r.kind === 'serverlogs');
if (lg) {
  const rs = lg.saved.flatMap(p => load(p).runs);
  out.push('## L. 서버 로그 — 7-2-3 도구(운영과 같은 stdout pipe·sink, 메모리 로비, ABBA 한 실행 안), 40초', '');
  const LM = { '줄/분': x => x.perMinute.lines, 'KB/분': x => x.perMinute.bytes / 1024, '줄/수락 액션': x => x.perAction?.lines ?? x.log.lines / x.acceptedActions, '줄/완료 핸드': x => x.perHand?.lines ?? x.log.lines / x.completedHands,
    '수락 액션': x => x.acceptedActions, '완료 핸드': x => x.completedHands, 'CPU %': x => x.cpuPercent, 'ELU %': x => 100 * x.eventLoopUtilization, 'loop p99 ms': x => x.loopP99Ms, 'loop max ms': x => x.loopMaxMs, 'RSS MB': x => x.rssMB };
  const LDEC = { 'KB/분': 2, '줄/수락 액션': 3, '줄/완료 핸드': 2, '수락 액션': 0, '완료 핸드': 0, 'CPU %': 2, 'ELU %': 2 };
  const ls = [...new Set(rs.map(x => x.scene))];
  out.push('| 지표 | ' + ls.join(' | ') + ' |', '|' + '---|'.repeat(ls.length + 1));
  for (const [k, fn] of Object.entries(LM)) out.push(`| ${k} | ${ls.map(s => cell(rs.filter(x => x.scene === s && x.version === 'before').map(fn), rs.filter(x => x.scene === s && x.version === 'after').map(fn), LDEC[k] ?? 1)).join(' | ')} |`);
  out.push('', '남은 이벤트(after, 표본 합계): ' + ls.map(s => `${s}: ` + Object.entries(rs.filter(x => x.scene === s && x.version === 'after').reduce((o, x) => { for (const [e, v] of Object.entries(x.log.byEvent)) o[e] = (o[e] ?? 0) + (typeof v === 'number' ? v : v.n ?? v.lines ?? 0); return o; }, {})).map(([e, n]) => `${e} ${n}`).join(', ')).join(' / '), '');
}

// ---------------------------------------------------------------- regression / lifecycle (after; before lifecycle for reference)
const reg = runs.find(r => r.name === 'reg-scenes-after');
if (reg) {
  out.push('## R. 상호 회귀 장면 (after, 1회 × 20초)', '', '| 장면 | GameScreen/분 | CPU % | 오디오 생성/잔존 | 요청·KB | play()/playing/로드 전 | console 호출(표본) | 수락 액션 | 완료 핸드 | A 액션 수 | pageerror |', '|---|---|---|---|---|---|---|---|---|---|---|');
  for (const p of reg.saved) for (const x of load(p).runs) out.push(`| ${x.scenario} | ${f(pm(x, x.renders.GameScreen), 0)} | ${f(x.cpuPercent, 2)} | ${x.audio.created}/${x.audio.live} | ${x.audioServed.requests}·${f(x.audioServed.bytes / 1024, 0)} | ${x.audio.plays}/${x.audio.playing}/${x.audio.playedUnloaded} | ${x.logs.calls}${x.logs.calls ? ' (' + Object.entries(x.logs.byEvent).map(([e, v]) => `${e} ${v.n}`).join(', ') + ')' : ''} | ${x.acceptedActions} | ${x.completedHands} | ${x.actionLatencyMs?.length ?? '–'} | ${x.pageErrors.length}${x.pageErrors.length ? ' ' + JSON.stringify(x.pageErrors.slice(0, 2)) : ''} |`);
  out.push('');
}
for (const v of V) {
  const life = runs.find(r => r.name === `life-${v}`); if (!life?.saved.length) continue;
  const L = load(life.saved[0]).lifecycle, n = L.navigation, t = x => x ? `${(x.intervals ?? []).join('/') || '-'} · to ${x.timeouts} · rAF ${x.framesPending}${x.audioLive !== undefined ? ` · 오디오 생성 ${x.audioCreated}/잔존 ${x.audioLive}` : ''}${x.audioServedSoFar ? ` · 누적 요청 ${x.audioServedSoFar.requests}(${f(x.audioServedSoFar.bytes / 1024, 0)}KB, 304 ${x.audioServedSoFar.notModified})` : ''}` : '–';
  out.push(`## R-${v}. 수명 주기 (\`--audio --lifecycle\`, ${v})`, '', '| 단계 | interval(ms) · 대기 timeout · rAF · 오디오 |', '|---|---|',
    `| 홈 시작 | ${t(n.homeAtStart)} |`, `| 친구 왕복 10회 후 | ${t(n['friends x10'])} |`,
    `| 방 생성·나가기 5회: 방 안(1회차) / 후 | ${t(n['room create/leave x5']?.inRoom?.[0])} / ${t(n['room create/leave x5']?.after)} |`,
    `| 6인 게임 입장·나가기 5회: 게임 중(1·5회차) / 홈 복귀 후 | ${t(n['game join/leave x5 (6 players)']?.inGame?.[0])} ; ${t(n['game join/leave x5 (6 players)']?.inGame?.[4])} / ${t(n['game join/leave x5 (6 players)']?.after)} |`,
    `| 게임 음소거 토글 10회 후 게임 / 홈 복귀 | ${t(n['game mute on/off x5']?.inGameAfter)} / ${t(n['game mute on/off x5']?.after)} |`,
    `| 힙 MB(GC 후, 시작→끝) | ${n.heapMB?.join(' → ')} |`, `| 단계 오류 | ${Object.entries(n).filter(([, x]) => x?.error).map(([k, x]) => k + ': ' + x.error).join('; ') || '없음'} · pageerror ${n.pageErrors?.length ?? '–'} |`,
    `| 백그라운드 10초(6인 내 차례): 렌더 Screens·GameScreen / 250ms tick / script ms | ${f(L.background.rendersWhileHidden?.Screens ?? 0, 0)}·${f(L.background.rendersWhileHidden?.GameScreen ?? 0, 0)} / ${L.background.intervalTicksWhileHidden?.[250] ?? 0} / ${L.background.scriptMsWhileHidden} |`,
    `| 복귀 표시(기대 ${L.background.expectedAfter}초) | 즉시 ${L.background.shownOnReturn?.immediately} · ${L.background.shownOnReturn?.settledAfterMs}ms 뒤 ${L.background.shownOnReturn?.settled} |`,
    `| 백그라운드 5회 전환 후 효과음 play() / root unmount 후 | ${L.background.playsAfterCycles ?? '–'} / ${t(load(life.saved[0]).lifecycle.unmount ?? L.unmount)} |`, '');
}
const outage = runs.find(r => r.name === 'outage-after');
if (outage?.saved.length) {
  const O = load(outage.saved[0]).outageLifecycle;
  out.push('## R-outage. 연결 장애·복구 수명 주기 (`--logs --outage-lifecycle`, after)', '', '| 디버그 | 단계 | 초 | 새 소켓 | 로그 줄 | 새 원인 | 요약(outcome·attempts·suppressed) | 결과 |', '|---|---|---|---|---|---|---|---|');
  for (const r of O) for (const [k, p] of Object.entries(r.phases)) out.push(`| ${r.debug ? '켬' : '끔'} | ${k} | ${p.seconds} | ${p.socketsCreated} | ${p.lines} | ${p.newCauses.length} | ${p.summaries.map(s => `${s.outcome}·${s.attempts}·${s.suppressed}`).join(' ') || '–'} | ${['cancelButton', 'recheckButton', 'roomCreated', 'recovered'].filter(x => x in p).map(x => `${x}=${p[x]}`).join(' ') || '–'} |`);
  out.push('', `timers before/after: ${O.map(r => `${r.debug ? 'debug' : 'default'} ${JSON.stringify(r.timersBefore)} → ${JSON.stringify(r.timersAfter)} · pageerror ${r.pageErrors.length}`).join(' / ')}`, '');
}
out.push('## 실행 목록', '', '| 단계 | 버전 | 표본 | exit | 초 | 결과 파일 |', '|---|---|---|---|---|---|', ...runs.map(r => `| ${r.name} | ${r.version ?? '두 버전'} | ${r.slot ?? '–'} | ${r.exit} | ${r.seconds} | ${r.saved.map(s => path.basename(s)).join(', ')} |`), '');
console.log(out.join('\n'));

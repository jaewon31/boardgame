// Markdown tables from docs/verification/7-2-5/results/*.json (measure-settlement.cjs). Values: mean over samples (min~max).
'use strict';
const fs = require('node:fs');
const files = process.argv.slice(2);
const docs = files.map(f => JSON.parse(fs.readFileSync(f, 'utf8')));
const allRuns = docs.filter(d => d.kind === 'scenes').flatMap(d => d.runs);
const runs = allRuns.filter(r => r.assertions.ok), excluded = allRuns.filter(r => !r.assertions.ok);
const bigint = docs.find(d => d.kind === 'bigint');
const by = {}; for (const r of runs) (by[r.scene] ??= []).push(r);
const f = (v, d = 2) => v === undefined || v === null || Number.isNaN(v) ? '-' : Number(v).toFixed(d);
const rng = (rs, get, d = 2) => { const v = rs.map(get).filter(x => x !== undefined && x !== null && !Number.isNaN(x)); if (!v.length) return '-'; const m = v.reduce((a, b) => a + b, 0) / v.length, lo = Math.min(...v), hi = Math.max(...v); return v.length > 1 && f(lo, d) !== f(hi, d) ? `${f(m, d)} (${f(lo, d)}~${f(hi, d)})` : f(m, d); };
const meta = docs[0];
const out = [`환경: Node ${meta.node} · ${meta.platform} · ${meta.cpu} × ${meta.cpus} · RAM ${meta.ramGB}GB. 값 = 표본 평균(표본이 둘 이상이면 괄호에 최소~최대). 시간 단위 ms.`, ''];
const settleKeys = rs => [...new Set(rs.flatMap(r => Object.keys(r.server.ops)))];
const opsOf = (r, k) => r.server.ops[k];

if (excluded.length) out.push('**제외한 실행(단언 실패, 집계에 쓰지 않음):** ' + excluded.map(r => `${r.scene} 표본 ${r.sample}(정산 ${r.assertions.settlementsMeasured}, 수락 액션 ${r.assertions.actsAccepted}, 오류 ${JSON.stringify(r.clientErrors)})`).join(', '), '');
out.push('## A. 장면 진행·자원', '', '| 장면 | 표본 | 측정 s | 수락 액션 | 완료 핸드 | 정산(측정) | 거절 | 클라이언트 일반 액션 p50 / p95 / max | 클라이언트 정산 액션 p50 / p95 / max (n) | CPU % | loop p99 / max | RSS max MB | heapUsed max MB | GC n / ms | 단언 |', '|' + '---|'.repeat(15));
for (const [s, rs] of Object.entries(by)) {
  out.push(`| ${s} | ${rs.length} | ${rng(rs, r => r.seconds, 0)} | ${rng(rs, r => r.assertions.actsAccepted, 0)} | ${rng(rs, r => r.progress.completedHands, 0)} | ${rng(rs, r => r.assertions.settlementsMeasured, 0)} | ${rng(rs, r => r.progress.rejectedByServer, 0)} | ${rng(rs, r => r.clientLatencyMs.normal.p50)} / ${rng(rs, r => r.clientLatencyMs.normal.p95)} / ${rng(rs, r => r.clientLatencyMs.normal.max, 1)} | ${rng(rs, r => r.clientLatencyMs.settle.p50)} / ${rng(rs, r => r.clientLatencyMs.settle.p95)} / ${rng(rs, r => r.clientLatencyMs.settle.max, 1)} (${rng(rs, r => r.clientLatencyMs.settle.n, 0)}) | ${rng(rs, r => r.server.cpuPercent, 1)} | ${rng(rs, r => r.server.loopDelayMs.p99, 1)} / ${rng(rs, r => r.server.loopDelayMs.max, 1)} | ${rng(rs, r => r.server.rssMaxMB, 0)} | ${rng(rs, r => r.server.heapUsedMaxMB, 0)} | ${rng(rs, r => r.server.gc.n, 0)} / ${rng(rs, r => r.server.gc.ms, 1)} | ${rs.every(r => r.assertions.ok) ? 'PASS' : 'FAIL'} |`);
}

const SEG = [['gameState', 'gameState(전)'], ['atomicSnapshotAndChecks', 'atomic 스냅샷·검사'], ['gameTransition', '상태 전이'], ['settlementCompute', '정산 계산(finish)'], ['reviewSave', '복기 저장'], ['syncBeforeSave', '반영·감사·예약'],
  ['save1', '1차 저장'], ['resultBuild', '결과 구성'], ['dailyResults', '└ 오늘 결과(BigInt)'], ['statsTx', '전적 tx'], ['commitAssign', '확정 대입'], ['save2', '2차 저장'], ['broadcast', '브로드캐스트'], ['total', '합계']];
const segVal = (o, k, stat) => k === 'save1' || k === 'save2' ? ['build', 'stringify', 'sqlite'].reduce((s, p) => s + (o.segments[k + ':' + p]?.[stat] ?? 0), 0) : o.segments[k]?.[stat];
out.push('', '## B. 작업 1건의 구간 분해 (서버, 배타 구간 평균 ms — 중첩 시간 이중 합산 없음)', '', '구간 정의: gameState = 변경 전 방 checkpoint clone + 직렬화. atomic = 핸드 스냅샷 clone + chipTotal 2회 + 금액 검사(실행 본문 제외). 상태 전이 = 실행 본문 − 정산 계산. 정산 계산 = `finish` 전체(팟·사이드 팟·평가·분할·불변식). 결과 구성 = 1차 저장 끝 → 전적 tx 시작(참가자별 viewFor + 오늘 결과). 저장 = 생성+직렬화+SQLite. 브로드캐스트 = 전송 시작 → 마지막 송신 호출. 합계 = 작업 시작(gameState) → 마지막 송신. 저장 1회 분해는 표 C.', '',
  '| 장면 | 작업 | n | ' + SEG.map(s => s[1]).join(' | ') + ' |', '|' + '---|'.repeat(SEG.length + 3));
for (const [s, rs] of Object.entries(by)) for (const k of settleKeys(rs).sort()) {
  const have = rs.filter(r => opsOf(r, k)); if (!have.length) continue;
  out.push(`| ${s} | ${k} | ${rng(have, r => opsOf(r, k).n, 0)} | ` + SEG.map(([sk]) => rng(have, r => segVal(opsOf(r, k), sk, 'mean'), 3)).join(' | ') + ' |');
}
out.push('', '### B-2. 정산 작업의 구간 비율 (평균 기준, 합계 대비 %)', '', 'FT-BUG-027(2026-12-08 6b1c80a)이 추가한 구간 = 변경 전 gameState, atomic 스냅샷·검사, 결과 구성(사본·BigInt 누적), 확정 대입, 2차 저장. 전적 tx(2026-10-21 도입)와 1차 저장·정산 계산·브로드캐스트는 그 전부터 있던 처리다(FT-BUG-027은 전적 tx의 위치와 멱등 비교, 정산 불변식을 바꿨다).', '', '| 장면 | 작업 | 합계 평균 / p95 / max | FT-BUG-027 추가 구간 합 | 그중 2차 저장 | 그중 gameState+atomic | 그중 결과 구성 | 전적 tx(기존) | 1차 저장(기존) | 정산 계산 | 브로드캐스트 | 나머지 |', '|' + '---|'.repeat(12));
for (const [s, rs] of Object.entries(by)) for (const k of settleKeys(rs).filter(k => k.includes(':settle')).sort()) {
  const have = rs.filter(r => opsOf(r, k)); if (!have.length) continue;
  const pct = (get) => rng(have, r => { const o = opsOf(r, k), t = segVal(o, 'total', 'mean'); return 100 * get(o) / t; }, 1);
  const m = (o, x) => segVal(o, x, 'mean') ?? 0;
  const add = o => m(o, 'gameState') + m(o, 'atomicSnapshotAndChecks') + m(o, 'save2') + m(o, 'resultBuild') + m(o, 'commitAssign');
  out.push(`| ${s} | ${k} | ${rng(have, r => segVal(opsOf(r, k), 'total', 'mean'))} / ${rng(have, r => segVal(opsOf(r, k), 'total', 'p95'))} / ${rng(have, r => segVal(opsOf(r, k), 'total', 'max'), 1)} | ${pct(add)} | ${pct(o => m(o, 'save2'))} | ${pct(o => m(o, 'gameState') + m(o, 'atomicSnapshotAndChecks'))} | ${pct(o => m(o, 'resultBuild'))} | ${pct(o => m(o, 'statsTx'))} | ${pct(o => m(o, 'save1'))} | ${pct(o => m(o, 'settlementCompute'))} | ${pct(o => m(o, 'broadcast'))} | ${pct(o => m(o, 'total') - add(o) - m(o, 'statsTx') - m(o, 'settlementCompute') - m(o, 'save1') - m(o, 'broadcast'))} |`);
}

out.push('', '## C. 저장·전적·직렬화 (작업과 무관하게 전체)', '', '| 장면 | 저장 n | 저장 합계 p50 / p95 / max | 생성 p50 | stringify p50 | SQLite p50 / p95 / max | 전적 tx p50 / p95 / max (n) | gameState bytes p50 (일반 액션) | JSON.parse n (주로 수신 프레임) |', '|' + '---|'.repeat(10));
for (const [s, rs] of Object.entries(by)) {
  const act = r => opsOf(r, 'act') ?? opsOf(r, 'runout_step');
  out.push(`| ${s} | ${rng(rs, r => r.server.saves.n, 0)} | ${rng(rs, r => r.server.saves.totalMs.p50)} / ${rng(rs, r => r.server.saves.totalMs.p95)} / ${rng(rs, r => r.server.saves.totalMs.max, 1)} | ${rng(rs, r => r.server.saves.buildMs.p50, 3)} | ${rng(rs, r => r.server.saves.stringifyMs.p50, 3)} | ${rng(rs, r => r.server.saves.sqliteMs.p50)} / ${rng(rs, r => r.server.saves.sqliteMs.p95)} / ${rng(rs, r => r.server.saves.sqliteMs.max, 1)} | ${rng(rs, r => r.server.statsTxMs.p50)} / ${rng(rs, r => r.server.statsTxMs.p95)} / ${rng(rs, r => r.server.statsTxMs.max, 1)} (${rng(rs, r => r.server.statsTxMs.n, 0)}) | ${rng(rs, r => act(r)?.gameStateBytes.p50, 0)} | ${rng(rs, r => r.server.jsonParse.n, 0)} |`);
}

out.push('', '## D. 상태 복제 횟수·크기', '', '크기는 v8.serialize 길이(structuredClone과 같은 직렬화) 표본(8회 중 1회). 작업당 횟수는 해당 작업 trace 안에서 센 값. checkpoint_for_gameState는 trace가 열리기 직전(변경 전 gameState 구성)에 실행돼 작업당 열에 0으로 보이지만 구조상 진행 핸드가 있는 작업마다 1회다(총 n ≈ 작업 수).', '',
  '| 장면 | 복제 종류 | 총 n | 초당 | 1회 평균 ms | 크기 p50 / max (B) | 일반 액션당 | 정산 작업당 |', '|' + '---|'.repeat(8));
for (const [s, rs] of Object.entries(by)) {
  const kinds = [...new Set(rs.flatMap(r => Object.keys(r.server.clones)))].sort();
  const settleK = r => Object.keys(r.server.ops).find(k => k.includes(':settle'));
  for (const c of kinds) out.push(`| ${s} | ${c} | ${rng(rs, r => r.server.clones[c]?.n, 0)} | ${rng(rs, r => r.server.clones[c]?.perSec, 1)} | ${rng(rs, r => r.server.clones[c]?.msMean, 3)} | ${rng(rs, r => r.server.clones[c]?.bytesSampled?.p50, 0)} / ${rng(rs, r => r.server.clones[c]?.bytesSampled?.max, 0)} | ${rng(rs, r => (opsOf(r, 'act') ?? opsOf(r, 'runout_step'))?.clonesPerOp[c] ?? 0, 2)} | ${rng(rs, r => settleK(r) ? opsOf(r, settleK(r)).clonesPerOp[c] ?? 0 : undefined, 2)} |`);
}
out.push('', '| 장면 | chipTotal n · 1회 평균 ms | viewFor 위치별 n · 1회 평균 ms |', '|---|---|---|');
for (const [s, rs] of Object.entries(by)) out.push(`| ${s} | ${rng(rs, r => r.server.chipTotal.n, 0)} · ${rng(rs, r => r.server.chipTotal.msMean, 4)} | ${[...new Set(rs.flatMap(r => Object.keys(r.server.viewFor)))].map(k => `${k} ${rng(rs, r => r.server.viewFor[k]?.n, 0)} · ${rng(rs, r => r.server.viewFor[k]?.msMean, 4)}`).join(', ')} |`);

out.push('', '## E. 정산 형태 (실제로 정산했는지 확인)', '', '| 장면 | 작업 | 정산 n | 핸드당 팟 수 평균 / max | 사이드 팟 있는 핸드 | 분할 팟 있는 핸드 | 환불 수 | 올인 참가자 평균 | 최대 stack | 최대 팟 합계 | 오늘 결과 행(BigInt)/정산 | chipTotal/작업 |', '|' + '---|'.repeat(12));
for (const [s, rs] of Object.entries(by)) for (const k of settleKeys(rs).filter(k => k.includes(':settle')).sort()) {
  const have = rs.filter(r => opsOf(r, k)?.settle); if (!have.length) continue; const z = r => opsOf(r, k).settle;
  out.push(`| ${s} | ${k} | ${rng(have, r => z(r).n, 0)} | ${rng(have, r => z(r).potsPerHand.mean)} / ${rng(have, r => z(r).potsPerHand.max, 0)} | ${rng(have, r => z(r).handsWithSidePots, 0)} | ${rng(have, r => z(r).handsWithSplitPot, 0)} | ${rng(have, r => z(r).refunds, 0)} | ${rng(have, r => z(r).allInPlayers.mean, 1)} | ${have.map(r => z(r).maxStack.toExponential(2)).join(' / ')} | ${have.map(r => z(r).potTotalMax.toExponential(2)).join(' / ')} | ${rng(have, r => opsOf(r, k).dailyRowsPerOp, 1)} | ${rng(have, r => opsOf(r, k).chipTotalPerOp, 1)} |`);
}

out.push('', '## F. 여러 방 정산 집중과 대기', '', '서버 창 = act 프레임을 읽은 뒤 → 요청자에게 상태 송신. 다른 방의 동기 작업 중에는 프레임을 읽지 않으므로 그 대기는 서버 창 밖에 있다: **대기 ≈ 클라이언트 e2e − 서버 창**(루프백·봇 처리 포함). "직전 500 ms 안 다른 방 정산 수"는 각 정산 작업 시작 전 0.5초 안에 시작한 다른 방 정산 작업 수(같은 이벤트 루프에서 차례로 실행됨, 병렬 아님).', '',
  '| 장면 | 종류 | 클라이언트 e2e 평균 / p95 | 서버 창 평균 / p95 | 대기(차이) 평균 / p95 | 직전 500 ms 안 다른 방 정산 수 평균 / max · 분포 |', '|' + '---|'.repeat(6));
for (const [s, rs] of Object.entries(by)) for (const kind of ['normal', 'settle']) {
  const have = rs.filter(r => r.server.wait[kind].serverWindow.n && r.clientLatencyMs[kind].n); if (!have.length) continue;
  out.push(`| ${s} | ${kind === 'normal' ? '일반 액션' : '정산 액션'} | ${rng(have, r => r.clientLatencyMs[kind].mean)} / ${rng(have, r => r.clientLatencyMs[kind].p95)} | ${rng(have, r => r.server.wait[kind].serverWindow.mean)} / ${rng(have, r => r.server.wait[kind].serverWindow.p95)} | ${rng(have, r => r.clientLatencyMs[kind].mean - r.server.wait[kind].serverWindow.mean)} / ${rng(have, r => r.clientLatencyMs[kind].p95 - r.server.wait[kind].serverWindow.p95)} | ${kind === 'settle' ? `${rng(have, r => r.server.concentration.otherRoomSettlesWithin500msBefore.mean)} / ${rng(have, r => r.server.concentration.otherRoomSettlesWithin500msBefore.max, 0)} · ${have.map(r => JSON.stringify(r.server.concentration.histogram)).join(' ')}` : '-'} |`);
}

out.push('', '## G. 보관 복기 수별 gameState(변경 전 방 1개 clone + 직렬화) — 워밍업 포함 전체', '', '| 장면 | 복기 0 | 1 | 3 | 5 | 8 | 10 (KB · ms 평균) |', '|---|---|---|---|---|---|---|');
for (const [s, rs] of Object.entries(by)) out.push(`| ${s} | ` + [0, 1, 3, 5, 8, 10].map(n => { const v = rs.map(r => r.server.gameStateByReviews[n]).filter(Boolean); return v.length ? `${f(v.reduce((a, b) => a + b.bytesMean, 0) / v.length / 1024, 1)} · ${f(v.reduce((a, b) => a + b.msMean, 0) / v.length, 3)}` : '-'; }).join(' | ') + ' |');

if (bigint) {
  out.push('', '## H. BigInt 마이크로벤치마크 (게임 경로 아님, 규모 참고용)', '', bigint.note, '', '| 경우 | 반복 | 행당 µs | 결과 형식 |', '|---|---|---|---|');
  for (const r of bigint.rows) out.push(`| ${r.case} | ${r.iterations} | ${r.usPerRow} | ${r.wire} |`);
}
out.push('', '## I. 파일', '', ...files.map(x => '- ' + x.replace(/\\/g, '/').replace(/^.*docs\/verification\/7-2-5\//, '')));
console.log(out.join('\n'));

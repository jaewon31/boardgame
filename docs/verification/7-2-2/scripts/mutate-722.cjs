// 7-2-2 fault injection (first round + R722-01~03): apply one defect at a time to the real source, run the new and existing audio tests, restore.
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const root = process.argv[2], out = process.argv[3];
const hook = path.join(root, 'apps/mobile/src/hooks/useGameAudio.ts');
const sched = path.join(root, 'apps/mobile/src/services/audioScheduler.ts');
const pool = path.join(root, 'apps/mobile/src/services/audioPlayers.ts');
const M = [
  // 7-2-2 (first round), patterns updated to the R722 code.
  ["no-prepare-on-room-entry", hook, "    if (!needed || !sounding) return;\n    pool.prepare(FIRST_SOUNDS);\n    return () => pool.stopPreparing();", "    return;"],
  ["duplicate-creation", pool, "const existing = this.players.get(sound);", "const existing = undefined as P | undefined;"],
  ["no-release-on-account-change (logout leak)", hook, "    scheduler.cancel();\n    pool.release();\n    request.current = 0;\n  }, [pool, scheduler, accountId]);", "    scheduler.cancel();\n    request.current = 0;\n  }, [pool, scheduler, accountId]);"],
  ["release-on-leave (re-download every entry)", hook, "    if (!needed || !sounding) return;\n", "    if (!needed) pool.release();\n    if (!needed || !sounding) return;\n"],
  ["first-cue-lost-while-loading (tick ignores waiting cues)", sched, "get busy() { return this.queue.length > 0 || this.running.size > 0; }", "get busy() { return this.running.size > 0; }"],
  ["scheduler-never-restarts", sched, "if (this.timer && this.ticker === null && this.busy) this.ticker", "if (this.timer && this.ticker === null && this.busy && !this.started) this.started = true, this.ticker"],
  ["scheduler-never-stops", sched, "    if (this.ticker === null || this.busy) return;", "    return;"],
  ["release-on-mute (churn)", hook, "    if (!needed || !sounding) return;\n", "    if (!needed || !sounding) { pool.release(); return; }\n"],
  // R722-01 failure isolation and bounded retry.
  ["R722-01 pool rethrows creation failure (review defect)", pool, "      if (attempts === 1) this.report(() => this.options.failed?.(sound, error));\n      return undefined;", "      if (attempts === 1) this.report(() => this.options.failed?.(sound, error));\n      throw error;"],
  ["R722-01 scheduler does not contain a throwing port", sched, "    try { return this.port.player(sound); } catch { return undefined; }", "    return this.port.player(sound);"],
  ["R722-01 no back-off (retry on every 16 ms tick)", pool, "    if (failure && this.clock() < failure.retryAt) return undefined;", ""],
  ["R722-01 warning logged on every retry", pool, "if (attempts === 1) this.report(", "if (attempts >= 1) this.report("],
  ["R722-01 failures survive release (next account held back)", pool, "    this.failures.clear();\n", ""],
  ["R722-01 failed player stored as a normal object", pool, "      return undefined;\n    }\n    this.players.set(sound, player);", "      this.players.set(sound, { release() {} } as unknown as P);\n      return undefined;\n    }\n    this.players.set(sound, player);"],
  // R722-02/03 entry-request preparation, staging.
  ["R722-02 entry request does not prepare", hook, "    pool.prepare(0);\n  }, [pool]);", "  }, [pool]);"],
  ["R722-02 mute does not stop a request-started preparation", hook, "    if (value) { scheduler.setEnabled(false); pool.stopPreparing(); }", "    if (value) { scheduler.setEnabled(false); }"],
  ["R722-02 leaving does not stop the staged preparation", hook, "    return () => pool.stopPreparing();\n  }, [pool, needed, sounding]);", "  }, [pool, needed, sounding]);"],
  ["R722-03 all 16 created synchronously on room entry", hook, "    pool.prepare(FIRST_SOUNDS);", "    pool.prepare();"],
  ["R722-03 first-hand sounds not first (historical order)", pool, "export const GAME_SOUNDS: readonly GameSound[] = ['deal', 'myTurn', 'check', 'call', 'bet', 'raise', 'fold', 'allIn', 'warning',\n  'flopReveal', 'turnReveal', 'riverReveal', 'cardShow', 'potCollect', 'victory', 'shuffle'];", "export const GAME_SOUNDS: readonly GameSound[] = ['deal', 'check', 'call', 'bet', 'raise', 'fold', 'flopReveal', 'turnReveal', 'riverReveal',\n  'potCollect', 'victory', 'myTurn', 'warning', 'shuffle', 'allIn', 'cardShow'];"],
  // R722-R2-01 entry request lifetime.
  ["R722-R2-01 request end not linked to the preparation (Codex finding)", hook, "    if (entering || !request.current) return;", "    return;"],
  ["R722-R2-01 joined room does not take the preparation over", hook, "    if (needed) { request.current = 0; return; }\n", ""],
  ["R722-R2-01 request does not re-render (refused request keeps creating)", hook, "    setRequests(serial.current);\n", ""],
  ["R722-R2-01 cancel releases already created players", hook, "    request.current = 0;\n    pool.stopPreparing();\n  }, [pool, needed, entering, requests]);", "    request.current = 0;\n    pool.release();\n  }, [pool, needed, entering, requests]);"],
];
const results = [];
for (const [name, file, from, to] of M) {
  const original = fs.readFileSync(file, 'utf8');
  if (original.split(from).length !== 2) { results.push({ name, error: 'pattern not found' }); continue; }
  try {
    fs.writeFileSync(file, original.replace(from, () => to));
    const r = spawnSync(process.execPath, ['--test', 'test/audio-init.test.cjs', 'test/audio-hook.test.cjs', 'test/render-clock.test.cjs'], { cwd: path.join(root, 'apps/mobile'), encoding: 'utf8' });
    const text = r.stdout + r.stderr;
    const failed = [...text.matchAll(/^✖ (.+?) \(\d/gm)].map(m => m[1]).filter((v, i, a) => a.indexOf(v) === i && v !== 'failing tests:');
    const summary = Object.fromEntries([...text.matchAll(/^ℹ (tests|pass|fail) (\d+)/gm)].map(m => [m[1], +m[2]]));
    results.push({ name, ...summary, detected: summary.fail > 0, failed });
  } finally { fs.writeFileSync(file, original); }
}
fs.writeFileSync(out, JSON.stringify(results, null, 2));
for (const r of results) console.log(`${r.detected ? 'DETECTED' : 'MISSED  '} ${r.name}: fail ${r.fail}/${r.tests}${r.error ? ' ' + r.error : ''}\n    ${(r.failed || []).join('\n    ')}`);

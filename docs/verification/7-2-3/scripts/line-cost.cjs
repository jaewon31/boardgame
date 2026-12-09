// 7-2-3: cost of one server diagnostic line as the lobby writes it (logRecord + JSON.stringify + console.info to a
// piped stdout), in a child process whose stdout the parent drains. Run from the repository root.
const { fork } = require('node:child_process');
if (process.argv[2] === 'child') {
  (async () => {
    const { logRecord } = await import('@boardgame/shared');
    const n = 100000, detail = { serverId: '6f1c2d3e-0000-4000-8000-000000000001', connectionId: '6f1c2d3e-0000-4000-8000-000000000002', accountRef: '0123456789abcdef', sessionRef: 'fedcba9876543210' };
    const run = emit => { const c0 = process.cpuUsage(), t0 = performance.now(); for (let i = 0; i < n; i++) emit(i); return { wallUs: (performance.now() - t0) * 1000 / n, cpuUs: (() => { const c = process.cpuUsage(c0); return (c.user + c.system) / n; })() }; };
    const debugLog = false;
    const enabled = run(i => console.info(JSON.stringify(logRecord({ event: 'ws_request_started', ...detail, command: 'ping', receiveSequence: i, queueDepth: 1, queueWaitMs: 0, pingId: i }, 'debug'))));
    const disabled = run(i => { if (debugLog) console.info(JSON.stringify(logRecord({ event: 'ws_request_started', ...detail, command: 'ping', receiveSequence: i }, 'debug'))); });
    process.send({ enabled, disabled, n });
  })();
} else {
  const p = fork(__filename, ['child'], { stdio: ['ignore', 'pipe', 'inherit', 'ipc'] });
  let bytes = 0; p.stdout.on('data', d => { bytes += d.length; });
  p.on('message', m => { console.log(JSON.stringify({ ...m, stdoutBytes: bytes, platform: `${process.platform} ${process.version}` })); p.kill(); });
}

// FT-BUG-033 R2 fault injection. Run ONLY against an isolated copy of the repository (argument: its root).
// Each mutation is applied to the copy, the R2 tests (plus Codex's R2 independent test, if given) run, and the file is
// restored from memory. The working tree is never touched.
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const root = process.argv[2], codex = process.argv[3];
if (!root || path.resolve(root).toLowerCase().includes(`${path.sep}desktop${path.sep}boardgame`)) throw new Error('give an isolated copy');
const mutations = [
  { name: 'server: takeover record deleted when the member is removed', file: 'apps/server/src/lobby.ts',
    from: '    room.players = room.players.filter(p => p !== member);\n',
    to: '    room.players = room.players.filter(p => p !== member);\n    if (member.accountId) loginChanges.delete(member.accountId); // MUTATION\n' },
  { name: 'client: recovery episode reset when the refresh finishes (before the server confirms)', file: 'apps/mobile/src/services/RoomClient.ts',
    from: "      this.reauth = 'rejoining';", to: "      this.endReauth(); // MUTATION" },
];
const tests = ['test/auth-handover-lifetime.test.ts', 'test/auth-client-episode.test.ts', 'test/auth-takeover-race.test.ts', 'test/auth-client-retry.test.ts'];
const results = [];
for (const m of mutations) {
  const file = path.join(root, m.file), original = fs.readFileSync(file, 'utf8');
  const crlf = original.includes('\r\n'), from = crlf ? m.from.replace(/\n/g, '\r\n') : m.from, to = crlf ? m.to.replace(/\n/g, '\r\n') : m.to;
  if (original.split(from).length !== 2) throw new Error('anchor not unique: ' + m.name);
  fs.writeFileSync(file, original.replace(from, to));
  try {
    const args = ['--test', '--test-timeout=20000', '--test-force-exit', ...tests, ...(codex ? [codex] : [])];
    const run = spawnSync(process.execPath, args, { cwd: path.join(root, 'apps/server'), encoding: 'utf8', timeout: 600000 });
    const out = run.stdout + run.stderr;
    const failed = [...out.matchAll(/^✖ (.+?) \(\d/gm)].map(x => x[1]).filter((v, i, a) => a.indexOf(v) === i);
    const pass = +(out.match(/^ℹ pass (\d+)/m)?.[1] ?? NaN), fail = +(out.match(/^ℹ fail (\d+)/m)?.[1] ?? NaN);
    results.push({ mutation: m.name, pass, fail, detected: fail > 0, failed });
  } finally { fs.writeFileSync(file, original); }
}
console.log(JSON.stringify(results, null, 2));

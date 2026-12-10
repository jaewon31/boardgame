// LOCAL MEASUREMENT ONLY (7-2-6). Builds isolated source copies of two commits under .qa-web/v726/<name>
// (git archive of apps + packages) so each version runs its OWN product code and its OWN @boardgame/shared:
//   <copy>/node_modules/@boardgame/shared  -> <copy>/packages/shared        (junction; not the repository's)
//   <copy>/node_modules/<every other root entry> -> <repo>/node_modules/<entry>  (same installed packages)
//   <copy>/apps/{mobile,server}/node_modules -> <repo>/apps/{mobile,server}/node_modules
// The measurement harness files (identical for both versions, taken from the harness commit) are added to each copy:
//   apps/mobile/test/browser/perf-app-fixture.jsx (absent at 1ea3831) and docs/verification/7-2-4/scripts/measure-persist-broadcast.cjs.
// Then verifies every archived product file against `git ls-tree` blob ids and writes a manifest (hashes only).
//   node docs/verification/7-2-6/scripts/prepare-versions.cjs before=1ea3831 after=c17f5e9 [--harness c17f5e9]
'use strict';
const fs = require('node:fs'), path = require('node:path'), { execFileSync } = require('node:child_process');
const repo = path.resolve(__dirname, '../../../..'), base = path.join(repo, '.qa-web/v726');
const git = (...a) => execFileSync('git', ['-C', repo, ...a], { maxBuffer: 1 << 28 });
const argv = process.argv.slice(2), hi = argv.indexOf('--harness'), harness = hi >= 0 ? argv.splice(hi, 2)[1] : 'HEAD';
const HARNESS = ['apps/mobile/test/browser/perf-app-fixture.jsx', 'docs/verification/7-2-4/scripts/measure-persist-broadcast.cjs'];
const link = (target, at) => { fs.mkdirSync(path.dirname(at), { recursive: true }); fs.symlinkSync(target, at, 'junction'); };
const manifest = { harness: git('rev-parse', harness).toString().trim(), versions: {} };
for (const spec of argv) {
  const [name, rev] = spec.split('='), dir = path.join(base, name), sha = git('rev-parse', rev).toString().trim();
  if (fs.existsSync(dir)) {
    // Unlink every junction first (they point into the repository's node_modules and the copy's own packages/shared),
    // so the recursive delete below can never walk into a link target.
    const unlinkLinks = d => { if (!fs.existsSync(d)) return; for (const e of fs.readdirSync(d)) { const p = path.join(d, e); if (fs.lstatSync(p).isSymbolicLink()) fs.unlinkSync(p); } };
    unlinkLinks(path.join(dir, 'node_modules')); unlinkLinks(path.join(dir, 'node_modules/@boardgame'));
    for (const app of ['mobile', 'server']) { const p = path.join(dir, 'apps', app, 'node_modules'); if (fs.existsSync(p) && fs.lstatSync(p).isSymbolicLink()) fs.unlinkSync(p); }
    fs.rmSync(dir, { recursive: true, force: true });
  }
  fs.mkdirSync(dir, { recursive: true });
  execFileSync('tar', ['-x', '-C', dir.split(path.sep).join('/')], { input: git('archive', sha, 'apps', 'packages'), maxBuffer: 1 << 28 });
  const added = [];
  for (const rel of HARNESS) { const at = path.join(dir, rel); if (fs.existsSync(at)) continue; fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, git('show', `${harness}:${rel}`)); added.push(rel); }
  for (const e of fs.readdirSync(path.join(repo, 'node_modules'))) if (e !== '@boardgame' && !e.startsWith('.')) link(path.join(repo, 'node_modules', e), path.join(dir, 'node_modules', e));
  link(path.join(dir, 'packages/shared'), path.join(dir, 'node_modules/@boardgame/shared'));
  for (const app of ['mobile', 'server']) link(path.join(repo, 'apps', app, 'node_modules'), path.join(dir, 'apps', app, 'node_modules'));
  // verify: every tracked product file of <rev> exists in the copy with the same blob id
  const tree = git('ls-tree', '-r', sha, 'apps', 'packages').toString().trim().split('\n').map(l => { const [meta, p] = l.split('\t'); return [p, meta.split(' ')[2]]; });
  const files = tree.map(([p]) => path.join(dir, p));
  const ids = []; for (let i = 0; i < files.length; i += 200) ids.push(...git('hash-object', ...files.slice(i, i + 200)).toString().trim().split('\n'));
  const mismatch = tree.filter(([p, id], i) => ids[i] !== id).map(([p]) => p);
  const sharedReal = fs.realpathSync(path.join(dir, 'node_modules/@boardgame/shared'));
  manifest.versions[name] = { rev, sha, files: tree.length, mismatch, harnessAdded: added,
    sharedResolvesTo: path.relative(repo, sharedReal).split(path.sep).join('/'), sharedFiles: Object.fromEntries(tree.filter(([p]) => p.startsWith('packages/shared/src/')).map(([p, id]) => [p, id])) };
  console.log(name, sha.slice(0, 7), 'files', tree.length, 'mismatch', mismatch.length, 'shared ->', manifest.versions[name].sharedResolvesTo, 'harness added', added.join(',') || '-');
}
fs.writeFileSync(path.join(base, 'manifest.json'), JSON.stringify(manifest, null, 2));

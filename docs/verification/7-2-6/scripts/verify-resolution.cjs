// LOCAL MEASUREMENT ONLY (7-2-6). For each isolated copy (.qa-web/v726/<name>) checks which files actually load:
//  client: an esbuild bundle of the copy's perf-app-fixture.jsx with the same resolution settings as
//          scripts/measure-client-render.cjs (metafile inputs);
//  server: the copy's apps/server/src entry modules imported in a child Node with a resolve hook recording every file URL.
// A product file (apps/**, packages/**) loaded from outside the copy is a leak (e.g. the repository's @boardgame/shared
// through the workspace symlink). Dependency (node_modules) inputs are compared between versions.
//   node docs/verification/7-2-6/scripts/verify-resolution.cjs before after > .qa-web/v726/resolution.json
'use strict';
const fs = require('node:fs'), path = require('node:path'), { execFileSync } = require('node:child_process');
const repo = path.resolve(__dirname, '../../../..'), base = path.join(repo, '.qa-web/v726');
const posix = p => p.split(path.sep).join('/');
async function client(dir) {
  const { build } = require(path.join(repo, '.qa-web/node_modules/esbuild'));
  const r = await build({ entryPoints: [path.join(dir, 'apps/mobile/test/browser/perf-app-fixture.jsx')], bundle: true, write: false, metafile: true, absWorkingDir: repo,
    plugins: [{ name: 'stubs', setup(b) {
      b.onResolve({ filter: /\/(authClient|serverUrl)$/ }, a => ({ path: a.path.split('/').pop(), namespace: 'stub' }));
      b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export const authClient = {}, accountStorage = {}, prepareAccountStorage = () => {}, authConfigured = true, getServerUrl = () => "";', loader: 'js' }));
      b.onLoad({ filter: /\.wav$/ }, () => ({ contents: 'module.exports="";', loader: 'js' }));
      b.onLoad({ filter: /expo-modules-core[\\/]build[\\/]ts-declarations[\\/]global\.js$/ }, () => ({ contents: '', loader: 'js' }));
    } }],
    platform: 'browser', format: 'iife', jsx: 'automatic', define: { __DEV__: 'false', 'process.env.NODE_ENV': '"production"', global: 'globalThis' },
    resolveExtensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.json'],
    alias: { '@react-native/assets-registry/registry': path.join(repo, 'node_modules/react-native-web/dist/modules/AssetRegistry/index.js'),
      'react-native': path.join(dir, 'apps/mobile/test/browser/native-web-shim.js'), 'react-native-svg': path.join(repo, 'node_modules/react-native-svg/src/ReactNativeSVG.web.ts') },
    loader: { '.png': 'dataurl', '.jpg': 'dataurl', '.otf': 'dataurl', '.ttf': 'dataurl', '.woff': 'dataurl', '.woff2': 'dataurl' }, logLevel: 'silent' });
  return Object.keys(r.metafile.inputs).filter(p => !p.startsWith('stub:')).map(p => posix(path.relative(repo, path.resolve(repo, p))));
}
function server(dir) {
  const hook = `import { registerHooks } from 'node:module'; globalThis.__seen = new Set();
registerHooks({ resolve(s, c, next) { const r = next(s, c); if (r.url.startsWith('file:')) globalThis.__seen.add(r.url); return r; } });`;
  const entries = ['http.ts', 'lobby.ts', 'config.ts', 'stateStore.ts', 'FriendStatsStore.ts', 'holdem/hand.ts', 'index.ts'].filter(f => fs.existsSync(path.join(dir, 'apps/server/src', f)) && f !== 'index.ts');
  const code = `${hook}
const { pathToFileURL, fileURLToPath } = await import('node:url');
for (const f of ${JSON.stringify(entries)}) await import(pathToFileURL(${JSON.stringify(path.join(dir, 'apps/server/src'))} + '/' + f).href);
console.log(JSON.stringify([...globalThis.__seen].map(u => fileURLToPath(u))));`;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', code], { cwd: path.join(dir, 'apps/server'), env: { ...process.env, NODE_ENV: 'test' } }).toString().trim().split('\n').pop();
  return JSON.parse(out).map(p => posix(path.relative(repo, fs.realpathSync(p))));
}
(async () => {
  const names = process.argv.slice(2), report = {};
  for (const n of names) {
    const dir = path.join(base, n), own = posix(path.relative(repo, dir)) + '/';
    const classify = files => { const product = files.filter(f => !f.includes('node_modules/'));
      return { inputs: files.length, productFromCopy: product.filter(f => f.startsWith(own)).length, productLeaks: product.filter(f => !f.startsWith(own)),
        sharedFiles: product.filter(f => f.includes('packages/shared/')), deps: [...new Set(files.filter(f => f.includes('node_modules/')).map(f => f.replace(/^(.*?node_modules\/(?:@[^/]+\/)?[^/]+).*$/, '$1')))].sort() }; };
    report[n] = { client: classify(await client(dir)), server: classify(server(dir)) };
  }
  if (names.length === 2) for (const side of ['client', 'server']) { const [a, b] = names.map(n => new Set(report[n][side].deps));
    report[`depsDiff_${side}`] = { ['onlyIn_' + names[0]]: [...a].filter(x => !b.has(x)), ['onlyIn_' + names[1]]: [...b].filter(x => !a.has(x)) }; }
  for (const n of names) for (const side of ['client', 'server']) { const r = report[n][side]; console.error(n, side, 'inputs', r.inputs, 'product-from-copy', r.productFromCopy, 'leaks', r.productLeaks.length, 'shared', r.sharedFiles.join(' '), 'deps', r.deps.length); }
  console.log(JSON.stringify(report, null, 1));
})().catch(e => { console.error(e); process.exit(1); });

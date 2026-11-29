// 6-3: real design/table-geometry modules for the hand-rolled compile() harnesses in these tests.
// Pure presentation helpers; the table artwork require() is replaced by a placeholder asset.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
const root = path.resolve(__dirname, '../../..');
function load(file, imports) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  vm.runInNewContext(code, { exports, require(id) { if (id in imports) return imports[id]; throw Error(`Unexpected import in ${file}: ${id}`); } });
  return exports;
}
const reactNative = { Platform: { OS: 'android' }, StyleSheet: { create: x => x, absoluteFill: {} } };
const tokens = load('apps/mobile/src/design/tokens.ts', { 'react-native': reactNative });
const assets = { assets: { tables: { holdemPortrait: { source: 1, aspectRatio: 941 / 1672, resizeMode: 'contain' } } } };
const tableSkins = load('apps/mobile/src/design/tableSkins.ts', { './assets': assets });
const tableStage = load('apps/mobile/src/services/tableStage.ts', {});
/** Import map entries for components/screens that use the design system and the table stage. */
const designModules = {
  '../design/tokens': tokens, '../design/tableSkins': tableSkins, '../services/tableStage': tableStage,
  '../design/components': { Gradient: 'Gradient' },
};
module.exports = { designModules, tokens, tableSkins, tableStage };

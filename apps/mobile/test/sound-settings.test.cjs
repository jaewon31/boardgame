const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const ts = require('typescript');

test('four sound switches expose their states, preserve disabled preferences, and support reduced motion', () => {
  let open = false, reduced = false;
  const jsx = (type, props) => ({ type, props: props || {} });
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/components/SoundSettings.tsx'), 'utf8'), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, { exports, require(id) {
    if (id === 'react') return { useState: () => [open, v => { open = v; }] };
    if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'Fragment' };
    if (id === 'react-native-safe-area-context') return { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) };
    if (id === 'react-native') return {
      Modal: 'Modal', View: 'View', Text: 'Text', ScrollView: 'ScrollView', Platform: { OS: 'web' }, StyleSheet: { create: s => s },
    };
    if (id === '../hooks/useReducedMotion') return { useReducedMotion: () => reduced };
    if (id === '../design/outsideGame') return { outsideGame: {}, matteFace: () => ({}), matteInk: () => ({}) };
    if (id === '../design/tokens') return { font: () => ({}) };
    if (id === '../services/soundCatalog') return { DEFAULT_MASTER_LEVEL: 0.75 };
    if (id === '../design/MetalIcon') return { MetalIconButton: 'MetalIconButton' };
    if (id === '../design/GemSurface') return { GemSurface: 'GemSurface' };
    if (id === '../design/TableButton') return { TableButton: 'TableButton' };
    throw Error(id);
  } });
  const audio = {
    loaded: true, muted: false, level: 0.5, gameEnabled: true,
    setMuted(v) { this.muted = v; }, setLevel(v) { this.level = v; }, setGameEnabled(v) { this.gameEnabled = v; },
  };
  function render() {
    const nodes = [];
    function walk(n) {
      if (!n || typeof n !== 'object') return;
      if (Array.isArray(n)) { n.forEach(walk); return; }
      if (typeof n.type === 'function') { walk(n.type(n.props)); return; }
      nodes.push(n); walk(n.props.children);
    }
    walk(exports.SoundSettings({ audio }));
    return nodes;
  }
  const node = label => render().find(n => n.props.accessibilityLabel === label || n.props.label === label);
  node('소리').props.onPress();
  assert.equal(render().find(n => n.type === 'Modal').props.visible, true);
  for (const [label, checked, disabled] of [['전체 사운드',true,false],['게임 사운드',true,false],['배경 음악',false,true],['UI 효과음',true,true]]) {
    const props = node(label).props;
    assert.equal(props.accessibilityRole, 'switch');
    assert.equal(props.accessibilityState.checked, checked);
    assert.equal(props.disabled, disabled);
  }
  const game = node('게임 사운드');
  game.props.onKeyDown({ nativeEvent:{key:' ',repeat:false}, preventDefault() {} });
  assert.equal(audio.gameEnabled, false);
  assert.ok(node('소리 꺼짐'));
  node('전체 사운드').props.onPress();
  assert.equal(audio.muted, true);
  assert.equal(node('게임 사운드').props.disabled, true);
  node('전체 사운드').props.onPress();
  assert.equal(audio.muted, false);
  assert.equal(node('게임 사운드').props.accessibilityState.checked, false);
  audio.level = 0;
  node('전체 사운드').props.onPress();
  assert.equal(audio.level, 0.75);
  assert.equal(audio.gameEnabled, false);
  assert.equal(render().find(n => n.type === 'Modal').props.animationType, 'fade');
  reduced = true;
  assert.equal(render().find(n => n.type === 'Modal').props.animationType, 'none');
  node('사운드 설정 닫기').props.onPress();
  assert.equal(open, false);
  node('소리 꺼짐').props.onPress();
  render().find(n => n.props.title === '닫기').props.onPress();
  assert.equal(open, false);
});

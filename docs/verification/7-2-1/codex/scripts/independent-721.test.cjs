// FT-BUG-029 (7-2-1): time-driven re-rendering. A controllable clock (Date.now and performance.now move together,
// every interval/timeout fires at its own delay) and a minimal React stand-in that counts renders, so the tests can
// assert how often a hook re-renders, which timers are active, that time-based output stays correct without new
// props, and that nothing is left after unmount. The real hook/service sources run; only React, react-native,
// expo-audio and storage are stubbed.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../../..');
const ts = require(require.resolve('typescript', { paths: [root] }));

function fakeTime(start = 1_000_000) {
  let now = start, nextId = 1, onFire = () => {};
  const timers = new Map();
  const add = (fn, ms, repeat) => { const id = nextId++; timers.set(id, { fn, ms: Math.max(0, Number(ms) || 0), at: now + Math.max(1, Number(ms) || 0), repeat }); return id; };
  return {
    Date: { now: () => now }, performance: { now: () => now },
    setInterval: (fn, ms) => add(fn, ms, true), clearInterval: id => { timers.delete(id); },
    setTimeout: (fn, ms) => add(fn, ms, false), clearTimeout: id => { timers.delete(id); },
    get now() { return now; },
    onFire(fn) { onFire = fn; },
    /** Moves time forward, firing each timer at its own due time (in order); `onFire` runs after each callback. */
    advance(ms) {
      const end = now + ms;
      for (;;) {
        let next;
        for (const [id, t] of timers) if (t.at <= end && (!next || t.at < next[1].at)) next = [id, t];
        if (!next) break;
        const [id, t] = next;
        now = t.at;
        if (t.repeat) t.at += Math.max(1, t.ms); else timers.delete(id);
        t.fn();
        onFire();
      }
      now = end;
    },
    intervals: () => [...timers.values()].filter(t => t.repeat).map(t => t.ms).sort((a, b) => a - b),
    pending: () => timers.size,
  };
}

/** Minimal hook runtime: state setters mark the component dirty; `render()` re-runs it and its effects. */
function hookRuntime(time) {
  const slots = [];
  let cursor = 0, dirty = false, effects = [], renders = 0;
  const same = (a, b) => a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const react = {
    useState(initial) { const i = cursor++; slots[i] ??= { value: typeof initial === 'function' ? initial() : initial };
      return [slots[i].value, value => { const next = typeof value === 'function' ? value(slots[i].value) : value; if (!Object.is(next, slots[i].value)) { slots[i].value = next; dirty = true; } }]; },
    useRef(value) { const i = cursor++; slots[i] ??= { current: value }; return slots[i]; },
    useMemo(fn, deps) { const i = cursor++; if (!slots[i] || !same(slots[i].deps, deps)) slots[i] = { value: fn(), deps }; return slots[i].value; },
    useEffect(fn, deps) { const i = cursor++; if (!slots[i] || deps === undefined || !same(slots[i].deps, deps)) { const prior = slots[i]; slots[i] = { deps, cleanup: prior?.cleanup }; effects.push(() => { prior?.cleanup?.(); slots[i].cleanup = fn(); }); } },
  };
  react.useLayoutEffect = react.useEffect;
  const subscriptions = new Set();
  const native = { AppState: { currentState: 'active', addEventListener(_e, fn) { subscriptions.add(fn); return { remove() { subscriptions.delete(fn); } }; } } };
  return {
    react, native, subscriptions,
    get renders() { return renders; },
    mount(component) {
      const run = () => { let limit = 0; do { dirty = false; cursor = 0; effects = []; renders++; this.result = component(); effects.forEach(fn => fn()); if (++limit > 20) throw Error('render loop'); } while (dirty); };
      this.rerender = run;
      time.onFire(() => { if (dirty) run(); });
      run();
      return this;
    },
    async flush() { for (let i = 0; i < 10; i++) { await Promise.resolve(); if (dirty) this.rerender(); } },
    appState(value) { native.AppState.currentState = value; subscriptions.forEach(fn => fn(value)); if (dirty) this.rerender(); },
    unmount() { slots.forEach(s => s?.cleanup?.()); },
  };
}

function load(file, time, runtime, extra = {}) {
  const full = path.join(root, 'apps/mobile/src', file);
  const code = ts.transpileModule(fs.readFileSync(full, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, Promise, JSON, Math, Number, Object, Array, console, Date: time.Date, performance: time.performance,
    setInterval: time.setInterval, clearInterval: time.clearInterval, setTimeout: time.setTimeout, clearTimeout: time.clearTimeout,
    require(id) {
      if (id === 'react') return runtime.react; if (id === 'react-native') return runtime.native;
      if (id in extra) return extra[id];
      if (id.endsWith('.wav')) return id;
      if (id.startsWith('../services/')) return require(path.join(root, 'apps/mobile/src/services', id.split('/').at(-1) + '.ts'));
      throw Error('unexpected module ' + id);
    } }, { filename: full });
  return exports;
}

// ---- useGameAudio ---------------------------------------------------------------------------------------------
function audioHarness() {
  const time = fakeTime(), runtime = hookRuntime(time), players = [];
  const audio = { setAudioModeAsync: async () => {}, useAudioPlayer(source) { return runtime.react.useMemo(() => {
    const listeners = new Set();
    const p = { source, isLoaded: true, volume: 0, plays: 0, get currentStatus() { return { isLoaded: true }; }, pause() {}, seekTo: () => Promise.resolve(), play() { this.plays++; },
      addListener(_e, fn) { listeners.add(fn); return { remove() { listeners.delete(fn); } }; }, finish() { for (const fn of [...listeners]) fn({ didJustFinish: true }); } };
    players.push(p); return p; }, []); } };
  const storage = { getItemAsync: async () => null, setItemAsync: async () => {} };
  const { useGameAudio } = load('hooks/useGameAudio.ts', time, runtime, { 'expo-audio': audio, '../services/settingsStorage': storage });
  const props = { hand: null, connected: true, nextHandAt: undefined };
  runtime.mount(() => useGameAudio(props.hand, 'a', props.connected, props.nextHandAt));
  const sound = name => players[['deal', 'check', 'call', 'bet', 'raise', 'fold', 'flopReveal', 'turnReveal', 'riverReveal', 'potCollect', 'victory', 'myTurn', 'warning', 'shuffle', 'allIn', 'cardShow'].indexOf(name)];
  return { time, runtime, players, sound, set(next) { Object.assign(props, next); runtime.rerender(); } };
}
/** Advances in 50 ms steps and lets promises settle in between (the scheduler starts sounds after an async seek). */
async function play(h, ms) { for (let t = 0; t < ms; t += 50) { h.time.advance(Math.min(50, ms - t)); await h.runtime.flush(); } }
const handFor = (now, extra = {}) => ({ id: 'h1', number: 1, revision: 1, street: 'preflop', board: [], players: [], payouts: [], actorId: 'a', deadline: now + 8000,
  legal: { canCheck: true, callAmount: 0, canRaise: false, canAllIn: false, minRaiseTo: 0, maxRaiseTo: 0 }, ...extra });

test('FT-BUG-029 audio hook without a hand: no re-render over 10 s and no clock timer (only the 16 ms playback tick)', async () => {
  const h = audioHarness();
  await h.runtime.flush();
  const before = h.runtime.renders;
  h.time.advance(10_000);
  await h.runtime.flush();
  assert.equal(h.runtime.renders - before, 0, 'idle home must not re-render');
  assert.deepEqual(h.time.intervals(), [16]);
  h.runtime.unmount();
  assert.equal(h.time.pending(), 0, 'no timer left after unmount');
  assert.equal(h.runtime.subscriptions.size, 0, 'no AppState subscription left');
});

test('FT-BUG-029 the turn warning still plays at 5 s left with no new snapshot, and the clock causes no re-render', async () => {
  const h = audioHarness();
  await h.runtime.flush();
  h.set({ hand: handFor(h.time.now - 1000, { revision: 0, actorId: 'b', legal: null }) }); // another player's turn
  h.set({ hand: handFor(h.time.now) });                          // my turn starts: deadline in 8 s
  await h.runtime.flush();
  assert.equal(h.sound('myTurn').plays, 1);
  h.sound('deal').finish(); h.sound('myTurn').finish(); // real playback ends; an unfinished sound is reported as an error
  assert.deepEqual(h.time.intervals(), [16, 250], 'clock runs while a hand is shown');
  const renders = h.runtime.renders;
  await play(h, 2_900);
  assert.equal(h.sound('warning').plays, 0, 'not before 5 s left');
  await play(h, 400);
  assert.equal(h.sound('warning').plays, 1, 'warning at <= 5 s left, driven by the clock alone');
  h.sound('warning').finish();
  await play(h, 3_000);
  assert.equal(h.sound('warning').plays, 1, 'once per turn');
  assert.equal(h.runtime.renders - renders, 0, 'the 250 ms clock itself never re-renders');
  h.set({ hand: null });
  assert.deepEqual(h.time.intervals(), [16], 'clock stops when the hand is gone');
  h.runtime.unmount();
  assert.equal(h.time.pending(), 0);
});

test('FT-BUG-029 background pauses the audio clock; the foreground restarts it without catch-up sounds', async () => {
  const h = audioHarness();
  await h.runtime.flush();
  h.set({ hand: handFor(h.time.now - 1000, { revision: 0, actorId: 'b', legal: null }) });
  h.set({ hand: handFor(h.time.now) });
  await h.runtime.flush();
  h.runtime.appState('background');
  assert.deepEqual(h.time.intervals(), [16], 'no clock in the background');
  await play(h, 4_000);
  h.runtime.appState('active');
  assert.deepEqual(h.time.intervals(), [16, 250], 'clock back in the foreground');
  await play(h, 1_000);
  assert.equal(h.sound('warning').plays, 0, 'restoring from the background is silent (existing policy)');
  h.runtime.unmount();
  assert.equal(h.time.pending(), 0);
  assert.equal(h.runtime.subscriptions.size, 0);
});

test('FT-BUG-029 disconnected with a hand shown: repeated restores do not re-render', async () => {
  const h = audioHarness();
  await h.runtime.flush();
  h.set({ hand: handFor(h.time.now, { board: ['14s', '13h', '12d'], street: 'flop' }), connected: false });
  const renders = h.runtime.renders;
  h.time.advance(5_000);
  await h.runtime.flush();
  assert.equal(h.runtime.renders - renders, 0);
  assert.equal(h.runtime.result.presentation.boardCount, 3, 'the restored board is still shown');
  h.runtime.unmount();
});

test('FT-BUG-029 CardPresentation.restore of the state already shown emits nothing; a real change still emits', () => {
  const { CardPresentation } = require(path.join(root, 'apps/mobile/src/services/cardPresentation.ts'));
  const seen = [];
  const visuals = new CardPresentation(state => seen.push(state), () => 0);
  const hand = { id: 'h', number: 1, revision: 1, board: ['14s', '13h', '12d'] };
  visuals.restore(hand); visuals.restore(hand); visuals.restore({ ...hand, revision: 2 });
  assert.equal(seen.length, 1);
  visuals.restore({ ...hand, board: [...hand.board, '2c'] });
  assert.equal(seen.length, 2);
  assert.equal(seen[1].boardCount, 4);
  visuals.prepare({ ...hand, id: 'next', board: [] }, [{ id: 'x', sound: 'deal', presentation: { kind: 'hole' } }]);
  const withMotion = seen.length;
  visuals.restore({ ...hand, id: 'next', board: [] });
  assert.equal(seen.length, withMotion + 1, 'restoring clears a running motion');
});

// ---- useDisplayClock ------------------------------------------------------------------------------------------
function clockHarness(view) {
  const time = fakeTime(), runtime = hookRuntime(time);
  const { useDisplayClock } = load('hooks/useDisplayClock.ts', time, runtime);
  runtime.mount(() => useDisplayClock(view));
  return { time, runtime };
}

test('FT-BUG-029 display clock: a countdown re-renders once per displayed second, exactly when it changes', () => {
  let deadline;
  const h = clockHarness(now => ({ seconds: Math.max(0, Math.ceil((deadline - now) / 1000)) }));
  deadline = h.time.now + 5_400; // 5.4 s left
  h.runtime.rerender();
  assert.equal(h.runtime.result.seconds, 6);
  const renders = h.runtime.renders;
  h.time.advance(400);  // 5.0 s left
  assert.equal(h.runtime.result.seconds, 6, 'within 250 ms of the boundary');
  h.time.advance(250);
  assert.equal(h.runtime.result.seconds, 5, 'the displayed second turns within one 250 ms period');
  h.time.advance(5_000);
  assert.equal(h.runtime.result.seconds, 0);
  assert.equal(h.runtime.renders - renders, 6, 'one re-render per displayed change (6→5→…→0), not 4 per second');
  h.time.advance(10_000);
  assert.equal(h.runtime.renders - renders, 6, 'no re-render once nothing changes');
  h.runtime.unmount();
  assert.equal(h.time.pending(), 0);
  assert.equal(h.runtime.subscriptions.size, 0);
});

test('FT-BUG-029 display clock: background redraws nothing; the foreground shows the current value at once', () => {
  let deadline;
  const h = clockHarness(now => ({ seconds: Math.max(0, Math.ceil((deadline - now) / 1000)) }));
  deadline = h.time.now + 30_000;
  h.runtime.rerender();
  h.runtime.appState('background');
  const renders = h.runtime.renders;
  h.time.advance(12_000);
  assert.equal(h.runtime.renders - renders, 0, 'no redraw in the background');
  h.runtime.appState('active');
  assert.equal(h.runtime.result.seconds, 18, 'current value on return, not the value from before the background');
  h.runtime.unmount();
  assert.equal(h.time.pending(), 0);
});

test('FT-BUG-029 display clock: values that do not depend on the time never re-render', () => {
  const h = clockHarness(() => ({ seconds: 0, ready: true }));
  const renders = h.runtime.renders;
  h.time.advance(30_000);
  assert.equal(h.runtime.renders - renders, 0);
  assert.deepEqual(h.time.intervals(), [250]);
  h.runtime.unmount();
  assert.equal(h.time.pending(), 0);
});

test('INDEPENDENT latest audio snapshot cancels old warning; new deadline warns exactly once',async()=>{const h=audioHarness();await h.runtime.flush();h.set({hand:handFor(h.time.now,{actorId:'b',legal:null})});h.set({hand:handFor(h.time.now,{revision:2})});await h.runtime.flush();h.sound('myTurn').finish();await play(h,1000);h.set({hand:handFor(h.time.now,{revision:3,actorId:'b',legal:null})});await play(h,4000);assert.equal(h.sound('warning').plays,0);h.set({hand:handFor(h.time.now,{revision:4,deadline:h.time.now+6000})});await h.runtime.flush();h.sound('myTurn').finish();await play(h,1250);assert.equal(h.sound('warning').plays,1);h.sound('warning').finish();await play(h,2000);assert.equal(h.sound('warning').plays,1);h.runtime.unmount();assert.equal(h.time.pending(),0)});
test('INDEPENDENT shuffle starts from time only, with changed nextHandAt and no root redraw',async()=>{const h=audioHarness();await h.runtime.flush();const h0=handFor(h.time.now,{actorId:'b',legal:null});h.set({hand:h0});h.set({hand:{...h0,revision:2,street:'complete'},nextHandAt:h.time.now+10000});await h.runtime.flush();h.sound('potCollect').finish();h.set({nextHandAt:h.time.now+7000});const before=h.runtime.renders;await play(h,1750);assert.equal(h.sound('shuffle').plays,0);await play(h,500);assert.equal(h.sound('shuffle').plays,1);assert.equal(h.runtime.renders,before);h.sound('shuffle').finish();await play(h,1000);assert.equal(h.sound('shuffle').plays,1);h.runtime.unmount()});
test('INDEPENDENT show hide reshow and both cards keep one cue per changed revision',async()=>{const h=audioHarness();await h.runtime.flush();const base=handFor(h.time.now,{street:'complete',actorId:null,legal:null,players:[{id:'a',shownCards:[false,false],revealed:false}]});h.set({hand:base});for(const [i,flags] of [[2,[true,false]],[3,[false,false]],[4,[true,false]],[5,[true,true]]]){h.set({hand:{...base,revision:i,players:[{...base.players[0],shownCards:flags}]}});await h.runtime.flush();assert.equal(h.sound('cardShow').plays,i-1);h.sound('cardShow').finish();}h.runtime.rerender();await h.runtime.flush();assert.equal(h.sound('cardShow').plays,4);h.runtime.unmount()});
test('INDEPENDENT mute then leave clears time cues and subscriptions',async()=>{const h=audioHarness();await h.runtime.flush();h.set({hand:handFor(h.time.now,{actorId:'b',legal:null})});h.set({hand:handFor(h.time.now,{revision:2})});h.runtime.result.setMuted(true);await h.runtime.flush();await play(h,4000);assert.equal(h.sound('warning').plays,0);h.set({hand:null,connected:false});assert.deepEqual(h.time.intervals(),[16]);h.runtime.unmount();assert.equal(h.time.pending(),0);assert.equal(h.runtime.subscriptions.size,0)});
test('INDEPENDENT display all fields update at boundaries and revised deadlines cancel immediately',()=>{let state={turn:1003000,next:1004500,river:1002250,cool:1001500};const h=clockHarness(now=>({seconds:Math.max(0,Math.ceil((state.turn-now)/1000)),next:state.next?Math.max(0,Math.ceil((state.next-now)/1000)):0,river:state.river?Math.max(0,Math.ceil((state.river-now)/1000)):0,ready:now>=state.cool}));assert.equal(h.runtime.result.seconds,3);h.time.advance(1500);assert.equal(h.runtime.result.seconds,2);assert.equal(h.runtime.result.ready,true);assert.equal(h.runtime.result.river,1);state={turn:h.time.now+9000,next:0,river:0,cool:0};h.runtime.rerender();assert.equal(h.runtime.result.seconds,9);assert.equal(h.runtime.result.next,0);assert.equal(h.runtime.result.river,0);h.runtime.appState('background');h.time.advance(10000);h.runtime.appState('active');assert.equal(h.runtime.result.seconds,0);const n=h.runtime.renders;h.time.advance(1000);assert.equal(h.runtime.renders,n);h.runtime.unmount();assert.equal(h.time.pending(),0)});
test('INDEPENDENT display ref uses replacement view, not an old render closure',()=>{const time=fakeTime(),runtime=hookRuntime(time);const {useDisplayClock}=load('hooks/useDisplayClock.ts',time,runtime);let prop=1;runtime.mount(()=>{const captured=prop;return useDisplayClock(now=>({v:captured+Math.floor((now-1000000)/1000)}))});prop=50;runtime.rerender();time.advance(1000);assert.equal(runtime.result.v,51);runtime.unmount()});
test('INDEPENDENT restore identity excludes only animation state; new streets and hand reset still emit',()=>{const {CardPresentation}=require(path.join(root,'apps/mobile/src/services/cardPresentation.ts'));let updates=0;const v=new CardPresentation(()=>updates++);const b={id:'a',number:1,revision:1,board:[]};v.restore(b);for(const board of [['2c','3d','4h'],['2c','3d','4h','5s'],['2c','3d','4h','5s','6s']]){v.restore({...b,board});assert.equal(v.state.boardCount,board.length)}const old=v.state;v.restore({...b,revision:50,board:['7c','8d','9h','10s','11s']});assert.equal(v.state,old,'card values belong to hand props, not animation metadata');v.restore({...b,id:'b',number:2});assert.equal(v.state.handId,'b');assert.equal(v.state.boardCount,0);v.restore(null);assert.equal(v.state.handId,null);assert.equal(v.state.boardCount,0);assert.equal(updates,6)});
test('INDEPENDENT both cards revealed together produce one sound and same revision never repeats',async()=>{const h=audioHarness();await h.runtime.flush();const b=handFor(h.time.now,{street:'complete',actorId:null,legal:null,players:[{id:'a',revealed:false,shownCards:[false,false]}]});h.set({hand:b});h.set({hand:{...b,revision:2,players:[{...b.players[0],shownCards:[true,true]}]}});await h.runtime.flush();assert.equal(h.sound('cardShow').plays,1);h.sound('cardShow').finish();h.runtime.rerender();await play(h,1000);assert.equal(h.sound('cardShow').plays,1);h.runtime.unmount()});

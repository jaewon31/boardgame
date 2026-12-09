// 7-2-2 (FT-BUG-030): audio initialisation and the idle playback tick. The real useGameAudio, AudioScheduler,
// AudioPlayerPool, SoundEvents and CardPresentation run; React, react-native, expo-audio and storage are stubbed.
// The clock is controllable (Date.now and performance.now move together, every timer fires at its own time), and
// each stub player can take time to load, like a real player that is still fetching or decoding its asset.
// R722-01~03 (Codex review): creation failures (transient, one sound, every sound, during logout/unmount) never reach
// the caller and are retried only after a back-off; preparation starts with the entry request and is staged.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../../..');
const ts = require(require.resolve('typescript', { paths: [root] }));
const Pool = require(path.join(root, 'apps/mobile/src/services/audioPlayers.ts'));
const { GAME_SOUNDS, FIRST_SOUNDS, RETRY_FIRST_MS, RETRY_MAX_MS } = Pool;

function fakeTime(start = 1_000_000) {
  let now = start, nextId = 1;
  const timers = new Map();
  const add = (fn, ms, repeat) => { const id = nextId++; timers.set(id, { fn, ms: Math.max(0, Number(ms) || 0), at: now + Math.max(1, Number(ms) || 0), repeat }); return id; };
  return {
    Date: { now: () => now }, performance: { now: () => now },
    setInterval: (fn, ms) => add(fn, ms, true), clearInterval: id => { timers.delete(id); },
    setTimeout: (fn, ms) => add(fn, ms, false), clearTimeout: id => { timers.delete(id); },
    get now() { return now; },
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
      }
      now = end;
    },
    intervals: () => [...timers.values()].filter(t => t.repeat).map(t => t.ms).sort((a, b) => a - b),
    pending: () => timers.size,
  };
}

function hookRuntime() {
  const slots = [];
  let cursor = 0, dirty = false, effects = [];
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
    mount(component) {
      const run = () => { let limit = 0; do { dirty = false; cursor = 0; effects = []; this.result = component(); effects.forEach(fn => fn()); if (++limit > 20) throw Error('render loop'); } while (dirty); };
      this.rerender = run; run(); return this;
    },
    async flush() { for (let i = 0; i < 10; i++) { await Promise.resolve(); if (dirty) this.rerender(); } },
    appState(value) { native.AppState.currentState = value; subscriptions.forEach(fn => fn(value)); if (dirty) this.rerender(); },
    unmount() { slots.forEach(s => s?.cleanup?.()); },
  };
}

function load(file, time, runtime, extra, logs) {
  const full = path.join(root, 'apps/mobile/src', file);
  const code = ts.transpileModule(fs.readFileSync(full, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  const record = level => line => logs.push([level, JSON.parse(line)]);
  vm.runInNewContext(code, { exports, Promise, JSON, Math, Number, Object, Array, console: { info: record('info'), warn: record('warn'), error: record('error') },
    Date: time.Date, performance: time.performance,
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

const FILES = { deal: 'deal-user', check: 'check-user', call: 'bet-user', bet: 'bet-user', raise: 'raise-user', fold: 'cards-fold', flopReveal: 'deal-user',
  turnReveal: 'deal-user', riverReveal: 'deal-user', potCollect: 'pot-collect', victory: 'win', myTurn: 'turn', warning: 'warning', shuffle: 'shuffle-user',
  allIn: 'allin-user', cardShow: 'deal-user' };

/**
 * useGameAudio with stub players: `loadMs` = time a new player needs before it is loaded; `failCreate` = next
 * creations that throw (also settable later as `h.failCreate`); `h.failing` = a predicate (sound) => true to make a
 * sound's creation throw. The real pool is used; the wrapper only tags each player with its sound and counts attempts.
 */
function harness({ saved = null, loadMs = 0, failCreate = 0 } = {}) {
  const time = fakeTime(), runtime = hookRuntime(), players = [], logs = [], attempts = [];
  const control = { failCreate, failing: () => false };
  const audio = {
    setAudioModeAsync: async () => {},
    createAudioPlayer(source) {
      if (control.failCreate > 0) { control.failCreate--; throw Error('native player unavailable'); }
      const listeners = new Set();
      const p = { source, loaded: loadMs <= 0, released: false, volume: 0, plays: 0, playsAt: [], pauses: 0, seek: null, playedAfterRelease: 0,
        get isLoaded() { return this.loaded; }, get currentStatus() { return { isLoaded: this.loaded }; },
        pause() { this.pauses++; }, seekTo() { return this.seek?.() ?? Promise.resolve(); },
        play() { if (this.released) this.playedAfterRelease++; this.plays++; this.playsAt.push(time.now); },
        addListener(_e, fn) { listeners.add(fn); return { remove() { listeners.delete(fn); } }; },
        get listeners() { return listeners.size; },
        release() { this.released = true; },
        finish() { for (const fn of [...listeners]) fn({ didJustFinish: true }); } };
      if (loadMs > 0) time.setTimeout(() => { if (!p.released) p.loaded = true; }, loadMs);
      players.push(p); return p;
    },
  };
  class TaggedPool extends Pool.AudioPlayerPool {
    constructor(create, options) {
      super(sound => {
        attempts.push([sound, time.now]);
        if (control.failing(sound)) throw Error('native player unavailable');
        return Object.assign(create(sound), { sound });
      }, options);
    }
  }
  const storage = { getItemAsync: async () => saved, setItemAsync: async () => {} };
  const { useGameAudio } = load('hooks/useGameAudio.ts', time, runtime,
    { 'expo-audio': audio, '../services/settingsStorage': storage, '../services/audioPlayers': { ...Pool, AudioPlayerPool: TaggedPool } }, logs);
  const props = { hand: null, connected: true, nextHandAt: undefined, inRoom: false, accountId: 'acct', entering: false };
  runtime.mount(() => useGameAudio(props.hand, 'a', props.connected, props.nextHandAt, props.inRoom, props.accountId, props.entering));
  const live = () => players.filter(p => !p.released);
  return { time, runtime, players, live, logs, attempts, control, sound: name => live().find(p => p.sound === name),
    get audio() { return runtime.result; }, set(next) { Object.assign(props, next); runtime.rerender(); } };
}
/** 50 ms steps with promise settling in between (the scheduler starts a sound after an async seek). */
async function play(h, ms) { for (let t = 0; t < ms; t += 50) { h.time.advance(Math.min(50, ms - t)); await h.runtime.flush(); } }
/** Lets the staged preparation (one player per task) finish. */
const settle = async h => { await h.runtime.flush(); await play(h, 50); };
const newHand = (extra = {}) => ({ id: 'h1', number: 1, revision: 0, street: 'preflop', board: [], players: [], payouts: [], actorId: 'b', deadline: null, legal: null, ...extra });
const action = (revision, kind, id = 'h1') => newHand({ id, revision, audioAction: { revision, kind } });
const plays = h => h.players.reduce((n, p) => n + p.plays, 0);

test('R2 C03 actual persistent audio hook: account null boundary, room change and reconnect report new restores', async () => {
 const timing=require(path.join(root,'apps/mobile/src/services/gameTiming.ts')).gameTiming;
 const oldRaf=globalThis.requestAnimationFrame;globalThis.requestAnimationFrame=fn=>{fn(0);return 0;};const rows=[];timing.configure({enabled:true,sink:e=>rows.push(e)});
 const h=harness();
 try{
  await h.runtime.flush();const hand=newHand({revision:3,street:'flop',board:['2s','3s','4s']});
  h.set({hand,connected:false,inRoom:true,accountId:'acctA'});await settle(h);
  const count=()=>rows.filter(e=>e.event==='client_board_restore').length;
  let n=count();await play(h,1000);assert.equal(count(),n,'repeated disconnected tick suppressed');
  // Same hook instance, as in App Screens: useRoom masks the old account room to null before its new effect.
  h.set({hand:null,inRoom:false,accountId:'acctB'});h.set({hand,inRoom:true});assert.equal(count(),n+2);n=count();
  h.set({connected:true});h.set({connected:false});assert.equal(count(),n+1);n=count();
  h.set({hand:newHand({id:'new-room-uuid',revision:3,board:['2s','3s','4s']})});assert.equal(count(),n+1);
 }finally{h.runtime.unmount();timing.configure({enabled:false});if(oldRaf)globalThis.requestAnimationFrame=oldRaf;else delete globalThis.requestAnimationFrame;}
});

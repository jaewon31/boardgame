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
  const native = { Platform: { OS: 'web' }, AppState: { currentState: 'active', addEventListener(_e, fn) { subscriptions.add(fn); return { remove() { subscriptions.delete(fn); } }; } } };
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
function harness({ saved = null, loadMs = 0, failCreate = 0, failMessage = 'native player unavailable' } = {}) {
  // 8-1: the UI click player (ui-click.wav) is listed apart from the game players (`clickPlayers`); every 7-2-2 count
  // below is about the game players.
  const time = fakeTime(), runtime = hookRuntime(), players = [], clickList = [], logs = [], attempts = [];
  const control = { failCreate, failClick: 0, failing: () => false };
  const audio = {
    setAudioModeAsync: async () => {},
    createAudioPlayer(source) {
      const click = String(source).endsWith('/ui-click.wav');
      if (!click && control.failCreate > 0) { control.failCreate--; throw Error(failMessage); }
      if (click && control.failClick > 0) { control.failClick--; throw Error(failMessage); }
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
      (String(source).endsWith('/ui-click.wav') ? clickList : players).push(p); return p;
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
  const writes = [];
  const storage = { getItemAsync: async () => saved, setItemAsync: async (_key, value) => { writes.push(JSON.parse(value)); } };
  const { useGameAudio } = load('hooks/useGameAudio.ts', time, runtime,
    { 'expo-audio': audio, '../services/settingsStorage': storage, '../services/audioPlayers': { ...Pool, AudioPlayerPool: TaggedPool } }, logs);
  const props = { hand: null, connected: true, nextHandAt: undefined, inRoom: false, accountId: 'acct', entering: false };
  runtime.mount(() => useGameAudio(props.hand, 'a', props.connected, props.nextHandAt, props.inRoom, props.accountId, props.entering));
  const live = () => players.filter(p => !p.released);
  return { time, runtime, players, clickList, live, logs, attempts, control, writes, sound: name => live().find(p => p.sound === name),
    get audio() { return runtime.result; }, set(next) { Object.assign(props, next); runtime.rerender(); } };
}
/** 50 ms steps with promise settling in between (the scheduler starts a sound after an async seek). */
async function play(h, ms) { for (let t = 0; t < ms; t += 50) { h.time.advance(Math.min(50, ms - t)); await h.runtime.flush(); } }
/** Lets the staged preparation (one player per task) finish. */
const settle = async h => { await h.runtime.flush(); await play(h, 50); };
const newHand = (extra = {}) => ({ id: 'h1', number: 1, revision: 0, street: 'preflop', board: [], players: [], payouts: [], actorId: 'b', deadline: null, legal: null, ...extra });
const action = (revision, kind, id = 'h1') => newHand({ id, revision, audioAction: { revision, kind } });
const plays = h => h.players.reduce((n, p) => n + p.plays, 0);

test('7-2-2 outside a room (login, home, friends): no sound player is created and no timer runs', async () => {
  const h = harness();
  await h.runtime.flush();
  await play(h, 10_000);
  assert.equal(h.players.length, 0, 'no player at app start');
  assert.ok(h.clickList.length <= 1, '8-1: besides, at most the one UI click player (no game player)');
  assert.deepEqual(h.time.intervals(), [], 'no 16 ms playback tick while idle');
  h.runtime.unmount();
  assert.equal(h.time.pending(), 0);
  assert.equal(h.runtime.subscriptions.size, 0);
});

test('7-2-2 entering a room creates the first-hand players at once and the rest staged, once; re-entry reuses them; logout releases them', async () => {
  const h = harness();
  await h.runtime.flush();
  h.set({ inRoom: true });
  // R722-03: only the first-hand sounds in the layout pass, never all 16 at once.
  assert.deepEqual(h.players.map(p => p.sound), GAME_SOUNDS.slice(0, FIRST_SOUNDS));
  assert.deepEqual(GAME_SOUNDS.slice(0, FIRST_SOUNDS), ['deal', 'myTurn']);
  await settle(h);
  assert.equal(h.players.length, 16);
  assert.deepEqual(h.players.map(p => p.sound), [...GAME_SOUNDS], 'first-hand sounds first, one player per sound');
  assert.deepEqual(new Set(GAME_SOUNDS), new Set(Object.keys(FILES)));
  h.players.forEach(p => assert.ok(p.source.endsWith('/' + FILES[p.sound] + '.wav'), p.sound));
  // Re-renders, reconnects and repeated room snapshots never create a second player.
  for (let i = 0; i < 10; i++) { h.set({ connected: i % 2 === 0 }); await h.runtime.flush(); }
  h.set({ connected: true });
  h.runtime.appState('background'); h.runtime.appState('active');
  await settle(h);
  assert.equal(h.players.length, 16, 'no duplicate creation');
  assert.deepEqual(h.time.intervals(), [], 'waiting room without a hand: no playback tick');
  // Leaving and re-entering five times (room or game): the same 16 players, no new asset load, nothing accumulates.
  for (let i = 0; i < 5; i++) {
    h.set({ inRoom: false, hand: null }); await h.runtime.flush();
    assert.equal(h.live().length, 16, 'kept after leaving (re-creating would load every asset again)');
    assert.deepEqual(h.time.intervals(), []);
    h.set({ inRoom: true }); await h.runtime.flush();
    h.set({ hand: newHand({ id: 'g' + i }) }); await settle(h);
  }
  assert.equal(h.players.length, 16, 'never re-created');
  // Logout / another account: everything of the previous session is released; the next room starts fresh.
  h.set({ inRoom: false, hand: null, accountId: 'other' });
  assert.equal(h.live().length, 0, 'account change releases every player');
  assert.ok(h.players.every(p => p.listeners === 0));
  assert.deepEqual(h.time.intervals(), []);
  h.set({ inRoom: true }); await settle(h);
  assert.equal(h.live().length, 16);
  assert.equal(h.players.length, 32);
  for (let i = 0; i < 5; i++) { h.set({ accountId: 'a' + i, inRoom: false }); h.set({ inRoom: true }); await settle(h); }
  assert.equal(h.live().length, 16, 'repeated login/logout never accumulates live players');
  h.runtime.unmount();
  assert.equal(h.live().length, 0);
  assert.equal(h.time.pending(), 0);
});

test('7-2-2 the first hand right after entering the room still plays its deal sound while the players are loading', async () => {
  const h = harness({ loadMs: 300 });
  await h.runtime.flush();
  h.set({ inRoom: true });                 // room entered: players are created and start loading
  h.set({ hand: newHand() });              // the first hand arrives at the same moment
  await h.runtime.flush();
  const deal = h.sound('deal');
  assert.equal(deal.plays, 0, 'not before the player is loaded');
  assert.deepEqual(h.time.intervals(), [16, 250], 'the tick runs while the cue waits for its player (250 = hand clock)');
  await play(h, 400);
  assert.equal(deal.plays, 1, 'played once loaded (within the cue\'s existing wait limit)');
  assert.ok(deal.playsAt[0] >= h.time.now - 400 + 300);
  assert.equal(h.players.length, 16, 'still one player per sound');
  deal.finish();
  await play(h, 100);
  assert.deepEqual(h.time.intervals(), [250], 'idle again once the sound is over');
  h.runtime.unmount();
});

test('7-2-2 a shown hand counts as being in a room even without the room flag', async () => {
  const h = harness();
  await h.runtime.flush();
  h.set({ hand: newHand({ id: 'pre', revision: 1 }) });
  await settle(h);
  assert.equal(h.players.length, 16);
  h.set({ hand: newHand() });
  await h.runtime.flush();
  assert.equal(h.sound('deal').plays, 1);
  h.runtime.unmount();
});

test('7-2-2 a sound requested outside a room (preview) creates exactly its own player and plays it', async () => {
  const h = harness();
  await h.runtime.flush();
  h.audio.preview('myTurn');
  await h.runtime.flush();
  assert.equal(h.players.length, 1);
  assert.ok(h.players[0].source.endsWith('/turn.wav'));
  assert.equal(h.players[0].plays, 1);
  h.audio.preview('myTurn');
  await h.runtime.flush();
  assert.equal(h.players.length, 1, 'reused, not created again');
  h.runtime.unmount();
  assert.equal(h.live().length, 0);
});

test('7-2-2 muted at entry creates nothing; switching the sound on prepares the players and the next cue plays', async () => {
  const h = harness({ saved: JSON.stringify({ level: 0.75, muted: true, gameEnabled: true, gains: {} }) });
  await h.runtime.flush();
  h.audio.prepareRoom();
  h.set({ inRoom: true, hand: newHand({ id: 'pre', revision: 1 }) });
  await h.runtime.flush();
  h.set({ hand: newHand() });
  await settle(h);
  assert.equal(h.players.length, 0, 'muted: no player, even with an entry request and game events');
  assert.deepEqual(h.time.intervals(), [250], 'only the existing hand clock');
  h.audio.setMuted(false);
  await settle(h);
  assert.equal(h.players.length, 16);
  h.set({ hand: action(1, 'check') });
  await h.runtime.flush();
  assert.equal(h.sound('check').plays, 1);
  assert.equal(h.sound('deal').plays, 0, 'the muted past is not replayed');
  h.runtime.unmount();
});

test('7-2-2 muting while the players load keeps them (no churn) and plays nothing until unmuted', async () => {
  const h = harness({ loadMs: 300 });
  await h.runtime.flush();
  h.set({ inRoom: true, hand: newHand({ id: 'pre', revision: 1 }) });
  await play(h, 100);
  h.audio.setMuted(true);
  await h.runtime.flush();
  h.set({ hand: newHand() });
  await play(h, 400);
  assert.equal(plays(h), 0, 'nothing plays while muted');
  for (let i = 0; i < 5; i++) { h.audio.setMuted(false); await h.runtime.flush(); h.audio.setMuted(true); await h.runtime.flush(); }
  assert.equal(h.players.length, 16, 'mute on/off never re-creates players');
  assert.equal(h.live().length, 16, 'and never releases them');
  assert.deepEqual(h.time.intervals(), [250]);
  h.audio.setMuted(false);
  await h.runtime.flush();
  h.set({ hand: action(1, 'call') });
  await h.runtime.flush();
  assert.equal(h.sound('call').plays, 1);
  h.runtime.unmount();
});

test('7-2-2 leaving the room or logging out while players load or a sound is starting: nothing stale plays, nothing is left running', async () => {
  // Left at once: the staged preparation stops (the first-hand players stay), the queued deal is dropped.
  const h = harness({ loadMs: 300 });
  await h.runtime.flush();
  h.set({ inRoom: true });
  h.set({ hand: newHand() });
  await h.runtime.flush();
  h.set({ hand: null, inRoom: false });
  await play(h, 1_000);
  assert.deepEqual(h.players.map(p => p.sound), ['deal', 'myTurn'], 'leaving stops the staged preparation');
  assert.equal(plays(h), 0, 'no late sound after leaving');
  assert.deepEqual(h.time.intervals(), []);
  assert.equal(h.time.pending(), 0, 'no load, preparation or tick timer survives the exit');
  h.set({ inRoom: true }); await settle(h);
  assert.equal(h.players.length, 16, 'the next entry completes it without re-creating the first two');
  // Logged out before the players finished loading: released, and nothing plays on them afterwards.
  const l = harness({ loadMs: 300 });
  await l.runtime.flush();
  l.set({ inRoom: true });
  l.set({ hand: newHand() });
  await l.runtime.flush();
  l.set({ hand: null, inRoom: false, accountId: null });
  await play(l, 1_000);
  assert.equal(l.live().length, 0);
  assert.equal(l.players.reduce((n, p) => n + p.plays + p.playedAfterRelease, 0), 0);
  assert.equal(l.time.pending(), 0);
  // A sound whose start (seek) is still pending when the room is left, then when the account changes.
  for (const change of [{ hand: null, inRoom: false }, { hand: null, inRoom: false, accountId: 'other' }]) {
    const g = harness();
    await g.runtime.flush();
    g.set({ inRoom: true });
    await settle(g);
    let release;
    g.sound('deal').seek = () => new Promise(r => { release = r; });
    g.set({ hand: newHand() });
    await g.runtime.flush();
    const deal = g.sound('deal');
    g.set(change);
    release();
    await play(g, 200);
    assert.equal(deal.plays, 0, 'the pending start never plays');
    assert.equal(deal.playedAfterRelease, 0);
    assert.equal(g.live().length, change.accountId ? 0 : 16);
    assert.equal(g.time.pending(), 0);
    // The next room plays normally (reused players after leaving, fresh ones after an account change).
    deal.seek = null;
    g.set({ inRoom: true });
    await g.runtime.flush();
    g.set({ hand: newHand({ id: 'h2' }) });
    await settle(g);
    assert.equal(g.live().length, 16);
    assert.equal(g.sound('deal').plays, 1);
    assert.equal(g.players.length, change.accountId ? 32 : 16);
    g.runtime.unmount();
  }
  h.runtime.unmount(); l.runtime.unmount();
});

test('FT-BUG-032 create_failed masks credentials and e-mail in the native error text; the rest of the text stays', async () => {
  const fake = ['eyJhbGciOiJIUzI1NiJ9.FAKE_PAYLOAD.FAKE_SIG', 'FAKE_BEARER_VALUE', 'FAKE_REFRESH_VALUE', 'sb_secret_FAKE', 'fake.user@example.invalid'];
  const h = harness({ failCreate: 1, failMessage: `load failed jwt=${fake[0]} Authorization: Bearer ${fake[1]} refresh_token=${fake[2]} ${fake[3]} ${fake[4]}` });
  await h.runtime.flush();
  h.set({ inRoom: true });
  await settle(h);
  const failed = h.logs.filter(([, l]) => l.phase === 'create_failed');
  assert.equal(failed.length, 1);
  const text = failed[0][1].error;
  for (const value of fake) assert.ok(!text.includes(value), value);
  assert.match(text, /^Error: load failed /, 'error kind and the non-secret text are kept');
  h.runtime.unmount();
});

test('7-2-2 a player that fails to be created once is retried after its back-off, within the cue\'s wait, and plays', async () => {
  const h = harness({ failCreate: 1 });
  await h.runtime.flush();
  h.set({ inRoom: true });
  await settle(h);
  assert.equal(h.players.length, 15, 'the failed one is not kept');
  assert.equal(h.sound('deal'), undefined);
  h.set({ hand: newHand() });
  await h.runtime.flush();
  await play(h, RETRY_FIRST_MS + 50);
  assert.equal(h.players.length, 16);
  const deal = h.sound('deal');
  assert.ok(deal.source.endsWith('/deal-user.wav'));
  assert.equal(deal.plays, 1, 'deal plays on the re-created player');
  assert.deepEqual(h.logs.filter(([, l]) => l.phase === 'create_failed').map(([level, l]) => [level, l.sound, l.error]), [['warn', 'deal', 'Error: native player unavailable']]);
  assert.deepEqual(h.logs.filter(([, l]) => l.phase === 'create_recovered').map(([, l]) => [l.sound, l.attempts]), [['deal', 1]]);
  h.runtime.unmount();
});

// ---- R722-01 creation failures never reach React; retries are bounded ------------------------------------------------
test('R722-01 seventeen consecutive creation failures at room entry (Codex repro): no exception, bounded retries, later sounds play', async () => {
  const h = harness({ failCreate: 17 });
  await h.runtime.flush();
  // The same moment as the review: room joined and the first hand arrive together, every creation fails.
  assert.doesNotThrow(() => { h.set({ inRoom: true }); h.set({ hand: newHand() }); });
  await h.runtime.flush();
  await play(h, 1_000);
  assert.ok(h.audio && typeof h.audio.setMuted === 'function', 'the hook keeps rendering');
  const deal = h.attempts.filter(([s]) => s === 'deal').length;
  assert.ok(deal <= 2, `deal tried ${deal} times while its cue waited (not every 16 ms tick)`);
  assert.equal(h.control.failCreate, 0, 'all 17 failures were consumed');
  assert.deepEqual(h.time.intervals(), [250], 'the stale cue was dropped and the tick stopped');
  // The next actions (the failure is gone): their players are created on use, they play.
  for (const [r, kind] of [[1, 'check'], [2, 'call']]) {
    h.set({ hand: action(r, kind) }); await play(h, RETRY_FIRST_MS + 50);
    assert.equal(h.sound(kind).plays, 1, kind);
    h.sound(kind).finish(); await h.runtime.flush();
  }
  assert.equal(new Set(h.live().map(p => p.sound)).size, h.live().length, 'one player per sound');
  assert.ok(h.logs.filter(([, l]) => l.phase === 'create_failed').length <= 16, 'one warning per sound per failure streak');
  h.runtime.unmount();
  assert.equal(h.time.pending(), 0);
  assert.equal(h.live().length, 0);
});

test('R722-01 one sound failing permanently: the other sounds play, its retries back off (no 16 ms loop), one warning', async () => {
  const h = harness();
  h.control.failing = sound => sound === 'deal';
  await h.runtime.flush();
  h.set({ inRoom: true }); await settle(h);
  assert.equal(h.players.length, 15);
  // A minute of hands: a deal cue every 10 s, an action every second.
  for (let s = 0; s < 60; s++) {
    const id = 'h' + Math.floor(s / 10);
    h.set({ hand: s % 10 === 0 ? newHand({ id }) : action(s % 10, s % 2 ? 'check' : 'call', id) });
    await play(h, 1_000);
    const kind = s % 10 === 0 ? null : s % 2 ? 'check' : 'call';
    if (kind) { assert.ok(h.sound(kind).plays >= 1); h.sound(kind).finish(); await h.runtime.flush(); }
  }
  assert.equal(h.sound('deal'), undefined);
  assert.deepEqual([h.sound('check').plays, h.sound('call').plays], [30, 24], 'every other sound played: not blocked by the failing one');
  const deal = h.attempts.filter(([s]) => s === 'deal');
  assert.ok(deal.length <= 7, `deal creation attempts in 60 s: ${deal.length}`);
  for (let i = 1; i < deal.length; i++) assert.ok(deal[i][1] - deal[i - 1][1] >= RETRY_FIRST_MS, 'never retried before its back-off');
  assert.equal(h.logs.filter(([, l]) => l.phase === 'create_failed').length, 1, 'logged once, not per retry');
  h.runtime.unmount();
  assert.equal(h.time.pending(), 0);
});

test('R722-01 every sound failing permanently: the table keeps working, attempts are bounded; once creation works again sounds return', async () => {
  const h = harness();
  h.control.failing = () => true;
  await h.runtime.flush();
  h.set({ inRoom: true });
  for (let s = 0; s < 120; s++) {
    const id = 'h' + Math.floor(s / 10);
    assert.doesNotThrow(() => h.set({ hand: s % 10 === 0 ? newHand({ id }) : action(s % 10, 'check', id) }));
    await play(h, 500);
  }
  assert.equal(h.players.length, 0);
  assert.ok(h.attempts.length <= 16 * 7, `attempts in 60 s for 16 sounds: ${h.attempts.length}`);
  await play(h, 100);
  assert.deepEqual(h.time.intervals(), [250], 'no tick left running for cues that cannot play');
  assert.equal(h.logs.filter(([, l]) => l.phase === 'create_failed').length, 16, 'one warning per sound');
  // Creation works again: within the back-off cap the next action sound plays again.
  h.control.failing = () => false;
  let played = 0;
  for (let s = 0; s < 2 * RETRY_MAX_MS / 1_000 && !played; s++) { h.set({ hand: action(1_000 + s, 'check') }); await play(h, 1_000); played = h.sound('check')?.plays ?? 0; h.sound('check')?.finish(); }
  assert.equal(played, 1, 'recovered');
  assert.ok(h.logs.some(([, l]) => l.phase === 'create_recovered' && l.sound === 'check'));
  h.runtime.unmount();
  assert.equal(h.time.pending(), 0);
});

test('R722-01 failing creation during logout, unmount and muting: nothing pending, no stale failure carried to the next account', async () => {
  const h = harness();
  h.control.failing = () => true;
  await h.runtime.flush();
  h.set({ inRoom: true, hand: newHand() });
  await h.runtime.flush();
  h.audio.setMuted(true);
  await play(h, 1_000);
  const muted = h.attempts.length;
  await play(h, 5_000);
  assert.equal(h.attempts.length, muted, 'muted: no creation attempt');
  h.audio.setMuted(false);
  await h.runtime.flush();
  h.set({ inRoom: false, hand: null, accountId: 'other' });
  assert.equal(h.time.pending(), 0, 'logout: no preparation or tick timer left');
  h.control.failing = () => false;
  h.set({ inRoom: true });
  assert.deepEqual(h.players.map(p => p.sound), ['deal', 'myTurn'], 'the new account is not held back by the old back-off');
  await settle(h);
  assert.equal(h.live().length, 16);
  h.control.failing = () => true;
  h.set({ accountId: 'third', inRoom: false }); h.set({ inRoom: true });
  h.runtime.unmount();
  assert.equal(h.time.pending(), 0, 'unmount during a failing preparation leaves nothing');
  assert.equal(h.live().length, 0);
});

// ---- R722-02/03 preparation starts with the entry request, staged -----------------------------------------------------
test('R722-02 the entry request starts loading (nothing created synchronously); a slow player is ready for the first hand', async () => {
  const h = harness({ loadMs: 800 });
  await h.runtime.flush();
  h.audio.prepareRoom(); h.set({ entering: true });   // the request: room status connecting
  assert.equal(h.players.length, 0, 'the request itself creates nothing (no cost on the tap)');
  await h.runtime.flush();
  h.time.advance(1);
  assert.deepEqual(h.players.map(p => p.sound), ['deal'], 'deal first, in the next task');
  await play(h, 400);                       // request and join take 400 ms
  assert.equal(h.players.length, 16);
  h.set({ inRoom: true, entering: false });
  h.set({ hand: newHand() });               // first hand right away
  await play(h, 500);
  assert.equal(h.sound('deal').plays, 1, '800 ms load: plays because loading began at the request');
  assert.equal(h.players.length, 16);
  h.runtime.unmount();
});

/** The app's entry request: `prepareRoom` with the room status going to connecting in the same render (as App.tsx). */
const request = h => { h.audio.prepareRoom(); h.set({ entering: true }); };
/** Players created after `ms` more ms; the creation attempts and pending timers that remain. */
async function after(h, ms) { const before = h.attempts.length; await play(h, ms); return { attempts: h.attempts.length - before, pending: h.time.pending() }; }

test('R722-R2-01 entry refused after some players were created: the rest are never created, nothing stays scheduled', async () => {
  const h = harness();
  await h.runtime.flush();
  request(h);
  h.time.advance(1); h.time.advance(1); h.time.advance(1);     // three staged creations
  const created = h.players.map(p => p.sound);
  assert.deepEqual(created, ['deal', 'myTurn', 'check']);
  h.set({ entering: false });                                   // server error: no such room / closed
  assert.deepEqual(await after(h, 5_000), { attempts: 0, pending: 0 }, 'no creation and no scheduled step after the failure');
  assert.deepEqual(h.players.map(p => p.sound), created, 'kept for the account, nothing added');
  assert.equal(h.live().length, 3);
  // Entering again: only the missing players are created; the kept ones are reused.
  const kept = [...h.players];
  request(h);
  h.set({ entering: false, inRoom: true });                     // joined
  await settle(h);
  assert.equal(h.players.length, 16, 'completed to 16 in total');
  kept.forEach((p, i) => assert.equal(h.players[i], p, 'the first three are the same objects'));
  assert.deepEqual(h.players.map(p => p.sound), [...GAME_SOUNDS]);
  h.set({ hand: newHand() }); await h.runtime.flush();
  assert.equal(h.sound('deal').plays, 1, 'the game plays normally');
  h.runtime.unmount();
  assert.equal(h.time.pending(), 0);
});

test('R722-R2-01 entry cancelled before the first creation and in the middle of the staged creation', async () => {
  // Before: the user cancels in the same moment; the first step never runs.
  const b = harness();
  await b.runtime.flush();
  request(b);
  b.set({ entering: false });                                   // "연결 취소"
  assert.deepEqual(await after(b, 5_000), { attempts: 0, pending: 0 });
  assert.equal(b.players.length, 0, 'nothing created');
  b.runtime.unmount();
  // Middle: some players created, then cancel.
  const m = harness();
  await m.runtime.flush();
  request(m);
  for (let i = 0; i < 7; i++) m.time.advance(1);
  assert.equal(m.players.length, 7);
  m.set({ entering: false });
  assert.deepEqual(await after(m, 5_000), { attempts: 0, pending: 0 });
  assert.equal(m.players.length, 7, 'no creation after the cancel');
  assert.equal(m.live().length, 7, 'created players stay for the account');
  m.runtime.unmount();
  assert.equal(m.live().length, 0);
});

test('R722-R2-01 a request the room client did not start (already busy or refused at once) does not keep creating', async () => {
  const h = harness();
  await h.runtime.flush();
  h.audio.prepareRoom();                                        // room.enter returned without connecting
  h.set({});
  assert.deepEqual(await after(h, 5_000), { attempts: 0, pending: 0 });
  assert.equal(h.players.length, 0);
  h.runtime.unmount();
});

test('R722-R2-01 consecutive requests: an earlier request ending does not stop a later one; a joined room keeps its preparation', async () => {
  // A fails, B starts right after: B completes.
  const h = harness();
  await h.runtime.flush();
  request(h); h.time.advance(1); h.time.advance(1);
  h.set({ entering: false });                                   // A refused
  await play(h, 100);
  assert.equal(h.players.length, 2);
  request(h);                                                   // B
  h.time.advance(1);
  h.set({ entering: true });                                    // a late reply for A changes nothing while B is in flight
  h.set({ entering: false, inRoom: true });                     // B joined
  await settle(h);
  assert.equal(h.players.length, 16, 'B prepared everything');
  // While A is in flight a second tap (B) is not started by the room client; A then joins: everything is prepared.
  const j = harness();
  await j.runtime.flush();
  request(j); j.time.advance(1);
  request(j);                                                   // B tapped while A connects (the room client ignores it)
  j.time.advance(1);
  j.set({ entering: false, inRoom: true });                     // A joined
  await settle(j);
  assert.equal(j.players.length, 16);
  // A joined room, then an old request's cleanup (status error with the room still shown) does not stop it.
  const k = harness();
  await k.runtime.flush();
  request(k); k.time.advance(1);
  k.set({ entering: false, inRoom: true });
  k.time.advance(1);
  k.set({ entering: true }); k.set({ entering: false });        // reconnect blip while in the room
  await settle(k);
  assert.equal(k.players.length, 16, 'the room keeps its preparation');
  for (const x of [h, j, k]) { x.runtime.unmount(); assert.equal(x.time.pending(), 0); assert.equal(x.live().length, 0); }
});

test('R722-R2-01 a successful entry completes the preparation; account change or unmount during a request leaves nothing', async () => {
  const s = harness();
  await s.runtime.flush();
  request(s);
  await play(s, 100);                                           // request in flight long enough for every step
  assert.equal(s.players.length, 16);
  s.set({ entering: false, inRoom: true });
  await settle(s);
  assert.equal(s.players.length, 16, 'nothing extra on join');
  s.runtime.unmount();
  // Logout while the request is in flight.
  const l = harness();
  await l.runtime.flush();
  request(l); l.time.advance(1); l.time.advance(1);
  l.set({ accountId: null, entering: false });
  assert.deepEqual(await after(l, 5_000), { attempts: 0, pending: 0 });
  assert.equal(l.live().length, 0, 'released');
  l.runtime.unmount();
  // Unmount while the request is in flight.
  const u = harness();
  await u.runtime.flush();
  request(u); u.time.advance(1);
  u.runtime.unmount();
  assert.deepEqual(await after(u, 5_000), { attempts: 0, pending: 0 });
  assert.equal(u.live().length, 0);
  // Muted right after the request: the staged preparation stops.
  const m = harness();
  await m.runtime.flush();
  request(m); m.time.advance(1); m.audio.setMuted(true);
  assert.deepEqual(await after(m, 5_000), { attempts: 0, pending: 0 });
  assert.equal(m.players.length, 1);
  m.runtime.unmount();
});

// ---- Normal playback paths (restored: these two 7-2-2 tests were lost when the R722 tests were added) ------------------
test('7-2-2 in a game the 16 ms tick runs only while a sound is queued or playing, and comes back for the next one', async () => {
  const h = harness();
  await h.runtime.flush();
  h.set({ inRoom: true, hand: newHand({ id: 'pre', revision: 1 }) });
  await settle(h);
  assert.deepEqual(h.time.intervals(), [250], 'quiet table: only the hand clock');
  h.set({ hand: newHand() });
  await h.runtime.flush();
  assert.deepEqual(h.time.intervals(), [16, 250], 'tick while the deal plays');
  h.sound('deal').finish();
  await h.runtime.flush();
  assert.deepEqual(h.time.intervals(), [250]);
  for (let r = 1; r <= 5; r++) {
    h.set({ hand: action(r, r % 2 ? 'check' : 'call') });
    await h.runtime.flush();
    assert.deepEqual(h.time.intervals(), [16, 250], 'restarted, and only one tick timer');
    h.sound(r % 2 ? 'check' : 'call').finish();
    await h.runtime.flush();
    assert.deepEqual(h.time.intervals(), [250], 'stopped again');
  }
  assert.equal(h.sound('check').plays, 3);
  assert.equal(h.sound('call').plays, 2);
  // Background and back, five times: players kept, no tick in the background, nothing replayed.
  for (let i = 0; i < 5; i++) { h.runtime.appState('background'); assert.deepEqual(h.time.intervals(), []); h.runtime.appState('active'); await h.runtime.flush(); }
  assert.equal(h.players.length, 16);
  assert.equal(h.live().length, 16);
  assert.equal(h.sound('check').plays, 3);
  h.runtime.unmount();
  assert.equal(h.live().length, 0, 'unmount releases the players');
  assert.ok(h.players.every(p => p.listeners === 0), 'and their listeners');
  assert.equal(h.time.pending(), 0);
  assert.equal(h.runtime.subscriptions.size, 0);
});

test('7-2-2 unmount while a sound plays and the tick runs leaves no timer, player or listener', async () => {
  const h = harness();
  await h.runtime.flush();
  h.set({ inRoom: true, hand: newHand({ id: 'pre', revision: 1 }) });
  h.set({ hand: newHand() });
  await h.runtime.flush();
  assert.deepEqual(h.time.intervals(), [16, 250]);
  h.runtime.unmount();
  assert.equal(h.time.pending(), 0);
  assert.equal(h.live().length, 0);
  assert.ok(h.players.every(p => p.listeners === 0));
});

// ---- AudioScheduler with its own tick timer ------------------------------------------------------------------------
const { AudioScheduler, RESULT_YIELD_MS, TICK_MS } = require(path.join(root, 'apps/mobile/src/services/audioScheduler.ts'));
const { soundCatalog, defaultSoundGains } = require(path.join(root, 'apps/mobile/src/services/soundCatalog.ts'));
function scheduler({ timer = true, loaded = true } = {}) {
  const time = fakeTime(0), played = [], ends = new Map(), starts = { n: 0 }, volumes = [];
  const players = Object.fromEntries(Object.keys(soundCatalog).map(sound => [sound, { isLoaded: loaded, pause() {}, seekTo: () => Promise.resolve(),
    set volume(v) { volumes.push([sound, time.now, v]); }, get volume() { return 0; }, play() { played.push([sound, time.now]); } }]));
  const s = new AudioScheduler({ player: x => players[x], gain: x => defaultSoundGains[x], error() {},
    onEnd: (x, done) => { ends.set(x, done); return () => ends.delete(x); } }, () => time.now,
    timer ? { start: (fn, ms) => { starts.n++; return time.setInterval(fn, ms); }, stop: id => time.clearInterval(id) } : undefined);
  s.setEnabled(true);
  return { s, time, played, ends, starts, players, volumes };
}
const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
async function run(a, ms) { for (let t = 0; t < ms; t += 4) { a.time.advance(4); await flush(); } }

test('7-2-2 scheduler: no timer while idle; one timer however many cues arrive; stops when done; restarts', async () => {
  const a = scheduler();
  assert.deepEqual(a.time.intervals(), []);
  a.s.enqueue([{ id: '1', sound: 'deal' }]); a.s.enqueue([{ id: '2', sound: 'check' }, { id: '3', sound: 'myTurn' }]);
  await flush();
  assert.deepEqual(a.time.intervals(), [TICK_MS]);
  assert.equal(a.starts.n, 1, 'never two tick timers');
  a.ends.get('deal')(); a.ends.get('check')();
  assert.deepEqual(a.time.intervals(), [TICK_MS], 'still one sound playing');
  a.ends.get('myTurn')();
  assert.deepEqual(a.time.intervals(), [], 'stopped as soon as nothing waits or plays');
  a.s.enqueue([{ id: '4', sound: 'fold' }]);
  await flush();
  assert.deepEqual(a.played.map(x => x[0]), ['deal', 'check', 'myTurn', 'fold']);
  assert.deepEqual(a.time.intervals(), [TICK_MS], 'restarted for the next cue');
  a.s.setEnabled(false);
  assert.deepEqual(a.time.intervals(), [], 'mute / background / disconnect stops it');
  a.s.setEnabled(true);
  a.s.enqueue([{ id: '5', sound: 'fold' }]);
  await flush();
  a.s.dispose();
  assert.equal(a.time.pending(), 0, 'dispose stops it');
  a.s.enqueue([{ id: '6', sound: 'fold' }]);
  assert.equal(a.time.pending(), 0, 'nothing restarts after dispose');
});

test('7-2-2 scheduler: result order and the 400 ms yield keep their timing with the self-driven tick', async () => {
  const times = [];
  for (const timer of [false, true]) {
    const a = scheduler({ timer });
    const drive = timer ? ms => run(a, ms) : async ms => { for (let t = 0; t < ms; t += 4) { a.time.advance(4); a.s.tick(); await flush(); } };
    a.s.enqueue([{ id: 'c', sound: 'call' }]);
    await flush();
    a.s.enqueue([{ id: 'p', sound: 'potCollect' }, { id: 'v', sound: 'victory' }]);
    await drive(RESULT_YIELD_MS + 40);
    a.ends.get('potCollect')();
    await drive(40);
    times.push(a.played.map(([s, t]) => `${s}@${t}`));
    if (timer) {
      a.ends.get('victory')();
      assert.deepEqual(a.time.intervals(), []);
    }
  }
  const order = x => x.map(v => v.split('@')[0]);
  assert.deepEqual(order(times[1]), ['call', 'potCollect', 'victory']);
  assert.deepEqual(order(times[1]), order(times[0]));
  // The pot starts on the first 16 ms tick at or after the 400 ms yield (manual 4 ms ticks start it at 400).
  const pot = v => Number(v.find(x => x.startsWith('potCollect')).split('@')[1]);
  assert.ok(pot(times[1]) >= RESULT_YIELD_MS && pot(times[1]) < RESULT_YIELD_MS + TICK_MS, `pot at ${pot(times[1])}`);
});

test('7-2-2 scheduler: a cue waiting for an unloaded player keeps the tick until it plays or goes stale', async () => {
  const a = scheduler({ loaded: false });
  a.s.enqueue([{ id: 'd', sound: 'deal' }]);
  await run(a, 200);
  assert.deepEqual(a.played, []);
  assert.deepEqual(a.time.intervals(), [TICK_MS]);
  a.players.deal.isLoaded = true;
  await run(a, 20);
  assert.equal(a.played.length, 1, 'plays as soon as loaded');
  const b = scheduler({ loaded: false });
  b.s.enqueue([{ id: 'd', sound: 'deal' }]);
  await run(b, soundCatalog.deal.maxWaitMs + 40);
  assert.deepEqual(b.played, [], 'stale after the existing wait limit (unchanged policy)');
  assert.deepEqual(b.time.intervals(), [], 'and the tick stops');
});

test('7-2-2 scheduler: the shuffle fade still updates every tick and the window end stops the timer', async () => {
  const a = scheduler();
  a.s.enqueue([{ id: 's', sound: 'shuffle', endAt: 1000 }]);
  await run(a, 500);
  const fades = a.volumes.filter(([s]) => s === 'shuffle');
  assert.ok(fades.length >= 500 / TICK_MS - 2, `volume updated per tick (${fades.length})`);
  await run(a, 600);
  assert.deepEqual(a.time.intervals(), [], 'window end finishes the shuffle and stops the tick');
});

test('7-2-2 scheduler without a timer (manual tick, existing callers) never starts one', async () => {
  const a = scheduler({ timer: false });
  a.s.enqueue([{ id: '1', sound: 'deal' }]);
  await flush();
  assert.equal(a.starts.n, 0);
  assert.equal(a.time.pending(), 0);
  assert.equal(a.s.ticking, false);
});

test('R722-01 scheduler: a port whose player throws or is missing never throws to the caller and blocks no other lane', async () => {
  for (const broken of [() => { throw Error('create failed'); }, () => undefined]) {
    const a = scheduler();
    const real = a.s['port'].player;
    let asked = 0;
    a.s['port'].player = x => x === 'deal' ? (asked++, broken()) : real(x);
    assert.doesNotThrow(() => a.s.enqueue([{ id: 'd', sound: 'deal' }, { id: 'c', sound: 'myTurn' }, { id: 'p', sound: 'potCollect' }]));
    await run(a, 40);
    assert.deepEqual(a.played.map(x => x[0]).sort(), ['myTurn', 'potCollect'], 'the other lanes play');
    assert.doesNotThrow(() => { a.s.tick(); a.s.refreshVolumes(); a.s.cancel(); });
    await run(a, soundCatalog.deal.maxWaitMs + 40);
    assert.deepEqual(a.time.intervals(), [], 'the unavailable cue goes stale as before and the tick stops');
    assert.ok(asked > 0);
  }
});

// ---- 8-1 (FT-ANIM-017 / FT-ANIM-019): the UI click inside the real useGameAudio ----
// The hook configures the shared UiClick (same module instance as here); its player comes from the same expo-audio stub,
// tagged by its asset (ui-click.wav). A "press" is warm() at press-in then play() at press, as the shared buttons do.
const uiSound = require(path.join(root, 'apps/mobile/src/services/uiSound.ts'));
const clickPlayers = h => h.clickList;
const gamePlayers = h => h.players;
async function press(h) { h.time.advance(200); uiSound.warmUiClick(); await h.runtime.flush(); return uiSound.playUiClick(); }
const clicks = h => clickPlayers(h).reduce((n, p) => n + p.plays, 0);
async function uiHarness(options) { uiSound.uiClick.release(); uiSound.uiClick.clock = () => Date.now(); const h = harness(options); await h.runtime.flush(); uiSound.uiClick.clock = () => h.time.now; return h; }

test('8-1 home / login / lobby (no room, no connection): a button click plays; only its own player exists, no game player, no idle timer', async () => {
  const h = await uiHarness();
  h.set({ connected: false });
  assert.equal(h.players.length, 0, 'no game player at app start (7-2-2)');
  assert.equal(clickPlayers(h).length, 1, 'only the one click player, prepared once the settings are loaded');
  assert.deepEqual(h.time.intervals(), [], 'no timer left running');
  assert.equal(await press(h), true, 'the first press of the session already clicks');
  assert.equal(clickPlayers(h).length, 1);
  assert.equal(gamePlayers(h).length, 0, 'the 16 game players are not created outside a room');
  for (let i = 0; i < 5; i++) await press(h);
  assert.equal(clicks(h), 6);
  assert.equal(clickPlayers(h).length, 1, 'one click player, reused');
  assert.deepEqual(h.time.intervals(), [], 'a click never starts the game playback tick');
  assert.equal(h.audio.uiEnabled, true, 'default on (no saved setting)');
  h.runtime.unmount();
  assert.ok(clickPlayers(h).every(p => p.released), 'unmount frees the click player');
  assert.equal(h.time.pending(), 0);
});

test('8-1 master / game / UI switches: each category stops only itself; master off silences both; master on restores both', async () => {
  const h = await uiHarness();
  h.set({ inRoom: true, hand: newHand() });
  await settle(h);
  const gameBefore = () => gamePlayers(h).reduce((n, p) => n + p.plays, 0);
  // Game off: clicks still play, game cues do not.
  h.audio.setGameEnabled(false); h.runtime.rerender();
  assert.equal(await press(h), true, 'game off: UI click still plays');
  const g0 = gameBefore();
  h.set({ hand: action(1, 'call') }); await play(h, 300);
  assert.equal(gameBefore(), g0, 'game off: no game sound');
  h.audio.setGameEnabled(true); h.runtime.rerender();
  // UI off: game cues play, clicks do not; a click still sounding is paused at once.
  await press(h);
  const p = clickPlayers(h)[0], pausesBefore = p.pauses;
  h.audio.setUiEnabled(false);
  assert.ok(p.pauses > pausesBefore, 'UI off stops the sounding click immediately');
  h.runtime.rerender();
  assert.equal(await press(h), false, 'UI off: no click');
  h.set({ hand: action(2, 'raise') }); await play(h, 300);
  assert.ok(gameBefore() > g0, 'UI off: game sound still plays');
  h.audio.setUiEnabled(true); h.runtime.rerender();
  assert.equal(await press(h), true);
  // Master off: nothing; master on: both categories as they were (UI on, game on).
  h.audio.setMuted(true); h.runtime.rerender();
  assert.equal(await press(h), false, 'master off: no click');
  const g1 = gameBefore();
  h.set({ hand: action(3, 'bet') }); await play(h, 300);
  assert.equal(gameBefore(), g1, 'master off: no game sound');
  h.audio.setMuted(false); h.runtime.rerender();
  assert.equal(await press(h), true, 'master on: UI restored');
  h.set({ hand: action(4, 'check') }); await play(h, 300);
  assert.ok(gameBefore() > g1, 'master on: game restored');
  assert.equal(h.audio.gameEnabled, true); assert.equal(h.audio.uiEnabled, true);
  // Master level 0 counts as off for clicks too.
  h.audio.setLevel(0); h.runtime.rerender();
  assert.equal(await press(h), false);
  h.runtime.unmount();
});

test('8-1 the UI setting is saved with the others and restored; older saves without it keep their values and default UI to on', async () => {
  // Older save (7-5): no uiEnabled → on; the other values are kept, nothing is reset.
  let h = await uiHarness({ saved: JSON.stringify({ level: 0.5, muted: false, gameEnabled: false, gains: { fold: 0.3 } }) });
  assert.equal(h.audio.uiEnabled, true);
  assert.equal(h.audio.level, 0.5); assert.equal(h.audio.gameEnabled, false); assert.equal(h.audio.gains.fold, 0.3);
  h.audio.setUiEnabled(false); h.runtime.rerender(); await h.runtime.flush();
  const last = h.writes.at(-1);
  assert.equal(last.uiEnabled, false);
  assert.equal(last.gameEnabled, false); assert.equal(last.level, 0.5); assert.equal(last.gains.fold, 0.3);
  h.runtime.unmount();
  // Restart with that save: UI stays off, and a press creates no audio at all.
  h = await uiHarness({ saved: JSON.stringify(last) });
  assert.equal(h.audio.uiEnabled, false);
  assert.equal(await press(h), false);
  assert.equal(h.players.length, 0, 'UI off: no click player is ever created');
  h.runtime.unmount();
  // Muted save: no click and no player either.
  h = await uiHarness({ saved: JSON.stringify({ level: 0.75, muted: true, gameEnabled: true, uiEnabled: true }) });
  assert.equal(await press(h), false);
  assert.equal(h.players.length, 0, 'muted: no audio object');
  h.runtime.unmount();
  // Invalid stored value: ignored (default on).
  h = await uiHarness({ saved: JSON.stringify({ uiEnabled: 'no' }) });
  assert.equal(h.audio.uiEnabled, true);
  h.runtime.unmount();
});

test('8-1 background, return, reconnect and account change: the click stops, nothing is replayed, the player is released per account', async () => {
  const h = await uiHarness();
  await press(h);
  const p = clickPlayers(h)[0];
  const pauses = p.pauses, plays = p.plays;
  h.runtime.appState('background');
  assert.ok(p.pauses > pauses, 'background stops the click');
  assert.equal(await press(h), false, 'no click in the background');
  h.runtime.appState('active');
  await play(h, 500);
  assert.equal(p.plays, plays, 'return to the foreground replays no past click');
  assert.equal(await press(h), true);
  // Reconnects / room snapshots do not affect UI clicks and never play one by themselves.
  const n = clicks(h);
  for (let i = 0; i < 4; i++) { h.set({ connected: i % 2 === 1 }); await h.runtime.flush(); }
  h.set({ inRoom: true, hand: newHand() }); await settle(h);
  assert.equal(clicks(h), n, 'state changes and renders never click');
  // Account change: released; the next account's first press creates a new one.
  h.set({ inRoom: false, hand: null, accountId: 'other' });
  assert.equal(p.released, true);
  assert.equal(await press(h), true);
  assert.equal(clickPlayers(h).length, 2);
  h.runtime.unmount();
});

test('8-1 a failing click player never breaks the hook or the game sounds', async () => {
  const h = await uiHarness();
  uiSound.uiClick.release();
  h.control.failClick = 2; // the click player's next creations throw
  assert.doesNotThrow(() => uiSound.warmUiClick());
  assert.equal(uiSound.playUiClick(), false);
  h.set({ inRoom: true, hand: newHand() }); await settle(h);
  assert.equal(gamePlayers(h).length, 16, 'game players unaffected');
  h.runtime.unmount();
});

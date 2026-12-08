// Test-only preload (FT-BUG-028): stretches every timer to imitate a slow or loaded machine, so a test that
// relies on fixed waiting times shows itself. It never ships with the product and is not part of `npm test`.
//   node --import ./test/support/slow-timers.mjs --test test/mobile-client.test.ts
// SLOW_TIMERS_FACTOR (default 3) multiplies each delay; SLOW_TIMERS_JITTER_MS (default 30) adds 0..N ms at random.
const factor = Number(process.env.SLOW_TIMERS_FACTOR ?? 3);
const jitter = Number(process.env.SLOW_TIMERS_JITTER_MS ?? 30);
const stretch = ms => Math.max(0, Number(ms) || 0) * factor + Math.random() * jitter;
const { setTimeout: originalTimeout, setInterval: originalInterval } = globalThis;
globalThis.setTimeout = (fn, ms, ...args) => originalTimeout(fn, stretch(ms), ...args);
globalThis.setInterval = (fn, ms, ...args) => originalInterval(fn, stretch(ms), ...args);

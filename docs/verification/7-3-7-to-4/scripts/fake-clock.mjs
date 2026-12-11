// Verification-only preload (7-3-7 + 7-4, FT-TEST-015): shifts Date.now() so that the process starts at FAKE_NOW (epoch ms)
// and then runs at real speed. Timers (setTimeout/performance.now) are untouched. The product's day boundary (lobby.ts today())
// reads Date.now(), so this moves only the wall clock the server sees. Used with: node --import <file URL of this file> ...
const base = Number(process.env.FAKE_NOW);
if (base) {
  const real = Date.now.bind(Date), start = real();
  Date.now = () => base + (real() - start);
}

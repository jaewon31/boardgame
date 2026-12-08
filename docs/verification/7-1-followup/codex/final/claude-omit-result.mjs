// Test-only loader: owed results are never recorded (forces the 30 s test-timeout path of process-restart).
import { registerHooks } from 'node:module';
registerHooks({ load(url, context, next) { const r = next(url, context); if (url.endsWith('/src/lobby.ts')) { const a = 'const resultOwed = (room: Room) => !!room.hand?.complete && room.scoredHandId !== room.hand.id;'; const s = String(r.source); if (!s.includes(a)) throw new Error('mutation target missing'); return { ...r, source: s.replace(a, 'const resultOwed = (room: Room) => false;') }; } return r; } });

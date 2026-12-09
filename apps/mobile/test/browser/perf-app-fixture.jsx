// LOCAL MEASUREMENT ONLY (7-2-1, FT-BUG-029). Bundled exclusively by scripts/measure-client-render.cjs; never
// imported by the app. Renders the real App.tsx (account entry, home, friends, profile, records, lobby, game):
// the harness replaces only `authClient` (a local Supabase stand-in, no network) and `serverUrl` (local server)
// at bundle time. Counters are injected into the bundle text by the harness, not here.
import { createRoot } from 'react-dom/client';
import App from '../../App';

const root = createRoot(document.getElementById('root'));
root.render(<App />);
// 7-2-2 lifecycle measurement: root unmount (resources left behind afterwards are reported by the harness).
window.__perfUnmount = () => root.unmount();

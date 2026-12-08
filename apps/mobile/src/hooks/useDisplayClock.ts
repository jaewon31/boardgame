import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

/**
 * FT-BUG-029: time-dependent display values (for example whole seconds left) that re-render the caller only when
 * they change. `view(now)` must return plain JSON values computed from `now` (and other current render inputs).
 * The value is always computed at render time with the current time, so a re-render caused by anything else never
 * shows a stale tick. A 250 ms check redraws as soon as the displayed value would differ; while nothing changes
 * (no countdown running) there is no re-render at all. In the background nothing is redrawn; coming back to the
 * foreground redraws at once with the current time.
 */
export function useDisplayClock<T>(view: (now: number) => T, periodMs = 250): T {
  const [, redraw] = useState(0);
  const shown = view(Date.now());
  const latest = useRef({ view, shown: '' });
  useLayoutEffect(() => { latest.current = { view, shown: JSON.stringify(shown) }; });
  useEffect(() => {
    const timer = setInterval(() => {
      if (AppState.currentState !== 'active') return;
      const now = Date.now();
      if (JSON.stringify(latest.current.view(now)) !== latest.current.shown) redraw(now);
    }, periodMs);
    const sub = AppState.addEventListener('change', state => { if (state === 'active') redraw(Date.now()); });
    return () => { clearInterval(timer); sub.remove(); };
  }, [periodMs]);
  return shown;
}

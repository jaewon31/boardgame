import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/** OS "reduce motion" setting (live). Motion only: game timing, turn limits and the next-hand wait never depend on it. */
export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then(v => { if (mounted) setReduced(v); });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => { mounted = false; subscription.remove(); };
  }, []);
  return reduced;
}

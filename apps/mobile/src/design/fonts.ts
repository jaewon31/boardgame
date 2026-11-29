import { useEffect, useState } from 'react';
import { loadAsync } from 'expo-font';

// Local files only (assets/fonts, SIL OFL 1.1). Names must match tokens.nativeFontFamily / displayFont().
// Hangul is intentionally not bundled on native: iOS/Android Korean system fonts are used by glyph fallback.
export const nativeFontFiles = {
  'TMInter-Regular': require('../../assets/fonts/TMInter-Regular.otf'),
  'TMInter-Medium': require('../../assets/fonts/TMInter-Medium.otf'),
  'TMInter-SemiBold': require('../../assets/fonts/TMInter-SemiBold.otf'),
  'TMInter-Bold': require('../../assets/fonts/TMInter-Bold.otf'),
  'TMDisplay-Regular': require('../../assets/fonts/LibreBaskerville-Regular.ttf'),
};
let pending: Promise<void> | undefined;
export function loadDesignFonts(): Promise<void> {
  return pending ??= loadAsync(nativeFontFiles).catch(() => undefined);
}
/** Native waits for the local faces (typically well under 100 ms). On failure or after 2.5 s it proceeds with OS fonts. */
export function useDesignFonts(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => { if (live) setReady(true); }, 2500);
    void loadDesignFonts().finally(() => { clearTimeout(timer); if (live) setReady(true); });
    return () => { live = false; clearTimeout(timer); };
  }, []);
  return ready;
}

import { useEffect } from 'react';
import * as SplashScreen from 'expo-splash-screen';
// Keep the native A2 launch surface until the first usable app frame is ready.
void SplashScreen.preventAutoHideAsync().catch(() => undefined);
export function useBrandSplash(ready: boolean) {
  useEffect(() => { if (ready) void SplashScreen.hideAsync().catch(() => undefined); }, [ready]);
}

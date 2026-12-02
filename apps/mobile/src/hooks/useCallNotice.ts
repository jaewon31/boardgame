import { useEffect, useState } from 'react';
import * as settingsStorage from '../services/settingsStorage';

// FT-UI-018 (6-4-6, user decision): the unconditional-call warning shows on this device's first call reservation only.
// Stored on the device (no server or DB): '1' once seen. Kept in memory too, so a storage failure never repeats it in a session.
export const CALL_NOTICE_KEY = 'table-call-notice';
export const CALL_NOTICE_MS = 5_000;
let seenInMemory: boolean | null = null;

export function useCallNoticeOnce() {
  const [seen, setSeen] = useState<boolean | null>(seenInMemory);
  useEffect(() => {
    if (seenInMemory !== null) return;
    let alive = true;
    void settingsStorage.getItemAsync(CALL_NOTICE_KEY).then(v => { seenInMemory = seenInMemory || v === '1'; if (alive) setSeen(seenInMemory); })
      .catch(() => { seenInMemory = seenInMemory ?? false; if (alive) setSeen(seenInMemory); });
    return () => { alive = false; };
  }, []);
  return {
    /** True until this device has shown the warning once. */
    first: seen !== true,
    markSeen() { seenInMemory = true; setSeen(true); void settingsStorage.setItemAsync(CALL_NOTICE_KEY, '1').catch(() => {}); },
  };
}

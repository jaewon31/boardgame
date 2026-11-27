/** Device-local display preference. It never changes the selected chips or any server state. */
export const BETTING_UNIT_KEY = 'table-betting-unit';
export interface UnitStorage { getItemAsync(key: string): Promise<string | null>; setItemAsync(key: string, value: string): Promise<void> }
export function createBettingUnitStore(storage: UnitStorage) {
  let inBB = false; // existing default: chips
  let changed = false;
  let loading: Promise<void> | undefined;
  let writes = Promise.resolve();
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach(fn => fn());
  return {
    get: () => inBB,
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    load() {
      return loading ??= storage.getItemAsync(BETTING_UNIT_KEY).then(value => {
        // A late native read must not override a user's selection made since mounting.
        if (!changed) { inBB = value === 'bb'; notify(); }
      }).catch(() => { /* unavailable/corrupt local settings: keep the default or user's selection */ });
    },
    set(value: boolean) {
      changed = true;
      inBB = value;
      notify();
      // Serialize writes across screen unmount/remount; the latest choice always wins.
      writes = writes.then(() => storage.setItemAsync(BETTING_UNIT_KEY, value ? 'bb' : 'chips')).catch(() => {});
    },
    flushed: () => writes,
  };
}

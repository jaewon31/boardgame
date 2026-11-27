import * as storage from '../services/settingsStorage';
import { createBettingUnitStore } from '../services/bettingUnit';
import { useEffect, useSyncExternalStore } from 'react';
const unit = createBettingUnitStore(storage);
export function useBettingUnit(): [boolean, (next: boolean | ((previous: boolean) => boolean)) => void] {
  const inBB = useSyncExternalStore(unit.subscribe, unit.get, unit.get);
  useEffect(() => { void unit.load(); }, []);
  return [inBB, next => unit.set(typeof next === 'function' ? next(unit.get()) : next)];
}

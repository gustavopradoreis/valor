import { useSyncExternalStore } from 'react';
import type { DemoAdapter } from './adapter';
import type { DemoState } from './types';

export function useDemoState(adapter: DemoAdapter): DemoState {
  return useSyncExternalStore(adapter.subscribe, adapter.getState, adapter.getState);
}

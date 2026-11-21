import { useSyncExternalStore } from 'react';
import { isRunning, type QaRun, type QaRuns } from './runs.ts';

export type QaRunsApi = Pick<QaRuns, 'start' | 'stop' | 'reset'> & {
  runs: readonly QaRun[];
  latest: QaRun | null;
  isRunning: boolean;
};

export function useQaRuns(store: QaRuns): QaRunsApi {
  const runs = useSyncExternalStore(store.subscribe, store.getRuns);
  const latest = runs.at(-1) ?? null;
  return { runs, latest, isRunning: isRunning(latest), start: store.start, stop: store.stop, reset: store.reset };
}

import { useCallback, useState } from 'react';
import { readSnapshots, writeSnapshots, type EvalSnapshot } from './snapshots.ts';

export function useSnapshots(bundleId: string) {
  const [snapshots, setSnapshots] = useState(() => readSnapshots(window.localStorage, bundleId));
  const [loadedFor, setLoadedFor] = useState(bundleId);
  if (loadedFor !== bundleId) {
    setLoadedFor(bundleId);
    setSnapshots(readSnapshots(window.localStorage, bundleId));
  }

  const update = useCallback(
    (next: EvalSnapshot[]) => {
      writeSnapshots(window.localStorage, bundleId, next);
      setSnapshots(next);
    },
    [bundleId],
  );

  const save = useCallback((snapshot: EvalSnapshot) => update([snapshot, ...snapshots]), [snapshots, update]);
  const remove = useCallback((id: string) => update(snapshots.filter((s) => s.id !== id)), [snapshots, update]);

  return { snapshots, save, remove };
}

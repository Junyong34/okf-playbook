import type { Options } from '@okf/retrieve.ts';
import type { OutcomeMap, SettingSummary } from '@okf/evaluate.ts';

export type EvalScope = 'all' | 'tune' | 'holdout';

export type EvalSnapshot = {
  id: string;
  savedAt: number;
  memo: string;
  scope: EvalScope;
  options: Options;
  summary: SettingSummary;
  outcomes: OutcomeMap;
};

export type SnapshotStorage = Pick<Storage, 'getItem' | 'setItem'>;

const keyOf = (bundleId: string) => `okf-eval-snapshots:${bundleId}`;

const isSnapshot = (v: unknown): v is EvalSnapshot =>
  typeof v === 'object' && v !== null && typeof (v as EvalSnapshot).id === 'string' && typeof (v as EvalSnapshot).savedAt === 'number' && typeof (v as EvalSnapshot).outcomes === 'object';

const withScoring = (s: EvalSnapshot): EvalSnapshot => ({ ...s, options: { ...s.options, scoring: s.options.scoring ?? 'bigram' } });

export function readSnapshots(storage: SnapshotStorage, bundleId: string): EvalSnapshot[] {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(keyOf(bundleId)) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter(isSnapshot).map(withScoring) : [];
  } catch {
    return [];
  }
}

export function writeSnapshots(storage: SnapshotStorage, bundleId: string, snapshots: EvalSnapshot[]): void {
  storage.setItem(keyOf(bundleId), JSON.stringify(snapshots));
}

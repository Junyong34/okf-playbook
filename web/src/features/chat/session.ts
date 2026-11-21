import type { QaRuns } from '../qa/runs.ts';
import { loadHistory, saveHistory, toChatTurn, type ChatTurn, type HistoryStorage } from './history.ts';

export type ChatSession = Pick<QaRuns, 'start' | 'stop'> & {
  getTurns: () => readonly ChatTurn[];
  subscribe: (listener: () => void) => () => void;
  clear: () => void;
};

export type ChatSessionDeps = {
  runs: QaRuns;
  storage: HistoryStorage;
  bundleId: string;
};

export function isTurnRunning(turn: ChatTurn | null | undefined): boolean {
  return turn?.phase === 'streaming';
}

export function createChatSession({ runs, storage, bundleId }: ChatSessionDeps): ChatSession {
  let restored: readonly ChatTurn[] = loadHistory(storage, bundleId);
  const compute = (): readonly ChatTurn[] => [...restored, ...runs.getRuns().map(toChatTurn)];
  let turns = compute();
  let savedShape = shapeOf(runs);
  const listeners = new Set<() => void>();

  const emit = () => {
    turns = compute();
    for (const listener of listeners) listener();
  };
  const save = () => saveHistory(storage, bundleId, turns);

  runs.subscribe(() => {
    emit();
    const shape = shapeOf(runs);
    if (shape !== savedShape) {
      savedShape = shape;
      save();
    }
  });

  const clear = () => {
    restored = [];
    runs.reset();
    emit();
    save();
  };

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };

  return { getTurns: () => turns, subscribe, start: runs.start, stop: runs.stop, clear };
}

function shapeOf(runs: QaRuns): string {
  return runs.getRuns().map((run) => `${run.id}:${run.phase}`).join(',');
}

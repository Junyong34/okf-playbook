import type { QaRun, RunPhase } from '../qa/runs.ts';
import type { GenerationError, Refusal } from '../../../../shared/claude/types.ts';

export const HISTORY_KEY = 'okf.chat.v1';
export const HISTORY_VERSION = 1;
export const HISTORY_LIMIT = 50;

export type ChatTurn = {
  id: string;
  question: string;
  phase: RunPhase;
  text: string;
  refusal: Refusal | null;
  error: GenerationError | null;
  startedAt: number;
  finishedAt: number | null;
  providedPaths: string[];
};

export type HistoryStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

type Stored = { version: typeof HISTORY_VERSION; bundles: Record<string, ChatTurn[]> };

export function toChatTurn(run: QaRun): ChatTurn {
  return {
    id: run.id,
    question: run.input.question,
    phase: run.phase,
    text: run.text,
    refusal: run.result?.refusal ?? null,
    error: run.error,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
    providedPaths: run.prepared.assembled.record.providedPaths,
  };
}

const isTurn = (value: unknown): value is ChatTurn => {
  const turn = value as ChatTurn | null;
  return typeof turn === 'object' && turn !== null
    && typeof turn.id === 'string'
    && typeof turn.question === 'string'
    && typeof turn.phase === 'string'
    && typeof turn.text === 'string'
    && typeof turn.startedAt === 'number'
    && Array.isArray(turn.providedPaths);
};

function readAll(storage: HistoryStorage): Stored['bundles'] {
  try {
    const raw = storage.getItem(HISTORY_KEY);
    if (raw === null) return {};
    const parsed = JSON.parse(raw) as Partial<Stored> | null;
    if (parsed?.version !== HISTORY_VERSION || typeof parsed.bundles !== 'object' || parsed.bundles === null) return {};
    return parsed.bundles;
  } catch {
    return {};
  }
}

export function loadHistory(storage: HistoryStorage, bundleId: string): ChatTurn[] {
  const turns = readAll(storage)[bundleId];
  if (!Array.isArray(turns)) return [];
  return turns.filter(isTurn).map((turn) =>
    turn.phase === 'streaming' ? { ...turn, phase: 'stopped', finishedAt: turn.finishedAt ?? turn.startedAt } : turn,
  );
}

export function saveHistory(storage: HistoryStorage, bundleId: string, turns: readonly ChatTurn[]): void {
  const bundles = readAll(storage);
  if (turns.length === 0) delete bundles[bundleId];
  else bundles[bundleId] = turns.slice(-HISTORY_LIMIT);
  try {
    if (Object.keys(bundles).length === 0) storage.removeItem(HISTORY_KEY);
    else storage.setItem(HISTORY_KEY, JSON.stringify({ version: HISTORY_VERSION, bundles } satisfies Stored));
  } catch {
  }
}

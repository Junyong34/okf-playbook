import { ask, type Asked } from '../../../../src/okf/ask.ts';
import { checkAnswer, type AnswerCheck } from '../../../../src/okf/answer.ts';
import {
  assessAllMode,
  buildAgentModelRequest,
  buildAllModelRequest,
  buildModelRequest,
  buildTocModelRequest,
  type AllModeAssessment,
  type Assembled,
  type RetrievalMode,
  type VoiceGuide,
} from '../../../../src/okf/request.ts';
import type { Options as RetrievalOptions } from '../../../../src/okf/retrieve.ts';
import type { Bundle } from '../../../../src/okf/types.ts';
import { toAgentApiRequest, toApiRequest } from '../../../../shared/claude/apiRequest.ts';
import { estimateRunCost, type CostEstimate, type GenerationSettings } from '../../../../shared/claude/models.ts';
import { noAnswerErrorOf, toClientError } from '../../../../shared/claude/protocol.ts';
import type {
  AgentStreamEvent,
  ApiRequestPreview,
  Explore,
  Generate,
  GenerationError,
  GenerationResult,
  StopReason,
  TokenUsage,
  TurnUsageRecord,
} from '../../../../shared/claude/types.ts';

export type { RetrievalOptions };

export type RunBundle = { bundle: Bundle; answerFormat: string | null; voice: VoiceGuide | null };

export type QaInput = {
  bundleId: string;
  question: string;
  mode?: RetrievalMode;
  retrieval: RetrievalOptions;
  voiceEnabled: boolean;
  generation: GenerationSettings;
};

export type PreparedRun =
  | {
      mode: 'search';
      asked: Asked;
      assembled: Assembled;
      apiRequest: ApiRequestPreview | null;
    }
  | {
      mode: 'all';
      all: AllModeAssessment;
      assembled: Assembled;
      apiRequest: ApiRequestPreview | null;
    }
  | {
      mode: 'toc';
      assembled: Assembled;
      apiRequest: ApiRequestPreview | null;
    }
  | {
      mode: 'agent';
      assembled: Assembled;
      apiRequest: ApiRequestPreview | null;
    };

export type RunPhase = 'streaming' | 'exploring' | 'done' | 'stopped' | 'error' | 'assembled' | 'skipped';

export type ExplorationStep =
  | { kind: 'turn'; turn: number; text: string }
  | { kind: 'tool-use'; turn: number; id: string; name: string; input: unknown }
  | { kind: 'tool-result'; turn: number; toolUseId: string; name: string; output: string; isError: boolean }
  | {
      kind: 'turn-end';
      turn: number;
      usage: TokenUsage;
      servedModel: string;
      fallbackUsed: boolean;
      stopReason: StopReason;
    };

export type QaRun = {
  id: string;
  input: QaInput;
  startedAt: number;
  finishedAt: number | null;
  prepared: PreparedRun;
  phase: RunPhase;
  text: string;
  result: GenerationResult | null;
  check: AnswerCheck | null;
  error: GenerationError | null;
  trace: ExplorationStep[];
  turns: TurnUsageRecord[];
  readPaths: string[];
  seenPaths: string[];
};

export type StartOptions = {
  dryRun?: boolean;
};

export type QaRunsDeps = {
  generate: Generate;
  explore?: Explore;
  clock?: () => number;
  newId?: () => string;
};

export type QaRuns = {
  getRuns: () => readonly QaRun[];
  subscribe: (listener: () => void) => () => void;
  start: (source: RunBundle, input: QaInput, options?: StartOptions) => Promise<void>;
  stop: () => void;
  reset: () => void;
};

export type CacheState = 'cold' | 'warm' | 'none';

export type EfficiencyRanking = {
  rank: number;
  tokenConsumptionRank: number;
  durationRank: number;
  totalTokens: number;
  durationMs: number;
  groupSize: number;
  score: number;
  cacheState: CacheState;
  hallucinated: boolean;
  reason: string;
  tokenReason: string;
  durationReason: string;
};

export type RunComparisonExport = {
  id: string;
  question: string;
  mode: RetrievalMode;
  cacheState: CacheState;
  efficiencyRank: number | null;
  tokenConsumptionRank: number | null;
  durationRank: number | null;
  conceptLabel: string;
  conceptCount: number;
  turns: number;
  totalInputTokens: number | null;
  totalTokens: number | null;
  usage: TokenUsage | null;
  estimatedCostUsd: number | null;
  highTierApplied: boolean;
  servedModel: string | null;
  fallbackUsed: boolean;
  durationMs: number | null;
  phase: RunPhase;
  citationCheck: AnswerCheck | null;
  citationSummary: string;
  text: string;
};

export function isRunning(run: QaRun | null | undefined): boolean {
  return run?.phase === 'streaming' || run?.phase === 'exploring';
}

export function providedPathsOf(run: QaRun): string[] {
  if (run.prepared.mode === 'toc' || run.prepared.mode === 'agent') {
    return run.result?.readPaths ?? run.readPaths;
  }
  return run.prepared.assembled.record.providedPaths;
}

export function conceptCountLabel(run: QaRun): { label: string; count: number } {
  if (run.prepared.mode === 'all') {
    return { label: '전체 개념', count: run.prepared.all.conceptCount };
  }
  if (run.prepared.mode === 'toc' || run.prepared.mode === 'agent') {
    return { label: '읽은 개념', count: providedPathsOf(run).length };
  }
  return { label: '고른 개념', count: run.prepared.asked.picks.length };
}

export function sumTurnsUsage(turns: readonly TurnUsageRecord[]): TokenUsage {
  return turns.reduce(
    (acc, t) => ({
      input: acc.input + t.usage.input,
      output: acc.output + t.usage.output,
      cacheRead: acc.cacheRead + t.usage.cacheRead,
      cacheWrite: acc.cacheWrite + t.usage.cacheWrite,
    }),
    { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  );
}

export function runUsageOf(run: QaRun): TokenUsage | null {
  if (run.result) return run.result.usage;
  if (run.turns.length > 0) return sumTurnsUsage(run.turns);
  return null;
}

export function firstTurnUsageOf(run: QaRun): TokenUsage | null {
  const turns = run.result?.turns && run.result.turns.length > 0 ? run.result.turns : run.turns;
  if (turns.length > 0) return turns[0].usage;
  if (run.result) return run.result.usage;
  return null;
}

export function runCacheStateOf(run: QaRun): CacheState {
  const first = firstTurnUsageOf(run);
  if (!first) return 'none';
  if (first.cacheRead === 0 && first.cacheWrite === 0) return 'none';
  return first.cacheRead >= first.cacheWrite ? 'warm' : 'cold';
}

export function totalInputTokensOf(usage: TokenUsage): number {
  return usage.input + usage.cacheWrite + usage.cacheRead;
}

export function totalTokensOf(usage: TokenUsage): number {
  return totalInputTokensOf(usage) + usage.output;
}

function normalizeMetric(value: number, min: number, max: number): number {
  return max === min ? 0 : (value - min) / (max - min);
}

function competitionRanks<T extends { id: string }>(
  items: readonly T[],
  valueOf: (item: T) => number,
  direction: 'asc' | 'desc',
): Map<string, number> {
  const sorted = [...items].sort((a, b) => {
    const diff = valueOf(a) - valueOf(b);
    return direction === 'asc' ? diff : -diff;
  });
  const map = new Map<string, number>();
  let prevValue: number | null = null;
  let prevRank = 0;
  for (let i = 0; i < sorted.length; i++) {
    const val = valueOf(sorted[i]);
    const rank = prevValue !== null && val === prevValue ? prevRank : i + 1;
    map.set(sorted[i].id, rank);
    prevValue = val;
    prevRank = rank;
  }
  return map;
}

function formatDurationBrief(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(1)}초`;
}

const CACHE_GROUP_LABEL: Record<CacheState, string> = {
  cold: 'Cold',
  warm: 'Warm',
  none: '캐시 없음',
};

export function rankRunsByEfficiency(runs: readonly QaRun[]): Map<string, EfficiencyRanking> {
  const groups = new Map<
    string,
    Array<{
      id: string;
      cacheState: CacheState;
      hallucinated: boolean;
      unknownCount: number;
      costUsd: number;
      durationMs: number;
      uncitedCount: number;
      totalInput: number;
      totalTokens: number;
    }>
  >();

  for (const run of runs) {
    if (run.phase !== 'done' || run.result?.refusal || run.finishedAt === null) continue;
    const cost = runCostOf(run);
    const usage = runUsageOf(run);
    if (!cost || !usage) continue;
    const cacheState = runCacheStateOf(run);
    const key = `${run.input.question.trim()}\0${cacheState}`;
    const unknownCount = run.check?.unknownCitations.length ?? 0;
    const uncitedCount = run.check?.uncitedSentences.length ?? 0;
    const entry = {
      id: run.id,
      cacheState,
      hallucinated: unknownCount > 0,
      unknownCount,
      costUsd: cost.usd,
      durationMs: Math.max(0, run.finishedAt - run.startedAt),
      uncitedCount,
      totalInput: totalInputTokensOf(usage),
      totalTokens: totalTokensOf(usage),
    };
    const bucket = groups.get(key);
    if (bucket) bucket.push(entry);
    else groups.set(key, [entry]);
  }

  const rankings = new Map<string, EfficiencyRanking>();
  for (const entries of groups.values()) {
    if (entries.length < 2) continue;
    const minCost = Math.min(...entries.map((e) => e.costUsd));
    const maxCost = Math.max(...entries.map((e) => e.costUsd));
    const minDuration = Math.min(...entries.map((e) => e.durationMs));
    const maxDuration = Math.max(...entries.map((e) => e.durationMs));
    const minUncited = Math.min(...entries.map((e) => e.uncitedCount));
    const maxUncited = Math.max(...entries.map((e) => e.uncitedCount));

    const tokenRanks = competitionRanks(entries, (e) => e.totalTokens, 'desc');
    const durationRanks = competitionRanks(entries, (e) => e.durationMs, 'asc');

    const scored = entries.map((e) => ({
      ...e,
      score:
        0.5 * normalizeMetric(e.costUsd, minCost, maxCost) +
        0.3 * normalizeMetric(e.durationMs, minDuration, maxDuration) +
        0.2 * normalizeMetric(e.uncitedCount, minUncited, maxUncited),
    }));

    scored.sort((a, b) => {
      if (a.hallucinated !== b.hallucinated) return a.hallucinated ? 1 : -1;
      if (a.score !== b.score) return a.score - b.score;
      if (a.costUsd !== b.costUsd) return a.costUsd - b.costUsd;
      if (a.durationMs !== b.durationMs) return a.durationMs - b.durationMs;
      return a.totalInput - b.totalInput;
    });

    const groupSize = scored.length;
    for (let i = 0; i < groupSize; i++) {
      const item = scored[i];
      const rank = i + 1;
      const tokenConsumptionRank = tokenRanks.get(item.id) ?? groupSize;
      const durationRank = durationRanks.get(item.id) ?? groupSize;
      const cacheLabel = CACHE_GROUP_LABEL[item.cacheState];
      const reason = item.hallucinated
        ? `지어낸 인용 ${item.unknownCount}건으로 하위 배치 (같은 질문 · ${cacheLabel} ${groupSize}건 중 ${rank}위)`
        : `같은 질문 · ${cacheLabel} ${groupSize}건 중 종합 ${rank}위 (지어낸 인용 없음 우선, 비용 50% · 소요 30% · 미인용 20%)`;
      const tokenReason = `같은 질문 · ${cacheLabel} ${groupSize}건 중 토큰 많이 소모된 순 ${tokenConsumptionRank}위 (총 ${item.totalTokens.toLocaleString('en-US')}토큰)`;
      const durationReason = `같은 질문 · ${cacheLabel} ${groupSize}건 중 시간 빠른 순 ${durationRank}위 (${formatDurationBrief(item.durationMs)})`;
      rankings.set(item.id, {
        rank,
        tokenConsumptionRank,
        durationRank,
        totalTokens: item.totalTokens,
        durationMs: item.durationMs,
        groupSize,
        score: item.score,
        cacheState: item.cacheState,
        hallucinated: item.hallucinated,
        reason,
        tokenReason,
        durationReason,
      });
    }
  }

  return rankings;
}

export function runTurnsCountOf(run: QaRun): number {
  if (run.turns.length > 0) return run.turns.length;
  if (run.result?.turns && run.result.turns.length > 0) return run.result.turns.length;
  return run.result ? 1 : 0;
}

export function runCostOf(run: QaRun): CostEstimate | null {
  const turns = run.result?.turns && run.result.turns.length > 0 ? run.result.turns : run.turns;
  if (turns.length > 0) return estimateRunCost(turns);
  return run.result ? estimateRunCost([run.result]) : null;
}

export function formatCostUsd(usd: number): string {
  return usd >= 1 ? `$${usd.toFixed(2)}` : `$${usd.toFixed(4)}`;
}

export function citationSummaryOf(run: QaRun): {
  label: string;
  variant: 'success' | 'error' | 'warning' | 'info' | 'neutral';
} {
  if (!run.check) return { label: '-', variant: 'neutral' };
  if (run.check.unknownCitations.length > 0) {
    return { label: `지어낸 인용 ${run.check.unknownCitations.length}`, variant: 'error' };
  }
  if (run.check.uncitedSentences.length > 0) {
    return { label: `미인용 ${run.check.uncitedSentences.length}`, variant: 'neutral' };
  }
  if (run.check.noEvidence) {
    return { label: '근거 없음', variant: 'info' };
  }
  return { label: 'OK', variant: 'success' };
}

export function toComparisonExport(runs: readonly QaRun[]): RunComparisonExport[] {
  const rankings = rankRunsByEfficiency(runs);
  return runs.map((run) => {
    const concepts = conceptCountLabel(run);
    const cost = runCostOf(run);
    const citation = citationSummaryOf(run);
    const usage = runUsageOf(run);
    const cacheState = runCacheStateOf(run);
    const turns = runTurnsCountOf(run);
    const lastTurn = run.turns.at(-1);
    const servedModel = run.result?.servedModel ?? lastTurn?.servedModel ?? null;
    const fallbackUsed = run.result?.fallbackUsed ?? run.turns.some((t) => t.fallbackUsed);
    const durationMs =
      run.finishedAt !== null && run.phase !== 'assembled' && run.phase !== 'skipped'
        ? run.finishedAt - run.startedAt
        : null;
    const ranking = rankings.get(run.id);
    return {
      id: run.id,
      question: run.input.question,
      mode: run.prepared.mode,
      cacheState,
      efficiencyRank: ranking?.rank ?? null,
      tokenConsumptionRank: ranking?.tokenConsumptionRank ?? null,
      durationRank: ranking?.durationRank ?? null,
      conceptLabel: concepts.label,
      conceptCount: concepts.count,
      turns,
      totalInputTokens: usage ? totalInputTokensOf(usage) : null,
      totalTokens: usage ? totalTokensOf(usage) : null,
      usage,
      estimatedCostUsd: cost ? cost.usd : null,
      highTierApplied: cost?.highTierApplied ?? false,
      servedModel,
      fallbackUsed,
      durationMs,
      phase: run.phase,
      citationCheck: run.check,
      citationSummary: citation.label,
      text: run.text,
    };
  });
}

function mergeUnique(existing: readonly string[], incoming: readonly string[]): string[] {
  if (incoming.length === 0) return [...existing];
  const next = [...existing];
  for (const item of incoming) {
    if (!next.includes(item)) next.push(item);
  }
  return next;
}

function outcomeOf(
  result: GenerationResult,
  providedPaths: string[],
): Pick<QaRun, 'phase' | 'text' | 'result' | 'check' | 'error'> {
  const error = noAnswerErrorOf(result);
  return {
    phase: error ? 'error' : 'done',
    text: result.text,
    result,
    check: error || result.refusal ? null : checkAnswer(result.text, providedPaths),
    error,
  };
}

let sequence = 0;
const defaultId = () => `run-${Date.now().toString(36)}-${(sequence++).toString(36)}`;

function prepare(source: RunBundle, input: QaInput, now: Date): PreparedRun {
  const mode = input.mode ?? 'search';
  const voice = input.voiceEnabled ? source.voice : null;
  if (mode === 'all') {
    const all = assessAllMode(source.bundle, input.bundleId);
    const assembled = buildAllModelRequest(source.bundle, input.question, {
      bundleId: input.bundleId,
      answerFormat: source.answerFormat,
      voice,
      now,
    });
    return {
      mode: 'all',
      all,
      assembled,
      apiRequest: assembled.request ? toApiRequest(assembled.request, input.generation) : null,
    };
  }
  if (mode === 'toc') {
    const assembled = buildTocModelRequest(source.bundle, input.question, {
      answerFormat: source.answerFormat,
      voice,
      now,
    });
    return {
      mode: 'toc',
      assembled,
      apiRequest: assembled.request ? toAgentApiRequest(assembled.request, input.generation, 'toc') : null,
    };
  }
  if (mode === 'agent') {
    const assembled = buildAgentModelRequest(source.bundle, input.question, {
      answerFormat: source.answerFormat,
      voice,
      now,
    });
    return {
      mode: 'agent',
      assembled,
      apiRequest: assembled.request ? toAgentApiRequest(assembled.request, input.generation, 'agent') : null,
    };
  }
  const asked = ask(source.bundle, input.question, input.retrieval, now);
  const assembled = buildModelRequest(source.bundle, input.question, asked.picks, {
    answerFormat: source.answerFormat,
    voice,
    now,
  });
  return {
    mode: 'search',
    asked,
    assembled,
    apiRequest: assembled.request ? toApiRequest(assembled.request, input.generation) : null,
  };
}

export function createQaRuns({ generate, explore, clock = Date.now, newId = defaultId }: QaRunsDeps): QaRuns {
  let runs: readonly QaRun[] = [];
  let controller: AbortController | null = null;
  const listeners = new Set<() => void>();

  const set = (next: readonly QaRun[]) => {
    runs = next;
    for (const listener of listeners) listener();
  };
  const update = (id: string, patch: (run: QaRun) => QaRun) => {
    if (runs.some((run) => run.id === id)) set(runs.map((run) => (run.id === id ? patch(run) : run)));
  };

  const stop = () => {
    controller?.abort();
    controller = null;
  };

  const start = (source: RunBundle, input: QaInput, options: StartOptions = {}): Promise<void> => {
    stop();
    const startedAt = clock();
    const prepared = prepare(source, input, new Date(startedAt));
    const request = prepared.assembled.request;
    const id = newId();
    const isExploreMode = prepared.mode === 'toc' || prepared.mode === 'agent';
    const base: QaRun = {
      id,
      input: { ...input, mode: prepared.mode },
      startedAt,
      finishedAt: null,
      prepared,
      phase: isExploreMode ? 'exploring' : 'streaming',
      text: '',
      result: null,
      check: null,
      error: null,
      trace: [],
      turns: [],
      readPaths: [],
      seenPaths: [],
    };

    if (request === null || options.dryRun) {
      set([...runs, { ...base, phase: request === null ? 'skipped' : 'assembled', finishedAt: startedAt }]);
      return Promise.resolve();
    }

    if (prepared.mode === 'toc' || prepared.mode === 'agent') {
      const mode = prepared.mode;
      if (!explore) {
        set([
          ...runs,
          {
            ...base,
            phase: 'error',
            error: toClientError(new Error('탐색 실행기가 설정되지 않았습니다.')),
            finishedAt: clock(),
          },
        ]);
        return Promise.resolve();
      }
      const abort = new AbortController();
      controller = abort;
      set([...runs, base]);

      let currentTurn = 0;

      const onEvent = (event: AgentStreamEvent) => {
        update(id, (run) => {
          if (event.type === 'turn_start') {
            const prevTurn = currentTurn || (run.turns.at(-1)?.turn ?? Math.max(1, event.turn - 1));
            currentTurn = event.turn;
            if (run.text !== '') {
              return {
                ...run,
                text: '',
                trace: [...run.trace, { kind: 'turn', turn: prevTurn, text: run.text }],
              };
            }
            return run;
          }
          if (event.type === 'text') {
            return { ...run, text: run.text + event.delta };
          }
          if (event.type === 'tool_use') {
            return {
              ...run,
              trace: [
                ...run.trace,
                { kind: 'tool-use', turn: event.turn, id: event.id, name: event.name, input: event.input },
              ],
            };
          }
          if (event.type === 'tool_result') {
            const readPaths = mergeUnique(run.readPaths, event.readPaths ?? []);
            const seenPaths = mergeUnique(run.seenPaths, event.seenPaths ?? []).filter((p) => !readPaths.includes(p));
            return {
              ...run,
              readPaths,
              seenPaths,
              trace: [
                ...run.trace,
                {
                  kind: 'tool-result',
                  turn: event.turn,
                  toolUseId: event.toolUseId,
                  name: event.name,
                  output: event.output,
                  isError: event.isError,
                },
              ],
            };
          }
          if (event.type === 'turn_end') {
            const { type: _type, ...turnRecord } = event;
            return {
              ...run,
              turns: [...run.turns, turnRecord],
              trace: [
                ...run.trace,
                {
                  kind: 'turn-end',
                  turn: event.turn,
                  usage: event.usage,
                  servedModel: event.servedModel,
                  fallbackUsed: event.fallbackUsed,
                  stopReason: event.stopReason,
                },
              ],
            };
          }
          return run;
        });
      };

      return new Promise<GenerationResult>((resolve) =>
        resolve(
          explore({
            bundleId: input.bundleId,
            mode,
            request,
            settings: input.generation,
            signal: abort.signal,
            onEvent,
          }),
        ),
      )
        .then((result) => {
          update(id, (run) => {
            const finalReadPaths = result.readPaths ?? run.readPaths;
            const finalSeenPaths = (result.seenPaths ?? run.seenPaths).filter((p) => !finalReadPaths.includes(p));
            const finalTurns = result.turns && result.turns.length > 0 ? result.turns : run.turns;
            return {
              ...run,
              ...outcomeOf(result, finalReadPaths),
              turns: finalTurns,
              readPaths: finalReadPaths,
              seenPaths: finalSeenPaths,
              finishedAt: clock(),
            };
          });
        })
        .catch((error: unknown) => {
          const at = clock();
          if (abort.signal.aborted) update(id, (run) => ({ ...run, phase: 'stopped', finishedAt: at }));
          else update(id, (run) => ({ ...run, phase: 'error', error: toClientError(error), finishedAt: at }));
        })
        .finally(() => {
          if (controller === abort) controller = null;
        });
    }

    const abort = new AbortController();
    controller = abort;
    set([...runs, base]);

    return new Promise<GenerationResult>((resolve) =>
      resolve(
        generate({
          request,
          settings: input.generation,
          signal: abort.signal,
          onText: (delta) => update(id, (run) => ({ ...run, text: run.text + delta })),
        }),
      ),
    )
      .then((result) => {
        const outcome = outcomeOf(result, prepared.assembled.record.providedPaths);
        update(id, (run) => ({ ...run, ...outcome, finishedAt: clock() }));
      })
      .catch((error: unknown) => {
        const at = clock();
        if (abort.signal.aborted) update(id, (run) => ({ ...run, phase: 'stopped', finishedAt: at }));
        else update(id, (run) => ({ ...run, phase: 'error', error: toClientError(error), finishedAt: at }));
      })
      .finally(() => {
        if (controller === abort) controller = null;
      });
  };

  const reset = () => {
    stop();
    set([]);
  };

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };

  return { getRuns: () => runs, subscribe, start, stop, reset };
}

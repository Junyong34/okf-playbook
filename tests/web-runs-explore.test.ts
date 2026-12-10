import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  conceptCountLabel,
  createQaRuns,
  isRunning,
  providedPathsOf,
  runCostOf,
  runTurnsCountOf,
  runUsageOf,
  toComparisonExport,
  type QaInput,
  type RunBundle,
  type RunPhase,
} from '../web/src/features/qa/runs.ts';
import { retrievalFor } from '../src/okf/search-settings.ts';
import { GenerationFailure, MISSING_KEY_ERROR } from '../shared/claude/protocol.ts';
import type {
  AgentStreamEvent,
  Explore,
  ExploreParams,
  Generate,
  GenerationResult,
} from '../shared/claude/types.ts';

const source: RunBundle = {
  bundle: new Map([
    ['index.md', '---\nokf_version: "0.3"\ntitle: 테스트\n---\n\n# 테스트 목차\n'],
    ['policies/returns.md', '---\ntype: Policy\ntitle: 반품 정책\n---\n\n# 반품 조건\n\n반품은 수령 후 7일 이내에 신청한다.\n'],
    ['processes/refunds.md', '---\ntype: Process\ntitle: 환불 절차\n---\n\n# 환불 일정\n\n환불은 승인 후 3~5일 걸린다.\n'],
  ]),
  answerFormat: null,
  voice: { path: 'docs/voice.md', text: '밝고 편안한 말투를 쓴다.' },
};

const input = (question = '반품 조건이 궁금해요', patch: Partial<QaInput> = {}): QaInput => ({
  bundleId: 'knowledge',
  question,
  retrieval: retrievalFor('knowledge'),
  voiceEnabled: true,
  generation: { model: 'claude-opus-5-5', effort: 'low' },
  ...patch,
});

const result = (text: string, patch: Partial<GenerationResult> = {}): GenerationResult => ({
  text,
  stopReason: 'end_turn',
  servedModel: 'claude-opus-5-5',
  fallbackUsed: false,
  usage: { input: 10, output: 5, cacheRead: 0, cacheWrite: 0 },
  refusal: null,
  ...patch,
});

const noopGenerate: Generate = async () => result('단일 생성 응답');

function setupExplore(explore?: Explore, generate: Generate = noopGenerate) {
  let now = 2000;
  let id = 0;
  const store = createQaRuns({
    generate,
    explore,
    clock: () => (now += 15),
    newId: () => `e${++id}`,
  });
  const phases: RunPhase[][] = [];
  store.subscribe(() => phases.push(store.getRuns().map((run) => run.phase)));
  return { store, phases };
}

describe('createQaRuns explore seam (toc · agent)', () => {
  test('toc · agent는 exploring 상태로 시작하고 turn_start에서 중간 턴 텍스트를 trace로 분리한다', async () => {
    const events: AgentStreamEvent[] = [
      { type: 'turn_start', turn: 1 },
      { type: 'text', delta: '먼저 문서를 찾아보겠습니다.' },
      { type: 'tool_use', turn: 1, id: 'tu_1', name: 'read', input: { path: 'policies/returns.md' } },
      {
        type: 'tool_result',
        turn: 1,
        toolUseId: 'tu_1',
        name: 'read',
        output: '반품은 수령 후 7일 이내에 신청한다.',
        isError: false,
        readPaths: ['policies/returns.md'],
        seenPaths: [],
      },
      {
        type: 'turn_end',
        turn: 1,
        usage: { input: 120, output: 30, cacheRead: 0, cacheWrite: 50 },
        servedModel: 'claude-opus-5-5',
        fallbackUsed: false,
        stopReason: 'other',
      },
      { type: 'turn_start', turn: 2 },
      { type: 'text', delta: '7일 이내에 신청하실 수 있습니다. [policies/returns.md]' },
      {
        type: 'turn_end',
        turn: 2,
        usage: { input: 40, output: 20, cacheRead: 160, cacheWrite: 0 },
        servedModel: 'claude-opus-5-5',
        fallbackUsed: false,
        stopReason: 'end_turn',
      },
    ];

    let capturedMode: string | null = null;
    let phaseWhileExploring: RunPhase | null = null;
    let runningWhileExploring = false;

    const { store, phases } = setupExplore(async ({ mode, onEvent }) => {
      capturedMode = mode;
      const running = store.getRuns()[0];
      phaseWhileExploring = running.phase;
      runningWhileExploring = isRunning(running);
      for (const e of events) onEvent(e);
      return result('7일 이내에 신청하실 수 있습니다. [policies/returns.md]', {
        usage: { input: 160, output: 50, cacheRead: 160, cacheWrite: 50 },
        turns: [
          {
            turn: 1,
            usage: { input: 120, output: 30, cacheRead: 0, cacheWrite: 50 },
            servedModel: 'claude-opus-5-5',
            fallbackUsed: false,
            stopReason: 'other',
          },
          {
            turn: 2,
            usage: { input: 40, output: 20, cacheRead: 160, cacheWrite: 0 },
            servedModel: 'claude-opus-5-5',
            fallbackUsed: false,
            stopReason: 'end_turn',
          },
        ],
        readPaths: ['policies/returns.md'],
        seenPaths: [],
      });
    });

    await store.start(source, input('반품 기간', { mode: 'toc' }));
    assert.equal(capturedMode, 'toc');
    assert.equal(phaseWhileExploring, 'exploring');
    assert.equal(runningWhileExploring, true);
    assert.equal(phases[0][0], 'exploring');

    const [run] = store.getRuns();
    assert.equal(run.phase, 'done');
    assert.equal(isRunning(run), false);
    assert.equal(run.text, '7일 이내에 신청하실 수 있습니다. [policies/returns.md]');
    assert.equal(run.turns.length, 2);
    assert.equal(runTurnsCountOf(run), 2);
    assert.deepEqual(providedPathsOf(run), ['policies/returns.md']);
    assert.deepEqual(conceptCountLabel(run), { label: '읽은 개념', count: 1 });
    assert.deepEqual(run.check?.cited, ['policies/returns.md']);
    assert.deepEqual(run.check?.unknownCitations, []);

    const turnStep = run.trace.find((s) => s.kind === 'turn');
    assert.deepEqual(turnStep, { kind: 'turn', turn: 1, text: '먼저 문서를 찾아보겠습니다.' });
  });

  test('checkAnswer는 readPaths만 근거로 삼고 seenPaths에만 있던 경로 인용은 unknownCitations로 잡는다', async () => {
    const { store } = setupExplore(async ({ onEvent }) => {
      onEvent({ type: 'turn_start', turn: 1 });
      onEvent({ type: 'tool_use', turn: 1, id: 'tu_scan', name: 'scan', input: { grep: '환불' } });
      onEvent({
        type: 'tool_result',
        turn: 1,
        toolUseId: 'tu_scan',
        name: 'scan',
        output: '전체 2개 중 2개',
        isError: false,
        readPaths: [],
        seenPaths: ['policies/returns.md', 'processes/refunds.md'],
      });
      onEvent({ type: 'tool_use', turn: 1, id: 'tu_read', name: 'read', input: { path: 'policies/returns.md' } });
      onEvent({
        type: 'tool_result',
        turn: 1,
        toolUseId: 'tu_read',
        name: 'read',
        output: '7일 이내',
        isError: false,
        readPaths: ['policies/returns.md'],
        seenPaths: [],
      });
      onEvent({
        type: 'turn_end',
        turn: 1,
        usage: { input: 50, output: 10, cacheRead: 0, cacheWrite: 0 },
        servedModel: 'claude-opus-5-5',
        fallbackUsed: false,
        stopReason: 'other',
      });
      onEvent({ type: 'turn_start', turn: 2 });
      return result('반품은 7일 이내 [policies/returns.md], 환불은 3~5일입니다. [processes/refunds.md]', {
        readPaths: ['policies/returns.md'],
        seenPaths: ['policies/returns.md', 'processes/refunds.md'],
      });
    });

    await store.start(source, input('반품과 환불', { mode: 'agent' }));
    const [run] = store.getRuns();
    assert.deepEqual(run.readPaths, ['policies/returns.md']);
    assert.deepEqual(run.seenPaths, ['processes/refunds.md']);
    assert.deepEqual(providedPathsOf(run), ['policies/returns.md']);
    assert.deepEqual(run.check?.unknownCitations, ['processes/refunds.md']);
  });

  test('1턴 완료 후 abort되거나 오류로 끝나도 완료된 턴의 usage·servedModel·추정 비용을 보존한다', async () => {
    const abortCalls: ExploreParams[] = [];
    const { store: abortedStore } = setupExplore(async (params) => {
      abortCalls.push(params);
      params.onEvent({ type: 'turn_start', turn: 1 });
      params.onEvent({
        type: 'turn_end',
        turn: 1,
        usage: { input: 200, output: 40, cacheRead: 0, cacheWrite: 100 },
        servedModel: 'claude-sonnet-5-5',
        fallbackUsed: true,
        stopReason: 'other',
      });
      return new Promise((_, reject) => {
        params.signal.addEventListener('abort', () => reject(new Error('aborted')));
      });
    });

    const pending = abortedStore.start(source, input('반품 조건', { mode: 'agent' }));
    await new Promise((r) => setTimeout(r, 10));
    abortedStore.stop();
    await pending;

    const [abortedRun] = abortedStore.getRuns();
    assert.equal(abortCalls[0].signal.aborted, true);
    assert.equal(abortedRun.phase, 'stopped');
    assert.equal(abortedRun.turns.length, 1);
    assert.equal(abortedRun.turns[0].servedModel, 'claude-sonnet-5-5');
    assert.equal(abortedRun.turns[0].fallbackUsed, true);
    assert.deepEqual(runUsageOf(abortedRun), { input: 200, output: 40, cacheRead: 0, cacheWrite: 100 });
    assert.equal(runTurnsCountOf(abortedRun), 1);
    const abortedCost = runCostOf(abortedRun);
    assert.ok(abortedCost);
    assert.ok(abortedCost.usd > 0);
    const exportedAborted = toComparisonExport(abortedStore.getRuns());
    assert.equal(exportedAborted[0].turns, 1);
    assert.equal(exportedAborted[0].servedModel, 'claude-sonnet-5-5');
    assert.equal(exportedAborted[0].fallbackUsed, true);

    const { store: errorStore } = setupExplore(async ({ onEvent }) => {
      onEvent({ type: 'turn_start', turn: 1 });
      onEvent({
        type: 'turn_end',
        turn: 1,
        usage: { input: 80, output: 20, cacheRead: 0, cacheWrite: 0 },
        servedModel: 'claude-haiku-5-5',
        fallbackUsed: false,
        stopReason: 'other',
      });
      throw new GenerationFailure(MISSING_KEY_ERROR);
    });

    await errorStore.start(source, input('반품 조건', { mode: 'toc' }));
    const [erroredRun] = errorStore.getRuns();
    assert.equal(erroredRun.phase, 'error');
    assert.deepEqual(erroredRun.error, MISSING_KEY_ERROR);
    assert.equal(erroredRun.turns.length, 1);
    assert.deepEqual(runUsageOf(erroredRun), { input: 80, output: 20, cacheRead: 0, cacheWrite: 0 });
    assert.ok(runCostOf(erroredRun));
  });

  test('dryRun이면 toc·agent도 explore를 부르지 않고 tools와 cache_control이 들어간 apiRequest를 만든다', async () => {
    let called = 0;
    const { store } = setupExplore(async () => {
      called++;
      return result('called');
    });

    await store.start(source, input('반품 조건', { mode: 'toc' }), { dryRun: true });
    await store.start(source, input('반품 조건', { mode: 'agent' }), { dryRun: true });

    assert.equal(called, 0);
    const [tocRun, agentRun] = store.getRuns();

    assert.equal(tocRun.phase, 'assembled');
    assert.equal(tocRun.prepared.mode, 'toc');
    assert.deepEqual(
      tocRun.prepared.apiRequest?.tools?.map((t) => t.name),
      ['read'],
    );
    const tocUser = tocRun.prepared.apiRequest?.messages[0].content;
    assert.equal(Array.isArray(tocUser), true);
    if (Array.isArray(tocUser)) {
      assert.deepEqual(tocUser[0].cache_control, { type: 'ephemeral' });
      assert.equal(tocUser[1].cache_control, undefined);
    }

    assert.equal(agentRun.phase, 'assembled');
    assert.equal(agentRun.prepared.mode, 'agent');
    assert.deepEqual(
      agentRun.prepared.apiRequest?.tools?.map((t) => t.name),
      ['grep', 'read', 'scan'],
    );
    assert.deepEqual(agentRun.prepared.apiRequest?.cache_control, { type: 'ephemeral' });
  });

  test('explore 없이 toc·agent를 실행하면 error로 끝나고 기존 generate-only search 실행은 그대로 동작한다', async () => {
    let generated = 0;
    const { store } = setupExplore(undefined, async () => {
      generated++;
      return result('7일 이내입니다. [policies/returns.md]');
    });

    await store.start(source, input('반품 조건', { mode: 'toc' }));
    await store.start(source, input('반품 조건'));

    const [tocErr, searchOk] = store.getRuns();
    assert.equal(tocErr.phase, 'error');
    assert.equal(tocErr.error?.kind, 'network');
    assert.equal(generated, 1);
    assert.equal(searchOk.phase, 'done');
    assert.equal(searchOk.prepared.mode, 'search');
    assert.deepEqual(searchOk.check?.cited, ['policies/returns.md']);
  });
});

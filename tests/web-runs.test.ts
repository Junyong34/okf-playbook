import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  citationSummaryOf,
  conceptCountLabel,
  createQaRuns,
  formatCostUsd,
  isRunning,
  providedPathsOf,
  rankRunsByEfficiency,
  runCacheStateOf,
  runCostOf,
  toComparisonExport,
  totalInputTokensOf,
  totalTokensOf,
  type QaInput,
  type RunBundle,
  type RunPhase,
} from '../web/src/features/qa/runs.ts';
import { retrievalFor } from '../src/okf/search-settings.ts';
import { GenerationFailure, MISSING_KEY_ERROR } from '../shared/claude/protocol.ts';
import type { Generate, GenerateParams, GenerationResult } from '../shared/claude/types.ts';

const source: RunBundle = {
  bundle: new Map([
    ['index.md', '---\nokf_version: "0.3"\ntitle: 테스트\n---\n'],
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
  usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0 },
  refusal: null,
  ...patch,
});

const scripted = (deltas: string[], final: GenerationResult): Generate => async ({ onText }) => {
  for (const delta of deltas) onText(delta);
  return final;
};

function hanging() {
  const calls: GenerateParams[] = [];
  const generate: Generate = (params) => {
    calls.push(params);
    return new Promise((_, reject) => params.signal.addEventListener('abort', () => reject(new Error('끊김'))));
  };
  return { calls, generate };
}

function setup(generate: Generate) {
  let now = 1000;
  let id = 0;
  const store = createQaRuns({ generate, clock: () => (now += 10), newId: () => `r${++id}` });
  const phases: RunPhase[][] = [];
  store.subscribe(() => phases.push(store.getRuns().map((run) => run.phase)));
  return { store, phases };
}

describe('createQaRuns', () => {
  test('streaming → done: 조각을 쌓고, 끝나면 인용을 검사한다', async () => {
    const answer = '7일 이내에 신청하세요. [policies/returns.md]';
    const { store, phases } = setup(scripted(['7일 이내에 ', '신청하세요.'], result(answer)));

    const done = store.start(source, input());
    const streaming = store.getRuns()[0];
    assert.equal(streaming.phase, 'streaming');
    assert.equal(isRunning(streaming), true);
    assert.equal(streaming.text, '7일 이내에 신청하세요.');

    await done;
    const [run] = store.getRuns();
    assert.equal(run.phase, 'done');
    assert.equal(run.prepared.mode, 'search');
    assert.equal(run.text, answer);
    assert.deepEqual(run.check?.cited, ['policies/returns.md']);
    assert.deepEqual(run.check?.unknownCitations, []);
    assert.ok(run.finishedAt! > run.startedAt);
    assert.equal(isRunning(run), false);
    assert.deepEqual(phases.at(-1), ['done']);
  });

  test('생성기에 모델 요청과 생성 설정을 넘기고, 미리보기도 같은 요청으로 만든다', async () => {
    const { calls, generate } = hanging();
    const { store } = setup(generate);
    store.start(source, input('반품 조건', { generation: { model: 'claude-haiku-5-5', effort: 'high' } }));
    const [run] = store.getRuns();
    assert.deepEqual(calls[0].request, run.prepared.assembled.request);
    assert.deepEqual(calls[0].settings, { model: 'claude-haiku-5-5', effort: 'high' });
    assert.equal(run.prepared.apiRequest?.model, 'claude-haiku-5-5');
    assert.deepEqual(run.prepared.apiRequest?.system, [
      { type: 'text', text: run.prepared.assembled.request!.system, cache_control: { type: 'ephemeral' } },
    ]);
    store.stop();
  });

  test('말투 설정을 끄면 system에 말투 설정이 없다', () => {
    const { generate } = hanging();
    const { store } = setup(generate);
    store.start(source, input('반품 조건'));
    store.start(source, input('반품 조건', { voiceEnabled: false }));
    const [on, off] = store.getRuns();
    assert.match(on.prepared.assembled.request!.system, /밝고 편안한/);
    assert.doesNotMatch(off.prepared.assembled.request!.system, /밝고 편안한/);
    store.stop();
  });

  test('번들의 답변 형식 지시가 system과 조립 기록에 들어가고, 없으면 빠진다', () => {
    const { generate } = hanging();
    const { store } = setup(generate);
    store.start({ ...source, answerFormat: '메뉴마다 재료와 만드는 법을 쓴다.' }, input('반품 조건'));
    store.start(source, input('반품 조건'));
    const [formatted, plain] = store.getRuns();
    assert.match(formatted.prepared.assembled.request!.system, /<answer_format>\n메뉴마다 재료와 만드는 법을 쓴다\.\n<\/answer_format>/);
    assert.deepEqual(formatted.prepared.apiRequest?.system, [
      { type: 'text', text: formatted.prepared.assembled.request!.system, cache_control: { type: 'ephemeral' } },
    ]);
    assert.ok(formatted.prepared.assembled.record.steps.some((s) => s.kind === 'format' && s.text !== null));
    assert.doesNotMatch(plain.prepared.assembled.request!.system, /answer_format/);
    store.stop();
  });

  test('거절된 답변은 인용 검사를 하지 않는다', async () => {
    const refused = result('', { stopReason: 'refusal', refusal: { category: 'cyber', explanation: null } });
    const { store } = setup(scripted([], refused));
    await store.start(source, input());
    const [run] = store.getRuns();
    assert.equal(run.phase, 'done');
    assert.equal(run.check, null);
    assert.equal(run.result?.refusal?.category, 'cyber');
  });

  test('답변이 비었거나 도구 호출로 끝나면 error로 두고 순위에서 빼되 비용은 남긴다', async () => {
    const usage = { input: 100, output: 10, cacheRead: 0, cacheWrite: 2000 };
    const answers = [
      result('7일 이내입니다. [policies/returns.md]', { usage: { ...usage, output: 300 } }),
      result('7일 이내에 신청합니다. [policies/returns.md]', { usage: { ...usage, output: 400 } }),
      result(' ', { usage }),
      result('더 찾아보겠습니다.', { usage, stopReason: 'tool_use' }),
      result('', { usage, stopReason: 'max_tokens' }),
    ];
    const { store } = setup(async () => answers.shift()!);
    for (let i = 0; i < 5; i++) await store.start(source, input());

    const runs = store.getRuns();
    assert.deepEqual(runs.map((run) => run.phase), ['done', 'done', 'error', 'error', 'error']);
    for (const run of runs.slice(2)) {
      assert.equal(run.error?.kind, 'no-answer');
      assert.equal(run.check, null);
      assert.deepEqual(citationSummaryOf(run), { label: '-', variant: 'neutral' });
      assert.ok(runCostOf(run)!.usd > 0);
    }
    assert.match(runs[4].error!.message, /출력 상한/);
    const rankings = rankRunsByEfficiency(runs);
    assert.deepEqual([...rankings.keys()].sort(), ['r1', 'r2']);
    assert.equal(rankings.get('r1')?.groupSize, 2);
  });

  test('고른 개념이 0개면 모델을 부르지 않고 skipped', async () => {
    const { calls, generate } = hanging();
    const { store } = setup(generate);
    await store.start(source, input('주차장 위치'));
    const [run] = store.getRuns();
    assert.equal(run.phase, 'skipped');
    assert.equal(run.prepared.assembled.request, null);
    assert.equal(run.prepared.apiRequest, null);
    assert.equal(run.finishedAt, run.startedAt);
    assert.equal(calls.length, 0);
  });

  test('dryRun이면 조립만 하고 assembled', async () => {
    const { calls, generate } = hanging();
    const { store } = setup(generate);
    await store.start(source, input(), { dryRun: true });
    const [run] = store.getRuns();
    assert.equal(run.phase, 'assembled');
    assert.ok(run.prepared.apiRequest);
    assert.equal(calls.length, 0);
  });

  test('all 모드는 Asked 없이 전체 개념을 TextBlock[]으로 조립하고 모든 제공 경로로 인용을 검사한다', async () => {
    const answer = '환불은 3~5일 걸립니다. [processes/refunds.md]';
    const { store } = setup(scripted([], result(answer)));
    await store.start(source, input('반품 조건이 궁금해요', { mode: 'all' }));
    const [run] = store.getRuns();
    assert.equal(run.phase, 'done');
    assert.equal(run.prepared.mode, 'all');
    assert.equal('asked' in run.prepared, false);
    if (run.prepared.mode === 'all') {
      assert.equal(run.prepared.all.conceptCount, 2);
      const userContent = run.prepared.apiRequest?.messages[0].content;
      assert.equal(Array.isArray(userContent), true);
      if (Array.isArray(userContent)) {
        assert.equal(userContent.length, 2);
        assert.deepEqual(userContent[0].cache_control, { type: 'ephemeral' });
        assert.equal(userContent[1].cache_control, undefined);
        assert.match(userContent[1].text, /^<question>/);
      }
    }
    assert.deepEqual(providedPathsOf(run), ['policies/returns.md', 'processes/refunds.md']);
    assert.deepEqual(conceptCountLabel(run), { label: '전체 개념', count: 2 });
    assert.deepEqual(run.check?.unknownCitations, []);
    assert.deepEqual(run.check?.cited, ['processes/refunds.md']);
  });

  test('all 모드에서 recipe_db는 모델을 부르지 않고 skipped 된다', async () => {
    const { calls, generate } = hanging();
    const { store } = setup(generate);
    await store.start(source, input('닭가슴살 요리', { bundleId: 'recipe_db', mode: 'all' }));
    const [run] = store.getRuns();
    assert.equal(run.phase, 'skipped');
    assert.equal(run.prepared.mode, 'all');
    assert.equal(run.prepared.assembled.request, null);
    assert.equal(run.prepared.apiRequest, null);
    assert.equal(calls.length, 0);
    if (run.prepared.mode === 'all') {
      assert.equal(run.prepared.all.allowed, false);
    }
  });

  test('비교 요약·추정 비용·인용 요약·JSON 내보내기를 계산한다', async () => {
    const { store } = setup(
      scripted(
        [],
        result('7일 이내입니다. [policies/returns.md]', {
          servedModel: 'claude-haiku-5-5',
          usage: { input: 200, output: 100, cacheRead: 110_000, cacheWrite: 0 },
        }),
      ),
    );
    await store.start(source, input('반품 조건', { mode: 'all', generation: { model: 'claude-haiku-5-5', effort: 'low' } }));
    const [run] = store.getRuns();
    const cost = runCostOf(run);
    assert.ok(cost);
    assert.equal(cost.highTierApplied, true);
    assert.equal(formatCostUsd(cost.usd), '$0.0059');
    assert.deepEqual(citationSummaryOf(run), { label: 'OK', variant: 'success' });

    const exported = toComparisonExport(store.getRuns());
    assert.equal(exported.length, 1);
    assert.equal(exported[0].mode, 'all');
    assert.equal(exported[0].conceptLabel, '전체 개념');
    assert.equal(exported[0].conceptCount, 2);
    assert.equal(exported[0].turns, 1);
    assert.equal(exported[0].highTierApplied, true);
    assert.equal(exported[0].citationSummary, 'OK');
  });

  test('citationSummaryOf는 지어낸 인용·미인용·근거 없음·결과 없음을 구분한다', async () => {
    const { store } = setup(scripted([], result('없는 문서입니다. [nope/missing.md]')));
    await store.start(source, input('반품 조건'));
    assert.deepEqual(citationSummaryOf(store.getRuns()[0]), { label: '지어낸 인용 1', variant: 'error' });

    const noEv = setup(scripted([], result('현재 안내 자료에서 확인할 수 없습니다.')));
    await noEv.store.start(source, input('반품 조건'));
    assert.deepEqual(citationSummaryOf(noEv.store.getRuns()[0]), { label: '근거 없음', variant: 'info' });

    const uncited = setup(scripted([], result('반품은 가능합니다.')));
    await uncited.store.start(source, input('반품 조건'));
    assert.deepEqual(citationSummaryOf(uncited.store.getRuns()[0]), { label: '미인용 1', variant: 'neutral' });

    const dry = setup(hanging().generate);
    await dry.store.start(source, input('반품 조건'), { dryRun: true });
    assert.deepEqual(citationSummaryOf(dry.store.getRuns()[0]), { label: '-', variant: 'neutral' });
  });

  test('stop()이면 생성기가 일반 Error로 끝나도 stopped', async () => {
    const { calls, generate } = hanging();
    const { store } = setup(generate);
    const done = store.start(source, input());
    store.stop();
    await done;
    const [run] = store.getRuns();
    assert.equal(calls[0].signal.aborted, true);
    assert.equal(run.phase, 'stopped');
    assert.equal(run.error, null);
    assert.ok(run.finishedAt);
  });

  test('진행 중에 새로 시작하면 앞 실행은 stopped, 새 실행만 이어진다', async () => {
    const { calls, generate } = hanging();
    const { store } = setup(generate);
    const first = store.start(source, input('반품 조건'));
    store.start(source, input('환불 일정'));
    await first;
    const [a, b] = store.getRuns();
    assert.equal(a.phase, 'stopped');
    assert.equal(b.phase, 'streaming');
    assert.equal(calls[0].signal.aborted, true);
    assert.equal(calls[1].signal.aborted, false);
    store.stop();
  });

  test('서버가 알려 준 실패는 그대로, 그 밖의 실패는 network', async () => {
    const { store } = setup(async () => { throw new GenerationFailure(MISSING_KEY_ERROR); });
    await store.start(source, input());
    assert.equal(store.getRuns()[0].phase, 'error');
    assert.deepEqual(store.getRuns()[0].error, MISSING_KEY_ERROR);

    const other = setup(async () => { throw new TypeError('fetch failed'); });
    await other.store.start(source, input());
    assert.equal(other.store.getRuns()[0].error?.kind, 'network');
  });

  test('생성기가 동기로 throw해도 error로 끝난다', async () => {
    const { store } = setup(() => { throw new Error('동기 실패'); });
    await store.start(source, input());
    assert.equal(store.getRuns()[0].phase, 'error');
  });

  test('reset()은 목록을 비우고, 늦게 온 이벤트는 무시한다', async () => {
    let late!: (delta: string) => void;
    let finish!: () => void;
    const { store } = setup(({ onText }) => {
      late = onText;
      return new Promise((resolve) => { finish = () => resolve(result('늦은 답')); });
    });
    const done = store.start(source, input());
    store.reset();
    assert.deepEqual(store.getRuns(), []);
    late('늦은 조각');
    finish();
    await done;
    assert.deepEqual(store.getRuns(), []);
  });

  test('getRuns는 바뀔 때만 새 배열을 돌려주고, 구독을 끊으면 알리지 않는다', async () => {
    const { store } = setup(scripted([], result('답 [policies/returns.md]')));
    const before = store.getRuns();
    assert.equal(store.getRuns(), before);
    let notified = 0;
    const unsubscribe = store.subscribe(() => notified++);
    await store.start(source, input());
    assert.notEqual(store.getRuns(), before);
    assert.ok(notified > 0);
    unsubscribe();
    const seen = notified;
    store.reset();
    assert.equal(notified, seen);
  });

  test('system 캐시만 재사용하고 문서를 새로 기록한 실행은 Cold다', async () => {
    const stateOf = async (cacheRead: number, cacheWrite: number) => {
      const { store } = setup(scripted([], result('답 [policies/returns.md]', { usage: { input: 20, output: 50, cacheRead, cacheWrite } })));
      await store.start(source, input());
      return runCacheStateOf(store.getRuns()[0]);
    };
    assert.equal(await stateOf(1_700, 75_000), 'cold');
    assert.equal(await stateOf(75_000, 300), 'warm');
    assert.equal(await stateOf(0, 0), 'none');
  });

  test('runCacheStateOf는 1턴 캐시 읽기로 Cold/Warm을 구분하고 멀티턴 내부 재사용을 Cold로 본다', async () => {
    const { store: coldSingle } = setup(
      scripted([], result('7일 이내 [policies/returns.md]', { usage: { input: 20, output: 50, cacheWrite: 2000, cacheRead: 0 } })),
    );
    await coldSingle.start(source, input());
    assert.equal(runCacheStateOf(coldSingle.getRuns()[0]), 'cold');
    assert.equal(totalInputTokensOf(coldSingle.getRuns()[0].result!.usage), 2020);

    const { store: warmSingle } = setup(
      scripted([], result('7일 이내 [policies/returns.md]', { usage: { input: 20, output: 50, cacheWrite: 0, cacheRead: 2000 } })),
    );
    await warmSingle.start(source, input());
    assert.equal(runCacheStateOf(warmSingle.getRuns()[0]), 'warm');

    const { store: coldMulti } = setup(
      scripted(
        [],
        result('7일 이내 [policies/returns.md]', {
          usage: { input: 300, output: 200, cacheWrite: 4000, cacheRead: 4000 },
          turns: [
            { turn: 1, usage: { input: 50, output: 100, cacheWrite: 4000, cacheRead: 0 }, servedModel: 'claude-haiku-5-5', fallbackUsed: false, stopReason: 'other' },
            { turn: 2, usage: { input: 250, output: 100, cacheWrite: 0, cacheRead: 4000 }, servedModel: 'claude-haiku-5-5', fallbackUsed: false, stopReason: 'end_turn' },
          ],
        }),
      ),
    );
    await coldMulti.start(source, input());
    assert.equal(runCacheStateOf(coldMulti.getRuns()[0]), 'cold');

    const { store: warmMulti } = setup(
      scripted(
        [],
        result('7일 이내 [policies/returns.md]', {
          usage: { input: 300, output: 200, cacheWrite: 0, cacheRead: 8000 },
          turns: [
            { turn: 1, usage: { input: 50, output: 100, cacheWrite: 0, cacheRead: 4000 }, servedModel: 'claude-haiku-5-5', fallbackUsed: false, stopReason: 'other' },
            { turn: 2, usage: { input: 250, output: 100, cacheWrite: 0, cacheRead: 4000 }, servedModel: 'claude-haiku-5-5', fallbackUsed: false, stopReason: 'end_turn' },
          ],
        }),
      ),
    );
    await warmMulti.start(source, input());
    assert.equal(runCacheStateOf(warmMulti.getRuns()[0]), 'warm');
  });

  test('rankRunsByEfficiency는 같은 질문·캐시 조건끼리 순위를 매기고 지어낸 인용은 하위 배치한다', async () => {
    let tick = 1000;
    const queue: Array<{ res: GenerationResult; duration: number }> = [
      {
        duration: 2000,
        res: result('7일 이내입니다. [policies/returns.md]', {
          servedModel: 'claude-haiku-5-5',
          usage: { input: 1000, output: 300, cacheWrite: 2000, cacheRead: 0 },
        }),
      },
      {
        duration: 5000,
        res: result('7일 이내입니다. [policies/returns.md]', {
          servedModel: 'claude-haiku-5-5',
          usage: { input: 100, output: 300, cacheWrite: 120_000, cacheRead: 0 },
        }),
      },
      {
        duration: 1000,
        res: result('없는 근거입니다. [nope/fake.md]', {
          servedModel: 'claude-haiku-5-5',
          usage: { input: 500, output: 100, cacheWrite: 1000, cacheRead: 0 },
        }),
      },
      {
        duration: 1000,
        res: result('7일 이내입니다. [policies/returns.md]', {
          servedModel: 'claude-haiku-5-5',
          usage: { input: 100, output: 300, cacheWrite: 0, cacheRead: 120_000 },
        }),
      },
    ];
    let idx = 0;
    let seq = 0;
    const store = createQaRuns({
      generate: async () => {
        const current = queue[idx++];
        tick += current.duration;
        return current.res;
      },
      clock: () => tick,
      newId: () => `r${++seq}`,
    });

    await store.start(source, input('반품 조건', { mode: 'search', generation: { model: 'claude-haiku-5-5', effort: 'low' } }));
    await store.start(source, input('반품 조건', { mode: 'all', generation: { model: 'claude-haiku-5-5', effort: 'low' } }));
    await store.start(source, input('반품 조건', { mode: 'search', generation: { model: 'claude-haiku-5-5', effort: 'low' } }));
    await store.start(source, input('반품 조건', { mode: 'all', generation: { model: 'claude-haiku-5-5', effort: 'low' } }));

    const rankings = rankRunsByEfficiency(store.getRuns());
    assert.equal(rankings.get('r1')?.rank, 1);
    assert.equal(rankings.get('r1')?.groupSize, 3);
    assert.equal(rankings.get('r1')?.tokenConsumptionRank, 2);
    assert.equal(rankings.get('r1')?.durationRank, 2);
    assert.equal(rankings.get('r2')?.rank, 2);
    assert.equal(rankings.get('r2')?.tokenConsumptionRank, 1);
    assert.equal(rankings.get('r2')?.durationRank, 3);
    assert.equal(rankings.get('r3')?.rank, 3);
    assert.equal(rankings.get('r3')?.tokenConsumptionRank, 3);
    assert.equal(rankings.get('r3')?.durationRank, 1);
    assert.equal(rankings.get('r3')?.hallucinated, true);
    assert.equal(rankings.get('r4'), undefined);

    const exported = toComparisonExport(store.getRuns());
    assert.equal(exported[0].cacheState, 'cold');
    assert.equal(exported[0].efficiencyRank, 1);
    assert.equal(exported[0].tokenConsumptionRank, 2);
    assert.equal(exported[0].durationRank, 2);
    assert.equal(exported[0].totalInputTokens, 3000);
    assert.equal(exported[0].totalTokens, 3300);
    assert.equal(totalTokensOf(store.getRuns()[1].result!.usage), 120_400);
    assert.equal(exported[3].cacheState, 'warm');
    assert.equal(exported[3].efficiencyRank, null);
    assert.equal(exported[3].tokenConsumptionRank, null);
    assert.equal(exported[3].durationRank, null);
  });
});

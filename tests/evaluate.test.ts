import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { CURVE_THRESHOLDS, diffOutcomes, evaluateRanking, outcomeOf, rankGrid, rankRows, scoreQuestion, settingGrid, summarizeByType, summarizeScores, thresholdCurve } from '../src/okf/evaluate.ts';
import type { Pick } from '../src/okf/retrieve.ts';
import type { Suite, SuiteQuestion } from '../src/okf/suite.ts';
import type { Bundle } from '../src/okf/types.ts';

const k = (path: string): Pick => ({ path, via: 'keyword', score: 2, matched: [] });
const q = (claims: SuiteQuestion['claims']): SuiteQuestion => ({ id: 'q', text: 't', types: ['exact'], claims, review: 'draft' });

describe('scoreQuestion', () => {
  test('대체 경로 중 하나만 골라도 그 주장을 찾은 것으로 센다', () => {
    const s = scoreQuestion(q([{ claim: 'c', paths: ['a.md', 'b.md'], grade: 'core' }]), [k('x.md'), k('b.md')]);
    assert.equal(s.complete, true);
    assert.equal(s.reciprocalRank, 0.5);
    assert.deepEqual(s.extra, ['x.md']);
  });

  test('count가 있으면 서로 다른 정답 경로를 그 수만큼 골라야 찾은 것으로 센다', () => {
    const claim = { claim: 'c', paths: ['a.md', 'b.md', 'c.md'], grade: 'core' as const, count: 2 };
    assert.equal(scoreQuestion(q([claim]), [k('a.md'), k('x.md')]).complete, false);
    assert.equal(scoreQuestion(q([claim]), [k('a.md'), k('x.md')]).claimsFound, 0);
    assert.equal(scoreQuestion(q([claim]), [k('c.md'), k('a.md')]).complete, true);
  });

  test('support 주장을 못 찾아도 core를 모두 찾으면 완전 회수다', () => {
    const s = scoreQuestion(
      q([
        { claim: 'c', paths: ['a.md'], grade: 'core' },
        { claim: 's', paths: ['b.md'], grade: 'support' },
      ]),
      [k('a.md')],
    );
    assert.equal(s.complete, true);
    assert.equal(s.claimsFound, 1);
  });

  test('core 주장 하나를 못 찾으면 완전 회수가 아니다', () => {
    const s = scoreQuestion(
      q([
        { claim: 'c1', paths: ['a.md'], grade: 'core' },
        { claim: 'c2', paths: ['b.md'], grade: 'core' },
      ]),
      [k('a.md')],
    );
    assert.equal(s.complete, false);
  });

  test('답 없는 질문은 0개를 골라야 맞다', () => {
    assert.equal(scoreQuestion(q([]), []).correct, true);
    assert.equal(scoreQuestion(q([]), [k('a.md')]).correct, false);
  });
});

describe('summarizeScores와 settingGrid', () => {
  test('답 있는 질문과 없는 질문을 따로 센다', () => {
    const scores = [scoreQuestion(q([{ claim: 'c', paths: ['a.md'], grade: 'core' }]), [k('a.md')]), scoreQuestion(q([]), [])];
    const s = summarizeScores('x', scores);
    assert.deepEqual([s.answerable, s.complete, s.mrr, s.noAnswer, s.noAnswerCorrect], [1, 1, 1, 1, 1]);
  });

  test('본문만일 때는 가산 조합을 만들지 않아 점수 방식마다 6가지, 모두 12가지다', () => {
    const grid = settingGrid(3, { bigram: 2, bm25: 0.3 });
    assert.equal(grid.length, 12);
    assert.ok(grid.every((g) => g.options.fields === 'body+meta' || !g.options.boostMeta));
  });

  test('threshold를 주면 12가지 모두에 넣고, 주지 않으면 필드 자체가 없다', () => {
    assert.ok(settingGrid(3, { bigram: 2, bm25: 0.3 }, 'question').every((g) => g.options.threshold === 'question'));
    assert.ok(settingGrid(3, { bigram: 2, bm25: 0.3 }).every((g) => !('threshold' in g.options)));
  });

  test('겹친 수 조합은 scoring: bigram을 명시하고, BM25 조합은 BM25용 기준을 쓴다', () => {
    const grid = settingGrid(3, { bigram: 2, bm25: 0.3 });
    const [bigram, bm25] = [grid.slice(0, 6), grid.slice(6)];
    assert.ok(bigram.every((g) => g.options.scoring === 'bigram' && g.options.minScore === 2 && !g.name.includes('BM25')));
    assert.ok(bm25.every((g) => g.options.scoring === 'bm25' && g.options.minScore === 0.3 && g.name.endsWith('BM25')));
  });
});

describe('outcomeOf·summarizeByType·diffOutcomes', () => {
  const claim = (p: string) => ({ claim: 'c', paths: [p], grade: 'core' as const });
  test('일부만 찾으면 partial, 하나도 못 찾으면 fail이다', () => {
    const two = q([claim('a.md'), claim('b.md')]);
    assert.equal(outcomeOf(scoreQuestion(two, [k('a.md')])), 'partial');
    assert.equal(outcomeOf(scoreQuestion(two, [k('x.md')])), 'fail');
    assert.equal(outcomeOf(scoreQuestion(two, [k('a.md'), k('b.md')])), 'pass');
  });

  test('유형마다 성공 수를 센다', () => {
    const exact = scoreQuestion(q([claim('a.md')]), [k('a.md')]);
    const none = scoreQuestion({ ...q([]), types: ['no-answer'] }, [k('a.md')]);
    assert.deepEqual(summarizeByType([exact, none]), [
      { type: 'exact', total: 1, pass: 1 },
      { type: 'no-answer', total: 1, pass: 0 },
    ]);
  });

  test('기록과 비교해 좋아진·나빠진·새 질문을 나눈다', () => {
    const d = diffOutcomes({ a: 'fail', b: 'pass', c: 'partial' }, { a: 'pass', b: 'partial', c: 'partial', d: 'fail' });
    assert.deepEqual(d, { improved: ['a'], worsened: ['b'], missing: ['d'] });
  });


});

describe('순위만 지표와 기준 곡선', () => {
  const doc = (body: string) => `---\ntype: Policy\n---\n\n${body}\n`;
  const bundle: Bundle = new Map([
    ['a.md', doc('반품 신청 기한은 7일이다. [환불](c.md)')],
    ['b.md', doc('반품 신청은 고객센터에서 한다.')],
    ['c.md', doc('환불 일정은 영업일 기준 3일이다.')],
    ['d.md', doc('포인트 적립 안내.')],
  ]);
  const question = (id: string, text: string, paths: string[], split?: 'tune' | 'holdout'): SuiteQuestion => ({
    id,
    text,
    types: paths.length === 0 ? ['no-answer'] : ['exact'],
    claims: paths.length === 0 ? [] : [{ claim: 'c', paths, grade: 'core' }],
    review: 'draft',
    ...(split ? { split } : {}),
  });
  const suite: Suite = {
    format: 'okf-eval-suite/1',
    bundle: 'x',
    questions: [
      question('deadline', '반품 신청 기한', ['a.md'], 'tune'),
      question('refund', '환불 일정 기준', ['c.md'], 'holdout'),
      question('points', '포인트 적립', ['d.md'], 'tune'),
      question('none', '해외 반품 서류', [], 'holdout'),
    ],
  };

  test('rankGrid는 점수 방식 2 × fields 2 = 4가지다', () => {
    assert.deepEqual(
      rankGrid().map((g) => [g.options.scoring, g.options.fields]),
      [
        ['bigram', 'body'],
        ['bigram', 'body+meta'],
        ['bm25', 'body'],
        ['bm25', 'body+meta'],
      ],
    );
  });

  test('순위만 지표는 답 있는 질문만 보고, 일치 0개 개념으로 상한을 채우지 않는다', () => {
    const scores = evaluateRanking(bundle, suite, rankGrid()[0], 3);
    assert.deepEqual(scores.map((s) => s.question.id), ['deadline', 'refund', 'points']);
    assert.ok(scores.every((s) => s.picks.every((p) => p.matched.length > 0)));
    assert.deepEqual(scores.find((s) => s.question.id === 'points')!.picks.map((p) => p.path), ['d.md']);
    assert.ok(scores.every((s) => s.picks.length <= 3));
  });

  test('범위마다 split으로 나눠 센다', () => {
    const rows = rankRows(bundle, suite, 3, [undefined, 'tune', 'holdout']).filter((r) => r.setting === rankGrid()[0].name);
    assert.deepEqual(
      rows.map((r) => [r.scope, r.summary.answerable]),
      [
        ['전체', 3],
        ['tune', 2],
        ['holdout', 1],
      ],
    );
  });

  test('기준 목록은 오름차순이고 bigram은 0~8, bm25는 0~0.6을 0.05 간격으로 센다', () => {
    assert.deepEqual(CURVE_THRESHOLDS.bigram, [0, 1, 2, 3, 4, 5, 6, 7, 8]);
    assert.equal(CURVE_THRESHOLDS.bm25.length, 13);
    assert.deepEqual(CURVE_THRESHOLDS.bm25.slice(0, 4), [0, 0.05, 0.1, 0.15]);
    assert.equal(CURVE_THRESHOLDS.bm25.at(-1), 0.6);
  });

  for (const scoring of ['bigram', 'bm25'] as const)
    for (const followLinks of [false, true])
      test(`기준을 올리면 고른 개념 수와 답 있는 질문의 결과가 늘지 않는다 (${scoring}, 링크 ${followLinks ? '켬' : '끔'})`, () => {
        const options = { fields: 'body', followLinks, maxDocs: 3, minScore: 0, boostMeta: false, scoring } as const;
        const curve = thresholdCurve(bundle, suite, options, CURVE_THRESHOLDS[scoring]);
        for (let i = 1; i < curve.length; i++) {
          assert.ok(curve[i].picks <= curve[i - 1].picks);
          assert.ok(curve[i].summary.answerableEmpty >= curve[i - 1].summary.answerableEmpty);
          assert.ok(curve[i].summary.noAnswerCorrect >= curve[i - 1].summary.noAnswerCorrect);
        }
        assert.equal(curve[0].summary.noAnswerCorrect, 0);
        assert.equal(curve.at(-1)!.summary.noAnswerCorrect, 1);
      });
});

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { describeOptions, diffOutcomes, outcomeOf, scoreQuestion, settingGrid, summarizeByType, summarizeScores } from '../src/okf/evaluate.ts';
import type { Pick } from '../src/okf/retrieve.ts';
import type { SuiteQuestion } from '../src/okf/suite.ts';

const k = (path: string): Pick => ({ path, via: 'keyword', score: 2, matched: [] });
const q = (claims: SuiteQuestion['claims']): SuiteQuestion => ({ id: 'q', text: 't', types: ['exact'], claims, review: 'draft' });

describe('scoreQuestion', () => {
  test('대체 경로 중 하나만 골라도 그 주장을 찾은 것으로 센다', () => {
    const s = scoreQuestion(q([{ claim: 'c', paths: ['a.md', 'b.md'], grade: 'core' }]), [k('x.md'), k('b.md')]);
    assert.equal(s.complete, true);
    assert.equal(s.reciprocalRank, 0.5);
    assert.deepEqual(s.extra, ['x.md']);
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

  test('본문만일 때는 가산 조합을 만들지 않아 6가지다', () => {
    const grid = settingGrid(3, 2);
    assert.equal(grid.length, 6);
    assert.ok(grid.every((g) => g.options.fields === 'body+meta' || !g.options.boostMeta));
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

  test('describeOptions는 본문만일 때 가산을 표시하지 않는다', () => {
    assert.equal(describeOptions({ fields: 'body', followLinks: false, maxDocs: 3, minScore: 2, boostMeta: true }), '본문·상한 3·기준 2');
  });
});

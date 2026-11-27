import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Options } from '../src/okf/retrieve.ts';
import {
  BM25_DEFAULTS,
  bundleIdOf,
  checkSettings,
  DEFAULT_MIN_SCORE,
  DEFAULT_OPTIONS,
  describeOptions,
  describeSentence,
  gridThresholds,
  resolveSettings,
  retrievalFor,
  sameSettings,
  scoringLabel,
  withScoring,
} from '../src/okf/search-settings.ts';

const bigram: Options = { fields: 'body+meta', followLinks: true, maxDocs: 3, minScore: 2, boostMeta: false, scoring: 'bigram' };
const bm25: Options = { ...bigram, minScore: 0.3, scoring: 'bm25' };

describe('번들별 검색 설정', () => {
  test('번들 이름은 디렉터리의 마지막 이름이다', () => {
    assert.equal(bundleIdOf('bundles/sample_mart_faq/'), 'sample_mart_faq');
    assert.equal(bundleIdOf('knowledge'), 'knowledge');
  });
  test('설정이 없는 번들은 DEFAULT_OPTIONS, knowledge는 겹친 수, recipe_db는 제목·태그 가산 켬', () => {
    assert.deepEqual(retrievalFor('sample_mart_faq'), DEFAULT_OPTIONS);
    assert.equal(retrievalFor('knowledge').scoring, 'bigram');
    assert.equal(retrievalFor('knowledge').minScore, DEFAULT_MIN_SCORE.bigram);
    assert.equal(retrievalFor('recipe_db').scoring, 'bm25');
    assert.equal(retrievalFor('recipe_db').boostMeta, true);
  });
});

describe('점수 방식 전환과 덮어쓰기', () => {
  test('점수 방식을 바꾸면 기준은 그 방식의 기본값이 되고 k1·b는 버린다', () => {
    const switched = withScoring({ ...bm25, k1: 2, b: 0.5, minScore: 0.4 }, 'bigram');
    assert.deepEqual(switched, { ...bigram });
    assert.equal(withScoring(bm25, 'bm25'), bm25);
  });
  test('번들 기본값 위에 덮어쓰고, 점수 방식을 바꿀 때만 기준을 다시 정한다', () => {
    assert.equal(resolveSettings('knowledge', { scoring: 'bm25' }).minScore, DEFAULT_MIN_SCORE.bm25);
    assert.equal(resolveSettings('knowledge', { scoring: 'bm25', minScore: 0.5 }).minScore, 0.5);
    assert.equal(resolveSettings('sample_mart_faq', { scoring: 'bm25' }).minScore, DEFAULT_OPTIONS.minScore);
    assert.equal(resolveSettings('knowledge', { maxDocs: undefined }).maxDocs, 3);
  });
});

describe('checkSettings', () => {
  test('올바른 설정은 문제가 없다', () => {
    assert.deepEqual(checkSettings(bigram), []);
    assert.deepEqual(checkSettings({ ...bm25, k1: 2, b: 0.5 }), []);
  });
  test('기준의 단위와 범위는 점수 방식을 따른다', () => {
    assert.deepEqual(checkSettings({ ...bigram, minScore: 0.5 }).map((i) => i.field), ['minScore']);
    assert.deepEqual(checkSettings({ ...bm25, minScore: 3 }).map((i) => i.field), ['minScore']);
    assert.deepEqual(checkSettings({ ...bm25, minScore: 0.45 }), []);
  });
  test('상한은 1~10 정수, 무한대와 범위 밖 k1·b는 문제다', () => {
    assert.deepEqual(checkSettings({ ...bigram, maxDocs: 11 }).map((i) => i.field), ['maxDocs']);
    assert.deepEqual(checkSettings({ ...bigram, maxDocs: Infinity }).map((i) => i.field), ['maxDocs']);
    assert.deepEqual(checkSettings({ ...bm25, k1: Infinity, b: 2 }).map((i) => i.field), ['k1', 'b']);
  });
  test('k1·b는 BM25에서만 쓴다', () => {
    assert.deepEqual(checkSettings({ ...bigram, k1: 1 }).map((i) => i.field), ['k1']);
  });
});

describe('sameSettings', () => {
  test('기본값과 같은 k1·b를 적어도 같은 설정이다', () => {
    assert.ok(sameSettings(bm25, { ...bm25, k1: BM25_DEFAULTS.k1, b: BM25_DEFAULTS.b }));
    assert.ok(!sameSettings(bm25, { ...bm25, k1: 2 }));
  });
  test('본문만일 때 가산, 겹친 수일 때 k1·b는 결과에 영향이 없어 비교하지 않는다', () => {
    assert.ok(sameSettings({ ...bigram, fields: 'body' }, { ...bigram, fields: 'body', boostMeta: true }));
    assert.ok(sameSettings(bigram, { ...bigram, k1: 2 }));
    assert.ok(!sameSettings(bigram, { ...bigram, boostMeta: true }));
    assert.ok(!sameSettings(bigram, bm25));
  });
});

describe('설명', () => {
  test('describeOptions는 본문만일 때 가산을 표시하지 않는다', () => {
    assert.equal(describeOptions({ ...bigram, fields: 'body', followLinks: false, boostMeta: true }), '본문·상한 3·기준 2');
  });
  test('describeOptions는 BM25와 기본값이 아닌 k1·b, 일치율 기준을 표시한다', () => {
    const base = { ...bm25, boostMeta: true };
    assert.equal(describeOptions(base), '본문+메타·가산·링크·BM25·상한 3·일치율 기준 0.3');
    assert.equal(describeOptions({ ...base, k1: 2, minScore: 0.45 }), '본문+메타·가산·링크·BM25(k1 2, b 0.75)·상한 3·일치율 기준 0.45');
  });
  test('describeSentence도 본문만일 때 가산을 끔으로 표시한다', () => {
    assert.match(describeSentence({ ...bigram, fields: 'body', boostMeta: true }), /제목·태그 가산 끔/);
    assert.match(describeSentence(bm25), /점수 방식 BM25\(k1 1\.2, b 0\.75\)/);
  });
  test('scoringLabel은 CLI 머리말 표기다', () => {
    assert.equal(scoringLabel(bigram), 'bigram');
    assert.equal(scoringLabel({ ...bm25, k1: 2 }), 'bm25(k1=2 b=0.75)');
  });
});

describe('threshold: question', () => {
  test("'concept'은 지정하지 않은 것과 같은 설정이고 'question'은 다르다", () => {
    assert.ok(sameSettings(bm25, { ...bm25, threshold: 'concept' }));
    assert.ok(!sameSettings(bm25, { ...bm25, threshold: 'question' }));
  });
  test('점수 방식을 바꿔도 유지하고, 덮어쓰기로 켠다', () => {
    assert.equal(withScoring({ ...bm25, threshold: 'question' }, 'bigram').threshold, 'question');
    assert.equal(resolveSettings('sample_mart_faq', { threshold: 'question' }).threshold, 'question');
    assert.equal(retrievalFor('sample_mart_faq').threshold, undefined);
  });
  test('설명은 질문 판정일 때만 덧붙인다', () => {
    assert.equal(describeOptions({ ...bm25, threshold: 'question' }), '본문+메타·링크·BM25·질문 판정·상한 3·일치율 기준 0.3');
    assert.equal(describeOptions({ ...bm25, threshold: 'concept' }), describeOptions(bm25));
    assert.match(describeSentence({ ...bm25, threshold: 'question' }), /기준은 질문 판정에만/);
    assert.doesNotMatch(describeSentence(bm25), /질문 판정/);
  });
});

describe('gridThresholds', () => {
  test('현재 점수 방식의 기준만 바꾸고 다른 방식은 기본값이다', () => {
    assert.deepEqual(gridThresholds({ ...bm25, minScore: 0.25 }), { bigram: 2, bm25: 0.25 });
    assert.deepEqual(gridThresholds({ ...bigram, minScore: 4 }), { bigram: 4, bm25: 0.3 });
  });
});

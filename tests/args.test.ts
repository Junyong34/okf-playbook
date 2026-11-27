import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSearchArgs, parseSearchFlags, settingsFor } from '../src/okf/args.ts';
import { DEFAULT_MIN_SCORE, DEFAULT_OPTIONS, retrievalFor } from '../src/okf/search-settings.ts';

const ok = (argv: string[], config = {}) => {
  const r = parseSearchArgs(argv, config);
  assert.ok(r.ok, r.ok ? '' : r.error);
  return r.args;
};
const err = (argv: string[], config = {}) => {
  const r = parseSearchArgs(argv, config);
  assert.equal(r.ok, false);
  return r.ok ? '' : r.error;
};

describe('parseSearchArgs', () => {
  test('기본값은 그 번들의 검색 설정이고, 번들은 bundles/knowledge (겹친 수)', () => {
    const a = ok(['질문', '하나']);
    assert.deepEqual(a.options, retrievalFor('knowledge'));
    assert.equal(a.options.scoring, 'bigram');
    assert.equal(a.dir, 'bundles/knowledge');
    assert.deepEqual(a.positionals, ['질문', '하나']);
  });
  test('번들별 설정이 없는 번들은 DEFAULT_OPTIONS(BM25)를 쓴다', () => {
    assert.deepEqual(ok(['--dir', 'bundles/sample_mart_faq/', 'q']).options, DEFAULT_OPTIONS);
    assert.equal(DEFAULT_OPTIONS.scoring, 'bm25');
  });
  test('번들과 다른 점수 방식을 고르면 기준은 그 방식의 기본값이다', () => {
    assert.equal(ok(['--scoring', 'bm25', 'q']).options.minScore, DEFAULT_MIN_SCORE.bm25);
    assert.equal(ok(['--dir', 'bundles/sample_mart_faq', '--scoring', 'bigram', 'q']).options.minScore, DEFAULT_MIN_SCORE.bigram);
  });
  test('옵션을 검색 설정으로 바꾼다', () => {
    assert.deepEqual(ok(['--fields', 'body', '--no-links', '--max', '5', '--min', '0', 'q']).options, {
      fields: 'body', followLinks: false, maxDocs: 5, minScore: 0, boostMeta: false, scoring: 'bigram',
    });
  });
  test('--boost-meta는 title·tags 가산을 켠다 (compare 같은 fixedSetting CLI도 받는다)', () => {
    assert.equal(ok(['--boost-meta', 'q']).options.boostMeta, true);
    const r = parseSearchArgs(['--boost-meta'], { fixedSetting: true });
    assert.ok(r.ok && r.args.options.boostMeta);
  });
  test('상한·기준·fields·now가 잘못되면 오류', () => {
    assert.match(err(['--max', 'abc']), /--max/);
    assert.match(err(['--max', '0']), /--max/);
    assert.match(err(['--max', '2.5']), /--max/);
    assert.match(err(['--min', '-1']), /--min/);
    assert.match(err(['--fields', 'bdy']), /--fields/);
    assert.match(err(['--now', '어제']), /--now/);
  });
  test('--scoring bm25는 일치율 기준 기본값과 실수 기준·k1·b를 받는다', () => {
    const a = ok(['--scoring', 'bm25', 'q']).options;
    assert.equal(a.scoring, 'bm25');
    assert.equal(a.minScore, DEFAULT_MIN_SCORE.bm25);
    assert.deepEqual(ok(['--scoring', 'bm25', '--min', '0.45', '--k1', '2', '--b', '0.5', 'q']).options, {
      ...DEFAULT_OPTIONS, scoring: 'bm25', minScore: 0.45, k1: 2, b: 0.5,
    });
    assert.equal(ok(['--scoring', 'bm25'], { fixedSetting: true }).options.scoring, 'bm25');
  });
  test('scoring이 잘못되거나, 겹친 수에 실수 기준이나 k1·b를 주면 오류', () => {
    assert.match(err(['--scoring', 'tfidf']), /--scoring/);
    assert.match(err(['--min', '1.5']), /--min/);
    assert.match(err(['--k1', '1']), /--k1/);
    assert.match(err(['--scoring', 'bm25', '--b', '1.5']), /--b/);
    assert.match(err(['--scoring', 'bm25', '--k1', '-1']), /--k1/);
  });
  test('범위를 넘거나 무한대가 되는 수는 오류', () => {
    const huge = '9'.repeat(400);
    assert.match(err(['--scoring', 'bm25', '--k1', huge]), /--k1/);
    assert.match(err(['--scoring', 'bm25', '--k1', '6']), /--k1/);
    assert.match(err(['--scoring', 'bm25', '--min', '3']), /--min/);
    assert.match(err(['--max', huge]), /--max/);
    assert.match(err(['--min', huge]), /--min/);
  });
  test('알 수 없는 옵션은 오류', () => {
    assert.ok(err(['--maxx', '3']));
  });
  test('fixedSetting이면 --fields·--no-links를 받지 않는다', () => {
    assert.ok(err(['--fields', 'body'], { fixedSetting: true }));
    assert.deepEqual(ok(['--max', '4'], { fixedSetting: true }).options.maxDocs, 4);
  });
  test('--threshold는 concept 또는 question이고, fixedSetting CLI는 받지 않는다', () => {
    assert.equal(ok(['--threshold', 'question']).options.threshold, 'question');
    assert.equal(ok([]).options.threshold, undefined);
    assert.match(err(['--threshold', 'doc']), /--threshold/);
    assert.ok(err(['--threshold', 'question'], { fixedSetting: true }));
  });
  test('extra 옵션 값을 돌려준다', () => {
    assert.equal(ok(['--prompt', 'p.txt'], { extra: { prompt: { type: 'string' } } }).extra.prompt, 'p.txt');
  });
});

describe('parseSearchFlags·settingsFor (eval처럼 번들을 나중에 아는 CLI)', () => {
  test('noDir면 --dir을 받지 않고, 준 값만 overrides에 담는다', () => {
    const r = parseSearchFlags(['--max', '5', 'evals/x.yaml'], { noDir: true });
    assert.ok(r.ok);
    assert.deepEqual(r.ok && r.args.overrides, { maxDocs: 5 });
    assert.equal(parseSearchFlags(['--dir', 'x'], { noDir: true }).ok, false);
  });
  test('숫자 형식이 아니면 해석 단계에서 막는다', () => {
    for (const raw of ['1e1', '0x10', '3.0.1', '-1']) {
      const r = parseSearchFlags(['--max', raw], { noDir: true });
      assert.equal(r.ok, false, raw);
    }
  });
  test('settingsFor는 번들 기본값 위에 덮어쓰고 범위를 검사한다', () => {
    const ok = settingsFor('sample_mart_faq', { minScore: 0.25 });
    assert.ok(ok.ok && ok.args.scoring === 'bm25' && ok.args.minScore === 0.25);
    const bad = settingsFor('knowledge', { minScore: 0.25 });
    assert.ok(!bad.ok && /--min/.test(bad.error));
    const big = settingsFor('knowledge', { maxDocs: 11 });
    assert.ok(!big.ok && /--max/.test(big.error));
  });
});

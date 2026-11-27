import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadBundle } from '../src/okf/load.ts';
import { QUESTIONS } from '../src/okf/compare.ts';
import { checkSuitePaths, parseSuite } from '../src/okf/suite.ts';

const header = 'format: okf-eval-suite/1\nbundle: bundles/knowledge\n';
const errorsOf = (text: string) => parseSuite(text).issues.filter((i) => i.level === 'error').map((i) => i.message);

describe('parseSuite', () => {
  test('최소 질문을 읽고 grade 기본값은 core다', () => {
    const { suite, issues } = parseSuite(`${header}questions:
  - id: a
    text: 질문
    types: [exact]
    review: draft
    claims:
      - claim: 주장
        paths: [policies/returns.md]
`);
    assert.deepEqual(issues, []);
    assert.deepEqual(suite?.questions[0].claims, [{ claim: '주장', paths: ['policies/returns.md'], grade: 'core' }]);
  });

  test('count는 1보다 클 때만 남기고, 정수가 아니거나 paths 수를 넘으면 오류다', () => {
    const claimWith = (count: string) => `${header}questions:
  - {id: a, text: x, types: [exact], review: draft, claims: [{claim: c, paths: [a.md, b.md], count: ${count}}]}
`;
    assert.deepEqual(parseSuite(claimWith('2')).suite?.questions[0].claims[0], { claim: 'c', paths: ['a.md', 'b.md'], grade: 'core', count: 2 });
    assert.deepEqual(parseSuite(claimWith('1')).suite?.questions[0].claims[0], { claim: 'c', paths: ['a.md', 'b.md'], grade: 'core' });
    for (const bad of ['3', '0', '1.5', 'two']) assert.ok(errorsOf(claimWith(bad)).some((m) => m.includes('count')), bad);
  });

  test('format이 다르면 오류다', () => {
    assert.ok(errorsOf('format: other\nbundle: b\nquestions: []\n').some((m) => m.includes('format')));
  });

  test('id 중복과 알 수 없는 유형은 오류다', () => {
    const errors = errorsOf(`${header}questions:
  - {id: a, text: x, types: [exact], review: draft, claims: [{claim: c, paths: [p.md]}]}
  - {id: a, text: y, types: [weird], review: draft, claims: [{claim: c, paths: [p.md]}]}
`);
    assert.ok(errors.some((m) => m.includes('중복')));
    assert.ok(errors.some((m) => m.includes('weird')));
  });

  test('no-answer와 claims는 서로 맞아야 한다', () => {
    const errors = errorsOf(`${header}questions:
  - {id: a, text: x, types: [no-answer], review: draft, claims: [{claim: c, paths: [p.md]}]}
  - {id: b, text: y, types: [exact], review: draft, claims: []}
`);
    assert.ok(errors.some((m) => m.includes('no-answer 질문은')));
    assert.ok(errors.some((m) => m.includes('claims가 비었으면')));
  });

  test('같은 group이 다른 split에 있으면 오류다', () => {
    const errors = errorsOf(`${header}questions:
  - {id: a, text: x, types: [exact], group: g, split: tune, review: draft, claims: [{claim: c, paths: [p.md]}]}
  - {id: b, text: y, types: [paraphrase], group: g, split: holdout, review: draft, claims: [{claim: c, paths: [p.md]}]}
`);
    assert.ok(errors.some((m) => m.includes('서로 다른 split')));
  });

  test('알 수 없는 키는 경고만 낸다', () => {
    const { suite, issues } = parseSuite(`${header}questions:
  - {id: a, text: x, types: [exact], review: draft, extra: 1, claims: [{claim: c, paths: [p.md]}]}
`);
    assert.ok(suite);
    assert.deepEqual(issues.map((i) => i.level), ['warning']);
  });
});

describe('저장소의 평가셋', () => {
  for (const file of ['evals/knowledge.yaml', 'evals/sample_mart_faq.yaml']) {
    test(`${file}은 오류 없이 읽히고 경로가 모두 개념이다`, async () => {
      const { suite, issues } = parseSuite(await readFile(file, 'utf8'));
      assert.deepEqual(issues, []);
      assert.ok(suite);
      assert.deepEqual(checkSuitePaths(suite, await loadBundle(suite.bundle)), []);
    });
  }

  test('knowledge.yaml은 compare.ts QUESTIONS와 질문·기대 경로가 같다', async () => {
    const { suite } = parseSuite(await readFile('evals/knowledge.yaml', 'utf8'));
    const fromSuite = suite!.questions.map((q) => ({ id: q.id, text: q.text, expected: q.claims.flatMap((c) => c.paths).sort() }));
    const fromCode = QUESTIONS.map((q) => ({ id: q.id, text: q.text, expected: [...q.expected].sort() }));
    assert.deepEqual(fromSuite, fromCode);
  });

  test('없는 경로는 checkSuitePaths가 잡는다', async () => {
    const { suite } = parseSuite(`${header}questions:
  - {id: a, text: x, types: [exact], review: draft, claims: [{claim: c, paths: [nope.md]}]}
`);
    const issues = checkSuitePaths(suite!, await loadBundle('bundles/knowledge'));
    assert.equal(issues.length, 1);
    assert.match(issues[0].message, /nope\.md/);
  });
});

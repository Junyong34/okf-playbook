import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { citationSources, normalizeCitations } from '../web/src/features/qa/citations.ts';
import { NO_PICKS_ANSWER } from '../web/src/features/qa/labels.ts';
import { checkAnswer, extractCitations, NO_EVIDENCE } from '../src/okf/answer.ts';

describe('normalizeCitations', () => {
  test('경로 여러 개를 칩 하나씩으로 나눈다', () => {
    assert.equal(normalizeCitations('가능합니다. [policies/returns.md, processes/refunds.md]'), '가능합니다. [policies/returns.md][processes/refunds.md]');
  });
  test('앞의 /를 뗀다', () => {
    assert.equal(normalizeCitations('가능합니다. [/policies/returns.md]'), '가능합니다. [policies/returns.md]');
  });
  test('Markdown 링크 [글자](주소)는 건드리지 않는다', () => {
    assert.equal(normalizeCitations('[안내.md](https://example.com)'), '[안내.md](https://example.com)');
  });
  test('keepOnly를 주면 그 밖의 인용 표시를 지운다 (상담 화면)', () => {
    assert.equal(
      normalizeCitations('가능합니다. [policies/returns.md, policies/shipping.md]\n무료입니다. [policies/shipping.md]', { keepOnly: ['policies/returns.md'] }),
      '가능합니다. [policies/returns.md]\n무료입니다.',
    );
  });
  test('.md가 아닌 대괄호는 그대로 둔다', () => {
    assert.equal(normalizeCitations('[참고] 7일 이내'), '[참고] 7일 이내');
  });
});

describe('citationSources', () => {
  test('준 문서만 칩이 되고 제목이 없으면 경로', () => {
    const titles = new Map([['policies/returns.md', '반품 정책']]);
    assert.deepEqual(citationSources(['policies/returns.md', 'processes/refunds.md'], (p) => titles.get(p)), {
      'policies/returns.md': { title: '반품 정책' },
      'processes/refunds.md': { title: 'processes/refunds.md' },
    });
  });
});

describe('인용 검사와 화면 표시가 같은 정의를 쓴다', () => {
  test('칩으로 바꾸는 경로와 인용 검사가 읽는 경로가 같다', () => {
    const answer = '가능합니다. [policies/returns.md, /processes/refunds.md] 자세히는 [안내.md](https://example.com)';
    const chips = [...normalizeCitations(answer).matchAll(/\[([^\]]+\.md)\](?!\()/g)].map((m) => m[1]);
    assert.deepEqual(chips, extractCitations(answer));
  });
  test('개념을 못 고를 때 쓰는 답은 근거 없음 선언으로 판정된다', () => {
    assert.match(NO_PICKS_ANSWER, NO_EVIDENCE);
    assert.equal(checkAnswer(NO_PICKS_ANSWER, []).noEvidence, true);
  });
});

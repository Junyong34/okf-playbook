import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBundle } from '../src/okf/load.ts';
import { HF_FAQ_ANSWER_FORMAT, RECIPE_ANSWER_FORMAT } from '../web/src/config/answerFormats.ts';
import {
  assessAllMode,
  buildAgentModelRequest,
  buildAllModelRequest,
  buildModelRequest,
  buildTocModelRequest,
  estimateTocTokens,
  estimateTokens,
  HAIKU_HIGH_TIER_TOKENS,
  MODEL_INSTRUCTION,
  userContentLength,
  userContentText,
  type AssemblyStep,
} from '../src/okf/request.ts';
import type { Bundle } from '../src/okf/types.ts';

const NOW = new Date('2026-12-10T03:00:00Z');
const stepOf = <K extends AssemblyStep['kind']>(steps: AssemblyStep[], kind: K) =>
  steps.find((s): s is Extract<AssemblyStep, { kind: K }> => s.kind === kind);

const mixedBundle: Bundle = new Map([
  ['index.md', '---\nokf_version: "0.3"\ntitle: 테스트 번들\n---\n\n# 목차\n'],
  ['log.md', '# 변경 기록\n'],
  ['notes/readme.md', '# frontmatter 없는 일반 메모\n'],
  ['topics/refund.md', '---\ntype: Topic\ntitle: 환불 주제 허브\n---\n\n# 환불 모음\n\n환불 안내 모음.\n'],
  ['references/faq.md', '---\ntype: Reference\ntitle: 원문 FAQ\n---\n\n# 원문\n\n원문 내용.\n'],
  ['policies/returns.md', '---\ntype: Policy\ntitle: 반품 정책\nverified:\n  - by: human:test\nstale_after: 2026-01-01\n---\n\n# 반품\n\n7일 이내.\n'],
]);

describe('userContentText · userContentLength', () => {
  test('문자열과 TextBlock 배열 모두에서 텍스트와 총 길이를 구한다', () => {
    assert.equal(userContentText('hello'), 'hello');
    assert.equal(userContentLength('hello'), 5);
    const blocks = [
      { type: 'text' as const, text: 'abc', cache_control: { type: 'ephemeral' as const } },
      { type: 'text' as const, text: 'defg' },
    ];
    assert.equal(userContentText(blocks), 'abcdefg');
    assert.equal(userContentLength(blocks), 7);
  });
});

describe('buildAllModelRequest', () => {
  test('index.md·log.md·비개념은 빼고 Topic·Reference를 포함한 모든 개념을 경로순·본문만으로 넣는다', () => {
    const { request, record } = buildAllModelRequest(mixedBundle, '환불 어떻게 하나요?', {
      bundleId: 'custom',
      answerFormat: '- 간결하게 답한다.',
      voice: { path: 'docs/voice.md', text: '공손한 말투.' },
      now: NOW,
    });
    assert.ok(request);

    const expectedPaths = ['policies/returns.md', 'references/faq.md', 'topics/refund.md'];
    assert.deepEqual(record.providedPaths, expectedPaths);

    const allStep = stepOf(record.steps, 'all-concepts')!;
    assert.equal(allStep.total, 3);
    assert.equal(allStep.topics, 1);
    assert.equal(allStep.references, 1);
    assert.ok(allStep.bodyChars > 0);
    assert.ok(allStep.estimatedTokens > 0);

    const docsStep = stepOf(record.steps, 'documents')!;
    assert.deepEqual(docsStep.documents.map((d) => d.path), expectedPaths);
    assert.ok(docsStep.documents.every((d) => d.source.kind === 'all' && d.frontmatterRemoved));

    const content = request.messages[0].content;
    assert.ok(Array.isArray(content));
    assert.equal(content.length, 2);
    assert.deepEqual(content[0].cache_control, { type: 'ephemeral' });
    assert.equal(content[1].cache_control, undefined);
    assert.ok(content[0].text.startsWith('<today>2026-12-10</today>\n\n<documents>\n'));
    assert.ok(content[0].text.endsWith('</documents>'));
    assert.equal(content[1].text, '<question>환불 어떻게 하나요?</question>');

    const posPolicy = content[0].text.indexOf('<document path="policies/returns.md">');
    const posRef = content[0].text.indexOf('<document path="references/faq.md">');
    const posTopic = content[0].text.indexOf('<document path="topics/refund.md">');
    assert.ok(posPolicy !== -1 && posPolicy < posRef && posRef < posTopic);
    assert.doesNotMatch(content[0].text, /verified:|stale_after:|okf_version|일반 메모|변경 기록/);

    const reqStep = stepOf(record.steps, 'request')!;
    assert.equal(reqStep.userChars, userContentLength(content));
    assert.notEqual(reqStep.userChars, content.length);

    const searchSame = buildModelRequest(
      mixedBundle,
      '다른 질문',
      [{ path: 'policies/returns.md', via: 'keyword', score: 1, matched: ['반품'] }],
      {
        answerFormat: '- 간결하게 답한다.',
        voice: { path: 'docs/voice.md', text: '공손한 말투.' },
        now: NOW,
      },
    );
    assert.equal(request.system, searchSame.request!.system);
    assert.ok(request.system.startsWith(MODEL_INSTRUCTION));
  });

  test('개념이 하나도 없으면 skipped(no-concepts)로 요청을 만들지 않는다', () => {
    const emptyBundle: Bundle = new Map([['index.md', '---\nokf_version: "0.3"\n---\n\n# 빈 번들\n']]);
    const { request, record } = buildAllModelRequest(emptyBundle, '질문', { now: NOW });
    assert.equal(request, null);
    assert.deepEqual(record.providedPaths, []);
    assert.deepEqual(record.steps.map((s) => s.kind), ['question', 'skipped']);
    const skipped = stepOf(record.steps, 'skipped')!;
    assert.equal(skipped.reason, 'no-concepts');
  });

  test('recipe_db는 bundleId와 실제 번들 모두 all이 차단된다', async () => {
    const byId = assessAllMode(mixedBundle, 'recipe_db');
    assert.equal(byId.allowed, false);
    assert.ok(byId.blockedReason);

    const blockedResult = buildAllModelRequest(mixedBundle, '레시피 추천', { bundleId: 'recipe_db', now: NOW });
    assert.equal(blockedResult.request, null);
    assert.equal(stepOf(blockedResult.record.steps, 'skipped')!.reason, 'blocked');
    assert.ok(stepOf(blockedResult.record.steps, 'skipped')!.detail);

    const recipes = await loadBundle('bundles/recipe_db');
    const realAssessment = assessAllMode(recipes, 'recipe_db');
    assert.equal(realAssessment.allowed, false);
    assert.equal(realAssessment.exceedsHaikuStandardTier, true);
    const realSizeBlocked = assessAllMode(recipes);
    assert.equal(realSizeBlocked.allowed, false);
  });

  test('실제 번들 크기에 따라 Haiku 10만 토큰 고단가 경고를 판정한다', async () => {
    const knowledge = assessAllMode(await loadBundle('bundles/knowledge'), 'knowledge');
    assert.equal(knowledge.allowed, true);
    assert.equal(knowledge.conceptCount, 4);
    assert.equal(knowledge.referenceCount, 1);
    assert.equal(knowledge.exceedsHaikuStandardTier, false);

    const mart = assessAllMode(await loadBundle('bundles/sample_mart_faq'), 'sample_mart_faq');
    assert.equal(mart.allowed, true);
    assert.equal(mart.conceptCount, 286);
    assert.equal(mart.topicCount, 28);
    assert.equal(mart.exceedsHaikuStandardTier, false);

    const hf = assessAllMode(await loadBundle('bundles/hf_faq'), 'hf_faq');
    assert.equal(hf.allowed, true);
    assert.equal(hf.conceptCount, 304);
    assert.equal(hf.topicCount, 24);
    assert.equal(hf.exceedsHaikuStandardTier, true);
  });

  test('목차 방식은 recipe_db에서만 10만 토큰을 넘는다', async () => {
    assert.ok(estimateTocTokens(await loadBundle('bundles/recipe_db')) > HAIKU_HIGH_TIER_TOKENS);
    assert.ok(estimateTocTokens(await loadBundle('bundles/hf_faq')) < HAIKU_HIGH_TIER_TOKENS);
  });

  test('번들 답변 형식은 어느 방식의 요청에도 없는 태그를 가리키지 않는다', () => {
    for (const answerFormat of [RECIPE_ANSWER_FORMAT, HF_FAQ_ANSWER_FORMAT]) {
      for (const build of [buildTocModelRequest, buildAgentModelRequest, buildAllModelRequest]) {
        const { request } = build(mixedBundle, '추천해 줘', { answerFormat, now: NOW });
        const block = request!.system.match(/<answer_format>\n([\s\S]*?)\n<\/answer_format>/)![1];
        assert.equal(block, answerFormat);
        assert.doesNotMatch(block, /<[a-z_]+>/);
      }
    }
  });

  test('estimateTokens는 한글·영숫자·기호 추정치를 반환한다', () => {
    assert.equal(estimateTokens(''), 0);
    assert.equal(estimateTokens('가나다라마바사아자차'), 9);
    assert.equal(estimateTokens('abcdefg'), 2);
  });
});

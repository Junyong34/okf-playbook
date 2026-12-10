import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBundle } from '../src/okf/load.ts';
import { executeBundleTool, toolGrep, toolRead, toolScan } from '../src/okf/tools.ts';
import type { Bundle } from '../src/okf/types.ts';

const sampleBundle: Bundle = new Map([
  ['index.md', '---\nokf_version: "0.3"\ntitle: 샘플\n---\n\n# 목차\n\n반품과 환불 안내.\n'],
  ['log.md', '# 변경 기록\n\n- 2026-12-01 초기 작성\n'],
  ['notes/memo.md', '# frontmatter 없는 메모\n\n반품 메모.\n'],
  [
    'processes/refunds.md',
    '---\ntype: Process\ntitle: 환불 절차\ndescription: 카드 취소 및 계좌 환불 일정\ntags: [환불, 결제]\nstatus: draft\nverified:\n  - by: human:alice\n    at: 2026-12-01\nstale_after: 2027-01-01\ntrust: high\n---\n\n# 환불 일정\n\n승인 후 영업일 3~5일 이내 환불됩니다.\n',
  ],
  [
    'policies/returns.md',
    '---\ntype: Policy\ntitle: 반품 정책\ndescription: 수령 후 7일 이내 반품 기준\ntags: [반품, 배송]\nverified:\n  - by: human:bob\n    at: 2026-12-01\nstale_after: 2026-06-01\n---\n\n# 반품 조건\n\n상품 수령 후 7일 이내 반품 가능합니다.\n비밀 키워드: RETURN_BODY_ONLY\n',
  ],
  [
    'policies/old-returns.md',
    '---\ntype: Policy\ntitle: 구 반품 정책\ndescription: 이전 기준\ntags: [반품]\nstatus: deprecated\n---\n\n# 구 기준\n\n폐기된 반품 규정.\n',
  ],
]);

describe('toolRead', () => {
  test('개념 본문을 읽고 frontmatter를 제거하며 readPaths에 기록한다', () => {
    const out = toolRead(sampleBundle, { path: 'policies/returns.md' });
    assert.equal(out.ok, true);
    if (!out.ok) return;
    assert.equal(out.kind, 'concept');
    assert.equal(out.path, 'policies/returns.md');
    assert.deepEqual(out.readPaths, ['policies/returns.md']);
    assert.match(out.content, /상품 수령 후 7일 이내 반품 가능합니다/);
    assert.doesNotMatch(out.content, /verified:|stale_after:|human:bob|type: Policy/);
  });

  test('앞에 슬래시가 있어도 정규화하고 index.md는 readPaths에서 제외한다', () => {
    const out = toolRead(sampleBundle, { path: '/index.md' });
    assert.equal(out.ok, true);
    if (!out.ok) return;
    assert.equal(out.kind, 'index');
    assert.equal(out.path, 'index.md');
    assert.deepEqual(out.readPaths, []);
    assert.equal(out.content, '# 목차\n\n반품과 환불 안내.');
  });

  test('없는 경로·비마크다운·log.md·일반 문서는 거부한다', () => {
    assert.equal(toolRead(sampleBundle, { path: 'missing.md' }).ok, false);
    assert.equal(toolRead(sampleBundle, { path: '   ' }).ok, false);
    assert.equal(toolRead(sampleBundle, { path: 'log.md' }).ok, false);
    assert.equal(toolRead(sampleBundle, { path: 'notes/memo.md' }).ok, false);
  });
});

describe('toolScan', () => {
  test('경로 알파벳순으로 정렬하고 전체 N개 중 M개와 seenPaths를 반환하며 신뢰 메타를 숨긴다', () => {
    const out = toolScan(sampleBundle, {});
    assert.equal(out.ok, true);
    assert.equal(out.total, 3);
    assert.equal(out.shown, 3);
    assert.equal(out.limit, 30);
    assert.deepEqual(out.seenPaths, [
      'policies/old-returns.md',
      'policies/returns.md',
      'processes/refunds.md',
    ]);
    assert.ok(out.content.startsWith('전체 3개 중 3개 (offset 0, limit 30)'));
    assert.doesNotMatch(out.content, /verified|stale_after|trust|human:alice|human:bob/);
  });

  test('type·tag·status(current 포함)·grep 필터를 대소문자 무시 AND로 적용한다', () => {
    const byTypeAndTag = toolScan(sampleBundle, { type: 'policy', tag: '배송' });
    assert.deepEqual(byTypeAndTag.seenPaths, ['policies/returns.md']);

    const byCurrent = toolScan(sampleBundle, { status: 'current' });
    assert.deepEqual(byCurrent.seenPaths, ['policies/returns.md', 'processes/refunds.md']);

    const byDeprecated = toolScan(sampleBundle, { status: 'deprecated' });
    assert.deepEqual(byDeprecated.seenPaths, ['policies/old-returns.md']);

    const byGrep = toolScan(sampleBundle, { grep: '영업일 3~5일' });
    assert.deepEqual(byGrep.seenPaths, ['processes/refunds.md']);
  });

  test('limit 기본값 30, 최대 50 상한과 offset 페이지네이션을 지킨다', async () => {
    const mart = await loadBundle('bundles/sample_mart_faq');
    const def = toolScan(mart, {});
    assert.equal(def.limit, 30);
    assert.equal(def.shown, 30);
    assert.ok(def.total > 200);

    const capped = toolScan(mart, { limit: 999, offset: 5 });
    assert.equal(capped.limit, 50);
    assert.equal(capped.offset, 5);
    assert.equal(capped.shown, 50);
    assert.ok(capped.content.startsWith(`전체 ${capped.total}개 중 50개 (offset 5, limit 50)`));
    const sorted = [...capped.seenPaths].sort((a, b) => a.localeCompare(b));
    assert.deepEqual(capped.seenPaths, sorted);
  });
});

describe('toolGrep', () => {
  test('frontmatter는 제외하고 본문만 대소문자 무시로 검색해 경로순으로 반환한다', () => {
    const fmOnly = toolGrep(sampleBundle, { text: 'human:alice' });
    assert.equal(fmOnly.ok, true);
    if (!fmOnly.ok) return;
    assert.equal(fmOnly.total, 0);
    assert.deepEqual(fmOnly.seenPaths, []);

    const bodyHit = toolGrep(sampleBundle, { text: 'return_body_only' });
    assert.equal(bodyHit.ok, true);
    if (!bodyHit.ok) return;
    assert.equal(bodyHit.total, 1);
    assert.equal(bodyHit.shown, 1);
    assert.deepEqual(bodyHit.seenPaths, ['policies/returns.md']);
    assert.match(bodyHit.content, /^전체 1개 중 1개\npolicies\/returns\.md:\d+: 비밀 키워드: RETURN_BODY_ONLY$/);
  });

  test('limit 기본값 20, 최대 50 상한과 빈 검색어 오류를 지킨다', async () => {
    const empty = toolGrep(sampleBundle, { text: '   ' });
    assert.equal(empty.ok, false);

    const mart = await loadBundle('bundles/sample_mart_faq');
    const def = toolGrep(mart, { text: '배송' });
    assert.equal(def.ok, true);
    if (!def.ok) return;
    assert.equal(def.limit, 20);
    assert.equal(def.shown, 20);

    const capped = toolGrep(mart, { text: '배송', limit: 120 });
    assert.equal(capped.ok, true);
    if (!capped.ok) return;
    assert.equal(capped.limit, 50);
    assert.equal(capped.shown, 50);
  });
});

describe('executeBundleTool', () => {
  test('read·scan·grep을 실행하고 잘못된 도구·입력에는 isError: true를 반환한다', () => {
    const okRead = executeBundleTool(sampleBundle, 'read', { path: 'policies/returns.md' });
    assert.equal(okRead.isError, false);
    assert.deepEqual(okRead.readPaths, ['policies/returns.md']);

    const okScan = executeBundleTool(sampleBundle, 'scan', { type: 'Process', limit: null });
    assert.equal(okScan.isError, false);
    assert.deepEqual(okScan.seenPaths, ['processes/refunds.md']);

    const okGrep = executeBundleTool(sampleBundle, 'grep', { text: '환불', limit: 5 });
    assert.equal(okGrep.isError, false);
    assert.deepEqual(okGrep.seenPaths, ['processes/refunds.md']);

    assert.equal(executeBundleTool(sampleBundle, 'unknown', {}).isError, true);
    assert.equal(executeBundleTool(sampleBundle, 'read', null).isError, true);
    assert.equal(executeBundleTool(sampleBundle, 'read', { path: 123 }).isError, true);
    assert.equal(executeBundleTool(sampleBundle, 'read', { path: 'none.md' }).isError, true);
    assert.equal(executeBundleTool(sampleBundle, 'scan', { limit: '10' }).isError, true);
    assert.equal(executeBundleTool(sampleBundle, 'grep', { text: '' }).isError, true);
  });
});

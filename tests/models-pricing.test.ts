import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  estimateRunCost,
  estimateTurnCost,
  HAIKU_HIGH_TIER_PROMPT_TOKENS,
  MODEL_PRICING,
  PRICING_CHECKED_AT,
  PRICING_SOURCE,
  resolvePricingModelId,
} from '../shared/claude/models.ts';

const closeTo = (actual: number, expected: number, eps = 1e-12) => {
  assert.ok(Math.abs(actual - expected) <= eps, `expected ${actual} to be within ${eps} of ${expected}`);
};

describe('resolvePricingModelId', () => {
  test('알려진 모델 ID와 날짜 접미사 버전을 해석하고 모르는 모델은 null', () => {
    assert.equal(resolvePricingModelId('claude-opus-5-5'), 'claude-opus-5-5');
    assert.equal(resolvePricingModelId('claude-sonnet-5-5'), 'claude-sonnet-5-5');
    assert.equal(resolvePricingModelId('claude-haiku-5-5'), 'claude-haiku-5-5');
    assert.equal(resolvePricingModelId('claude-haiku-5-5-20261001'), 'claude-haiku-5-5');
    assert.equal(resolvePricingModelId('claude-sonnet-5-5-20260929'), 'claude-sonnet-5-5');
    assert.equal(resolvePricingModelId('unknown-model'), null);
    assert.equal(resolvePricingModelId('toString'), null);
  });

  test('이름이 겹치는 이전 세대 fallback 모델을 5.5와 섞지 않는다', () => {
    assert.equal(resolvePricingModelId('claude-opus-5'), 'claude-opus-5');
    assert.equal(resolvePricingModelId('claude-opus-5@20260701'), 'claude-opus-5');
    assert.equal(resolvePricingModelId('claude-opus-5-5-20260901'), 'claude-opus-5-5');
    assert.equal(resolvePricingModelId('claude-opus-5-6'), null);
  });

  test('가격표 메타데이터가 정의되어 있다', () => {
    assert.match(PRICING_CHECKED_AT, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(PRICING_SOURCE, /^https:\/\//);
    assert.ok(MODEL_PRICING['claude-haiku-5-5'].over100k);
  });
});

describe('estimateTurnCost', () => {
  test('Opus 5.5와 Sonnet 5.5는 10만 토큰을 넘어도 단일 구간 단가로 계산한다', () => {
    const opus = estimateTurnCost('claude-opus-5-5', { input: 50_000, output: 1_000, cacheRead: 80_000, cacheWrite: 10_000 })!;
    assert.equal(opus.highTierApplied, false);
    closeTo(opus.usd, (50_000 * 4.0 + 1_000 * 20.0 + 80_000 * 0.2 + 10_000 * 5.0) / 1_000_000);

    const sonnet = estimateTurnCost('claude-sonnet-5-5', { input: 50_000, output: 1_000, cacheRead: 80_000, cacheWrite: 10_000 })!;
    assert.equal(sonnet.highTierApplied, false);
    closeTo(sonnet.usd, (50_000 * 2.0 + 1_000 * 10.0 + 80_000 * 0.1 + 10_000 * 2.5) / 1_000_000);
  });

  test('Haiku 5.5는 input + cacheRead + cacheWrite <= 100,000이면 기본 단가, 초과면 고단가', () => {
    const atLimit = estimateTurnCost('claude-haiku-5-5', {
      input: 10_000,
      output: 1_000,
      cacheRead: 80_000,
      cacheWrite: HAIKU_HIGH_TIER_PROMPT_TOKENS - 90_000,
    })!;
    assert.equal(atLimit.highTierApplied, false);
    closeTo(atLimit.usd, (10_000 * 0.1 + 1_000 * 0.5 + 80_000 * 0.01 + 10_000 * 0.125) / 1_000_000);

    const overLimit = estimateTurnCost('claude-haiku-5-5', {
      input: 1_000,
      output: 1_000,
      cacheRead: 99_001,
      cacheWrite: 0,
    })!;
    assert.equal(overLimit.highTierApplied, true);
    closeTo(overLimit.usd, (1_000 * 0.5 + 1_000 * 2.5 + 99_001 * 0.05) / 1_000_000);
  });

  test('fallback으로 servedModel이 바뀌면 실제 응답 모델 단가를 쓰고 모르는 모델은 null', () => {
    const usage = { input: 1_000, output: 100, cacheRead: 10_000, cacheWrite: 2_000 };
    const opusFallback = (1_000 * 5.0 + 100 * 25.0 + 10_000 * 0.5 + 2_000 * 6.25) / 1_000_000;
    closeTo(estimateTurnCost('claude-opus-4-8', usage)!.usd, opusFallback);
    closeTo(estimateTurnCost('claude-opus-5', usage)!.usd, opusFallback);
    closeTo(estimateTurnCost('claude-sonnet-5', usage)!.usd, (1_000 * 2.0 + 100 * 10.0 + 10_000 * 0.2 + 2_000 * 2.5) / 1_000_000);
    assert.equal(estimateTurnCost('gpt-5', { input: 10, output: 10, cacheRead: 0, cacheWrite: 0 }), null);
  });
});

describe('estimateRunCost', () => {
  test('과금된 거절 시도는 거절한 모델 단가로 더한다', () => {
    const cost = estimateRunCost([
      {
        servedModel: 'claude-opus-4-8',
        usage: { input: 1_000, output: 200, cacheRead: 0, cacheWrite: 0 },
        billedDeclines: [{ model: 'claude-opus-5-5', usage: { input: 1_000, output: 30, cacheRead: 0, cacheWrite: 0 } }],
      },
    ])!;
    assert.equal(cost.includesDeclines, true);
    closeTo(cost.usd, (1_000 * 5.0 + 200 * 25.0 + 1_000 * 4.0 + 30 * 20.0) / 1_000_000);
  });

  test('호출마다 모델 단가와 구간을 따로 적용해 합산한다', () => {
    const single = estimateRunCost([{ servedModel: 'claude-haiku-5-5', usage: { input: 1_000, output: 200, cacheRead: 0, cacheWrite: 0 } }])!;
    closeTo(single.usd, (1_000 * 0.1 + 200 * 0.5) / 1_000_000);

    const multi = estimateRunCost(
      [
        { servedModel: 'claude-haiku-5-5', usage: { input: 1_000, output: 500, cacheRead: 0, cacheWrite: 0 } },
        { servedModel: 'claude-haiku-5-5', usage: { input: 100_001, output: 1_000, cacheRead: 0, cacheWrite: 0 } },
      ],
    )!;
    assert.equal(multi.highTierApplied, true);
    closeTo(multi.usd, (1_000 * 0.1 + 500 * 0.5 + 100_001 * 0.5 + 1_000 * 2.5) / 1_000_000);

    const mixedFallback = estimateRunCost(
      [
        { servedModel: 'claude-opus-5-5', usage: { input: 1_000, output: 100, cacheRead: 0, cacheWrite: 0 } },
        { servedModel: 'claude-sonnet-5-5', usage: { input: 1_000, output: 100, cacheRead: 0, cacheWrite: 0 } },
      ],
    )!;
    closeTo(mixedFallback.usd, (1_000 * 4.0 + 100 * 20.0 + 1_000 * 2.0 + 100 * 10.0) / 1_000_000);

    assert.equal(
      estimateRunCost(
        [{ servedModel: 'unknown', usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0 } }],
      ),
      null,
    );
  });
});

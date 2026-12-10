import { useEffect, useState } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { HStack } from '@astryxdesign/core/Layout';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Text } from '@astryxdesign/core/Text';
import { Tooltip } from '@astryxdesign/core/Tooltip';
import { PRICING_CHECKED_AT } from '@claude/models.ts';
import { modelLabel } from '@/config/models.ts';
import { MODE_LABEL, PHASE_LABEL } from '@/features/qa/labels.ts';
import { conceptCountLabel, formatCostUsd, runCostOf, runTurnsCountOf, runUsageOf, type QaRun } from '@/features/qa/runs.ts';
import { formatDuration, formatNumber } from '@/shared/utils/format.ts';
import { CacheStateBadge } from './ComparisonBadges.tsx';

function useElapsed(run: QaRun): number {
  const [now, setNow] = useState(() => Date.now());
  const running = run.finishedAt === null;
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(timer);
  }, [running]);
  return (run.finishedAt ?? now) - run.startedAt;
}

function Item({ label, value }: { label: string; value: string }) {
  return (
    <HStack gap={1} vAlign="center">
      <Text type="supporting">{label}</Text>
      <Text type="label" hasTabularNumbers>
        {value}
      </Text>
    </HStack>
  );
}

export function RunSummary({ run }: { run: QaRun }) {
  const phase = PHASE_LABEL[run.phase];
  const elapsed = useElapsed(run);
  const usage = runUsageOf(run);
  const turnsCount = runTurnsCountOf(run);
  const requested = run.input.generation.model;
  const fallbackTurn = run.turns.filter((t) => t.fallbackUsed).at(-1);
  const fallbackUsed = run.result?.fallbackUsed ?? Boolean(fallbackTurn);
  const served = run.result?.servedModel ?? fallbackTurn?.servedModel ?? run.turns.at(-1)?.servedModel;
  const concepts = conceptCountLabel(run);
  const cost = runCostOf(run);

  const costNotes = [
    `표준 가격표 기준 추정치 (확인일 ${PRICING_CHECKED_AT})`,
    cost?.highTierApplied ? 'Haiku 5.5 10만 토큰 초과 고단가 구간 적용' : null,
    fallbackUsed && served ? `fallback 응답 모델(${served}) 단가 적용` : null,
    cost?.includesDeclines ? '거절된 시도 비용 포함(토큰 수에는 빠짐)' : null,
  ]
    .filter((v): v is string => v !== null)
    .join(' · ');

  const showTurns = turnsCount > 0 && (turnsCount >= 2 || run.prepared.mode === 'toc' || run.prepared.mode === 'agent');

  return (
    <HStack gap={4} vAlign="center" wrap="wrap">
      <HStack gap={2} vAlign="center">
        <StatusDot variant={phase.dot} label={phase.label} />
        <Text type="label" weight="semibold">
          {phase.label}
        </Text>
      </HStack>
      <Badge variant="info" label={MODE_LABEL[run.prepared.mode]} />
      <CacheStateBadge run={run} hideWhenNone />
      <Item label="모델" value={`${modelLabel(requested)} · ${run.input.generation.effort}`} />
      {fallbackUsed && served && (
        <Tooltip content={`거절되어 ${served}가 이어서 답했습니다.`}>
          <Badge variant="warning" label={`fallback: ${modelLabel(served)}`} />
        </Tooltip>
      )}
      <Item label={concepts.label} value={`${concepts.count}개`} />
      {showTurns && <Item label="턴" value={`${turnsCount}회`} />}
      {usage && (
        <>
          <Item label="입력" value={formatNumber(usage.input)} />
          <Item label="출력" value={formatNumber(usage.output)} />
          <Item label="캐시 읽기" value={formatNumber(usage.cacheRead)} />
          <Item label="캐시 쓰기" value={formatNumber(usage.cacheWrite)} />
        </>
      )}
      {cost && (
        <Tooltip content={costNotes}>
          <HStack gap={1} vAlign="center">
            <Text type="supporting">추정 비용</Text>
            <Text type="label" hasTabularNumbers>
              {formatCostUsd(cost.usd)}
            </Text>
            <Badge variant={cost.highTierApplied ? 'warning' : 'neutral'} label={cost.highTierApplied ? '추정 · 고단가' : '추정'} />
          </HStack>
        </Tooltip>
      )}
      {run.phase !== 'assembled' && run.phase !== 'skipped' && <Item label="소요" value={formatDuration(elapsed)} />}
    </HStack>
  );
}

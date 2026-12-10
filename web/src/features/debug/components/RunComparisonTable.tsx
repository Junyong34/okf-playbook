import { useMemo, useState } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Icon } from '@astryxdesign/core/Icon';
import { HStack, StackItem, VStack } from '@astryxdesign/core/Layout';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Table, pixel, proportional } from '@astryxdesign/core/Table';
import { Text } from '@astryxdesign/core/Text';
import { Tooltip } from '@astryxdesign/core/Tooltip';
import { ArrowDownTrayIcon, TrophyIcon } from '@heroicons/react/24/outline';
import * as stylex from '@stylexjs/stylex';
import { PRICING_CHECKED_AT } from '@claude/models.ts';
import { CACHE_STATE_LABEL, MODE_LABEL } from '@/features/qa/labels.ts';
import {
  citationSummaryOf,
  conceptCountLabel,
  formatCostUsd,
  rankRunsByEfficiency,
  runCacheStateOf,
  runCostOf,
  runTurnsCountOf,
  runUsageOf,
  toComparisonExport,
  totalTokensOf,
  type EfficiencyRanking,
  type QaRun,
} from '@/features/qa/runs.ts';
import { downloadJson, timestampForFile } from '@/shared/utils/download.ts';
import { formatDuration, formatNumber } from '@/shared/utils/format.ts';
import { AnswerComparisonList } from './AnswerComparisonList.tsx';
import { CacheStateBadge, DurationRankBadge, EfficiencyRankBadge, TokenRankBadge } from './ComparisonBadges.tsx';

type CacheFilter = 'all' | 'cold' | 'warm';

const styles = stylex.create({
  questionButton: {
    appearance: 'none',
    background: 'none',
    border: 'none',
    padding: 0,
    margin: 0,
    textAlign: 'left',
    cursor: 'pointer',
    color: 'inherit',
    font: 'inherit',
  },
});

type RunComparisonTableProps = {
  runs: readonly QaRun[];
  activeRunId: string;
  onSelectRun: (runId: string) => void;
};

function RankingSummaryBar({
  runs,
  rankings,
  activeRunId,
}: {
  runs: readonly QaRun[];
  rankings: ReadonlyMap<string, EfficiencyRanking>;
  activeRunId: string;
}) {
  const rankedRuns = runs.filter((r) => rankings.has(r.id));
  if (rankedRuns.length < 2) return null;

  const anchor = rankedRuns.find((r) => r.id === activeRunId) ?? rankedRuns.at(-1);
  if (!anchor) return null;
  const anchorCache = runCacheStateOf(anchor);
  const anchorQuestion = anchor.input.question.trim();
  const group = rankedRuns.filter(
    (r) => r.input.question.trim() === anchorQuestion && runCacheStateOf(r) === anchorCache,
  );
  if (group.length < 2) return null;

  const bestEfficiency = group.find((r) => rankings.get(r.id)?.rank === 1);
  const mostTokens = group.find((r) => rankings.get(r.id)?.tokenConsumptionRank === 1);
  const leastTokens = [...group].sort(
    (a, b) => (rankings.get(b.id)?.tokenConsumptionRank ?? 0) - (rankings.get(a.id)?.tokenConsumptionRank ?? 0),
  )[0];
  const fastest = group.find((r) => rankings.get(r.id)?.durationRank === 1);
  const slowest = [...group].sort(
    (a, b) => (rankings.get(b.id)?.durationRank ?? 0) - (rankings.get(a.id)?.durationRank ?? 0),
  )[0];

  const bestCost = bestEfficiency ? runCostOf(bestEfficiency) : null;
  const mostRank = mostTokens ? rankings.get(mostTokens.id) : null;
  const leastRank = leastTokens ? rankings.get(leastTokens.id) : null;
  const fastestRank = fastest ? rankings.get(fastest.id) : null;
  const slowestRank = slowest ? rankings.get(slowest.id) : null;

  return (
    <Card variant="muted" padding={3}>
      <VStack gap={2}>
        <HStack gap={2} vAlign="center" wrap="wrap">
          <Text type="supporting">순위 요약 기준</Text>
          <Text type="label" weight="semibold">
            {anchorQuestion}
          </Text>
          {anchorCache !== 'none' && (
            <Badge variant={CACHE_STATE_LABEL[anchorCache].variant} label={CACHE_STATE_LABEL[anchorCache].label} />
          )}
          <Text type="supporting">{`${group.length}건`}</Text>
        </HStack>
        <HStack gap={4} vAlign="center" wrap="wrap">
          {bestEfficiency && (
            <HStack gap={2} vAlign="center">
              <Text type="supporting">종합 효율 1위</Text>
              <Badge
                variant="success"
                icon={<Icon icon={TrophyIcon} size="xsm" />}
                label={MODE_LABEL[bestEfficiency.prepared.mode]}
              />
              {bestCost && (
                <Text type="label" hasTabularNumbers>
                  {`추정 ${formatCostUsd(bestCost.usd)}`}
                </Text>
              )}
            </HStack>
          )}
          {mostTokens && mostRank && (
            <HStack gap={2} vAlign="center">
              <Text type="supporting">토큰 최다</Text>
              <Badge variant="orange" label={MODE_LABEL[mostTokens.prepared.mode]} />
              <Text type="label" hasTabularNumbers>
                {`${formatNumber(mostRank.totalTokens)}`}
              </Text>
              {leastTokens && leastRank && leastTokens.id !== mostTokens.id && (
                <>
                  <Text type="supporting">· 최소</Text>
                  <Badge variant="teal" label={MODE_LABEL[leastTokens.prepared.mode]} />
                  <Text type="label" hasTabularNumbers>
                    {`${formatNumber(leastRank.totalTokens)}`}
                  </Text>
                </>
              )}
            </HStack>
          )}
          {fastest && fastestRank && (
            <HStack gap={2} vAlign="center">
              <Text type="supporting">속도 최단</Text>
              <Badge variant="teal" label={MODE_LABEL[fastest.prepared.mode]} />
              <Text type="label" hasTabularNumbers>
                {formatDuration(fastestRank.durationMs)}
              </Text>
              {slowest && slowestRank && slowest.id !== fastest.id && (
                <>
                  <Text type="supporting">· 최장</Text>
                  <Badge variant="warning" label={MODE_LABEL[slowest.prepared.mode]} />
                  <Text type="label" hasTabularNumbers>
                    {formatDuration(slowestRank.durationMs)}
                  </Text>
                </>
              )}
            </HStack>
          )}
        </HStack>
      </VStack>
    </Card>
  );
}

export function RunComparisonTable({ runs, activeRunId, onSelectRun }: RunComparisonTableProps) {
  const [cacheFilter, setCacheFilter] = useState<CacheFilter>('all');
  const [expandedIds, setExpandedIds] = useState<string[]>([]);

  const rankings = useMemo(() => rankRunsByEfficiency(runs), [runs]);

  const counts = useMemo(() => {
    let cold = 0;
    let warm = 0;
    for (const run of runs) {
      const state = runCacheStateOf(run);
      if (state === 'cold') cold += 1;
      else if (state === 'warm') warm += 1;
    }
    return { cold, warm };
  }, [runs]);

  const visibleRuns = useMemo(() => {
    if (cacheFilter === 'all') return runs;
    return runs.filter((r) => runCacheStateOf(r) === cacheFilter);
  }, [runs, cacheFilter]);

  const toggleExpanded = (runId: string) => {
    setExpandedIds((prev) => (prev.includes(runId) ? prev.filter((id) => id !== runId) : [...prev, runId]));
  };

  const bundleId = runs[0]?.input.bundleId ?? 'bundle';
  const exportJson = () => {
    downloadJson(`okf-compare-${bundleId}-${timestampForFile(Date.now())}.json`, toComparisonExport(visibleRuns));
  };

  return (
    <VStack gap={4}>
      <VStack gap={3}>
        <HStack gap={3} vAlign="center" wrap="wrap">
          <StackItem size="fill">
            <Text type="supporting">
              {`실행 ${visibleRuns.length}건 · 같은 질문·캐시 조건(Cold/Warm)끼리 종합·토큰 소모·시간 순위를 매깁니다.`}
            </Text>
          </StackItem>
          <SegmentedControl
            label="캐시 조건 필터"
            size="sm"
            value={cacheFilter}
            onChange={(v) => setCacheFilter(v as CacheFilter)}>
            <SegmentedControlItem value="all" label={`전체 ${runs.length}`} />
            <SegmentedControlItem value="cold" label={`Cold ${counts.cold}`} />
            <SegmentedControlItem value="warm" label={`Warm ${counts.warm}`} />
          </SegmentedControl>
          <Button
            label="비교 JSON 내보내기"
            variant="secondary"
            size="sm"
            icon={<Icon icon={ArrowDownTrayIcon} size="sm" />}
            onClick={exportJson}
          />
        </HStack>

        <RankingSummaryBar runs={visibleRuns} rankings={rankings} activeRunId={activeRunId} />

        <Card padding={0}>
          <Table<QaRun>
            data={[...visibleRuns]}
            idKey="id"
            density="compact"
            verticalAlign="middle"
            columns={[
              {
                key: 'rank',
                header: '종합',
                width: pixel(76),
                renderCell: (r) => <EfficiencyRankBadge ranking={rankings.get(r.id)} />,
              },
              {
                key: 'question',
                header: '질문',
                width: proportional(2, { minWidth: 150 }),
                renderCell: (r) => {
                  const selected = r.id === activeRunId;
                  return (
                    <HStack gap={1} vAlign="center" wrap="wrap">
                      <button type="button" {...stylex.props(styles.questionButton)} onClick={() => onSelectRun(r.id)}>
                        <Text type="label" weight={selected ? 'semibold' : undefined} wordBreak="break-word">
                          {r.input.question}
                        </Text>
                      </button>
                      {selected && <Badge variant="info" label="선택됨" />}
                    </HStack>
                  );
                },
              },
              {
                key: 'mode',
                header: '방식',
                width: pixel(96),
                renderCell: (r) => <Badge variant="neutral" label={MODE_LABEL[r.prepared.mode]} />,
              },
              {
                key: 'cache',
                header: '캐시',
                width: pixel(72),
                renderCell: (r) => <CacheStateBadge run={r} />,
              },
              {
                key: 'concepts',
                header: '개념 수',
                width: pixel(72),
                align: 'end',
                renderCell: (r) => {
                  const { count } = conceptCountLabel(r);
                  return (
                    <Text type="label" hasTabularNumbers>
                      {`${count}개`}
                    </Text>
                  );
                },
              },
              {
                key: 'turns',
                header: '턴',
                width: pixel(44),
                align: 'end',
                renderCell: (r) => {
                  const turns = runTurnsCountOf(r);
                  return (
                    <Text type="label" hasTabularNumbers>
                      {turns > 0 ? String(turns) : '-'}
                    </Text>
                  );
                },
              },
              {
                key: 'totalTokens',
                header: '총 토큰',
                width: pixel(132),
                align: 'end',
                renderCell: (r) => {
                  const usage = runUsageOf(r);
                  if (!usage) return <Text type="supporting">-</Text>;
                  const tip = `일반 입력 ${formatNumber(usage.input)} + 캐시 쓰기 ${formatNumber(usage.cacheWrite)} + 캐시 읽기 ${formatNumber(usage.cacheRead)} + 출력 ${formatNumber(usage.output)}`;
                  return (
                    <HStack gap={2} vAlign="center" hAlign="end">
                      <TokenRankBadge ranking={rankings.get(r.id)} />
                      <Tooltip content={tip}>
                        <Text type="label" hasTabularNumbers>
                          {formatNumber(totalTokensOf(usage))}
                        </Text>
                      </Tooltip>
                    </HStack>
                  );
                },
              },
              {
                key: 'input',
                header: '입력',
                width: pixel(68),
                align: 'end',
                renderCell: (r) => {
                  const usage = runUsageOf(r);
                  return (
                    <Text type="label" hasTabularNumbers>
                      {usage ? formatNumber(usage.input) : '-'}
                    </Text>
                  );
                },
              },
              {
                key: 'output',
                header: '출력',
                width: pixel(68),
                align: 'end',
                renderCell: (r) => {
                  const usage = runUsageOf(r);
                  return (
                    <Text type="label" hasTabularNumbers>
                      {usage ? formatNumber(usage.output) : '-'}
                    </Text>
                  );
                },
              },
              {
                key: 'cacheWrite',
                header: '캐시 쓰기',
                width: pixel(80),
                align: 'end',
                renderCell: (r) => {
                  const usage = runUsageOf(r);
                  return (
                    <Text type="label" hasTabularNumbers>
                      {usage ? formatNumber(usage.cacheWrite) : '-'}
                    </Text>
                  );
                },
              },
              {
                key: 'cacheRead',
                header: '캐시 읽기',
                width: pixel(80),
                align: 'end',
                renderCell: (r) => {
                  const usage = runUsageOf(r);
                  return (
                    <Text type="label" hasTabularNumbers>
                      {usage ? formatNumber(usage.cacheRead) : '-'}
                    </Text>
                  );
                },
              },
              {
                key: 'cost',
                header: '추정 비용',
                width: pixel(108),
                align: 'end',
                renderCell: (r) => {
                  const cost = runCostOf(r);
                  if (!cost) return <Text type="supporting">-</Text>;
                  const fallbackTurn = r.turns.filter((t) => t.fallbackUsed).at(-1);
                  const fallbackUsed = r.result?.fallbackUsed ?? Boolean(fallbackTurn);
                  const served = r.result?.servedModel ?? fallbackTurn?.servedModel;
                  const note = [
                    `가격표 확인 ${PRICING_CHECKED_AT}`,
                    cost.highTierApplied ? '10만 토큰 초과 고단가 구간' : null,
                    fallbackUsed && served ? `fallback ${served}` : null,
                    cost.includesDeclines ? '거절된 시도 비용 포함' : null,
                  ]
                    .filter((v): v is string => v !== null)
                    .join(' · ');
                  return (
                    <Tooltip content={note}>
                      <Text type="label" hasTabularNumbers>
                        {`추정 ${formatCostUsd(cost.usd)}`}
                      </Text>
                    </Tooltip>
                  );
                },
              },
              {
                key: 'duration',
                header: '소요',
                width: pixel(116),
                align: 'end',
                renderCell: (r) => {
                  if (r.finishedAt === null || r.phase === 'assembled' || r.phase === 'skipped') {
                    return <Text type="supporting">-</Text>;
                  }
                  return (
                    <HStack gap={2} vAlign="center" hAlign="end">
                      <DurationRankBadge ranking={rankings.get(r.id)} />
                      <Text type="label" hasTabularNumbers>
                        {formatDuration(r.finishedAt - r.startedAt)}
                      </Text>
                    </HStack>
                  );
                },
              },
              {
                key: 'citation',
                header: '인용 검사',
                width: pixel(104),
                renderCell: (r) => {
                  const summary = citationSummaryOf(r);
                  return <Badge variant={summary.variant} label={summary.label} />;
                },
              },
              {
                key: 'answerToggle',
                header: '답변',
                width: pixel(72),
                renderCell: (r) => {
                  const open = expandedIds.includes(r.id);
                  return (
                    <Button
                      label={open ? '접기' : '펼치기'}
                      variant="ghost"
                      size="sm"
                      onClick={() => toggleExpanded(r.id)}
                    />
                  );
                },
              },
            ]}
          />
        </Card>
      </VStack>

      <AnswerComparisonList
        runs={visibleRuns}
        rankings={rankings}
        activeRunId={activeRunId}
        expandedIds={expandedIds}
        onExpandedChange={setExpandedIds}
        onSelectRun={onSelectRun}
      />
    </VStack>
  );
}

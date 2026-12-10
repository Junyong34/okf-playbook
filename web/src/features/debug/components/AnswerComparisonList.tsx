import { useState } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Collapsible, CollapsibleGroup } from '@astryxdesign/core/Collapsible';
import { Divider } from '@astryxdesign/core/Divider';
import { Icon } from '@astryxdesign/core/Icon';
import { HStack, StackItem, VStack } from '@astryxdesign/core/Layout';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Text } from '@astryxdesign/core/Text';
import { ArrowsPointingInIcon, ArrowsPointingOutIcon } from '@heroicons/react/24/outline';
import * as stylex from '@stylexjs/stylex';
import { AnswerMarkdown } from '@/features/qa/components/AnswerMarkdown.tsx';
import { MODE_LABEL, NO_PICKS_ANSWER } from '@/features/qa/labels.ts';
import {
  citationSummaryOf,
  conceptCountLabel,
  formatCostUsd,
  isRunning,
  providedPathsOf,
  runCostOf,
  runUsageOf,
  totalInputTokensOf,
  totalTokensOf,
  type EfficiencyRanking,
  type QaRun,
} from '@/features/qa/runs.ts';
import { formatDuration, formatNumber } from '@/shared/utils/format.ts';
import { CacheStateBadge, DurationRankBadge, EfficiencyRankBadge, TokenRankBadge } from './ComparisonBadges.tsx';

type AnswerLayout = 'stack' | 'grid';

const styles = stylex.create({
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
    gap: 12,
    alignItems: 'start',
  },
  body: {
    paddingTop: 12,
  },
  triggerRow: {
    width: '100%',
    minWidth: 0,
  },
});

type AnswerComparisonListProps = {
  runs: readonly QaRun[];
  rankings: ReadonlyMap<string, EfficiencyRanking>;
  activeRunId: string;
  expandedIds: readonly string[];
  onExpandedChange: (ids: string[]) => void;
  onSelectRun: (runId: string) => void;
};

function AnswerBody({ run }: { run: QaRun }) {
  const running = isRunning(run);
  if (run.phase === 'assembled') {
    return <Text type="supporting">조립만 보기로 실행해 모델 답변이 없습니다.</Text>;
  }
  if (run.phase === 'skipped') {
    return <Text type="supporting">{`모델 요청 생략 — ${NO_PICKS_ANSWER}`}</Text>;
  }
  if (run.phase === 'error' && run.error) {
    return <Text type="supporting">{`오류: ${run.error.message}`}</Text>;
  }
  if (run.text === '') {
    return <Text type="supporting">{running ? '답변을 생성하는 중입니다.' : '생성된 답변이 없습니다.'}</Text>;
  }
  return (
    <AnswerMarkdown
      text={run.text}
      providedPaths={providedPathsOf(run)}
      isStreaming={running}
      density="compact"
    />
  );
}

export function AnswerComparisonList({
  runs,
  rankings,
  activeRunId,
  expandedIds,
  onExpandedChange,
  onSelectRun,
}: AnswerComparisonListProps) {
  const [layout, setLayout] = useState<AnswerLayout>('grid');
  const visibleIds = runs.map((r) => r.id);
  const allExpanded = visibleIds.length > 0 && visibleIds.every((id) => expandedIds.includes(id));

  const toggleAll = () => {
    if (allExpanded) {
      onExpandedChange(expandedIds.filter((id) => !visibleIds.includes(id)));
    } else {
      const merged = [...expandedIds];
      for (const id of visibleIds) {
        if (!merged.includes(id)) merged.push(id);
      }
      onExpandedChange(merged);
    }
  };

  const renderCard = (run: QaRun) => {
    const selected = run.id === activeRunId;
    const ranking = rankings.get(run.id);
    const concepts = conceptCountLabel(run);
    const cost = runCostOf(run);
    const usage = runUsageOf(run);
    const citation = citationSummaryOf(run);
    const duration =
      run.finishedAt !== null && run.phase !== 'assembled' && run.phase !== 'skipped'
        ? formatDuration(run.finishedAt - run.startedAt)
        : null;

    const trigger = (
      <HStack gap={2} vAlign="center" wrap="wrap" xstyle={styles.triggerRow}>
        <EfficiencyRankBadge ranking={ranking} hideWhenEmpty />
        <Badge variant="neutral" label={MODE_LABEL[run.prepared.mode]} />
        <CacheStateBadge run={run} hideWhenNone />
        <StackItem size="fill">
          <Text type="label" weight={selected ? 'semibold' : undefined} wordBreak="break-word">
            {run.input.question}
          </Text>
        </StackItem>
        <HStack gap={2} vAlign="center" wrap="wrap">
          <Text type="supporting" hasTabularNumbers>
            {[
              `${concepts.count}개`,
              cost ? `추정 ${formatCostUsd(cost.usd)}` : null,
            ]
              .filter((part): part is string => part !== null)
              .join(' · ')}
          </Text>
          {usage && (
            <HStack gap={1} vAlign="center">
              <TokenRankBadge ranking={ranking} hideWhenEmpty showPrefix />
              <Text type="supporting" hasTabularNumbers>
                {`${formatNumber(totalTokensOf(usage))}`}
              </Text>
            </HStack>
          )}
          {duration && (
            <HStack gap={1} vAlign="center">
              <DurationRankBadge ranking={ranking} hideWhenEmpty showPrefix />
              <Text type="supporting" hasTabularNumbers>
                {duration}
              </Text>
            </HStack>
          )}
          <Badge variant={citation.variant} label={citation.label} />
        </HStack>
      </HStack>
    );

    return (
      <Card key={run.id} padding={3}>
        <Collapsible value={run.id} trigger={trigger}>
          <VStack gap={3} xstyle={styles.body}>
            <Divider />
            <AnswerBody run={run} />
            <Divider />
            <HStack gap={3} vAlign="center" wrap="wrap">
              <StackItem size="fill">
                <Text type="supporting" hasTabularNumbers>
                  {usage
                    ? `총 입력 ${formatNumber(totalInputTokensOf(usage))} · 출력 ${formatNumber(usage.output)} · 캐시 쓰기 ${formatNumber(usage.cacheWrite)} · 읽기 ${formatNumber(usage.cacheRead)}`
                    : '토큰 사용량 없음'}
                </Text>
              </StackItem>
              <Button label="상세 탭 보기" variant="ghost" size="sm" onClick={() => onSelectRun(run.id)} />
            </HStack>
          </VStack>
        </Collapsible>
      </Card>
    );
  };

  return (
    <VStack gap={3}>
      <HStack gap={3} vAlign="center" wrap="wrap">
        <StackItem size="fill">
          <HStack gap={2} vAlign="center">
            <Text type="label" weight="semibold">
              답변 펼쳐서 비교
            </Text>
            <Text type="supporting">
              원하는 실행을 여러 개 동시에 펼쳐 답변과 인용을 비교할 수 있습니다.
            </Text>
          </HStack>
        </StackItem>
        <SegmentedControl label="답변 비교 배치" size="sm" value={layout} onChange={(v) => setLayout(v as AnswerLayout)}>
          <SegmentedControlItem value="grid" label="나란히" />
          <SegmentedControlItem value="stack" label="세로" />
        </SegmentedControl>
        <Button
          label={allExpanded ? '모두 접기' : '모두 펼치기'}
          variant="secondary"
          size="sm"
          icon={<Icon icon={allExpanded ? ArrowsPointingInIcon : ArrowsPointingOutIcon} size="sm" />}
          isDisabled={runs.length === 0}
          onClick={toggleAll}
        />
      </HStack>

      <CollapsibleGroup
        type="multiple"
        value={[...expandedIds]}
        onChange={(next) => onExpandedChange(Array.isArray(next) ? next : next ? [next] : [])}>
        {layout === 'grid' ? (
          <div {...stylex.props(styles.grid)}>{runs.map(renderCard)}</div>
        ) : (
          <VStack gap={2}>{runs.map(renderCard)}</VStack>
        )}
      </CollapsibleGroup>
    </VStack>
  );
}

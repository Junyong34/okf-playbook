import { useId, useState } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Tab, TabList } from '@astryxdesign/core/TabList';
import { Heading, Text } from '@astryxdesign/core/Text';
import { summarizeByType, type OutcomeMap, type QuestionScore, type SettingSummary } from '@okf/evaluate.ts';
import type { EvalScope, EvalSnapshot } from '../snapshots.ts';
import { SCOPE_LABEL } from '../format.ts';
import { MetricCards } from './MetricCards.tsx';
import { QuestionResults } from './QuestionResults.tsx';
import { SettingsComparison, type ComparisonRow } from './SettingsComparison.tsx';
import { SnapshotHistory } from './SnapshotHistory.tsx';
import { TypeBreakdown } from './TypeBreakdown.tsx';

type EvalResultsProps = {
  scope: EvalScope;
  summary: SettingSummary;
  scores: QuestionScore[];
  outcomes: OutcomeMap;
  comparison: ComparisonRow[];
  snapshots: EvalSnapshot[];
  onRemoveSnapshot: (id: string) => void;
};

export function EvalResults({ scope, summary, scores, outcomes, comparison, snapshots, onRemoveSnapshot }: EvalResultsProps) {
  const [tab, setTab] = useState('types');
  const id = useId();
  const empty = <EmptyState title="선택한 범위에 평가 문항이 없습니다" />;
  const tabs = [
    {
      value: 'types',
      label: '유형별 결과',
      content: scores.length > 0 ? <TypeBreakdown rows={summarizeByType(scores)} /> : empty,
    },
    {
      value: 'questions',
      label: '질문별 결과',
      content: scores.length > 0 ? (
        <VStack gap={2}>
          <Text type="supporting">질문을 펼치면 고른 개념과 정답 근거를 비교할 수 있습니다. ✓는 일치, ✗는 고르지 못한 정답 근거입니다.</Text>
          <QuestionResults scores={scores} />
        </VStack>
      ) : empty,
    },
    {
      value: 'comparison',
      label: '설정별 비교',
      content: scores.length > 0 ? (
        <VStack gap={2}>
          <Text type="supporting">상한과 점수 기준을 고정하고 검색 설정 조합을 비교합니다.</Text>
          <SettingsComparison rows={comparison} />
        </VStack>
      ) : empty,
    },
    {
      value: 'history',
      label: '저장한 기록',
      content: <SnapshotHistory snapshots={snapshots} current={outcomes} onRemove={onRemoveSnapshot} />,
    },
  ];

  return (
    <VStack gap={5}>
      <VStack gap={2}>
        <HStack gap={2} vAlign="center" wrap="wrap">
          <Heading level={2}>현재 설정 결과</Heading>
          <Badge variant="neutral" label={`${SCOPE_LABEL[scope]} · ${scores.length}문항`} />
        </HStack>
        <Text type="supporting">{summary.setting} · 검색 단계 평가</Text>
      </VStack>
      {scores.length > 0 && <MetricCards summary={summary} />}
      <VStack gap={3}>
        <TabList role="tablist" aria-label="평가 결과 상세" value={tab} onChange={setTab} size="sm" hasDivider>
          {tabs.map(({ value, label }) => (
            <Tab key={value} id={`${id}-${value}`} value={value} label={label} panelId={`${id}-${value}-panel`} />
          ))}
        </TabList>
        {tabs.map(({ value, content }) => (
          <div
            key={value}
            id={`${id}-${value}-panel`}
            role="tabpanel"
            aria-labelledby={`${id}-${value}`}
            hidden={tab !== value}
            tabIndex={0}
          >
            {tab === value && content}
          </div>
        ))}
      </VStack>
    </VStack>
  );
}

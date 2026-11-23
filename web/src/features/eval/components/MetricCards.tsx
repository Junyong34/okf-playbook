import { Card } from '@astryxdesign/core/Card';
import { Grid } from '@astryxdesign/core/Grid';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { Text } from '@astryxdesign/core/Text';
import type { SettingSummary } from '@okf/evaluate.ts';
import { decimal } from '../format.ts';

type RateMetricProps = { label: string; count: number; total: number; hint: string };

function RateMetric({ label, count, total, hint }: RateMetricProps) {
  return (
    <Card padding={4}>
      <VStack gap={2}>
        <Text type="label" weight="semibold">{label}</Text>
        <HStack gap={2} vAlign="center" wrap="wrap">
          <Text type="label" size="2xl" weight="bold" hasTabularNumbers>
            {total > 0 ? `${Math.round((count / total) * 100)}%` : '—'}
          </Text>
          {total > 0 && <Text type="supporting" hasTabularNumbers>{count}/{total}문항</Text>}
        </HStack>
        {total > 0 && (
          <div aria-hidden="true">
            <ProgressBar label={label} isLabelHidden value={count} max={total} />
          </div>
        )}
        <Text type="supporting">{total > 0 ? hint : '해당 문항 없음'}</Text>
      </VStack>
    </Card>
  );
}

function Metric({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <Card variant="muted" padding={3}>
      <VStack gap={1}>
        <Text type="label">{label}</Text>
        <Text type="label" size="lg" weight="semibold" hasTabularNumbers>{value}</Text>
        <Text type="supporting">{hint}</Text>
      </VStack>
    </Card>
  );
}

export function MetricCards({ summary }: { summary: SettingSummary }) {
  return (
    <VStack gap={3}>
      <Grid columns={{ minWidth: 160, max: 2 }} gap={3}>
        <RateMetric label="근거 모두 찾음" count={summary.complete} total={summary.answerable} hint="답이 있는 문항에서 핵심 주장 근거를 모두 찾음" />
        <RateMetric label="답 없음 판정" count={summary.noAnswerCorrect} total={summary.noAnswer} hint="답이 없는 문항에서 개념을 0개 선택함" />
      </Grid>
      <Grid columns={{ minWidth: 104, max: 3 }} gap={3}>
        <Metric label="근거 찾은 비율" value={summary.answerable > 0 ? decimal(summary.meanRecall) : '—'} hint="문항마다 필요한 근거를 찾은 비율의 평균 (Recall)" />
        <Metric label="첫 근거 순위 점수" value={summary.answerable > 0 ? decimal(summary.mrr) : '—'} hint="첫 정답 근거가 1위면 1.0, 2위면 0.5로 매긴 평균 (MRR)" />
        <Metric label="불필요한 개념" value={`${summary.extra}개`} hint="기대 근거 외에 고른 개념 수" />
      </Grid>
    </VStack>
  );
}

import { Badge } from '@astryxdesign/core/Badge';
import { Card } from '@astryxdesign/core/Card';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Table, proportional, pixel } from '@astryxdesign/core/Table';
import { Text } from '@astryxdesign/core/Text';
import type { SettingSummary } from '@okf/evaluate.ts';
import { decimal, ratio } from '../format.ts';

export type ComparisonRow = SettingSummary & { key: string; isCurrent: boolean; matchesCurrent: boolean };

export function SettingsComparison({ rows }: { rows: ComparisonRow[] }) {
  const best = Math.max(...rows.map((r) => r.complete));
  return (
    <Card padding={0}>
      <Table<ComparisonRow>
        data={rows}
        idKey="key"
        density="compact"
        columns={[
          {
            key: 'setting',
            header: '설정',
            width: proportional(1, { minWidth: 120 }),
            renderCell: (r) => (
              <HStack gap={1} vAlign="center" wrap="wrap">
                <Text type="label" weight={r.isCurrent ? 'semibold' : undefined} wordBreak="break-word">
                  {r.setting}
                </Text>
                {r.isCurrent && <Badge variant="info" label="현재" />}
                {r.matchesCurrent && <Badge variant="neutral" label="현재와 같음" />}
              </HStack>
            ),
          },
          {
            key: 'complete',
            header: '근거 모두 찾음',
            width: pixel(98),
            renderCell: (r) => (
              <VStack gap={0.5} hAlign="start">
                <Text type="label" hasTabularNumbers>
                  {ratio(r.complete, r.answerable)}
                </Text>
                {r.answerable > 0 && r.complete === best && <Badge variant="success" label="최고" />}
              </VStack>
            ),
          },
          { key: 'meanRecall', header: '근거 찾은 비율', width: pixel(104), align: 'end', renderCell: (r) => decimal(r.meanRecall) },
          { key: 'mrr', header: '첫 근거 순위', width: pixel(92), align: 'end', renderCell: (r) => decimal(r.mrr) },
          { key: 'noAnswerCorrect', header: '답 없음 0개', width: pixel(86), align: 'end', renderCell: (r) => ratio(r.noAnswerCorrect, r.noAnswer) },
          { key: 'extra', header: '불필요한 개념', width: pixel(94), align: 'end', renderCell: (r) => String(r.extra) },
        ]}
      />
    </Card>
  );
}

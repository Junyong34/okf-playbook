import { Card } from '@astryxdesign/core/Card';
import { Grid } from '@astryxdesign/core/Grid';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { Table, pixel, proportional } from '@astryxdesign/core/Table';
import { Text } from '@astryxdesign/core/Text';
import type { TypeSummary } from '@okf/evaluate.ts';
import { ratio } from '../format.ts';

const TYPE_LABEL: Record<string, string> = {
  exact: '정확 키워드',
  paraphrase: '바꿔 말하기',
  'ending-trap': '공통 어미 함정',
  multi: '복수 근거',
  'no-answer': '답 없음',
};

export const typeLabel = (type: string) => TYPE_LABEL[type] ?? type;

export function TypeBreakdown({ rows }: { rows: TypeSummary[] }) {
  return (
    <Card padding={0}>
      <Table<TypeSummary>
        data={rows}
        idKey="type"
        density="compact"
        columns={[
          { key: 'type', header: '유형', width: proportional(1), renderCell: (r) => typeLabel(r.type) },
          {
            key: 'pass',
            header: '성공률',
            width: pixel(192),
            renderCell: (r) => (
              <Grid columns={2} gap={2} align="center">
                <div aria-hidden="true">
                  <ProgressBar label={typeLabel(r.type)} isLabelHidden value={r.pass} max={r.total} />
                </div>
                <Text type="label" justify="end" hasTabularNumbers>{ratio(r.pass, r.total)}</Text>
              </Grid>
            ),
          },
        ]}
      />
    </Card>
  );
}

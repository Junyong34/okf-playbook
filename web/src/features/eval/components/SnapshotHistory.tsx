import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Table, pixel, proportional } from '@astryxdesign/core/Table';
import { Text } from '@astryxdesign/core/Text';
import { Tooltip } from '@astryxdesign/core/Tooltip';
import { diffOutcomes, type OutcomeMap } from '@okf/evaluate.ts';
import { describeOptions } from '@okf/search-settings.ts';
import { decimal, formatSavedAt, ratio, SCOPE_LABEL } from '../format.ts';
import type { EvalSnapshot } from '../snapshots.ts';

type Row = { id: string; snapshot: EvalSnapshot };

function DiffCell({ snapshot, current }: { snapshot: EvalSnapshot; current: OutcomeMap }) {
  const { improved, worsened, missing } = diffOutcomes(snapshot.outcomes, current);
  if (improved.length + worsened.length + missing.length === 0) return <Text type="supporting" color="secondary">변화 없음</Text>;
  return (
    <HStack gap={1} wrap="wrap">
      {improved.length > 0 && (
        <Tooltip content={improved.join(', ')}>
          <Badge variant="success" label={`좋아짐 ${improved.length}`} />
        </Tooltip>
      )}
      {worsened.length > 0 && (
        <Tooltip content={worsened.join(', ')}>
          <Badge variant="error" label={`나빠짐 ${worsened.length}`} />
        </Tooltip>
      )}
      {missing.length > 0 && (
        <Tooltip content={missing.join(', ')}>
          <Badge variant="neutral" label={`기록에 없음 ${missing.length}`} />
        </Tooltip>
      )}
    </HStack>
  );
}

type SnapshotHistoryProps = { snapshots: EvalSnapshot[]; current: OutcomeMap; onRemove: (id: string) => void };

export function SnapshotHistory({ snapshots, current, onRemove }: SnapshotHistoryProps) {
  if (snapshots.length === 0) {
    return (
      <Text type="supporting" color="secondary">
        저장한 기록이 없습니다. 평가 설정에서 현재 결과를 저장하면 질문별 변화를 비교할 수 있습니다.
      </Text>
    );
  }
  const rows: Row[] = snapshots.map((snapshot) => ({ id: snapshot.id, snapshot }));
  return (
    <Table<Row>
      data={rows}
      idKey="id"
      density="compact"
      verticalAlign="top"
      columns={[
        { key: 'savedAt', header: '저장 시각', width: pixel(120), renderCell: ({ snapshot }) => formatSavedAt(snapshot.savedAt) },
        {
          key: 'setting',
          header: '메모 · 설정',
          width: proportional(2),
          renderCell: ({ snapshot }) => (
            <VStack gap={0.5}>
              <Text type="label">{snapshot.memo || '(메모 없음)'}</Text>
              <Text type="supporting" color="secondary">
                {describeOptions(snapshot.options)} · {SCOPE_LABEL[snapshot.scope]}
              </Text>
            </VStack>
          ),
        },
        { key: 'complete', header: '근거 모두 찾음', width: pixel(130), align: 'end', renderCell: ({ snapshot }) => ratio(snapshot.summary.complete, snapshot.summary.answerable) },
        { key: 'mrr', header: '첫 근거 순위', width: pixel(96), align: 'end', renderCell: ({ snapshot }) => decimal(snapshot.summary.mrr) },
        { key: 'noAnswer', header: '답 없음 0개', width: pixel(110), align: 'end', renderCell: ({ snapshot }) => ratio(snapshot.summary.noAnswerCorrect, snapshot.summary.noAnswer) },
        { key: 'diff', header: '기록 → 현재', width: proportional(1), renderCell: ({ snapshot }) => <DiffCell snapshot={snapshot} current={current} /> },
        {
          key: 'remove',
          header: '',
          width: pixel(64),
          renderCell: ({ snapshot }) => <Button label="삭제" variant="ghost" size="sm" onClick={() => onRemove(snapshot.id)} />,
        },
      ]}
    />
  );
}

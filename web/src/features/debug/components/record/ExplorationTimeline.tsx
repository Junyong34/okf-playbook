import { Badge } from '@astryxdesign/core/Badge';
import { Card } from '@astryxdesign/core/Card';
import { HStack, StackItem, VStack } from '@astryxdesign/core/Layout';
import { Text } from '@astryxdesign/core/Text';
import { Token } from '@astryxdesign/core/Token';
import { estimateTurnCost } from '@claude/models.ts';
import { modelLabel } from '@/config/models.ts';
import { useBundles } from '@/features/bundles/BundleContext.ts';
import { STOP_REASON_LABEL } from '@/features/qa/labels.ts';
import { formatCostUsd, isRunning, providedPathsOf, type ExplorationStep, type QaRun } from '@/features/qa/runs.ts';
import { TextBlock } from '@/shared/ui/TextBlock.tsx';
import { formatNumber } from '@/shared/utils/format.ts';

type ToolUseStep = Extract<ExplorationStep, { kind: 'tool-use' }>;
type ToolResultStep = Extract<ExplorationStep, { kind: 'tool-result' }>;
type TurnTextStep = Extract<ExplorationStep, { kind: 'turn' }>;
type TurnEndStep = Extract<ExplorationStep, { kind: 'turn-end' }>;

type TurnGroup = {
  turn: number;
  texts: TurnTextStep[];
  toolUses: ToolUseStep[];
  resultsByUseId: Map<string, ToolResultStep>;
  orphanResults: ToolResultStep[];
  end?: TurnEndStep;
};

function groupTraceByTurn(trace: readonly ExplorationStep[]): TurnGroup[] {
  const byTurn = new Map<number, TurnGroup>();
  const ensure = (turn: number): TurnGroup => {
    let group = byTurn.get(turn);
    if (!group) {
      group = { turn, texts: [], toolUses: [], resultsByUseId: new Map(), orphanResults: [] };
      byTurn.set(turn, group);
    }
    return group;
  };

  for (const step of trace) {
    const group = ensure(step.turn);
    if (step.kind === 'turn') {
      group.texts.push(step);
    } else if (step.kind === 'tool-use') {
      group.toolUses.push(step);
    } else if (step.kind === 'tool-result') {
      if (group.toolUses.some((u) => u.id === step.toolUseId)) {
        group.resultsByUseId.set(step.toolUseId, step);
      } else {
        group.orphanResults.push(step);
      }
    } else if (step.kind === 'turn-end') {
      group.end = step;
    }
  }

  return [...byTurn.values()].sort((a, b) => a.turn - b.turn);
}

function ToolCallCard({ use, result }: { use: ToolUseStep; result?: ToolResultStep }) {
  const inputText = JSON.stringify(use.input);
  return (
    <Card variant="muted" padding={3}>
      <VStack gap={2}>
        <HStack gap={2} vAlign="center" wrap="wrap">
          <Badge variant="info" label={use.name} />
          <Text type="code" color="secondary">
            {inputText}
          </Text>
          <StackItem size="fill" />
          {result ? (
            <Badge variant={result.isError ? 'error' : 'success'} label={result.isError ? '오류' : '완료'} />
          ) : (
            <Badge variant="neutral" label="실행 중" />
          )}
        </HStack>
        {result && (
          <TextBlock
            title={`${use.name} 결과`}
            code={result.output}
            language="plaintext"
            maxHeight={220}
          />
        )}
      </VStack>
    </Card>
  );
}

export function ExplorationTimeline({ run }: { run: QaRun }) {
  const { titleOf } = useBundles();
  const groups = groupTraceByTurn(run.trace);
  const readPaths = providedPathsOf(run);
  const seenOnly = run.seenPaths.filter((p) => !readPaths.includes(p));

  return (
    <VStack gap={4}>
      <Card padding={4}>
        <VStack gap={3}>
          <Text type="label" weight="semibold">
            탐색한 개념 경로
          </Text>
          <VStack gap={2}>
            <HStack gap={2} vAlign="center" wrap="wrap">
              <Text type="supporting">{`읽은 개념 (${readPaths.length}개 · 인용 근거)`}</Text>
              {readPaths.length === 0 && <Text type="supporting">없음</Text>}
              {readPaths.map((p) => (
                <Token key={p} label={titleOf(p) ?? p} description={p} color="green" />
              ))}
            </HStack>
            <HStack gap={2} vAlign="center" wrap="wrap">
              <Text type="supporting">{`목록·검색에만 보인 개념 (${seenOnly.length}개)`}</Text>
              {seenOnly.length === 0 && <Text type="supporting">없음</Text>}
              {seenOnly.map((p) => (
                <Token key={p} size="sm" label={titleOf(p) ?? p} description={p} />
              ))}
            </HStack>
          </VStack>
        </VStack>
      </Card>

      <VStack gap={3}>
        <HStack gap={2} vAlign="center">
          <Text type="label" weight="semibold">
            탐색 타임라인
          </Text>
          <Badge variant="neutral" label={`${groups.length}턴`} />
        </HStack>

        {run.phase === 'assembled' ? (
          <Text type="supporting">조립만 보기로 실행해 도구 루프를 돌지 않았습니다.</Text>
        ) : groups.length === 0 ? (
          <Text type="supporting">
            {isRunning(run) ? '도구 호출과 응답을 기다리고 있습니다.' : '기록된 도구 탐색 턴이 없습니다.'}
          </Text>
        ) : (
          groups.map((group) => {
            const turnCost = group.end ? estimateTurnCost(group.end.servedModel, group.end.usage) : null;
            return (
              <Card key={group.turn} padding={4}>
                <VStack gap={3}>
                  <HStack gap={2} vAlign="center" wrap="wrap">
                    <Badge variant="neutral" label={`턴 ${group.turn}`} />
                    {group.end && (
                      <>
                        <Badge variant="neutral" label={STOP_REASON_LABEL[group.end.stopReason]} />
                        <Text type="supporting">{modelLabel(group.end.servedModel)}</Text>
                        {group.end.fallbackUsed && <Badge variant="warning" label="fallback" />}
                        <StackItem size="fill" />
                        <Text type="supporting" hasTabularNumbers>
                          {[
                            `입력 ${formatNumber(group.end.usage.input)}`,
                            `출력 ${formatNumber(group.end.usage.output)}`,
                            `캐시 읽기 ${formatNumber(group.end.usage.cacheRead)}`,
                            `캐시 쓰기 ${formatNumber(group.end.usage.cacheWrite)}`,
                            turnCost ? `추정 ${formatCostUsd(turnCost.usd)}` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </Text>
                      </>
                    )}
                  </HStack>

                  {group.texts.map((t, idx) => (
                    <TextBlock key={`turn-text-${group.turn}-${idx}`} title={`턴 ${group.turn} 중간 안내`} code={t.text} maxHeight={200} />
                  ))}

                  {group.toolUses.map((use) => (
                    <ToolCallCard key={use.id} use={use} result={group.resultsByUseId.get(use.id)} />
                  ))}

                  {group.orphanResults.map((res) => (
                    <TextBlock key={res.toolUseId} title={`${res.name} 결과`} code={res.output} language="plaintext" maxHeight={220} />
                  ))}
                </VStack>
              </Card>
            );
          })
        )}
      </VStack>
    </VStack>
  );
}

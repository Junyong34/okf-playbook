import { Badge } from '@astryxdesign/core/Badge';
import { Card } from '@astryxdesign/core/Card';
import { Collapsible, CollapsibleGroup } from '@astryxdesign/core/Collapsible';
import { Grid } from '@astryxdesign/core/Grid';
import { HStack, StackItem, VStack } from '@astryxdesign/core/Layout';
import { Text } from '@astryxdesign/core/Text';
import { claimFound, claimHits, outcomeOf, type QuestionScore } from '@okf/evaluate.ts';
import { formatScore } from '@okf/retrieve.ts';
import { useBundles } from '@/features/bundles/BundleContext.ts';
import { OUTCOME_BADGE, SCOPE_LABEL } from '../format.ts';
import { typeLabel } from './TypeBreakdown.tsx';

function PathLine({ path, mark, detail }: { path: string; mark: 'hit' | 'miss' | 'none'; detail?: string }) {
  const { titleOf } = useBundles();
  const title = titleOf(path) ?? path;
  return (
    <HStack gap={1} vAlign="start">
      <Text type="label">{mark === 'hit' ? '✓' : mark === 'miss' ? '✗' : '·'}</Text>
      <VStack gap={0}>
        <Text type="label" wordBreak="break-word">{title}</Text>
        <HStack gap={1} wrap="wrap">
          <Text type="code" size="xsm" color="secondary" wordBreak="break-word">{path}</Text>
          {detail && <Text type="supporting">{detail}</Text>}
        </HStack>
      </VStack>
    </HStack>
  );
}

function Picks({ score }: { score: QuestionScore }) {
  if (score.picks.length === 0) return <Text type="supporting" color="secondary">(고른 개념 없음)</Text>;
  const expected = new Set(score.question.claims.flatMap((c) => c.paths));
  return (
    <VStack gap={1}>
      {score.picks.map((p, i) => (
        <PathLine
          key={p.path}
          path={p.path}
          mark={expected.has(p.path) ? 'hit' : 'none'}
          detail={`#${i + 1} · ${p.via === 'link' ? '링크' : `${formatScore(p.score)}점${p.ratio === undefined ? '' : ` · 일치율 ${p.ratio.toFixed(2)}`}`}`}
        />
      ))}
    </VStack>
  );
}

const MAX_LISTED_PATHS = 10;

function Claims({ score }: { score: QuestionScore }) {
  if (score.question.claims.length === 0) return <Text type="supporting" color="secondary">번들에 답이 없음 (0개를 골라야 성공)</Text>;
  const picked = new Set(score.picks.map((p) => p.path));
  return (
    <VStack gap={2}>
      {score.question.claims.map((c, i) => {
        const found = claimFound(c, picked);
        const shown = c.paths.length > MAX_LISTED_PATHS ? c.paths.filter((p) => picked.has(p)) : c.paths;
        const hidden = c.paths.length - shown.length;
        return (
          <VStack key={i} gap={1}>
            <HStack gap={1} vAlign="center" wrap="wrap">
              <Badge variant={found ? 'success' : 'error'} label={found ? '찾음' : '못 찾음'} />
              {c.count !== undefined && <Badge variant="neutral" label={`${claimHits(c, picked)}/${c.count}개`} />}
              {c.grade === 'support' && <Badge variant="neutral" label="보조" />}
              <Text type="label">{c.claim}</Text>
            </HStack>
            {shown.map((p) => (
              <PathLine key={p} path={p} mark={picked.has(p) ? 'hit' : 'miss'} />
            ))}
            {hidden > 0 && <Text type="supporting" color="secondary">{`정답 후보 ${hidden}개 더 있음`}</Text>}
          </VStack>
        );
      })}
    </VStack>
  );
}

export function QuestionResults({ scores }: { scores: QuestionScore[] }) {
  return (
    <Card padding={3}>
      <CollapsibleGroup type="multiple" hasDividers>
        {scores.map((score) => {
          const { question } = score;
          const badge = OUTCOME_BADGE[outcomeOf(score)];
          return (
            <Collapsible
              key={question.id}
              value={question.id}
              trigger={
                <HStack gap={2} vAlign="center">
                  <StackItem size="fill">
                    <Text type="label" weight="semibold" wordBreak="break-word">{question.text}</Text>
                  </StackItem>
                  {!score.answerable && <Badge variant="neutral" label={typeLabel('no-answer')} />}
                  <Badge variant={badge.variant} label={badge.label} />
                </HStack>
              }
            >
              <VStack gap={3}>
                <HStack gap={1} vAlign="center" wrap="wrap">
                  <Text type="code" size="xsm" color="secondary">{question.id}</Text>
                  {question.types.filter((type) => type !== 'no-answer').map((type) => (
                    <Badge key={type} variant="neutral" label={typeLabel(type)} />
                  ))}
                  {question.split && <Badge variant="blue" label={SCOPE_LABEL[question.split]} />}
                  {question.review === 'draft' && <Badge variant="warning" label="정답 초안" />}
                </HStack>
                <Grid columns={{ minWidth: 228, max: 2 }} gap={4}>
                  <VStack gap={2}>
                    <Text type="label" weight="semibold">고른 개념 {score.picks.length}개</Text>
                    <Picks score={score} />
                  </VStack>
                  <VStack gap={2}>
                    <Text type="label" weight="semibold">정답 근거</Text>
                    <Claims score={score} />
                  </VStack>
                </Grid>
              </VStack>
            </Collapsible>
          );
        })}
      </CollapsibleGroup>
    </Card>
  );
}

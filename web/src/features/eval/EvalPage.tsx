import { useMemo, useState } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Card } from '@astryxdesign/core/Card';
import { Collapsible } from '@astryxdesign/core/Collapsible';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { useMediaQuery } from '@astryxdesign/core/hooks';
import { Layout, LayoutContent, LayoutPanel, VStack } from '@astryxdesign/core/Layout';
import { Text } from '@astryxdesign/core/Text';
import {
  describeOptions,
  evaluateSuite,
  outcomesOf,
  settingGrid,
  summarizeScores,
} from '@okf/evaluate.ts';
import type { Options as RetrievalOptions } from '@okf/retrieve.ts';
import type { Suite } from '@okf/suite.ts';
import { suiteForBundle } from '@/config/evals.ts';
import { useBundles } from '@/features/bundles/BundleContext.ts';
import type { LoadedBundle } from '@/lib/bundles/loadBundles.ts';
import { PageHeader } from '@/shared/ui/PageHeader.tsx';
import { downloadJson, timestampForFile } from '@/shared/utils/download.ts';
import { EvalControls } from './components/EvalControls.tsx';
import { EvalResults } from './components/EvalResults.tsx';
import type { ComparisonRow } from './components/SettingsComparison.tsx';
import type { EvalScope } from './snapshots.ts';
import { useSnapshots } from './useSnapshots.ts';

const CONTROLS_WIDTH = 340;

export function EvalPage() {
  const { current } = useBundles();
  const loaded = suiteForBundle(current.root);
  return (
    <Layout
      height="fill"
      header={
        <PageHeader
          title="검색 평가"
          description="평가셋 질문으로 검색 설정마다 정답 근거를 얼마나 찾는지 봅니다."
          badges={
            <>
              <Badge variant="neutral" label={current.root} />
              {loaded?.suite && <Badge variant="neutral" label={loaded.file} />}
            </>
          }
        />
      }
      content={
        loaded?.suite ? (
          <BundleEval key={current.id} bundle={current} suite={loaded.suite} />
        ) : (
          <LayoutContent padding={5} label="평가셋 없음">
            <EmptyState
              title={loaded ? '평가셋을 읽지 못했습니다' : '이 번들에는 평가셋이 없습니다'}
              description={
                loaded
                  ? loaded.issues.map((i) => `${i.where}: ${i.message}`).join(' / ')
                  : `evals/${current.id}.yaml을 만들고 bundle: ${current.root}로 지정하세요. 형식은 evals/README.md에 있습니다.`
              }
            />
          </LayoutContent>
        )
      }
    />
  );
}

const sameOptions = (a: RetrievalOptions, b: RetrievalOptions) =>
  a.fields === b.fields && a.followLinks === b.followLinks && a.maxDocs === b.maxDocs && a.minScore === b.minScore && (a.boostMeta && a.fields === 'body+meta') === (b.boostMeta && b.fields === 'body+meta');

function BundleEval({ bundle, suite }: { bundle: LoadedBundle; suite: Suite }) {
  const compact = useMediaQuery('(max-width: 1024px)');
  const [retrieval, setRetrieval] = useState<RetrievalOptions>(bundle.retrieval);
  const [scope, setScope] = useState<EvalScope>('all');
  const [memo, setMemo] = useState('');
  const { snapshots, save, remove } = useSnapshots(bundle.id);

  const scoped = useMemo<Suite>(
    () => ({ ...suite, questions: scope === 'all' ? suite.questions : suite.questions.filter((q) => q.split === scope) }),
    [suite, scope],
  );
  const scopeCounts = useMemo<Record<EvalScope, number>>(
    () => ({
      all: suite.questions.length,
      tune: suite.questions.filter((q) => q.split === 'tune').length,
      holdout: suite.questions.filter((q) => q.split === 'holdout').length,
    }),
    [suite],
  );

  const scores = useMemo(() => evaluateSuite(bundle.bundle, scoped, { name: 'current', options: retrieval }), [bundle.bundle, scoped, retrieval]);
  const summary = useMemo(() => summarizeScores(describeOptions(retrieval), scores), [retrieval, scores]);
  const outcomes = useMemo(() => outcomesOf(scores), [scores]);
  const { maxDocs, minScore } = retrieval;
  const grid = useMemo(
    () => settingGrid(maxDocs, minScore).map((s) => ({ setting: s, summary: summarizeScores(s.name, evaluateSuite(bundle.bundle, scoped, s)) })),
    [bundle.bundle, scoped, maxDocs, minScore],
  );
  const comparison: ComparisonRow[] = [
    { ...summary, key: 'current', isCurrent: true, matchesCurrent: false },
    ...grid.map(({ setting, summary: s }) => ({ ...s, key: setting.name, isCurrent: false, matchesCurrent: sameOptions(setting.options, retrieval) })),
  ];

  const onSave = () => {
    save({ id: crypto.randomUUID(), savedAt: Date.now(), memo: memo.trim(), scope, options: retrieval, summary, outcomes });
    setMemo('');
  };
  const onDownload = () =>
    downloadJson(`eval-${bundle.id}-${timestampForFile(Date.now())}.json`, {
      bundle: bundle.root,
      scope,
      options: retrieval,
      summary,
      questions: scores.map((s) => ({ id: s.question.id, outcome: outcomes[s.question.id], picks: s.picks.map((p) => p.path) })),
    });

  const controls = (
    <EvalControls
      retrieval={retrieval}
      onRetrievalChange={(patch) => setRetrieval((r) => ({ ...r, ...patch }))}
      isDefault={sameOptions(retrieval, bundle.retrieval)}
      onReset={() => setRetrieval(bundle.retrieval)}
      scope={scope}
      onScopeChange={setScope}
      scopeCounts={scopeCounts}
      memo={memo}
      onMemoChange={setMemo}
      onSave={onSave}
      onDownload={onDownload}
    />
  );

  return (
    <Layout
      height="fill"
      start={!compact && (
        <LayoutPanel width={CONTROLS_WIDTH} hasDivider padding={4} label="평가 설정">
          {controls}
        </LayoutPanel>
      )}
      content={
        <LayoutContent padding={compact ? 3 : 5} label="평가 결과">
          <VStack gap={5}>
            {compact && (
              <Card padding={3}>
                <Collapsible defaultIsOpen={false} trigger={<Text type="label" weight="semibold">평가 설정</Text>}>
                  {controls}
                </Collapsible>
              </Card>
            )}
            <EvalResults
              scope={scope}
              summary={summary}
              scores={scores}
              outcomes={outcomes}
              comparison={comparison}
              snapshots={snapshots}
              onRemoveSnapshot={remove}
            />
          </VStack>
        </LayoutContent>
      }
    />
  );
}

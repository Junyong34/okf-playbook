import { useEffect, useState } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { Icon } from '@astryxdesign/core/Icon';
import { Layout, LayoutContent, LayoutPanel } from '@astryxdesign/core/Layout';
import { InformationCircleIcon } from '@heroicons/react/24/outline';
import { useBundles } from '@/features/bundles/BundleContext.ts';
import type { QaInput } from '@/features/qa/runs.ts';
import { useQaSessions } from '@/features/qa/sessions.ts';
import { useQaRuns } from '@/features/qa/useQaRuns.ts';
import { useClaudeStatus } from '@/lib/claude/status.ts';
import { PageHeader } from '@/shared/ui/PageHeader.tsx';
import { DebugControls } from './components/DebugControls.tsx';
import { DebugGuideDialog } from './components/DebugGuideDialog.tsx';
import { DebugResults, type ResultTab } from './components/DebugResults.tsx';
import { useDebugForm } from './useDebugForm.ts';

const CONTROLS_WIDTH = 380;

export function DebugPage() {
  const { current } = useBundles();
  const formApi = useDebugForm(current.retrieval);
  const { runs, latest, isRunning, start, stop } = useQaRuns(useQaSessions().debug.get(current.id));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<ResultTab>('record');
  const [guideOpen, setGuideOpen] = useState(false);
  const { keyReady, message } = useClaudeStatus();

  useEffect(() => {
    setSelectedId(null);
  }, [current.id]);

  const activeRun = (selectedId ? runs.find((r) => r.id === selectedId) : null) ?? latest;

  const run = (dryRun: boolean) => {
    const question = formApi.form.question.trim();
    if (!question) return;
    const input: QaInput = {
      bundleId: current.id,
      question,
      mode: formApi.form.mode,
      retrieval: formApi.form.retrieval,
      voiceEnabled: formApi.form.voiceEnabled,
      generation: formApi.form.generation,
    };
    setSelectedId(null);
    start(current, input, { dryRun });
    setTab(dryRun ? 'record' : 'answer');
  };

  const retry = () => {
    const target = activeRun ?? latest;
    if (!target) return;
    setSelectedId(null);
    start(current, target.input);
    setTab('answer');
  };

  return (
    <>
      <Layout
        height="fill"
        header={
          <PageHeader
            title="디버깅"
            description="질문 → 검색 단계 → 고른 개념 → 말투 설정 → 생성 단계 → 인용 검사"
            badges={<Badge variant="neutral" label={current.root} />}
            actions={
              <Button
                label="테스트 가이드"
                variant="secondary"
                size="sm"
                icon={<Icon icon={InformationCircleIcon} size="sm" />}
                onClick={() => setGuideOpen(true)}
              />
            }
          />
        }
        start={
          <LayoutPanel width={CONTROLS_WIDTH} hasDivider padding={4} label="입력">
            <DebugControls
              bundle={current}
              formApi={formApi}
              keyReady={keyReady}
              unavailableMessage={message}
              isRunning={isRunning}
              onRun={() => run(false)}
              onAssemble={() => run(true)}
              onStop={stop}
            />
          </LayoutPanel>
        }
        content={
          <LayoutContent padding={5} label="결과">
            <DebugResults
              run={activeRun}
              runs={runs}
              tab={tab}
              onTabChange={setTab}
              onSelectRun={setSelectedId}
              onRetry={retry}
            />
          </LayoutContent>
        }
      />
      <DebugGuideDialog isOpen={guideOpen} onOpenChange={setGuideOpen} />
    </>
  );
}

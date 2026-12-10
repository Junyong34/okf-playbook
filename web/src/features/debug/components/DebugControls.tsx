import { useMemo } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Divider } from '@astryxdesign/core/Divider';
import { Icon } from '@astryxdesign/core/Icon';
import { HStack, StackItem, VStack } from '@astryxdesign/core/Layout';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Text } from '@astryxdesign/core/Text';
import { ArrowUturnLeftIcon, PlayIcon, StopIcon, WrenchIcon } from '@heroicons/react/24/outline';
import { assessAllMode, estimateTocTokens, HAIKU_HIGH_TIER_TOKENS, type RetrievalMode } from '@okf/request.ts';
import { MODE_LABEL } from '@/features/qa/labels.ts';
import type { LoadedBundle } from '@/lib/bundles/loadBundles.ts';
import { formatNumber } from '@/shared/utils/format.ts';
import type { DebugFormApi } from '../useDebugForm.ts';
import { GenerationSettingsFields } from './GenerationSettingsFields.tsx';
import { QuestionField } from './QuestionField.tsx';
import { RetrievalSettings } from './RetrievalSettings.tsx';
import { VoiceSettings } from './VoiceSettings.tsx';

type DebugControlsProps = {
  bundle: LoadedBundle;
  formApi: DebugFormApi;
  keyReady: boolean;
  unavailableMessage: string;
  isRunning: boolean;
  onRun: () => void;
  onAssemble: () => void;
  onStop: () => void;
};

export function DebugControls({ bundle, formApi, keyReady, unavailableMessage, isRunning, onRun, onAssemble, onStop }: DebugControlsProps) {
  const { form, setQuestion, setMode, setRetrieval, setVoiceEnabled, setGeneration, resetSettings, isDefaultSettings } = formApi;
  const hasQuestion = form.question.trim() !== '';

  const allAssessment = useMemo(() => {
    if (form.mode !== 'all') return null;
    return assessAllMode(bundle.bundle, bundle.id);
  }, [bundle.bundle, bundle.id, form.mode]);

  const estimatedTokens = useMemo(() => {
    if (form.mode === 'toc') return estimateTocTokens(bundle.bundle);
    return allAssessment?.allowed ? allAssessment.estimatedTokens : 0;
  }, [allAssessment, bundle.bundle, form.mode]);

  const allBlocked = Boolean(allAssessment && !allAssessment.allowed);
  const canSubmit = hasQuestion && !allBlocked;
  const onSubmit = () => {
    if (!canSubmit) return;
    if (keyReady) onRun();
    else onAssemble();
  };

  return (
    <VStack gap={5}>
      <QuestionField value={form.question} onChange={setQuestion} samples={bundle.sampleQuestions} onSubmit={onSubmit} />

      <VStack gap={1}>
        <Text type="label">탐색 방식</Text>
        <SegmentedControl
          label="탐색 방식"
          layout="fill"
          size="sm"
          value={form.mode}
          onChange={(mode) => setMode(mode as RetrievalMode)}>
          <SegmentedControlItem value="search" label={MODE_LABEL.search} />
          <SegmentedControlItem value="all" label={MODE_LABEL.all} />
          <SegmentedControlItem value="toc" label={MODE_LABEL.toc} />
          <SegmentedControlItem value="agent" label={MODE_LABEL.agent} />
        </SegmentedControl>
      </VStack>

      {allAssessment && !allAssessment.allowed && (
        <Banner
          status="error"
          title="전체 넣기를 사용할 수 없습니다"
          description={allAssessment.blockedReason ?? undefined}
          collapsible={false}
        />
      )}

      {estimatedTokens > HAIKU_HIGH_TIER_TOKENS && (
        <Banner
          status="warning"
          title="10만 토큰 초과 — Haiku 5.5 고단가 구간"
          description={`${form.mode === 'toc' ? '목차만으로도 입력이' : '예상 입력이'} 약 ${formatNumber(estimatedTokens)}토큰이어서 Haiku 5.5 입력 단가가 $0.10 → $0.50/MTok(캐시 읽기 $0.01 → $0.05, 쓰기 $0.125 → $0.625)로 오릅니다.`}
          collapsible={false}
        />
      )}

      <HStack gap={2}>
        {isRunning ? (
          <StackItem size="fill">
            <Button label="중단" variant="secondary" width="100%" icon={<Icon icon={StopIcon} size="sm" />} onClick={onStop} />
          </StackItem>
        ) : (
          <>
            <StackItem size="fill">
              <Button
                label="모델 호출"
                variant="primary"
                width="100%"
                icon={<Icon icon={PlayIcon} size="sm" />}
                isDisabled={!canSubmit || !keyReady}
                onClick={onRun}
              />
            </StackItem>
            <StackItem size="fill">
              <Button
                label="조립만 보기"
                variant="secondary"
                width="100%"
                icon={<Icon icon={WrenchIcon} size="sm" />}
                isDisabled={!canSubmit}
                onClick={onAssemble}
              />
            </StackItem>
          </>
        )}
      </HStack>
      {!keyReady && (
        <Text type="supporting">
          {unavailableMessage} 지금은 조립만 볼 수 있습니다.
        </Text>
      )}

      <Divider />
      {form.mode === 'search' ? (
        <RetrievalSettings value={form.retrieval} onChange={setRetrieval} />
      ) : (
        <Text type="supporting">
          {form.mode === 'all'
            ? '전체 방식에서는 검색 설정을 쓰지 않고 번들의 모든 개념 본문을 넣습니다.'
            : form.mode === 'toc'
              ? '목차 방식에서는 전체 개념 목차를 주고 read 도구로 필요한 본문을 열어 답합니다.'
              : '에이전트 방식에서는 index.md만 주고 scan·grep·read 도구로 직접 찾아 답합니다.'}
        </Text>
      )}
      <Divider />
      <VoiceSettings guide={bundle.voice} enabled={form.voiceEnabled} onChange={setVoiceEnabled} />
      <Divider />
      <GenerationSettingsFields value={form.generation} onChange={setGeneration} />

      <Button
        label="설정 기본값으로"
        variant="ghost"
        size="sm"
        icon={<Icon icon={ArrowUturnLeftIcon} size="sm" />}
        isDisabled={isDefaultSettings}
        onClick={resetSettings}
      />
    </VStack>
  );
}

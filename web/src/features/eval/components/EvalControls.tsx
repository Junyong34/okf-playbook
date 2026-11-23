import { Button } from '@astryxdesign/core/Button';
import { Divider } from '@astryxdesign/core/Divider';
import { VStack } from '@astryxdesign/core/Layout';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { TextInput } from '@astryxdesign/core/TextInput';
import type { Options as RetrievalOptions } from '@okf/retrieve.ts';
import { RetrievalSettings } from '@/features/debug/components/RetrievalSettings.tsx';
import { SettingsGroup } from '@/features/debug/components/SettingsGroup.tsx';
import type { EvalScope } from '../snapshots.ts';
import { SCOPE_LABEL } from '../format.ts';

type EvalControlsProps = {
  retrieval: RetrievalOptions;
  onRetrievalChange: (patch: Partial<RetrievalOptions>) => void;
  isDefault: boolean;
  onReset: () => void;
  scope: EvalScope;
  onScopeChange: (scope: EvalScope) => void;
  scopeCounts: Record<EvalScope, number>;
  memo: string;
  onMemoChange: (memo: string) => void;
  onSave: () => void;
  onDownload: () => void;
};

export function EvalControls(props: EvalControlsProps) {
  const { retrieval, onRetrievalChange, isDefault, onReset, scope, onScopeChange, scopeCounts, memo, onMemoChange, onSave, onDownload } = props;
  return (
    <VStack gap={5}>
      <RetrievalSettings value={retrieval} onChange={onRetrievalChange} />
      <Button label="번들 기본 설정으로" variant="secondary" size="sm" isDisabled={isDefault} onClick={onReset} />
      <Divider />
      <SettingsGroup
        title="평가 범위"
        description="조정용은 설정을 바꿔 보며 고를 때, 확인용은 고른 설정이 새 질문에도 통하는지 마지막에 확인할 때 씁니다."
      >
        <SegmentedControl label="평가 범위" layout="fill" size="sm" value={scope} onChange={(v) => onScopeChange(v as EvalScope)}>
          <SegmentedControlItem value="all" label={`${SCOPE_LABEL.all} ${scopeCounts.all}`} />
          <SegmentedControlItem value="tune" label={`${SCOPE_LABEL.tune} ${scopeCounts.tune}`} />
          <SegmentedControlItem value="holdout" label={`${SCOPE_LABEL.holdout} ${scopeCounts.holdout}`} />
        </SegmentedControl>
      </SettingsGroup>
      <Divider />
      <SettingsGroup title="기록" description="지금 설정과 결과를 이 브라우저에 저장합니다. 새 검색 기법을 넣기 전후로 저장해 비교하세요.">
        <TextInput label="메모" value={memo} onChange={onMemoChange} placeholder="예: 검색 방식 바꾸기 전 기준" size="sm" onEnter={onSave} />
        <Button label="기록 저장" variant="primary" size="sm" onClick={onSave} />
        <Button label="현재 결과 JSON 내려받기" variant="ghost" size="sm" onClick={onDownload} />
      </SettingsGroup>
    </VStack>
  );
}

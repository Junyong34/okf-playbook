import { InfoTip } from '@astryxdesign/core/InfoTip';
import { HStack, StackItem, VStack } from '@astryxdesign/core/Layout';
import { NumberInput } from '@astryxdesign/core/NumberInput';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Switch } from '@astryxdesign/core/Switch';
import { Text } from '@astryxdesign/core/Text';
import type { Options as RetrievalOptions } from '@okf/retrieve.ts';
import { SettingsGroup } from './SettingsGroup.tsx';

type RetrievalSettingsProps = {
  value: RetrievalOptions;
  onChange: (patch: Partial<RetrievalOptions>) => void;
};

const RETRIEVAL_OPTION_HELP = {
  fields:
    '질문과 비교할 텍스트 범위입니다. 본문만은 본문만 봅니다. 본문 + 메타 필드는 type·title·description·tags와 본문을 합쳐서 봅니다. 기본값은 본문 + 메타 필드입니다.',
  followLinks:
    '키워드로 고른 개념의 본문 링크를 한 단계 따라가 개념을 더합니다(점수 0, "링크"로 표시). 링크로 더한 개념도 상한에 포함되므로, 키워드 개념이 상한을 채우면 아무것도 더하지 못하고 경고만 남깁니다. 기본값은 켬입니다.',
  boostMeta:
    '질문과 title·tags가 겹친 두 글자 묶음마다 1점을 더합니다. 본문 일치까지 합쳐 같은 묶음이 2점이 되므로 "바꾸고 싶어요" 같은 공통 어미도 점수가 커집니다. 본문 + 메타 필드일 때만 적용됩니다. 기본값은 끔입니다.',
  maxDocs:
    '한 질문에 고를 수 있는 개념 수의 최댓값입니다. 점수 내림차순으로 자르고, 점수가 같으면 경로 알파벳 순으로 앞선 개념이 들어갑니다. 링크 확장으로 더한 개념도 포함합니다. 기본값은 3입니다.',
  minScore:
    '개념을 고르는 데 필요한 최소 점수입니다. 총점은 겹친 두 글자 묶음 수에 제목·태그 가산과 주제 허브 가산(+1)을 더한 값입니다. 기본값은 2입니다.',
} as const satisfies Record<keyof RetrievalOptions, string>;

export function RetrievalSettings({ value, onChange }: RetrievalSettingsProps) {
  return (
    <SettingsGroup title="검색 설정" description="질문과 개념의 두 글자 묶음이 겹치는 수로 고릅니다.">
      <VStack gap={1}>
        <HStack gap={1} vAlign="center">
          <Text type="label">검색 대상</Text>
          <InfoTip content={RETRIEVAL_OPTION_HELP.fields} label="검색 대상 설명" size="xsm" />
        </HStack>
        <SegmentedControl
          label="검색 대상"
          layout="fill"
          size="sm"
          value={value.fields}
          onChange={(fields) => onChange({ fields: fields as RetrievalOptions['fields'] })}>
          <SegmentedControlItem value="body" label="본문만" />
          <SegmentedControlItem value="body+meta" label="본문 + 메타 필드" />
        </SegmentedControl>
      </VStack>
      <Switch
        label="링크 확장"
        labelTooltip={RETRIEVAL_OPTION_HELP.followLinks}
        description="고른 개념의 링크를 한 단계 따라갑니다."
        value={value.followLinks}
        onChange={(followLinks) => onChange({ followLinks })}
        labelPosition="start"
        labelSpacing="spread"
        width="100%"
        size="sm"
      />
      <Switch
        label="제목·태그 가산"
        labelTooltip={RETRIEVAL_OPTION_HELP.boostMeta}
        description="제목과 태그에서도 겹친 키워드를 한 번 더 셉니다. 본문 + 메타 필드일 때만 적용됩니다."
        value={value.boostMeta}
        onChange={(boostMeta) => onChange({ boostMeta })}
        labelPosition="start"
        labelSpacing="spread"
        width="100%"
        size="sm"
      />
      <HStack gap={3}>
        <StackItem size="fill">
          <NumberInput
            label="상한"
            labelTooltip={RETRIEVAL_OPTION_HELP.maxDocs}
            size="sm"
            value={value.maxDocs}
            min={1}
            max={10}
            isIntegerOnly
            hasNumberSteppers
            onChange={(maxDocs) => onChange({ maxDocs })}
          />
        </StackItem>
        <StackItem size="fill">
          <NumberInput
            label="기준"
            labelTooltip={RETRIEVAL_OPTION_HELP.minScore}
            size="sm"
            value={value.minScore}
            min={0}
            max={50}
            isIntegerOnly
            hasNumberSteppers
            onChange={(minScore) => onChange({ minScore })}
          />
        </StackItem>
      </HStack>
    </SettingsGroup>
  );
}

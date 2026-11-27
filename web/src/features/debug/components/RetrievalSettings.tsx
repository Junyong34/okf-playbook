import { InfoTip } from '@astryxdesign/core/InfoTip';
import { HStack, StackItem, VStack } from '@astryxdesign/core/Layout';
import { NumberInput } from '@astryxdesign/core/NumberInput';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Switch } from '@astryxdesign/core/Switch';
import { Text } from '@astryxdesign/core/Text';
import type { Options as RetrievalOptions, Scoring } from '@okf/retrieve.ts';
import { BM25_DEFAULTS, DEFAULT_MIN_SCORE, DEFAULT_OPTIONS, LIMITS, withScoring } from '@okf/search-settings.ts';
import { SettingsGroup } from './SettingsGroup.tsx';

type RetrievalSettingsProps = {
  value: RetrievalOptions;
  onChange: (next: RetrievalOptions) => void;
};

const RETRIEVAL_OPTION_HELP = {
  fields:
    `질문과 비교할 텍스트 범위입니다. 본문만은 본문만 봅니다. 본문 + 메타 필드는 type·title·description·tags와 본문을 합쳐서 봅니다. 기본값은 ${DEFAULT_OPTIONS.fields === 'body' ? '본문만' : '본문 + 메타 필드'}입니다.`,
  followLinks:
    `키워드로 고른 개념의 본문 링크를 한 단계 따라가 개념을 더합니다(점수 0, "링크"로 표시). 링크로 더한 개념도 상한에 포함되므로, 키워드 개념이 상한을 채우면 아무것도 더하지 못하고 경고만 남깁니다. 기본값은 ${DEFAULT_OPTIONS.followLinks ? '켬' : '끔'}입니다.`,
  boostMeta:
    `질문과 title·tags가 겹친 두 글자 묶음마다 1점을 더합니다. 본문 일치까지 합쳐 같은 묶음이 2점이 되므로 "바꾸고 싶어요" 같은 공통 어미도 점수가 커집니다. 본문 + 메타 필드일 때만 적용됩니다. BM25는 제목·태그 글자를 이미 본문 + 메타 필드로 점수에 넣으므로 가산을 켜면 같은 묶음을 한 번 더 셉니다. 기본값은 ${DEFAULT_OPTIONS.boostMeta ? '켬' : '끔'}입니다.`,
  maxDocs:
    `한 질문에 고를 수 있는 개념 수의 최댓값입니다. 점수 내림차순으로 자르고, 점수가 같으면 경로 알파벳 순으로 앞선 개념이 들어갑니다. 링크 확장으로 더한 개념도 포함합니다. ${LIMITS.maxDocs.min}~${LIMITS.maxDocs.max}, 기본값은 ${DEFAULT_OPTIONS.maxDocs}입니다.`,
  minScore:
    `개념을 고르는 데 필요한 최소값입니다. 겹친 수에서는 총점(겹친 두 글자 묶음 수 + 제목·태그 가산 + 주제 허브 가산 1)과 비교하고 기본값은 ${DEFAULT_MIN_SCORE.bigram}입니다. BM25에서는 일치율(BM25 점수 ÷ 질문 묶음의 IDF 합, ${LIMITS.minScore.bm25.min}~${LIMITS.minScore.bm25.max})과 비교하고 기본값은 ${DEFAULT_MIN_SCORE.bm25}입니다. 일치율은 번들 크기와 상관없이 같은 기준을 쓰려고 둔 값이고, 질문 묶음을 평균 길이 개념에서 한 번씩 모두 찾으면 약 1입니다. 가산은 순위에만 쓰입니다. 겹친 두 글자 묶음이 하나도 없는 개념은 기준이 0이어도 고르지 않습니다. 점수 방식을 바꾸면 그 방식의 기본값으로 돌아갑니다.`,
  scoring:
    `본문 점수를 매기는 식입니다. 겹친 수는 겹친 두 글자 묶음마다 1점입니다. BM25는 여러 개념에 흔한 묶음("가능", "싶어" 등)일수록 낮게, 드문 묶음일수록 높게 치고, 한 개념에 여러 번 나와도 점수가 포화하며, 긴 개념은 조금 깎습니다. 기본값은 ${DEFAULT_OPTIONS.scoring === 'bm25' ? 'BM25' : '겹친 수'}이고, 개념이 아주 적은 번들(knowledge)은 IDF 통계가 작아 겹친 수를 씁니다.`,
  k1: `BM25에서 같은 묶음이 여러 번 나올 때 점수가 얼마나 빨리 포화하는지 정합니다. 0이면 횟수를 보지 않습니다. ${LIMITS.k1.min}~${LIMITS.k1.max}, 기본값은 ${BM25_DEFAULTS.k1}입니다. 점수 방식을 바꾸면 기본값으로 돌아갑니다.`,
  b: `BM25에서 개념 길이를 얼마나 깎을지 정합니다. 0이면 길이를 보지 않고 1이면 평균 길이 대비 비율만큼 깎습니다. ${LIMITS.b.min}~${LIMITS.b.max}, 기본값은 ${BM25_DEFAULTS.b}입니다.`,
} satisfies Record<Exclude<keyof RetrievalOptions, 'threshold'>, string>;

export function RetrievalSettings({ value, onChange }: RetrievalSettingsProps) {
  const { scoring } = value;
  const isBm25 = scoring === 'bm25';
  return (
    <SettingsGroup title="검색 설정" description="질문과 개념의 두 글자 묶음이 겹치는 정도로 고릅니다.">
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
          onChange={(fields) => onChange({ ...value, fields: fields as RetrievalOptions['fields'] })}>
          <SegmentedControlItem value="body" label="본문만" />
          <SegmentedControlItem value="body+meta" label="본문 + 메타 필드" />
        </SegmentedControl>
      </VStack>
      <VStack gap={1}>
        <HStack gap={1} vAlign="center">
          <Text type="label">점수 방식</Text>
          <InfoTip content={RETRIEVAL_OPTION_HELP.scoring} label="점수 방식 설명" size="xsm" />
        </HStack>
        <SegmentedControl
          label="점수 방식"
          layout="fill"
          size="sm"
          value={scoring}
          onChange={(next) => onChange(withScoring(value, next as Scoring))}>
          <SegmentedControlItem value="bigram" label="겹친 수" />
          <SegmentedControlItem value="bm25" label="BM25" />
        </SegmentedControl>
      </VStack>
      {isBm25 && (
        <HStack gap={3}>
          <StackItem size="fill">
            <NumberInput
              label="k1"
              labelTooltip={RETRIEVAL_OPTION_HELP.k1}
              size="sm"
              value={value.k1 ?? BM25_DEFAULTS.k1}
              min={LIMITS.k1.min}
              max={LIMITS.k1.max}
              step={0.1}
              hasNumberSteppers
              onChange={(k1) => onChange({ ...value, k1 })}
            />
          </StackItem>
          <StackItem size="fill">
            <NumberInput
              label="b"
              labelTooltip={RETRIEVAL_OPTION_HELP.b}
              size="sm"
              value={value.b ?? BM25_DEFAULTS.b}
              min={LIMITS.b.min}
              max={LIMITS.b.max}
              step={0.05}
              hasNumberSteppers
              onChange={(b) => onChange({ ...value, b })}
            />
          </StackItem>
        </HStack>
      )}
      <Switch
        label="링크 확장"
        labelTooltip={RETRIEVAL_OPTION_HELP.followLinks}
        description="고른 개념의 링크를 한 단계 따라갑니다."
        value={value.followLinks}
        onChange={(followLinks) => onChange({ ...value, followLinks })}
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
        onChange={(boostMeta) => onChange({ ...value, boostMeta })}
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
            min={LIMITS.maxDocs.min}
            max={LIMITS.maxDocs.max}
            isIntegerOnly
            hasNumberSteppers
            onChange={(maxDocs) => onChange({ ...value, maxDocs })}
          />
        </StackItem>
        <StackItem size="fill">
          <NumberInput
            label="기준"
            labelTooltip={RETRIEVAL_OPTION_HELP.minScore}
            size="sm"
            value={value.minScore}
            min={LIMITS.minScore[scoring].min}
            max={LIMITS.minScore[scoring].max}
            step={isBm25 ? 0.05 : 1}
            isIntegerOnly={!isBm25}
            hasNumberSteppers
            onChange={(minScore) => onChange({ ...value, minScore })}
          />
        </StackItem>
      </HStack>
    </SettingsGroup>
  );
}

import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { Divider } from '@astryxdesign/core/Divider';
import { HStack, Layout, LayoutContent, LayoutFooter, StackItem, VStack } from '@astryxdesign/core/Layout';
import { Heading, Text } from '@astryxdesign/core/Text';

type DebugGuideDialogProps = {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
};

const MODES = [
  { label: '검색', desc: '검색 설정(BM25·겹친 수)으로 고른 개념 본문만 1회 전달합니다.' },
  { label: '전체', desc: '검색 없이 번들의 모든 개념 본문을 1회 전달합니다. (recipe_db는 크기 초과로 차단)' },
  { label: '목차', desc: '전체 개념 목차만 주고 read 도구로 필요한 본문을 열어 답합니다. (도구 1회)' },
  { label: '에이전트', desc: '루트 index.md만 주고 scan·grep·read 도구로 직접 찾아 답합니다. (도구 최대 8회)' },
] as const;

const STEPS = [
  {
    step: '1',
    title: '비교 조건 고정',
    desc: '모델 · effort · 말투 설정을 끝까지 동일하게 유지합니다. effort를 바꾸면 프롬프트 캐시가 무효화됩니다.',
  },
  {
    step: '2',
    title: '예열 실행 (Cold 측정)',
    desc: '같은 질문 A로 검색 → 전체 → 목차 → 에이전트를 1회씩 실행해 단발성(Cold) 기준선을 확보합니다.',
  },
  {
    step: '3',
    title: '본 비교 (Warm 측정 · 5분 이내)',
    desc: '5분 안에 다른 평가 질문 B·C·D를 각 방식으로 실행하고, 비교 탭의 Warm 필터로 실제 운영 비용·속도를 비교합니다.',
  },
  {
    step: '4',
    title: '답변 대조 및 저장',
    desc: '답변 펼쳐서 비교(나란히)로 조건·예외 누락을 확인합니다. 에이전트는 경로 변동이 있어 핵심 질문은 2~3회 반복을 권장합니다.',
  },
] as const;

const QUESTION_TYPES = [
  { tag: '정확 일치', desc: '본문 키워드가 그대로 들어간 단순 질문 — 검색 방식의 기준선 확인' },
  { tag: '바꿔 말하기', desc: '본문과 다른 일상어·구어체 질문 — 검색이 놓치는 근거를 다른 방식이 찾는지 확인' },
  { tag: '복합 조건', desc: '개념 2~3개를 합쳐야 정확한 예외·숫자 질문 — 목차·에이전트·전체의 누락 여부 확인' },
  { tag: '답 없음', desc: '번들에 없는 내용 질문 — 지어내지 않고 근거 없음으로 안전하게 답하는지 확인' },
] as const;

export function DebugGuideDialog({ isOpen, onOpenChange }: DebugGuideDialogProps) {
  return (
    <Dialog isOpen={isOpen} onOpenChange={onOpenChange} width={720} maxHeight="84dvh" purpose="info">
      <Layout
        header={
          <DialogHeader
            title="탐색 방식 비교 테스트 가이드"
            subtitle="4가지 탐색 방식을 공정하게 비교하는 절차와 캐시·비용·순위 해석"
            hasDivider
            onOpenChange={onOpenChange}
          />
        }
        content={
          <LayoutContent>
            <VStack gap={5}>
              <VStack gap={2}>
                <Heading level={3}>1. 4가지 탐색 방식</Heading>
                <Card variant="muted" padding={3}>
                  <VStack gap={2}>
                    {MODES.map((item) => (
                      <HStack key={item.label} gap={2} vAlign="center" wrap="wrap">
                        <Badge variant="neutral" label={item.label} />
                        <StackItem size="fill">
                          <Text type="supporting">{item.desc}</Text>
                        </StackItem>
                      </HStack>
                    ))}
                  </VStack>
                </Card>
              </VStack>

              <Divider />

              <VStack gap={2}>
                <Heading level={3}>2. 권장 테스트 절차 (Cold / Warm 분리)</Heading>
                <VStack gap={2}>
                  {STEPS.map((item) => (
                    <HStack key={item.step} gap={2} vAlign="start">
                      <Badge variant="info" label={item.step} />
                      <StackItem size="fill">
                        <VStack gap={0.5}>
                          <Text type="label" weight="semibold">
                            {item.title}
                          </Text>
                          <Text type="supporting">{item.desc}</Text>
                        </VStack>
                      </StackItem>
                    </HStack>
                  ))}
                </VStack>
              </VStack>

              <Divider />

              <VStack gap={2}>
                <Heading level={3}>3. 질문 유형 4종 조합</Heading>
                <Text type="supporting">
                  질문 하나만 돌리면 특정 방식에 치우칩니다. 번들별 평가셋에서 아래 4가지 유형을 섞어 테스트하세요.
                </Text>
                <Card variant="muted" padding={3}>
                  <VStack gap={2}>
                    {QUESTION_TYPES.map((item) => (
                      <HStack key={item.tag} gap={2} vAlign="center" wrap="wrap">
                        <Badge variant="neutral" label={item.tag} />
                        <StackItem size="fill">
                          <Text type="supporting">{item.desc}</Text>
                        </StackItem>
                      </HStack>
                    ))}
                  </VStack>
                </Card>
              </VStack>

              <Divider />

              <VStack gap={2}>
                <Heading level={3}>4. 캐시 · 토큰 · 비용 · 순위 읽는 법</Heading>
                <VStack gap={2}>
                  <VStack gap={0.5}>
                    <HStack gap={1.5} vAlign="center">
                      <Badge variant="neutral" label="Cold" />
                      <Badge variant="teal" label="Warm" />
                      <Text type="label" weight="semibold">
                        캐시 상태 구분
                      </Text>
                    </HStack>
                    <Text type="supporting">
                      프롬프트 캐싱은 항상 켜져 있습니다. 1턴의 캐시 읽기가 캐시 쓰기보다 적으면 Cold(지시문만 재사용하고 문서를 새로 기록한 실행 포함), 같거나 많으면 Warm(5분 안의 이전 캐시를 재사용한 실행)입니다. 2턴 이후의 캐시 읽기는 같은 실행 안의 재사용이라 구분에 쓰지 않습니다.
                    </Text>
                  </VStack>

                  <VStack gap={0.5}>
                    <Text type="label" weight="semibold">
                      총 토큰과 추정 비용이 다른 이유
                    </Text>
                    <Text type="supporting">
                      캐시 읽기 단가는 일반 입력의 1/10(Haiku 5.5) 또는 1/20(Opus 5.5 · Sonnet 5.5)이고, 출력 단가는 캐시 읽기의 50~100배입니다. Haiku 5.5는 한 턴 입력이 10만 토큰을 넘으면 모든 단가가 5배로 오릅니다.
                    </Text>
                  </VStack>

                  <VStack gap={0.5}>
                    <Text type="label" weight="semibold">
                      순위 산정 기준 (같은 질문 · 같은 Cold/Warm 2건 이상)
                    </Text>
                    <Text type="supporting">
                      종합 순위는 지어낸 인용 0건을 최우선으로 두고 추정 비용(50%) · 소요 시간(30%) · 미인용 문장 수(20%)로 계산합니다. 토큰 순위는 총 토큰이 많이 소모된 순(1위 최다 · 마지막 최소), 속도 순위는 소요 시간이 짧은 순(1위 최단 · 마지막 최장)입니다.
                    </Text>
                  </VStack>
                </VStack>
              </VStack>

              <Divider />

              <VStack gap={1.5}>
                <Heading level={3}>5. 번들 크기별 비교 포인트</Heading>
                <Text type="supporting">
                  중간 번들(sample_mart_faq · hf_faq)에서는 4개 방식 전체와 Cold/Warm 비용 반전을, 대형 번들(recipe_db, 1,156개)에서는 전체를 제외한 검색 · 목차 · 에이전트 3개 방식의 정확도와 비용 차이를 집중 비교하세요.
                </Text>
              </VStack>
            </VStack>
          </LayoutContent>
        }
        footer={
          <LayoutFooter hasDivider>
            <HStack hAlign="end">
              <Button label="닫기" variant="primary" onClick={() => onOpenChange(false)} />
            </HStack>
          </LayoutFooter>
        }
      />
    </Dialog>
  );
}

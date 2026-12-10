import { Banner } from '@astryxdesign/core/Banner';
import { CollapsibleGroup } from '@astryxdesign/core/Collapsible';
import { VStack } from '@astryxdesign/core/Layout';
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList';
import { Text } from '@astryxdesign/core/Text';
import type { AssemblyRecord, AssemblyStep } from '@okf/request.ts';
import { describeSentence } from '@okf/search-settings.ts';
import { VIA_LABEL } from '@/features/qa/labels.ts';
import type { QaRun } from '@/features/qa/runs.ts';
import { formatChars, formatNumber } from '@/shared/utils/format.ts';
import { TextBlock } from '@/shared/ui/TextBlock.tsx';
import { AssemblyStepItem } from './AssemblyStepItem.tsx';
import { ExplorationTimeline } from './ExplorationTimeline.tsx';
import { PickCard } from './PickCard.tsx';

type StepOf<K extends AssemblyStep['kind']> = Extract<AssemblyStep, { kind: K }>;

function findStep<K extends AssemblyStep['kind']>(steps: readonly AssemblyStep[], kind: K): StepOf<K> | undefined {
  return steps.find((s): s is StepOf<K> => s.kind === kind);
}

function CommonAssemblyTail({ record, startIndex }: { record: AssemblyRecord; startIndex: number }) {
  const documentsStep = findStep(record.steps, 'documents');
  const documents = documentsStep?.documents ?? [];
  const instruction = findStep(record.steps, 'instruction');
  const format = findStep(record.steps, 'format');
  const voice = findStep(record.steps, 'voice');
  const today = findStep(record.steps, 'today');
  const request = findStep(record.steps, 'request');
  let step = startIndex;

  return (
    <>
      {documentsStep && (
        <AssemblyStepItem
          index={++step}
          title="문서 넣기"
          summary={`${documents.length}개 · ${formatChars(documents.reduce((n, d) => n + d.bodyChars, 0))}`}>
          <Text type="supporting">본문만 &lt;document path&gt; 블록에 넣습니다. frontmatter는 넣지 않습니다.</Text>
          <MetadataList>
            {documents.map((d) => (
              <MetadataListItem key={d.path} label={d.path}>{`${d.title} · ${formatChars(d.bodyChars)}`}</MetadataListItem>
            ))}
          </MetadataList>
        </AssemblyStepItem>
      )}

      {instruction && (
        <AssemblyStepItem index={++step} title="지시문" summary={formatChars(instruction.text.length)}>
          <TextBlock title="system · 지시문" code={instruction.text} />
        </AssemblyStepItem>
      )}

      {format && (
        <AssemblyStepItem
          index={++step}
          title="답변 형식"
          summary={format.text ? formatChars(format.text.length) : '없음'}>
          {format.text ? (
            <>
              <Text type="supporting">번들 설정의 답변 구성 지시를 &lt;answer_format&gt;로 지시문 뒤에 붙였습니다.</Text>
              <TextBlock title="system · 답변 형식" code={format.text} />
            </>
          ) : (
            <Text type="supporting">이 번들에는 답변 형식 지시가 없어 붙이지 않았습니다.</Text>
          )}
        </AssemblyStepItem>
      )}

      {voice && (
        <AssemblyStepItem
          index={++step}
          title="말투 설정"
          summary={voice.guide ? `${voice.guide.path} · ${formatChars(voice.guide.chars)}` : '없음'}>
          <Text type="supporting">
            {voice.guide
              ? `${voice.guide.path} 본문을 <voice_guide>로 system 끝에 붙였습니다. 지시문과 부딪히면 지시문을 따릅니다.`
              : '말투 설정 없이 보냈습니다.'}
          </Text>
        </AssemblyStepItem>
      )}

      {today && (
        <AssemblyStepItem index={++step} title="오늘 날짜" summary={`${today.date} (${today.timeZone})`}>
          <Text type="supporting">
            계절 인사에만 씁니다. 질문이 바뀌어도 system이 같도록 user 메시지 맨 앞 &lt;today&gt;에 넣었습니다.
          </Text>
        </AssemblyStepItem>
      )}

      {request && (
        <AssemblyStepItem
          index={++step}
          title="모델 요청"
          summary={`system ${formatChars(request.systemChars)} · user ${formatChars(request.userChars)}`}>
          <Text type="supporting">원문은 "모델 요청" 탭에서 봅니다.</Text>
        </AssemblyStepItem>
      )}
    </>
  );
}

export function AssemblyRecordView({ run }: { run: QaRun }) {
  const { prepared } = run;
  const { record } = prepared.assembled;
  const skipped = findStep(record.steps, 'skipped');

  if (prepared.mode === 'all') {
    const allStep = findStep(record.steps, 'all-concepts');
    const summaryInfo = allStep ?? {
      total: prepared.all.conceptCount,
      topics: prepared.all.topicCount,
      references: prepared.all.referenceCount,
      bodyChars: prepared.all.bodyChars,
      estimatedTokens: prepared.all.estimatedTokens,
    };
    const isBlocked = skipped?.reason === 'blocked';

    return (
      <VStack gap={3}>
        {skipped && (
          <Banner
            status={isBlocked ? 'error' : 'warning'}
            title={isBlocked ? '전체 넣기가 차단되어 모델 요청을 생략했습니다' : '개념이 없어 모델 요청을 생략했습니다'}
            description={skipped.detail}
            collapsible={false}
          />
        )}
        <CollapsibleGroup type="multiple" defaultValue={['step-1', 'step-2', 'step-3']} hasDividers>
          <AssemblyStepItem index={1} title="질문" summary={record.question}>
            <Text>{record.question}</Text>
          </AssemblyStepItem>

          <AssemblyStepItem
            index={2}
            title="전체 개념 모으기"
            summary={`${summaryInfo.total}개 · ${formatChars(summaryInfo.bodyChars)} · 약 ${formatNumber(summaryInfo.estimatedTokens)}토큰`}>
            <Text type="supporting">
              index.md·log.md를 뺀 모든 개념 파일을 경로 알파벳 순으로 모았습니다(Topic 허브·Reference 원문 포함).
            </Text>
            <MetadataList columns="multi">
              <MetadataListItem label="전체 개념">{`${summaryInfo.total}개`}</MetadataListItem>
              <MetadataListItem label="Topic 허브">{`${summaryInfo.topics}개`}</MetadataListItem>
              <MetadataListItem label="Reference 원문">{`${summaryInfo.references}개`}</MetadataListItem>
              <MetadataListItem label="본문 글자 수">{formatChars(summaryInfo.bodyChars)}</MetadataListItem>
              <MetadataListItem label="추정 토큰">{`약 ${formatNumber(summaryInfo.estimatedTokens)}토큰`}</MetadataListItem>
            </MetadataList>
          </AssemblyStepItem>

          {!skipped && <CommonAssemblyTail record={record} startIndex={2} />}
        </CollapsibleGroup>
      </VStack>
    );
  }

  if (prepared.mode === 'toc' || prepared.mode === 'agent') {
    const tocStep = findStep(record.steps, 'toc');
    const indexStep = findStep(record.steps, 'bundle-index');

    return (
      <VStack gap={4}>
        {skipped && (
          <Banner
            status="warning"
            title="개념이 없어 모델 요청을 생략했습니다"
            description={skipped.detail}
            collapsible={false}
          />
        )}
        <CollapsibleGroup type="multiple" defaultValue={['step-1', 'step-2']} hasDividers>
          <AssemblyStepItem index={1} title="질문" summary={record.question}>
            <Text>{record.question}</Text>
          </AssemblyStepItem>

          {prepared.mode === 'toc' ? (
            <AssemblyStepItem
              index={2}
              title="목차 만들기"
              summary={tocStep ? `${tocStep.count}개 · ${formatChars(tocStep.chars)}` : '개념 없음'}>
              <Text type="supporting">
                경로·type·title·description·tags만 모은 &lt;toc&gt; 블록을 user 메시지 앞부분에 넣고 캐시 지점을 두었습니다. 상태·신뢰 메타는 빼고, 모델은 read 도구로 필요한 본문만 열어 봅니다.
              </Text>
            </AssemblyStepItem>
          ) : (
            <AssemblyStepItem
              index={2}
              title="번들 목차(index.md)"
              summary={indexStep ? `${indexStep.found ? indexStep.path : '요약 대체'} · ${formatChars(indexStep.chars)}` : '-'}>
              <Text type="supporting">
                루트 index.md 본문만 &lt;bundle_index&gt;로 넘기고, 탐색은 scan·grep·read 도구 루프에 맡깁니다.
              </Text>
            </AssemblyStepItem>
          )}

          {!skipped && <CommonAssemblyTail record={record} startIndex={2} />}
        </CollapsibleGroup>

        {!skipped && <ExplorationTimeline run={run} />}
      </VStack>
    );
  }

  const { asked } = prepared;
  const documents = findStep(record.steps, 'documents')?.documents ?? [];
  const titleOf = new Map(documents.map((d) => [d.path, d]));
  const viaCounts = asked.picks.reduce<Record<string, number>>((acc, p) => ({ ...acc, [p.via]: (acc[p.via] ?? 0) + 1 }), {});
  const pickSummary = asked.picks.length
    ? Object.entries(viaCounts)
        .map(([via, n]) => `${VIA_LABEL[via as keyof typeof VIA_LABEL]} ${n}`)
        .join(' · ')
    : '기준을 넘은 개념이 없음';
  const opts = asked.options;

  return (
    <VStack gap={3}>
      {skipped && (
        <Banner
          status="warning"
          title="고른 개념이 없어 모델 요청을 생략했습니다"
          description="상담 화면에는 '확인할 수 없습니다' 답이 나갑니다. 기준을 낮추거나 검색 대상을 넓혀 보세요."
        />
      )}
      <CollapsibleGroup type="multiple" defaultValue={['step-1', 'step-2', 'step-3']} hasDividers>
        <AssemblyStepItem index={1} title="질문" summary={record.question}>
          <Text>{record.question}</Text>
        </AssemblyStepItem>

        <AssemblyStepItem index={2} title="검색 단계" summary={`${asked.picks.length}개 고름 · ${pickSummary}`}>
          <Text type="supporting">{describeSentence(opts)}</Text>
          {asked.warnings.length > 0 && (
            <Banner status="info" title={`경고 ${asked.warnings.length}건`} description={asked.warnings.join(' / ')} />
          )}
          {asked.picks.map((pick, i) => (
            <PickCard
              key={pick.path}
              order={i + 1}
              pick={pick}
              title={titleOf.get(pick.path)?.title ?? pick.path}
              bodyChars={titleOf.has(pick.path) ? formatChars(titleOf.get(pick.path)!.bodyChars) : undefined}
            />
          ))}
        </AssemblyStepItem>

        {!skipped && <CommonAssemblyTail record={record} startIndex={2} />}
      </CollapsibleGroup>
    </VStack>
  );
}

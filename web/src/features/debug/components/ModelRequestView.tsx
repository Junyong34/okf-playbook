import { useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Icon } from '@astryxdesign/core/Icon';
import { HStack, StackItem, VStack } from '@astryxdesign/core/Layout';
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList';
import { Text } from '@astryxdesign/core/Text';
import { ArrowDownTrayIcon, ClipboardDocumentIcon } from '@heroicons/react/24/outline';
import type { ApiRequestPreview } from '@claude/types.ts';
import { userContentText } from '@okf/request.ts';
import { modelLabel } from '@/config/models.ts';
import type { QaRun } from '@/features/qa/runs.ts';
import { TextBlock } from '@/shared/ui/TextBlock.tsx';
import { downloadJson, timestampForFile } from '@/shared/utils/download.ts';
import { formatNumber } from '@/shared/utils/format.ts';

const PREVIEW_CHAR_LIMIT = 50_000;

function truncatePreview(text: string): { code: string; truncated: boolean } {
  if (text.length <= PREVIEW_CHAR_LIMIT) return { code: text, truncated: false };
  return {
    code: `${text.slice(0, PREVIEW_CHAR_LIMIT)}\n\n... (${formatNumber(text.length - PREVIEW_CHAR_LIMIT)}자 생략됨. 전체 내용은 "전체 user 복사" 또는 "JSON 내려받기"를 이용하세요.)`,
    truncated: true,
  };
}

function cachePlacementOf(api: ApiRequestPreview): string {
  const places: string[] = [];
  if (api.cache_control) places.push('요청 최상단(자동)');
  if (Array.isArray(api.system) && api.system.some((b) => Boolean(b.cache_control))) {
    places.push('system 끝');
  }
  const userContent = api.messages[0].content;
  if (Array.isArray(userContent) && userContent.some((b) => Boolean(b.cache_control))) {
    const isToc = api.tools?.length === 1 && api.tools[0].name === 'read';
    places.push(isToc ? 'user <toc> 뒤 (질문 앞)' : 'user <documents> 뒤 (질문 앞)');
  }
  return places.length > 0 ? places.join(' · ') : '없음';
}

function exportOf(run: QaRun) {
  const modeDetail =
    run.prepared.mode === 'search'
      ? { retrieval: { picks: run.prepared.asked.picks, warnings: run.prepared.asked.warnings } }
      : run.prepared.mode === 'all'
        ? { all: run.prepared.all }
        : {};

  return {
    exportedAt: new Date().toISOString(),
    mode: run.prepared.mode,
    input: run.input,
    apiRequest: run.prepared.apiRequest,
    assemblyRecord: run.prepared.assembled.record,
    ...modeDetail,
    trace: run.trace,
    turns: run.turns,
    readPaths: run.readPaths,
    seenPaths: run.seenPaths,
    result: run.result,
    citationCheck: run.check,
    phase: run.phase,
  };
}

export function ModelRequestView({ run }: { run: QaRun }) {
  const [copied, setCopied] = useState(false);
  const api = run.prepared.apiRequest;
  if (!api) {
    return (
      <EmptyState
        title="모델 요청이 없습니다"
        description={
          run.prepared.mode === 'all'
            ? '전체 넣기가 차단되었거나 개념이 없어 모델을 부르지 않았습니다.'
            : run.prepared.mode === 'toc'
              ? '목차에 개념이 없어 모델을 부르지 않았습니다.'
              : run.prepared.mode === 'agent'
                ? '초기 요청을 조립하지 못해 모델을 부르지 않았습니다.'
                : '고른 개념이 없어 모델을 부르지 않았습니다.'
        }
        isCompact
      />
    );
  }

  const systemText = userContentText(api.system);
  const userText = userContentText(api.messages[0].content);
  const systemPreview = truncatePreview(systemText);
  const userPreview = truncatePreview(userText);
  const cachePlacement = cachePlacementOf(api);

  const download = () => downloadJson(`okf-run-${run.input.bundleId}-${timestampForFile(run.startedAt)}.json`, exportOf(run));
  const copyFullUser = () => {
    void navigator.clipboard.writeText(userText).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <VStack gap={4}>
      <HStack gap={3} vAlign="start">
        <StackItem size="fill">
          <MetadataList columns="multi">
            <MetadataListItem label="model">{`${api.model} (${modelLabel(api.model)})`}</MetadataListItem>
            <MetadataListItem label="effort">{api.output_config.effort}</MetadataListItem>
            <MetadataListItem label="max_tokens">{formatNumber(api.max_tokens)}</MetadataListItem>
            <MetadataListItem label="fallbacks">{api.fallbacks ? `${api.fallbacks} · ${api.betas?.join(', ')}` : '없음 (Haiku 5.5)'}</MetadataListItem>
            <MetadataListItem label="cache_control">{cachePlacement}</MetadataListItem>
            {api.tools && api.tools.length > 0 && (
              <>
                <MetadataListItem label="tools">{api.tools.map((t) => t.name).join(', ')}</MetadataListItem>
                <MetadataListItem label="tool_choice">{api.tool_choice?.type ?? 'auto'}</MetadataListItem>
              </>
            )}
            <MetadataListItem label="thinking">생략 (adaptive)</MetadataListItem>
          </MetadataList>
        </StackItem>
        <HStack gap={2}>
          {userPreview.truncated && (
            <Button
              label={copied ? '복사됨' : '전체 user 복사'}
              variant="secondary"
              size="sm"
              icon={<Icon icon={ClipboardDocumentIcon} size="sm" />}
              onClick={copyFullUser}
            />
          )}
          <Button label="JSON 내려받기" variant="secondary" size="sm" icon={<Icon icon={ArrowDownTrayIcon} size="sm" />} onClick={download} />
        </HStack>
      </HStack>
      <TextBlock title={`system · ${formatNumber(systemText.length)}자`} code={systemPreview.code} />
      {userPreview.truncated && (
        <Text type="supporting">
          user 본문이 {formatNumber(PREVIEW_CHAR_LIMIT)}자를 넘어 미리보기를 줄였습니다. 전체 원문은 "전체 user 복사"나 "JSON 내려받기"로 확인하세요.
        </Text>
      )}
      <TextBlock title={`messages[0] · user · ${formatNumber(userText.length)}자`} code={userPreview.code} />
      {api.tools && api.tools.length > 0 && (
        <TextBlock title={`tools · ${api.tools.length}개`} code={JSON.stringify(api.tools, null, 2)} language="json" maxHeight={320} />
      )}
    </VStack>
  );
}

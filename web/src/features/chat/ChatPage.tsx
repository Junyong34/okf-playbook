import { Fragment, useState } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { ChatComposer, ChatLayout, ChatMessageList, ChatSystemMessage } from '@astryxdesign/core/Chat';
import { Icon } from '@astryxdesign/core/Icon';
import { Layout, LayoutContent } from '@astryxdesign/core/Layout';
import { ArrowPathIcon } from '@heroicons/react/24/outline';
import * as stylex from '@stylexjs/stylex';
import { CHAT_GENERATION } from '@/config/models.ts';
import { useBundles } from '@/features/bundles/BundleContext.ts';
import type { QaInput } from '@/features/qa/runs.ts';
import { useClaudeStatus } from '@/lib/claude/status.ts';
import { PageHeader } from '@/shared/ui/PageHeader.tsx';
import { AssistantTurn } from './components/AssistantTurn.tsx';
import { ChatWelcome } from './components/ChatWelcome.tsx';
import { UserTurn } from './components/UserTurn.tsx';
import { dayLabel, sameDay } from './dayLabel.ts';
import { useChatSession } from './useChatSession.ts';

const styles = stylex.create({
  chatFrame: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 },
});

export function ChatPage() {
  const { current } = useBundles();
  const { turns, isRunning, start, stop, clear } = useChatSession(current.id);
  const [draft, setDraft] = useState('');
  const { keyReady, message } = useClaudeStatus();

  const ask = (question: string) => {
    const text = question.trim();
    if (!text || isRunning) return;
    const input: QaInput = {
      bundleId: current.id,
      question: text,
      retrieval: current.retrieval,
      voiceEnabled: true,
      generation: CHAT_GENERATION,
    };
    start(current, input);
    setDraft('');
  };

  return (
    <Layout
      height="fill"
      header={
        <PageHeader
          title="상담"
          description={`${current.label} 안내 자료를 근거로 답변합니다.`}
          badges={<Badge variant="neutral" label={current.root} />}
          actions={
            <Button
              label="새 상담"
              variant="secondary"
              size="sm"
              icon={<Icon icon={ArrowPathIcon} size="sm" />}
              isDisabled={turns.length === 0}
              onClick={clear}
            />
          }
        />
      }
      content={
        <LayoutContent padding={0} isScrollable={false}>
          <div {...stylex.props(styles.chatFrame)}>
              <ChatLayout
                density="spacious"
                emptyState={
                  <ChatWelcome bundleLabel={current.label} questions={current.sampleQuestions} isDisabled={!keyReady} onPick={ask} />
                }
                composer={
                  <ChatComposer
                    value={draft}
                    onChange={setDraft}
                    onSubmit={ask}
                    onStop={stop}
                    isStopShown={isRunning}
                    isDisabled={!keyReady}
                    placeholder={keyReady ? '궁금한 점을 입력하세요' : 'API 키를 설정하면 질문할 수 있습니다'}
                    status={keyReady ? undefined : { type: 'warning', message }}
                    statusPosition="top"
                  />
                }>
                {turns.length > 0 && (
                  <ChatMessageList isStreaming={isRunning}>
                    {turns.map((turn, i) => (
                      <Fragment key={turn.id}>
                        {(i === 0 || !sameDay(turns[i - 1].startedAt, turn.startedAt)) && (
                          <ChatSystemMessage variant="divider">{dayLabel(turn.startedAt, Date.now())}</ChatSystemMessage>
                        )}
                        <UserTurn question={turn.question} at={turn.startedAt} />
                        <AssistantTurn run={turn} onRetry={() => ask(turn.question)} />
                      </Fragment>
                    ))}
                  </ChatMessageList>
                )}
              </ChatLayout>
          </div>
        </LayoutContent>
      }
    />
  );
}

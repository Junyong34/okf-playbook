import type Anthropic from '@anthropic-ai/sdk';
import { executeBundleTool } from '../src/okf/tools.ts';
import type { Bundle } from '../src/okf/types.ts';
import { toAgentApiRequest } from '../shared/claude/apiRequest.ts';
import type { AgentMode, ExploreParams, GenerationResult, TurnUsageRecord } from '../shared/claude/types.ts';
import { toGenerationResult, type FinalMessage } from './generate.ts';

export const FINAL_TURN_INSTRUCTION = '더 이상 도구를 부르지 말고 지금까지 읽은 내용만으로 답하라.';

export const MAX_TOOL_TURNS: Record<AgentMode, number> = {
  toc: 1,
  agent: 8,
};

export type BetaMessageStreamParams = Parameters<Anthropic['beta']['messages']['stream']>[0];

export type AgentMessagesClient = {
  beta: {
    messages: {
      stream: (
        params: BetaMessageStreamParams,
        options?: { signal?: AbortSignal },
      ) => {
        on: (event: 'text', listener: (delta: string) => void) => unknown;
        finalMessage: () => Promise<FinalMessage>;
      };
    };
  };
};

function appendUnique(target: string[], items: readonly string[]): void {
  for (const item of items) {
    if (!target.includes(item)) target.push(item);
  }
}

export async function explore(
  client: AgentMessagesClient,
  bundle: Bundle,
  params: ExploreParams & { maxToolTurns?: number },
): Promise<GenerationResult> {
  const initial = toAgentApiRequest(params.request, params.settings, params.mode);
  const { messages: initialMessages, ...baseParams } = initial;
  const messages: Anthropic.Beta.BetaMessageParam[] = initialMessages.map((m) => ({
    role: m.role,
    content: m.content,
  }));

  const turns: TurnUsageRecord[] = [];
  const readPaths: string[] = [];
  const seenPaths: string[] = [];
  const maxToolTurns = params.maxToolTurns ?? MAX_TOOL_TURNS[params.mode];
  let toolTurns = 0;
  let wrapUpSent = false;
  let lastResult: GenerationResult | null = null;

  while (true) {
    if (params.signal.aborted) throw new Error('aborted');

    const turn = turns.length + 1;
    params.onEvent({ type: 'turn_start', turn });

    const stream = client.beta.messages.stream(
      { ...baseParams, messages } as BetaMessageStreamParams,
      { signal: params.signal },
    );
    stream.on('text', (delta) => params.onEvent({ type: 'text', delta }));
    const message = await stream.finalMessage();

    lastResult = toGenerationResult(message, params.settings.model);
    const turnRecord: TurnUsageRecord = {
      turn,
      usage: lastResult.usage,
      servedModel: lastResult.servedModel,
      fallbackUsed: lastResult.fallbackUsed,
      stopReason: lastResult.stopReason,
      ...(lastResult.billedDeclines ? { billedDeclines: lastResult.billedDeclines } : {}),
    };
    turns.push(turnRecord);
    params.onEvent({ type: 'turn_end', ...turnRecord });

    messages.push({
      role: 'assistant',
      content: message.content as Anthropic.Beta.BetaAssistantMessageParam['content'],
    });

    if (message.stop_reason !== 'tool_use' || wrapUpSent) break;

    const toolUses = message.content.filter(
      (block): block is Anthropic.Beta.BetaToolUseBlock => block.type === 'tool_use',
    );
    if (toolUses.length === 0) break;

    toolTurns++;
    const userContent: Array<Anthropic.Beta.BetaToolResultBlockParam | Anthropic.Beta.BetaTextBlockParam> = [];

    for (const block of toolUses) {
      if (params.signal.aborted) throw new Error('aborted');
      params.onEvent({
        type: 'tool_use',
        turn,
        id: block.id,
        name: block.name,
        input: block.input,
      });

      const exec = executeBundleTool(bundle, block.name, block.input);
      appendUnique(readPaths, exec.readPaths);
      appendUnique(seenPaths, exec.seenPaths);

      params.onEvent({
        type: 'tool_result',
        turn,
        toolUseId: block.id,
        name: block.name,
        output: exec.content,
        isError: exec.isError,
        readPaths: exec.readPaths,
        seenPaths: exec.seenPaths,
      });

      userContent.push({
        type: 'tool_result',
        tool_use_id: block.id,
        content: exec.content,
        ...(exec.isError ? { is_error: true } : {}),
      });
    }

    if (toolTurns >= maxToolTurns) {
      userContent.push({ type: 'text', text: FINAL_TURN_INSTRUCTION });
      wrapUpSent = true;
    }

    messages.push({ role: 'user', content: userContent });
  }

  const totalUsage = turns.reduce(
    (acc, t) => ({
      input: acc.input + t.usage.input,
      output: acc.output + t.usage.output,
      cacheRead: acc.cacheRead + t.usage.cacheRead,
      cacheWrite: acc.cacheWrite + t.usage.cacheWrite,
    }),
    { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  );

  return {
    text: lastResult!.text,
    stopReason: lastResult!.stopReason,
    servedModel: lastResult!.servedModel,
    fallbackUsed: turns.some((t) => t.fallbackUsed),
    usage: totalUsage,
    refusal: lastResult!.refusal,
    turns,
    readPaths,
    seenPaths,
  };
}

import type Anthropic from '@anthropic-ai/sdk';
import { toApiRequest } from '../shared/claude/apiRequest.ts';
import type { AttemptUsage, GenerateParams, GenerationResult, Refusal, StopReason, TokenUsage } from '../shared/claude/types.ts';

export type FinalMessage = Anthropic.Beta.BetaMessage;

const KNOWN_STOP_REASONS: readonly StopReason[] = ['end_turn', 'max_tokens', 'stop_sequence', 'tool_use', 'refusal', 'pause_turn'];

function stopReasonOf(message: FinalMessage): StopReason {
  const reason = message.stop_reason as StopReason | null;
  return reason && KNOWN_STOP_REASONS.includes(reason) ? reason : 'other';
}

function textOf(message: FinalMessage): string {
  return message.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('');
}

type UsageCounts = Pick<FinalMessage['usage'], 'input_tokens' | 'output_tokens' | 'cache_read_input_tokens' | 'cache_creation_input_tokens'>;

function usageOf(u: UsageCounts): TokenUsage {
  return {
    input: u.input_tokens,
    output: u.output_tokens,
    cacheRead: u.cache_read_input_tokens ?? 0,
    cacheWrite: u.cache_creation_input_tokens ?? 0,
  };
}

function fallbackUsedOf(message: FinalMessage): boolean {
  return (message.usage.iterations ?? []).some((entry) => entry.type === 'fallback_message');
}

const CATEGORIES_BILLED_BEFORE_OUTPUT: ReadonlySet<string> = new Set(['bio', 'frontier_llm', 'reasoning_extraction']);

function billedDeclinesOf(message: FinalMessage, requestedModel: string): AttemptUsage[] {
  if (!fallbackUsedOf(message)) return [];
  const handovers = message.content.filter((block) => block.type === 'fallback');
  return (message.usage.iterations ?? [])
    .filter((entry) => entry.type === 'message')
    .flatMap((entry, hop) => {
      const category = handovers[hop]?.trigger.category ?? null;
      const billed = entry.output_tokens > 0 || (category !== null && CATEGORIES_BILLED_BEFORE_OUTPUT.has(category));
      return billed ? [{ model: entry.model ?? handovers[hop]?.from.model ?? requestedModel, usage: usageOf(entry) }] : [];
    });
}

function refusalOf(message: FinalMessage): Refusal | null {
  if (message.stop_reason !== 'refusal') return null;
  const details = (message as { stop_details?: { category?: string | null; explanation?: string | null } | null }).stop_details;
  return { category: details?.category ?? null, explanation: details?.explanation ?? null };
}

export function toGenerationResult(message: FinalMessage, requestedModel: string): GenerationResult {
  const billedDeclines = billedDeclinesOf(message, requestedModel);
  return {
    text: textOf(message),
    stopReason: stopReasonOf(message),
    servedModel: message.model,
    fallbackUsed: fallbackUsedOf(message),
    usage: usageOf(message.usage),
    refusal: refusalOf(message),
    ...(billedDeclines.length > 0 ? { billedDeclines } : {}),
  };
}

export async function generate(client: Anthropic, { request, settings, signal, onText }: GenerateParams): Promise<GenerationResult> {
  const stream = client.beta.messages.stream(toApiRequest(request, settings), { signal });
  stream.on('text', onText);
  return toGenerationResult(await stream.finalMessage(), settings.model);
}

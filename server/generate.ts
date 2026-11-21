import type Anthropic from '@anthropic-ai/sdk';
import { toApiRequest } from '../shared/claude/apiRequest.ts';
import type { GenerateParams, GenerationResult, Refusal, StopReason, TokenUsage } from '../shared/claude/types.ts';

export type FinalMessage = Anthropic.Beta.BetaMessage;

const KNOWN_STOP_REASONS: readonly StopReason[] = ['end_turn', 'max_tokens', 'stop_sequence', 'refusal', 'pause_turn'];

function stopReasonOf(message: FinalMessage): StopReason {
  const reason = message.stop_reason as StopReason | null;
  return reason && KNOWN_STOP_REASONS.includes(reason) ? reason : 'other';
}

function textOf(message: FinalMessage): string {
  return message.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('');
}

function usageOf(message: FinalMessage): TokenUsage {
  const u = message.usage;
  return {
    input: u.input_tokens,
    output: u.output_tokens,
    cacheRead: u.cache_read_input_tokens ?? 0,
    cacheWrite: u.cache_creation_input_tokens ?? 0,
  };
}

function fallbackUsedOf(message: FinalMessage): boolean {
  const iterations = (message.usage as { iterations?: ReadonlyArray<{ type?: string }> | null }).iterations ?? [];
  return iterations.some((entry) => entry.type === 'fallback_message');
}

function refusalOf(message: FinalMessage): Refusal | null {
  if (message.stop_reason !== 'refusal') return null;
  const details = (message as { stop_details?: { category?: string | null; explanation?: string | null } | null }).stop_details;
  return { category: details?.category ?? null, explanation: details?.explanation ?? null };
}

export function toGenerationResult(message: FinalMessage): GenerationResult {
  return {
    text: textOf(message),
    stopReason: stopReasonOf(message),
    servedModel: message.model,
    fallbackUsed: fallbackUsedOf(message),
    usage: usageOf(message),
    refusal: refusalOf(message),
  };
}

export async function generate(client: Anthropic, { request, settings, signal, onText }: GenerateParams): Promise<GenerationResult> {
  const stream = client.beta.messages.stream(toApiRequest(request, settings), { signal });
  stream.on('text', onText);
  return toGenerationResult(await stream.finalMessage());
}

import type { ModelRequest } from '../../src/okf/request.ts';
import { findModel, MAX_OUTPUT_TOKENS, type GenerationSettings } from './models.ts';
import { AGENT_TOOLS, TOC_TOOLS } from './tools.ts';
import type { AgentMode, ApiRequestPreview } from './types.ts';

export const SERVER_FALLBACK_BETA = 'server-side-fallback-2026-07-01';

export function toApiRequest(request: ModelRequest, settings: GenerationSettings): ApiRequestPreview {
  const fallback = findModel(settings.model).serverFallback;
  return {
    model: settings.model,
    max_tokens: MAX_OUTPUT_TOKENS,
    output_config: { effort: settings.effort },
    ...(fallback ? { betas: [SERVER_FALLBACK_BETA], fallbacks: 'default' as const } : {}),
    system: [{ type: 'text', text: request.system, cache_control: { type: 'ephemeral' } }],
    messages: request.messages,
  };
}

export function toAgentApiRequest(
  request: ModelRequest,
  settings: GenerationSettings,
  mode: AgentMode,
): ApiRequestPreview {
  const fallback = findModel(settings.model).serverFallback;
  const common = {
    model: settings.model,
    max_tokens: MAX_OUTPUT_TOKENS,
    output_config: { effort: settings.effort },
    ...(fallback ? { betas: [SERVER_FALLBACK_BETA], fallbacks: 'default' as const } : {}),
    tool_choice: { type: 'auto' as const },
    system: [{ type: 'text' as const, text: request.system, cache_control: { type: 'ephemeral' as const } }],
    messages: request.messages,
  };
  if (mode === 'toc') return { ...common, tools: [...TOC_TOOLS] };
  return { ...common, tools: [...AGENT_TOOLS], cache_control: { type: 'ephemeral' } };
}

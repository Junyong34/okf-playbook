import type { ModelRequest } from '../../src/okf/request.ts';
import { findModel, MAX_OUTPUT_TOKENS, type GenerationSettings } from './models.ts';
import type { ApiRequestPreview } from './types.ts';

export const SERVER_FALLBACK_BETA = 'server-side-fallback-2026-07-01';

export function toApiRequest(request: ModelRequest, settings: GenerationSettings): ApiRequestPreview {
  const fallback = findModel(settings.model).serverFallback;
  return {
    model: settings.model,
    max_tokens: MAX_OUTPUT_TOKENS,
    output_config: { effort: settings.effort },
    ...(fallback ? { betas: [SERVER_FALLBACK_BETA], fallbacks: 'default' as const } : {}),
    system: request.system,
    messages: request.messages,
  };
}

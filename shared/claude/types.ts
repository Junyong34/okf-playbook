import type { ModelRequest } from '../../src/okf/request.ts';
import type { Effort, GenerationSettings } from './models.ts';

export type GenerateParams = {
  request: ModelRequest;
  settings: GenerationSettings;
  signal: AbortSignal;
  onText: (delta: string) => void;
};

export type Generate = (params: GenerateParams) => Promise<GenerationResult>;

export type TokenUsage = {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
};

export type StopReason = 'end_turn' | 'max_tokens' | 'stop_sequence' | 'refusal' | 'pause_turn' | 'other';

export type Refusal = { category: string | null; explanation: string | null };

export type GenerationResult = {
  text: string;
  stopReason: StopReason;
  servedModel: string;
  fallbackUsed: boolean;
  usage: TokenUsage;
  refusal: Refusal | null;
};

export type ApiRequestPreview = {
  model: string;
  max_tokens: number;
  output_config: { effort: Effort };
  betas?: string[];
  fallbacks?: 'default';
  system: string;
  messages: ModelRequest['messages'];
};

export type GenerateInput = Pick<GenerateParams, 'request' | 'settings'>;

export type GenerationEvent =
  | { type: 'text'; delta: string }
  | { type: 'result'; result: GenerationResult }
  | { type: 'error'; error: GenerationError };

export type GenerationErrorKind =
  | 'missing-key'
  | 'auth'
  | 'permission'
  | 'rate-limit'
  | 'overloaded'
  | 'bad-request'
  | 'network'
  | 'api'
  | 'unknown';

export type GenerationError = {
  kind: GenerationErrorKind;
  title: string;
  message: string;
  status?: number;
  retryable: boolean;
};

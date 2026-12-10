import type { CacheControl, ModelRequest, TextBlock } from '../../src/okf/request.ts';
import type { Effort, GenerationSettings } from './models.ts';
import type { BetaToolDefinition } from './tools.ts';

export type AgentMode = 'toc' | 'agent';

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

export type StopReason = 'end_turn' | 'max_tokens' | 'stop_sequence' | 'tool_use' | 'refusal' | 'pause_turn' | 'other';

export type AttemptUsage = { model: string; usage: TokenUsage };

export type Refusal = { category: string | null; explanation: string | null };

export type TurnUsageRecord = {
  turn: number;
  usage: TokenUsage;
  servedModel: string;
  fallbackUsed: boolean;
  stopReason: StopReason;
  billedDeclines?: AttemptUsage[];
};

export type GenerationResult = {
  text: string;
  stopReason: StopReason;
  servedModel: string;
  fallbackUsed: boolean;
  usage: TokenUsage;
  refusal: Refusal | null;
  billedDeclines?: AttemptUsage[];
  turns?: TurnUsageRecord[];
  readPaths?: string[];
  seenPaths?: string[];
};

export type ApiRequestPreview = {
  model: string;
  max_tokens: number;
  output_config: { effort: Effort };
  betas?: string[];
  fallbacks?: 'default';
  cache_control?: CacheControl;
  tools?: BetaToolDefinition[];
  tool_choice?: { type: 'auto' };
  system: string | TextBlock[];
  messages: ModelRequest['messages'];
};

export type GenerateInput = Pick<GenerateParams, 'request' | 'settings'>;

export type AgentStreamEvent =
  | { type: 'turn_start'; turn: number }
  | { type: 'text'; delta: string }
  | { type: 'tool_use'; turn: number; id: string; name: string; input: unknown }
  | {
      type: 'tool_result';
      turn: number;
      toolUseId: string;
      name: string;
      output: string;
      isError: boolean;
      readPaths?: string[];
      seenPaths?: string[];
    }
  | ({ type: 'turn_end' } & TurnUsageRecord);

export type AgentEvent =
  | AgentStreamEvent
  | { type: 'result'; result: GenerationResult }
  | { type: 'error'; error: GenerationError };

export type ExploreParams = {
  bundleId: string;
  mode: AgentMode;
  request: ModelRequest;
  settings: GenerationSettings;
  signal: AbortSignal;
  onEvent: (event: AgentStreamEvent) => void;
};

export type Explore = (params: ExploreParams) => Promise<GenerationResult>;
export type AgentInput = Pick<ExploreParams, 'bundleId' | 'mode' | 'request' | 'settings'>;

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
  | 'no-answer'
  | 'unknown';

export type GenerationError = {
  kind: GenerationErrorKind;
  title: string;
  message: string;
  status?: number;
  retryable: boolean;
};

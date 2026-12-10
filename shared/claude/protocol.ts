import type { TextBlock } from '../../src/okf/request.ts';
import { EFFORTS, MODEL_OPTIONS } from './models.ts';
import type {
  AgentEvent,
  AgentInput,
  AgentStreamEvent,
  GenerateInput,
  GenerationError,
  GenerationEvent,
  GenerationResult,
} from './types.ts';

export const NDJSON = 'application/x-ndjson';

export class GenerationFailure extends Error {
  readonly detail: GenerationError;

  constructor(detail: GenerationError) {
    super(detail.message);
    this.detail = detail;
  }
}

export function encodeEvent(event: GenerationEvent): string {
  return JSON.stringify(event) + '\n';
}

export function encodeAgentEvent(event: AgentEvent): string {
  return JSON.stringify(event) + '\n';
}

const AGENT_STREAM_EVENT_TYPES: ReadonlySet<string> = new Set([
  'turn_start',
  'text',
  'tool_use',
  'tool_result',
  'turn_end',
]);

async function readNdjson<E extends { type: string }>(
  chunks: AsyncIterable<string>,
  onLine: (event: E) => GenerationResult | undefined,
): Promise<GenerationResult> {
  let pending = '';
  for await (const chunk of chunks) {
    pending += chunk;
    let lineEnd = pending.indexOf('\n');
    while (lineEnd !== -1) {
      const line = pending.slice(0, lineEnd);
      pending = pending.slice(lineEnd + 1);
      lineEnd = pending.indexOf('\n');
      if (line.trim() === '') continue;
      const result = onLine(JSON.parse(line) as E);
      if (result !== undefined) return result;
    }
  }
  throw new Error('최종 결과를 받기 전에 응답이 종료되었습니다.');
}

export function readGeneration(
  chunks: AsyncIterable<string>,
  onText: (delta: string) => void,
): Promise<GenerationResult> {
  return readNdjson<GenerationEvent>(chunks, (event) => {
    if (event.type === 'result') return event.result;
    if (event.type === 'error') throw new GenerationFailure(event.error);
    if (event.type === 'text') onText(event.delta);
    return undefined;
  });
}

export function readExploration(
  chunks: AsyncIterable<string>,
  onEvent: (event: AgentStreamEvent) => void,
): Promise<GenerationResult> {
  return readNdjson<AgentEvent>(chunks, (event) => {
    if (event.type === 'result') return event.result;
    if (event.type === 'error') throw new GenerationFailure(event.error);
    if (AGENT_STREAM_EVENT_TYPES.has(event.type)) onEvent(event);
    return undefined;
  });
}

export function isTextBlock(value: unknown): value is TextBlock {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const block = value as { type?: unknown; text?: unknown; cache_control?: unknown };
  if (block.type !== 'text' || typeof block.text !== 'string') return false;
  if (block.cache_control === undefined) return true;
  if (typeof block.cache_control !== 'object' || block.cache_control === null || Array.isArray(block.cache_control)) return false;
  const keys = Object.keys(block.cache_control);
  return keys.length === 1 && (block.cache_control as { type?: unknown }).type === 'ephemeral';
}

export function isGenerateInput(body: unknown): body is GenerateInput {
  const { request, settings } = (body ?? {}) as Partial<GenerateInput>;
  const message = Array.isArray(request?.messages) && request.messages.length === 1 ? request.messages[0] : undefined;
  const content = message?.content;
  const validContent =
    typeof content === 'string' ||
    (Array.isArray(content) && content.length > 0 && content.every(isTextBlock));
  return typeof request?.system === 'string'
    && message?.role === 'user'
    && validContent
    && MODEL_OPTIONS.some(({ id }) => id === settings?.model)
    && EFFORTS.some((effort) => effort === settings?.effort);
}

export function isAgentInput(body: unknown): body is AgentInput {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return false;
  const { bundleId, mode, request, settings } = body as Partial<AgentInput>;
  return typeof bundleId === 'string'
    && bundleId.length > 0
    && (mode === 'toc' || mode === 'agent')
    && isGenerateInput({ request, settings });
}

export const MISSING_KEY_MESSAGE = '저장소 루트 .env에 ANTHROPIC_API_KEY를 넣고 API 서버를 다시 시작하세요.';

export const MISSING_KEY_ERROR: GenerationError = {
  kind: 'missing-key',
  title: 'API 키가 없습니다',
  message: MISSING_KEY_MESSAGE,
  retryable: false,
};

export function badRequestError(status: 400 | 413): GenerationError {
  return {
    kind: 'bad-request',
    title: '요청을 처리할 수 없습니다',
    message: status === 413 ? '모델 요청이 4MB를 넘습니다.' : '모델 요청 형식이나 생성 설정을 확인하세요.',
    status,
    retryable: false,
  };
}

export function noAnswerErrorOf(result: GenerationResult): GenerationError | null {
  if (result.refusal) return null;
  if (result.stopReason === 'tool_use') {
    return {
      kind: 'no-answer',
      title: '답변을 끝내지 못했습니다',
      message: '도구 사용 한도에 닿은 뒤에도 모델이 답변 대신 도구를 호출했습니다.',
      retryable: true,
    };
  }
  if (result.text.trim() === '') {
    return {
      kind: 'no-answer',
      title: '답변이 비어 있습니다',
      message: result.stopReason === 'max_tokens' ? '답변을 쓰기 전에 출력 상한에 닿았습니다.' : '모델이 답변 글 없이 응답을 끝냈습니다.',
      retryable: true,
    };
  }
  return null;
}

export function toClientError(error: unknown): GenerationError {
  if (error instanceof GenerationFailure) return error.detail;
  return {
    kind: 'network',
    title: '응답을 받을 수 없습니다',
    message: '로컬 API 서버가 실행 중인지 확인하고 다시 시도하세요.',
    retryable: true,
  };
}

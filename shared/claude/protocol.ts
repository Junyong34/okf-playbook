import { EFFORTS, MODEL_OPTIONS } from './models.ts';
import type { GenerateInput, GenerationError, GenerationEvent, GenerationResult } from './types.ts';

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

export async function readGeneration(
  chunks: AsyncIterable<string>,
  onText: (delta: string) => void,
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
      const event = JSON.parse(line) as GenerationEvent;
      if (event.type === 'result') return event.result;
      if (event.type === 'error') throw new GenerationFailure(event.error);
      onText(event.delta);
    }
  }
  throw new Error('최종 결과를 받기 전에 응답이 종료되었습니다.');
}

export function isGenerateInput(body: unknown): body is GenerateInput {
  const { request, settings } = (body ?? {}) as Partial<GenerateInput>;
  return typeof request?.system === 'string'
    && Array.isArray(request.messages)
    && request.messages.length === 1
    && request.messages[0]?.role === 'user'
    && typeof request.messages[0]?.content === 'string'
    && MODEL_OPTIONS.some(({ id }) => id === settings?.model)
    && EFFORTS.some((effort) => effort === settings?.effort);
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
    message: status === 413 ? '모델 요청이 1MB를 넘습니다.' : '모델 요청 형식이나 생성 설정을 확인하세요.',
    status,
    retryable: false,
  };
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

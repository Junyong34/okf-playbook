import { NDJSON, readExploration } from '@claude/protocol.ts';
import type { ExploreParams, GenerationResult } from '@claude/types.ts';

export async function explore({ bundleId, mode, request, settings, signal, onEvent }: ExploreParams): Promise<GenerationResult> {
  const response = await fetch('/api/agent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bundleId, mode, request, settings }),
    signal,
  });
  if (!response.body || !response.headers.get('content-type')?.startsWith(NDJSON)) {
    throw new Error('API 서버의 응답 형식이 올바르지 않습니다.');
  }
  return readExploration(chunksOf(response.body.pipeThrough(new TextDecoderStream())), onEvent);
}

async function* chunksOf(stream: ReadableStream<string>): AsyncGenerator<string> {
  const reader = stream.getReader();
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return;
      yield value;
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

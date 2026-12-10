import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { toApiRequest } from '../shared/claude/apiRequest.ts';
import {
  badRequestError,
  encodeEvent,
  GenerationFailure,
  isGenerateInput,
  isTextBlock,
  MISSING_KEY_ERROR,
  readGeneration,
  toClientError,
} from '../shared/claude/protocol.ts';
import type { GenerationEvent, GenerationResult } from '../shared/claude/types.ts';

const result: GenerationResult = {
  text: '가능합니다. [policies/returns.md]',
  stopReason: 'end_turn',
  servedModel: 'claude-opus-5-5',
  fallbackUsed: false,
  usage: { input: 10, output: 5, cacheRead: 0, cacheWrite: 0 },
  refusal: null,
};

async function* chunks(...parts: string[]): AsyncGenerator<string> {
  for (const part of parts) yield part;
}

function split(events: GenerationEvent[], size: number): string[] {
  const wire = events.map(encodeEvent).join('');
  const parts: string[] = [];
  for (let i = 0; i < wire.length; i += size) parts.push(wire.slice(i, i + size));
  return parts;
}

describe('readGeneration', () => {
  const events: GenerationEvent[] = [
    { type: 'text', delta: '가능' },
    { type: 'text', delta: '합니다.' },
    { type: 'result', result },
  ];

  for (const size of [1, 3, 7, 1000]) {
    test(`인코딩 → 디코딩 왕복 (청크 ${size}글자)`, async () => {
      const deltas: string[] = [];
      const got = await readGeneration(chunks(...split(events, size)), (d) => deltas.push(d));
      assert.deepEqual(got, result);
      assert.deepEqual(deltas, ['가능', '합니다.']);
    });
  }

  test('error 이벤트면 GenerationFailure에 서버가 준 오류를 담는다', async () => {
    const wire = split([{ type: 'text', delta: '가' }, { type: 'error', error: MISSING_KEY_ERROR }], 5);
    await assert.rejects(readGeneration(chunks(...wire), () => {}), (error) => {
      assert.ok(error instanceof GenerationFailure);
      assert.deepEqual(error.detail, MISSING_KEY_ERROR);
      return true;
    });
  });

  test('result 없이 끝나면 실패한다', async () => {
    await assert.rejects(readGeneration(chunks(encodeEvent({ type: 'text', delta: '가' })), () => {}), /최종 결과/);
  });

  test('마지막 줄이 줄바꿈 없이 끝나면 결과로 치지 않는다', async () => {
    const wire = encodeEvent({ type: 'result', result }).trimEnd();
    await assert.rejects(readGeneration(chunks(wire), () => {}), /최종 결과/);
  });

  test('빈 줄은 건너뛴다', async () => {
    const got = await readGeneration(chunks('\n', encodeEvent({ type: 'result', result })), () => {});
    assert.deepEqual(got, result);
  });

  test('result 뒤의 내용은 읽지 않는다', async () => {
    let pulled = 0;
    async function* counted() {
      pulled++;
      yield encodeEvent({ type: 'result', result });
      pulled++;
      yield encodeEvent({ type: 'text', delta: '늦은 조각' });
    }
    await readGeneration(counted(), () => assert.fail('result 뒤 text를 전달함'));
    assert.equal(pulled, 1);
  });

  test('알 수 없는 이벤트는 onText를 부르지 않고 건너뛴다', async () => {
    const deltas: string[] = [];
    const wire = [
      JSON.stringify({ type: 'turn_start', turn: 1 }) + '\n',
      encodeEvent({ type: 'text', delta: '답' }),
      JSON.stringify({ type: 'unknown_event', delta: '무시' }) + '\n',
      encodeEvent({ type: 'result', result }),
    ];
    const got = await readGeneration(chunks(...wire), (d) => deltas.push(d));
    assert.deepEqual(got, result);
    assert.deepEqual(deltas, ['답']);
  });
});

describe('isTextBlock', () => {
  test('유효한 text 블록과 cache_control을 허용한다', () => {
    assert.equal(isTextBlock({ type: 'text', text: 'abc' }), true);
    assert.equal(isTextBlock({ type: 'text', text: 'abc', cache_control: { type: 'ephemeral' } }), true);
  });

  test('잘못된 블록이나 cache_control은 거부한다', () => {
    assert.equal(isTextBlock(null), false);
    assert.equal(isTextBlock('text'), false);
    assert.equal(isTextBlock({ type: 'image', text: 'abc' }), false);
    assert.equal(isTextBlock({ type: 'text', text: 123 }), false);
    assert.equal(isTextBlock({ type: 'text', text: 'abc', cache_control: null }), false);
    assert.equal(isTextBlock({ type: 'text', text: 'abc', cache_control: { type: 'persistent' } }), false);
    assert.equal(isTextBlock({ type: 'text', text: 'abc', cache_control: { type: 'ephemeral', ttl: '1h' } }), false);
  });
});

describe('isGenerateInput', () => {
  const valid = {
    request: { system: '지시문', messages: [{ role: 'user', content: '질문' }] },
    settings: { model: 'claude-opus-5-5', effort: 'low' },
  };

  test('올바른 요청 (문자열 content)', () => assert.equal(isGenerateInput(valid), true));
  test('올바른 요청 (TextBlock 배열 content)', () => {
    const blocks = [
      { type: 'text', text: '문서', cache_control: { type: 'ephemeral' } },
      { type: 'text', text: '질문' },
    ];
    assert.equal(isGenerateInput({ ...valid, request: { ...valid.request, messages: [{ role: 'user', content: blocks }] } }), true);
  });
  test('빈 TextBlock 배열은 거부', () => {
    assert.equal(isGenerateInput({ ...valid, request: { ...valid.request, messages: [{ role: 'user', content: [] }] } }), false);
  });
  test('잘못된 TextBlock이 섞인 배열은 거부', () => {
    const blocks = [{ type: 'text', text: '문서' }, { type: 'text', text: '질문', cache_control: { type: 'bad' } }];
    assert.equal(isGenerateInput({ ...valid, request: { ...valid.request, messages: [{ role: 'user', content: blocks }] } }), false);
  });
  test('본문이 없으면 거부', () => assert.equal(isGenerateInput(undefined), false));
  test('메시지가 둘이면 거부', () => {
    const messages = [...valid.request.messages, { role: 'user', content: '또' }];
    assert.equal(isGenerateInput({ ...valid, request: { ...valid.request, messages } }), false);
  });
  test('assistant 메시지는 거부', () => {
    const messages = [{ role: 'assistant', content: '답' }];
    assert.equal(isGenerateInput({ ...valid, request: { ...valid.request, messages } }), false);
  });
  test('모르는 모델은 거부', () => {
    assert.equal(isGenerateInput({ ...valid, settings: { model: 'gpt', effort: 'low' } }), false);
  });
  test('모르는 effort는 거부', () => {
    assert.equal(isGenerateInput({ ...valid, settings: { model: 'claude-opus-5-5', effort: 'max' } }), false);
  });
});

describe('badRequestError', () => {
  test('413 오류 메시지에 4MB 한도를 안내한다', () => {
    const err = badRequestError(413);
    assert.equal(err.status, 413);
    assert.match(err.message, /4MB/);
  });
});

describe('toApiRequest', () => {
  test('system을 ephemeral cache_control이 붙은 블록 배열로 만들고 user content는 그대로 유지한다', () => {
    const blocks = [
      { type: 'text' as const, text: '<documents>...</documents>', cache_control: { type: 'ephemeral' as const } },
      { type: 'text' as const, text: '<question>질문</question>' },
    ];
    const api = toApiRequest({ system: '지시문', messages: [{ role: 'user', content: blocks }] }, { model: 'claude-haiku-5-5', effort: 'medium' });
    assert.deepEqual(api.system, [{ type: 'text', text: '지시문', cache_control: { type: 'ephemeral' } }]);
    assert.deepEqual(api.messages, [{ role: 'user', content: blocks }]);
    assert.equal(api.fallbacks, undefined);
    assert.equal(api.betas, undefined);
  });

  test('serverFallback이 있는 모델은 betas와 fallbacks를 붙인다', () => {
    const api = toApiRequest({ system: '지시문', messages: [{ role: 'user', content: '질문' }] }, { model: 'claude-opus-5-5', effort: 'low' });
    assert.equal(api.fallbacks, 'default');
    assert.ok(api.betas && api.betas.length > 0);
    assert.deepEqual(api.system, [{ type: 'text', text: '지시문', cache_control: { type: 'ephemeral' } }]);
  });
});

describe('toClientError', () => {
  test('서버가 알려 준 실패는 그대로', () => {
    assert.deepEqual(toClientError(new GenerationFailure(MISSING_KEY_ERROR)), MISSING_KEY_ERROR);
  });
  test('그 밖의 오류는 network', () => {
    assert.equal(toClientError(new TypeError('fetch failed')).kind, 'network');
  });
});

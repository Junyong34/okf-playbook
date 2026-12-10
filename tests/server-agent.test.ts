import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { explore, FINAL_TURN_INSTRUCTION, MAX_TOOL_TURNS, type AgentMessagesClient } from '../server/agent.ts';
import { createApp, type ExploreRunner } from '../server/app.ts';
import { isValidBundleId, loadAllowedBundle } from '../server/bundles.ts';
import type { FinalMessage } from '../server/generate.ts';
import type { Bundle } from '../src/okf/types.ts';
import { GenerationFailure, NDJSON, readExploration } from '../shared/claude/protocol.ts';
import type { AgentStreamEvent, ExploreParams, GenerationResult } from '../shared/claude/types.ts';

const testBundle: Bundle = new Map([
  ['index.md', '---\nokf_version: "0.3"\ntitle: 테스트\n---\n\n# 목차\n'],
  ['policies/returns.md', '---\ntype: Policy\ntitle: 반품 정책\n---\n\n# 반품\n\n7일 이내.\n'],
  ['processes/refunds.md', '---\ntype: Process\ntitle: 환불 절차\n---\n\n# 환불\n\n3~5일.\n'],
]);

function mockMessage(patch: Partial<{
  model: string;
  stop_reason: string;
  content: unknown[];
  usage: Record<string, unknown>;
  stop_details: Record<string, unknown>;
}>): FinalMessage {
  return {
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: 'claude-opus-5-5',
    stop_reason: 'end_turn',
    stop_sequence: null,
    content: [{ type: 'text', text: '답변입니다.' }],
    usage: {
      input_tokens: 100,
      output_tokens: 20,
      cache_read_input_tokens: 0,
      cache_creation_input_tokens: 0,
    },
    ...patch,
  } as unknown as FinalMessage;
}

function makeMockClient(
  responder: (params: Record<string, unknown>, callIndex: number) => {
    deltas?: string[];
    message?: FinalMessage;
    error?: Error;
    onCall?: () => void;
  },
) {
  const capturedParams: Array<Record<string, unknown>> = [];
  let callIndex = 0;
  const client: AgentMessagesClient = {
    beta: {
      messages: {
        stream: (params) => {
          const idx = callIndex++;
          capturedParams.push(structuredClone(params) as unknown as Record<string, unknown>);
          const plan = responder(params as unknown as Record<string, unknown>, idx);
          plan.onCall?.();
          const listeners: Array<(delta: string) => void> = [];
          return {
            on: (event, listener) => {
              if (event === 'text') listeners.push(listener);
            },
            finalMessage: async () => {
              for (const d of plan.deltas ?? []) {
                for (const l of listeners) l(d);
              }
              if (plan.error) throw plan.error;
              return plan.message!;
            },
          };
        },
      },
    },
  };
  return { client, capturedParams };
}

const baseParams = (
  mode: 'toc' | 'agent' = 'agent',
  signal = new AbortController().signal,
  onEvent: (e: AgentStreamEvent) => void = () => {},
): ExploreParams => ({
  bundleId: 'knowledge',
  mode,
  request: { system: '지시문', messages: [{ role: 'user', content: '반품과 환불?' }] },
  settings: { model: 'claude-opus-5-5', effort: 'low' },
  signal,
  onEvent,
});

describe('explore (server/agent.ts)', () => {
  test('병렬 tool_use를 한 user 메시지로 묶고 thinking·text 블록을 원형 보존하며 tool_choice는 auto다', async () => {
    const events: AgentStreamEvent[] = [];
    const { client, capturedParams } = makeMockClient((_params, idx) => {
      if (idx === 0) {
        return {
          deltas: ['찾아보겠습니다.'],
          message: mockMessage({
            model: 'claude-opus-5-5',
            stop_reason: 'tool_use',
            content: [
              { type: 'thinking', thinking: '먼저 두 문서를 읽자', signature: 'sig_1' },
              { type: 'redacted_thinking', data: 'enc_1' },
              { type: 'text', text: '찾아보겠습니다.' },
              { type: 'tool_use', id: 'tu_1', name: 'read', input: { path: 'index.md' } },
              { type: 'tool_use', id: 'tu_2', name: 'read', input: { path: 'policies/returns.md' } },
              { type: 'tool_use', id: 'tu_3', name: 'scan', input: { type: null, tag: null, grep: null, status: null, limit: null, offset: null } },
            ],
            usage: { input_tokens: 100, output_tokens: 30, cache_read_input_tokens: 10, cache_creation_input_tokens: 40 },
          }),
        };
      }
      return {
        deltas: ['7일 이내 가능합니다. [policies/returns.md]'],
        message: mockMessage({
          model: 'claude-sonnet-5-5',
          stop_reason: 'end_turn',
          content: [{ type: 'text', text: '7일 이내 가능합니다. [policies/returns.md]' }],
          usage: {
            input_tokens: 50,
            output_tokens: 25,
            cache_read_input_tokens: 80,
            cache_creation_input_tokens: 0,
            iterations: [{ type: 'fallback_message' }],
          },
        }),
      };
    });

    const got = await explore(client, testBundle, baseParams('agent', undefined, (e) => events.push(e)));
    assert.equal(capturedParams.length, 2);
    assert.deepEqual(capturedParams[0].tool_choice, { type: 'auto' });
    assert.deepEqual(capturedParams[1].tool_choice, { type: 'auto' });

    const secondMsgs = capturedParams[1].messages as Array<{ role: string; content: unknown[] }>;
    assert.equal(secondMsgs.length, 3);
    assert.equal(secondMsgs[1].role, 'assistant');
    assert.equal(secondMsgs[1].content.length, 6);
    assert.equal((secondMsgs[1].content[0] as { type: string }).type, 'thinking');
    assert.equal((secondMsgs[1].content[1] as { type: string }).type, 'redacted_thinking');

    assert.equal(secondMsgs[2].role, 'user');
    assert.equal(secondMsgs[2].content.length, 3);
    assert.deepEqual(
      secondMsgs[2].content.map((b) => (b as { type: string; tool_use_id: string }).tool_use_id),
      ['tu_1', 'tu_2', 'tu_3'],
    );

    assert.equal(got.text, '7일 이내 가능합니다. [policies/returns.md]');
    assert.equal(got.servedModel, 'claude-sonnet-5-5');
    assert.equal(got.fallbackUsed, true);
    assert.deepEqual(got.usage, { input: 150, output: 55, cacheRead: 90, cacheWrite: 40 });
    assert.deepEqual(got.readPaths, ['policies/returns.md']);
    assert.deepEqual(got.seenPaths, ['policies/returns.md', 'processes/refunds.md']);
    assert.equal(got.turns?.length, 2);
    assert.equal(got.turns?.[0].servedModel, 'claude-opus-5-5');
    assert.equal(got.turns?.[0].fallbackUsed, false);
    assert.equal(got.turns?.[1].servedModel, 'claude-sonnet-5-5');
    assert.equal(got.turns?.[1].fallbackUsed, true);
    assert.ok(events.some((e) => e.type === 'tool_result' && e.toolUseId === 'tu_1' && !e.isError));
  });

  test('실패한 도구는 is_error: true로 돌려주고 루프를 이어 간다', async () => {
    const { client, capturedParams } = makeMockClient((_params, idx) => {
      if (idx === 0) {
        return {
          message: mockMessage({
            stop_reason: 'tool_use',
            content: [{ type: 'tool_use', id: 'tu_bad', name: 'read', input: { path: 'missing.md' } }],
          }),
        };
      }
      return {
        message: mockMessage({
          stop_reason: 'end_turn',
          content: [{ type: 'text', text: '확인할 수 없습니다.' }],
        }),
      };
    });

    const got = await explore(client, testBundle, baseParams('agent'));
    const secondMsgs = capturedParams[1].messages as Array<{ role: string; content: Array<{ type: string; is_error?: boolean }> }>;
    assert.equal(secondMsgs[2].content[0].is_error, true);
    assert.equal(got.text, '확인할 수 없습니다.');
    assert.deepEqual(got.readPaths, []);
  });

  test('stop_reason이 max_tokens나 refusal이면 tool_use 블록이 있어도 도구를 실행하지 않는다', async () => {
    for (const reason of ['max_tokens', 'refusal'] as const) {
      const events: AgentStreamEvent[] = [];
      const { client } = makeMockClient(() => ({
        message: mockMessage({
          stop_reason: reason,
          content: [
            { type: 'text', text: '중단' },
            { type: 'tool_use', id: 'tu_skip', name: 'read', input: { path: 'policies/returns.md' } },
          ],
          ...(reason === 'refusal' ? { stop_details: { category: 'cyber', explanation: 'blocked' } } : {}),
        }),
      }));

      const got = await explore(client, testBundle, baseParams('agent', undefined, (e) => events.push(e)));
      assert.equal(got.stopReason, reason);
      assert.equal(events.some((e) => e.type === 'tool_use'), false);
      assert.deepEqual(got.readPaths, []);
      if (reason === 'refusal') assert.deepEqual(got.refusal, { category: 'cyber', explanation: 'blocked' });
    }
  });

  test('턴 상한에 도달하면 tools를 유지한 채 마무리 지시 블록을 붙인다', async () => {
    assert.equal(MAX_TOOL_TURNS.toc, 1);
    assert.equal(MAX_TOOL_TURNS.agent, 8);

    const { client, capturedParams } = makeMockClient((_params, idx) => {
      if (idx === 0) {
        return {
          message: mockMessage({
            stop_reason: 'tool_use',
            content: [{ type: 'tool_use', id: 'tu_1', name: 'read', input: { path: 'policies/returns.md' } }],
          }),
        };
      }
      return {
        message: mockMessage({
          stop_reason: 'end_turn',
          content: [{ type: 'text', text: '마무리 답변 [policies/returns.md]' }],
        }),
      };
    });

    const got = await explore(client, testBundle, baseParams('toc'));
    assert.equal(capturedParams.length, 2);
    assert.deepEqual(
      (capturedParams[1].tools as Array<{ name: string }>).map((t) => t.name),
      ['read'],
    );
    const msgs = capturedParams[1].messages as Array<{ role: string; content: Array<{ type: string; text?: string }> }>;
    assert.equal(msgs[2].content.length, 2);
    assert.equal(msgs[2].content[1].type, 'text');
    assert.equal(msgs[2].content[1].text, FINAL_TURN_INSTRUCTION);
    assert.equal(got.text, '마무리 답변 [policies/returns.md]');
  });

  test('마무리 턴에서도 도구를 부르면 실행하지 않고 stopReason tool_use로 끝낸다', async () => {
    const events: AgentStreamEvent[] = [];
    const { client, capturedParams } = makeMockClient((_params, idx) => ({
      message: mockMessage({
        stop_reason: 'tool_use',
        content: [{ type: 'tool_use', id: `tu_${idx}`, name: 'read', input: { path: 'policies/returns.md' } }],
      }),
    }));

    const got = await explore(client, testBundle, baseParams('toc', undefined, (e) => events.push(e)));
    assert.equal(capturedParams.length, 2);
    assert.equal(events.filter((e) => e.type === 'tool_use').length, 1);
    assert.equal(got.stopReason, 'tool_use');
    assert.equal(got.text, '');
  });

  test('중간에 abort되면 이미 완료된 턴의 turn_end 이벤트는 먼저 보낸다', async () => {
    const controller = new AbortController();
    const events: AgentStreamEvent[] = [];
    const { client } = makeMockClient((_params, idx) => {
      if (idx === 0) {
        return {
          onCall: () => {},
          message: mockMessage({
            stop_reason: 'tool_use',
            content: [{ type: 'tool_use', id: 'tu_1', name: 'read', input: { path: 'policies/returns.md' } }],
            usage: { input_tokens: 77, output_tokens: 11, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
          }),
        };
      }
      throw new Error('should not reach turn 2');
    });

    const params = baseParams('agent', controller.signal, (e) => {
      events.push(e);
      if (e.type === 'turn_end' && e.turn === 1) controller.abort();
    });

    await assert.rejects(explore(client, testBundle, params), /aborted/);
    const turnEnd = events.find((e) => e.type === 'turn_end');
    assert.ok(turnEnd && turnEnd.type === 'turn_end');
    assert.equal(turnEnd.usage.input, 77);
    assert.equal(events.some((e) => e.type === 'tool_use'), false);
  });
});

describe('server/bundles.ts · POST /api/agent', () => {
  let dir: string;
  let calls: Array<{ bundle: Bundle; params: ExploreParams }> = [];
  let behavior: ExploreRunner;
  let server: Server;
  let url: string;

  before(async () => {
    dir = await mkdtemp(join(tmpdir(), 'okf-agent-test-'));
    await mkdir(join(dir, 'valid_bundle'));
    await writeFile(join(dir, 'valid_bundle', 'index.md'), '---\nokf_version: "0.3"\ntitle: 유효\n---\n\n# 목차\n');
    await writeFile(join(dir, 'valid_bundle', 'a.md'), '---\ntype: Policy\ntitle: 정책 A\n---\n\n내용.\n');
    await mkdir(join(dir, 'no_version'));
    await writeFile(join(dir, 'no_version', 'index.md'), '---\ntitle: 버전없음\n---\n');

    server = await new Promise((resolve) => {
      const s = createApp({
        generate: null,
        explore: (bundle, params) => {
          calls.push({ bundle, params });
          return behavior(bundle, params);
        },
        bundlesDir: dir,
      }).listen(0, '127.0.0.1', () => resolve(s));
    });
    const { port } = server.address() as AddressInfo;
    url = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(() => resolve(undefined)));
    await rm(dir, { recursive: true, force: true });
  });

  const validBody = {
    bundleId: 'valid_bundle',
    mode: 'agent',
    request: { system: '지시문', messages: [{ role: 'user', content: '질문' }] },
    settings: { model: 'claude-haiku-5-5', effort: 'low' },
  };

  function postAgent(payload: unknown) {
    return fetch(`${url}/api/agent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: typeof payload === 'string' ? payload : JSON.stringify(payload),
    });
  }

  function readAgent(response: Response, onEvent: (e: AgentStreamEvent) => void = () => {}) {
    return readExploration(response.body!.pipeThrough(new TextDecoderStream()), onEvent);
  }

  test('isValidBundleId·loadAllowedBundle은 허용된 번들만 연다', async () => {
    assert.equal(isValidBundleId('knowledge'), true);
    assert.equal(isValidBundleId('../etc'), false);
    assert.equal(isValidBundleId('a/b'), false);
    assert.ok(await loadAllowedBundle(dir, 'valid_bundle'));
    assert.equal(await loadAllowedBundle(dir, 'no_version'), null);
    assert.equal(await loadAllowedBundle(dir, 'missing'), null);
    assert.equal(await loadAllowedBundle(dir, '../etc'), null);
  });

  test('유효하지 않은 bundleId나 요청 형식이면 400을 돌려준다', async () => {
    for (const bundleId of ['../etc', 'unknown', 'no_version']) {
      const res = await postAgent({ ...validBody, bundleId });
      assert.equal(res.status, 400);
      await assert.rejects(readAgent(res), (e) => e instanceof GenerationFailure && e.detail.status === 400);
    }

    const badBody = await postAgent({ ...validBody, mode: 'search' });
    assert.equal(badBody.status, 400);
    await assert.rejects(readAgent(badBody), (e) => e instanceof GenerationFailure && e.detail.status === 400);
  });

  test('explore가 null이면 503 missing-key를 돌려준다', async () => {
    const noKeyServer: Server = await new Promise((resolve) => {
      const s = createApp({ generate: null, explore: null, bundlesDir: dir }).listen(0, '127.0.0.1', () => resolve(s));
    });
    const { port } = noKeyServer.address() as AddressInfo;
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/agent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validBody),
      });
      assert.equal(res.status, 503);
      await assert.rejects(readAgent(res), (e) => e instanceof GenerationFailure && e.detail.kind === 'missing-key');
    } finally {
      await new Promise((resolve) => noKeyServer.close(() => resolve(undefined)));
    }
  });

  test('유효한 요청은 허용된 번들을 읽어 NDJSON으로 스트리밍하고 extra 필드를 걸러낸다', async () => {
    calls = [];
    const expected: GenerationResult = {
      text: '답변 [a.md]',
      stopReason: 'end_turn',
      servedModel: 'claude-haiku-5-5',
      fallbackUsed: false,
      usage: { input: 10, output: 5, cacheRead: 0, cacheWrite: 0 },
      refusal: null,
      turns: [{ turn: 1, usage: { input: 10, output: 5, cacheRead: 0, cacheWrite: 0 }, servedModel: 'claude-haiku-5-5', fallbackUsed: false, stopReason: 'end_turn' }],
      readPaths: ['a.md'],
      seenPaths: [],
    };
    behavior = async (bundle, params) => {
      assert.ok(bundle.has('a.md'));
      params.onEvent({ type: 'turn_start', turn: 1 });
      params.onEvent({ type: 'text', delta: '답변' });
      return expected;
    };

    const res = await postAgent({
      ...validBody,
      request: {
        system: '지시문',
        messages: [{ role: 'user', extra: true, content: [{ type: 'text', text: '질문', extraBlock: 1 }] }],
      },
    });
    assert.equal(res.status, 200);
    assert.ok(res.headers.get('content-type')?.startsWith(NDJSON));
    const events: AgentStreamEvent[] = [];
    const got = await readAgent(res, (e) => events.push(e));
    assert.deepEqual(got, expected);
    assert.deepEqual(events.map((e) => e.type), ['turn_start', 'text']);
    assert.deepEqual(calls[0].params.request, {
      system: '지시문',
      messages: [{ role: 'user', content: [{ type: 'text', text: '질문' }] }],
    });
  });

  test('4MB를 넘으면 413을 돌려준다', async () => {
    const big = { ...validBody, request: { ...validBody.request, system: 'x'.repeat(4_300_000) } };
    const res = await postAgent(big);
    assert.equal(res.status, 413);
    await assert.rejects(
      readAgent(res),
      (e) => e instanceof GenerationFailure && e.detail.status === 413 && /4MB/.test(e.detail.message),
    );
  });

  test('클라이언트가 끊으면 explore signal도 끊긴다', async () => {
    let aborted!: Promise<void>;
    behavior = (_bundle, { signal }) => {
      aborted = new Promise((resolve) => signal.addEventListener('abort', () => resolve(), { once: true }));
      return new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));
    };
    const controller = new AbortController();
    const res = await fetch(`${url}/api/agent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validBody),
      signal: controller.signal,
    });
    assert.equal(res.status, 200);
    controller.abort();
    await aborted;
  });
});

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAgentModelRequest,
  buildInstruction,
  buildTocModelRequest,
  MODEL_INSTRUCTION,
  userContentLength,
  type AssemblyStep,
} from '../src/okf/request.ts';
import type { Bundle } from '../src/okf/types.ts';
import { toAgentApiRequest } from '../shared/claude/apiRequest.ts';
import { encodeAgentEvent, GenerationFailure, isAgentInput, MISSING_KEY_ERROR, readExploration } from '../shared/claude/protocol.ts';
import { AGENT_TOOLS, TOC_TOOLS } from '../shared/claude/tools.ts';
import type { AgentEvent, AgentStreamEvent, GenerationResult } from '../shared/claude/types.ts';

const NOW = new Date('2026-12-10T03:00:00Z');
const stepOf = <K extends AssemblyStep['kind']>(steps: AssemblyStep[], kind: K) =>
  steps.find((s): s is Extract<AssemblyStep, { kind: K }> => s.kind === kind);

const bundle: Bundle = new Map([
  ['index.md', '---\nokf_version: "0.3"\ntitle: 반품 안내\n---\n\n# 안내 목차\n\n반품·환불 정책 묶음.\n'],
  ['processes/refunds.md', '---\ntype: Process\ntitle: 환불 절차\ndescription: 환불 일정\ntags: [환불]\nstatus: draft\n---\n\n# 환불\n\n3~5일.\n'],
  ['policies/returns.md', '---\ntype: Policy\ntitle: 반품 정책\ndescription: 7일 이내 반품\ntags: [반품]\nverified:\n  - by: human:test\nstale_after: 2026-01-01\n---\n\n# 반품\n\n7일 이내.\n'],
]);

const result: GenerationResult = {
  text: '7일 이내 가능합니다. [policies/returns.md]',
  stopReason: 'end_turn',
  servedModel: 'claude-sonnet-5-5',
  fallbackUsed: false,
  usage: { input: 20, output: 10, cacheRead: 5, cacheWrite: 0 },
  refusal: null,
  turns: [{ turn: 1, usage: { input: 20, output: 10, cacheRead: 5, cacheWrite: 0 }, servedModel: 'claude-sonnet-5-5', fallbackUsed: false, stopReason: 'end_turn' }],
  readPaths: ['policies/returns.md'],
  seenPaths: [],
};

async function* chunks(...parts: string[]): AsyncGenerator<string> {
  for (const part of parts) yield part;
}

function split(events: AgentEvent[], size: number): string[] {
  const wire = events.map(encodeAgentEvent).join('');
  const parts: string[] = [];
  for (let i = 0; i < wire.length; i += size) parts.push(wire.slice(i, i + size));
  return parts;
}

describe('AGENT_TOOLS · TOC_TOOLS strict 스키마', () => {
  test('AGENT_TOOLS는 알파벳순(grep, read, scan)이고 strict 제약을 지킨다', () => {
    assert.deepEqual(AGENT_TOOLS.map((t) => t.name), ['grep', 'read', 'scan']);
    assert.deepEqual(TOC_TOOLS.map((t) => t.name), ['read']);
    for (const tool of [...AGENT_TOOLS, ...TOC_TOOLS]) {
      assert.equal(tool.strict, true);
      assert.equal(tool.input_schema.type, 'object');
      assert.equal(tool.input_schema.additionalProperties, false);
      const propKeys = Object.keys(tool.input_schema.properties).sort();
      const reqKeys = [...tool.input_schema.required].sort();
      assert.deepEqual(reqKeys, propKeys);
      const raw = JSON.stringify(tool.input_schema);
      assert.doesNotMatch(raw, /"minimum"|"maximum"|"minLength"|"maxLength"|"pattern"/);
    }
  });
});

describe('buildInstruction · buildTocModelRequest · buildAgentModelRequest', () => {
  test('search·all은 MODEL_INSTRUCTION을 유지하고 toc·agent는 공통 규칙과 도구 안내를 포함한다', () => {
    assert.equal(buildInstruction('search'), MODEL_INSTRUCTION);
    assert.equal(buildInstruction('all'), MODEL_INSTRUCTION);

    const tocInst = buildInstruction('toc');
    const agentInst = buildInstruction('agent');
    for (const inst of [tocInst, agentInst]) {
      assert.match(inst, /<documents>, <toc>, <bundle_index> 및 도구 결과/);
      assert.match(inst, /read 도구로 해당 개념 본문을 열어 확인한다/);
      assert.match(inst, /안내 자료/);
      assert.match(inst, /<today>/);
      assert.match(inst, /<voice_guide>/);
    }
  });

  test('buildTocModelRequest는 경로순 <toc> 블록 끝에 cache_control을 두고 신뢰 메타를 뺀다', () => {
    const { request, record } = buildTocModelRequest(bundle, '반품 되나요?', {
      answerFormat: '- 간단히',
      voice: { path: 'v.md', text: '공손하게' },
      now: NOW,
    });
    assert.ok(request);
    assert.deepEqual(record.providedPaths, []);
    const content = request.messages[0].content;
    assert.ok(Array.isArray(content));
    assert.equal(content.length, 2);
    assert.deepEqual(content[0].cache_control, { type: 'ephemeral' });
    assert.equal(content[1].cache_control, undefined);
    assert.equal(content[1].text, '<question>반품 되나요?</question>');

    const tocText = content[0].text;
    assert.match(tocText, /<toc>\n전체 2개\n/);
    assert.ok(tocText.indexOf('policies/returns.md') < tocText.indexOf('processes/refunds.md'));
    assert.doesNotMatch(tocText, /verified|stale_after|status=draft/);

    const reqStep = stepOf(record.steps, 'request')!;
    assert.equal(reqStep.userChars, userContentLength(content));
  });

  test('buildTocModelRequest는 개념이 없으면 skipped(no-concepts)를 반환한다', () => {
    const empty: Bundle = new Map([['index.md', '---\nokf_version: "0.3"\n---\n']]);
    const { request, record } = buildTocModelRequest(empty, '질문', { now: NOW });
    assert.equal(request, null);
    assert.equal(stepOf(record.steps, 'skipped')!.reason, 'no-concepts');
  });

  test('buildAgentModelRequest는 index.md 본문을 <bundle_index>에 넣고 없으면 개념 수로 대체한다', () => {
    const withIndex = buildAgentModelRequest(bundle, '환불은?', { now: NOW });
    assert.ok(withIndex.request);
    assert.deepEqual(withIndex.record.providedPaths, []);
    assert.equal(typeof withIndex.request.messages[0].content, 'string');
    const user = withIndex.request.messages[0].content as string;
    assert.match(user, /<bundle_index path="index\.md">\n# 안내 목차\n\n반품·환불 정책 묶음\.\n<\/bundle_index>/);
    assert.ok(user.endsWith('<question>환불은?</question>'));

    const noIndex: Bundle = new Map([['policies/returns.md', bundle.get('policies/returns.md')!]]);
    const fallback = buildAgentModelRequest(noIndex, '질문', { now: NOW });
    const fbUser = fallback.request!.messages[0].content as string;
    assert.match(fbUser, /<bundle_index path="index\.md">\n전체 개념 1개\n<\/bundle_index>/);
  });
});

describe('toAgentApiRequest', () => {
  test('toc는 [read] 도구·system 캐시·tool_choice auto를 설정한다', () => {
    const { request } = buildTocModelRequest(bundle, '반품?', { now: NOW });
    const api = toAgentApiRequest(request!, { model: 'claude-haiku-5-5', effort: 'low' }, 'toc');
    assert.equal(api.tools?.map((t) => t.name).join(','), 'read');
    assert.deepEqual(api.tool_choice, { type: 'auto' });
    assert.equal(api.cache_control, undefined);
    assert.ok(Array.isArray(api.system));
    assert.deepEqual(api.system[0].cache_control, { type: 'ephemeral' });
    assert.equal(api.fallbacks, undefined);
  });

  test('agent는 AGENT_TOOLS·system 캐시·최상위 cache_control·fallback 모델 헤더를 설정한다', () => {
    const { request } = buildAgentModelRequest(bundle, '환불?', { now: NOW });
    const api = toAgentApiRequest(request!, { model: 'claude-opus-5-5', effort: 'medium' }, 'agent');
    assert.deepEqual(api.tools?.map((t) => t.name), ['grep', 'read', 'scan']);
    assert.deepEqual(api.tool_choice, { type: 'auto' });
    assert.deepEqual(api.cache_control, { type: 'ephemeral' });
    assert.deepEqual(api.system, [{ type: 'text', text: request!.system, cache_control: { type: 'ephemeral' } }]);
    assert.equal(api.fallbacks, 'default');
    assert.ok(api.betas && api.betas.length > 0);
  });
});

describe('readExploration · isAgentInput', () => {
  const streamEvents: AgentStreamEvent[] = [
    { type: 'turn_start', turn: 1 },
    { type: 'text', delta: '찾아볼게요.' },
    { type: 'tool_use', turn: 1, id: 'tu_1', name: 'read', input: { path: 'policies/returns.md' } },
    {
      type: 'tool_result',
      turn: 1,
      toolUseId: 'tu_1',
      name: 'read',
      output: '# 반품',
      isError: false,
      readPaths: ['policies/returns.md'],
      seenPaths: [],
    },
    {
      type: 'turn_end',
      turn: 1,
      usage: { input: 10, output: 5, cacheRead: 0, cacheWrite: 0 },
      servedModel: 'claude-sonnet-5-5',
      fallbackUsed: false,
      stopReason: 'end_turn',
    },
  ];
  const allEvents: AgentEvent[] = [...streamEvents, { type: 'result', result }];

  for (const size of [1, 3, 7, 1000]) {
    test(`에이전트 이벤트 인코딩 → 디코딩 왕복 (청크 ${size}글자)`, async () => {
      const seen: AgentStreamEvent[] = [];
      const got = await readExploration(chunks(...split(allEvents, size)), (ev) => seen.push(ev));
      assert.deepEqual(got, result);
      assert.deepEqual(seen, streamEvents);
    });
  }

  test('알 수 없는 이벤트는 무시하고 error 이벤트면 GenerationFailure를 던진다', async () => {
    const seen: AgentStreamEvent[] = [];
    const wire = [
      JSON.stringify({ type: 'future_event', foo: 1 }) + '\n',
      encodeAgentEvent(streamEvents[0]),
      encodeAgentEvent({ type: 'result', result }),
    ];
    const got = await readExploration(chunks(...wire), (ev) => seen.push(ev));
    assert.deepEqual(got, result);
    assert.deepEqual(seen, [streamEvents[0]]);

    await assert.rejects(
      readExploration(chunks(encodeAgentEvent({ type: 'error', error: MISSING_KEY_ERROR })), () => {}),
      (err) => err instanceof GenerationFailure && err.detail.kind === 'missing-key',
    );
  });

  test('isAgentInput은 bundleId·mode·request·settings를 검증한다', () => {
    const valid = {
      bundleId: 'knowledge',
      mode: 'agent',
      request: { system: '지시문', messages: [{ role: 'user', content: '질문' }] },
      settings: { model: 'claude-haiku-5-5', effort: 'low' },
    };
    assert.equal(isAgentInput(valid), true);
    assert.equal(isAgentInput({ ...valid, mode: 'toc' }), true);
    assert.equal(isAgentInput({ ...valid, mode: 'search' }), false);
    assert.equal(isAgentInput({ ...valid, bundleId: '' }), false);
    assert.equal(isAgentInput({ ...valid, bundleId: 123 }), false);
    assert.equal(isAgentInput(null), false);
  });
});

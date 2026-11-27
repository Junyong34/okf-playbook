import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Graph, GraphEdge, GraphNode } from '../src/okf/graph.ts';
import {
  applyPoints,
  computeForcePoints,
  conceptPositions,
  createForceLayoutCache,
  createForceLayoutRunner,
  defaultLayoutFor,
  forceLayoutParams,
  graphCacheKey,
  mergeEdges,
  type ForceLayoutRequest,
  type ForceLayoutResponse,
  type ForceLayoutWorkerLike,
} from '../web/src/features/graph/graphLayout.ts';

const node = (path: string, type: string): GraphNode => ({ path, type, title: path });
const edge = (from: string, to: string, kind: GraphEdge['kind'] = 'link'): GraphEdge => ({ from, to, kind, raw: to });

describe('mergeEdges', () => {
  test('같은 두 개념 사이의 간선은 방향·종류가 달라도 선 하나로 합친다', () => {
    const nodes = [node('faqs/a.md', 'FAQ'), node('topics/t.md', 'Topic')];
    const drawn = mergeEdges(nodes, [
      edge('faqs/a.md', 'topics/t.md'),
      edge('topics/t.md', 'faqs/a.md'),
      edge('topics/t.md', 'faqs/a.md', 'source'),
    ]);
    assert.equal(drawn.length, 1);
    assert.deepEqual(drawn[0].kinds, ['source', 'link']);
    assert.equal(drawn[0].bidirectional, true);
    assert.equal(drawn[0].secondary, false);
  });

  test('한쪽 방향만 있으면 bidirectional이 아니고, 같은 유형끼리면 보조 선이다', () => {
    const nodes = [node('faqs/a.md', 'FAQ'), node('faqs/b.md', 'FAQ')];
    const [drawn] = mergeEdges(nodes, [edge('faqs/a.md', 'faqs/b.md')]);
    assert.equal(drawn.bidirectional, false);
    assert.equal(drawn.secondary, true);
    assert.equal(drawn.from, 'faqs/a.md');
  });
});

describe('conceptPositions: 연결 구조', () => {
  const nodes: GraphNode[] = [node('topics/a.md', 'Topic'), node('topics/b.md', 'Topic')];
  const edges: GraphEdge[] = [edge('faqs/a/0.md', 'faqs/b/0.md')];
  for (const t of ['a', 'b']) {
    for (let i = 0; i < 5; i++) {
      const faq = `faqs/${t}/${i}.md`;
      nodes.push(node(faq, 'FAQ'));
      edges.push(edge(faq, `topics/${t}.md`), edge(`topics/${t}.md`, faq, 'source'));
    }
  }
  const graph: Graph = { nodes, edges, dangling: [], warnings: [] };

  test('같은 그래프는 늘 같은 위치에 그린다', () => {
    assert.deepEqual(conceptPositions(graph, 'force'), conceptPositions(graph, 'force'));
  });

  test('FAQ는 다른 주제보다 자기 주제에 가깝다', () => {
    const at = new Map(conceptPositions(graph, 'force').map((n) => [n.path, n]));
    const distance = (p: string, q: string) => Math.hypot(at.get(p)!.x - at.get(q)!.x, at.get(p)!.y - at.get(q)!.y);
    for (const { path, type } of nodes) {
      if (type !== 'FAQ') continue;
      const own = path.startsWith('faqs/a/') ? 'topics/a.md' : 'topics/b.md';
      const other = own === 'topics/a.md' ? 'topics/b.md' : 'topics/a.md';
      assert.ok(distance(path, own) < distance(path, other), `${path}가 ${own}에 더 가까워야 한다`);
      assert.ok(Number.isFinite(at.get(path)!.x) && Number.isFinite(at.get(path)!.y));
    }
  });
});

describe('defaultLayoutFor', () => {
  test('간선이 없으면 격자 배치를 기본값으로 쓴다', () => {
    assert.equal(defaultLayoutFor({ edges: [] }), 'grid');
  });

  test('간선이 하나라도 있으면 연결 구조 배치를 기본값으로 쓴다', () => {
    assert.equal(defaultLayoutFor({ edges: [edge('a.md', 'b.md')] }), 'force');
  });
});

describe('forceLayoutParams', () => {
  test('노드 수 구간에 따라 반복 횟수를 줄이고 큰 그래프에서 Barnes-Hut을 켠다', () => {
    const small = forceLayoutParams(80);
    const medium = forceLayoutParams(300);
    const large = forceLayoutParams(1000);

    assert.deepEqual(small, { iterations: 400, noverlapIterations: 150, barnesHutOptimize: false });
    assert.ok(medium.iterations < small.iterations);
    assert.ok(medium.noverlapIterations < small.noverlapIterations);
    assert.ok(large.iterations < medium.iterations);
    assert.ok(large.noverlapIterations < medium.noverlapIterations);
    assert.equal(large.barnesHutOptimize, true);
  });

  test('큰 그래프(Barnes-Hut)에서도 같은 그래프는 항상 같은 좌표를 낸다', () => {
    const nodes: GraphNode[] = [];
    const edges: GraphEdge[] = [];
    for (let t = 0; t < 4; t++) {
      const topic = `topics/t${t}.md`;
      nodes.push(node(topic, 'Topic'));
      for (let i = 0; i < 110; i++) {
        const faq = `faqs/t${t}/${i}.md`;
        nodes.push(node(faq, 'FAQ'));
        edges.push(edge(faq, topic));
      }
    }
    const largeGraph: Graph = { nodes, edges, dangling: [], warnings: [] };
    assert.deepEqual(computeForcePoints(largeGraph), computeForcePoints(largeGraph));
  });
});

describe('force 배치 캐시와 비동기 실행기', () => {
  const sampleGraph: Graph = {
    nodes: [node('a.md', 'Policy'), node('b.md', 'Process')],
    edges: [edge('a.md', 'b.md')],
    dangling: [],
    warnings: [],
  };

  function makeMockWorker() {
    let messageHandler: ((event: { data: ForceLayoutResponse }) => void) | null = null;
    let errorHandler: ((event: unknown) => void) | null = null;
    const posted: ForceLayoutRequest[] = [];
    let terminated = false;

    const worker: ForceLayoutWorkerLike = {
      postMessage(message) {
        posted.push(message);
      },
      addEventListener(type, listener) {
        if (type === 'message') messageHandler = listener as (event: { data: ForceLayoutResponse }) => void;
        else errorHandler = listener as (event: unknown) => void;
      },
      terminate() {
        terminated = true;
      },
    };

    return {
      worker,
      posted,
      isTerminated: () => terminated,
      emitMessage: (data: ForceLayoutResponse) => messageHandler?.({ data }),
      emitError: (error: unknown) => errorHandler?.(error),
    };
  }

  test('같은 번들과 구조면 새 Graph 인스턴스여도 캐시 키가 같아 캐시에 적중한다', () => {
    const cache = createForceLayoutCache();
    const copy: Graph = {
      nodes: sampleGraph.nodes.map((n) => ({ ...n })),
      edges: sampleGraph.edges.map((e) => ({ ...e })),
      dangling: [],
      warnings: [],
    };
    assert.equal(graphCacheKey('knowledge', sampleGraph), graphCacheKey('knowledge', copy));
    assert.notEqual(graphCacheKey('knowledge', sampleGraph), graphCacheKey('other', sampleGraph));

    const points = computeForcePoints(sampleGraph);
    cache.set('knowledge', sampleGraph, points);
    assert.deepEqual(cache.get('knowledge', copy), points);
    assert.equal(cache.get('other', sampleGraph), undefined);
  });

  test('워커가 응답하면 좌표를 캐시에 넣고, 다음 요청은 워커 없이 즉시 반환한다', async () => {
    const cache = createForceLayoutCache();
    let created = 0;
    const mock = makeMockWorker();
    const run = createForceLayoutRunner(() => {
      created++;
      return mock.worker;
    }, cache);

    const first = run('knowledge', sampleGraph);
    assert.equal(first.cached, null);
    assert.equal(created, 1);
    assert.equal(mock.posted.length, 1);

    const requestId = mock.posted[0].id;
    mock.emitMessage({ id: requestId + 99, points: [{ path: 'a.md', x: 999, y: 999 }, { path: 'b.md', x: 999, y: 999 }] });
    assert.equal(mock.isTerminated(), false);

    const expected = [{ path: 'a.md', x: 1, y: 2 }, { path: 'b.md', x: 3, y: 4 }];
    mock.emitMessage({ id: requestId, points: expected });
    assert.deepEqual(await first.task.promise, expected);
    assert.equal(mock.isTerminated(), true);

    const second = run('knowledge', sampleGraph);
    assert.deepEqual(second.cached, expected);
    assert.equal(created, 1);

    const positioned = applyPoints(sampleGraph.nodes, expected);
    assert.deepEqual(positioned.map(({ path, x, y }) => ({ path, x, y })), expected);
  });

  test('취소하면 워커를 종료하고 뒤늦은 응답을 캐시에 저장하지 않는다', () => {
    const cache = createForceLayoutCache();
    const mock = makeMockWorker();
    const run = createForceLayoutRunner(() => mock.worker, cache);

    const first = run('knowledge', sampleGraph);
    assert.equal(first.cached, null);
    first.task.cancel();
    assert.equal(mock.isTerminated(), true);

    mock.emitMessage({ id: mock.posted[0].id, points: [{ path: 'a.md', x: 1, y: 2 }, { path: 'b.md', x: 3, y: 4 }] });
    assert.equal(cache.get('knowledge', sampleGraph), undefined);
  });

  test('Worker가 없거나 생성에 실패하면 동기 폴백하고 캐시에 저장한다', () => {
    const noWorkerCache = createForceLayoutCache();
    const runNoWorker = createForceLayoutRunner(null, noWorkerCache);
    const syncResult = runNoWorker('knowledge', sampleGraph);
    assert.ok(syncResult.cached);
    assert.deepEqual(syncResult.cached, computeForcePoints(sampleGraph));
    assert.deepEqual(noWorkerCache.get('knowledge', sampleGraph), syncResult.cached);

    const throwingCache = createForceLayoutCache();
    const runThrowing = createForceLayoutRunner(() => {
      throw new Error('worker unavailable');
    }, throwingCache);
    const fallbackResult = runThrowing('knowledge', sampleGraph);
    assert.ok(fallbackResult.cached);
    assert.deepEqual(fallbackResult.cached, computeForcePoints(sampleGraph));
  });

  test('워커 오류 시 프로미스를 거부하고 워커를 종료한다', async () => {
    const cache = createForceLayoutCache();
    const mock = makeMockWorker();
    const run = createForceLayoutRunner(() => mock.worker, cache);

    const first = run('knowledge', sampleGraph);
    assert.equal(first.cached, null);
    mock.emitError(new Error('boom'));
    await assert.rejects(first.task.promise, /boom/);
    assert.equal(mock.isTerminated(), true);
  });
});

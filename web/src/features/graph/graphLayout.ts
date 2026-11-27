import { UndirectedGraph } from 'graphology';
import forceAtlas2Import, { type ForceAtlas2Settings, type ForceAtlas2SynchronousLayoutParameters } from 'graphology-layout-forceatlas2';
import noverlapImport, { type NoverlapLayoutParameters } from 'graphology-layout-noverlap';
import type { EdgeKind, Graph, GraphEdge, GraphNode } from '../../../../src/okf/graph.ts';
import type { Bundle } from '../../../../src/okf/types.ts';

const forceAtlas2 = forceAtlas2Import as unknown as {
  assign(graph: UndirectedGraph, params: ForceAtlas2SynchronousLayoutParameters): void;
  inferSettings(graph: UndirectedGraph): ForceAtlas2Settings;
};
const noverlap = noverlapImport as unknown as {
  assign(graph: UndirectedGraph, params: NoverlapLayoutParameters): void;
};

export const LAYOUTS = {
  force: '연결 구조',
  grid: '격자',
  circle: '원형',
  type: '문서 유형별',
} as const;

export type NodeLayout = keyof typeof LAYOUTS;
export type EdgeShape = 'auto' | 'line' | 'curved';

export const EDGE_STYLES: Record<EdgeKind, { label: string; color: string }> = {
  link: { label: '본문 링크', color: '#2f6fdf' },
  source: { label: '출처', color: '#e2541b' },
  'superseded-by': { label: '대체 개념', color: '#a65c24' },
  resource: { label: '자료', color: '#7254ab' },
  computation: { label: '계산', color: '#a03d68' },
  executor: { label: '실행기', color: '#4b7727' },
  attester: { label: '검증기', color: '#90631d' },
};

export const LARGE_GRAPH = 80;
export const MEDIUM_GRAPH = 400;

export type NodePoint = {
  path: string;
  x: number;
  y: number;
};

export type PositionedNode = GraphNode & {
  x: number;
  y: number;
};

export type GraphStructure = Pick<Graph, 'nodes' | 'edges'>;

export type ForceLayoutParams = {
  iterations: number;
  noverlapIterations: number;
  barnesHutOptimize: boolean;
};

export type ForceLayoutRequest = {
  id: number;
  graph: GraphStructure;
};

export type ForceLayoutResponse = {
  id: number;
  points: NodePoint[];
};

export type ForceLayoutWorkerLike = {
  postMessage(message: ForceLayoutRequest): void;
  addEventListener(type: 'message', listener: (event: { data: ForceLayoutResponse }) => void): void;
  addEventListener(type: 'error', listener: (event: unknown) => void): void;
  terminate(): void;
};

export type ForceLayoutCache = {
  get(bundleId: string, graph: GraphStructure): readonly NodePoint[] | undefined;
  set(bundleId: string, graph: GraphStructure, points: readonly NodePoint[]): void;
  clear(): void;
};

export type ForceLayoutTask = {
  promise: Promise<readonly NodePoint[]>;
  cancel: () => void;
};

export type ForceLayoutRunResult =
  | { cached: readonly NodePoint[] }
  | { cached: null; task: ForceLayoutTask };

export function defaultLayoutFor(graph: Pick<Graph, 'edges'>): NodeLayout {
  return graph.edges.length === 0 ? 'grid' : 'force';
}

export function forceLayoutParams(nodeCount: number): ForceLayoutParams {
  if (nodeCount <= LARGE_GRAPH) {
    return { iterations: 400, noverlapIterations: 150, barnesHutOptimize: false };
  }
  if (nodeCount <= MEDIUM_GRAPH) {
    return { iterations: 200, noverlapIterations: 80, barnesHutOptimize: false };
  }
  return { iterations: 120, noverlapIterations: 50, barnesHutOptimize: true };
}

export function graphCacheKey(bundleId: string, graph: GraphStructure): string {
  let hash = 2166136261;
  const mix = (value: string) => {
    for (let i = 0; i < value.length; i++) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    hash ^= 0;
    hash = Math.imul(hash, 16777619);
  };
  for (const node of graph.nodes) {
    mix(node.path);
    mix(node.type);
  }
  for (const edge of graph.edges) {
    mix(edge.from);
    mix(edge.to);
    mix(edge.kind);
  }
  return `${bundleId}:${graph.nodes.length}:${graph.edges.length}:${(hash >>> 0).toString(16)}`;
}

export function createForceLayoutCache(): ForceLayoutCache {
  const entries = new Map<string, readonly NodePoint[]>();
  return {
    get(bundleId, graph) {
      return entries.get(graphCacheKey(bundleId, graph));
    },
    set(bundleId, graph, points) {
      entries.set(graphCacheKey(bundleId, graph), points);
    },
    clear() {
      entries.clear();
    },
  };
}

export function createForceLayoutRunner(
  createWorker: (() => ForceLayoutWorkerLike) | null,
  cache: ForceLayoutCache,
) {
  let nextId = 0;

  return function run(bundleId: string, graph: GraphStructure): ForceLayoutRunResult {
    const hit = cache.get(bundleId, graph);
    if (hit) return { cached: hit };

    if (!createWorker) {
      const points = computeForcePoints(graph);
      cache.set(bundleId, graph, points);
      return { cached: points };
    }

    let worker: ForceLayoutWorkerLike | null = null;
    try {
      worker = createWorker();
    } catch {
      const points = computeForcePoints(graph);
      cache.set(bundleId, graph, points);
      return { cached: points };
    }

    const id = ++nextId;
    let settled = false;
    let resolvePromise!: (points: readonly NodePoint[]) => void;
    let rejectPromise!: (reason: unknown) => void;
    const promise = new Promise<readonly NodePoint[]>((resolve, reject) => {
      resolvePromise = resolve;
      rejectPromise = reject;
    });

    const cleanup = () => {
      if (worker) {
        worker.terminate();
        worker = null;
      }
    };

    worker.addEventListener('message', (event) => {
      if (settled || event.data.id !== id) return;
      settled = true;
      cleanup();
      cache.set(bundleId, graph, event.data.points);
      resolvePromise(event.data.points);
    });

    worker.addEventListener('error', (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      rejectPromise(error);
    });

    worker.postMessage({ id, graph: { nodes: graph.nodes, edges: graph.edges } });

    return {
      cached: null,
      task: {
        promise,
        cancel() {
          if (settled) return;
          settled = true;
          cleanup();
        },
      },
    };
  };
}

export type DrawnEdge = {
  key: string;
  from: string;
  to: string;
  kinds: EdgeKind[];
  bidirectional: boolean;
  secondary: boolean;
};

const KIND_PRIORITY = (Object.keys(EDGE_STYLES) as EdgeKind[]).sort((a, b) => Number(a === 'link') - Number(b === 'link'));

export function mergeEdges(nodes: readonly GraphNode[], edges: readonly GraphEdge[]): DrawnEdge[] {
  const types = new Map(nodes.map(({ path, type }) => [path, type]));
  const merged = new Map<string, DrawnEdge>();
  for (const { from, to, kind } of edges) {
    const key = JSON.stringify(from < to ? [from, to] : [to, from]);
    const drawn = merged.get(key);
    if (!drawn) {
      merged.set(key, { key, from, to, kinds: [kind], bidirectional: false, secondary: types.get(from) === types.get(to) });
      continue;
    }
    if (drawn.from !== from) drawn.bidirectional = true;
    if (!drawn.kinds.includes(kind)) drawn.kinds.push(kind);
  }
  for (const drawn of merged.values()) drawn.kinds.sort((a, b) => KIND_PRIORITY.indexOf(a) - KIND_PRIORITY.indexOf(b));
  return [...merged.values()];
}

function clusterOf(nodes: readonly GraphNode[], drawn: readonly DrawnEdge[]): Map<string, string> {
  const types = new Map(nodes.map(({ path, type }) => [path, type]));
  const topics = new Map<string, string[]>();
  for (const { from, to, secondary } of drawn) {
    if (secondary) continue;
    for (const [node, other] of [[from, to], [to, from]]) {
      if (types.get(other) !== 'Topic') continue;
      const list = topics.get(node);
      if (list) list.push(other);
      else topics.set(node, [other]);
    }
  }
  return new Map(nodes.map((node) => [
    node.path,
    node.type === 'Topic' ? node.path : topics.get(node.path)?.sort()[0] ?? faqCategory(node) ?? node.type,
  ]));
}

export function nodeSize(degree: number, nodeCount: number): number {
  return nodeCount > LARGE_GRAPH ? Math.min(12, 3 + Math.sqrt(degree)) : 10;
}

function degrees(drawn: readonly DrawnEdge[]): Map<string, number> {
  const degree = new Map<string, number>();
  for (const { from, to } of drawn) {
    degree.set(from, (degree.get(from) ?? 0) + 1);
    degree.set(to, (degree.get(to) ?? 0) + 1);
  }
  return degree;
}

function forcePositions(graph: GraphStructure): Map<string, { x: number; y: number }> {
  if (graph.nodes.length === 0) return new Map();

  const drawn = mergeEdges(graph.nodes, graph.edges);
  const clusters = clusterOf(graph.nodes, drawn);
  const members = new Map<string, string[]>();
  for (const node of graph.nodes) {
    const cluster = clusters.get(node.path)!;
    if (node.path === cluster) continue;
    const list = members.get(cluster);
    if (list) list.push(node.path);
    else members.set(cluster, [node.path]);
  }
  const clusterKeys = [...new Set(clusters.values())].sort();
  const ring = Math.max(1, Math.sqrt(graph.nodes.length) * 2);
  const degree = degrees(drawn);

  const network = new UndirectedGraph();
  clusterKeys.forEach((cluster, index) => {
    const angle = (index / clusterKeys.length) * 2 * Math.PI;
    const cx = clusterKeys.length > 1 ? Math.cos(angle) * ring : 0;
    const cy = clusterKeys.length > 1 ? Math.sin(angle) * ring : 0;
    const size = (path: string) => nodeSize(degree.get(path) ?? 0, graph.nodes.length);
    if (clusters.get(cluster) === cluster) network.addNode(cluster, { x: cx, y: cy, size: size(cluster) });
    const list = members.get(cluster) ?? [];
    const radius = 0.5 + Math.sqrt(list.length) * 0.4;
    const offset = index * 2.39996;
    list.forEach((path, i) => {
      const a = offset + (i / list.length) * 2 * Math.PI;
      network.addNode(path, { x: cx + Math.cos(a) * radius, y: cy + Math.sin(a) * radius, size: size(path) });
    });
  });
  for (const { from, to, secondary } of drawn) network.addEdge(from, to, { weight: secondary ? 0.05 : 1 });

  const { iterations, noverlapIterations, barnesHutOptimize } = forceLayoutParams(graph.nodes.length);

  forceAtlas2.assign(network, {
    iterations,
    getEdgeWeight: 'weight',
    settings: {
      ...forceAtlas2.inferSettings(network),
      linLogMode: true,
      outboundAttractionDistribution: true,
      adjustSizes: false,
      barnesHutOptimize,
      gravity: 0.05,
      scalingRatio: 60,
      slowDown: 2,
    },
  });
  noverlap.assign(network, { maxIterations: noverlapIterations, settings: { margin: 2, ratio: 1.2 } });

  const positions = new Map<string, { x: number; y: number }>();
  network.forEachNode((path, { x, y }) => positions.set(path, { x, y }));
  return positions;
}

export function computeForcePoints(graph: GraphStructure): NodePoint[] {
  const positions = forcePositions(graph);
  return graph.nodes.map((node) => {
    const point = positions.get(node.path) ?? { x: 0, y: 0 };
    return { path: node.path, x: point.x, y: point.y };
  });
}

export function applyPoints(nodes: readonly GraphNode[], points: readonly NodePoint[]): PositionedNode[] {
  const byPath = new Map(points.map((point) => [point.path, point]));
  return nodes.map((node) => {
    const point = byPath.get(node.path) ?? { x: 0, y: 0 };
    return { ...node, x: point.x, y: point.y };
  });
}

const NODE_COLORS = new Map([
  ['Policy', '#4d6dde'],
  ['Process', '#8a56b9'],
  ['Reference', '#00857c'],
  ['FAQ', '#527697'],
]);

const FAQ_CATEGORY_COLORS = [
  '#d47c1d', '#c74b64', '#748d32', '#9255bd', '#367ac8', '#18897d', '#a36037',
];

type CategoryStyle = { label: string; color: string };
export type FaqCategoryStyles = ReadonlyMap<string, CategoryStyle>;

function faqCategory(node: GraphNode): string | undefined {
  return node.type === 'FAQ' ? /^faqs\/([^/]+)\/.+/.exec(node.path)?.[1] : undefined;
}

export function faqCategoryStyles(nodes: readonly GraphNode[], bundle: Bundle): FaqCategoryStyles {
  const categories = new Set<string>();
  for (const node of nodes) {
    const category = faqCategory(node);
    if (category) categories.add(category);
  }

  return new Map([...categories].sort().map((category, index) => {
    const heading = bundle.get(`faqs/${category}/index.md`)?.match(/^#\s+(.+)$/m)?.[1].trim();
    const color = FAQ_CATEGORY_COLORS[index % FAQ_CATEGORY_COLORS.length];
    return [category, { label: heading || category, color }];
  }));
}

export function conceptPositions(graph: GraphStructure, layout: NodeLayout): PositionedNode[] {
  const { nodes } = graph;
  if (layout === 'force') {
    const positions = forcePositions(graph);
    return nodes.map((node) => ({ ...node, ...positions.get(node.path)! }));
  }

  if (layout === 'circle') {
    const radius = Math.max(1, nodes.length / (2 * Math.PI));
    return nodes.map((node, index) => {
      const angle = Math.PI / 2 - (index / nodes.length) * 2 * Math.PI;
      return { ...node, x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
    });
  }

  if (layout === 'type') {
    const groups = new Map<string, GraphNode[]>();
    for (const node of nodes) {
      const group = groups.get(node.type);
      if (group) group.push(node);
      else groups.set(node.type, [node]);
    }
    const columns = Math.ceil(Math.sqrt(nodes.length));
    let row = 0;
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).flatMap(([, group]) => {
      const startRow = row;
      row += Math.ceil(group.length / columns) + 1;
      return group.map((node, index) => ({ ...node, x: index % columns, y: -(startRow + Math.floor(index / columns)) }));
    });
  }

  const columns = Math.ceil(Math.sqrt(nodes.length));
  return nodes.map((node, index) => ({ ...node, x: index % columns, y: -Math.floor(index / columns) }));
}

export function nodeColor(node: GraphNode, categoryStyles: FaqCategoryStyles): string {
  const category = faqCategory(node);
  const categoryStyle = category ? categoryStyles.get(category) : undefined;
  return categoryStyle?.color ?? NODE_COLORS.get(node.type) ?? '#687a91';
}

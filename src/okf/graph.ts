import type { Bundle } from './types.ts';
import { pathFields, readBundle, resolveLink, resolvePathField, toConcept, type PathFieldName } from './concept.ts';

export type GraphNode = { path: string; type: string; title: string };
export type EdgeKind = 'link' | 'source' | 'superseded-by' | 'resource' | 'computation' | 'executor' | 'attester';
export type GraphEdge = {
  from: string;
  to: string;
  kind: EdgeKind;
  raw: string;
  legacy?: true;
};
export type DanglingRef = { from: string; to: string; kind: EdgeKind; raw: string; reason: 'missing' | 'not-a-concept' };
export type Graph = { nodes: GraphNode[]; edges: GraphEdge[]; dangling: DanglingRef[]; warnings: string[] };

const FIELD_KIND: Record<PathFieldName, EdgeKind> = {
  resource: 'resource',
  'sources[].resource': 'source',
  superseded_by: 'superseded-by',
  computation: 'computation',
  'executor.resource': 'executor',
  'attester.resource': 'attester',
};

const KIND: Record<EdgeKind, string> = {
  link: '링크', source: '출처', 'superseded-by': '대체', resource: 'resource', computation: '계산', executor: '실행기', attester: '검증기',
};

export function buildGraph(bundle: Bundle): Graph {
  const read = readBundle(bundle).flatMap((file) => {
    const c = toConcept(file);
    return c === null ? [] : [{ file, c }];
  });
  const nodes = read.map(({ c }) => ({ path: c.path, type: c.type, title: c.title }));
  const has = new Set(nodes.map((n) => n.path));
  const edges: GraphEdge[] = [];
  const dangling: DanglingRef[] = [];
  const warnings: string[] = [];
  const seen = new Set<string>();
  const add = (from: string, raw: string, kind: EdgeKind, to: string | null, legacy = false) => {
    if (to === null) {
      warnings.push(`${from}의 ${KIND[kind]} ${raw}가 번들 밖을 가리켜 그리지 않는다.`);
      return;
    }
    const key = `${from}\n${to}\n${kind}`;
    if (to === from || seen.has(key)) return;
    seen.add(key);
    if (has.has(to)) edges.push(legacy ? { from, to, kind, raw, legacy: true } : { from, to, kind, raw });
    else {
      const exists = bundle.has(to) || bundle.has(`${to.replace(/\/$/, '')}/index.md`);
      dangling.push({ from, to, kind, raw, reason: exists ? 'not-a-concept' : 'missing' });
    }
  };
  for (const { file, c } of read) {
    for (const raw of file.links) add(file.path, raw, 'link', resolveLink(file.path, raw));
    for (const f of pathFields(c.frontmatter)) {
      const r = resolvePathField(bundle, file.path, f.value);
      add(file.path, f.value, FIELD_KIND[f.field], r.target, r.legacy);
    }
  }
  return { nodes, edges, dangling, warnings };
}

const ORDER: EdgeKind[] = ['link', 'source', 'superseded-by', 'resource', 'computation', 'executor', 'attester'];

export function backlinks(graph: Graph, path: string): { from: string; kind: EdgeKind }[] {
  return [...graph.edges, ...graph.dangling]
    .filter((e) => e.to === path)
    .map((e) => ({ from: e.from, kind: e.kind }))
    .sort((a, b) => a.from.localeCompare(b.from) || ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
}

const REASON: Record<DanglingRef['reason'], string> = { missing: '번들에 없음', 'not-a-concept': '개념이 아님' };

export function formatGraph(graph: Graph): string[] {
  const out: string[] = [];
  const counts = ORDER.map((k) => [k, graph.edges.filter((e) => e.kind === k).length] as const).filter(([k, n]) => n > 0 || k === 'link' || k === 'source');
  out.push(`개념 ${graph.nodes.length}개, ${counts.map(([k, n]) => `${KIND[k]} 간선 ${n}개`).join(', ')}, 개념이 아닌 대상 ${graph.dangling.length}개`);
  for (const n of graph.nodes) {
    out.push('', `${n.path}  [${n.type}] ${n.title}`);
    for (const e of graph.edges.filter((x) => x.from === n.path)) {
      out.push(`  → ${e.to}  (${KIND[e.kind]}${e.legacy ? ', v0.2 대체 해석' : ''})  ${e.raw}`);
    }
    for (const d of graph.dangling.filter((x) => x.from === n.path)) {
      out.push(`  ⇢ ${d.to}  (${KIND[d.kind]}, ${REASON[d.reason]}, 간선 아님)  ${d.raw}`);
    }
    const back = backlinks(graph, n.path);
    out.push(`  ← 가리키는 개념: ${back.length === 0 ? '없음' : back.map((b) => `${b.from}(${KIND[b.kind]})`).join(', ')}`);
  }
  for (const w of graph.warnings) out.push(`WARN ${w}`);
  return out;
}

export function toMermaid(graph: Graph): string[] {
  const ids = new Map<string, string>();
  const id = (path: string) => {
    if (!ids.has(path)) ids.set(path, `n${ids.size}`);
    return ids.get(path)!;
  };
  const label = (s: string) => s.replace(/"/g, '#quot;');
  const out = ['flowchart LR'];
  for (const n of graph.nodes) out.push(`  ${id(n.path)}["${label(n.title || n.path)}<br/><small>${label(n.type)} · ${label(n.path)}</small>"]`);
  const arrow = (from: string, to: string, kind: EdgeKind) =>
    kind === 'link' ? `  ${id(from)} --> ${id(to)}` : `  ${id(from)} -. ${KIND[kind]} .-> ${id(to)}`;
  for (const e of graph.edges) out.push(arrow(e.from, e.to, e.kind));
  for (const d of graph.dangling) {
    if (d.reason !== 'missing') continue;
    if (!ids.has(d.to)) out.push(`  ${id(d.to)}["${label(d.to)}<br/><small>번들에 없음</small>"]:::missing`);
    out.push(arrow(d.from, d.to, d.kind));
  }
  out.push('  classDef missing stroke-dasharray: 4 4,stroke:#c00');
  return out;
}

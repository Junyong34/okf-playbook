import type { Bundle } from './types.ts';
import { asList, classifyResource, frontmatterData, isBlank, isConceptPath, readBundleFile, resolvePathField, type BundleFile } from './concept.ts';

export type Source = { id?: string; resource?: string; title?: string };

export type Claim = { line: number; text: string; labels: string[] };

export type ConceptProvenance = {
  path: string;
  sources: Source[];
  claims: Claim[];
  definitions: string[];
};

export function readProvenance(bundle: Bundle, path: string): ConceptProvenance | null {
  const file = readBundleFile(bundle, path);
  return file === null ? null : provenanceOf(file);
}

export function provenanceOf(file: BundleFile): ConceptProvenance {
  const fm = frontmatterData(file) ?? {};
  const str = (v: unknown) => (isBlank(v) ? undefined : String(v));
  const sources: Source[] = asList(fm.sources).map((s) => {
    const o = s && typeof s === 'object' && !Array.isArray(s) ? (s as Record<string, unknown>) : {};
    return { id: str(o.id), resource: str(o.resource), title: str(o.title) };
  });
  const claims: Claim[] = [];
  const definitions: string[] = [];
  file.body.split('\n').forEach((raw, i) => {
    const def = raw.match(/^\[\^([^\]]+)\]:/);
    if (def) {
      definitions.push(def[1]);
      return;
    }
    const labels = [...raw.matchAll(/\[\^([^\]]+)\]/g)].map((m) => m[1]);
    if (labels.length > 0) claims.push({ line: i + 1, text: raw.trim(), labels });
  });
  return { path: file.path, sources, claims, definitions };
}

export { classifyResource };

export type AttributionIssue = {
  kind: 'unknown-label' | 'missing-resource';
  message: string;
};

export function checkAttribution(p: ConceptProvenance): AttributionIssue[] {
  const ids = new Set(p.sources.map((s) => s.id).filter((id) => id !== undefined));
  const issues: AttributionIssue[] = [];
  const seen = new Set<string>();
  for (const c of p.claims) {
    for (const label of c.labels) {
      if (ids.has(label) || seen.has(label)) continue;
      seen.add(label);
      issues.push({ kind: 'unknown-label', message: `${p.path} ${c.line}행의 각주 [^${label}]에 맞는 sources id가 없다.` });
    }
  }
  p.sources.forEach((s, i) => {
    if (!s.resource) issues.push({ kind: 'missing-resource', message: `${p.path}의 sources ${i + 1}번째 항목(${s.id ?? 'id 없음'})에 resource가 없다.` });
  });
  return issues;
}

export type TraceSource = {
  id?: string;
  resource?: string;
  kind: 'bundle' | 'not-a-concept' | 'missing' | 'outside' | 'url' | 'scope' | 'none';
  target?: string;
  legacy?: boolean;
  next?: TraceNode;
};

export type TraceNode = {
  path: string;
  claims: Claim[];
  sources: TraceSource[];
  issues: AttributionIssue[];
};

export function trace(bundle: Bundle, path: string, visited: Set<string> = new Set()): TraceNode | null {
  const p = readProvenance(bundle, path);
  if (p === null) return null;
  visited.add(path);
  const sources = p.sources.map((s): TraceSource => {
    const base = { id: s.id, resource: s.resource };
    if (!s.resource) return { ...base, kind: 'none' };
    const kind = classifyResource(s.resource);
    if (kind !== 'path') return { ...base, kind };
    const { target, legacy } = resolvePathField(bundle, path, s.resource);
    const at = legacy ? { ...base, legacy } : base;
    if (target === null) return { ...at, kind: 'outside' };
    if (!bundle.has(target)) return { ...at, kind: 'missing', target };
    if (!isConceptPath(bundle, target)) return { ...at, kind: 'not-a-concept', target };
    if (visited.has(target)) return { ...at, kind: 'bundle', target };
    return { ...at, kind: 'bundle', target, next: trace(bundle, target, visited) ?? undefined };
  });
  return { path, claims: p.claims, sources, issues: checkAttribution(p) };
}

const KIND: Record<TraceSource['kind'], string> = {
  bundle: '번들 안 개념',
  'not-a-concept': '번들 파일이지만 개념이 아님',
  missing: '번들에 없음',
  outside: '번들 밖 경로',
  url: '외부 URL, 따라가지 않음',
  scope: '범위 설명, 따라갈 수 없음',
  none: 'resource 없음',
};

export function formatTrace(node: TraceNode, depth = 0): string[] {
  const pad = '  '.repeat(depth);
  const out = [`${pad}${node.path}`];
  for (const c of node.claims) out.push(`${pad}  주장 ${c.line}행: ${c.text}`);
  if (node.sources.length === 0) out.push(`${pad}  (sources 없음)`);
  for (const s of node.sources) {
    const to = s.target ? ` → ${s.target}` : '';
    const legacy = s.legacy ? ', v0.2 대체 해석: 번들 루트 기준으로 찾음' : '';
    out.push(`${pad}  출처 ${s.id ?? '(id 없음)'}: ${s.resource ?? ''}${to} (${KIND[s.kind]}${legacy})`);
    if (s.next) out.push(...formatTrace(s.next, depth + 2));
    else if (s.kind === 'bundle') out.push(`${pad}    (이미 따라간 개념)`);
  }
  for (const i of node.issues) out.push(`${pad}  WARN ${i.message}`);
  return out;
}

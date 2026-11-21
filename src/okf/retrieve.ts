import type { Bundle } from './types.ts';
import { readConcepts, resolveLink, type Concept } from './concept.ts';

export { readConcepts, type Concept } from './concept.ts';

export function bigrams(text: string): Set<string> {
  const out = new Set<string>();
  for (const word of text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) {
    const chars = [...word];
    for (let i = 0; i + 1 < chars.length; i++) out.add(chars[i] + chars[i + 1]);
  }
  return out;
}

export type Options = {
  fields: 'body' | 'body+meta';
  followLinks: boolean;
  maxDocs: number;
  minScore: number;
  boostMeta: boolean;
};

export const DEFAULT_OPTIONS: Options = { fields: 'body+meta', followLinks: true, maxDocs: 3, minScore: 2, boostMeta: false };

export const TOPIC_TYPE = 'Topic';

export type Pick = {
  path: string;
  via: 'keyword' | 'link';
  score: number;
  matched: string[];
  from?: string;
  metaMatched?: string[];
  topic?: string;
};

export type Result = { picks: Pick[]; warnings: string[] };

export function searchText(c: Concept, fields: Options['fields']): string {
  if (fields === 'body') return c.body;
  return [c.type, c.title, c.description, c.tags.join(' '), c.body].join('\n');
}

export function score(question: string, c: Concept, fields: Options['fields']): { score: number; matched: string[] } {
  const doc = bigrams(searchText(c, fields));
  const matched = [...bigrams(question)].filter((b) => doc.has(b)).sort();
  return { score: matched.length, matched };
}

export function metaMatches(question: string, c: Concept): string[] {
  const meta = bigrams([c.title, c.tags.join(' ')].join('\n'));
  return [...bigrams(question)].filter((b) => meta.has(b)).sort();
}

const isTopic = (c: Concept) => c.type === TOPIC_TYPE;

function topicArea(question: string, concepts: Concept[], byPath: Map<string, Concept>): Map<string, string> {
  const hits = concepts
    .filter(isTopic)
    .map((t) => ({ t, n: metaMatches(question, t).length }))
    .filter((h) => h.n > 0)
    .sort((a, b) => b.n - a.n || a.t.path.localeCompare(b.t.path));
  const area = new Map<string, string>();
  for (const { t } of hits) {
    for (const raw of t.links) {
      const target = resolveLink(t.path, raw);
      if (target === null || area.has(target)) continue;
      const c = byPath.get(target);
      if (c && !isTopic(c)) area.set(target, t.path);
    }
  }
  return area;
}

export function retrieve(bundle: Bundle, question: string, options: Partial<Options> = {}): Result {
  const opt = { ...DEFAULT_OPTIONS, ...options };
  const concepts = readConcepts(bundle);
  const byPath = new Map(concepts.map((c) => [c.path, c]));
  const picks: Pick[] = [];
  const warnings: string[] = [];

  const area = topicArea(question, concepts, byPath);
  const ranked = concepts
    .filter((c) => !isTopic(c))
    .map((c) => {
      const base = score(question, c, opt.fields);
      const meta = opt.boostMeta && opt.fields === 'body+meta' ? metaMatches(question, c) : [];
      const topic = area.get(c.path);
      return { c, ...base, meta, topic, total: base.score + meta.length + (topic ? 1 : 0) };
    })
    .filter((r) => r.total >= opt.minScore)
    .sort((a, b) => b.total - a.total || a.c.path.localeCompare(b.c.path));
  for (const r of ranked.slice(0, opt.maxDocs)) {
    picks.push({
      path: r.c.path,
      via: 'keyword',
      score: r.total,
      matched: r.matched,
      ...(r.meta.length > 0 ? { metaMatched: r.meta } : {}),
      ...(r.topic ? { topic: r.topic } : {}),
    });
  }

  if (opt.followLinks) {
    const seeds = picks.filter((p) => p.via === 'keyword');
    for (const seed of seeds) {
      for (const raw of byPath.get(seed.path)!.links) {
        const target = resolveLink(seed.path, raw);
        if (target === null) {
          warnings.push(`${seed.path}의 링크 ${raw}가 번들 밖을 가리켜 건너뛴다.`);
          continue;
        }
        if (picks.some((p) => p.path === target)) continue;
        if (!byPath.has(target)) {
          const why = bundle.has(target) || bundle.has(`${target}/index.md`) ? '개념이 아니어서' : '번들에 없어';
          warnings.push(`${seed.path}의 링크 ${raw}(${target})가 ${why} 건너뛴다.`);
          continue;
        }
        if (isTopic(byPath.get(target)!)) continue;
        if (picks.length >= opt.maxDocs) {
          warnings.push(`상한 ${opt.maxDocs}개에 걸려 ${target}를 추가하지 않았다.`);
          continue;
        }
        picks.push({ path: target, via: 'link', score: 0, matched: [], from: seed.path });
      }
    }
  }
  return { picks, warnings };
}

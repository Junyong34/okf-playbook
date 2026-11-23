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

type IndexedConcept = { concept: Concept; text: Record<Options['fields'], Set<string>>; meta: Set<string> };

type RetrievalIndex = { byPath: Map<string, Concept>; entries: IndexedConcept[] };

const INDEXES = new WeakMap<Bundle, RetrievalIndex>();

function retrievalIndex(bundle: Bundle): RetrievalIndex {
  const cached = INDEXES.get(bundle);
  if (cached) return cached;
  const concepts = readConcepts(bundle);
  const index: RetrievalIndex = {
    byPath: new Map(concepts.map((c) => [c.path, c])),
    entries: concepts.map((concept) => ({
      concept,
      text: { body: bigrams(searchText(concept, 'body')), 'body+meta': bigrams(searchText(concept, 'body+meta')) },
      meta: bigrams([concept.title, concept.tags.join(' ')].join('\n')),
    })),
  };
  INDEXES.set(bundle, index);
  return index;
}

const overlap = (question: string[], doc: Set<string>) => question.filter((b) => doc.has(b)).sort();

function topicArea(question: string[], index: RetrievalIndex): Map<string, string> {
  const hits = index.entries
    .filter((e) => isTopic(e.concept))
    .map((e) => ({ t: e.concept, n: overlap(question, e.meta).length }))
    .filter((h) => h.n > 0)
    .sort((a, b) => b.n - a.n || a.t.path.localeCompare(b.t.path));
  const area = new Map<string, string>();
  for (const { t } of hits) {
    for (const raw of t.links) {
      const target = resolveLink(t.path, raw);
      if (target === null || area.has(target)) continue;
      const c = index.byPath.get(target);
      if (c && !isTopic(c)) area.set(target, t.path);
    }
  }
  return area;
}

export function retrieve(bundle: Bundle, question: string, options: Partial<Options> = {}): Result {
  const opt = { ...DEFAULT_OPTIONS, ...options };
  const index = retrievalIndex(bundle);
  const byPath = index.byPath;
  const questionBigrams = [...bigrams(question)];
  const picks: Pick[] = [];
  const warnings: string[] = [];

  const area = topicArea(questionBigrams, index);
  const ranked = index.entries
    .filter((e) => !isTopic(e.concept))
    .map(({ concept: c, text, meta: metaSet }) => {
      const matched = overlap(questionBigrams, text[opt.fields]);
      const meta = opt.boostMeta && opt.fields === 'body+meta' ? overlap(questionBigrams, metaSet) : [];
      const topic = area.get(c.path);
      return { c, score: matched.length, matched, meta, topic, total: matched.length + meta.length + (topic ? 1 : 0) };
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

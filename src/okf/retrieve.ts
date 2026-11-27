import type { Bundle } from './types.ts';
import { readConcepts, resolveLink, type Concept } from './concept.ts';
import { BM25_DEFAULTS, DEFAULT_MIN_SCORE, DEFAULT_OPTIONS } from './search-settings.ts';

export { readConcepts, type Concept } from './concept.ts';

const SINGLE_HANGUL_RE = /^[가-힣]$/;
const SINGLE_CHAR_STOPWORDS = new Set([
  '수', '것', '지', '때', '중', '후', '전', '내', '외', '더', '안', '못', '잘', '다', '또', '및', '등',
  '약', '각', '별', '총', '개', '분', '원', '일', '월', '년', '시', '초', '번', '회', '명', '장', '쪽',
  '모', '통', '팩', '캔', '봉', '병', '알', '단', '줄', '컵', '줌', '위', '속', '앞', '뒤', '옆',
]);
const SINGLE_TAG_PARTICLES = new Set(['이', '가', '은', '는', '을', '를', '에', '로', '으로', '와', '과', '도', '만', '의']);

function wordsOf(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

export function bigrams(text: string): Set<string> {
  const out = new Set<string>();
  for (const word of wordsOf(text)) {
    const chars = [...word];
    if (chars.length === 1) {
      if (SINGLE_HANGUL_RE.test(word) && !SINGLE_CHAR_STOPWORDS.has(word)) out.add(word);
      continue;
    }
    for (let i = 0; i + 1 < chars.length; i++) out.add(chars[i] + chars[i + 1]);
  }
  return out;
}

export const QUESTION_ENDING_BIGRAMS = new Set([
  '나요', '가요', '까요', '어요', '아요', '해요', '예요', '에요', '세요', '니까', '습니', '니다', '하죠', '는지', '은지',
  '할까', '될까', '을까', '일까', '한가', '인가', '있나', '없나', '되나', '하나', '있어', '있는',
  '려면', '으려', '으면', '는데', '은데', '인데', '면서', '아도', '어도', '해도', '해서', '어서', '아서', '하고', '다가',
  '아야', '어야', '해야', '으로', '에서', '에게', '까지', '부터', '보다', '처럼', '이랑', '에는', '에도',
]);

export function questionBigrams(question: string): string[] {
  return [...bigrams(question)].filter((b) => !QUESTION_ENDING_BIGRAMS.has(b));
}

export function bigramCounts(text: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const word of wordsOf(text)) {
    const chars = [...word];
    if (chars.length === 1) {
      if (SINGLE_HANGUL_RE.test(word) && !SINGLE_CHAR_STOPWORDS.has(word)) out.set(word, (out.get(word) ?? 0) + 1);
      continue;
    }
    for (let i = 0; i + 1 < chars.length; i++) {
      const b = chars[i] + chars[i + 1];
      out.set(b, (out.get(b) ?? 0) + 1);
    }
  }
  return out;
}

export type Scoring = 'bigram' | 'bm25';

export type ScoringOptions = { scoring: Scoring; k1?: number; b?: number };

export type ThresholdScope = 'concept' | 'question';

export type Options = ScoringOptions & {
  fields: 'body' | 'body+meta';
  followLinks: boolean;
  maxDocs: number;
  minScore: number;
  boostMeta: boolean;
  threshold?: ThresholdScope;
};

export const TOPIC_TYPE = 'Topic';

export type Pick = {
  path: string;
  via: 'keyword' | 'link';
  score: number;
  matched: string[];
  from?: string;
  metaMatched?: string[];
  topic?: string;
  ratio?: number;
};

export type Result = { picks: Pick[]; warnings: string[] };

export const formatScore = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));

export function searchText(c: Concept, fields: Options['fields']): string {
  if (fields === 'body') return c.body;
  return [c.type, c.title, c.description, c.tags.join(' '), c.body].join('\n');
}

export function score(question: string, c: Concept, fields: Options['fields']): { score: number; matched: string[] } {
  const doc = bigrams(searchText(c, fields));
  const matched = questionBigrams(question).filter((b) => doc.has(b)).sort();
  return { score: matched.length, matched };
}

export function metaMatches(question: string, c: Concept): string[] {
  const meta = bigrams([c.title, c.tags.join(' ')].join('\n'));
  return questionBigrams(question).filter((b) => meta.has(b)).sort();
}

const isTopic = (c: Concept) => c.type === TOPIC_TYPE;

type Fields = Options['fields'];

type TermCounts = { tf: Map<string, number>; length: number };

type IndexedConcept = { concept: Concept; text: Record<Fields, TermCounts>; meta: Set<string>; tagTerms: string[] };

type CorpusStats = { n: number; avgdl: number; df: Map<string, number> };

type RetrievalIndex = { byPath: Map<string, Concept>; entries: IndexedConcept[]; stats: Record<Fields, CorpusStats> };

function termCounts(text: string): TermCounts {
  const tf = bigramCounts(text);
  let length = 0;
  for (const n of tf.values()) length += n;
  return { tf, length };
}

function corpusStats(entries: IndexedConcept[], fields: Fields): CorpusStats {
  const docs = entries.filter((e) => !isTopic(e.concept)).map((e) => e.text[fields]);
  const df = new Map<string, number>();
  for (const d of docs) for (const t of d.tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  const total = docs.reduce((sum, d) => sum + d.length, 0);
  return { n: docs.length, avgdl: docs.length === 0 ? 0 : total / docs.length, df };
}

export const idf = (n: number, df: number) => Math.log(1 + (n - df + 0.5) / (df + 0.5));

function questionWeight(question: string[], stats: CorpusStats): number {
  return question.reduce((sum, t) => sum + idf(stats.n, stats.df.get(t) ?? 0), 0);
}

function bm25(matched: string[], doc: TermCounts, stats: CorpusStats, k1: number, b: number): number {
  const norm = stats.avgdl === 0 ? 1 : 1 - b + (b * doc.length) / stats.avgdl;
  let sum = 0;
  for (const t of matched) {
    const f = doc.tf.get(t)!;
    sum += idf(stats.n, stats.df.get(t) ?? 0) * ((f * (k1 + 1)) / (f + k1 * norm));
  }
  return sum;
}

const INDEXES = new WeakMap<Bundle, RetrievalIndex>();

function retrievalIndex(bundle: Bundle): RetrievalIndex {
  const cached = INDEXES.get(bundle);
  if (cached) return cached;
  const concepts = readConcepts(bundle);
  const entries = concepts.map((concept) => ({
    concept,
    text: { body: termCounts(searchText(concept, 'body')), 'body+meta': termCounts(searchText(concept, 'body+meta')) },
    meta: bigrams([concept.title, concept.tags.join(' ')].join('\n')),
    tagTerms: [...new Set(concept.tags.map((t) => t.trim().toLowerCase()).filter(Boolean))],
  }));
  const index: RetrievalIndex = {
    byPath: new Map(concepts.map((c) => [c.path, c])),
    entries,
    stats: { body: corpusStats(entries, 'body'), 'body+meta': corpusStats(entries, 'body+meta') },
  };
  INDEXES.set(bundle, index);
  return index;
}

const overlap = (question: string[], doc: { has(b: string): boolean }) => question.filter((b) => doc.has(b)).sort();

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

type ScoredEntry = { entry: IndexedConcept; matched: string[]; base: number; ratio?: number };

function scoreEntries(index: RetrievalIndex, questionBigrams: string[], fields: Fields, scoring: ScoringOptions): ScoredEntry[] {
  const stats = index.stats[fields];
  const k1 = scoring.k1 ?? BM25_DEFAULTS.k1;
  const b = scoring.b ?? BM25_DEFAULTS.b;
  const isBm25 = scoring.scoring === 'bm25';
  const weight = isBm25 ? questionWeight(questionBigrams, stats) : 0;
  return index.entries
    .filter((e) => !isTopic(e.concept))
    .map((entry) => {
      const doc = entry.text[fields];
      const matched = overlap(questionBigrams, doc.tf);
      const base = isBm25 ? bm25(matched, doc, stats, k1, b) : matched.length;
      return isBm25 ? { entry, matched, base, ratio: weight === 0 ? 0 : base / weight } : { entry, matched, base };
    });
}

export type RankOptions = ScoringOptions & { fields: Fields };

export function rankMatches(bundle: Bundle, question: string, options: RankOptions): Pick[] {
  const index = retrievalIndex(bundle);
  return scoreEntries(index, questionBigrams(question), options.fields, options)
    .filter((s) => s.matched.length > 0)
    .sort((x, y) => y.base - x.base || x.entry.concept.path.localeCompare(y.entry.concept.path))
    .map((s) => ({
      path: s.entry.concept.path,
      via: 'keyword',
      score: s.base,
      matched: s.matched,
      ...(s.ratio === undefined ? {} : { ratio: s.ratio }),
    }));
}

function matchesTag(questionWords: readonly string[], tag: string): boolean {
  const chars = [...tag];
  if (chars.length === 1) {
    if (!SINGLE_HANGUL_RE.test(tag) || SINGLE_CHAR_STOPWORDS.has(tag)) return false;
    return questionWords.some((w) => w === tag || (w.startsWith(tag) && SINGLE_TAG_PARTICLES.has(w.slice(1))));
  }
  return questionWords.some((w) => w === tag || w.startsWith(tag));
}

function bm25MetaBonus(meta: readonly string[], tagHits: readonly string[], stats: CorpusStats): number {
  const idfSum = meta.reduce((sum, t) => sum + idf(stats.n, stats.df.get(t) ?? 0), 0);
  const tagBonus = tagHits.reduce((sum, tag) => {
    const tokens = [...bigrams(tag)];
    const avgIdf = tokens.length === 0 ? 0 : tokens.reduce((s, t) => s + idf(stats.n, stats.df.get(t) ?? 0), 0) / tokens.length;
    return sum + Math.max(2.5, avgIdf);
  }, 0);
  return idfSum * 0.35 + tagBonus;
}

export function retrieve(bundle: Bundle, question: string, options: Partial<Options> = {}): Result {
  const scoring = options.scoring ?? DEFAULT_OPTIONS.scoring;
  const opt: Options = { ...DEFAULT_OPTIONS, ...options, scoring, minScore: options.minScore ?? DEFAULT_MIN_SCORE[scoring] };
  const index = retrievalIndex(bundle);
  const byPath = index.byPath;
  const questionWords = wordsOf(question);
  const questionTerms = questionBigrams(question);
  const stats = index.stats[opt.fields];
  const picks: Pick[] = [];
  const warnings: string[] = [];

  const area = topicArea(questionTerms, index);
  const ranked = scoreEntries(index, questionTerms, opt.fields, { ...opt, scoring })
    .map(({ entry: { concept: c, meta: metaSet, tagTerms }, matched, base, ratio }) => {
      const useMeta = opt.boostMeta && opt.fields === 'body+meta';
      const meta = useMeta ? overlap(questionTerms, metaSet) : [];
      const tagHits = useMeta && scoring === 'bm25' ? tagTerms.filter((tag) => matchesTag(questionWords, tag)) : [];
      const metaMatched = [...new Set([...meta, ...tagHits])].sort();
      const topic = area.get(c.path);
      const metaScore = scoring === 'bm25' ? bm25MetaBonus(meta, tagHits, stats) : meta.length;
      const total = base + metaScore + (topic ? 1 : 0);
      return { c, matched, meta: metaMatched, tagHits, topic, ratio, total, passes: (ratio ?? total) >= opt.minScore };
    })
    .filter((r) => r.matched.length > 0 || r.tagHits.length > 0)
    .sort((a, b) => b.total - a.total || a.c.path.localeCompare(b.c.path));
  const answerable = ranked.some((r) => r.passes);
  const chosen = opt.threshold === 'question' ? (answerable ? ranked : []) : ranked.filter((r) => r.passes);
  for (const r of chosen.slice(0, opt.maxDocs)) {
    picks.push({
      path: r.c.path,
      via: 'keyword',
      score: r.total,
      matched: r.matched,
      ...(r.meta.length > 0 ? { metaMatched: r.meta } : {}),
      ...(r.topic ? { topic: r.topic } : {}),
      ...(r.ratio === undefined ? {} : { ratio: r.ratio }),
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

import type { Options, Scoring } from './retrieve.ts';

export const BM25_DEFAULTS = { k1: 1.2, b: 0.75 } as const;

export const DEFAULT_MIN_SCORE: Record<Scoring, number> = { bigram: 2, bm25: 0.3 };

export const DEFAULT_OPTIONS: Options = {
  fields: 'body+meta',
  followLinks: true,
  maxDocs: 3,
  minScore: DEFAULT_MIN_SCORE.bm25,
  boostMeta: false,
  scoring: 'bm25',
};

type Range = { min: number; max: number };

export const LIMITS: { maxDocs: Range; minScore: Record<Scoring, Range>; k1: Range; b: Range } = {
  maxDocs: { min: 1, max: 10 },
  minScore: { bigram: { min: 0, max: 50 }, bm25: { min: 0, max: 2 } },
  k1: { min: 0, max: 5 },
  b: { min: 0, max: 1 },
};

export const BUNDLE_RETRIEVAL: Record<string, Partial<Options>> = {
  knowledge: { scoring: 'bigram', minScore: DEFAULT_MIN_SCORE.bigram },
  recipe_db: { boostMeta: true },
};

export function bundleIdOf(dir: string): string {
  return dir.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? dir;
}

export function retrievalFor(bundleId: string): Options {
  return { ...DEFAULT_OPTIONS, ...BUNDLE_RETRIEVAL[bundleId] };
}

export function withScoring(options: Options, scoring: Scoring): Options {
  if (options.scoring === scoring) return options;
  const { fields, followLinks, maxDocs, boostMeta, threshold } = options;
  return { fields, followLinks, maxDocs, boostMeta, scoring, minScore: DEFAULT_MIN_SCORE[scoring], ...(threshold === undefined ? {} : { threshold }) };
}

export function resolveSettings(bundleId: string, overrides: Partial<Options>): Options {
  const base = retrievalFor(bundleId);
  const switched = overrides.scoring === undefined ? base : withScoring(base, overrides.scoring);
  const given = Object.fromEntries(Object.entries(overrides).filter(([, v]) => v !== undefined));
  return { ...switched, ...given };
}

export type SettingsField = 'maxDocs' | 'minScore' | 'k1' | 'b';

export type SettingsIssue = { field: SettingsField; message: string };

const inRange = (n: number, r: Range) => Number.isFinite(n) && n >= r.min && n <= r.max;

export function checkSettings(options: Options): SettingsIssue[] {
  const issues: SettingsIssue[] = [];
  const { maxDocs, minScore, scoring } = options;
  if (!Number.isInteger(maxDocs) || !inRange(maxDocs, LIMITS.maxDocs))
    issues.push({ field: 'maxDocs', message: `상한은 ${LIMITS.maxDocs.min} 이상 ${LIMITS.maxDocs.max} 이하의 정수` });
  const minRange = LIMITS.minScore[scoring];
  if (scoring === 'bm25' && !inRange(minScore, minRange))
    issues.push({ field: 'minScore', message: `BM25 일치율 기준은 ${minRange.min} 이상 ${minRange.max} 이하의 수` });
  if (scoring === 'bigram' && (!Number.isInteger(minScore) || !inRange(minScore, minRange)))
    issues.push({ field: 'minScore', message: `기준은 ${minRange.min} 이상 ${minRange.max} 이하의 정수` });
  for (const field of ['k1', 'b'] as const) {
    const value = options[field];
    if (value === undefined) continue;
    if (scoring !== 'bm25') issues.push({ field, message: 'k1·b는 BM25에서만 쓴다' });
    else if (!inRange(value, LIMITS[field])) issues.push({ field, message: `${field === 'k1' ? 'k1은' : 'b는'} ${LIMITS[field].min} 이상 ${LIMITS[field].max} 이하의 수` });
  }
  return issues;
}

export function effectiveSettings(options: Options): Options {
  const { fields, followLinks, maxDocs, minScore, scoring } = options;
  const boostMeta = options.boostMeta && fields === 'body+meta';
  const base = { fields, followLinks, maxDocs, minScore, boostMeta, scoring, ...(options.threshold === 'question' ? { threshold: 'question' as const } : {}) };
  return scoring === 'bm25' ? { ...base, k1: options.k1 ?? BM25_DEFAULTS.k1, b: options.b ?? BM25_DEFAULTS.b } : base;
}

export function sameSettings(a: Options, b: Options): boolean {
  return JSON.stringify(effectiveSettings(a)) === JSON.stringify(effectiveSettings(b));
}

export function gridThresholds(options: Options): Record<Scoring, number> {
  return { ...DEFAULT_MIN_SCORE, [options.scoring]: options.minScore };
}

const formatThreshold = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));

export function scoringLabel(options: Options): string {
  const e = effectiveSettings(options);
  return e.scoring === 'bm25' ? `bm25(k1=${e.k1} b=${e.b})` : 'bigram';
}

function bm25Label(options: Options): string {
  const e = effectiveSettings(options);
  return e.k1 === BM25_DEFAULTS.k1 && e.b === BM25_DEFAULTS.b ? 'BM25' : `BM25(k1 ${e.k1}, b ${e.b})`;
}

export function describeSetting(options: Options): string {
  const e = effectiveSettings(options);
  return [
    e.fields === 'body' ? '본문' : '본문+메타',
    e.boostMeta ? '가산' : '',
    e.followLinks ? '링크' : '',
    e.scoring === 'bm25' ? bm25Label(e) : '',
    e.threshold === 'question' ? '질문 판정' : '',
  ]
    .filter(Boolean)
    .join('·');
}

export function describeThreshold(options: Options): string {
  return options.scoring === 'bm25' ? `일치율 기준 ${options.minScore}` : `기준 ${formatThreshold(options.minScore)}`;
}

export function describeOptions(options: Options): string {
  return `${describeSetting(options)}·상한 ${options.maxDocs}·${describeThreshold(options)}`;
}

export function describeSentence(options: Options): string {
  const e = effectiveSettings(options);
  return [
    `검색 대상 ${e.fields === 'body' ? '본문만' : '본문 + 메타 필드'}`,
    `링크 확장 ${e.followLinks ? '켬' : '끔'}`,
    `상한 ${e.maxDocs}`,
    describeThreshold(e),
    `제목·태그 가산 ${e.boostMeta ? '켬' : '끔'}`,
    `점수 방식 ${e.scoring === 'bm25' ? `BM25(k1 ${e.k1}, b ${e.b})` : '겹친 수'}`,
    e.threshold === 'question' ? '기준은 질문 판정에만' : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

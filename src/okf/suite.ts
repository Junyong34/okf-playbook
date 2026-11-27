import { parse } from 'yaml';
import type { Bundle } from './types.ts';
import { isConceptPath } from './concept.ts';

export const SUITE_FORMAT = 'okf-eval-suite/1';

export const QUESTION_TYPES = ['exact', 'paraphrase', 'ending-trap', 'multi', 'no-answer'] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export const SPLITS = ['tune', 'holdout'] as const;
export type SplitName = (typeof SPLITS)[number];

export const REVIEWS = ['draft', 'confirmed'] as const;
export type Review = (typeof REVIEWS)[number];

export const GRADES = ['core', 'support'] as const;
export type Grade = (typeof GRADES)[number];

export type Claim = { claim: string; paths: string[]; grade: Grade; count?: number };

export type SuiteQuestion = {
  id: string;
  text: string;
  types: QuestionType[];
  claims: Claim[];
  review: Review;
  split?: SplitName;
  group?: string;
  note?: string;
};

export type Suite = {
  format: typeof SUITE_FORMAT;
  bundle: string;
  description?: string;
  questions: SuiteQuestion[];
};

export type SuiteIssue = { level: 'error' | 'warning'; where: string; message: string };

export type ParsedSuite = { suite: Suite | null; issues: SuiteIssue[] };

const SUITE_KEYS = ['format', 'bundle', 'description', 'questions'];
const QUESTION_KEYS = ['id', 'text', 'types', 'claims', 'review', 'split', 'group', 'note'];
const CLAIM_KEYS = ['claim', 'paths', 'grade', 'count'];

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const isOneOf = <T extends string>(values: readonly T[], v: unknown): v is T => typeof v === 'string' && (values as readonly string[]).includes(v);

export function parseSuite(text: string): ParsedSuite {
  const issues: SuiteIssue[] = [];
  const error = (where: string, message: string) => issues.push({ level: 'error', where, message });
  const warn = (where: string, message: string) => issues.push({ level: 'warning', where, message });
  const unknownKeys = (where: string, data: Record<string, unknown>, known: string[]) => {
    for (const key of Object.keys(data)) if (!known.includes(key)) warn(where, `알 수 없는 키 ${key}`);
  };

  let data: unknown;
  try {
    data = parse(text);
  } catch (e) {
    error('(파일)', `YAML을 파싱할 수 없습니다: ${(e as Error).message}`);
    return { suite: null, issues };
  }
  if (!isRecord(data)) {
    error('(파일)', '최상위가 객체가 아닙니다.');
    return { suite: null, issues };
  }
  unknownKeys('(파일)', data, SUITE_KEYS);
  if (data.format !== SUITE_FORMAT) error('format', `format은 ${SUITE_FORMAT}이어야 합니다.`);
  if (!isText(data.bundle)) error('bundle', '번들 디렉터리 경로가 필요합니다.');
  if (data.description !== undefined && !isText(data.description)) error('description', '설명은 문자열이어야 합니다.');
  if (!Array.isArray(data.questions) || data.questions.length === 0) {
    error('questions', '질문 목록이 비어 있거나 목록이 아닙니다.');
    return { suite: null, issues };
  }

  const questions: SuiteQuestion[] = [];
  const ids = new Set<string>();
  data.questions.forEach((raw: unknown, i: number) => {
    const at = `questions[${i}]`;
    if (!isRecord(raw)) return error(at, '질문이 객체가 아닙니다.');
    const where = isText(raw.id) ? raw.id : at;
    unknownKeys(where, raw, QUESTION_KEYS);
    if (!isText(raw.id)) error(at, 'id가 필요합니다.');
    else if (ids.has(raw.id)) error(where, `id가 중복됩니다.`);
    else ids.add(raw.id);
    if (!isText(raw.text)) error(where, 'text가 필요합니다.');

    const types = Array.isArray(raw.types) ? raw.types : [];
    if (types.length === 0) error(where, `types에 하나 이상 필요합니다: ${QUESTION_TYPES.join(', ')}`);
    for (const t of types) if (!isOneOf(QUESTION_TYPES, t)) error(where, `알 수 없는 유형 ${String(t)}`);
    if (!isOneOf(REVIEWS, raw.review)) error(where, `review는 ${REVIEWS.join(' 또는 ')}이어야 합니다.`);
    if (raw.split !== undefined && !isOneOf(SPLITS, raw.split)) error(where, `split은 ${SPLITS.join(' 또는 ')}이어야 합니다.`);
    if (raw.group !== undefined && !isText(raw.group)) error(where, 'group은 문자열이어야 합니다.');
    if (raw.note !== undefined && !isText(raw.note)) error(where, 'note는 문자열이어야 합니다.');

    const claims: Claim[] = [];
    if (!Array.isArray(raw.claims)) error(where, 'claims 목록이 필요합니다. 답이 없는 질문은 []로 둡니다.');
    else
      raw.claims.forEach((c: unknown, j: number) => {
        const cw = `${where}.claims[${j}]`;
        if (!isRecord(c)) return error(cw, '주장이 객체가 아닙니다.');
        unknownKeys(cw, c, CLAIM_KEYS);
        if (!isText(c.claim)) error(cw, 'claim 문장이 필요합니다.');
        const paths = Array.isArray(c.paths) ? c.paths : [];
        if (paths.length === 0) error(cw, 'paths에 근거 경로가 하나 이상 필요합니다.');
        if (!paths.every(isText)) error(cw, 'paths는 문자열 목록이어야 합니다.');
        if (new Set(paths).size !== paths.length) warn(cw, 'paths에 같은 경로가 두 번 있습니다.');
        if (c.grade !== undefined && !isOneOf(GRADES, c.grade)) error(cw, `grade는 ${GRADES.join(' 또는 ')}이어야 합니다.`);
        const countOk = c.count === undefined || (Number.isInteger(c.count) && (c.count as number) >= 1 && (c.count as number) <= paths.length);
        if (!countOk) error(cw, `count는 1 이상 paths 수(${paths.length}) 이하의 정수여야 합니다.`);
        const count = countOk && typeof c.count === 'number' && c.count > 1 ? { count: c.count } : {};
        claims.push({ claim: String(c.claim ?? ''), paths: paths.filter(isText), grade: isOneOf(GRADES, c.grade) ? c.grade : 'core', ...count });
      });

    const noAnswer = types.includes('no-answer');
    if (noAnswer && claims.length > 0) error(where, 'no-answer 질문은 claims가 비어 있어야 합니다.');
    if (!noAnswer && Array.isArray(raw.claims) && raw.claims.length === 0) error(where, 'claims가 비었으면 types에 no-answer를 넣습니다.');
    if (noAnswer && types.length > 1) warn(where, 'no-answer는 다른 유형과 함께 쓰지 않습니다.');

    questions.push({
      id: String(raw.id ?? ''),
      text: String(raw.text ?? ''),
      types: types.filter((t: unknown) => isOneOf(QUESTION_TYPES, t)),
      claims,
      review: isOneOf(REVIEWS, raw.review) ? raw.review : 'draft',
      ...(isOneOf(SPLITS, raw.split) ? { split: raw.split } : {}),
      ...(isText(raw.group) ? { group: raw.group } : {}),
      ...(isText(raw.note) ? { note: raw.note } : {}),
    });
  });

  const splitOfGroup = new Map<string, Set<string>>();
  for (const q of questions) {
    if (q.group === undefined) continue;
    const splits = splitOfGroup.get(q.group) ?? new Set();
    splits.add(q.split ?? '(없음)');
    splitOfGroup.set(q.group, splits);
  }
  for (const [group, splits] of splitOfGroup)
    if (splits.size > 1) error(`group ${group}`, `같은 group의 질문이 서로 다른 split에 있습니다: ${[...splits].join(', ')}`);

  if (issues.some((i) => i.level === 'error')) return { suite: null, issues };
  return {
    suite: {
      format: SUITE_FORMAT,
      bundle: data.bundle as string,
      ...(isText(data.description) ? { description: data.description } : {}),
      questions,
    },
    issues,
  };
}

export function checkSuitePaths(suite: Suite, bundle: Bundle): SuiteIssue[] {
  const issues: SuiteIssue[] = [];
  for (const q of suite.questions)
    q.claims.forEach((c, j) => {
      for (const path of c.paths)
        if (!isConceptPath(bundle, path))
          issues.push({ level: 'error', where: `${q.id}.claims[${j}]`, message: `${suite.bundle}에 개념 ${path}이 없습니다.` });
    });
  return issues;
}

export function summarizeSuite(suite: Suite): string[] {
  const count = (pred: (q: SuiteQuestion) => boolean) => suite.questions.filter(pred).length;
  const lines = [`질문 ${suite.questions.length}개 (답 있음 ${count((q) => q.claims.length > 0)}, 답 없음 ${count((q) => q.claims.length === 0)})`];
  lines.push(`유형: ${QUESTION_TYPES.map((t) => `${t} ${count((q) => q.types.includes(t))}`).join(' · ')}`);
  lines.push(`split: tune ${count((q) => q.split === 'tune')} · holdout ${count((q) => q.split === 'holdout')} · 없음 ${count((q) => q.split === undefined)}`);
  lines.push(`검토: confirmed ${count((q) => q.review === 'confirmed')} · draft ${count((q) => q.review === 'draft')}`);
  return lines;
}

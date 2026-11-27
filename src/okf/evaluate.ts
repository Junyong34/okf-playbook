import type { Bundle } from './types.ts';
import { rankMatches, retrieve, type Options, type Pick, type RankOptions, type Scoring, type ThresholdScope } from './retrieve.ts';
import type { Claim, SplitName, Suite, SuiteQuestion } from './suite.ts';

export type EvalSetting = { name: string; options: Options };

export type QuestionScore = {
  question: SuiteQuestion;
  picks: Pick[];
  answerable: boolean;
  claimsFound: number;
  complete: boolean;
  reciprocalRank: number;
  extra: string[];
  correct: boolean;
};

export type SettingSummary = {
  setting: string;
  answerable: number;
  complete: number;
  meanRecall: number;
  mrr: number;
  noAnswer: number;
  noAnswerCorrect: number;
  answerableEmpty: number;
  extra: number;
};

export function claimHits(claim: Claim, picked: ReadonlySet<string>): number {
  return claim.paths.filter((p) => picked.has(p)).length;
}

export function claimFound(claim: Claim, picked: ReadonlySet<string>): boolean {
  return claimHits(claim, picked) >= (claim.count ?? 1);
}

export function scoreQuestion(question: SuiteQuestion, picks: Pick[]): QuestionScore {
  const paths = picks.map((p) => p.path);
  const expected = new Set(question.claims.flatMap((c) => c.paths));
  const extra = paths.filter((p) => !expected.has(p));
  if (question.claims.length === 0) {
    return { question, picks, answerable: false, claimsFound: 0, complete: false, reciprocalRank: 0, extra, correct: picks.length === 0 };
  }
  const picked = new Set(paths);
  const found = question.claims.map((c) => claimFound(c, picked));
  const complete = question.claims.every((c, i) => c.grade !== 'core' || found[i]);
  const firstHit = paths.findIndex((p) => expected.has(p));
  return {
    question,
    picks,
    answerable: true,
    claimsFound: found.filter(Boolean).length,
    complete,
    reciprocalRank: firstHit === -1 ? 0 : 1 / (firstHit + 1),
    extra,
    correct: complete,
  };
}

export function evaluateSuite(bundle: Bundle, suite: Suite, setting: EvalSetting): QuestionScore[] {
  return suite.questions.map((q) => scoreQuestion(q, retrieve(bundle, q.text, setting.options).picks));
}

export function summarizeScores(setting: string, scores: QuestionScore[]): SettingSummary {
  const answerable = scores.filter((s) => s.answerable);
  const noAnswer = scores.filter((s) => !s.answerable);
  const mean = (xs: number[]) => (xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length);
  return {
    setting,
    answerable: answerable.length,
    complete: answerable.filter((s) => s.complete).length,
    meanRecall: mean(answerable.map((s) => s.claimsFound / s.question.claims.length)),
    mrr: mean(answerable.map((s) => s.reciprocalRank)),
    noAnswer: noAnswer.length,
    noAnswerCorrect: noAnswer.filter((s) => s.correct).length,
    answerableEmpty: answerable.filter((s) => s.picks.length === 0).length,
    extra: scores.reduce((n, s) => n + s.extra.length, 0),
  };
}

export function settingGrid(maxDocs: number, minScore: Record<Scoring, number>, threshold?: ThresholdScope): EvalSetting[] {
  const out: EvalSetting[] = [];
  for (const scoring of ['bigram', 'bm25'] as const)
    for (const fields of ['body', 'body+meta'] as const)
      for (const boostMeta of fields === 'body' ? [false] : [false, true])
        for (const followLinks of [false, true]) {
          const name = [fields === 'body' ? '본문' : '본문+메타', boostMeta ? '가산' : '', followLinks ? '링크' : '', scoring === 'bm25' ? 'BM25' : '']
            .filter(Boolean)
            .join('·');
          const scope = threshold === undefined ? {} : { threshold };
          out.push({ name, options: { fields, followLinks, maxDocs, minScore: minScore[scoring], boostMeta, scoring, ...scope } });
        }
  return out;
}

const pct = (n: number, d: number) => (d === 0 ? '-' : `${n}/${d} (${Math.round((n / d) * 100)}%)`);

export function summaryTable(summaries: SettingSummary[]): string {
  const lines = [
    '| 설정 | 근거 모두 찾음 | 평균 Recall | MRR | 답 없음 0개 선택 | 답 있는데 0개 | 불필요한 개념 |',
    '| --- | --- | --- | --- | --- | --- | --- |',
  ];
  for (const s of summaries)
    lines.push(
      `| ${s.setting} | ${pct(s.complete, s.answerable)} | ${s.meanRecall.toFixed(2)} | ${s.mrr.toFixed(2)} | ${pct(s.noAnswerCorrect, s.noAnswer)} | ${s.answerableEmpty} | ${s.extra} |`,
    );
  return lines.join('\n');
}

export function questionMatrix(settings: string[], byQuestion: QuestionScore[][]): string {
  const lines = [`| 질문 | 유형 | split | ${settings.join(' | ')} |`, `| --- | --- | --- | ${settings.map(() => '---').join(' | ')} |`];
  const count = byQuestion[0]?.length ?? 0;
  for (let i = 0; i < count; i++) {
    const q = byQuestion[0][i].question;
    const cells = byQuestion.map((scores) => {
      const s = scores[i];
      if (!s.answerable) return s.correct ? 'O' : `X(${s.picks.length})`;
      if (s.complete) return 'O';
      return s.claimsFound > 0 ? `△${s.claimsFound}/${q.claims.length}` : 'X';
    });
    lines.push(`| ${q.id} | ${q.types.join(',')} | ${q.split ?? ''} | ${cells.join(' | ')} |`);
  }
  return lines.join('\n');
}

export type RankSetting = { name: string; options: RankOptions };

export function rankGrid(): RankSetting[] {
  const out: RankSetting[] = [];
  for (const scoring of ['bigram', 'bm25'] as const)
    for (const fields of ['body', 'body+meta'] as const)
      out.push({ name: `${fields === 'body' ? '본문' : '본문+메타'}·${scoring === 'bm25' ? 'BM25' : '겹친 수'}`, options: { fields, scoring } });
  return out;
}

export function evaluateRanking(bundle: Bundle, suite: Suite, setting: RankSetting, maxDocs: number): QuestionScore[] {
  return suite.questions
    .filter((q) => q.claims.length > 0)
    .map((q) => scoreQuestion(q, rankMatches(bundle, q.text, setting.options).slice(0, maxDocs)));
}

export type RankRow = { setting: string; scope: string; summary: SettingSummary };

export function rankRows(bundle: Bundle, suite: Suite, maxDocs: number, scopes: (SplitName | undefined)[]): RankRow[] {
  const rows: RankRow[] = [];
  for (const setting of rankGrid()) {
    const scores = evaluateRanking(bundle, suite, setting, maxDocs);
    for (const scope of scopes) {
      const scoped = scope === undefined ? scores : scores.filter((s) => s.question.split === scope);
      rows.push({ setting: setting.name, scope: scope ?? '전체', summary: summarizeScores(setting.name, scoped) });
    }
  }
  return rows;
}

export function rankTable(rows: RankRow[]): string {
  const lines = ['| 점수 방식·필드 | 범위 | 근거 모두 찾음 | 평균 Recall | MRR |', '| --- | --- | --- | --- | --- |'];
  for (const { setting, scope, summary: s } of rows)
    lines.push(`| ${setting} | ${scope} | ${pct(s.complete, s.answerable)} | ${s.meanRecall.toFixed(2)} | ${s.mrr.toFixed(2)} |`);
  return lines.join('\n');
}

const steps = (count: number, unit: number) => Array.from({ length: count }, (_, i) => (i * Math.round(unit * 100)) / 100);

export const CURVE_THRESHOLDS: Record<Scoring, number[]> = { bigram: steps(9, 1), bm25: steps(13, 0.05) };

export type CurvePoint = { minScore: number; summary: SettingSummary; picks: number };

export function thresholdCurve(bundle: Bundle, suite: Suite, options: Options, thresholds: number[]): CurvePoint[] {
  return thresholds.map((minScore) => {
    const scores = evaluateSuite(bundle, suite, { name: String(minScore), options: { ...options, minScore } });
    return { minScore, summary: summarizeScores(String(minScore), scores), picks: scores.reduce((n, s) => n + s.picks.length, 0) };
  });
}

export function curveTable(points: CurvePoint[]): string {
  const lines = [
    '| 기준 | 답 없음 0개 선택 | 답 있는데 0개 | 근거 모두 찾음 | 평균 Recall | MRR | 고른 개념 합계 |',
    '| --- | --- | --- | --- | --- | --- | --- |',
  ];
  for (const { minScore, summary: s, picks } of points)
    lines.push(
      `| ${minScore} | ${pct(s.noAnswerCorrect, s.noAnswer)} | ${s.answerableEmpty}/${s.answerable} | ${pct(s.complete, s.answerable)} | ${s.meanRecall.toFixed(2)} | ${s.mrr.toFixed(2)} | ${picks} |`,
    );
  return lines.join('\n');
}

export type Outcome = 'pass' | 'partial' | 'fail';

export function outcomeOf(score: QuestionScore): Outcome {
  if (score.correct) return 'pass';
  return score.answerable && score.claimsFound > 0 ? 'partial' : 'fail';
}

export type TypeSummary = { type: string; total: number; pass: number };

export function summarizeByType(scores: QuestionScore[]): TypeSummary[] {
  const types = [...new Set(scores.flatMap((s) => s.question.types))];
  return types.map((type) => {
    const of = scores.filter((s) => s.question.types.includes(type));
    return { type, total: of.length, pass: of.filter((s) => s.correct).length };
  });
}

export type OutcomeMap = Record<string, Outcome>;

export function outcomesOf(scores: QuestionScore[]): OutcomeMap {
  return Object.fromEntries(scores.map((s) => [s.question.id, outcomeOf(s)]));
}

const RANK: Record<Outcome, number> = { fail: 0, partial: 1, pass: 2 };

export type OutcomeDiff = { improved: string[]; worsened: string[]; missing: string[] };

export function diffOutcomes(before: OutcomeMap, after: OutcomeMap): OutcomeDiff {
  const improved: string[] = [];
  const worsened: string[] = [];
  const missing: string[] = [];
  for (const [id, now] of Object.entries(after)) {
    const was = before[id];
    if (was === undefined) missing.push(id);
    else if (RANK[now] > RANK[was]) improved.push(id);
    else if (RANK[now] < RANK[was]) worsened.push(id);
  }
  return { improved, worsened, missing };
}

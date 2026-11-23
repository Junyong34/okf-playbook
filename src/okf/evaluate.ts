import type { Bundle } from './types.ts';
import { retrieve, type Options, type Pick } from './retrieve.ts';
import type { Suite, SuiteQuestion } from './suite.ts';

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

export function scoreQuestion(question: SuiteQuestion, picks: Pick[]): QuestionScore {
  const paths = picks.map((p) => p.path);
  const expected = new Set(question.claims.flatMap((c) => c.paths));
  const extra = paths.filter((p) => !expected.has(p));
  if (question.claims.length === 0) {
    return { question, picks, answerable: false, claimsFound: 0, complete: false, reciprocalRank: 0, extra, correct: picks.length === 0 };
  }
  const found = question.claims.map((c) => c.paths.some((p) => paths.includes(p)));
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

export function settingGrid(maxDocs: number, minScore: number): EvalSetting[] {
  const out: EvalSetting[] = [];
  for (const fields of ['body', 'body+meta'] as const)
    for (const boostMeta of fields === 'body' ? [false] : [false, true])
      for (const followLinks of [false, true]) {
        const name = [fields === 'body' ? '본문' : '본문+메타', boostMeta ? '가산' : '', followLinks ? '링크' : ''].filter(Boolean).join('·');
        out.push({ name, options: { fields, followLinks, maxDocs, minScore, boostMeta } });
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

export function describeOptions(options: Options): string {
  return [
    options.fields === 'body' ? '본문' : '본문+메타',
    options.boostMeta && options.fields === 'body+meta' ? '가산' : '',
    options.followLinks ? '링크' : '',
    `상한 ${options.maxDocs}`,
    `기준 ${options.minScore}`,
  ]
    .filter(Boolean)
    .join('·');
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

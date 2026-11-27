import { readFile } from 'node:fs/promises';
import { loadBundle } from '../src/okf/load.ts';
import { orExit, parseSearchFlags, settingsFor } from '../src/okf/args.ts';
import { bundleIdOf, describeSetting, gridThresholds, withScoring } from '../src/okf/search-settings.ts';
import { parseSuite, type SplitName } from '../src/okf/suite.ts';
import { CURVE_THRESHOLDS, curveTable, evaluateSuite, questionMatrix, rankRows, rankTable, settingGrid, summarizeScores, summaryTable, thresholdCurve } from '../src/okf/evaluate.ts';

const usage =
  'pnpm eval evals/<번들>.yaml [--max N] [--min N] [--scoring bigram|bm25] [--threshold concept|question] [--k1 N] [--b N] [--split tune|holdout] [--rank-only] [--curve [--fields body|body+meta] [--no-links] [--boost-meta]]';
const flags = orExit(
  parseSearchFlags(process.argv.slice(2), {
    noDir: true,
    extra: { split: { type: 'string' }, 'rank-only': { type: 'boolean', default: false }, curve: { type: 'boolean', default: false } },
  }),
  usage,
);
const values = flags.extra;
const file = flags.positionals[0];
if (!file) {
  console.error(`평가셋 파일을 지정하세요\n사용법: ${usage}`);
  process.exit(2);
}
if (values.split !== undefined && values.split !== 'tune' && values.split !== 'holdout') {
  console.error(`--split은 tune 또는 holdout: ${values.split}`);
  process.exit(2);
}
const { fields: curveFields, followLinks: curveLinks, boostMeta: curveBoost } = flags.overrides;
if ((curveFields !== undefined || curveLinks !== undefined || curveBoost !== undefined) && !values.curve) {
  console.error(`--fields·--no-links·--boost-meta는 --curve와 함께 쓴다\n사용법: ${usage}`);
  process.exit(2);
}

const { suite, issues } = parseSuite(await readFile(file, 'utf8'));
if (!suite) {
  for (const i of issues) console.error(`${i.level} ${i.where} ${i.message}`);
  process.exit(1);
}
const split = values.split as SplitName | undefined;
const questions = split ? suite.questions.filter((q) => q.split === split) : suite.questions;
const scoped = { ...suite, questions };
const bundle = await loadBundle(suite.bundle);
const options = orExit(settingsFor(bundleIdOf(suite.bundle), flags.overrides), usage);
const { maxDocs } = options;

if (values['rank-only'] || values.curve) {
  const header = `${file} → ${suite.bundle}, 질문 ${questions.length}개${split ? ` (split ${split})` : ''}`;
  if (values['rank-only']) {
    const scopes = split ? [split] : [undefined, ...(['tune', 'holdout'] as const).filter((sp) => questions.some((q) => q.split === sp))];
    console.log(`${header}, 순위만: 일치 1개 이상인 개념을 본문 점수순으로 상위 ${maxDocs}개 (기준·가산·링크 없음, 답 있는 질문만)\n`);
    console.log(rankTable(rankRows(bundle, scoped, maxDocs, scopes)));
  }
  if (values.curve) {
    for (const scoring of ['bigram', 'bm25'] as const) {
      const curveOptions = { ...withScoring(options, scoring), minScore: 0 };
      const unit = scoring === 'bm25' ? '일치율' : '총점';
      if (values['rank-only'] || scoring === 'bm25') console.log('');
      console.log(`${header}, 기준 곡선 (${unit}): ${describeSetting(curveOptions)}·상한 ${maxDocs}\n`);
      console.log(curveTable(thresholdCurve(bundle, scoped, curveOptions, CURVE_THRESHOLDS[scoring])));
    }
  }
  process.exit(0);
}

const thresholds = gridThresholds(options);
const settings = settingGrid(maxDocs, thresholds, options.threshold);
const results = settings.map((s) => evaluateSuite(bundle, scoped, s));

console.log(`${file} → ${suite.bundle}, 질문 ${questions.length}개${split ? ` (split ${split})` : ''}, 상한 ${maxDocs}, 기준 ${thresholds.bigram} (BM25 일치율 ${thresholds.bm25})${options.threshold === 'question' ? ', 기준은 질문 판정에만' : ''}\n`);
console.log(summaryTable(settings.map((s, i) => summarizeScores(s.name, results[i]))));
console.log('\nO 필요한 근거를 모두 찾음 · △n/m 주장 m개 중 n개 · X 못 찾음 · X(n) 답 없는 질문인데 n개를 고름\n');
console.log(questionMatrix(settings.map((s) => s.name), results));

import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { loadBundle } from '../src/okf/load.ts';
import { DEFAULT_OPTIONS } from '../src/okf/retrieve.ts';
import { parseSuite, type SplitName } from '../src/okf/suite.ts';
import { evaluateSuite, questionMatrix, settingGrid, summarizeScores, summaryTable } from '../src/okf/evaluate.ts';

const usage = 'pnpm eval evals/<번들>.yaml [--max N] [--min N] [--split tune|holdout]';
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    max: { type: 'string', default: String(DEFAULT_OPTIONS.maxDocs) },
    min: { type: 'string', default: String(DEFAULT_OPTIONS.minScore) },
    split: { type: 'string' },
  },
});
const file = positionals[0];
const maxDocs = Number(values.max);
const minScore = Number(values.min);
if (!file || !Number.isInteger(maxDocs) || maxDocs < 1 || !Number.isInteger(minScore) || minScore < 0) {
  console.error(usage);
  process.exit(2);
}
if (values.split !== undefined && values.split !== 'tune' && values.split !== 'holdout') {
  console.error(`--split은 tune 또는 holdout: ${values.split}`);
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
const settings = settingGrid(maxDocs, minScore);
const results = settings.map((s) => evaluateSuite(bundle, scoped, s));

console.log(`${file} → ${suite.bundle}, 질문 ${questions.length}개${split ? ` (split ${split})` : ''}, 상한 ${maxDocs}, 기준 ${minScore}\n`);
console.log(summaryTable(settings.map((s, i) => summarizeScores(s.name, results[i]))));
console.log('\nO 필요한 근거를 모두 찾음 · △n/m 주장 m개 중 n개 · X 못 찾음 · X(n) 답 없는 질문인데 n개를 고름\n');
console.log(questionMatrix(settings.map((s) => s.name), results));

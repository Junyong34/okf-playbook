import { readFile } from 'node:fs/promises';
import { loadBundle } from '../src/okf/load.ts';
import { checkSuitePaths, parseSuite, summarizeSuite } from '../src/okf/suite.ts';

const file = process.argv[2];
if (!file) {
  console.error('평가셋 파일을 입력하세요: pnpm check-suite evals/knowledge.yaml');
  process.exit(2);
}
const { suite, issues } = parseSuite(await readFile(file, 'utf8'));
const all = suite ? [...issues, ...checkSuitePaths(suite, await loadBundle(suite.bundle))] : issues;

const TAG = { error: 'ERROR', warning: 'WARN ' } as const;
for (const i of all) console.log(`${TAG[i.level]} ${i.where}  ${i.message}`);
if (suite) console.log(['', `${file} → ${suite.bundle}`, ...summarizeSuite(suite)].join('\n'));
const errors = all.filter((i) => i.level === 'error').length;
console.log(`\n오류 ${errors}개, 경고 ${all.length - errors}개`);
process.exitCode = errors > 0 ? 1 : 0;

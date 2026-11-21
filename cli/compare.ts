import { loadBundle } from '../src/okf/load.ts';
import { searchArgsOrExit } from '../src/okf/args.ts';
import { compare, QUESTIONS, settings, summarize, toMarkdown } from '../src/okf/compare.ts';

const { options, dir } = searchArgsOrExit(process.argv.slice(2), 'pnpm compare [--max N] [--min N] [--boost-meta] [--dir bundles/knowledge]', { fixedSetting: true });
const { maxDocs, minScore, boostMeta } = options;

const rows = compare(await loadBundle(dir), QUESTIONS, settings(maxDocs, minScore, boostMeta));
console.log(`설정 공통: max=${maxDocs} min=${minScore} boost-meta=${boostMeta ? 'on' : 'off'}\n`);
console.log(toMarkdown(rows));
console.log('');
console.log(summarize(rows));

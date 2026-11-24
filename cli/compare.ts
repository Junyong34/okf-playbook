import { loadBundle } from '../src/okf/load.ts';
import { searchArgsOrExit } from '../src/okf/args.ts';
import { scoringLabel } from '../src/okf/search-settings.ts';
import { compare, QUESTIONS, settings, summarize, toMarkdown } from '../src/okf/compare.ts';

const { options, dir } = searchArgsOrExit(process.argv.slice(2), 'pnpm compare [--max N] [--min N] [--boost-meta] [--scoring bigram|bm25] [--k1 N] [--b N] [--dir bundles/knowledge]', { fixedSetting: true });
const { maxDocs, minScore, boostMeta, scoring, k1, b } = options;
const scoringOptions = { scoring, ...(k1 === undefined ? {} : { k1 }), ...(b === undefined ? {} : { b }) };

const rows = compare(await loadBundle(dir), QUESTIONS, settings(maxDocs, minScore, boostMeta, scoringOptions));
console.log(`설정 공통: max=${maxDocs} min=${minScore} boost-meta=${boostMeta ? 'on' : 'off'}${scoring === 'bm25' ? ` scoring=${scoringLabel(options)}` : ''}\n`);
console.log(toMarkdown(rows));
console.log('');
console.log(summarize(rows));

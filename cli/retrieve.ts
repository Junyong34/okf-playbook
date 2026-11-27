import { loadBundle } from '../src/okf/load.ts';
import { searchArgsOrExit } from '../src/okf/args.ts';
import { ask } from '../src/okf/ask.ts';
import { formatAssessment } from '../src/okf/trust.ts';
import { formatScore } from '../src/okf/retrieve.ts';
import { scoringLabel } from '../src/okf/search-settings.ts';

const { options, dir, now, positionals } = searchArgsOrExit(process.argv.slice(2), 'pnpm retrieve "할인 상품을 반품할 수 있나요?" [--fields body|body+meta] [--no-links] [--max N] [--min N] [--boost-meta] [--scoring bigram|bm25] [--threshold concept|question] [--k1 N] [--b N] [--dir 번들] [--now ISO시각]');
const question = positionals.join(' ');
if (!question) {
  console.error('질문을 입력하세요: pnpm retrieve "할인 상품을 반품할 수 있나요?"');
  process.exit(2);
}
const r = ask(await loadBundle(dir), question, options, now);

console.log(`질문: ${question}`);
console.log(`설정: fields=${options.fields} links=${options.followLinks ? 'on' : 'off'} max=${options.maxDocs} min=${options.minScore} boost-meta=${options.boostMeta ? 'on' : 'off'} scoring=${scoringLabel(options)}${options.threshold === 'question' ? ' threshold=question' : ''} now=${now.toISOString()}\n`);
if (r.picks.length === 0) console.log('고른 개념 없음: 번들에서 근거를 찾지 못했다.');
for (const p of r.picks) {
  if (p.via === 'keyword') {
    const extra = [p.metaMatched ? `title·tags 가산: ${p.metaMatched.join(', ')}` : '', p.topic ? `주제 가산 +1: ${p.topic}` : ''].filter(Boolean);
    console.log(`[키워드] ${p.path}  점수 ${formatScore(p.score)}${p.ratio === undefined ? '' : ` (일치율 ${p.ratio.toFixed(2)})`}  일치: ${p.matched.join(', ')}${extra.length ? `  (${extra.join(' / ')})` : ''}`);
  }
  else console.log(`[링크]   ${p.path}  ← ${p.from}의 링크`);
  for (const line of formatAssessment(p.assessment)) console.log(`         ${line}`);
  if (p.replacement) {
    const r = p.replacement;
    const where = r.target === null ? '번들 밖' : r.concept ? r.target : `${r.target}, 번들의 개념이 아님`;
    console.log(`         대체 개념: ${where}`);
  }
}
for (const w of r.warnings) console.log(`WARN ${w}`);

import { loadBundle } from '../src/okf/load.ts';
import { searchArgsOrExit } from '../src/okf/args.ts';
import { ask } from '../src/okf/ask.ts';

const { options, dir, now, positionals } = searchArgsOrExit(process.argv.slice(2), 'pnpm prompt "질문" [--fields body|body+meta] [--no-links] [--max N] [--min N] [--now ISO시각]');
const question = positionals.join(' ');
if (!question) {
  console.error('질문을 입력하세요: pnpm prompt "할인 상품을 반품할 수 있나요?"');
  process.exit(2);
}
console.log(ask(await loadBundle(dir), question, options, now).prompt);

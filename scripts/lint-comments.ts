import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

export type Comment = { start: number; end: number; line: number; endLine: number; text: string };

const SCOPE = /^(src|cli|server|shared|tests|scripts|web\/src)\/.*\.(ts|tsx|css)$|^web\/vite\.config\.ts$/;
const BASELINE = 'scripts/comment-baseline.json';
const REGEX_PREFIX = /[(,=:[!&|?{};+\-*%<>~^]$|^$|\b(return|typeof|case|do|else|in|of|void|yield|await|delete|throw|new)$/;
const DIRECTIVE = /^\/\/\/\s*<reference\s|^\/\/\s*@ts-expect-error\b|^\/\*\*?\s*@vite-ignore\s*\*\/$/;

export function findComments(source: string, css = false): Comment[] {
  const comments: Comment[] = [];
  const braces: ('code' | 'template')[] = [];
  let line = 1;
  let i = 0;
  let lastToken = '';

  const advance = (to: number) => {
    for (; i < to; i++) if (source[i] === '\n') line++;
  };

  const scanTemplate = () => {
    advance(i + 1);
    while (i < source.length) {
      const c = source[i];
      if (c === '\\') advance(i + 2);
      else if (c === '`') return advance(i + 1);
      else if (c === '$' && source[i + 1] === '{') {
        braces.push('template');
        return advance(i + 2);
      } else advance(i + 1);
    }
  };

  while (i < source.length) {
    const c = source[i];
    const next = source[i + 1];
    if (c === '/' && next === '/' && !css) {
      const newline = source.indexOf('\n', i);
      const end = newline === -1 ? source.length : newline;
      comments.push({ start: i, end, line, endLine: line, text: source.slice(i, end) });
      advance(end);
    } else if (c === '/' && next === '*') {
      const start = i;
      const startLine = line;
      const close = source.indexOf('*/', i + 2);
      const end = close === -1 ? source.length : close + 2;
      advance(end);
      comments.push({ start, end, line: startLine, endLine: line, text: source.slice(start, end) });
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < source.length && source[j] !== c && source[j] !== '\n') j += source[j] === '\\' ? 2 : 1;
      advance(j + 1);
      lastToken = 'str';
    } else if (c === '`' && !css) {
      scanTemplate();
      lastToken = 'str';
    } else if (c === '/' && !css && REGEX_PREFIX.test(lastToken)) {
      let j = i + 1;
      let inClass = false;
      while (j < source.length && source[j] !== '\n') {
        if (source[j] === '\\') j++;
        else if (source[j] === '[') inClass = true;
        else if (source[j] === ']') inClass = false;
        else if (source[j] === '/' && !inClass) break;
        j++;
      }
      advance(j + 1);
      lastToken = 'regex';
    } else if (c === '{') {
      braces.push('code');
      advance(i + 1);
      lastToken = '{';
    } else if (c === '}') {
      if (braces.pop() === 'template') {
        i--;
        scanTemplate();
        lastToken = 'str';
      } else {
        advance(i + 1);
        lastToken = '}';
      }
    } else if (/\s/.test(c)) {
      advance(i + 1);
    } else if (/[\w$]/.test(c)) {
      let j = i;
      while (j < source.length && /[\w$]/.test(source[j])) j++;
      lastToken = source.slice(i, j);
      advance(j);
    } else {
      lastToken = c;
      advance(i + 1);
    }
  }
  return comments.filter((comment) => !DIRECTIVE.test(comment.text.trim()));
}

export function stripComments(source: string, css = false): string {
  let out = source;
  for (const { start, end } of findComments(source, css).reverse()) {
    const lineStart = out.lastIndexOf('\n', start - 1) + 1;
    const newline = out.indexOf('\n', end);
    const lineEnd = newline === -1 ? out.length : newline;
    const before = out.slice(lineStart, start);
    const after = out.slice(end, lineEnd);
    if (before.trim() === '' && after.trim() === '') {
      out = out.slice(0, lineStart) + out.slice(newline === -1 ? lineEnd : lineEnd + 1);
    } else if (after.trim() === '') {
      out = out.slice(0, lineStart) + before.trimEnd() + out.slice(lineEnd);
    } else {
      const gap = before.endsWith(' ') && after.startsWith(' ') ? 1 : 0;
      out = out.slice(0, start - gap) + out.slice(end);
    }
  }
  return out.replace(/\n[ \t]*\n(?:[ \t]*\n)+/g, '\n\n').replace(/^\s*\n/, '');
}

const isCss = (file: string) => file.endsWith('.css');

function scopedFiles(): string[] {
  return execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' })
    .split('\n')
    .filter((file) => SCOPE.test(file) && existsSync(file));
}

function countComments(): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const file of scopedFiles()) {
    const n = findComments(readFileSync(file, 'utf8'), isCss(file)).length;
    if (n > 0) counts[file] = n;
  }
  return counts;
}

function readBaseline(): Record<string, number> {
  return existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, 'utf8')) : {};
}

function list(files: string[]) {
  for (const file of files.length > 0 ? files : scopedFiles()) {
    for (const { line, endLine, text } of findComments(readFileSync(file, 'utf8'), isCss(file))) {
      console.log(`${file}:${line}${endLine > line ? `-${endLine}` : ''}\t${text}`);
    }
  }
}

function strip(files: string[]) {
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    const stripped = stripComments(source, isCss(file));
    if (stripped !== source) writeFileSync(file, stripped);
  }
}

function update() {
  const counts = countComments();
  const sorted = Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(BASELINE, `${JSON.stringify(sorted, null, 2)}\n`);
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  console.log(`baseline 갱신: 파일 ${Object.keys(counts).length}개, 주석 ${total}개`);
}

function check() {
  const counts = countComments();
  const baseline = readBaseline();
  const grown = Object.entries(counts).filter(([file, n]) => n > (baseline[file] ?? 0));
  const shrunk = Object.entries(baseline).filter(([file, n]) => (counts[file] ?? 0) < n);

  for (const [file, n] of grown) {
    console.error(`${file}: 주석 ${n}개, 허용 ${baseline[file] ?? 0}개. 이름·타입·테스트로 드러내고, 결정은 docs/adr/에 적는다.`);
  }
  if (grown.length > 0) {
    console.error('\n주석 보기: pnpm lint:comments --list <파일>');
    process.exit(1);
  }
  if (shrunk.length > 0) {
    console.error(`주석이 줄어든 파일 ${shrunk.length}개. pnpm lint:comments --update로 baseline을 낮춘다.`);
    process.exit(1);
  }
  console.log('lint:comments 통과');
}

if (import.meta.main) {
  const [mode, ...files] = process.argv.slice(2);
  if (mode === '--list') list(files);
  else if (mode === '--strip') strip(files);
  else if (mode === '--update') update();
  else check();
}

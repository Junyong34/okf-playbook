import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findComments, stripComments } from '../scripts/lint-comments.ts';

const texts = (source: string, css = false) => findComments(source, css).map((c) => c.text);

test('문자열·템플릿·정규식 안의 // 와 /* 는 주석이 아니다', () => {
  const source = [
    "const url = 'https://example.com/*x*/';",
    'const t = `a // ${"b /* c */"} ${{ d: 1 }.d} //`;',
    'const re = /\\/\\/[^/]*/g;',
    'const half = total / 2 / count;',
    'const tag = `${a}`; // 진짜 주석',
  ].join('\n');
  assert.deepEqual(texts(source), ['// 진짜 주석']);
});

test('줄 주석·블록 주석과 줄 번호를 찾는다', () => {
  const found = findComments('// a\nconst x = 1; /* b\nc */\n');
  assert.deepEqual(found.map(({ line, endLine, text }) => ({ line, endLine, text })), [
    { line: 1, endLine: 1, text: '// a' },
    { line: 2, endLine: 3, text: '/* b\nc */' },
  ]);
});

test('도구 지시문은 주석으로 세지 않는다', () => {
  const source = '/// <reference types="vite/client" />\n// @ts-expect-error 타입 없음\nimport(/* @vite-ignore */ x);\n';
  assert.deepEqual(texts(source), []);
});

test('CSS는 블록 주석만 본다', () => {
  assert.deepEqual(texts('a { background: url(//cdn/x.png); } /* 순서 */', true), ['/* 순서 */']);
});

test('지우면 줄 전체·줄 끝·줄 가운데 주석이 사라지고 빈 줄은 하나로 줄어든다', () => {
  const source = [
    '// 머리말',
    '',
    'const a = 1; // 끝',
    '',
    '// ── 구역 ──',
    '',
    'try { f(); } catch { /* 무시 */ }',
    '',
  ].join('\n');
  assert.equal(stripComments(source), 'const a = 1;\n\ntry { f(); } catch { }\n');
});

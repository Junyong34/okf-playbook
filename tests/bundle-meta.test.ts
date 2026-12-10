import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readBundleMeta } from '../src/okf/bundle-meta.ts';
import { loadBundle } from '../src/okf/load.ts';
import type { Bundle } from '../src/okf/types.ts';

describe('readBundleMeta', () => {
  test('index.md의 okf_version, title, description을 읽는다', () => {
    const bundle: Bundle = new Map([
      ['index.md', '---\nokf_version: "0.3"\ntitle: 테스트 번들\ndescription: 설명입니다.\n---\n\n# 목차\n'],
    ]);
    assert.deepEqual(readBundleMeta(bundle), {
      okfVersion: '0.3',
      title: '테스트 번들',
      description: '설명입니다.',
    });
  });

  test('title·description이 없으면 빈 문자열을 돌려준다', () => {
    const bundle: Bundle = new Map([['index.md', '---\nokf_version: "0.3"\n---\n']]);
    assert.deepEqual(readBundleMeta(bundle), {
      okfVersion: '0.3',
      title: '',
      description: '',
    });
  });

  test('index.md나 okf_version이 없으면 null을 돌려준다', () => {
    assert.equal(readBundleMeta(new Map()), null);
    assert.equal(readBundleMeta(new Map([['index.md', '---\ntitle: 없음\n---\n']])), null);
  });

  test('실제 bundles/knowledge 메타를 읽는다', async () => {
    const bundle = await loadBundle('bundles/knowledge');
    const meta = readBundleMeta(bundle);
    assert.ok(meta);
    assert.equal(meta.okfVersion, '0.3');
    assert.ok(meta.title.length > 0);
  });
});

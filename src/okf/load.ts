import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import type { Bundle } from './types.ts';
import { isMarkdown } from './concept.ts';

export async function loadBundle(root: string): Promise<Bundle> {
  const bundle: Bundle = new Map();
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const abs = join(entry.parentPath, entry.name);
    const key = relative(root, abs).split(sep).join('/');
    if (key.split('/').some((part) => part.startsWith('.'))) continue;
    bundle.set(key, isMarkdown(key) ? await readFile(abs, 'utf8') : '');
  }
  return bundle;
}

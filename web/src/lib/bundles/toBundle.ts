import type { Bundle } from '@okf/types.ts';

export function bundleKey(globKey: string, root: string): string | null {
  const marker = `/${root}/`;
  const at = globKey.indexOf(marker);
  if (at === -1) return null;
  const key = globKey.slice(at + marker.length);
  if (key === '' || key.split('/').some((part) => part.startsWith('.'))) return null;
  return key;
}

export function toBundle(root: string, documents: Record<string, string>, assetKeys: readonly string[]): Bundle {
  const entries: [string, string][] = [];
  for (const [globKey, text] of Object.entries(documents)) {
    const key = bundleKey(globKey, root);
    if (key !== null) entries.push([key, text]);
  }
  for (const globKey of assetKeys) {
    const key = bundleKey(globKey, root);
    if (key !== null) entries.push([key, '']);
  }
  entries.sort(([a], [b]) => a.localeCompare(b));
  return new Map(entries);
}

import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBundleMeta } from '../src/okf/bundle-meta.ts';
import { loadBundle } from '../src/okf/load.ts';
import type { Bundle } from '../src/okf/types.ts';

export const DEFAULT_BUNDLES_DIR = fileURLToPath(new URL('../bundles', import.meta.url));

export function isValidBundleId(id: string): boolean {
  return /^[a-zA-Z0-9_-]+$/.test(id);
}

export async function loadAllowedBundle(bundlesDir: string, bundleId: string): Promise<Bundle | null> {
  if (!isValidBundleId(bundleId)) return null;
  let entries;
  try {
    entries = await readdir(bundlesDir, { withFileTypes: true });
  } catch {
    return null;
  }
  if (!entries.some((entry) => entry.isDirectory() && entry.name === bundleId)) return null;
  const bundle = await loadBundle(join(bundlesDir, bundleId));
  if (readBundleMeta(bundle) === null) return null;
  return bundle;
}

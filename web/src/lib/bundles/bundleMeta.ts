import type { Bundle } from '@okf/types.ts';
import { bundleVersion, frontmatterData, isBlank, readBundleFile } from '@okf/concept.ts';

export type BundleMeta = { okfVersion: string; title: string; description: string };

export function readBundleMeta(bundle: Bundle): BundleMeta | null {
  const okfVersion = bundleVersion(bundle);
  if (okfVersion === null) return null;
  const index = readBundleFile(bundle, 'index.md');
  const fm = (index && frontmatterData(index)) ?? {};
  const text = (v: unknown) => (isBlank(v) ? '' : String(v));
  return { okfVersion, title: text(fm.title), description: text(fm.description) };
}

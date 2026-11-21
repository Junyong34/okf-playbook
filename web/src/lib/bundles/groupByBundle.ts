export type BundleFiles = {
  id: string;
  root: string;
  documents: Record<string, string>;
  assetKeys: string[];
};

export function bundleIdOf(globKey: string, bundlesDir: string): string | null {
  const marker = `/${bundlesDir}/`;
  const at = globKey.indexOf(marker);
  if (at === -1) return null;
  const rest = globKey.slice(at + marker.length).split('/');
  if (rest.length < 2 || rest[0] === '' || rest[0].startsWith('.')) return null;
  return rest[0];
}

export function groupByBundle(
  bundlesDir: string,
  documents: Record<string, string>,
  assetKeys: readonly string[],
): BundleFiles[] {
  const groups = new Map<string, BundleFiles>();
  const groupOf = (id: string) => {
    let group = groups.get(id);
    if (!group) {
      group = { id, root: `${bundlesDir}/${id}`, documents: {}, assetKeys: [] };
      groups.set(id, group);
    }
    return group;
  };
  for (const [key, text] of Object.entries(documents)) {
    const id = bundleIdOf(key, bundlesDir);
    if (id !== null) groupOf(id).documents[key] = text;
  }
  for (const key of assetKeys) {
    const id = bundleIdOf(key, bundlesDir);
    if (id !== null) groupOf(id).assetKeys.push(key);
  }
  return [...groups.values()];
}

export function orderBundleIds(ids: readonly string[], preferred: readonly string[]): string[] {
  const rank = (id: string) => {
    const i = preferred.indexOf(id);
    return i === -1 ? Number.POSITIVE_INFINITY : i;
  };
  return [...ids].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

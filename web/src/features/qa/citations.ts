export type CitationSource = { title: string };

const CITATION_GROUP = /\[([^\]]+?\.md(?:\s*,\s*[^\]]+?\.md)*)\](?!\()/g;

export type NormalizeOptions = { keepOnly?: readonly string[] };

export function normalizeCitations(answer: string, options: NormalizeOptions = {}): string {
  const keep = options.keepOnly ? new Set(options.keepOnly) : null;
  const out = answer.replace(CITATION_GROUP, (_whole, group: string) =>
    group
      .split(',')
      .map((path) => path.trim().replace(/^\/+/, ''))
      .filter((path) => keep === null || keep.has(path))
      .map((path) => `[${path}]`)
      .join(''),
  );
  return keep === null ? out : out.replace(/[ \t]+(?=[.,!?]|$)/gm, '');
}

export function citationSources(
  providedPaths: readonly string[],
  titleOf: (path: string) => string | undefined,
): Record<string, CitationSource> {
  return Object.fromEntries(providedPaths.map((path) => [path, { title: titleOf(path) || path }]));
}

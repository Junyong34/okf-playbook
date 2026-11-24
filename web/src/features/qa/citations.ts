import { citationGroupPaths, citationPattern } from '../../../../src/okf/answer.ts';

export type CitationSource = { title: string };

export type NormalizeOptions = { keepOnly?: readonly string[] };

export function normalizeCitations(answer: string, options: NormalizeOptions = {}): string {
  const keep = options.keepOnly ? new Set(options.keepOnly) : null;
  const out = answer.replace(citationPattern(), (_whole, group: string) =>
    citationGroupPaths(group)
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

export type Bundle = Map<string, string>;

export type Level = 'error' | 'warning' | 'info';

export type Rule =
  | 'yaml-parse'
  | 'not-a-concept'
  | 'index-frontmatter'
  | 'missing-root-index'
  | 'missing-okf-version'
  | 'unquoted-version'
  | 'bad-license'
  | 'log-frontmatter'
  | 'log-date-heading'
  | 'log-order'
  | 'unquoted-value'
  | 'tags-not-list'
  | 'unknown-status'
  | 'superseded-without-deprecated'
  | 'bad-generated'
  | 'bad-actor'
  | 'incomplete-verified'
  | 'bad-timestamp'
  | 'date-only-trust-time'
  | 'bad-usage-window'
  | 'usage-count-window'
  | 'missing-source-resource'
  | 'duplicate-source-id'
  | 'unknown-footnote'
  | 'missing-path-target'
  | 'legacy-path'
  | 'stale-verification'
  | 'stale-concept'
  | 'unprefixed-extension-key'
  | 'broken-link'
  | 'link-outside-bundle'
  | 'team/relative-links';

export type Issue = {
  level: Level;
  rule: Rule;
  file: string;
  message: string;
};

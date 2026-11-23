import { parseSuite, type Suite, type SuiteIssue } from '@okf/suite.ts';

const SUITE_FILES: Record<string, string> = import.meta.glob<string>('../../../evals/*.yaml', {
  query: '?raw',
  import: 'default',
  eager: true,
});

export type LoadedSuite = { file: string; suite: Suite | null; issues: SuiteIssue[] };

export const SUITES: LoadedSuite[] = Object.entries(SUITE_FILES).map(([key, text]) => ({
  file: key.replace(/^(\.\.\/)+/, ''),
  ...parseSuite(text),
}));

export function suiteForBundle(root: string): LoadedSuite | undefined {
  return SUITES.find((s) => s.suite?.bundle === root);
}

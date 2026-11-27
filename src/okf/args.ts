import { parseArgs, type ParseArgsOptionsConfig } from 'node:util';
import type { Options } from './retrieve.ts';
import { bundleIdOf, checkSettings, DEFAULT_OPTIONS, resolveSettings, type SettingsField } from './search-settings.ts';

export type SearchFlags = {
  overrides: Partial<Options>;
  dir: string;
  now: Date;
  positionals: string[];
  extra: Record<string, string | boolean | undefined>;
};

export type SearchArgs = Omit<SearchFlags, 'overrides'> & { options: Options };

export type Parsed<T> = { ok: true; args: T } | { ok: false; error: string };

export type ParsedArgs = Parsed<SearchArgs>;

export type ParseConfig = {
  fixedSetting?: boolean;
  noDir?: boolean;
  extra?: ParseArgsOptionsConfig;
};

export const DEFAULT_BUNDLE_DIR = 'bundles/knowledge';

const FLAG: Record<SettingsField, string> = { maxDocs: '--max(상한)', minScore: '--min(기준)', k1: '--k1', b: '--b' };

const INTEGER = /^\d+$/;
const DECIMAL = /^\d+(\.\d+)?$/;

export function parseSearchFlags(argv: string[], config: ParseConfig = {}): Parsed<SearchFlags> {
  const base: ParseArgsOptionsConfig = {
    max: { type: 'string' },
    min: { type: 'string' },
    scoring: { type: 'string' },
    k1: { type: 'string' },
    b: { type: 'string' },
    now: { type: 'string' },
    'boost-meta': { type: 'boolean', default: false },
  };
  if (!config.noDir) base.dir = { type: 'string', default: DEFAULT_BUNDLE_DIR };
  if (!config.fixedSetting) {
    base.fields = { type: 'string' };
    base['no-links'] = { type: 'boolean', default: false };
    base.threshold = { type: 'string' };
  }
  let values: Record<string, string | boolean | (string | boolean)[] | undefined>;
  let positionals: string[];
  try {
    ({ values, positionals } = parseArgs({ args: argv, allowPositionals: true, strict: true, options: { ...base, ...config.extra } }));
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
  const s = (k: string) => values[k] as string | undefined;
  const overrides: Partial<Options> = {};

  const fields = s('fields');
  if (fields !== undefined) {
    if (fields !== 'body' && fields !== 'body+meta') return { ok: false, error: `--fields는 body 또는 body+meta: ${fields}` };
    overrides.fields = fields;
  }
  if (config.fixedSetting) {
    overrides.fields = DEFAULT_OPTIONS.fields;
    overrides.followLinks = DEFAULT_OPTIONS.followLinks;
  } else if (values['no-links']) overrides.followLinks = false;
  if (values['boost-meta']) overrides.boostMeta = true;

  const scoring = s('scoring');
  if (scoring !== undefined) {
    if (scoring !== 'bigram' && scoring !== 'bm25') return { ok: false, error: `--scoring은 bigram 또는 bm25: ${scoring}` };
    overrides.scoring = scoring;
  }
  const threshold = s('threshold');
  if (threshold !== undefined) {
    if (threshold !== 'concept' && threshold !== 'question') return { ok: false, error: `--threshold는 concept 또는 question: ${threshold}` };
    overrides.threshold = threshold;
  }
  const numbers: [string, SettingsField, RegExp][] = [
    ['max', 'maxDocs', INTEGER],
    ['min', 'minScore', DECIMAL],
    ['k1', 'k1', DECIMAL],
    ['b', 'b', DECIMAL],
  ];
  for (const [flag, field, pattern] of numbers) {
    const raw = s(flag);
    if (raw === undefined) continue;
    if (!pattern.test(raw.trim())) return { ok: false, error: `${FLAG[field]} 값을 읽을 수 없다: ${raw}` };
    overrides[field] = Number(raw);
  }

  const now = s('now') === undefined ? new Date() : new Date(s('now')!);
  if (Number.isNaN(now.getTime())) return { ok: false, error: `--now는 ISO 8601 시각 (예: 2026-11-18T00:00:00Z): ${s('now')}` };

  const extra: SearchFlags['extra'] = {};
  for (const k of Object.keys(config.extra ?? {})) extra[k] = values[k] as string | boolean | undefined;
  return { ok: true, args: { overrides, dir: s('dir') ?? DEFAULT_BUNDLE_DIR, now, positionals, extra } };
}

export function settingsFor(bundleId: string, overrides: Partial<Options>): Parsed<Options> {
  const options = resolveSettings(bundleId, overrides);
  const [issue] = checkSettings(options);
  if (issue) return { ok: false, error: `${FLAG[issue.field]}: ${issue.message} (값 ${options[issue.field]}, 점수 방식 ${options.scoring})` };
  return { ok: true, args: options };
}

export function parseSearchArgs(argv: string[], config: ParseConfig = {}): ParsedArgs {
  const flags = parseSearchFlags(argv, config);
  if (!flags.ok) return flags;
  const { overrides, ...rest } = flags.args;
  const settings = settingsFor(bundleIdOf(rest.dir), overrides);
  if (!settings.ok) return settings;
  return { ok: true, args: { ...rest, options: settings.args } };
}

export function orExit<T>(r: Parsed<T>, usage: string): T {
  if (r.ok) return r.args;
  console.error(`${r.error}\n사용법: ${usage}`);
  process.exit(2);
}

export function searchArgsOrExit(argv: string[], usage: string, config: ParseConfig = {}): SearchArgs {
  return orExit(parseSearchArgs(argv, config), usage);
}

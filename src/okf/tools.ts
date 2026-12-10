import type { Bundle } from './types.ts';
import { isBlank, isMarkdown, readBundleFile, readConcepts } from './concept.ts';

export type ReadToolOutput =
  | { ok: true; path: string; kind: 'index' | 'concept'; content: string; readPaths: string[] }
  | { ok: false; path: string; error: string };

export type ScanInput = {
  type?: string | null;
  tag?: string | null;
  grep?: string | null;
  status?: string | null;
  limit?: number | null;
  offset?: number | null;
};

export type ScanToolOutput = {
  ok: true;
  total: number;
  shown: number;
  offset: number;
  limit: number;
  content: string;
  seenPaths: string[];
};

export type GrepToolOutput =
  | { ok: true; total: number; shown: number; limit: number; content: string; seenPaths: string[] }
  | { ok: false; error: string };

export type BundleToolExecution = {
  ok: boolean;
  isError: boolean;
  content: string;
  readPaths: string[];
  seenPaths: string[];
};

export function toolRead(bundle: Bundle, input: { path: string }): ReadToolOutput {
  const path = input.path.trim().replace(/^\/+/, '');
  if (!path || !bundle.has(path) || !isMarkdown(path)) {
    return { ok: false, path, error: `경로를 찾을 수 없습니다: ${input.path}` };
  }
  const file = readBundleFile(bundle, path);
  if (!file || (file.kind !== 'concept' && file.kind !== 'index')) {
    return { ok: false, path, error: `개념 또는 index.md만 읽을 수 있습니다: ${input.path}` };
  }
  return {
    ok: true,
    path,
    kind: file.kind,
    content: file.body.trim(),
    readPaths: file.kind === 'concept' ? [path] : [],
  };
}

function clampInt(value: number | null | undefined, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

function normalizeFilter(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().toLowerCase();
  return trimmed === '' ? null : trimmed;
}

export function toolScan(bundle: Bundle, input: ScanInput = {}): ScanToolOutput {
  const typeFilter = normalizeFilter(input.type);
  const tagFilter = normalizeFilter(input.tag);
  const statusFilter = normalizeFilter(input.status);
  const grepFilter = normalizeFilter(input.grep);
  const limit = clampInt(input.limit, 30, 1, 50);
  const offset = clampInt(input.offset, 0, 0, Number.MAX_SAFE_INTEGER);

  const concepts = readConcepts(bundle);
  const matched = concepts.filter((c) => {
    if (typeFilter !== null && c.type.toLowerCase() !== typeFilter) return false;
    if (tagFilter !== null && !c.tags.some((t) => t.toLowerCase() === tagFilter)) return false;
    if (statusFilter !== null) {
      const conceptStatus = isBlank(c.frontmatter.status) ? 'stable' : String(c.frontmatter.status).trim().toLowerCase();
      if (statusFilter === 'current') {
        if (conceptStatus !== 'stable' && conceptStatus !== 'draft') return false;
      } else if (conceptStatus !== statusFilter) {
        return false;
      }
    }
    if (grepFilter !== null) {
      const haystack = [c.path, c.title, c.description, ...c.tags, c.body].join('\n').toLowerCase();
      if (!haystack.includes(grepFilter)) return false;
    }
    return true;
  });

  const slice = matched.slice(offset, offset + limit);
  const header = `전체 ${matched.length}개 중 ${slice.length}개 (offset ${offset}, limit ${limit})`;
  const lines = slice.map((c) => {
    const status = isBlank(c.frontmatter.status) ? 'stable' : String(c.frontmatter.status).trim();
    const parts = [c.path, `type=${c.type}`, `status=${status}`];
    if (c.title) parts.push(`title=${c.title}`);
    if (c.description) parts.push(`description=${c.description}`);
    if (c.tags.length > 0) parts.push(`tags=${c.tags.join(',')}`);
    return `- ${parts.join(' | ')}`;
  });

  return {
    ok: true,
    total: matched.length,
    shown: slice.length,
    offset,
    limit,
    content: [header, ...lines].join('\n'),
    seenPaths: slice.map((c) => c.path),
  };
}

export function toolGrep(bundle: Bundle, input: { text: string; limit?: number | null }): GrepToolOutput {
  const query = input.text.trim();
  if (!query) {
    return { ok: false, error: '검색어(text)를 입력하세요.' };
  }
  const limit = clampInt(input.limit, 20, 1, 50);
  const needle = query.toLowerCase();

  const matches: Array<{ path: string; lineNumber: number; snippet: string }> = [];
  for (const concept of readConcepts(bundle)) {
    const lines = concept.body.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].toLowerCase().includes(needle)) {
        matches.push({ path: concept.path, lineNumber: i + 1, snippet: lines[i].trim() });
      }
    }
  }

  const shown = matches.slice(0, limit);
  const seenPaths: string[] = [];
  for (const match of shown) {
    if (!seenPaths.includes(match.path)) seenPaths.push(match.path);
  }
  const header = `전체 ${matches.length}개 중 ${shown.length}개`;
  const bodyLines = shown.map((m) => `${m.path}:${m.lineNumber}: ${m.snippet}`);

  return {
    ok: true,
    total: matches.length,
    shown: shown.length,
    limit,
    content: [header, ...bodyLines].join('\n'),
    seenPaths,
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isOptionalString(value: unknown): value is string | null | undefined {
  return value === undefined || value === null || typeof value === 'string';
}

function isOptionalNumber(value: unknown): value is number | null | undefined {
  return value === undefined || value === null || typeof value === 'number';
}

export function executeBundleTool(bundle: Bundle, name: string, input: unknown): BundleToolExecution {
  if (!isPlainObject(input)) {
    return { ok: false, isError: true, content: '도구 입력 형식이 올바르지 않습니다.', readPaths: [], seenPaths: [] };
  }

  if (name === 'read') {
    if (typeof input.path !== 'string') {
      return { ok: false, isError: true, content: 'read 도구에는 path 문자열이 필요합니다.', readPaths: [], seenPaths: [] };
    }
    const result = toolRead(bundle, { path: input.path });
    if (!result.ok) {
      return { ok: false, isError: true, content: result.error, readPaths: [], seenPaths: [] };
    }
    return { ok: true, isError: false, content: result.content, readPaths: result.readPaths, seenPaths: [] };
  }

  if (name === 'scan') {
    if (
      !isOptionalString(input.type) ||
      !isOptionalString(input.tag) ||
      !isOptionalString(input.grep) ||
      !isOptionalString(input.status) ||
      !isOptionalNumber(input.limit) ||
      !isOptionalNumber(input.offset)
    ) {
      return { ok: false, isError: true, content: 'scan 도구 입력 형식이 올바르지 않습니다.', readPaths: [], seenPaths: [] };
    }
    const result = toolScan(bundle, {
      type: input.type,
      tag: input.tag,
      grep: input.grep,
      status: input.status,
      limit: input.limit,
      offset: input.offset,
    });
    return { ok: true, isError: false, content: result.content, readPaths: [], seenPaths: result.seenPaths };
  }

  if (name === 'grep') {
    if (typeof input.text !== 'string' || !isOptionalNumber(input.limit)) {
      return { ok: false, isError: true, content: 'grep 도구에는 text 문자열이 필요합니다.', readPaths: [], seenPaths: [] };
    }
    const result = toolGrep(bundle, { text: input.text, limit: input.limit });
    if (!result.ok) {
      return { ok: false, isError: true, content: result.error, readPaths: [], seenPaths: [] };
    }
    return { ok: true, isError: false, content: result.content, readPaths: [], seenPaths: result.seenPaths };
  }

  return { ok: false, isError: true, content: `알 수 없는 도구입니다: ${name}`, readPaths: [], seenPaths: [] };
}

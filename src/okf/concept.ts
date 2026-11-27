import { parse } from 'yaml';
import type { Bundle } from './types.ts';

export type Split = { frontmatter: string | null; body: string };

export function splitFrontmatter(text: string): Split {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  if (lines[0] !== '---') return { frontmatter: null, body: lines.join('\n') };
  const close = lines.indexOf('---', 1);
  if (close === -1) return { frontmatter: null, body: lines.join('\n') };
  return {
    frontmatter: lines.slice(1, close).join('\n'),
    body: lines.slice(close + 1).join('\n'),
  };
}

export function resolveLink(from: string, target: string): string | null {
  const out = target.startsWith('/') ? [] : from.split('/').slice(0, -1);
  for (const part of target.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      if (out.length === 0) return null;
      out.pop();
    } else {
      out.push(part);
    }
  }
  return out.join('/');
}

function stripInlineCode(line: string): string {
  let out = '';
  let i = 0;
  while (i < line.length) {
    if (line[i] !== '`') {
      out += line[i++];
      continue;
    }
    let end = i;
    while (end < line.length && line[end] === '`') end++;
    const ticks = end - i;
    let close = end;
    let matched = -1;
    while (close < line.length) {
      if (line[close] !== '`') {
        close++;
        continue;
      }
      let closeEnd = close;
      while (closeEnd < line.length && line[closeEnd] === '`') closeEnd++;
      if (closeEnd - close === ticks) {
        matched = closeEnd;
        break;
      }
      close = closeEnd;
    }
    if (matched !== -1) {
      i = matched;
    } else {
      out += line.slice(i, end);
      i = end;
    }
  }
  return out;
}

export function proseLines(body: string): string[] {
  const out: string[] = [];
  let fence: { char: string; length: number } | null = null;
  for (const line of body.split(/\r?\n/)) {
    const stripped = line.trimStart();
    if (fence === null) {
      const open = stripped.match(/^(`{3,}|~{3,})/);
      if (open) {
        fence = { char: open[1][0], length: open[1].length };
        continue;
      }
    } else {
      if (new RegExp(`^${fence.char}{${fence.length},}\\s*$`).test(stripped)) fence = null;
      continue;
    }
    if (line.startsWith('    ') || line.startsWith('\t')) continue;
    out.push(stripInlineCode(line));
  }
  return out;
}

export function extractLinks(body: string): string[] {
  const links: string[] = [];
  for (const line of proseLines(body)) {
    for (const m of line.matchAll(/(?<!!)\[[^\]]*\]\(([^)\s]+)[^)]*\)/g)) {
      const target = m[1];
      if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('#')) continue;
      const path = target.split('#')[0];
      try { links.push(decodeURI(path)); } catch { links.push(path); }
    }
  }
  return links;
}

export function dateText(v: unknown): string | undefined {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? String(v) : v.toISOString();
  if (isBlank(v)) return undefined;
  return String(v);
}

export function isBlank(v: unknown): boolean {
  return v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
}

export function asList(v: unknown): unknown[] {
  if (isBlank(v)) return [];
  return Array.isArray(v) ? v : [v];
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATETIME_RE = /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(\.\d+)?([Zz]|[+-]\d{2}:\d{2})$/;

function validDay(y: string, m: string, d: string): boolean {
  const t = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  return t.getUTCFullYear() === Number(y) && t.getUTCMonth() === Number(m) - 1 && t.getUTCDate() === Number(d);
}

export function parseTimestamp(v: unknown): number | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.getTime();
  if (typeof v !== 'string') return null;
  const d = v.match(DATE_RE);
  if (d) return validDay(d[1], d[2], d[3]) ? Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3])) : null;
  const dt = v.match(DATETIME_RE);
  if (!dt || !validDay(dt[1], dt[2], dt[3])) return null;
  if (Number(dt[4]) > 23 || Number(dt[5]) > 59 || Number(dt[6]) > 59) return null;
  const t = Date.parse(v.toUpperCase());
  return Number.isNaN(t) ? null : t;
}

export type FileKind = 'concept' | 'index' | 'log' | 'other';

export type Frontmatter =
  | { state: 'absent' }
  | { state: 'invalid'; reason: string }
  | { state: 'ok'; data: Record<string, unknown> };

export type BundleFile = {
  path: string;
  kind: FileKind;
  frontmatter: Frontmatter;
  body: string;
  links: string[];
};

export function conceptType(fm: Record<string, unknown> | null): string | null {
  const t = fm?.type;
  return typeof t === 'string' && t.trim() !== '' ? t.trim() : null;
}

function fileKind(path: string, fm: Frontmatter): FileKind {
  const name = path.split('/').pop();
  if (name === 'index.md') return 'index';
  if (name === 'log.md') return 'log';
  return fm.state === 'ok' && conceptType(fm.data) !== null ? 'concept' : 'other';
}

function parseFrontmatter(src: string): Frontmatter {
  try {
    const data = parse(src) ?? {};
    if (typeof data !== 'object' || Array.isArray(data)) return { state: 'invalid', reason: 'frontmatter가 `키: 값` 매핑이 아닙니다.' };
    return { state: 'ok', data };
  } catch (err) {
    return { state: 'invalid', reason: String((err as Error).message).split('\n')[0] };
  }
}

export function readFile(path: string, text: string): BundleFile {
  const { frontmatter, body } = splitFrontmatter(text);
  const opened = /^\uFEFF?---\r?$/.test(text.split('\n')[0]);
  const fm: Frontmatter =
    frontmatter !== null ? parseFrontmatter(frontmatter)
    : opened ? { state: 'invalid', reason: '닫는 `---` 줄이 없습니다.' }
    : { state: 'absent' };
  return { path, kind: fileKind(path, fm), frontmatter: fm, body, links: extractLinks(body) };
}

export function isMarkdown(path: string): boolean {
  return path.endsWith('.md');
}

export function readBundle(bundle: Bundle): BundleFile[] {
  return [...bundle.keys()].filter(isMarkdown).sort((a, b) => a.localeCompare(b)).map((path) => readFile(path, bundle.get(path)!));
}

export function readBundleFile(bundle: Bundle, path: string): BundleFile | null {
  const text = bundle.get(path);
  return text === undefined || !isMarkdown(path) ? null : readFile(path, text);
}

export function frontmatterData(file: BundleFile): Record<string, unknown> | null {
  return file.frontmatter.state === 'ok' ? file.frontmatter.data : null;
}

export type Concept = {
  path: string;
  type: string;
  title: string;
  description: string;
  tags: string[];
  body: string;
  links: string[];
  frontmatter: Record<string, unknown>;
};

const str = (v: unknown) => (isBlank(v) ? '' : String(v));

export function toConcept(file: BundleFile): Concept | null {
  const fm = frontmatterData(file);
  if (file.kind !== 'concept' || fm === null) return null;
  return {
    path: file.path,
    type: conceptType(fm)!,
    title: str(fm.title),
    description: str(fm.description),
    tags: asList(fm.tags).filter((t) => !isBlank(t)).map(str),
    body: file.body,
    links: file.links,
    frontmatter: fm,
  };
}

export function readConcepts(bundle: Bundle): Concept[] {
  return readBundle(bundle).flatMap((f) => toConcept(f) ?? []);
}

export function isConceptPath(bundle: Bundle, path: string): boolean {
  const f = readBundleFile(bundle, path);
  return f !== null && f.kind === 'concept';
}

export function bundleVersion(bundle: Bundle): string | null {
  const index = readBundleFile(bundle, 'index.md');
  const v = index === null ? undefined : frontmatterData(index)?.okf_version;
  return isBlank(v) || typeof v === 'object' ? null : String(v);
}

export function allowsLegacyPaths(bundle: Bundle): boolean {
  const v = bundleVersion(bundle);
  if (v === null) return true;
  const m = v.match(/^(\d+)\.(\d+)/);
  if (!m) return false;
  return Number(m[1]) === 0 && Number(m[2]) <= 2;
}

export function classifyResource(resource: string): 'url' | 'scope' | 'path' {
  if (/^[a-z][a-z0-9+.-]*:/i.test(resource)) return 'url';
  if (/\s/.test(resource)) return 'scope';
  return 'path';
}

export type PathFieldName = 'resource' | 'sources[].resource' | 'superseded_by' | 'computation' | 'executor.resource' | 'attester.resource';
export type PathField = { field: PathFieldName; value: string };

export function pathFields(fm: Record<string, unknown>): PathField[] {
  const out: PathField[] = [];
  const add = (field: PathFieldName, v: unknown) => {
    if (typeof v === 'string' && v.trim() !== '' && classifyResource(v) === 'path') out.push({ field, value: v });
  };
  const sub = (v: unknown, key: string) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>)[key] : undefined);
  add('resource', fm.resource);
  for (const s of asList(fm.sources)) add('sources[].resource', sub(s, 'resource'));
  add('superseded_by', fm.superseded_by);
  add('computation', fm.computation);
  add('executor.resource', sub(fm.executor, 'resource'));
  add('attester.resource', sub(fm.attester, 'resource'));
  return out;
}

export type ResolvedPath = { target: string | null; legacy: boolean };

export function resolvePathField(bundle: Bundle, from: string, value: string): ResolvedPath {
  let v = value.split('#')[0];
  try { v = decodeURI(v); } catch {}
  const target = resolveLink(from, v);
  if (v.startsWith('/') || (target !== null && bundle.has(target)) || !allowsLegacyPaths(bundle)) return { target, legacy: false };
  const fromRoot = resolveLink('index.md', v);
  if (fromRoot !== null && bundle.has(fromRoot)) return { target: fromRoot, legacy: true };
  return { target, legacy: false };
}

import type { Bundle } from './types.ts';
import { asList, dateText, frontmatterData, isBlank, parseTimestamp, readBundleFile } from './concept.ts';

export function readFrontmatter(bundle: Bundle, path: string): Record<string, unknown> | null {
  const file = readBundleFile(bundle, path);
  return file === null ? null : frontmatterData(file);
}

export { dateText };

export type Verification = { by: string; at: string };

export type VerifiedRead = { events: Verification[]; ignored: number };

export function readVerified(value: unknown): VerifiedRead {
  const out: VerifiedRead = { events: [], ignored: 0 };
  for (const item of asList(value)) {
    const o = item && typeof item === 'object' && !Array.isArray(item) ? (item as Record<string, unknown>) : null;
    if (o === null || isBlank(o.by) || isBlank(o.at) || parseTimestamp(o.at) === null) {
      out.ignored++;
      continue;
    }
    out.events.push({ by: String(o.by), at: dateText(o.at)! });
  }
  return out;
}

export function normalizeVerified(value: unknown): Verification[] {
  return readVerified(value).events;
}

export function generatedAt(fm: Record<string, unknown>): string | undefined {
  const g = fm.generated;
  if (!g || typeof g !== 'object' || Array.isArray(g)) return undefined;
  const o = g as Record<string, unknown>;
  if (isBlank(o.by) || parseTimestamp(o.at) === null) return undefined;
  return dateText(o.at);
}

export function isCurrent(v: Verification, generated?: string): boolean {
  if (generated === undefined) return true;
  const g = parseTimestamp(generated);
  const t = parseTimestamp(v.at);
  return g === null || (t !== null && t >= g);
}

export type Tier = 'unverified' | 'machine-confirmed' | 'human-reviewed';

export function trustTier(verified: Verification[], generated?: string): Tier {
  const current = verified.filter((v) => isCurrent(v, generated));
  if (current.length === 0) return 'unverified';
  return current.some((v) => v.by.startsWith('human:')) ? 'human-reviewed' : 'machine-confirmed';
}

export type Caution =
  | 'draft'
  | 'deprecated'
  | 'unknown-status'
  | 'stale'
  | 'bad-date'
  | 'bad-verified';

export type Assessment = {
  tier: Tier;
  latestVerifiedAt?: string;
  generatedAt?: string;
  history: Verification[];
  ignoredVerified?: number;
  status: string;
  supersededBy?: string;
  staleAfter?: string;
  stale: boolean;
  fresh: boolean;
  cautions: Caution[];
};

export function assess(fm: Record<string, unknown>, now: Date): Assessment {
  const { events, ignored } = readVerified(fm.verified);
  const generated = generatedAt(fm);
  const a: Assessment = { tier: trustTier(events, generated), history: [], status: 'stable', stale: false, fresh: true, cautions: [] };
  if (generated !== undefined) a.generatedAt = generated;
  let latest = -Infinity;
  for (const v of events) {
    if (!isCurrent(v, generated)) {
      a.history.push(v);
      continue;
    }
    const t = parseTimestamp(v.at)!;
    if (t > latest) {
      latest = t;
      a.latestVerifiedAt = v.at;
    }
  }
  if (!isBlank(fm.status)) a.status = String(fm.status);
  if (a.status === 'draft' || a.status === 'deprecated') a.cautions.push(a.status);
  else if (a.status !== 'stable') a.cautions.push('unknown-status');
  if (a.status === 'deprecated' && typeof fm.superseded_by === 'string' && fm.superseded_by.trim() !== '') a.supersededBy = fm.superseded_by;
  const staleAfter = dateText(fm.stale_after);
  if (staleAfter !== undefined) {
    a.staleAfter = staleAfter;
    const t = parseTimestamp(fm.stale_after);
    if (t === null) {
      a.fresh = false;
      a.cautions.push('bad-date');
    } else if (now.getTime() >= t) {
      a.stale = true;
      a.fresh = false;
      a.cautions.push('stale');
    }
  }
  if (ignored > 0) {
    a.ignoredVerified = ignored;
    a.cautions.push('bad-verified');
  }
  return a;
}

const TIER: Record<Tier, string> = {
  unverified: '검토 기록 없음',
  'machine-confirmed': '기계 확인',
  'human-reviewed': '사람 검토',
};

const CAUTION: Record<Caution, (a: Assessment) => string> = {
  draft: () => 'status: draft, 아직 검토 전이다',
  deprecated: () => 'status: deprecated, 현재 내용이 아니다',
  'unknown-status': (a) => `알 수 없는 status: ${a.status}`,
  stale: (a) => `stale_after ${a.staleAfter}가 지났다`,
  'bad-date': (a) => `stale_after를 시각으로 읽을 수 없어 신선하다고 보지 않는다: ${a.staleAfter}`,
  'bad-verified': (a) => `by·at이 없거나 at을 읽을 수 없는 verified 항목 ${a.ignoredVerified}개를 무시했다`,
};

export function formatAssessment(a: Assessment): string[] {
  const when = a.latestVerifiedAt ? ` (최근 ${a.latestVerifiedAt})` : '';
  const out = [`신뢰: ${a.tier} · ${TIER[a.tier]}${when}`];
  for (const v of a.history) out.push(`이력: 마지막 변경(${a.generatedAt}) 전 검토 ${v.by} (${v.at})`);
  out.push(...a.cautions.map((c) => `주의: ${CAUTION[c](a)}`));
  if (a.supersededBy) out.push(`대체: ${a.supersededBy}`);
  return out;
}

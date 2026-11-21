import type { Bundle, Issue, Level, Rule } from './types.ts';
import {
  asList, frontmatterData, isBlank, isMarkdown, parseTimestamp, readBundle, resolveLink, resolvePathField,
  type BundleFile,
} from './concept.ts';

export { extractLinks, resolveLink, splitFrontmatter, type Split } from './concept.ts';

export type ValidateOptions = {
  now?: Date;
};

const ACTOR_RE = /^([^\s/:]+\/\S+|[A-Za-z][A-Za-z0-9+.-]*:\S+)$/;
const SPDX_RE = /^[A-Za-z0-9.+-]+( (AND|OR|WITH) [A-Za-z0-9.+-]+)*$/;
const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
const STATUSES = ['draft', 'stable', 'deprecated'];
const KNOWN_KEYS = new Set([
  'type', 'title', 'description', 'resource', 'tags', 'sources', 'usage_window',
  'generated', 'verified', 'status', 'superseded_by', 'stale_after', 'runtime',
  'parameters', 'computation', 'executor', 'attester', 'timestamp',
]);

type Mapping = Record<string, unknown>;
const asMapping = (v: unknown): Mapping | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Mapping) : null);

function reporter(issues: Issue[], file: string) {
  return (level: Level, rule: Rule, message: string) => issues.push({ level, rule, file, message });
}
type Report = ReturnType<typeof reporter>;

function checkParse(f: BundleFile, report: Report): boolean {
  if (f.frontmatter.state !== 'invalid') return true;
  report('error', 'yaml-parse', `YAML을 파싱할 수 없습니다: ${f.frontmatter.reason} (§4, §11.1)`);
  return false;
}

function checkConcept(bundle: Bundle, f: BundleFile, report: Report, options: ValidateOptions): void {
  if (!checkParse(f, report)) return;
  if (f.kind === 'other') {
    const why = f.frontmatter.state === 'absent' ? 'frontmatter가 없습니다' : '비어 있지 않은 `type`이 없습니다';
    report('warning', 'not-a-concept', `${why}. 개념이 아닌 파일로 건너뜁니다 (§3.2).`);
    return;
  }
  const fm = frontmatterData(f)!;
  const field = fieldChecks(bundle, f.path, report);
  checkStrings(fm, report);
  checkTags(fm, report);
  checkStatus(fm, report, field);
  const generated = checkGenerated(fm, report, field);
  checkVerified(fm, report, field, generated);
  const ids = checkSources(fm, report, field);
  checkStaleAfter(fm, report, options);
  if (!isBlank(fm.resource)) field.path('resource', fm.resource);
  checkFootnotes(f.body, ids, report);
  const unknown = Object.keys(fm).filter((k) => !KNOWN_KEYS.has(k) && !k.startsWith('x-')).sort();
  if (unknown.length > 0) {
    report('info', 'unprefixed-extension-key', `x- 접두사가 없는 확장 키: ${unknown.join(', ')}. 앞으로 명세가 같은 이름을 정할 수 있다 (§4.1).`);
  }
}

function fieldChecks(bundle: Bundle, file: string, report: Report) {
  return {
    actor(name: string, v: unknown) {
      if (typeof v !== 'string' || !ACTOR_RE.test(v)) {
        report('warning', 'bad-actor', `${name}은 행위자 형식(<producer>/<version> 또는 <scheme>:<id>, 예: human:<id>)이어야 합니다. 지금 값: ${String(v)} (§7)`);
      }
    },
    time(name: string, v: unknown): number | null {
      const t = parseTimestamp(v);
      if (t === null) report('warning', 'bad-timestamp', `\`${name}: ${String(v)}\`는 허용된 시각 형식(오프셋 있는 date-time, 날짜만)이 아닙니다 (§5).`);
      return t;
    },
    path(name: string, v: unknown): void {
      if (typeof v !== 'string' || /\s/.test(v) || /^[a-z][a-z0-9+.-]*:/i.test(v) || v.startsWith('//')) return;
      const { target, legacy } = resolvePathField(bundle, file, v);
      if (target === null) return;
      if (legacy) {
        report('warning', 'legacy-path', `${name} \`${v}\`는 v0.2 대체 해석(번들 루트 기준)으로만 풀립니다. \`/${v}\`로 씁니다 (§6.2, §12.1).`);
      } else if (!bundle.has(target) && !bundle.has(`${target}/index.md`)) {
        report('warning', 'missing-path-target', `${name} \`${v}\` → \`${target}\`가 번들에 없습니다 (§6.2).`);
      }
    },
  };
}
type FieldChecks = ReturnType<typeof fieldChecks>;

function checkStrings(fm: Mapping, report: Report): void {
  for (const key of ['title', 'description', 'status']) {
    const v = fm[key];
    if (v !== undefined && v !== null && typeof v !== 'string') {
      report('warning', 'unquoted-value', `${key}가 문자열이 아니라 ${v instanceof Date ? 'date' : typeof v}로 읽힙니다. 따옴표로 감쌉니다 (§4).`);
    }
  }
}

function checkTags(fm: Mapping, report: Report): void {
  const tags = fm.tags;
  if (typeof tags === 'string' && tags.trim() !== '') {
    const hint = tags.includes(',') ? ` 소비자는 \`${tags}\` 전체를 태그 하나로 읽습니다.` : '';
    report('warning', 'tags-not-list', `tags는 YAML 목록으로 씁니다 (§4.1, §11.2).${hint}`);
  } else if (tags !== undefined && tags !== null && typeof tags !== 'string' && !Array.isArray(tags)) {
    report('warning', 'tags-not-list', 'tags는 문자열의 YAML 목록으로 씁니다 (§4.1).');
  }
}

function checkStatus(fm: Mapping, report: Report, field: FieldChecks): void {
  const status = fm.status;
  if (!isBlank(status) && !STATUSES.includes(status as string)) {
    report('warning', 'unknown-status', `status는 draft·stable·deprecated 가운데 하나입니다. 소비자는 \`${String(status)}\`를 현재 지식이 아니라고 봅니다 (§5.4).`);
  }
  if (isBlank(fm.superseded_by)) return;
  if (status !== 'deprecated') {
    report('warning', 'superseded-without-deprecated', 'superseded_by는 status: deprecated일 때만 뜻이 있습니다 (§5.4).');
  }
  field.path('superseded_by', fm.superseded_by);
}

function checkGenerated(fm: Mapping, report: Report, field: FieldChecks): number | null {
  if (isBlank(fm.generated)) return null;
  const g = asMapping(fm.generated);
  if (g === null || isBlank(g.by)) {
    report('warning', 'bad-generated', 'generated는 by를 가진 매핑입니다. 예: { by: "claude-code/<model>", at: "…" } (§5.2).');
    return null;
  }
  field.actor('generated.by', g.by);
  if (isBlank(g.at)) return null;
  const t = field.time('generated.at', g.at);
  if (t !== null && DATE_ONLY_RE.test(String(g.at))) {
    report('warning', 'date-only-trust-time', 'generated.at은 verified[].at과 비교하므로 date-time으로 씁니다 (§5).');
  }
  return t;
}

function checkVerified(fm: Mapping, report: Report, field: FieldChecks, generated: number | null): void {
  const times: number[] = [];
  asList(fm.verified).forEach((item, i) => {
    const o = asMapping(item);
    if (o === null || isBlank(o.by) || isBlank(o.at)) {
      report('warning', 'incomplete-verified', `verified ${i + 1}번째 항목에 by와 at이 둘 다 있어야 합니다. 소비자는 이 항목을 무시합니다 (§5.2, §11.2).`);
      return;
    }
    field.actor(`verified[${i}].by`, o.by);
    const t = field.time(`verified[${i}].at`, o.at);
    if (t === null) return;
    times.push(t);
    if (DATE_ONLY_RE.test(String(o.at))) {
      report('warning', 'date-only-trust-time', `verified[${i}].at은 generated.at과 비교하므로 date-time으로 씁니다 (§5).`);
    }
  });
  if (times.length > 0 && generated !== null && times.every((t) => t < generated)) {
    report('info', 'stale-verification', '모든 검토 기록이 generated.at보다 이릅니다. 소비자는 이 개념을 unverified로 읽습니다. 다시 검토를 받아야 합니다 (§5.3).');
  }
}

function checkSources(fm: Mapping, report: Report, field: FieldChecks): Set<string> {
  const ids = new Set<string>();
  const window = (name: string, v: unknown) => {
    const w = asMapping(v);
    if (w === null || isBlank(w.from) || isBlank(w.to)) {
      report('warning', 'bad-usage-window', `${name}는 시각 두 개로 된 { from, to } 매핑입니다 (§5.1).`);
      return;
    }
    field.time(`${name}.from`, w.from);
    field.time(`${name}.to`, w.to);
  };
  const shared = fm.usage_window;
  if (!isBlank(shared)) window('usage_window', shared);
  asList(fm.sources).forEach((item, i) => {
    const name = `sources[${i}]`;
    const s = asMapping(item);
    if (s === null || isBlank(s.resource)) {
      report('warning', 'missing-source-resource', `${name}에 resource가 없습니다. 소비자는 이 항목을 무시합니다 (§5.1, §11.2).`);
      return;
    }
    if (!isBlank(s.id)) {
      const id = String(s.id);
      if (ids.has(id)) report('warning', 'duplicate-source-id', `${name}.id \`${id}\`가 겹칩니다. 각주가 어느 출처를 가리키는지 정할 수 없습니다 (§5.1).`);
      ids.add(id);
    }
    if (!isBlank(s.author)) field.actor(`${name}.author`, s.author);
    if (!isBlank(s.last_modified)) field.time(`${name}.last_modified`, s.last_modified);
    if (!isBlank(s.usage_window)) window(`${name}.usage_window`, s.usage_window);
    if (!isBlank(s.usage_count) && isBlank(shared) && isBlank(s.usage_window)) {
      report('warning', 'usage-count-window', `${name}.usage_count에는 기간을 알려 줄 usage_window가 필요합니다 (§5.1).`);
    }
    field.path(`${name}.resource`, s.resource);
  });
  return ids;
}

function checkStaleAfter(fm: Mapping, report: Report, options: ValidateOptions): void {
  const v = fm.stale_after;
  if (isBlank(v)) return;
  const t = parseTimestamp(v);
  if (t === null) {
    report('warning', 'bad-timestamp', `\`stale_after: ${String(v)}\`를 시각으로 읽을 수 없습니다. 소비자는 이 개념을 신선하지 않다고 봅니다 (§5, §5.5).`);
  } else if (options.now && options.now.getTime() >= t) {
    report('info', 'stale-concept', `stale_after ${String(v)}가 지났습니다. 내용을 다시 확인할 때입니다 (§5.5).`);
  }
}

function checkFootnotes(body: string, ids: Set<string>, report: Report): void {
  const reported = new Set<string>();
  for (const line of proseLines(body)) {
    for (const m of line.matchAll(/\[\^([^\]\s]+)\]/g)) {
      const label = m[1];
      if (ids.has(label) || reported.has(label)) continue;
      reported.add(label);
      report('warning', 'unknown-footnote', `각주 [^${label}]에 맞는 sources id가 없습니다 (§5.1).`);
    }
  }
}

function proseLines(body: string): string[] {
  const out: string[] = [];
  let fence: string | null = null;
  for (const line of body.split('\n')) {
    const stripped = line.trimStart();
    if (fence === null && (stripped.startsWith('```') || stripped.startsWith('~~~'))) {
      fence = stripped.slice(0, 3);
      continue;
    }
    if (fence !== null) {
      if (stripped.startsWith(fence)) fence = null;
      continue;
    }
    if (line.startsWith('    ') || line.startsWith('\t')) continue;
    out.push(line.replace(/`[^`]*`/g, ''));
  }
  return out;
}

function checkIndex(bundle: Bundle, f: BundleFile, report: Report): void {
  if (f.path !== 'index.md') {
    if (f.frontmatter.state !== 'absent') {
      report('error', 'index-frontmatter', '하위 디렉터리 index.md에는 frontmatter를 둘 수 없습니다 (§8).');
    }
    return;
  }
  if (!checkParse(f, report)) return;
  const fm = f.frontmatter.state === 'ok' ? f.frontmatter.data : {};
  const v = fm.okf_version;
  if (isBlank(v)) {
    report('warning', 'missing-okf-version', '루트 index.md frontmatter에 `okf_version: "0.3"`을 두는 것을 권장합니다 (§8.1).');
  } else if (typeof v !== 'string') {
    report('warning', 'unquoted-version', `okf_version은 따옴표로 감싼 문자열로 씁니다. 예: "0.3" (§4, §8.1). 지금 값: ${String(v)}`);
  }
  const license = fm.license;
  if (typeof license === 'string' && !SPDX_RE.test(license)) {
    const { target } = resolvePathField(bundle, 'index.md', license);
    if (target === null || !bundle.has(target)) {
      report('warning', 'bad-license', `license \`${license}\`는 SPDX 표현식도 번들 안 파일도 아닙니다 (§8.1).`);
    }
  }
}

function checkLog(f: BundleFile, report: Report): void {
  if (f.frontmatter.state !== 'absent') {
    report('error', 'log-frontmatter', 'log.md에는 frontmatter를 둘 수 없습니다 (§9).');
  }
  const dates: string[] = [];
  for (const line of f.body.split('\n')) {
    if (!line.startsWith('## ')) continue;
    const heading = line.slice(3).trim();
    if (DATE_ONLY_RE.test(heading)) dates.push(heading);
    else report('error', 'log-date-heading', `log.md 날짜 제목은 YYYY-MM-DD입니다. 지금 제목: ${heading} (§9).`);
  }
  for (let i = 1; i < dates.length; i++) {
    if (dates[i] > dates[i - 1]) report('warning', 'log-order', `log.md는 최신 날짜를 먼저 씁니다. ${dates[i]}가 ${dates[i - 1]} 뒤에 있습니다 (§9).`);
  }
}

function checkLinks(bundle: Bundle, f: BundleFile, report: Report): void {
  for (const target of f.links) {
    const resolved = resolveLink(f.path, target);
    if (resolved === null) {
      report('warning', 'link-outside-bundle', `\`${target}\`가 번들 루트 밖을 가리킵니다.`);
      continue;
    }
    if (target.startsWith('/')) {
      report('warning', 'team/relative-links', `\`${target}\`: 팀 규칙상 번들 안 링크는 상대 경로로 씁니다.`);
    }
    if (!bundle.has(resolved) && !bundle.has(`${resolved}/index.md`)) {
      report('warning', 'broken-link', `\`${target}\` → \`${resolved}\`가 번들에 없습니다. 읽기는 계속합니다 (§6.1, §11.2).`);
    }
  }
}

export function validateBundle(bundle: Bundle, options: ValidateOptions = {}): Issue[] {
  const issues: Issue[] = [];
  if (![...bundle.keys()].some(isMarkdown)) return issues;
  if (!bundle.has('index.md')) {
    issues.push({ level: 'warning', rule: 'missing-root-index', file: '.', message: '번들 루트에 `okf_version: "0.3"`을 선언한 index.md를 둡니다 (§8.1).' });
  }
  for (const f of readBundle(bundle)) {
    const report = reporter(issues, f.path);
    if (f.kind === 'index') checkIndex(bundle, f, report);
    else if (f.kind === 'log') checkLog(f, report);
    else checkConcept(bundle, f, report, options);
    checkLinks(bundle, f, report);
  }
  return issues;
}

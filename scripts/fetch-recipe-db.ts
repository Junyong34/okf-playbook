import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const KEY_NAME = 'FOODSAFETY_API_KEY';
export const SERVICE = 'COOKRCP01';
export const PAGE_SIZE = 1000;
export const SOURCE_DIR = 'bundles/recipe_db/references';

export type Page = { start: number; end: number; body: Uint8Array };

export function requestUrl(key: string, start: number, end: number): string {
  return `http://openapi.foodsafetykorea.go.kr/api/${encodeURIComponent(key)}/${SERVICE}/json/${start}/${end}`;
}

export function maskKey(text: string, key: string): string {
  if (!key) return text;
  return text.split(key).join('<KEY>').split(encodeURIComponent(key)).join('<KEY>');
}

export function pageFileName(start: number, end: number): string {
  const pad = (n: number) => String(n).padStart(4, '0');
  return `cookrcp01-${pad(start)}-${pad(end)}.json`;
}

export function pageRanges(total: number): { start: number; end: number }[] {
  const ranges: { start: number; end: number }[] = [];
  for (let start = 1; start <= total; start += PAGE_SIZE) ranges.push({ start, end: Math.min(start + PAGE_SIZE - 1, total) });
  return ranges;
}

type Response = { total: number; code: string; message: string; seqs: string[] };

export function readResponse(body: Uint8Array): Response {
  const parsed = JSON.parse(new TextDecoder().decode(body)) as Record<string, unknown>;
  const service = parsed[SERVICE] as { total_count?: string; row?: { RCP_SEQ?: string }[]; RESULT?: { CODE?: string; MSG?: string } } | undefined;
  const result = service?.RESULT ?? (parsed.RESULT as { CODE?: string; MSG?: string } | undefined);
  return {
    total: Number(service?.total_count ?? NaN),
    code: result?.CODE ?? '',
    message: result?.MSG ?? '',
    seqs: (service?.row ?? []).map((row) => String(row.RCP_SEQ ?? '')),
  };
}

export function checkPages(pages: Page[]): string[] {
  const problems: string[] = [];
  const responses = pages.map((page) => ({ page, response: readResponse(page.body) }));
  for (const { page, response } of responses) {
    const range = `${page.start}/${page.end}`;
    if (response.code !== 'INFO-000') problems.push(`${range}: RESULT.CODE ${response.code || '(없음)'} ${response.message}`.trim());
    const expected = page.end - page.start + 1;
    if (response.seqs.length !== expected) problems.push(`${range}: 행 ${response.seqs.length}개, 기대 ${expected}개`);
  }
  const totals = new Set(responses.map(({ response }) => response.total));
  if (totals.size !== 1) problems.push(`응답마다 total_count가 다릅니다: ${[...totals].join(', ')}`);
  const total = responses[0]?.response.total ?? 0;
  const rows = responses.reduce((sum, { response }) => sum + response.seqs.length, 0);
  if (rows !== total) problems.push(`행 수 합 ${rows}개가 total_count ${total}과 다릅니다`);
  const ranges = pageRanges(total);
  const sameRanges = ranges.length === pages.length && ranges.every((r, i) => r.start === pages[i]!.start && r.end === pages[i]!.end);
  if (!sameRanges) problems.push(`받은 구간이 total_count ${total}의 구간과 다릅니다`);
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const { response } of responses) {
    for (const seq of response.seqs) {
      if (!seq) problems.push('RCP_SEQ가 빈 행이 있습니다');
      else if (seen.has(seq)) duplicates.add(seq);
      seen.add(seq);
    }
  }
  if (duplicates.size > 0) problems.push(`RCP_SEQ가 겹칩니다: ${[...duplicates].join(', ')}`);
  return problems;
}

export function sha256(body: Uint8Array): string {
  return createHash('sha256').update(body).digest('hex');
}

async function fetchPage(key: string, start: number, end: number): Promise<Page> {
  const url = requestUrl(key, start, end);
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return { start, end, body: new Uint8Array(await response.arrayBuffer()) };
  } catch (error) {
    throw new Error(maskKey(`${url} 요청 실패: ${(error as Error).message}`, key));
  }
}

function kstNow(): string {
  const kst = new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().replace('T', ' ').slice(0, 19);
  return `${kst} KST`;
}

async function main() {
  const key = process.env[KEY_NAME] ?? '';
  if (!key) {
    console.error(`${KEY_NAME}가 없습니다. 저장소 루트 .env에 ${KEY_NAME}=<발급받은 키> 한 줄을 넣고 다시 실행합니다(.env.example 참고).`);
    process.exit(1);
  }
  if (existsSync(SOURCE_DIR) && readdirSync(SOURCE_DIR).some((name) => name.startsWith('cookrcp01-'))) {
    console.error(`${SOURCE_DIR}에 이미 받은 원본이 있습니다. 원본은 다시 받지 않습니다. 다시 받아야 하면 bundles/recipe_db/log.md에 날짜와 이유를 적고 기존 파일을 옮긴 뒤 실행합니다.`);
    process.exit(1);
  }
  const receivedAt = kstNow();
  const first = await fetchPage(key, 1, PAGE_SIZE);
  const total = readResponse(first.body).total;
  if (!Number.isInteger(total) || total <= 0) {
    console.error(maskKey(`첫 응답에서 total_count를 읽지 못했습니다: ${new TextDecoder().decode(first.body).slice(0, 300)}`, key));
    process.exit(1);
  }
  const ranges = pageRanges(total);
  const pages: Page[] = [first.end === ranges[0]!.end ? first : { ...first, end: ranges[0]!.end }];
  for (const range of ranges.slice(1)) pages.push(await fetchPage(key, range.start, range.end));
  const problems = checkPages(pages);
  if (problems.length > 0) {
    for (const problem of problems) console.error(maskKey(problem, key));
    console.error('확인에 실패해 파일을 쓰지 않았습니다.');
    process.exit(1);
  }
  mkdirSync(SOURCE_DIR, { recursive: true });
  console.log(`받은 시각: ${receivedAt}`);
  console.log(`total_count: ${total}`);
  for (const page of pages) {
    const name = pageFileName(page.start, page.end);
    writeFileSync(join(SOURCE_DIR, name), page.body);
    console.log(`${name}: 행 ${page.end - page.start + 1}개, ${page.body.byteLength}바이트, SHA-256 ${sha256(page.body)}`);
  }
}

if (import.meta.main) await main();

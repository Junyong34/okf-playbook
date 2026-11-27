import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { categoryTagsFor, extractIngredients } from './recipe-ingredients.ts';

export const BUNDLE_DIR = 'bundles/recipe_db';
export const SOURCE_DIR = 'bundles/recipe_db/references';
export const SOURCE_FILES = ['cookrcp01-0001-1000.json', 'cookrcp01-1001-1156.json'];
export const GENERATED_BY = 'antigravity/gemini-4-neon';
export const GENERATED_AT = '2026-11-27T06:15:00Z';
export const RECEIVED_AT = '2026-11-27 11:32:38 KST';
export const SOURCE_ID = 'recipe-db';
export const SOURCE_TITLE = '식약처 조리식품의 레시피 DB 원본 JSON';

export const CATEGORY_SLUGS: [string, string][] = [
  ['반찬', 'side-dish'],
  ['국&찌개', 'soup-stew'],
  ['밥', 'rice'],
  ['일품', 'one-dish'],
  ['후식', 'dessert'],
  ['기타', 'other'],
];

export const NUTRITION_COLUMNS: [string, string][] = [
  ['INFO_WGT', '중량(1인분)'],
  ['INFO_ENG', '열량'],
  ['INFO_CAR', '탄수화물'],
  ['INFO_PRO', '단백질'],
  ['INFO_FAT', '지방'],
  ['INFO_NA', '나트륨'],
];

export const STEP_FIELDS = Array.from({ length: 20 }, (_, i) => `MANUAL${String(i + 1).padStart(2, '0')}`);

export type SourceFile = { name: string; bytes: Uint8Array };
export type RecipeRow = Record<string, string>;
export type SourcedRow = { file: string; row: RecipeRow };
export type TrimmedTail = { seq: string; field: string; letter: string };

export type BuildReport = {
  total: number;
  concepts: number;
  skipped: { seq: string; reason: string }[];
  byCategory: Record<string, number>;
  byMethod: Record<string, number>;
  emptyFields: Record<string, number>;
  duplicateTitles: { title: string; seqs: string[] }[];
  trimmedTails: TrimmedTail[];
  splitHashTags: string[];
};

export type BuildResult = { files: Map<string, string | Uint8Array>; report: BuildReport };

const field = (row: RecipeRow, name: string) => String(row[name] ?? '');
const isBlank = (value: string) => value.trim() === '';
const trimLineEnds = (text: string) => text.split('\n').map((line) => line.replace(/\s+$/, '')).join('\n').trim();

export function escapeInline(text: string): string {
  return text.replace(/[\\`*_[\]<>#~|]|&(?=[A-Za-z0-9#]+;)/g, '\\$&');
}

export function escapeLine(line: string): string {
  return escapeInline(line)
    .replace(/^(\s*)([-+=])/, '$1\\$2')
    .replace(/^(\s*)(\d+)([.)])/, '$1$2\\$3');
}

const escapeBlock = (text: string) => text.split('\n').map(escapeLine).join('\n');

export function trimStepTail(step: string): { text: string; letter: string | null } {
  const match = step.match(/\.([a-z])$/);
  if (!match) return { text: step, letter: null };
  return { text: step.slice(0, -1), letter: match[1]! };
}

export function readRows(sources: SourceFile[]): SourcedRow[] {
  return sources.flatMap(({ name, bytes }) => {
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as { COOKRCP01?: { row?: RecipeRow[] } };
    return (parsed.COOKRCP01?.row ?? []).map((row) => ({ file: name, row }));
  });
}

export function slugFor(category: string): string {
  const slug = CATEGORY_SLUGS.find(([name]) => name === category)?.[1];
  if (!slug) throw new Error(`요리종류 \`${category}\`의 슬러그가 CATEGORY_SLUGS에 없습니다.`);
  return slug;
}

export function ingredientsFor(row: RecipeRow): string[] {
  return extractIngredients(field(row, 'RCP_NM'), field(row, 'RCP_PARTS_DTLS'), field(row, 'HASH_TAG'));
}

export function describe(row: RecipeRow): string {
  const base = `요리종류 ${field(row, 'RCP_PAT2').trim()}, 조리방법 ${field(row, 'RCP_WAY2').trim()}인 ${field(row, 'RCP_NM').trim()} 레시피.`;
  const ingredients = ingredientsFor(row);
  if (ingredients.length === 0) return base;
  return `${base} 주재료: ${ingredients.slice(0, 12).join(', ')}.`;
}

export function tagsFor(row: RecipeRow): string[] {
  const hashTags = field(row, 'HASH_TAG').split(',').map((tag) => tag.trim()).filter(Boolean);
  const category = categoryTagsFor(field(row, 'RCP_PAT2'));
  const method = field(row, 'RCP_WAY2').trim();
  const ingredients = ingredientsFor(row);
  return [...new Set([...category, ...(method ? [method] : []), ...hashTags, ...ingredients])];
}

export function skipReason(row: RecipeRow): string | null {
  if (isBlank(field(row, 'RCP_NM'))) return 'RCP_NM이 비었다';
  if (isBlank(field(row, 'RCP_PARTS_DTLS')) && STEP_FIELDS.every((name) => isBlank(field(row, name)))) return 'RCP_PARTS_DTLS와 MANUAL01~20이 모두 비었다';
  return null;
}

const footnote = `[^${SOURCE_ID}]`;

export function recipeDocument(file: string, row: RecipeRow): { text: string; trimmed: TrimmedTail[] } {
  const seq = field(row, 'RCP_SEQ');
  const title = field(row, 'RCP_NM').trim();
  const description = describe(row);
  const trimmed: TrimmedTail[] = [];
  const front = [
    '---',
    'type: Recipe',
    `title: ${JSON.stringify(title)}`,
    `description: ${JSON.stringify(description)}`,
    `tags: [${tagsFor(row).map((tag) => JSON.stringify(tag)).join(', ')}]`,
    'generated:',
    `  by: ${JSON.stringify(GENERATED_BY)}`,
    `  at: ${JSON.stringify(GENERATED_AT)}`,
    'sources:',
    `  - id: ${SOURCE_ID}`,
    `    resource: /references/${file}`,
    `    title: ${SOURCE_TITLE}`,
    '---',
  ];
  const blocks: string[] = [`${escapeInline(description)}${footnote}`];
  const image = field(row, 'ATT_FILE_NO_MAIN').trim();
  if (image) blocks.push(`[대표 이미지](${/[\s()<>]/.test(image) ? `<${encodeURI(image)}>` : image})${footnote}`);

  const parts = trimLineEnds(field(row, 'RCP_PARTS_DTLS')).split('\n').filter((line) => line !== '');
  if (parts.length > 0) {
    const items = parts.map((line) => `* ${escapeLine(line)}`);
    items[items.length - 1] += footnote;
    blocks.push('# 재료', items.join('\n'));
  }

  const steps = STEP_FIELDS.flatMap((name) => {
    const value = trimLineEnds(field(row, name));
    if (!value) return [];
    const { text, letter } = trimStepTail(value);
    if (letter) trimmed.push({ seq, field: name, letter });
    return [escapeBlock(text)];
  });
  if (steps.length > 0) {
    steps[steps.length - 1] += footnote;
    blocks.push('# 만드는 법', ...steps);
  }

  const nutrition = NUTRITION_COLUMNS.filter(([name]) => !isBlank(field(row, name)));
  if (nutrition.length > 0) {
    blocks.push(
      '# 영양성분',
      [
        `| ${nutrition.map(([, label]) => label).join(' | ')} |`,
        `| ${nutrition.map(() => '---').join(' | ')} |`,
        `| ${nutrition.map(([name]) => escapeInline(field(row, name).trim())).join(' | ')} |`,
      ].join('\n'),
      `단위는 원본에 없다.${footnote}`,
    );
  }

  const tip = trimLineEnds(field(row, 'RCP_NA_TIP'));
  if (tip) blocks.push('# 저감 조리법 팁', `${escapeBlock(tip)}${footnote}`);

  blocks.push(`${footnote}: 원본 JSON \`${file}\`의 \`RCP_SEQ\` ${seq} 행.`);
  return { text: `${front.join('\n')}\n\n${blocks.join('\n\n')}\n`, trimmed };
}

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const formatCount = (n: number) => n.toLocaleString('en-US');

function rangeOf(name: string): [number, number] {
  const match = name.match(/^cookrcp01-(\d{4})-(\d{4})\.json$/);
  if (!match) throw new Error(`원본 파일 이름 \`${name}\`이 cookrcp01-NNNN-NNNN.json 모양이 아닙니다.`);
  return [Number(match[1]), Number(match[2])];
}

function referencesIndex(sources: SourceFile[], rows: SourcedRow[], total: number): string {
  const lines = ['# 원본 자료', ''];
  for (const { name } of sources) {
    const [start, end] = rangeOf(name);
    const count = rows.filter((r) => r.file === name).length;
    lines.push(`* [조리식품의 레시피 DB 원본 JSON ${start}~${end}번째 행](${name}) - 식품안전나라 Open API \`COOKRCP01\` 응답 \`json/${start}/${end}\`, 행 ${formatCount(count)}개.`);
  }
  lines.push(
    '',
    '## 출처와 이용 조건',
    '',
    '* 자료: 조리식품의 레시피 DB (공공데이터포털 15060073, 식품안전나라 Open API `COOKRCP01`)',
    '* 제공기관: 식품의약품안전처',
    '* 출처 URL: [공공데이터포털 15060073](https://www.data.go.kr/data/15060073/openapi.do), [식품안전나라 Open API 안내](https://www.foodsafetykorea.go.kr/api/openApiInfo.do?svc_no=COOKRCP01)',
    `* 요청 주소(키를 뺐다): ${sources.map(({ name }) => { const [start, end] = rangeOf(name); return `\`http://openapi.foodsafetykorea.go.kr/api/<KEY>/COOKRCP01/json/${start}/${end}\``; }).join(', ')}`,
    `* 받은 날짜: ${RECEIVED_AT}`,
    `* \`total_count\`: ${formatCount(total)}`,
    '* 이용허락범위: 제한 없음 (공공데이터포털 표기, 2026-11-27 확인. 라이선스 이름이 따로 없어 루트 `index.md`의 `license` 필드는 비웠다)',
    '* 파일: 응답 본문을 받은 바이트 그대로 두었다(UTF-8 JSON, 다시 포맷하거나 정렬하지 않았다)',
    '',
    '| 파일 | 행 | 바이트 | SHA-256 |',
    '| --- | --- | --- | --- |',
  );
  for (const { name, bytes } of sources) {
    lines.push(`| \`${name}\` | ${formatCount(rows.filter((r) => r.file === name).length)} | ${formatCount(bytes.byteLength)} | \`${sha256(bytes)}\` |`);
  }
  lines.push(
    '',
    '레시피 출처 각주의 `RCP_SEQ N 행`은 그 파일의 `COOKRCP01.row` 배열에서 `RCP_SEQ` 값이 N인 행이다. 원본에 변경일자 필드가 없어 받은 날짜만 여기에 적는다.',
    '',
    '영양성분(`INFO_WGT`·`INFO_ENG`·`INFO_CAR`·`INFO_PRO`·`INFO_FAT`·`INFO_NA`)의 단위는 응답, 식품안전나라 API 안내, 공공데이터포털 페이지 어디에도 없어 레시피 문서에 숫자만 옮겼다(2026-11-27 확인).',
    '',
  );
  return lines.join('\n');
}

export function buildBundle(sources: SourceFile[]): BuildResult {
  const rows = readRows(sources);
  const total = rows.length;
  const files = new Map<string, string | Uint8Array>();
  const report: BuildReport = {
    total,
    concepts: 0,
    skipped: [],
    byCategory: {},
    byMethod: {},
    emptyFields: {},
    duplicateTitles: [],
    trimmedTails: [],
    splitHashTags: [],
  };
  const seqs = new Set<string>();
  const byCategory = new Map<string, { seq: number; title: string; description: string }[]>();
  const byTitle = new Map<string, string[]>();
  const fieldNames = [...new Set(rows.flatMap(({ row }) => Object.keys(row)))].sort();
  for (const name of fieldNames) report.emptyFields[name] = rows.filter(({ row }) => isBlank(field(row, name))).length;

  for (const { file, row } of rows) {
    const seq = field(row, 'RCP_SEQ');
    if (!/^\d+$/.test(seq)) throw new Error(`RCP_SEQ \`${seq}\`가 숫자가 아닙니다.`);
    if (seqs.has(seq)) throw new Error(`RCP_SEQ ${seq}가 겹칩니다.`);
    seqs.add(seq);
    const reason = skipReason(row);
    if (reason) {
      report.skipped.push({ seq, reason });
      continue;
    }
    const category = field(row, 'RCP_PAT2').trim();
    const slug = slugFor(category);
    const method = field(row, 'RCP_WAY2').trim();
    const { text, trimmed } = recipeDocument(file, row);
    files.set(`recipes/${slug}/rcp-${seq}.md`, text);
    report.concepts++;
    report.trimmedTails.push(...trimmed);
    report.byCategory[category] = (report.byCategory[category] ?? 0) + 1;
    report.byMethod[method] = (report.byMethod[method] ?? 0) + 1;
    if (field(row, 'HASH_TAG').includes(',')) report.splitHashTags.push(seq);
    const title = field(row, 'RCP_NM').trim();
    byTitle.set(title, [...(byTitle.get(title) ?? []), seq]);
    const entries = byCategory.get(category) ?? [];
    entries.push({ seq: Number(seq), title, description: describe(row) });
    byCategory.set(category, entries);
  }
  report.duplicateTitles = [...byTitle]
    .filter(([, list]) => list.length > 1)
    .map(([title, list]) => ({ title, seqs: list.sort((a, b) => Number(a) - Number(b)) }))
    .sort((a, b) => Number(a.seqs[0]) - Number(b.seqs[0]));

  const categoryLines = ['# 요리종류', ''];
  for (const [category, slug] of CATEGORY_SLUGS) {
    const entries = byCategory.get(category);
    if (!entries) continue;
    entries.sort((a, b) => a.seq - b.seq);
    categoryLines.push(`* [${escapeInline(category)}](${slug}/index.md) - 요리종류 ${escapeInline(category)} 레시피 ${formatCount(entries.length)}개.`);
    const list = entries.map((e) => `* [${escapeInline(e.title)}](rcp-${e.seq}.md) - ${escapeInline(e.description)}`);
    files.set(`recipes/${slug}/index.md`, `# ${escapeInline(category)}\n\n${list.join('\n')}\n`);
  }
  files.set('recipes/index.md', `${categoryLines.join('\n')}\n`);

  files.set(
    'index.md',
    [
      '---',
      'okf_version: "0.3"',
      'title: 식약처 조리식품의 레시피 DB',
      `description: 식품의약품안전처 조리식품의 레시피 DB ${formatCount(report.concepts)}건을 레시피마다 한 문서로 옮긴 번들로, 요리의 재료, 만드는 법, 영양성분, 나트륨 저감 조리법 팁을 찾을 때 쓴다.`,
      '---',
      '',
      '# 식약처 조리식품의 레시피 DB',
      '',
      `* [레시피](recipes/index.md) - 요리종류 ${byCategory.size}개로 나눈 레시피 ${formatCount(report.concepts)}개.`,
      '* [원본 자료](references/index.md) - 식품안전나라 Open API 원본 JSON 사본과 출처·이용 조건.',
      '* [변경 이력](log.md) - 변환 규칙과 건수, 빈 값·중복·이상 글자 기록.',
      '',
    ].join('\n'),
  );

  for (const { name, bytes } of sources) files.set(`references/${name}`, bytes);
  files.set('references/index.md', referencesIndex(sources, rows, total));
  return { files, report };
}

export const GENERATED_PATHS = ['index.md', 'recipes', 'references/index.md'];

function main() {
  const sources = SOURCE_FILES.map((name) => ({ name, bytes: new Uint8Array(readFileSync(join(SOURCE_DIR, name))) }));
  const { files, report } = buildBundle(sources);
  const preserved = new Set(SOURCE_FILES.map((name) => `references/${name}`));
  for (const path of GENERATED_PATHS) rmSync(join(BUNDLE_DIR, path), { recursive: true, force: true });
  for (const [path, content] of files) {
    if (preserved.has(path)) continue;
    const target = join(BUNDLE_DIR, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
  console.log(JSON.stringify(report, null, 2));
}

if (import.meta.main) main();

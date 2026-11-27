import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBundle, escapeLine, GENERATED_PATHS, ingredientsFor, recipeDocument, SOURCE_DIR as BUILD_SOURCE_DIR, tagsFor,
  type RecipeRow, type SourceFile,
} from '../scripts/build-recipe-bundle.ts';
import {
  checkPages, maskKey, pageFileName, pageRanges, requestUrl, SOURCE_DIR as FETCH_SOURCE_DIR, type Page,
} from '../scripts/fetch-recipe-db.ts';
import { categoryTagsFor, extractIngredients } from '../scripts/recipe-ingredients.ts';
import { validateBundle } from '../src/okf/validate.ts';

const encoder = new TextEncoder();

function row(overrides: RecipeRow): RecipeRow {
  const base: RecipeRow = {
    RCP_SEQ: '1',
    RCP_NM: '',
    RCP_WAY2: '',
    RCP_PAT2: '',
    INFO_WGT: '',
    INFO_ENG: '',
    INFO_CAR: '',
    INFO_PRO: '',
    INFO_FAT: '',
    INFO_NA: '',
    HASH_TAG: '',
    ATT_FILE_NO_MAIN: '',
    ATT_FILE_NO_MK: '',
    RCP_PARTS_DTLS: '',
    RCP_NA_TIP: '',
  };
  for (let i = 1; i <= 20; i++) {
    const n = String(i).padStart(2, '0');
    base[`MANUAL${n}`] = '';
    base[`MANUAL_IMG${n}`] = '';
  }
  return { ...base, ...overrides };
}

const shrimp = row({
  RCP_SEQ: '28',
  RCP_NM: '새우 두부 계란찜 ',
  RCP_WAY2: '찌기',
  RCP_PAT2: '반찬',
  INFO_ENG: '220',
  INFO_CAR: '3',
  INFO_PRO: '14',
  INFO_FAT: '17',
  INFO_NA: '99',
  HASH_TAG: '연두부',
  ATT_FILE_NO_MAIN: 'http://www.foodsafetykorea.go.kr/uploadimg/cook/10_00028_2.png',
  ATT_FILE_NO_MK: 'http://www.foodsafetykorea.go.kr/uploadimg/cook/10_00028_1.png',
  RCP_PARTS_DTLS: '새우두부계란찜\n연두부 75g(3/4모), 칵테일새우 20g(5마리)  \n\n●양념장 : [1인분] 간장 <약간>\n- 고명',
  MANUAL01: '1. 손질된 새우를 끓는 물에 데쳐 건진다.a',
  MANUAL_IMG01: 'http://www.foodsafetykorea.go.kr/uploadimg/cook/20_00028_1.png',
  MANUAL02: '2. 그릇에 담는다.b',
  MANUAL03: '3. 찜기에 넣고 중간 불에서 10분 정도 찐다.c',
  RCP_NA_TIP: '소금 대신 새우의 간으로 맛을 내요.',
});

const soup = row({
  RCP_SEQ: '33',
  RCP_NM: '사과 새우 북엇국',
  RCP_WAY2: '끓이기',
  RCP_PAT2: '국&찌개',
  INFO_WGT: '250',
  INFO_ENG: '65',
  INFO_CAR: '2',
  INFO_PRO: '12',
  INFO_FAT: '1',
  INFO_NA: '78',
  RCP_PARTS_DTLS: '북엇국\n물 300ml(1½컵)',
  MANUAL02: '2. 북어채를 찢는다.',
  MANUAL03: '3. 20~30분 끓인다.\n4. 사과를 넣는다.',
  MANUAL05: '5. 그릇에 담아낸다.',
});

const empty = row({ RCP_SEQ: '40', RCP_NM: '빈 레시피', RCP_WAY2: '기타', RCP_PAT2: '반찬' });
const nameless = row({ RCP_SEQ: '41', RCP_WAY2: '기타', RCP_PAT2: '반찬', RCP_PARTS_DTLS: '물' });
const sameName = row({ RCP_SEQ: '1001', RCP_NM: '사과 새우 북엇국', RCP_WAY2: '끓이기', RCP_PAT2: '국&찌개', MANUAL01: '1. 끓인다.' });

function source(name: string, rows: RecipeRow[]): SourceFile {
  return { name, bytes: encoder.encode(JSON.stringify({ COOKRCP01: { total_count: '5', row: rows, RESULT: { MSG: '정상처리되었습니다.', CODE: 'INFO-000' } } })) };
}

const sources = [source('cookrcp01-0001-1000.json', [shrimp, soup, empty, nameless]), source('cookrcp01-1001-1156.json', [sameName])];

test('레시피 행 하나가 요리종류 폴더의 rcp-<RCP_SEQ>.md 개념 하나가 된다', () => {
  const { files, report } = buildBundle(sources);
  assert.ok(files.has('recipes/side-dish/rcp-28.md'));
  assert.ok(files.has('recipes/soup-stew/rcp-33.md'));
  assert.ok(files.has('recipes/soup-stew/rcp-1001.md'));
  assert.equal(report.concepts + report.skipped.length, report.total);
  assert.deepEqual(report.skipped, [
    { seq: '40', reason: 'RCP_PARTS_DTLS와 MANUAL01~20이 모두 비었다' },
    { seq: '41', reason: 'RCP_NM이 비었다' },
  ]);
});

test('frontmatter에 원문 필드와 추출한 주재료·동의어 태그가 함께 들어간다', () => {
  const text = recipeDocument('cookrcp01-0001-1000.json', shrimp).text;
  assert.match(text, /^---\ntype: Recipe\ntitle: "새우 두부 계란찜"\n/);
  assert.match(text, /description: "요리종류 반찬, 조리방법 찌기인 새우 두부 계란찜 레시피\. 주재료: /);
  assert.match(text, /tags: \["반찬", "찌기", "연두부", "달걀", "계란", "두부", "새우"\]\n/);
  assert.match(text, /resource: \/references\/cookrcp01-0001-1000\.json/);
  assert.doesNotMatch(text, /verified|stale_after|관련 문서/);
});

test('빈 해시태그는 tags에 넣지 않고 쉼표 해시태그와 요리종류·주재료 동의어를 함께 넣는다', () => {
  assert.deepEqual(tagsFor(soup), ['국&찌개', '국', '찌개', '끓이기', '북어', '명태', '새우', '사과']);
  assert.deepEqual(
    tagsFor(row({ RCP_PAT2: '일품', RCP_WAY2: '기타', HASH_TAG: '삼삼한 밥상, 마이나슈' })),
    ['일품', '기타', '삼삼한 밥상', '마이나슈'],
  );
  assert.deepEqual(categoryTagsFor('국&찌개'), ['국&찌개', '국', '찌개']);
});

test('동의어와 하위 식재료를 정규화하되 1글자·복합어 오탐은 막는다', () => {
  const avocadoEgg = extractIngredients('아보카도 달걀 샌드위치', '아보카도 50g, 달걀 1개, 식빵 2장');
  assert.ok(avocadoEgg.includes('아보카도') && avocadoEgg.includes('달걀') && avocadoEgg.includes('계란'));
  const beef = extractIngredients('한우 불고기', '대파 10g, 표고버섯 20g, 방울토마토 3개');
  assert.ok(beef.includes('소고기') && beef.includes('쇠고기') && beef.includes('파') && beef.includes('버섯') && beef.includes('토마토'));
  const guarded = extractIngredients('양배추 샐러드', '무염버터 5g, 양파 20g, 파프리카 30g, 김치 10g, 새우젓 5g, 고춧가루 3g');
  assert.ok(!guarded.includes('무'));
  assert.ok(!guarded.includes('파'));
  assert.ok(!guarded.includes('김'));
  assert.ok(!guarded.includes('배추'));
  assert.ok(!guarded.includes('새우'));
  assert.ok(!guarded.includes('고추'));
  assert.ok(guarded.includes('양배추') && guarded.includes('양파') && guarded.includes('파프리카') && guarded.includes('김치'));
  assert.ok(ingredientsFor(shrimp).includes('달걀') && ingredientsFor(shrimp).includes('계란'));
});

test('만드는 법은 빈 단계를 건너뛰고 원문 번호를 이스케이프해 그대로 보인다', () => {
  const text = recipeDocument('cookrcp01-0001-1000.json', soup).text;
  assert.match(text, /# 만드는 법\n\n2\\\. 북어채를 찢는다\.\n\n3\\\. 20\\~30분 끓인다\.\n4\\\. 사과를 넣는다\.\n\n5\\\. 그릇에 담아낸다\.\[\^recipe-db\]\n/);
});

test('단계 끝 `.` 뒤 영문 소문자 한 글자만 지우고 기록한다', () => {
  const { text, trimmed } = recipeDocument('cookrcp01-0001-1000.json', shrimp);
  assert.match(text, /1\\\. 손질된 새우를 끓는 물에 데쳐 건진다\.\n/);
  assert.match(text, /10분 정도 찐다\.\[\^recipe-db\]/);
  assert.deepEqual(trimmed.map((t) => `${t.field}:${t.letter}`), ['MANUAL01:a', 'MANUAL02:b', 'MANUAL03:c']);
});

test('재료는 줄마다 목록 항목이고 특수 문자는 이스케이프하며 빈 줄과 줄 끝 공백은 뺀다', () => {
  const text = recipeDocument('cookrcp01-0001-1000.json', shrimp).text;
  assert.match(text, /# 재료\n\n\* 새우두부계란찜\n\* 연두부 75g\(3\/4모\), 칵테일새우 20g\(5마리\)\n\* ●양념장 : \\\[1인분\\\] 간장 \\<약간\\>\n\* \\- 고명\[\^recipe-db\]\n/);
});

test('대표 이미지만 링크로 두고 단계 이미지와 큰 이미지는 넣지 않는다', () => {
  const text = recipeDocument('cookrcp01-0001-1000.json', shrimp).text;
  assert.match(text, /\[대표 이미지\]\(http:\/\/www\.foodsafetykorea\.go\.kr\/uploadimg\/cook\/10_00028_2\.png\)/);
  assert.doesNotMatch(text, /10_00028_1\.png|20_00028_1\.png/);
  assert.doesNotMatch(recipeDocument('cookrcp01-0001-1000.json', soup).text, /대표 이미지/);
});

test('영양성분 표는 빈 칸을 빼고 단위 없이 숫자만 둔다', () => {
  const shrimpText = recipeDocument('cookrcp01-0001-1000.json', shrimp).text;
  assert.match(shrimpText, /\| 열량 \| 탄수화물 \| 단백질 \| 지방 \| 나트륨 \|\n\| --- \| --- \| --- \| --- \| --- \|\n\| 220 \| 3 \| 14 \| 17 \| 99 \|/);
  assert.match(recipeDocument('cookrcp01-0001-1000.json', soup).text, /\| 중량\(1인분\) \| 열량 \|/);
  assert.doesNotMatch(shrimpText, /kcal|\d ?mg\b/);
});

test('값이 빈 절은 만들지 않는다', () => {
  const text = recipeDocument('cookrcp01-0001-1000.json', soup).text;
  assert.doesNotMatch(text, /# 저감 조리법 팁/);
  assert.match(recipeDocument('cookrcp01-0001-1000.json', shrimp).text, /# 저감 조리법 팁\n\n소금 대신 새우의 간으로 맛을 내요\.\[\^recipe-db\]/);
});

test('같은 메뉴명도 합치지 않고 묶음으로 기록한다', () => {
  const { report } = buildBundle(sources);
  assert.deepEqual(report.duplicateTitles, [{ title: '사과 새우 북엇국', seqs: ['33', '1001'] }]);
});

test('목차는 요리종류별로 RCP_SEQ 오름차순이고 원본 사본은 바이트가 같다', () => {
  const { files } = buildBundle(sources);
  assert.equal(
    files.get('recipes/soup-stew/index.md'),
    '# 국&찌개\n\n* [사과 새우 북엇국](rcp-33.md) - 요리종류 국&찌개, 조리방법 끓이기인 사과 새우 북엇국 레시피. 주재료: 북어, 명태, 새우, 사과.\n* [사과 새우 북엇국](rcp-1001.md) - 요리종류 국&찌개, 조리방법 끓이기인 사과 새우 북엇국 레시피. 주재료: 북어, 명태, 새우, 사과.\n',
  );
  assert.deepEqual(files.get('references/cookrcp01-0001-1000.json'), sources[0]!.bytes);
  assert.match(String(files.get('references/index.md')), /<KEY>/);
});

test('다시 만들면 같은 파일이 나온다', () => {
  assert.deepEqual(buildBundle(sources).files, buildBundle(sources).files);
});

test('만든 번들은 검증 오류와 경고가 없다', () => {
  const { files } = buildBundle(sources);
  const bundle = new Map([...files].map(([path, content]) => [path, typeof content === 'string' ? content : ''] as [string, string]));
  bundle.set('log.md', '# 변경 이력\n\n## 2026-11-27\n\n* 만들었다.\n');
  assert.deepEqual(validateBundle(bundle).filter((issue) => issue.level !== 'info'), []);
});

test('슬러그 표에 없는 요리종류가 나오면 실패한다', () => {
  assert.throws(() => buildBundle([source('cookrcp01-0001-1000.json', [row({ RCP_SEQ: '9', RCP_NM: '떡', RCP_PAT2: '간식', MANUAL01: '1. 찐다.' })])]), /간식/);
});

test('줄 앞 목록·제목 표시를 이스케이프한다', () => {
  assert.equal(escapeLine('+ 소금 #1'), '\\+ 소금 \\#1');
  assert.equal(escapeLine('1) 썬다 *'), '1\\) 썬다 \\*');
  assert.equal(escapeLine('멍게 &#8226; 쑥갓'), '멍게 \\&\\#8226; 쑥갓');
});

function page(start: number, end: number, seqs: string[], options: { total?: number; code?: string } = {}): Page {
  const body = { COOKRCP01: { total_count: String(options.total ?? 3), row: seqs.map((RCP_SEQ) => ({ RCP_SEQ })), RESULT: { MSG: '', CODE: options.code ?? 'INFO-000' } } };
  return { start, end, body: encoder.encode(JSON.stringify(body)) };
}

test('받은 응답의 코드·건수·구간·RCP_SEQ 중복을 확인한다', () => {
  assert.deepEqual(checkPages([page(1, 3, ['1', '2', '5'])]), []);
  assert.match(checkPages([page(1, 3, ['1', '2', '5'], { code: 'INFO-300' })]).join('\n'), /INFO-300/);
  assert.match(checkPages([page(1, 3, ['1', '2', '2'])]).join('\n'), /RCP_SEQ가 겹칩니다: 2/);
  assert.match(checkPages([page(1, 3, ['1', '2'])]).join('\n'), /행 2개, 기대 3개/);
  assert.match(checkPages([page(1, 1000, Array.from({ length: 1000 }, (_, i) => String(i + 1)), { total: 1001 }), page(1001, 1001, ['1001'], { total: 1002 })]).join('\n'), /total_count가 다릅니다/);
});

test('원본 JSON은 bundles/recipe_db/references에만 한 벌 두고 빌드가 지우지 않는다', () => {
  assert.equal(FETCH_SOURCE_DIR, 'bundles/recipe_db/references');
  assert.equal(BUILD_SOURCE_DIR, 'bundles/recipe_db/references');
  assert.ok(!GENERATED_PATHS.includes('references'));
  assert.ok(GENERATED_PATHS.includes('references/index.md'));
});

test('요청 구간과 파일 이름은 total_count에서 정하고 키는 가린다', () => {
  assert.deepEqual(pageRanges(1156), [{ start: 1, end: 1000 }, { start: 1001, end: 1156 }]);
  assert.equal(pageFileName(1001, 1156), 'cookrcp01-1001-1156.json');
  const url = requestUrl('sample-key', 1, 1000);
  assert.equal(maskKey(`${url} 요청 실패`, 'sample-key'), 'http://openapi.foodsafetykorea.go.kr/api/<KEY>/COOKRCP01/json/1/1000 요청 실패');
});

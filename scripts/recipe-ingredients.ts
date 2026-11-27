const SYNONYM_GROUPS: readonly (readonly string[])[] = [
  ['달걀', '계란'],
  ['소고기', '쇠고기'],
  ['돼지고기', '돈육'],
  ['닭고기', '닭'],
  ['브로콜리', '브로컬리'],
  ['셀러리', '샐러리'],
  ['요거트', '요구르트'],
  ['소시지', '소세지'],
  ['어묵', '오뎅'],
  ['파스타', '스파게티'],
  ['파프리카', '피망'],
  ['주꾸미', '쭈꾸미'],
  ['귀리', '오트밀'],
  ['무', '무우'],
];

const ALIAS_RULES: readonly (readonly [string, readonly string[]])[] = [
  ['수란', ['달걀', '계란']],
  ['지단', ['달걀', '계란']],
  ['노른자', ['달걀', '계란']],
  ['흰자', ['달걀', '계란']],
  ['난황', ['달걀', '계란']],
  ['난백', ['달걀', '계란']],
  ['한우', ['소고기', '쇠고기']],
  ['우육', ['소고기', '쇠고기']],
  ['차돌박이', ['차돌박이', '소고기', '쇠고기']],
  ['삼겹살', ['삼겹살', '돼지고기']],
  ['목살', ['목살', '돼지고기']],
  ['항정살', ['항정살', '돼지고기']],
  ['앞다리살', ['돼지고기']],
  ['뒷다리살', ['돼지고기']],
  ['닭가슴살', ['닭가슴살', '닭고기', '닭']],
  ['닭다리', ['닭다리', '닭고기', '닭']],
  ['닭안심', ['닭안심', '닭고기', '닭']],
  ['닭봉', ['닭고기', '닭']],
  ['닭날개', ['닭고기', '닭']],
  ['영계', ['닭고기', '닭']],
  ['대파', ['대파', '파']],
  ['쪽파', ['쪽파', '파']],
  ['실파', ['실파', '파']],
  ['표고버섯', ['표고버섯', '버섯']],
  ['새송이버섯', ['새송이버섯', '버섯']],
  ['느타리버섯', ['느타리버섯', '버섯']],
  ['애느타리버섯', ['느타리버섯', '버섯']],
  ['팽이버섯', ['팽이버섯', '버섯']],
  ['양송이버섯', ['양송이버섯', '버섯']],
  ['양송이', ['양송이버섯', '버섯']],
  ['목이버섯', ['목이버섯', '버섯']],
  ['만가닥버섯', ['버섯']],
  ['방울토마토', ['방울토마토', '토마토']],
  ['애호박', ['애호박', '호박']],
  ['단호박', ['단호박', '호박']],
  ['주키니', ['주키니', '호박']],
  ['늙은호박', ['호박']],
  ['청양고추', ['청양고추', '고추']],
  ['홍고추', ['홍고추', '고추']],
  ['풋고추', ['풋고추', '고추']],
  ['청고추', ['청고추', '고추']],
  ['꽈리고추', ['꽈리고추', '고추']],
  ['아삭이고추', ['고추']],
  ['청피망', ['피망', '파프리카']],
  ['홍피망', ['피망', '파프리카']],
  ['연두부', ['연두부', '두부']],
  ['순두부', ['순두부', '두부']],
  ['칵테일새우', ['새우']],
  ['건새우', ['새우']],
  ['보리새우', ['새우']],
  ['대하', ['대하', '새우']],
  ['중하', ['새우']],
  ['새우살', ['새우']],
  ['알배추', ['배추']],
  ['배추김치', ['김치', '배추']],
  ['백김치', ['김치']],
  ['열무김치', ['김치', '열무']],
  ['물김치', ['김치']],
  ['북어채', ['북어', '명태']],
  ['북엇', ['북어', '명태']],
  ['북어', ['북어', '명태']],
  ['황태', ['황태', '명태']],
  ['동태', ['동태', '명태']],
  ['명태', ['명태']],
  ['완두콩', ['완두콩', '콩']],
  ['검은콩', ['검은콩', '콩']],
  ['강낭콩', ['강낭콩', '콩']],
  ['병아리콩', ['병아리콩', '콩']],
  ['렌틸콩', ['렌틸콩', '콩']],
  ['서리태', ['검은콩', '콩']],
  ['꽃게', ['꽃게', '게']],
  ['게살', ['게']],
  ['소면', ['소면', '국수']],
  ['중면', ['국수']],
  ['무채', ['무']],
  ['무생채', ['무']],
];

const EXACT_ONLY_SINGLE_CHARS = new Set(['무', '파', '굴', '게', '김', '콩', '닭', '배', '감', '밤', '떡', '면', '빵']);

const COMPOUND_EXCLUSIONS: Readonly<Record<string, readonly string[]>> = {
  배추: ['양배추'],
  고추: ['고춧가루', '고추장', '고추기름'],
  마늘: ['마늘쫑'],
  두부: ['유부'],
  새우: ['새우젓'],
  멸치: ['멸치액젓'],
  참치: ['참치액'],
  감자: ['감자전분'],
  옥수수: ['옥수수전분', '옥수수유'],
  콩: ['콩나물', '콩가루', '날콩가루', '콩기름'],
};

const DIRECT_INGREDIENTS: readonly string[] = [
  '감자', '고구마', '가지', '고추', '깻잎', '당근', '미나리', '배추', '버섯', '부추', '브로콜리', '브로컬리',
  '비트', '상추', '샐러리', '셀러리', '시금치', '숙주', '아보카도', '아스파라거스', '양배추', '양상추', '양파',
  '연근', '오이', '우엉', '청경채', '치커리', '콩나물', '토마토', '파프리카', '피망', '호박', '쑥갓', '열무',
  '도라지', '더덕', '고사리', '취나물', '냉이', '달래', '옥수수', '마늘', '생강',
  '달걀', '계란', '메추리알', '두부', '유부', '소고기', '쇠고기', '돼지고기', '돈육', '닭고기', '오리고기',
  '베이컨', '소시지', '소세지', '어묵', '오뎅', '새우', '오징어', '낙지', '문어', '주꾸미', '쭈꾸미',
  '연어', '고등어', '참치', '삼치', '갈치', '꽁치', '멸치', '조기', '광어', '대구', '장어',
  '바지락', '홍합', '조개', '전복', '가리비', '관자', '맛살',
  '치즈', '우유', '두유', '생크림', '요거트', '요구르트',
  '사과', '바나나', '오렌지', '레몬', '파인애플', '딸기', '블루베리', '망고', '키위', '대추',
  '호두', '아몬드', '땅콩', '잣', '미역', '다시마', '파래', '매생이', '톳',
  '쌀', '현미', '찹쌀', '보리', '귀리', '오트밀', '팥', '녹두',
  '국수', '파스타', '스파게티', '우동', '당면', '쌀국수', '만두', '식빵', '또띠아', '김치', '카레',
  '무', '무우', '파', '굴', '게', '김', '콩', '닭', '배', '감', '밤', '떡', '빵',
];

const CATEGORY_ALIASES: Readonly<Record<string, readonly string[]>> = {
  '국&찌개': ['국', '찌개'],
};

const SYNONYM_MAP = new Map<string, readonly string[]>();
for (const group of SYNONYM_GROUPS) {
  for (const term of group) SYNONYM_MAP.set(term, group);
}

function hangulWords(text: string): string[] {
  return text.match(/[가-힣]+/g) ?? [];
}

function matchesTerm(words: readonly string[], term: string): boolean {
  if (EXACT_ONLY_SINGLE_CHARS.has(term) || term.length === 1) return words.includes(term);
  const blocked = COMPOUND_EXCLUSIONS[term] ?? [];
  return words.some((word) => {
    if (!word.includes(term)) return false;
    return !blocked.some((ex) => word.includes(ex));
  });
}

function addWithSynonyms(out: Set<string>, term: string): void {
  const group = SYNONYM_MAP.get(term);
  if (group) {
    for (const synonym of group) out.add(synonym);
  } else {
    out.add(term);
  }
}

function collectFromWords(words: readonly string[], out: Set<string>): void {
  for (const [alias, targets] of ALIAS_RULES) {
    if (matchesTerm(words, alias)) {
      for (const target of targets) addWithSynonyms(out, target);
    }
  }
  for (const term of DIRECT_INGREDIENTS) {
    if (matchesTerm(words, term)) addWithSynonyms(out, term);
  }
}

export function categoryTagsFor(category: string): string[] {
  const trimmed = category.trim();
  if (!trimmed) return [];
  return [trimmed, ...(CATEGORY_ALIASES[trimmed] ?? [])];
}

export function extractIngredients(title: string, parts: string, hashTag = ''): string[] {
  const out = new Set<string>();
  collectFromWords(hangulWords(title), out);
  collectFromWords(hangulWords(hashTag), out);
  collectFromWords(hangulWords(parts), out);
  return [...out];
}

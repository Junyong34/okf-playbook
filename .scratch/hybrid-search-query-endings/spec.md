# 질문 쪽 공통 어미 bigram 정제

Status: ready-for-agent

## 목적

질문의 bigram 가운데 공통 어미에서 나온 것(`가요`, `나요`, `어요`, `능한`, `한가`, `는데`, `싶어`, `돼요`, `있어` 등)을 검색 전에 빼는 옵션을 더한다. 점수 식(BM25)과 개념 쪽 토큰은 그대로 두고 **질문 쪽 bigram 목록만** 바꿔서, 토큰 정제 하나의 효과를 평가셋으로 잰다. 기본값은 끔이고, 켤지는 결과를 보고 사용자가 정한다.

출처는 [하이브리드 검색 리서치 §3-1 "토큰 정제" 행](../../docs/hybrid-search/research.md#3-1-로컬-키워드-검색과-okf-구조)이다. 같은 일치 점수로 정제 전후를 비교하고, 부정·예외·숫자·상품명이 남는지 확인하고, 조사를 일괄로 지우지 않는다.

### 왜 BM25로 충분하지 않은가

FAQ 제목은 질문과 같은 해요체("~가능한가요?")이고 본문은 대부분 합니다체다. 그래서 어미 bigram은 "흔한 말"이 아니라 **제목에만 있는 비교적 드문 말**이 되어 IDF가 높다. sample_mart_faq 본문+메타, 주제 허브를 뺀 개념 258개 기준(2026-11-25 측정):

| bigram | df | IDF | | bigram | df | IDF |
| --- | --- | --- | --- | --- | --- | --- |
| `나요` | 144 | 0.6 | | `있어` | 7 | 3.5 |
| `가능` | 134 | 0.7 | | `싶어` | 6 | 3.7 |
| `가요` | 65 | 1.4 | | `돼요` | 2 | 4.6 |
| `능한` | 50 | 1.6 | | `예요` | 1 | 5.2 |
| `는데` | 40 | 1.9 | | `해요`·`와요`·`여요` | 0 | 6.2 |
| `한가` | 33 | 2.0 | | `어요` | 26 | 2.3 |

df가 작은 어미는 같은 말투의 제목 몇 개를 끌어올리고, df가 0인 어미는 일치율의 분모만 키운다.

## 먼저 읽을 것

- [ADR 0004](../../docs/adr/0004-retrieval-prompt-citation-check.md) "BM25 점수 방식", "기본 점수 방식 BM25", "검색 설정 module" 절: 일치율 정의(분모 = 질문 bigram IDF 합, 번들에 없는 bigram 포함), 기준 0.3을 정한 과정, 설정 규칙을 한 module에 둔 이유
- [BM25 명세](../hybrid-search-bm25/spec.md)와 [순위·기준 분리 이슈](../hybrid-search-bm25/issues/01-rank-vs-threshold-eval.md): `--rank-only`, `--curve`의 뜻
- [평가셋 README](../../evals/README.md): split(tune·holdout), `review`
- `src/okf/retrieve.ts`: `bigrams()`, `scoreEntries()`, `questionWeight()`, `topicArea()`, `rankMatches()`, `retrieve()`
- `src/okf/search-settings.ts`: `DEFAULT_OPTIONS`, `LIMITS`, `BUNDLE_RETRIEVAL`, `withScoring`, `checkSettings`, `effectiveSettings`, `sameSettings`, `describe*`
- `GLOSSARY.md`: 개념, 검색 설정, 기준, 기대 근거, 고른 개념. "인덱스"는 `index.md`를 뜻하므로 검색용 자료 구조는 "검색 인덱스"라고 쓴다

## 기준선 (2026-11-25)

### sample_mart_faq, 웹 설정(본문+메타·링크·BM25, 상한 3, 일치율 기준 0.3)

`pnpm -s eval evals/sample_mart_faq.yaml [--split tune|holdout]`의 `본문+메타·링크·BM25` 행:

| 범위 | 근거 모두 찾음 | 평균 Recall | MRR | 답 없음 0개 선택 | 답 있는데 0개 | 불필요한 개념 |
| --- | --- | --- | --- | --- | --- | --- |
| 전체 30 | 21/26 (81%) | 0.83 | 0.76 | 4/4 | 0 | 47 |
| tune 21 | 15/19 (79%) | 0.82 | 0.76 | 2/2 | 0 | 34 |
| holdout 9 | 6/7 (86%) | 0.86 | 0.76 | 2/2 | 0 | 13 |

이 설정에서 못 찾는 답 있는 질문: `delivery-time-change-2`, `address-change-2`, `store-exchange`(tune), `points-same-day-2`(holdout), `cancel-points-coupons`(△1/2, tune).

### 순위만 (`pnpm -s eval evals/sample_mart_faq.yaml --rank-only`, 상위 3)

| 점수 방식·필드 | 전체 | tune | holdout |
| --- | --- | --- | --- |
| 본문+메타·BM25 | 22/26, MRR 0.78 | 16/19, 0.78 | 6/7, 0.79 |
| 본문·BM25 | 14/26, 0.44 | 10/19, 0.46 | 4/7, 0.38 |
| 본문+메타·겹친 수 | 16/26, 0.54 | 11/19, 0.58 | 5/7, 0.45 |
| 본문·겹친 수 | 7/26, 0.24 | 5/19, 0.25 | 2/7, 0.19 |

### 기준 곡선 (`--curve`, 본문+메타·링크·BM25)

답 없음 4/4가 되는 최소 일치율은 0.3(그때 근거 모두 찾음 21/26, 답 있는데 0개 0). 0.25는 3/4, 0.35부터 답 있는데 0개가 3/26 생긴다. 여유가 0.05 한 칸뿐이다.

### 회귀를 따로 볼 네 문항 (`rankMatches`, BM25, 본문+메타, 기준·가산·링크 없음)

| 질문 | split | 기대 근거 순위 | 상위 결과와 일치 |
| --- | --- | --- | --- |
| `delivery-time-change-2` "배달 시각 변경 가능한가요?" | tune | faq-232 41위, faq-249 49위 | faq-183(가능·가요·능한·배달), faq-237, faq-017(가능·가요·능한·변경) |
| `address-change-2` "받는 주소를 잘못 넣었는데 지금 고칠 수 있어요?" | tune | faq-174 8위, faq-251 31위 | faq-084(소를·어요·있어·잘못), faq-002(넣었·는데·…) |
| `points-same-day-2` "포인트 쌓이자마자 바로 결제에 써도 돼요?" | holdout | faq-178 5위 | |
| `store-exchange` "인터넷으로 산 물건 마트 가서 바꿔도 되나요?" | tune | faq-202 2위, faq-060 6위 | |

### knowledge(겹친 수 고정, 기준 2)

- `pnpm -s eval evals/knowledge.yaml` 본문+메타·링크(겹친 수): 근거 모두 찾음 5/7, 평균 Recall 0.88, MRR 0.45, 답 없음 0/1. q5 △2/3, q8 △1/2.
- `--rank-only`: 본문+메타·겹친 수 5/7(MRR 0.45), 본문+메타·BM25 6/7(0.57).
- `pnpm -s compare` 합계: 빠진 근거 본문 3·본문+분류 2·본문+분류+링크 2, 불필요한 개념 13·13·14, 링크가 살린 근거 0.

작업을 시작하면 위 네 명령(`pnpm -s eval evals/sample_mart_faq.yaml`, 같은 명령 `--rank-only`·`--curve`, `pnpm -s eval evals/knowledge.yaml`, `pnpm -s compare`)의 출력을 `/tmp` 등 저장소 밖에 저장해 둔다. 웹 평가 화면(`/eval`)에서도 메모 "어미 정제 전 기준선"으로 기록을 저장해 두면 질문별 변화를 바로 본다.

### 사전 확인 (참고용, 저장소 밖 임시 스크립트)

명세를 쓰며 `rankMatches`와 같은 식을 저장소 밖에서 돌려 본 결과다. 목록은 tune·holdout을 가리지 않고 눈으로 고른 것이라 **평가 근거로 쓰지 않는다.** 방향만 본다.

| 질문 | 기준선 | 목록 방식 | 끝 어절 통째 빼기 |
| --- | --- | --- | --- |
| delivery-time-change-2 | 41·49위 | 7·15위 | 10·18위 |
| address-change-2 | 8·31위 | 5·17위 | 5·21위 |
| points-same-day-2 | 5위 | 4위 | 4위 |
| store-exchange | 6·2위 | 6·2위 | 6·2위 |
| coupon-stack | 3위 | 5위 | 5위 |
| card-cancel-cash | 1·5·11·3·23위 | 1·5·9·3·18위 | 1·13·20·3·43위 |

읽을 점:
- 어미를 빼도 네 문항이 상위 3에 들지는 않는다. 순위는 크게 오르지만 이 작업만으로 근거 모두 찾음이 늘지 않을 수 있다. 실패도 결과로 보고한다.
- `coupon-stack`("쿠폰 여러 장 한 번에 쓸 수 있나요?")은 나빠졌다. 기대 근거 제목이 같은 어미를 써서, 어미 일치가 도움이 되던 사례다.
- 끝 어절을 통째로 빼면 `환불돼요`의 `환불`, `문의해요`의 `문의`처럼 내용어가 같이 빠진다(`card-cancel-cash` 악화). 규칙 방식은 어절 전체가 아니라 끝의 어미 접미사만 빼야 한다.
- 답 없음 질문의 최고 일치율이 움직인다(`no-answer-parking` 0.21 → 0.25~0.27). 기준 0.3과의 여유가 줄 수 있다.

## 정한 것

- **질문 쪽만 뺀다.** 개념 쪽 검색 텍스트와 검색 인덱스(TF, 개념 길이, `N`, `df`, `avgdl`)는 그대로 둔다.
  - BM25 점수는 질문에 있는 bigram에 대해서만 더하므로, 질문에서 빼면 그 bigram은 모든 개념에서 점수 기여가 0이 된다. 개념 쪽에서도 빼면 달라지는 것은 개념 길이와 평균 길이(길이 정규화)뿐이고, 남은 bigram의 df는 변하지 않는다.
  - 개념 쪽에서 빼면 검색 인덱스를 옵션마다 따로 만들어야 하고(지금 WeakMap은 번들당 하나), 개념 본문의 "~할 수 있어요" 같은 서술까지 손대게 된다. 이번에는 하지 않는다.
- **뺀 bigram은 모든 단계에서 없는 것으로 본다.** `retrieve()`·`rankMatches()` 안에서 질문 bigram 목록을 한 번 만들고, 본문 점수(`scoreEntries`), 일치율 분모(`questionWeight`), 주제 허브 판정(`topicArea`), 제목·태그 가산(`overlap(…, meta)`)이 모두 같은 목록을 쓴다. 일치율 분모에서도 뺀다. 분자에서만 빼면 일치율이 일방적으로 낮아진다.
- **모두 빠지면 원래 목록을 쓴다.** "가능한가요?"처럼 질문 bigram이 전부 어미이면 정제하지 않은 목록으로 검색한다. 빈 질문이 "답 없음"으로 보이면 안 된다.
- **남겨야 하는 bigram을 코드로 지킨다.** 목록·규칙과 상관없이 다음은 빼지 않는다. 숫자나 라틴 문자가 든 bigram(`5일`, `vi`), 부정·예외 글자(`안`, `못`, `없`, `않`, `말`, `외`)가 든 bigram. 예를 들어 `없나요`의 `없나`는 남는다. 조사는 이번 작업 대상이 아니다(`한도`, `차이`가 깨지는 일을 막는다). 목록에 넣을 수 있는 것은 질문 끝 어미와 연결 어미(`는데`, `은데`, `인데`)뿐이다.
- **점수 방식과 상관없이 같은 정제를 쓴다.** 정제는 점수 식 앞 단계라 겹친 수와 BM25 모두 적용된다. knowledge(`BUNDLE_RETRIEVAL`의 겹친 수)는 켜지 않는다. 켤지는 knowledge 결과를 보고 사용자가 정한다.
- **옵션 모양**: `Options`에 선택 필드 `endings?: 'list' | 'suffix'`를 더한다. 없으면 정제하지 않는다.
  - `scoring`처럼 필수로 두지 않는다. 기본값이 "끔"이라 "없으면 기본값"과 "없으면 끔"이 같고, 필수로 두면 `compare.ts`의 `settings()`, 웹 평가 기록(localStorage), 테스트의 `Options` 리터럴이 깨진다.
  - `effectiveSettings()`는 값이 있을 때만 `endings`를 넣는다. 그래야 끈 설정과 옛 평가 기록이 `sameSettings()`로 지금과 같게 비교된다.
- **두 방식을 같은 목록에서 비교한다.**
  - `list`: 정한 어미 bigram 집합에 있으면 질문 어디에 있든 뺀다.
  - `suffix`: 어절(`[\p{L}\p{N}]+`)이 정한 어미 접미사로 끝날 때만 그 접미사 안의 bigram과 어간·접미사 경계의 bigram을 뺀다. `가능한가요`가 접미사 `한가요`로 끝나면 `능한`·`한가`·`가요`를 빼고 `가능`은 남긴다. `환불돼요`는 `불돼`·`돼요`만 빼고 `환불`을 남긴다. 어절 중간의 같은 글자(`한가위`, `가요제`)는 건드리지 않는다.
  - 형태소 분석기는 쓰지 않는다. 두 방식 모두 정적 목록 하나(`list`용 bigram 집합은 접미사 목록에서 만든다)를 쓴다.
- **목록은 tune 질문만 보고 정한다.** holdout 질문 텍스트는 목록을 정할 때 보지 않는다. 목록 항목마다 어느 tune 질문(또는 일반 한국어 의문형)에서 왔는지 남긴다. 예를 들어 `여요`(`보여요`)는 holdout에만 있으므로 tune에서 오지 않았다면 목록에 넣지 않는다. holdout에서 일반화되는지가 이 작업의 확인 지점이다.
- **목록은 코드 상수 하나**로 둔다. 새 파일 `src/okf/endings.ts`에 접미사 목록, 지킬 글자, `questionTerms(question, endings)`(남긴 bigram과 뺀 bigram을 함께 돌려줌)를 둔다. `retrieve.ts`는 이 함수만 부른다.
- **뺀 bigram을 보여 준다.** `matched`는 지금처럼 겹친 bigram이고, 뺀 bigram은 개념마다가 아니라 질문 하나에 대한 정보다. `Result`에 선택 필드 `dropped?: string[]`(정제했을 때만, 가나다순)를 더한다. 디버깅 화면 요청 조립 기록의 검색 단계에 "질문에서 뺀 어미: 가요, 나요, 능한, 한가"를 한 줄로 보이고, `pnpm retrieve`도 같은 줄을 찍는다. 모두 빠져서 원래 목록을 쓴 경우는 경고(`warnings`)로 남긴다.
- **평가 조합표에 축을 더하지 않는다.** `settingGrid`는 12조합 그대로 두고, 현재 설정의 `endings`를 모든 조합에 물려준다(기준을 `gridThresholds`로 물려주는 것과 같은 방식). 24조합 표는 읽기 어렵고, 비교는 `--endings`를 켠 실행과 끈 실행의 diff, 웹 평가 기록으로 한다. 조합 이름과 `describeSetting`에는 `어미 빼기(목록)`·`어미 빼기(접미사)`를 붙인다.

## 작업하며 정할 것 (결정과 이유를 ADR 0004 새 절에 적는다)

- **목록 내용**: tune 21문항의 끝 어절과 연결 어미에서 출발한다. `가능`을 넣을지 정한다. `가능`은 df 134로 이미 낮지만 "변경 가능", "배송 가능"처럼 질문 뜻에 걸치는 말이라 어미와 성격이 다르다. 기본 권장은 넣지 않음.
- **`list`와 `suffix` 중 무엇을 남길지**: tune에서 둘을 비교하고 holdout으로 확인한 뒤 사용자가 고른다. 진 쪽은 코드에서 지울지 남길지도 사용자가 정한다(남기면 `endings`가 계속 두 값을 갖는다).
- **BM25 일치율 기준 0.3 재확인**: 분모가 바뀌므로 `pnpm eval evals/sample_mart_faq.yaml --curve --endings <방식>`으로 tune에서 다시 본다. 답 없음 질문의 일치율이 오를 수 있다(사전 확인에서 `no-answer-parking` 0.21 → 0.25 이상). 0.3에서 답 없음 4/4와 답 있는데 0개 0이 함께 유지되지 않으면 기준을 바꾸지 말고 결과를 보고한다. 기준을 바꿀지는 사용자가 정한다.
- **겹친 수 방식에 미치는 영향**: `bigram`에서는 어미 하나가 1점이라 정제 효과가 BM25보다 클 수 있다. 마트 겹친 수 행과 knowledge(q5·q8 포함)를 보고한다. knowledge의 질문 끝은 `할 수 있나요`, `환불되나요`, `돌려받나요`, `얼마나 되나요`라서 기준 2 근처의 개념이 빠질 수 있다.
- **`ending-trap` 유형**: 평가셋에서 이 유형(`delivery-time-change-1·2`, `coupon-stack`, `guest-order`, `island-delivery`, `student-signup`)의 변화를 따로 묶어 본다. `coupon-stack`처럼 어미 일치가 도움이 되던 사례가 더 있는지 확인한다.

## 고칠 곳

| 위치 | 할 일 |
| --- | --- |
| `src/okf/endings.ts` (새 파일) | 접미사 목록, 지킬 글자, `questionTerms(question, endings)` → `{ kept: string[]; dropped: string[] }`. 모두 빠지면 원래 목록과 빈 `dropped`, 그리고 그 사실을 알리는 값 |
| `src/okf/retrieve.ts` | `Options`·`RankOptions`에 `endings?`. `retrieve()`·`rankMatches()`가 `[...bigrams(question)]` 대신 `questionTerms()` 결과를 `topicArea`·`scoreEntries`·가산에 넘긴다. `Result`에 `dropped?`, 원래 목록으로 돌아간 경우 `warnings`. 검색 인덱스는 바꾸지 않는다. `score()`·`metaMatches()`는 그대로 둔다 |
| `src/okf/search-settings.ts` | `effectiveSettings`에 값이 있을 때만 `endings`. `withScoring`이 `endings`를 버리지 않게 한다(지금은 필드를 골라 다시 만든다). `describeSetting`·`describeSentence`에 어미 빼기 표시. `checkSettings`는 타입이 막으므로 그대로 둔다 |
| `src/okf/args.ts` | `--endings list\|suffix`. 잘못된 값은 오류 문구. `retrieve`·`prompt`·`check-answer`·`eval`이 같이 받는다(사용법 문구 갱신). `compare`도 `searchArgsOrExit`를 쓰지만 `compare.ts`의 `settings()`가 `Options`를 새로 만들어 값을 버린다. `compare`에서는 `--endings`를 오류로 막고(`ParseConfig`에 끄는 항목), 받게 하는 일은 이번 범위 밖이다 |
| `cli/retrieve.ts` | 뺀 bigram 한 줄 출력 |
| `cli/eval.ts` | 사용법 문구에 `--endings`. 요약·순위만·기준 곡선 모두 현재 `endings`를 쓴다 |
| `src/okf/evaluate.ts` | `settingGrid(maxDocs, minScore, endings?)`로 모든 조합에 물려주고 이름에 표시. `rankGrid()`도 같은 인자 |
| `web/src/features/debug/components/RetrievalSettings.tsx` | "질문 어미 빼기" 선택(끔·목록·접미사, SegmentedControl)과 설명. `RETRIEVAL_OPTION_HELP`가 `satisfies Record<keyof RetrievalOptions, string>`이라 `endings` 설명이 없으면 타입 검사에서 걸린다. 평가 화면도 이 컴포넌트를 쓴다 |
| `web/src/features/eval/EvalPage.tsx` | `settingGrid`에 `retrieval.endings`를 넘기고 `useMemo` 의존성에 더한다 |
| `web/src/features/debug/components/record/AssemblyRecordView.tsx` | 검색 단계에 뺀 bigram 한 줄. 요청 조립 기록 타입(`src/okf/ask.ts`의 반환값)에 `dropped`를 실어 나른다 |
| `src/okf/ask.ts` | `retrieve()` 결과의 `dropped`를 넘긴다 |
| `tests/retrieve.test.ts`, `tests/search-settings.test.ts`, `tests/args.test.ts`, `tests/evaluate.test.ts` | 아래 완료 조건의 사례 |
| `docs/adr/0004-retrieval-prompt-citation-check.md` | 새 절 "질문 어미 정제": 질문 쪽만 뺀 이유, 분모에서도 뺀 이유, 지킬 글자, 목록 출처(tune만), 방식 선택과 기준 재확인 결과 |
| `docs/answer-pipeline.md` §2-3 | "질문 분석은 `bigrams()`가 전부"와 "불용어 제거·BM25F는 아직 없다" 문장 갱신 |
| `docs/okf-modules.md`, `AGENTS.md` 디렉터리 구조 | `endings.ts` 추가 |

## 완료 조건

- **끄면 완전히 같다.** `endings`를 지정하지 않으면 작업 전과 결과가 같다. 작업 전후 `pnpm -s eval evals/sample_mart_faq.yaml`, 같은 명령 `--rank-only`·`--curve`, `pnpm -s eval evals/knowledge.yaml`, `pnpm -s compare` 출력을 저장해 diff가 없어야 한다. 웹 평가 화면의 옛 기록이 "현재 설정과 같음"으로 그대로 맞는다.
- `tests/retrieve.test.ts`에 사례(합성 번들):
  - 뺀 bigram은 `matched`에도, 일치율 분모에도 없다(독립 계산과 비교).
  - 어미만 겹치는 개념이 정제 전에는 위, 정제 후에는 아래로 간다.
  - 숫자·라틴 문자·부정 글자가 든 bigram은 남는다(`5일`, `없나`). 조사 꼴인 `한도`·`차이`는 남는다.
  - `suffix`는 어절 끝에서만 뺀다(`가요제`의 `가요`는 남고 `가능한가요`의 `가요`는 빠진다). `환불돼요`에서 `환불`이 남는다.
  - 질문 bigram이 모두 어미면 원래 목록으로 검색하고 경고를 남긴다.
  - `dropped`는 정제했을 때만 있고 가나다순이다.
- `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm build:web` 통과. 코드 주석은 늘리지 않는다(`pnpm lint:comments`).
- **결과 보고**(이 파일 아래 `## Comments`에):
  - sample_mart_faq: 정제 끔·`list`·`suffix`를 tune·holdout으로 나눈 표(웹 설정 행과 순위만 본문+메타·BM25 행). 기준 곡선 0.25~0.35 구간.
  - 유형별 변화(`ending-trap`, `paraphrase`, `exact`, `multi`, `no-answer`)와 좋아진·나빠진 질문 목록.
  - 네 문항(`delivery-time-change-2`, `address-change-2`, `points-same-day-2`, `store-exchange`)의 기대 근거 순위와 상위 3의 `matched`를 따로 적는다.
  - knowledge 겹친 수 결과와 q5·q8.
  - 최종 목록과 항목별 출처(tune 질문 id).
- 기본값(`DEFAULT_OPTIONS`, `BUNDLE_RETRIEVAL`, 웹 `BUNDLE_SETTINGS`)은 바꾸지 않는다. 켤지, 어느 방식을 남길지, 기준을 바꿀지는 결과를 보고 사용자가 정한다.

## 한계

- 평가셋 30문항이 모두 `review: draft`다. 기대 근거가 틀렸을 수 있고, tune 21문항·holdout 9문항(답 없음 각 2)은 작다. holdout 한 문항 차이(1/7 = 14%p)를 효과로 읽지 않는다.
- 목록은 sample_mart_faq의 말투(해요체 질문, 합니다체 본문)에 맞춘 것이다. 다른 말투의 번들에서는 효과가 다를 수 있다.

## 하지 않을 것

- 형태소 분석, 조사 일괄 삭제, 개념 쪽 검색 텍스트 정제.
- BM25F, 벡터 검색, RRF, 리랭킹. 리랭킹은 별도 명세(`.scratch/hybrid-search-rerank/`)에서 다룬다.
- 평가셋 정답 수정. 정답이 틀렸다고 보이면 고치지 말고 보고한다(`review: confirmed`는 사람이 정한다).
- 기본값 변경과 기준 변경(위 완료 조건).

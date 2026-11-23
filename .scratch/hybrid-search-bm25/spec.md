# BM25 점수 방식 추가

Status: ready-for-agent

## 목적

검색 점수를 "질문과 개념이 공유하는 bigram 수"(현행, `bigram`)와 BM25(`bm25`) 중에서 고를 수 있게 한다. 같은 토큰(bigram)으로 점수 식만 바꿔, 점수 방식의 효과만 평가셋으로 잰다. 기본값은 `bigram` 그대로 두고, 기본값을 바꿀지는 평가 결과를 보고 사용자가 정한다.

겨냥하는 문제는 "가능한가요", "싶어요" 같은 공통 어미 bigram이 핵심어와 같은 1점을 받아 엉뚱한 FAQ가 상위를 채우는 현상이다([리서치 §2-1](../../docs/hybrid-search/research.md#2-1-고른-개념이-달라지는-이유)).

## 먼저 읽을 것

- [하이브리드 검색 리서치 §3-1](../../docs/hybrid-search/research.md#3-1-로컬-키워드-검색과-okf-구조): BM25 식, Lucene IDF, 비교 조건
- [평가셋 README](../../evals/README.md): 평가셋 형식과 `pnpm eval`, 웹 평가 화면
- [ADR 0004 "검색 인덱스 캐시"](../../docs/adr/0004-retrieval-prompt-citation-check.md): `retrieve.ts`의 번들별 인덱스(WeakMap). BM25 통계는 이 인덱스에 더한다.
- `src/okf/retrieve.ts`: `retrievalIndex()`, `retrieve()`
- 예전 IDF 실험 [`.scratch/sample-mart-faq-links/eval-idf.ts`](../sample-mart-faq-links/eval-idf.ts)와 [README](../sample-mart-faq-links/README.md): 주제 허브(`type: Topic`)까지 IDF 통계에 넣었더니 희귀 bigram이 많은 주제 문서가 위로 올라가 결과가 나빠졌다.

## 기준선 (2026-11-23, `pnpm eval evals/sample_mart_faq.yaml`, 상한 3·기준 2)

웹의 `sample_mart_faq` 설정(본문+메타·가산·링크):

| 범위 | 근거 모두 찾음 | 평균 Recall | MRR | 답 없음 0개 선택 |
| --- | --- | --- | --- | --- |
| 전체 30 | 15/26 (58%) | 0.63 | 0.60 | 0/4 |
| tune 21 | 10/19 (53%) | 0.60 | 0.60 | 0/2 |
| holdout 9 | 5/7 (71%) | 0.71 | 0.62 | 0/2 |

작업 전에 웹 평가 화면(`/eval`)에서 메모 "BM25 전 기준선"으로 기록을 저장하면 작업 뒤 질문별 변화를 바로 본다.

## 정한 것

- **옵션 모양**: `Options`에 선택 필드 `scoring?: 'bigram' | 'bm25'`와 `k1?: number`, `b?: number`를 더한다. 없으면 `bigram`이고 BM25 기본값은 `k1 = 1.2`, `b = 0.75`다. 필수 필드로 넣으면 `compare.ts`의 `settings()`, `ask()`, 테스트의 `Options` 리터럴이 깨진다.
- **토큰**: 지금의 `bigrams()`를 그대로 쓴다. 다만 BM25는 빈도가 필요하므로 인덱스에는 `Set`이 아니라 bigram별 출현 수(TF)와 개념의 bigram 총수(문서 길이)를 담는다. `bigrams()`의 반환형(`Set`)은 바꾸지 않고 빈도용 함수를 따로 둔다.
- **IDF**: Lucene 방식 `ln(1 + (N − df + 0.5) / (df + 0.5))`. `N`과 `df`는 **주제 허브를 뺀 개념**으로 센다(예전 IDF 실험의 교훈). 통계는 `fields`(`body`, `body+meta`)마다 따로 둔다.
- **질문 쪽 빈도**: 질문 bigram은 지금처럼 중복 없이 한 번씩 센다.
- **`matched`**: BM25에서도 겹친 bigram 목록을 그대로 채운다. 디버깅 화면의 "일치" 표시가 계속 의미를 가진다.

## 작업하며 정할 것 (결정과 이유를 ADR 0004에 적는다)

- **가산과의 결합**: 주제 허브 `+1`과 제목·태그 가산은 정수 단위다. BM25 모드에서 (가) 그대로 더할지, (나) 제목·태그 가산을 title+tags 필드의 BM25 점수로 바꿀지 정한다. 수식만 비교하려면 두 모드에서 가산 조건을 같게 둔다.
- **기준(`minScore`)**: 현행 기준 2는 "겹친 bigram 2개"라는 단위다. BM25에서는 같은 값이 다른 뜻이 된다. BM25용 기준을 tune 질문으로 정하고(답 없음 질문의 0개 선택률과 답 있는 질문의 잘못된 0개 선택을 함께 본다), 그 값을 어떻게 지정할지 정한다. 웹 `NumberInput`의 `isIntegerOnly`와 CLI의 정수 검사(`args.ts`)도 함께 고쳐야 할 수 있다.

## 고칠 곳

| 위치 | 할 일 |
| --- | --- |
| `src/okf/retrieve.ts` | 인덱스에 TF·문서 길이·평균 길이·df를 더하고 `scoring`에 따라 점수 계산 |
| `src/okf/args.ts`, `cli/retrieve.ts` | `--scoring bigram\|bm25`, `--k1`, `--b`. 실수 점수 출력 형식(소수 둘째 자리) |
| `src/okf/compare.ts` `pickLabel` | 실수 점수 표시 |
| `src/okf/evaluate.ts` | `settingGrid`에 점수 방식 축을 더한다(6 → 12조합). `describeOptions`에 `BM25` 표시 |
| `web/src/features/debug/components/RetrievalSettings.tsx` | 점수 방식 선택(SegmentedControl)과 i 아이콘 설명. 평가 화면도 이 컴포넌트를 쓴다 |
| `web/src/features/eval/EvalPage.tsx` `sameOptions` | `scoring`·`k1`·`b` 비교 추가 |
| `web/src/features/debug/components/record/PickCard.tsx`, `eval/components/QuestionResults.tsx` | 실수 점수 표시 |
| `docs/answer-pipeline.md` §2-3, `docs/okf-modules.md` | 점수 방식 설명 |

## 완료 조건

- `scoring`을 지정하지 않으면 지금과 결과가 완전히 같다. 작업 전후 `pnpm eval evals/sample_mart_faq.yaml`, `pnpm eval evals/knowledge.yaml`, `pnpm compare` 출력을 저장해 diff가 없어야 한다(새 BM25 행 제외).
- `tests/retrieve.test.ts`에 BM25 사례: 모든 개념에 있는 bigram은 거의 점수를 주지 않는다, 같은 일치에서 긴 개념이 짧은 개념보다 낮다, TF가 늘어도 점수가 포화한다, 주제 허브는 통계에 들어가지 않는다.
- `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm build:web` 통과.
- 결과 보고: bigram과 BM25를 tune·holdout으로 나눈 표, 유형별 변화, 좋아진·나빠진 질문 목록. 배송시간 변경 두 문항(`delivery-time-change-1·2`)과 `knowledge` q5·q8이 어떻게 바뀌었는지 따로 적는다.
- 기본값(`DEFAULT_OPTIONS`, 웹 `BUNDLE_SETTINGS`)은 바꾸지 않는다. 바꿀지는 결과를 보고 사용자가 정한다.

## 하지 않을 것

- 한국어 토큰 정제(불용어·조사 제거), 형태소 분석, BM25F, 벡터 검색, RRF. 각각 별도 작업이다.
- 평가셋 정답 수정. 정답이 틀렸다고 보이면 고치지 말고 보고한다(`review: confirmed`는 사람이 정한다).

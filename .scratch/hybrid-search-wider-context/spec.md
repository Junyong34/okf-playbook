# 모델에 넘기는 개념 수 넓히기

Status: needs-info (1단계 중 질문 판정 방식 구현과 측정 끝. 링크 확장 여부·기본값 변경·남은 1단계 항목·2단계는 사용자가 정한다)

## 목적

API를 더 부르지 않고 회수율을 올린다. 답변 모델에 넘기는 개념의 상한(`maxDocs`)을 지금의 3에서 8~10 정도로 늘린다. 어떤 개념을 근거로 쓸지는 답변 모델이 인용하면서 고른다. 리랭커를 따로 두는 방식(Haiku 리랭킹)은 답변 하나에 API 호출이 두 번이 되어 지연과 토큰 비용이 늘어서 채택하지 않았다(2026-11-25 사용자 결정).

근거: 2026-11-25에 `rankMatches`(BM25, 본문+메타, 기준·가산·링크 없음, sample_mart_faq)로 순위를 쟀다. 웹 설정에서 남은 실패 대부분은 기대 근거가 후보 상위 10 안에 있었다.

| 질문 | 기대 근거의 순위 |
| --- | --- |
| 포인트 쌓이자마자 바로 결제에 써도 돼요? (`points-same-day-2`) | faq-178 5위 |
| 받는 주소를 잘못 넣었는데 지금 고칠 수 있어요? (`address-change-2`) | faq-174 8위, faq-251 31위 |
| 인터넷으로 산 물건 마트 가서 바꿔도 되나요? (`store-exchange`) | faq-202 2위, faq-060 6위 |
| 배달 기사님한테 직접 전화하고 싶어요 (`driver-phone`) | faq-245 2위 (링크를 켜면 찾음) |
| 배달 시각 변경 가능한가요? (`delivery-time-change-2`) | 41·49위. 이번 작업의 범위 밖이고 벡터 검색이 맡는다 |

## 먼저 읽을 것

- [하이브리드 검색 리서치](../../docs/hybrid-search/research.md) §3-3(채점 지표, 답 없음 질문의 분모), §3-4(생성 일관성 실험), §4(`prefetchK`와 `maxDocs`의 구분, 링크 확장)
- [ADR 0004](../../docs/adr/0004-retrieval-prompt-citation-check.md): "검색" 절(`maxDocs`는 링크로 더한 개념까지 포함한 상한), "BM25 점수 방식" 절(일치율 기준 0.3을 정한 과정, 일치 0개 제외), "검색 설정 module" 절
- `src/okf/retrieve.ts`의 `retrieve()`와 `rankMatches()`, `src/okf/search-settings.ts`의 `DEFAULT_OPTIONS`·`LIMITS`·`BUNDLE_RETRIEVAL`
- `src/okf/request.ts`의 `MODEL_INSTRUCTION`·`buildModelRequest()`, `src/okf/answer.ts`의 `checkAnswer()`
- [평가셋 README](../../evals/README.md)와 이전 명세 [`.scratch/hybrid-search-bm25/`](../hybrid-search-bm25/spec.md)
- 용어는 [GLOSSARY.md](../../GLOSSARY.md)를 따른다. 상한, 기준, 고른 개념, 불필요한 개념, 링크 확장, 근거 없음.

## 기준선 (2026-11-25, 키 없이 잰 값)

명령: `pnpm -s eval evals/sample_mart_faq.yaml --max N [--split tune|holdout]`, `pnpm -s eval evals/knowledge.yaml --max N`. 질문별 개념 수, 링크, 프롬프트 길이는 같은 함수(`retrieve`·`scoreQuestion`·`buildModelRequest`)를 메모리에서 불러 셌다.

### 상한만 늘렸을 때: sample_mart_faq 웹 설정 (본문+메타·링크·BM25, 일치율 기준 0.3)

| 상한 | 근거 모두 찾음 (전체 / tune / holdout) | 평균 Recall | MRR | 답 없음 0개 선택 | 불필요한 개념 | 키워드 / 링크 개념 | 상한 경고 | user 메시지 길이 (중앙값 / 최대, 글자) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 3 | 21/26 / 15/19 / 6/7 | 0.83 | 0.76 | 4/4 | 47 | 67 / 8 | 51 | 1,265 / 1,923 |
| 5 | 22/26 / 16/19 / 6/7 | 0.85 | 0.76 | 4/4 | 79 | 99 / 14 | 83 | 2,003 / 2,810 |
| 8 | 22/26 / 16/19 / 6/7 | 0.85 | 0.76 | 4/4 | 131 | 140 / 25 | 112 | 2,954 / 4,341 |
| 10 | 22/26 / 16/19 / 6/7 | 0.85 | 0.76 | 4/4 | 162 | 161 / 36 | 110 | 3,864 / 5,436 |

- 상한 3에서 5로 늘리면 `cancel-points-coupons` 하나만 좋아진다(faq-032가 기준을 넘는 후보 중 5위). 5 이상에서는 더 좋아지는 질문이 없고 불필요한 개념만 는다.
- **원인은 기준이다.** 위 표의 실패 넷(`points-same-day-2`, `address-change-2`, `store-exchange`, `driver-phone`)은 기대 근거의 일치율이 0.18~0.30으로 기준 0.3에 못 미친다. 그래서 기준을 넘는 개념이 질문마다 1~2개뿐이다. 상한을 늘려도 들어올 개념이 없다. `driver-phone`의 faq-245는 0.30 경계 바로 아래다.
- 답 없음 4문항은 기준을 넘는 개념이 0개라서 상한과 상관없이 4/4다.
- system(지시문)은 485자로 같다. 이 길이는 말투 설정을 끈 값이다.

### 기준을 낮췄을 때: tune 기준 곡선 (상한 8, `--curve --split tune`)

| 일치율 기준 | 답 없음 0개 선택 | 답 있는데 0개 | 근거 모두 찾음 | 고른 개념 합계 |
| --- | --- | --- | --- | --- |
| 0.1 | 0/2 | 0/19 | 18/19 | 163 |
| 0.15 | 1/2 | 0/19 | 18/19 | 154 |
| 0.2 | 1/2 | 0/19 | 16/19 | 141 |
| 0.3 (현재) | 2/2 | 0/19 | 16/19 | 129 |

상한 10도 근거 모두 찾음 수는 같고 고른 개념 수만 많다(0.15에서 192). 기준을 낮추면 회수율은 오르지만 답 없음 판정을 잃는다.

### 대조: 기준을 질문 판정에만 쓸 때 (메모리 실험, 아직 코드에 없음)

기준을 넘는 개념이 하나라도 있으면 "답이 있는 질문"으로 본다. 그다음 기준과 상관없이 `rankMatches` 상위 K개를 고르고, 링크 확장은 하지 않는다. 기준을 넘는 개념이 없으면 0개를 고른다.

| K | 근거 모두 찾음 (전체 / tune / holdout) | 평균 Recall | 답 없음 0개 선택 | 불필요한 개념 | 남은 실패 |
| --- | --- | --- | --- | --- | --- |
| 3 | 22/26 / 16/19 / 6/7 | 0.87 | 4/4 | 49 | delivery-time-change-2, points-same-day-2, address-change-2, cancel-points-coupons |
| 5 | 23/26 / 16/19 / 7/7 | 0.90 | 4/4 | 98 | delivery-time-change-2, address-change-2, cancel-points-coupons |
| 8 | 25/26 / 18/19 / 7/7 | 0.96 | 4/4 | 172 | delivery-time-change-2 |
| 10 | 25/26 / 18/19 / 7/7 | 0.96 | 4/4 | 224 | delivery-time-change-2 |

상한을 넓히는 효과는 이 방식에서 나온다. 기준이 개념마다 거르는 지금 방식에서는 효과가 거의 없다.

### knowledge (겹친 수, 기준 2, 본문+메타·링크)

| 상한 | 근거 모두 찾음 | 평균 Recall | MRR | 답 없음 0개 선택 | 불필요한 개념 | user 메시지 길이 (중앙값) |
| --- | --- | --- | --- | --- | --- | --- |
| 3 | 5/7 (q5·q8 실패) | 0.88 | 0.45 | 0/1 (3개 고름) | 14 | 728 |
| 5 이상 | 7/7 | 1.00 | 0.45 | 0/1 (3개 고름) | 18 | 817 |

개념이 4개뿐이라 상한 5부터 번들 전체가 들어간다. q5·q8은 상한 때문에 빠졌던 것이 확인된다.

### 지표 주의

`summarizeScores`의 MRR은 고른 개념 전체에서 첫 기대 근거의 역순위다. 상한이 3일 때만 MRR@3이 된다. 이번 측정에서는 위 값이 모두 MRR@3과 같았다. 그래도 상한을 바꿔 비교할 때는 MRR@3을 따로 보고한다. 또 "불필요한 개념"은 상한을 늘리면 거의 비례해서 늘어난다. 그래서 개수와 함께 고른 개념 중 비율(research §3-3)도 낸다.

## 정한 것

- **1단계는 키 없이 검색 평가만 한다.** `pnpm eval`과 메모리 실험으로 상한 3/5/8/10을 잰다. 모델 호출은 2단계에서 하고, 사용자가 실행을 정한다.
- **상한은 링크 몫까지 정한다(ADR 0004 그대로).** 상한을 늘리면 키워드 개념이 먼저 자리를 채우고 남은 자리를 링크 개념이 쓴다. 링크 몫을 예약하거나 상한을 따로 두는 일은 이번에 하지 않는다. 다만 상한별 키워드/링크 개념 수와 "상한 경고" 수를 기록한다.
- **기준을 질문 판정에만 쓰는 방식을 검색 설정의 선택 항목으로 시험한다.** 기준선에서 상한을 넓혀 얻는 효과가 이 방식에만 있었기 때문이다. 기본값은 지금 방식(개념마다 기준으로 거름)이다. 이 항목을 지정하지 않으면 결과가 지금과 완전히 같아야 한다. 이름과 모양은 "작업하며 정할 것"에서 정한다.
- **답 없음 판정은 지금과 같은 기준(일치율 0.3, knowledge는 겹친 수 2)으로 한다.** 상한을 넓혀도 답 없음 질문에서 고른 개념이 늘면 안 된다. 상한별로 답 없음 질문의 고른 개념 수를 따로 센다(기준선에서는 sample_mart_faq 0개, knowledge `q6` 3개).
- **설정은 tune 질문으로 고르고 holdout으로 확인한다.** 평가셋은 30문항 모두 `review: draft`이고 holdout의 답 있는 질문은 7개뿐이다. 그래서 평균 차이를 일반화하지 않고 질문별 변화를 함께 적는다. 정답이 틀려 보이면 고치지 말고 보고한다.

## 작업하며 정할 것 (결정과 이유를 ADR 0004에 적는다)

- **기준을 질문 판정에만 쓰는 방식의 모양.** 예를 들어 `Options`에 선택 필드 `threshold?: 'concept' | 'question'`을 둔다. `question`이면 기준을 넘는 키워드 개념이 하나 이상일 때만 `rankMatches` 순서로 상한까지 고른다. 정할 것:
  - 링크 확장을 함께 할지. 상한을 키워드가 다 채우면 링크가 들어올 자리가 없다. `driver-phone`은 링크로 들어오는 사례다.
  - 이 방식의 상한 범위.
  - 웹 검색 설정 화면에 노출할지. 노출한다면 1단계 결과를 본 뒤 별도 이슈로 한다.
- **번들별로 어디서 바꿀지.** 검색 설정은 `src/okf/search-settings.ts`의 `BUNDLE_RETRIEVAL` 한 곳에서 번들별로 덮어쓴다(웹·CLI 공용, ADR 0004). `web/src/config/bundles.ts`의 `BUNDLE_SETTINGS`는 예시 질문과 말투 설정만 담는다. 그래서 상한이나 기준 방식을 바꾸게 되면 `BUNDLE_RETRIEVAL`에 적는 것이 기본안이다. knowledge는 개념이 4개라 상한 5가 번들 전체다. 기본값(`DEFAULT_OPTIONS.maxDocs`)을 바꿀지, sample_mart_faq만 바꿀지는 결과를 보고 사용자가 정한다.
- **`LIMITS.maxDocs` 범위.** 지금은 1~10이다(웹 입력과 CLI 공용). 10이면 이번 측정에는 충분하다. 개념이 수천 개인 번들을 생각해 넓힐지는 2단계 토큰 측정을 보고 정한다.
- **개념 순서.** 지금은 점수순(키워드 다음 링크)으로 넘긴다. 점수순을 유지할지 정한다. 개념이 많아지면 앞쪽 개념이 더 쓰일 수 있어서, 2단계에서 순서를 바꾼 요청(research §2-2 끝 문단의 "순서나 개념을 하나만 바꾼 결과")과 비교할 수 있다.
- **지시문 문구.** `MODEL_INSTRUCTION`에 "질문과 관련 없는 문서는 무시하고 인용하지 않는다" 같은 문구가 필요한지 정한다. 지시문을 바꾸면 system이 바뀌어 프롬프트 캐시와 기존 답변 기록의 비교 조건이 달라진다. 그래서 문구 추가 전과 후를 따로 잰다. 바꾼다면 `tests/request.test.ts`와 `docs/answer-pipeline.md`도 함께 고친다.
- **`pnpm eval`에 상한 축을 넣을지.** 지금은 `--max`를 바꿔 여러 번 돌린다. 상한 목록을 한 번에 도는 `--max-sweep 3,5,8,10` 같은 표가 필요한지, 아니면 기록용 명령만 남길지 정한다. MRR@3과 불필요한 개념 비율은 이 표에 넣는다.

## 2단계 (키 필요, 사용자가 실행을 정한다)

1단계에서 고른 설정 1~2개와 지금 설정(상한 3)을 모델 답변으로 비교한다. 실행 전에 예상 호출 수와 비용을 사용자에게 알린다.

- **입력 토큰과 지연.** 호출 전에 `buildModelRequest`가 만드는 system·user 길이로 추정치를 먼저 낸다(기준선 표의 글자 수). 그다음 `messages.count_tokens` 또는 실제 응답의 `usage.input`으로 확인한다. 지연은 첫 글자까지 걸린 시간과 전체 시간을 따로 잰다. 웹 디버깅 화면의 기본 생성 설정은 Opus 5.5, effort low다(`web/src/config/models.ts`).
- **답변이 흔들리는지.** research §3-4 방식을 따른다. 고른 개념·순서·날짜·지시문·모델·effort를 고정하고 같은 요청을 N회(탐색은 5회) 반복한다. 반복마다 다음을 채점한다.
  - 필수 주장이 들어갔는지
  - 각 인용이 주장을 뒷받침하는지(사람이 파일을 열어 확인)
  - 근거 없음 판단
  `checkAnswer()`의 `cited`, `unknownCitations`, `uncitedSentences`, `noEvidence`를 자동 진단에 쓴다. 실제 응답 모델, 폴백, 종료 사유, 토큰 사용량도 함께 남긴다. 샘플링 파라미터(`temperature` 등)는 보낼 수 없어서(research §2-2) 반복 측정으로만 변동을 본다.
- **불필요한 개념의 영향.** 상한 3과 8(또는 10)에서 같은 질문의 답변을 비교한다. 다음을 센다.
  - 불필요한 개념을 인용한 횟수
  - 기대 근거가 들어 있는데 근거 없음으로 답한 횟수
  - 답 없음 질문에서 근거 없는 단정을 한 횟수
- **프롬프트 캐시(선택).** 비용 비교가 필요할 때만 한다. 캐시 최소 접두사(512토큰)와 `usage.cache_read_input_tokens`로 확인한다. 답변 일관성 판단에는 쓰지 않는다.
- 결과는 `evaluation.md` 또는 이 디렉터리의 이슈에 질문별로 적는다. API 키는 저장소에 남기지 않는다.

## 고칠 곳

| 위치 | 할 일 |
| --- | --- |
| `src/okf/retrieve.ts` | 기준을 질문 판정에만 쓰는 선택 항목. 지정하지 않으면 지금 코드 경로 그대로 |
| `src/okf/search-settings.ts` | 새 선택 항목의 기본값·검증·`effectiveSettings`·설명 문구. 필요하면 `BUNDLE_RETRIEVAL`·`LIMITS.maxDocs`(사용자 결정 뒤) |
| `src/okf/args.ts`, `cli/eval.ts`, `cli/retrieve.ts` | 새 선택 항목의 CLI 인자. 정하면 상한 목록 표 |
| `src/okf/evaluate.ts` | MRR@3, 불필요한 개념 비율, 답 없음 질문의 고른 개념 수. 상한 축 표(정하면) |
| `tests/retrieve.test.ts`, `tests/evaluate.test.ts`, `tests/search-settings.test.ts`, `tests/args.test.ts` | 아래 완료 조건의 사례 |
| `src/okf/request.ts`, `tests/request.test.ts` | 지시문 문구를 바꾸기로 한 경우만 |
| `docs/adr/0004-retrieval-prompt-citation-check.md` | 결정과 이유 |
| `docs/answer-pipeline.md`, `docs/okf-modules.md`, `evals/README.md` | 새 선택 항목과 지표 설명 |
| `GLOSSARY.md` | 새 선택 항목에 이름을 붙이면 "기준" 항목 옆에 정의 |

## 완료 조건

- 새 선택 항목을 지정하지 않으면 결과가 완전히 같다. 작업 전후로 다음 출력을 저장해 diff가 없어야 한다(새로 더한 행·열 제외).
  - `pnpm -s eval evals/sample_mart_faq.yaml`
  - `pnpm -s eval evals/sample_mart_faq.yaml --rank-only`
  - `pnpm -s eval evals/knowledge.yaml`
  - `pnpm -s compare`
- `tests/`에 다음 사례가 있다.
  - 질문 판정 방식에서 기준을 넘는 개념이 0개면 0개를 고른다.
  - 기준을 넘는 개념이 있으면 기준 미만 개념도 순위대로 상한까지 고른다.
  - 일치 0개 개념은 여전히 고르지 않는다.
  - 상한이 링크 몫을 정한다.
- `pnpm test`, `pnpm typecheck`, `pnpm lint`가 통과한다. 웹을 건드렸으면 `pnpm build:web`도 통과한다.
- 결과 보고:
  - 상한 3/5/8/10 × (지금 방식, 질문 판정 방식) 표. tune·holdout으로 나누고 다음 지표를 넣는다: 근거 모두 찾음, 평균 Recall, MRR@3, 답 없음 0개 선택, 답 있는데 0개, 불필요한 개념 수와 비율, user 메시지 길이.
  - 기준선의 실패 다섯 문항(`points-same-day-2`, `address-change-2`, `store-exchange`, `driver-phone`, `delivery-time-change-2`)과 `cancel-points-coupons`, knowledge q5·q8·q6의 변화를 따로 적는다.
  - 2단계를 실행했다면 질문별 반복 결과, 토큰, 지연, 비용.
- 기본값(`DEFAULT_OPTIONS`, `BUNDLE_RETRIEVAL`)은 바꾸지 않는다. 바꿀지는 결과를 보고 사용자가 정한다.

## 하지 않을 것

- Haiku나 다른 LLM으로 리랭킹하기(2026-11-25 사용자 결정으로 채택하지 않음), 로컬 cross-encoder 리랭커(필요하면 후속 작업)
- 벡터 검색, RRF 같은 순위 결합
- 질문 어미 정제(별도 명세 `.scratch/hybrid-search-query-endings/`)
- 평가셋 정답 수정. `review: confirmed`는 사람이 정한다
- 기본값 변경. 결과를 보고 사용자가 정한다
- 웹 디버깅 화면 통합. 1단계에서 효과를 확인한 뒤 별도 이슈로 한다

## 열린 질문 (사용자)

1. 상한만 넓혀서는 효과가 1문항뿐이었다. 기준을 질문 판정에만 쓰는 방식을 선택 항목으로 넣어 시험해도 되는가? 이 방식은 검색 동작을 바꾸는 새 모드다.
2. 질문 판정 방식에서 링크 확장을 함께 할 것인가? 키워드가 상한을 다 채우면 링크가 들어올 자리가 없다.
3. 2단계 모델 호출의 범위는 어떻게 할 것인가? 모델, 반복 횟수, 질문 수, 예산 상한을 정해야 한다.
4. 지시문에 "관련 없는 문서는 무시" 문구를 넣는 실험을 2단계에 포함할 것인가?

## Comments

### 2026-11-25 질문 판정 방식 구현 (에이전트)

- `Options.threshold?: 'concept' | 'question'`(`src/okf/retrieve.ts`, `ThresholdScope`). 없거나 `concept`이면 지금 코드 경로 그대로다. `question`이면 기준을 넘는 키워드 개념이 하나라도 있을 때 일치 1개 이상인 개념을 `retrieve()` 총점순(가산·주제 허브 포함)으로 상한까지 고르고, 없으면 0개. 링크 확장은 그 뒤에 붙고 상한이 링크 몫까지 정한다.
- 설정: `withScoring`이 값을 유지하고, `effectiveSettings`는 `question`일 때만 넣는다(그래서 `concept`과 미지정은 같은 설정). `describeSetting`·`describeSentence`는 `question`일 때만 "질문 판정"을 붙인다. 기본값·`BUNDLE_RETRIEVAL`·`LIMITS`·웹 `BUNDLE_SETTINGS`는 그대로. 웹 화면에는 내놓지 않았다(`RetrievalSettings.tsx`의 도움말 타입만 `threshold`를 뺐다).
- CLI: `--threshold concept|question`(`retrieve`·`prompt`·`check-answer`·`eval`, `compare`는 받지 않음). `pnpm eval`은 12조합 모두에 적용한다(`settingGrid` 세 번째 인자).
- 테스트: `tests/retrieve.test.ts`(0개 판정, 기준 미만도 상한까지, 일치 0개 제외, 상한이 링크 몫을 정함, 미지정 = `concept`), `tests/search-settings.test.ts`, `tests/args.test.ts`, `tests/evaluate.test.ts`.
- 회귀: 작업 전후 `pnpm -s eval evals/sample_mart_faq.yaml`(`--rank-only` 포함), `pnpm -s eval evals/knowledge.yaml`, `pnpm -s compare` 출력 diff 없음. `pnpm test`(366)·`typecheck`·`lint`·`build:web` 통과.
- 결정과 이유는 ADR 0004 "기준을 질문 판정에만 쓰는 선택 항목" 절.

#### 결과: sample_mart_faq (본문+메타·BM25, 일치율 기준 0.3)

명령: `pnpm -s eval evals/sample_mart_faq.yaml --max K --threshold concept|question --split tune|holdout`. 칸은 근거 모두 찾음 tune / holdout · 평균 Recall tune / holdout · 불필요한 개념(tune+holdout). 답 없음 0개 선택은 모든 칸 tune 2/2, holdout 2/2, 답 있는데 0개는 모두 0.

| 방식 | 링크 | K=3 | K=5 | K=8 |
| --- | --- | --- | --- | --- |
| 지금(concept) | 끔 | 15/19 · 5/7 · 0.82/0.71 · 40 | 16/19 · 5/7 · 0.84/0.71 · 68 | 16/19 · 5/7 · 0.84/0.71 · 109 |
| 지금(concept) | 켬 | 15/19 · 6/7 · 0.82/0.86 · 47 | 16/19 · 6/7 · 0.84/0.86 · 79 | 16/19 · 6/7 · 0.84/0.86 · 131 |
| 질문 판정 | 끔 | 16/19 · 6/7 · 0.87/0.86 · 49 | 17/19 · 7/7 · 0.89/1.00 · 96 | 18/19 · 7/7 · 0.95/1.00 · 172 |
| 질문 판정 | 켬 | 끔과 같음 | 끔과 같음 | 끔과 같음 |

- 질문 판정에서는 키워드 후보가 상한을 다 채워 링크 개념이 한 번도 들어오지 않았다. 그래서 링크 켬·끔이 같다.
- 질문별(지금 방식·링크 켬·K=3 대비): `store-exchange`·`driver-phone` K=3부터 O, `points-same-day-2`·`cancel-points-coupons` K=5부터 O, `address-change-2` K=8부터 O. `delivery-time-change-2`는 K=8에서도 X(범위 밖). 나빠진 질문 없음.
- 명세의 메모리 실험(`rankMatches` 순서)과 비교: K=3·K=8은 같고, K=5는 `cancel-points-coupons`가 이번 구현(총점 순서, 주제 허브 +1 포함)에서 O라 24/26(메모리 실험 23/26).

#### 결과: knowledge (겹친 수, 기준 2, 본문+메타)

| 방식 | 링크 | K=3 | K=5 | K=8 |
| --- | --- | --- | --- | --- |
| 지금(concept) | 끔 | 5/7 · q6 2개 · 불필요 13 | 6/7(q8 △) · q6 2개 · 13 | K=5와 같음 |
| 지금(concept) | 켬 | 5/7 · q6 3개 · 14 | 7/7 · q6 3개 · 18 | K=5와 같음 |
| 질문 판정 | 끔 | 5/7 · q6 3개 · 15 | 7/7 · q6 4개 · 19 | K=5와 같음 |
| 질문 판정 | 켬 | 5/7 · q6 3개 · 15 | 7/7 · q6 4개 · 21 | K=5와 같음 |

- q5·q8은 K=3에서 두 방식 모두 △(상한 때문), K=5부터 O. q6(답 없음)은 겹친 수 기준으로 이미 실패하던 질문이라 질문 판정에서 상한만큼 더 고른다(번들 전체 4개).

#### 남은 일 (사용자 결정)

1. 질문 판정 방식에서 링크 확장을 쓸지. sample_mart_faq에서는 결과가 같아 이번 측정으로는 가를 수 없다.
2. sample_mart_faq에 `threshold: 'question'`과 상한(5 또는 8)을 `BUNDLE_RETRIEVAL`로 적을지, 기본값을 바꿀지.
3. 남은 1단계 항목(MRR@3·불필요한 개념 비율·답 없음 고른 개념 수 지표, `--max-sweep`, 지시문 문구)은 이번에 하지 않았다.
4. 2단계(모델 호출)는 하지 않았다.

### 2026-11-25 sample_mart_faq 전용 결정 보류 (사용자 방향 변경)

목표가 "sample_mart_faq 100%"에서 "처음 보는 번들에서도 설정을 고치지 않고 높은 점수"로 바뀌었다. 그래서 `threshold: 'question'`과 상한을 `BUNDLE_RETRIEVAL`에 적는 일과 기본값 변경은 [`.scratch/retrieval-generalization/`](../retrieval-generalization/spec.md) 0단계 기준선을 본 뒤에 정한다.

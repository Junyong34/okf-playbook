# 평가셋

번들마다 질문과 기대 근거를 적은 YAML 파일이다. 검색 설정을 바꿨을 때 결과를 같은 질문으로 비교하는 데 쓴다. 번들 밖에 두는 이유는 평가셋이 OKF 개념이 아니라서다(`pnpm validate`가 보지 않는다).

```sh
pnpm check-suite evals/knowledge.yaml
```

형식, 유형 값, 경로가 번들의 개념인지 검사하고 질문 수를 유형·split·검토 상태별로 센다. 오류가 있으면 종료 코드 1이다.

## 파일 형식

```yaml
format: okf-eval-suite/1          # 고정 값
bundle: bundles/sample_mart_faq   # 저장소 루트 기준 번들 디렉터리
description: 평가셋 설명          # 선택
questions:
  - id: delivery-time-change-2    # 파일 안에서 유일
    text: 배달 시각 변경 가능한가요?
    types: [paraphrase, ending-trap]
    group: delivery-time-change   # 선택. 같은 의도의 질문 묶음
    split: tune                   # 선택. tune 또는 holdout
    review: draft                 # draft 또는 confirmed
    note: 메모                    # 선택
    claims:                       # 답에 필요한 주장. 답이 없으면 []
      - claim: 매직배송 상품은 결제완료 단계에서 배송시간을 바꿀 수 있다.
        paths: [faqs/purchase/faq-232.md, faqs/purchase/faq-249.md]
        grade: core               # 선택. core(기본) 또는 support
        count: 2                  # 선택. 서로 다른 paths를 몇 개 골라야 찾은 것인가(기본 1)
```

## 필드의 뜻

- **`claims`**: 질문에 답하려면 필요한 주장 목록이다. 기대 근거를 경로가 아니라 주장 단위로 적는다. 주장 하나를 받치는 개념이 여럿이면 `paths`에 모두 적고, 그중 하나만 고르면 그 주장의 근거를 찾은 것으로 센다.
- **`count`**: "레시피 2개 추천해줘"처럼 개수를 요구하는 주장에 쓴다. `paths`는 조건을 만족하는 정답 후보 전체이고, 그중 서로 다른 개념을 `count`개 이상 골라야 그 주장을 찾은 것으로 센다. 1 이상 `paths` 수 이하의 정수다. 상한(`--max`, 기본 3)보다 크면 찾을 수 없다.
- **`grade`**: `core`는 답의 중심 주장, `support`는 있으면 좋은 보조 주장이다. nDCG 이득값은 채점 쪽에서 정한다(예: core 1.0, support 0.5).
- **`types`**: 질문 유형이다. 하나 이상 적고 여러 개를 함께 적을 수 있다.
  - `exact`: 번들의 표현과 같은 키워드나 고유명사로 묻는다.
  - `paraphrase`: 같은 뜻을 다른 말로 묻는다("배달 시각" ↔ "배송시간").
  - `ending-trap`: "가능한가요", "싶어요" 같은 공통 어미가 엉뚱한 개념의 점수를 올리기 쉽다.
  - `multi`: 주장이 둘 이상이거나 링크로 이어진 개념이 함께 필요하다.
  - `no-answer`: 번들에 답이 없다. `claims: []`이고 다른 유형과 함께 쓰지 않는다.
- **`split`**: 설정을 고를 때 쓰는 질문(`tune`)과 고른 설정을 확인하는 질문(`holdout`)을 나눈다. 회귀 확인용 평가셋은 비워 둔다.
- **`group`**: 같은 의도를 바꿔 쓴 질문 묶음이다. 같은 group은 같은 split에 있어야 한다. 원문은 tune, 바꿔 쓴 질문은 holdout처럼 나뉘면 확인 점수가 부풀기 때문이다.
- **`review`**: 사람이 주장과 경로를 확인했으면 `confirmed`다. 에이전트가 쓴 초안은 `draft`로 두고, `confirmed`로 바꾸는 것은 사람이 한다. 같은 검색기로 정답을 고르면 그 검색기에 유리한 정답이 되기 때문이다.

## 지금 있는 파일

- `knowledge.yaml`: `src/okf/compare.ts`의 `QUESTIONS` 여덟 문항. 기대 경로는 그대로 옮겼고 주장 문장·유형·grade는 초안이다. 개념이 4개뿐이라 회귀 확인에 쓴다.
- `sample_mart_faq.yaml`: 하이브리드 검색 실험용 30문항(tune 21, holdout 9). 정답은 FAQ 본문을 읽고 정한 초안이다.
- `hf_faq.yaml`: 한국주택금융공사 FAQ 평가셋 36문항(tune 25, holdout 11, 모두 draft). 본문을 보지 않은 모델(`codex/gpt-6.2-sol`, medium)이 질문 초안을 쓰고 검색기 없이 grep으로 정답을 확인했다.
- `recipe_db.yaml`: 식약처 조리식품 레시피 DB 평가셋 38문항(tune 26, holdout 12, 답 없음 6, 모두 draft). "아기가 먹을 수 있는 계란반찬 2개 추천해줘"처럼 사용자 말투의 추천·조건형 질문이다. 정답은 검색기 없이 요리종류·조리방법·재료·영양성분을 스크립트로 걸러 정했고(`.scratch/recipe-eval-rewrite/`), 데이터에 없는 조건(아기, 다이어트 등)은 정답 조건에서 빼고 `note`에 적었다. 수치·영양을 묻는 사실 확인형 이전 판(40문항)은 `.scratch/recipe-eval-rewrite/recipe_db.facts-v1.yaml`에 있다.

## 채점

```sh
pnpm eval evals/sample_mart_faq.yaml [--max 3] [--min N] [--scoring bigram|bm25] [--k1 N] [--b N] [--split tune|holdout]
```

검색 설정 12조합(점수 방식 겹친 수/BM25 × 본문/본문+메타 × 제목·태그 가산 × 링크 확장)으로 질문마다 고른 개념을 채점한다. 검색 설정은 평가셋의 `bundle`로 번들별 검색 설정(`src/okf/search-settings.ts`)을 찾아 쓰고, 다른 CLI와 같은 인자로 덮어쓴다. 기준은 점수 방식마다 단위가 달라서 `--min`은 번들의 점수 방식 단위다(sample_mart_faq는 BM25 일치율 0~2, knowledge는 겹친 수 총점). 다른 점수 방식의 조합은 그 방식의 기본 기준(겹친 수 2, BM25 0.3)을 쓴다. BM25 조합 이름 끝에는 `·BM25`가 붙는다. `--threshold question`을 주면 12조합 모두 기준을 질문 판정에만 쓴다(기준을 넘는 개념이 있으면 순위 상위를 상한까지, 없으면 0개. ADR 0004). 상한을 넓힐 때 효과를 보려면 `--max`와 함께 쓴다.

- **근거 모두 찾음**: 답이 있는 질문에서 core 주장마다 `paths` 중 하나 이상을 골랐다.
- **평균 Recall**: 주장 중 근거를 찾은 비율의 질문 평균(support 포함).
- **MRR**: 기대 경로가 처음 나온 순위의 역수 평균. 상한 안에 없으면 0.
- **답 없음 0개 선택**: 답이 없는 질문에서 개념을 하나도 고르지 않았다.

### 순위만 보기와 기준 곡선

위 표는 순위(어떤 개념이 위로 오는가)와 기준(답 없는 질문에서 0개를 고르는가)을 한 번에 본다. 둘을 따로 보려면 옵션을 붙인다. 옵션을 붙이면 위 표는 찍지 않는다.

```sh
pnpm eval evals/sample_mart_faq.yaml --rank-only [--max 3]
pnpm eval evals/sample_mart_faq.yaml --curve [--max 3] [--split tune]
pnpm eval evals/knowledge.yaml --curve
```

- **`--rank-only`(순위만)**: 답 있는 질문만 본다. 기준·가산·링크 확장 없이, 질문과 겹친 bigram이 1개 이상인 개념을 본문 점수(겹친 수 또는 BM25) 내림차순으로 줄 세워 상위 `--max`개로 근거 모두 찾음·평균 Recall·MRR을 낸다. 점수 방식 2 × fields(본문, 본문+메타) 4조합이고, `--split`이 없으면 전체·tune·holdout 행을 함께 찍는다. 점수 방식이 순위를 얼마나 바꾸는지 본다.
- **`--curve`(기준 곡선)**: 점수 방식마다 기준 목록(겹친 수 총점 0~8, BM25 일치율 0~0.6을 0.05 간격)으로 검색해 답 없음 0개 선택, 답 있는데 0개, 근거 모두 찾음·평균 Recall·MRR, 고른 개념 합계를 낸다. 기준을 올릴수록 답 없음 0개 선택은 늘고 답 있는데 0개도 는다. 두 값이 함께 좋은 구간에서 기준을 고른다. 검색 설정은 번들별 검색 설정(웹과 같다) 위에 `--fields body|body+meta`, `--no-links`, `--boost-meta`, `--k1`, `--b`로 덮어쓴다. 기준은 tune 질문(`--split tune`)으로 고르고 holdout으로 확인한다.

웹의 **평가 화면**(`/eval`, 디버깅 화면 아래 메뉴)도 같은 채점 함수로 결과를 보여 준다. 검색 설정을 바꿔 가며 설정별 비교표·유형별 결과·질문별 고른 개념과 정답 근거를 보고, 기록 저장으로 결과를 남겨 두면 다음에 설정이나 검색 코드를 바꾼 뒤 질문별로 좋아진 것과 나빠진 것을 비교한다. 기록은 브라우저 localStorage에 번들별로 남는다.

검색 단계만 채점한다. 모델 답변의 정확도는 따로 재야 한다. nDCG와 질문별 설정 간 승패표는 다음 작업이다([하이브리드 검색 실험 설계](../docs/hybrid-search/research.md)).

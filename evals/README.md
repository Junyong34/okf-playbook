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
```

## 필드의 뜻

- **`claims`**: 질문에 답하려면 필요한 주장 목록이다. 기대 근거를 경로가 아니라 주장 단위로 적는다. 주장 하나를 받치는 개념이 여럿이면 `paths`에 모두 적고, 그중 하나만 고르면 그 주장의 근거를 찾은 것으로 센다.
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
- `sample_mart_faq.yaml`: 하이브리드 검색 실험용. 지금은 실측한 두 질문만 있다.

`pnpm compare`는 아직 이 파일을 읽지 않는다. 채점(Recall@k, nDCG@k, MRR)과 비교 CLI 연결은 다음 작업이다([하이브리드 검색 실험 설계](../docs/hybrid-search/research.md)).

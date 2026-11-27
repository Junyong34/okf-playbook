# 01. 한국주택금융공사 FAQ 번들 만들기 (okf-generate 스킬)

Status: done (2026-11-27)

새 세션에서 이 파일만 읽고 시작할 수 있게 적었다. 배경은 [0단계 명세](../spec.md)에 있다. 요약하면, sample_mart_faq 한 번들에 맞춘 검색 조정이 다른 번들에서도 통하는지 재려고 평가 번들을 늘린다. 이 번들은 **조정 번들, 메타 보강판**이다.

## 이미 한 것 (2026-11-25)

- 원본을 `source/hf_faq/hf-faq.csv`에 받았다. 받은 그대로이고 인코딩은 **CP949**다. 출처, 이용 조건(제한 없음), 받은 날짜, SHA-256은 `source/hf_faq/README.md`에 있다.
- 행 280개. 열은 질문내용(`[카테고리] 질문`), 답변내용, 공개상태(모두 Y), 조회수, 등록일시, 수정일시.
- 카테고리 9개: 보금자리론 105, 주택연금 50, 개인보증 50, 보증거절 사유 24, 전세지킴보증 22, 홈페이지 10, 주택연금(신탁방식) 9, 신용회복 7, 전세사기피해자 보금자리론 3.
- 답변 길이 중앙값 241자, 최대 2,473자. HTML 태그가 있는 답변 11건, URL이 있는 답변 7건.
- AGENTS.md 디렉터리 구조에 `source/hf_faq/`를 적었다. `bundles/hf_faq/`는 만들면서 적는다.

## 만드는 방법

**`/okf-generate` 스킬(`.claude/skills/okf-generate/SKILL.md`)의 절차 1~9를 따른다.** 스킬 파일은 고치지 않는다(AGENTS.md "공식 OKF 스킬"). 이 저장소에 맞춰 바꾸는 점은 다음과 같다.

| 스킬 절차 | 이 저장소에서 |
| --- | --- |
| 1. 범위 | 번들 루트 `bundles/hf_faq/`. 원본은 `source/hf_faq/hf-faq.csv` 하나. 읽을 수 없는 자료는 없다 |
| 2. 트리 계획 | 파일이 10개를 넘으므로 계획한 트리를 사용자에게 먼저 보여 준다(스킬 규칙). 아래 "변환 규칙"의 트리를 보여 주면 된다 |
| 3. 개념 쓰기 | `type: FAQ`, 주제 허브는 `type: Topic`(sample_mart_faq의 이름을 그대로 쓴다). `generated.by`는 `claude-code/<모델>` |
| 5. 출처·신뢰 | `verified`는 적지 않는다(스킬 규칙 4와 AGENTS.md `human:` 규칙). `stale_after`도 넣지 않는다(원본에 검토 주기가 없음) |
| 7. index·log | 루트 `index.md`에 `okf_version: "0.3"`, `title`, `description`. `license`는 원본에 라이선스 이름이 없으므로 넣지 않고 `references/index.md`에 이용 조건을 적는다 |
| 8. 검증 | `python3 scripts/validate.py` 대신 **`pnpm validate bundles/hf_faq`**. 대조가 필요할 때만 `pnpm okf:validate bundles/hf_faq`. `docs/team-rules.md`의 `team/*` 경고도 고친다 |
| 9. 보고 | 스킬 보고 항목 + 아래 완료 조건 |

참고할 기존 번들: `bundles/sample_mart_faq/`. 특히 `faqs/purchase/faq-245.md`(FAQ 형식), `topics/index.md`(주제 허브 목차), `references/index.md`, `log.md`(2026-11-20 항목이 메타 보강을 어떻게 했는지 적은 기록)를 본다.

## 변환 규칙

이 규칙은 평가 질문을 쓰기 전에 확정하고 번들 `log.md`에 옮긴다. 확정한 뒤에는 평가 결과를 보고 번들을 고치지 않는다. 고쳐야 하면 `log.md`에 날짜와 이유를 남기고, 그 뒤 평가는 별도 기록으로 센다.

1. **개념 하나 = CSV 행 하나.** `faqs/<카테고리>/faq-NNN.md`. NNN은 CSV 행 순서(머리글 다음 행이 000). 카테고리 폴더는 영문 소문자 슬러그(예: `bogeumjari`, `pension`, `pension-trust`, `guarantee`, `guarantee-refusal`, `jeonse-guard`, `homepage`, `credit-recovery`, `fraud-victim-loan`). 파일 이름이 대소문자만 다른 경우가 없게 한다.
2. **title.** 질문내용에서 `[카테고리]` 접두어를 뺀 원문 그대로.
3. **본문.** `# 답변` 아래에 답변내용을 둔다. 형식만 바꾼다: HTML 태그 제거, `□`·`○` 항목은 Markdown 목록, URL은 링크. 문장과 숫자는 바꾸지 않는다. 주장마다 원본 각주 `[^hf-faq]`(스킬 절차 5-4).
4. **보강 메타(sample_mart_faq와 같은 수준).**
   - `description`: 질문의 뜻을 한 문장으로 쓰고, 고객이 쓸 법한 다른 표현을 함께 넣는다.
   - `tags`: 카테고리 이름, 상품명, 주제어, `FAQ`.
   - 보강은 원문만 보고 한다. 평가 질문(`evals/hf_faq.yaml`)이 이미 있더라도 보지 않는다.
5. **구조.** `faqs/index.md`와 카테고리별 `index.md`. 카테고리를 가로지르는 주제 허브 `topics/`를 두고 FAQ마다 주제 하나에 속하게 한다. FAQ 끝에 `## 관련 문서`(주제 허브와 형제 FAQ 링크).
6. **출처.** `references/hf-faq.csv`(원본 사본, 바꾸지 않음)와 `references/index.md`(출처 URL, 받은 날짜, 이용 조건, 인코딩 CP949). FAQ의 `sources`는 `id: hf-faq`, `resource: /references/hf-faq.csv`. 각주는 "원본 CSV의 N행(머리글 다음 행을 0으로)".
7. **원문끼리 모순이 있어도 통일하지 않는다.** 발견하면 `log.md`에 적기만 한다.
8. **날짜.** CSV의 수정일시는 각주 설명에만 남긴다.

## 확인할 것 (시작할 때 사용자에게 묻는다)

1. 규칙 5(주제 허브·관련 문서까지 보강)를 sample_mart_faq와 똑같이 할지. 에이전트 추천은 "똑같이". 구조가 같아야 분야만 바뀐 비교가 된다.
2. 규칙 7(원문 모순을 통일하지 않음). sample_mart_faq에서는 사용자 결정으로 통일했다.
3. 원문 카테고리 9개를 그대로 폴더로 쓸지. `주택연금(신탁방식)` 9건, `전세사기피해자 보금자리론` 3건은 작다. 초안은 그대로 쓰는 것이다.

## 완료 조건

- `pnpm validate bundles/hf_faq`에 오류가 없다. 남긴 경고는 이유를 적는다.
- FAQ 280개가 모두 있고, 각각 주제 허브 하나에 속한다.
- 변환 규칙과 보강 방식이 `bundles/hf_faq/log.md`에 있다.
- AGENTS.md 디렉터리 구조에 `bundles/hf_faq/`를 적는다.
- 웹 화면이 `bundles/` 아래를 자동으로 찾으므로 `pnpm dev`에서 번들이 보이는지 확인한다. `BUNDLE_SETTINGS`·`BUNDLE_RETRIEVAL`에는 적지 않는다(기본값 점수를 재야 하므로).
- `pnpm test`, `pnpm typecheck`, `pnpm lint`가 통과한다.
- 이 파일 아래 `## Comments`에 결과(만든 파일 수, 주제 허브 목록, 발견한 원문 모순, 검증 결과)를 덧붙이고 Status를 바꾼다.

## 하지 않을 것

- 평가 질문 쓰기(이슈 03, 번들 본문을 본 세션이 쓰지 않는다)
- 검색 설정 변경, 평가 실행
- `verified`에 `human:` 기록
- 확인 번들(최소 메타판) 만들기. 원본을 아직 고르지 않았다(명세 "원본 자료 후보", 추천은 근로기준법)

## Comments

### 2026-11-27 (antigravity/gemini-4-neon)

- **사용자 확인 결과**: 확인 사항 세 가지 모두 추천안대로 정했다(규칙 5: 주제 허브와 관련 문서까지 보강, 규칙 7: 원문 모순은 통일하지 않고 `log.md`에 기록만, 카테고리 9개 폴더 그대로 유지). 작업 시작 전 기존 워킹 트리 변경 사항을 `651b09c`로 커밋했다.
- **만든 파일 수**: 총 319개 (문서 318개, asset 1개)
  - FAQ (`type: FAQ`): 280개 (`faqs/<카테고리>/faq-000.md` ~ `faq-279.md`, 9개 카테고리 폴더)
  - 주제 허브 (`type: Topic`): 24개 (`topics/*.md`, 280개 FAQ가 정확히 1개 주제에 속함)
  - 목차와 이력: 14개 (루트 `index.md`, `log.md`, `references/index.md`, `faqs/index.md`, 카테고리별 `index.md` 9개, `topics/index.md`)
  - 원본 사본: 1개 (`references/hf-faq.csv`, `source/hf_faq/hf-faq.csv`와 SHA-256 일치)
- **주제 허브 목록 (24개)**:
  - 보금자리론(6): `bogeumjari-overview`(15), `bogeumjari-eligibility`(13), `bogeumjari-income-limit`(17), `bogeumjari-rates-benefits`(17), `bogeumjari-apply-refinance`(16), `bogeumjari-repayment-changes`(15)
  - 전세사기 피해 지원(1, 3개 카테고리 횡단): `jeonse-fraud-support`(13)
  - 주택연금과 신탁방식(6, 2개 카테고리 횡단): `pension-overview`(14), `pension-loan-repayment`(10), `pension-payment-costs`(12), `pension-apply-changes`(12), `pension-death-inheritance`(4), `pension-trust`(7)
  - 개인보증(4): `guarantee-products`(11), `guarantee-eligibility`(14), `guarantee-limit-fee`(12), `guarantee-process-changes`(10)
  - 전세지킴보증(3): `jeonse-guard-eligibility`(8), `jeonse-guard-maintenance`(7), `jeonse-guard-claim`(7)
  - 신용회복과 보증거절(3, 3개 카테고리 횡단): `credit-recovery-debt`(12), `refusal-credit-debt`(7), `refusal-system-input`(17)
  - 홈페이지(1): `homepage-certificates`(10)
- **발견한 원문 모순과 시점 차이 (통일하지 않고 `bundles/hf_faq/log.md`에 기록)**:
  - 보금자리론 중도상환수수료율: `faq-240`(수정 2024-02-08)은 `0.7%` 단일 기준으로 안내하고, `faq-248`(수정 2025-10-02)은 대출 실행 시점에 따라 1.2% / 0.9% / 면제 / 0.7% / `2025.4.1. 이후 0.5%`로 나누어 안내한다.
  - 주택연금 등록면허세 감면: `faq-015`(수정 2023-09-11)에 2025년 일몰 기준 문구가 옛 시점 그대로 남아 있다.
  - 유사하거나 중복된 질문: `faq-023`/`faq-079`, `faq-107`/`faq-132`, `faq-114`/`faq-189`, `faq-002`/`faq-266` 등 비슷한 질문이 원문에 함께 들어 있으며, 같은 주제 허브 안에서 형제 문서로 이었다.
- **검증 결과**:
  - `pnpm validate bundles/hf_faq`: 문서 318개, asset 1개, 오류 0개, 경고 0개, 정보 0개.
  - `pnpm okf:validate bundles/hf_faq`: `318 files checked: 0 errors, 0 warnings, 0 info. The bundle is conformant.`
  - `AGENTS.md` 디렉터리 구조를 갱신했고 `BUNDLE_SETTINGS`와 `BUNDLE_RETRIEVAL`은 건드리지 않았다.

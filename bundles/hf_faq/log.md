# 번들 변경 이력

## 2026-11-27

* 공공데이터포털의 `한국주택금융공사_FAQ 내역_20260702`(`source/hf_faq/hf-faq.csv`, CP949, 280행)을 OKF v0.3 번들로 변환했다.
* [원본 CSV 사본](references/hf-faq.csv)을 수정 없이 두고, [원본 자료 목차](references/index.md)에 출처 URL·받은 날짜·이용 조건(제한 없음)·인코딩·SHA-256을 기록했다.
* 카테고리 9개를 영문 소문자 폴더(`bogeumjari`, `pension`, `pension-trust`, `guarantee`, `guarantee-refusal`, `jeonse-guard`, `credit-recovery`, `fraud-victim-loan`, `homepage`)로 두고 [FAQ 카테고리](faqs/index.md) 아래에 280개 FAQ(`type: FAQ`)를 생성했다.
* 카테고리를 가로지르는 질문 의도별 주제 허브 24개(`type: Topic`)를 [주제](topics/index.md)에 만들고, 280개 FAQ 모두가 정확히 하나의 주제 허브에 속하도록 연결했다. 각 FAQ 끝에 `## 관련 문서`(소속 주제 허브와 형제 FAQ 상대 경로 링크)를 붙였다.

### 변환 규칙 및 메타 보강 방식

* **개념 단위**: CSV 데이터 행 하나를 FAQ 파일 하나(`faqs/<카테고리>/faq-NNN.md`, 머리글 다음 행이 `000`)로 변환했다.
* **제목(`title`)**: `질문내용`에서 `[카테고리]` 접두어를 뺀 원문 그대로 사용했다.
* **본문(`# 답변`)**: 원문의 문장과 숫자는 바꾸지 않고 형식만 정리했다(`□`·`○`·`ㅇ`·`●`·`ㅁ`·`-` 기호는 Markdown 목록으로, URL은 Markdown 링크로, `<제목>` 형태 꺾쇠는 이스케이프). 각 문단·항목마다 `[^hf-faq]` 각주를 달고, 각주 설명에 CSV 행 번호와 수정일시를 남겼다.
* **메타 보강**: `description`에 질문 의도와 고객이 쓸 법한 다른 표현(동의어·구어체)을 한 문장으로 넣고, `tags`에 카테고리 이름·상품명·주제어·`FAQ`를 YAML 목록으로 넣었다. 보강은 원문만 보고 수행했다.
* **신뢰·수명주기**: `generated.by`는 `antigravity/gemini-4-neon`으로 기록했다. 이번 실행에서 생성한 내용이므로 `verified`는 넣지 않았고, 원본에 검토 주기가 없으므로 `stale_after`도 넣지 않았다.

### 발견한 원문 모순 및 시점 차이 (통일하지 않음)

규칙 7에 따라 원문끼리 숫자가 다르거나 시점이 다른 항목은 통일하지 않고 그대로 두었으며 아래에 기록한다.

* **보금자리론 중도상환수수료율**: [bogeumjari/faq-240](faqs/bogeumjari/faq-240.md)(수정 2024-02-08)는 조기(중도)상환수수료율을 `0.7%` 단일 기준으로 안내하는 반면, [bogeumjari/faq-248](faqs/bogeumjari/faq-248.md)(수정 2025-10-02)은 대출 실행 시점에 따라 1.2% / 0.9% / 면제 / 0.7% / `2025.4.1. 이후 0.5%`로 단계별 안내한다.
* **주택연금 가입 시 등록면허세 감면 시점**: [pension/faq-015](faqs/pension/faq-015.md)(수정 2023-09-11)에 2025년 일몰 기준 서술이 과거 시점 문구 그대로 남아 있다.
* **유사·중복 질문 존재**: [pension/faq-023](faqs/pension/faq-023.md)과 [pension/faq-079](faqs/pension/faq-079.md)(근저당 방식 사망 시 처리), [bogeumjari/faq-107](faqs/bogeumjari/faq-107.md)과 [bogeumjari/faq-132](faqs/bogeumjari/faq-132.md)(신청 중 금리 변동), [bogeumjari/faq-114](faqs/bogeumjari/faq-114.md)과 [bogeumjari/faq-189](faqs/bogeumjari/faq-189.md)(개인회생 중 보금자리론), [guarantee/faq-002](faqs/guarantee/faq-002.md)과 [guarantee/faq-266](faqs/guarantee/faq-266.md)(청년 월세/전·월세보증 자격요건) 등 유사 질문이 원문에 공존하며, 각각 같은 주제 허브 안에서 형제 문서로 연결했다.

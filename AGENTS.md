# AGENTS.md

OKF(Open Knowledge Format) v0.3을 학습하고, 반품·환불 지식 번들로 근거를 붙인 질의응답을 실습하는 저장소.

## 명령

- 수정 후 확인: `pnpm test` · `pnpm typecheck` (루트 + web 타입 검사) · `pnpm lint`
- 번들을 고쳤으면: `pnpm validate bundles/<이름>`
- 웹: `pnpm dev:api`(Express, 127.0.0.1:3001)와 `pnpm dev`(Vite)를 각각 실행한다. 키 없이도 디버깅 화면의 "조립만 보기"는 동작한다

## 디렉터리 구조

```
okf-playbook/
├── AGENTS.md                  # 에이전트용 안내 (이 파일)
├── CLAUDE.md                  # AGENTS.md를 불러옴
├── README.md                  # 저장소 소개
├── GLOSSARY.md                # 용어집 (개념·메타 필드·인용 등 정한 말과 피할 말)
├── docs/                      # 학습 계획과 기록
│   ├── README.md
│   ├── adr/                   # 결정 기록. 코드 주석 대신 여기 적는다 (0001 주제 허브 검색, 0002 검증 규칙 코드, 0003 명세 해석, 0004 검색·인용 검사, 0005 웹 생성·상태, 0006 웹 플랫폼 제약, 0007 탐색 방식·캐싱·도구 루프)
│   ├── agents/                # 에이전트 스킬 설정 (이슈 트래커, 라벨, 도메인 문서 규칙)
│   ├── images/                # README용 웹 화면 스크린샷 (상담·디버깅·그래프)
│   ├── okf-interview-guide.md # OKF 개념·저장소 아키텍처·검색 설정 9개·평가·기술면접 Q&A 통합 가이드
│   ├── okf-learning-plan.md   # 전체 학습·실습 계획 (기준 문서)
│   ├── okf-modules.md         # src/okf 모듈별 역할과 CLI별 흐름 (구조를 바꾸면 함께 갱신)
│   ├── answer-pipeline.md     # 질문 → 답변 처리 순서와 단계별 고도화 지점 (흐름을 바꾸면 함께 갱신)
│   ├── search-options.md      # 검색 설정 Options 항목별 개념·원리·비유 (옵션을 바꾸면 함께 갱신)
│   ├── hybrid-search/         # 하이브리드 검색 문서 (README 목차, research.md 리서치·실험 설계, glossary.md 용어 해설)
│   ├── retrieval-techniques/  # 검색·답변 정확도 기술 조사 (README 목차·hybrid-search와의 관계, research.md 기술별 판단·RAG/CAG/GraphRAG 판정)
│   ├── okf-v0.3-changes.md    # v0.2 → v0.3 변경 안내 (깨지는 변경, 절 번호 대응, 이 저장소의 결정)
│   ├── okf-skills-comparison.md # 공식·외부 OKF 스킬 비교
│   ├── voc-answer-guide.md    # 상담 말투 가이드 (디버깅 화면 말투 설정이 지시문 뒤에 붙임, 근거로 쓰지 않음)
│   ├── team-rules.md          # OKF 명세 위에 정한 팀 규칙 (validate.ts가 team/* 경고로 검사)
│   └── sessions/              # 회차별 학습 노트
├── learn/                     # /teach 학습 공간 (절차: learn/README.md)
│   ├── MISSION.md · RESOURCES.md · NOTES.md
│   ├── lessons/               # 레슨 HTML (0001-*.html)
│   ├── reference/             # 요약본·용어집 HTML
│   ├── assets/                # 공용 CSS·퀴즈·OKF 검사기·경로 연습·bigram 실습
│   └── learning-records/      # 익힌 것 기록 (0001-*.md)
├── .agents/skills/            # Codex용 공식 OKF 스킬 (okf-generate·okf-consume, 손대지 않음)
├── .claude/skills/            # Claude Code용 같은 스킬 사본 (출처 커밋은 sync 스크립트의 COMMIT)과 저장소 스킬 delete-comment
├── scripts/
│   ├── sync-okf-skills.sh     # 공식 스킬을 고정 커밋에서 받아 위 두 위치에 복사 (pnpm okf:sync-skills [커밋])
│   ├── lint-comments.ts       # 주석 금지 lint (pnpm lint:comments [--list 파일 · --strip 파일 · --update])
│   ├── comment-baseline.json  # 파일별 허용 주석 수. 줄이기만 한다 (래칫)
│   ├── fetch-recipe-db.ts     # 식품안전나라 COOKRCP01 원본을 받은 바이트 그대로 bundles/recipe_db/references/에 저장 (pnpm recipe:fetch, 키는 .env의 FOODSAFETY_API_KEY. 이미 받았으면 받지 않음)
│   ├── recipe-ingredients.ts  # 레시피 주재료 추출·동의어·카테고리 태그 정규화 규칙
│   └── build-recipe-bundle.ts # bundles/recipe_db/references/ 원본 JSON → bundles/recipe_db/ 변환 (pnpm recipe:build, 원본 JSON과 log.md는 건드리지 않음. 다시 돌려도 같은 파일)
├── .scratch/                  # 로컬 Markdown 이슈·스펙 (필요할 때 생성)
│   ├── okf-v0.3-migration/    # v0.3 마이그레이션 스펙 (spec.md: 결정 사항과 하지 않을 일)
│   ├── okf-web-ui/            # 웹 화면(상담·디버깅·그래프) 스펙과 이슈(issues/01: 큰 번들 그래프 배치가 느림)
│   ├── retrieval-generalization/ # 번들이 바뀌어도 검색이 잘 되는지 재는 체계(0단계) 스펙과 이슈
│   ├── recipe-eval-rewrite/   # 레시피 평가셋을 추천·조건형 질문으로 바꾼 기록 (정답 생성 스크립트, 이전 판 백업)
│   └── comment-cleanup/       # 주석 정리 기록과 우회 구현 이슈
├── source/                    # OKF로 변환하기 전 데이터·출처 기록 (원본 파일은 번들 references/에만 한 벌 둔다)
│   ├── sample-faq.json       # FAQ 테스트 샘플
│   ├── hf_faq/               # 한국주택금융공사 FAQ 출처·이용 조건·SHA-256 README (원본 CSV는 bundles/hf_faq/references/)
│   └── recipe_db/            # 식약처 조리식품 레시피 DB 출처·건수·SHA-256 README (원본 JSON은 bundles/recipe_db/references/)
├── bundles/                   # OKF 번들 모음. 번들 하나 = 하위 디렉터리 하나 (CLI 기본값은 bundles/knowledge)
│   ├── knowledge/             # 반품·환불 실습 번들 (번들 루트)
│   │   ├── index.md           # 번들 메타데이터(okf_version: "0.3", title, description), 목차
│   │   ├── references/
│   │   │   └── returns-faq.md # 원문 개념 (type: Reference), returns.md의 출처
│   │   ├── policies/
│   │   │   ├── returns.md
│   │   │   └── return-exceptions.md
│   │   └── processes/
│   │       └── refunds.md
│   ├── sample_mart_faq/       # 테스트용 마트 FAQ의 OKF v0.3 번들
│   │   ├── index.md · log.md  # 번들 목차와 변경 기록
│   │   ├── faqs/              # 카테고리별 목차와 질문별 Markdown
│   │   ├── topics/            # 카테고리를 가로지르는 주제 허브 28개 (type: Topic, FAQ마다 하나에 속함) + topics/index.md
│   │   └── references/        # 원본 JSON 사본과 자료 목차
│   ├── hf_faq/                # 한국주택금융공사 FAQ의 OKF v0.3 번들 (조정 번들, 메타 보강판)
│   │   ├── index.md · log.md  # 번들 목차와 변경 기록(변환 규칙·원문 모순 포함)
│   │   ├── faqs/              # 카테고리 9개별 목차와 FAQ 280개 (type: FAQ)
│   │   ├── topics/            # 카테고리를 가로지르는 주제 허브 24개 (type: Topic, FAQ마다 하나에 속함)
│   │   └── references/        # 원본 CSV 사본(CP949)과 출처·이용 조건 목차
│   └── recipe_db/             # 식약처 조리식품 레시피 DB의 OKF v0.3 번들 (주재료·동의어 태그 보강판. pnpm recipe:build가 만든다)
│       ├── index.md · log.md  # 번들 목차(스크립트)와 변경 기록(사람이 씀: 변환 규칙·건수·빈 값·중복·이상 글자)
│       ├── recipes/           # 요리종류 6개 폴더별 목차와 레시피 1,156개 (type: Recipe, rcp-<RCP_SEQ>.md)
│       └── references/        # 원본 JSON 사본 2개와 출처·이용 조건·SHA-256 목차
├── shared/claude/             # 웹·서버 공용 모델 옵션·가격표(models.ts), 도구 정의(tools.ts), 요청 변환(apiRequest.ts), 타입(types.ts), 생성·탐색 이벤트 프로토콜(protocol.ts: NDJSON 인코딩·디코딩·요청 검증·오류 문구)
├── src/okf/                   # 검증·검색 로직 (파일 시스템과 분리, 웹 UI에서 재사용)
│   ├── types.ts               # Bundle = Map<경로, 내용>, Issue
│   ├── load.ts                # 디렉터리 → Bundle
│   ├── bundle-meta.ts         # 번들 메타데이터 읽기(readBundleMeta, okf_version 검사; 웹·서버 공용)
│   ├── concept.ts             # 개념 읽기: 파일을 한 번 나누고 파싱 (frontmatter 상태, 링크, Concept). 다른 모듈은 이 결과를 읽는다
│   ├── tools.ts               # 메모리 번들 도구 순수 함수(toolRead·toolScan·toolGrep·executeBundleTool, frontmatter 제거)
│   ├── search-settings.ts     # 검색 설정: 기본값·범위·번들별 설정·덮어쓰기·검증·같은지·설명 (웹·CLI·평가 공용)
│   ├── args.ts                # CLI 인자 → 검색 설정 검증 (retrieve·prompt·check-answer·compare 공용)
│   ├── ask.ts                 # 질의응답: 검색 → 신뢰·주의 판정 → 프롬프트 (CLI·웹 UI 공용)
│   ├── validate.ts            # Bundle → Issue[] (3회차 실습, 공식 검증기 규칙 이식. 검증 기준)
│   ├── retrieve.ts            # Bundle + 질문 → 고른 개념과 이유 (4회차 실습)
│   ├── answer.ts              # 프롬프트 만들기, 답변 인용 검사 (5회차 실습)
│   ├── request.ts             # 웹 화면의 모델 요청 조립(search·all·toc·agent): system(지시문+답변 형식+말투 설정)·user(날짜+문서/목차/인덱스+질문)와 요청 조립 기록
│   ├── compare.ts             # 검색 설정 비교, 판정과 표 (6회차 실습)
│   ├── suite.ts               # 평가셋 YAML 읽기·검사 (형식 okf-eval-suite/1, evals/README.md)
│   ├── evaluate.ts            # 평가셋 채점: 근거 모두 찾음·Recall·MRR·답 없음 0개 선택, 검색 설정 조합표, 순위만 지표, 기준 곡선
│   ├── provenance.ts          # sources·각주 검사, 출처 따라가기 (7회차 실습)
│   ├── trust.ts               # verified 신뢰 등급, status·stale_after 주의 (8회차 실습)
│   └── graph.ts               # 링크·출처 그래프, 역링크, Mermaid (9회차 실습)
├── tests/                     # node:test (pnpm test)
├── cli/                       # 루트 pnpm 명령이 실행하는 OKF CLI 진입점
│   ├── validate.ts                # 번들 검증 CLI (pnpm validate [dir])
│   ├── retrieve.ts                # 질문별 개념 검색 CLI, 고른 개념마다 신뢰·주의 표시 (pnpm retrieve "질문" [--fields --no-links --max --min --boost-meta --scoring bigram|bm25 --threshold concept|question --k1 --b --dir --now])
│   ├── prompt.ts                  # 모델에 붙여 넣을 프롬프트 출력 (pnpm prompt "질문")
│   ├── check-answer.ts            # 저장한 답변의 인용 검사 (pnpm check-answer "질문" answers/qN.txt [--prompt answers/qN.prompt.txt])
│   ├── compare.ts                 # 질문 목록 × 세 설정 비교표 출력 (pnpm compare [--max --min])
│   ├── check-suite.ts             # 평가셋 형식·경로 검사 (pnpm check-suite evals/<번들>.yaml)
│   ├── eval.ts                    # 평가셋 × 검색 설정 12조합(점수 방식 2 × 설정 6) 채점표 (pnpm eval evals/<번들>.yaml [--max --min --scoring --threshold --k1 --b --split], 순위만 --rank-only, 기준 곡선 --curve [--fields --no-links --boost-meta])
│   ├── trace.ts                   # 개념의 출처를 원문까지 따라가기 (pnpm trace policies/returns.md)
│   └── graph.ts                   # 번들 그래프 출력 (pnpm graph [--mermaid])
├── answers/                   # 질문별 모델 답변 (q1.txt ~ q6.txt 자리, 현재 q4.txt만 있음. 저장 방법은 answers/README.md)
├── evals/                     # 번들별 평가셋 YAML (knowledge.yaml, sample_mart_faq.yaml, hf_faq.yaml, recipe_db.yaml). 형식은 evals/README.md
├── evaluation.md              # 질문별 검색·답변 평가표 (4~9회차에 채움)
├── package.json · tsconfig.json  # Node 22.18+ TS 직접 실행, yaml 패키지
├── .env.example               # 로컬 Express용 ANTHROPIC_API_KEY, 레시피 원본 받기용 FOODSAFETY_API_KEY 예시 (값 없이 이름만, .env로 복사)
├── server/                    # 로컬 Express API (pnpm dev:api). app.ts = createApp({ generate, explore }), bundles.ts = 허용 번들 목록 로딩(loadAllowedBundle), agent.ts = 수동 도구 루프(explore), generate.ts = SDK 호출 결과 → GenerationResult, errors.ts = SDK 오류 → GenerationError(화면 문구), index.ts = 키 읽기·listen. 의존성은 server/package.json
├── web/                       # 웹 화면 (pnpm dev / pnpm build:web), 웹 의존성은 web/package.json
│   ├── vite.config.ts · tsconfig.json · index.html
│   └── src/
│       ├── app/               # 앱 틀: 테마·라우터·좌측 메뉴(AppShell + SideNav)
│       ├── config/            # 번들 자동 탐색·번들별 설정(bundles.ts)·번들별 답변 형식(answerFormats.ts)·평가셋 읽기(evals.ts)·라우트·모델 표시 및 기본값(models.ts)
│       ├── lib/               # 브라우저 번들 로딩과 Claude 호출(claude/generate.ts·claude/explore.ts)
│       ├── features/          # 화면별 기능: bundles·qa(공용 처리, 실행 store는 qa/runs.ts, 번들별 store 모음은 qa/QaSessionsProvider.tsx)·chat(상담, 대화 기록 저장은 chat/history.ts·session.ts)·debug(디버깅: RunComparisonTable.tsx 비교표·record/ExplorationTimeline.tsx 탐색 타임라인 등)·eval(평가셋으로 검색 설정별 결과 비교, 기록은 localStorage)·graph(Sigma.js)
│       ├── shared/            # 화면 공용 UI·유틸
│       └── styles/            # 전역 CSS (Astryx 레이어 순서)
│
│  # 아래는 실습하면서 만들 예정 (docs/okf-learning-plan.md §4)
├── source/returns-faq.md      # 실습용 원본 FAQ (선택)
└── (다음) 배포용 서버
```

디렉터리를 추가하거나 옮기면 이 구조도를 함께 갱신한다. 새 번들은 `bundles/<이름>/`에 두고 그 `index.md`에 `okf_version`을 넣는다. 웹 화면은 `bundles/` 아래를 자동으로 찾는다. 예시 질문·답변 형식(`answerFormat`)이나 다른 말투 설정이 필요할 때만 `web/src/config/bundles.ts`의 `BUNDLE_SETTINGS`에 적는다. 검색 설정이 기본값(BM25)과 달라야 할 때만 `src/okf/search-settings.ts`의 `BUNDLE_RETRIEVAL`에 적는다(웹·CLI 공용, 개념이 아주 적은 번들은 겹친 수).

## 주석 금지

`src/`·`cli/`·`server/`·`shared/`·`tests/`·`scripts/`·`web/src/`에 코드 주석을 쓰지 않는다. 뜻은 이름·타입·테스트로 드러내고, 코드만 봐서는 알 수 없는 결정은 `docs/adr/`에 적고, 우회 구현은 `.scratch/` 이슈로 남긴다. `pnpm lint:comments`가 `scripts/comment-baseline.json`보다 주석이 늘면 실패한다. 도구 지시문(`/// <reference>`, `// @ts-expect-error`, `/* @vite-ignore */`)은 세지 않는다. 남은 주석을 정리할 때는 `/delete-comment` 스킬을 쓴다.

## 실습 코드 주의

`src/okf/` 실습 함수(0003 `validate.ts`, 0004 `retrieve.ts`, 0005 `answer.ts`)는 사용자 요청으로 구현을 마쳤다(2026-11-18). 0006 `compare.ts`의 `judge`·`compare`도 사용자 요청으로 채웠다. 0007 `provenance.ts`의 `checkAttribution`·`trace`와 `knowledge/references/returns-faq.md`·`returns.md` 출처도 사용자 요청으로 채웠다. 0008 `trust.ts`의 `normalizeVerified`·`trustTier`·`assess`도 사용자 요청으로 채웠다. 0009 `graph.ts`의 `buildGraph`·`backlinks`도 사용자 요청으로 채웠다(2026-11-19). 2026-11-19 사용자 요청으로 v0.3 마이그레이션(코드·실습·learn)을 에이전트가 진행했다. 공식 저장소는 `open-knowledge-format/open-knowledge-format`(v0.3, 뷰어·공식 스킬 포함)이고 옛 `GoogleCloudPlatform/open-knowledge-format`(v0.2)은 deprecated다. 받을 때는 이 저장소 밖(`/tmp/okf-official` 등)에 받는다. `verified`의 `human:` 기록은 사용자가 직접 대조한 뒤 사용자가 적는다. 에이전트가 대신 `human:`을 적지 않는다. 새 레슨에서 TODO 실습을 만들면 사용자가 요청하기 전에는 채우지 않는다. 사용자가 요청하지 않으면 채우지 않는다. 테스트 실패가 `Error: TODO …`라면 버그가 아니라 남은 실습이다. 모범 답안은 각 레슨 HTML 안에 접혀 있다.

## Agent skills

### 공식 OKF 스킬

`okf-generate`(번들 작성·수정·이전·검증)와 `okf-consume`(번들에서 답하기, 읽기 전용)는 공식 저장소 `open-knowledge-format/open-knowledge-format`의 스킬을 그대로 넣은 것이다. Codex는 `.agents/skills/`, Claude Code는 `.claude/skills/`에서 읽는다. 두 사본은 같아야 하므로 직접 고치지 않고 `pnpm okf:sync-skills [커밋]`으로만 갱신한다. 이 저장소에 맞춘 규칙은 스킬 파일이 아니라 이 문서와 `docs/team-rules.md`에 둔다.

**검증은 TS 검증기(`pnpm validate`)가 기준이다.** `okf-generate` 8단계의 `python3 scripts/validate.py <bundle-root>`는 이 저장소에서 `pnpm validate <bundle-root>`로 바꿔 실행한다. 공식 검증기 규칙은 `src/okf/validate.ts`로 옮겨 두었고(규칙 이름과 공식 코드 W103 등의 대응은 `docs/adr/0002-ts-validator-rule-codes.md`), Attested Computation 규칙(§10)만 아직 없다. 새 검증 규칙은 Python이 아니라 `validate.ts`와 `tests/validate.test.ts`에 추가한다. 공식 검증기는 판정을 대조할 때만 쓴다: `pnpm okf:validate bundles/knowledge`(Python과 PyYAML이 필요하고 `uv`가 PyYAML을 임시로 받는다). 두 결과가 다르면 명세를 읽고 어느 쪽이 맞는지 확인한 뒤 TS를 고친다. `okf-consume`의 `scripts/scan.py`는 `pnpm okf:scan bundles/knowledge [--current --stale --deprecated --unverified --grep 텍스트]`로 돌린다. `okf-generate`의 `verified` 규칙(이번 실행에서 만든 내용에 검토 기록 금지, `human:` id는 본인이 알려 줄 때만)은 이 문서의 `human:` 규칙과 같은 뜻이다.

### Issue tracker

이슈와 스펙은 `.scratch/<feature-slug>/` 아래 로컬 Markdown 파일로 관리한다. See `docs/agents/issue-tracker.md`.

### Triage labels

기본 라벨 5개(`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`)를 그대로 쓴다. See `docs/agents/triage-labels.md`.

### Domain docs

single-context: 루트 `GLOSSARY.md`와 `docs/adr/`. See `docs/agents/domain.md`.

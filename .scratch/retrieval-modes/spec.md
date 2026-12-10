# 디버깅 화면 탐색 방식 전환과 토큰·품질 비교

Status: needs-triage

2026-12-10 작성. Claude Opus 5.5 계획 리뷰 결과를 반영해 정리한 스펙이다.

## 목적

지금 디버깅 화면은 검색 설정(BM25·겹친 수)으로 1차 필터링을 거친 개념만 모델 요청에 넣는다(`search`). 여기에 검색 설정 없이 AI가 번들 전체·목차·도구로 직접 개념을 찾아 답하는 방식(`all`·`toc`·`agent`)을 선택할 수 있게 하고, 방식별 **토큰 사용량(입력·출력·캐시 쓰기·캐시 읽기)**, **지연**, **답변·인용 결과**를 같은 조건에서 비교·분석한다.

## 먼저 읽을 것

- [AGENTS.md](../../AGENTS.md): 명령, 디렉터리 구조, 주석 금지(`pnpm lint:comments`)
- [GLOSSARY.md](../../GLOSSARY.md): 정한 말과 피할 말
- [질문에서 답변까지](../../docs/answer-pipeline.md): 현재 처리 순서와 서버·브라우저 경계
- [ADR 0004](../../docs/adr/0004-retrieval-prompt-citation-check.md): 검색·모델 요청·인용 검사, 신뢰 정보 미전달 결정
- [ADR 0005](../../docs/adr/0005-web-generation-and-state.md): 생성기 seam, NDJSON 프로토콜, 미리보기 일치 원칙, 단일 턴 제약
- [검색·답변 정확도 기술 리서치](../../docs/retrieval-techniques/research.md): 번들별 토큰 추정, CAG·목차 CAG·에이전트형 검색 판정
- [공식 `okf-consume` 스킬](../../.claude/skills/okf-consume/SKILL.md): 인덱스·스캔·개념 열기 탐색 절차
- 핵심 코드: `src/okf/request.ts`, `src/okf/answer.ts`, `src/okf/load.ts`, `shared/claude/types.ts`, `shared/claude/protocol.ts`, `shared/claude/apiRequest.ts`, `shared/claude/models.ts`, `server/app.ts`, `server/generate.ts`, `web/src/features/qa/runs.ts`, `web/src/features/debug/`

## 착수 전제

현재 작업 트리에 `.scratch/answer-quality/` 작업(`src/okf/request.ts`, `web/src/features/qa/runs.ts`, `web/src/features/debug/components/record/AssemblyRecordView.tsx` 등)이 커밋되지 않은 채 남아 있다. 같은 파일을 고치므로 **그 작업을 먼저 정리(커밋)한 뒤** 1단계 코드 구현에 들어간다.

## 방식 구성 (4종 × 2갈래 구현)

네 방식을 별도 구현으로 쪼개지 않고, 세 축(미리 넣는 문맥·도구·턴 상한)의 조합으로 설계한다. 구현 갈래는 **단일 호출**(`search`·`all`)과 **도구 루프**(`toc`·`agent`) 둘뿐이다.

| 방식 | 미리 넣는 문맥 | 도구 | 턴 상한 | 구현 갈래 |
| --- | --- | --- | --- | --- |
| `search` (기본) | 검색 설정으로 고른 개념 본문 | 없음 | 1 | 단일 호출 |
| `all` | 번들의 모든 개념 본문 | 없음 | 1 | 단일 호출 |
| `toc` | 전체 개념 목차(경로·제목·설명·태그) | `read`만 | 도구 1회 | 도구 루프 |
| `agent` | 루트 `index.md` 요약 | `read`·`scan`·`grep` | 8 | 도구 루프 |

- 기본값은 `search`를 유지한다.
- 적용 화면은 **디버깅 화면**으로 한정한다. 상담 화면(`ChatPage`)은 고객용이므로 1차 범위에서 기존 동작을 유지한다.

## 공정한 비교 조건과 측정 지표

1. **지시문·형식·말투 통일**
   - `MODEL_INSTRUCTION`의 인용 규칙, 번들별 `answerFormat`, `voice`, `<today>`, `<document path>` 형식은 모든 방식에서 같게 쓴다.
   - 다만 `<documents>` 주입 방어 문장은 도구 결과에도 적용되도록 공통 규칙과 방식별 도입문으로 나누고, 요청 조립 기록에 둘 다 남긴다.
2. **frontmatter 노출 통일**
   - `search`·`all`은 frontmatter를 떼고 본문만 보낸다(ADR 0004). `agent`·`toc`의 `read` 도구도 똑같이 본문만 돌려줘 신뢰·상태 메타가 한쪽에만 노출되는 불공정을 막는다.
3. **모델·effort·캐시 조건 고정**
   - 같은 비교 묶음 안에서는 모델과 `effort`를 고정한다(`effort`가 바뀌면 메시지 캐시도 무효).
   - 첫 호출(캐시 쓰기)과 5분 내 재호출(캐시 읽기)을 섞지 않고 따로 기록한다.
   - `agent`는 실행마다 경로가 달라질 수 있으므로 질문당 최소 3회 반복해 변동을 본다.
4. **방식 공통 품질 지표**
   - `checkAnswer()`의 `unknownCitations`는 `all`에서 모든 경로를 주므로 구조상 항상 0이다. 따라서 인용 검사는 보조 지표로 둔다.
   - 평가셋(`evals/*.yaml`) 질문으로 비교할 때 1차 품질 지표는 다음 둘이다.
     - 답이 있는 질문: **인용한 경로 ∩ 기대 근거(`claims[].paths`)** 기반 주장별 인용 회수율
     - 답이 없는 질문(`no-answer`): **`noEvidence` 여부**
5. **토큰과 추정 비용**
   - 비교의 1차 지표는 **실측 토큰**(입력·출력·캐시 쓰기·캐시 읽기·합계)이다.
   - 추정 금액은 `shared/claude/models.ts`의 `MODEL_OPTIONS` 옆 한곳에만 가격표(확인 날짜·출처 포함)를 두고 계산하며, UI에 **"추정"** 라벨을 붙인다.
   - 계산 시 **Haiku 5.5 10만 토큰 초과 고단가 구간($0.10 → $0.50/MTok)**을 턴마다 판정하고, 캐시 쓰기(5분 1.25배)·캐시 읽기 단가, fallback 발생 시 **실제 답한 모델(`servedModel`)** 단가를 반영한다.

## 정한 설계

### 1. 타입과 실행 상태 (`runs.ts`·`request.ts`·`useDebugForm.ts`)

- `QaInput`에 선택 필드 `mode?: RetrievalMode` (`'search' | 'all' | 'toc' | 'agent'`, 기본 `'search'`)를 둔다. 상담 화면과 `tests/web-chat-history.test.ts`는 기존 입력 그대로 호환되며, `chat/history.ts`의 `providedPaths` 경로도 유지한다.
- `PreparedRun`은 `mode`로 갈리는 **판별 유니언**으로 바꾼다. `search`만 `asked: Asked`를 가지며, `all`·`toc`·`agent`에 가짜 `Asked`를 채우지 않는다.
- `AssembledDocument`의 `pick: Pick` 필수 필드를 `source: { kind: 'pick'; pick: Pick } | { kind: 'all' } | { kind: 'read' }` 형태로 바꾼다.
- `useDebugForm`의 `sameSettings`와 `resetSettings`에 `mode`를 포함한다.
- `RunPhase`에 도구 실행 중을 나타내는 `'exploring'`을 추가한다(2단계).

### 2. 조립 위치와 번들 로딩

ADR 0005의 "디버깅 화면 미리보기와 실제 호출이 같은 순수 함수를 쓴다"는 원칙을 유지한다.

- **브라우저**: `system`(`MODEL_INSTRUCTION` + `answerFormat` + `voice`), 첫 `user` 메시지, 도구 정의(공용 모듈 `shared/`)를 조립한다. `answerFormat`·`voice`는 웹 설정에만 있으므로 서버가 직접 조립하지 않는다.
- **도구 구현**: `src/okf/tools.ts`에 메모리 `Bundle`(`Map<string, string>`)를 받는 순수 함수로 둔다. 파일 시스템에 직접 닿지 않으므로 도구 레벨 경로 탈출이 원천 차단되고, 서버 없이 `node:test`와 CLI에서 재사용할 수 있다.
- **서버 번들 로딩(2단계)**:
  - `web/src/lib/bundles/`의 `readBundleMeta`(`okf_version` 검사)를 `src/okf/`로 옮겨 브라우저와 서버가 같은 기준을 쓰게 한다.
  - 허용된 `bundleId`만 받는다(식별자 정규식 + `bundles/` 하위 실존·`okf_version` 목록 확인).
  - 브라우저 HMR과 어긋나지 않도록 로컬 서버는 요청마다 `loadBundle()`로 다시 읽거나 `mtime` 기반 캐시를 쓰며, 모든 목록과 출력은 **경로 알파벳순으로 명시적 정렬**해 캐시 접두사를 안정적으로 유지한다.

### 3. `all` 방식 규칙과 크기 한도 (1단계)

- **포함 대상**: 번들의 개념 파일만 경로순으로 넣는다(`index.md`·`log.md`·개념이 아닌 파일 제외). `type: Topic` 허브와 `type: Reference` 원문 개념 포함 여부는 요청 조립 기록에 명시한다(기본안: 둘 다 포함).
- **실측 md 크기와 차단 기준**: `knowledge` 2KB, `sample_mart_faq` 462KB, `hf_faq` 811KB, `recipe_db` 2.6MB(원본 JSON 제외한 `.md` 합계).
  - `recipe_db`는 약 62만~76만 토큰 추정으로 비용·지연이 과하므로 `all` 방식을 **차단**하고 사유를 안내한다.
  - `hf_faq` 등 추정 입력이 Haiku 5.5 고단가 경계(10만 토큰)를 넘는 번들에는 실행 전 경고 배너를 띄운다.
- **서버 본문 한도**: `server/app.ts`의 `express.json({ limit })`을 `1mb`에서 `4mb`로 올리고, `shared/claude/protocol.ts`의 `badRequestError(413)` 문구도 같은 값으로 맞춘다.
- **미리보기 성능**: `ModelRequestView`는 일정 길이(예: 50KB)를 넘는 모델 요청 원문을 접어 잘라 보여 주고, 전체는 복사·다운로드로 확인하게 한다.

### 4. 프롬프트 캐싱 (`cache_control`)

토글 없이 항상 켜고, 결과 요약과 비교표에 `캐시 쓰기`와 `캐시 읽기`를 분리 표시한다.

- **단일 호출(`search`·`all`)**: 최상위 자동 캐싱을 쓰면 마지막 블록(질문 포함)에 캐시 지점이 찍혀 질문마다 쓰기 비용만 낸다. 반드시 질문 앞에 명시적 캐시 지점을 둔다.
  - `search`: `system` 블록 끝에 명시적 캐시 지점.
  - `all`: `user` 메시지의 `content`를 텍스트 블록 배열(`[{ type: 'text', text: '<today>...\n<documents>...</documents>', cache_control: { type: 'ephemeral' } }, { type: 'text', text: '<question>...</question>' }]`)로 바꾼다. 이에 맞춰 `ModelRequest.messages[0].content` 타입과 `isGenerateInput()` 검증을 문자열 또는 텍스트 블록 배열 허용으로 확장한다.
- **`toc` (2단계)**: 목차 블록 끝에 명시적 캐시 지점을 둔다.
- **`agent` (2단계)**: 최상위 자동 캐싱을 사용해 턴마다 캐시 지점이 뒤로 이동하며 이전 턴을 읽게 한다. 도구 정의는 이름순으로 고정한다.

### 5. 도구 루프 (`toc`·`agent`)와 프로토콜 (2단계)

- **엔드포인트 분리**: 기존 `POST /api/generate`는 단일 턴·엄격한 검증을 유지하고, 도구 루프용 `POST /api/agent`를 추가한다. 브라우저 `QaRunsDeps`에도 `Generate`와 별개로 `Explore` seam을 두어 가짜 주입으로 테스트한다.
- **도구 3종** (`strict: true`, 경로순 정렬, 출력마다 `"전체 N개 중 M개"` 표시):
  1. `read({ path })`: `index.md`와 개념 파일 읽기. 개념은 frontmatter를 떼고 본문만 반환(`list_index`와 `read_concept` 통합).
  2. `scan({ type?, tag?, grep?, status?, limit, offset })`: `okf-consume`의 `scan.py` 대응. 메타 필드와 상태를 페이지 단위로 반환(`limit` 기본 30·최대 50 필수 — `recipe_db` 전체 목록이 10만 토큰을 넘기 때문).
  3. `grep({ text, limit })`: 개념 본문에서 일치하는 줄 조각과 경로를 반환(`limit` 기본 20·최대 50).
- **수동 루프 규칙** (`server/agent.ts`, `client.beta.messages.stream()` + `finalMessage()`):
  - `response.content`는 thinking 블록을 포함해 **통째로** assistant 메시지에 다시 붙인다(필터링하면 대화 이력 변조 오류·캐시 파괴).
  - `tool_choice`는 항상 `auto`로 둔다(Opus 5.5·Sonnet 5.5는 `any`/`tool` 시 400 오류).
  - 병렬 도구 호출 결과는 user 메시지 하나에 모두 담고, 실패한 도구는 `is_error: true`로 돌려준다.
  - `max_tokens`나 `refusal`로 끝난 턴에서는 도구를 실행하지 않는다.
  - 턴 상한(`agent`: 8, `toc`: 도구 1회)에 도달하면 도구 목록을 빼지 않고(빼면 캐시 무효) 마지막 `tool_result` 뒤에 "더 이상 도구를 부르지 말고 지금까지 읽은 내용만으로 답하라"는 텍스트 블록을 붙여 마무리 턴을 받는다.
  - 턴마다 `{ usage, servedModel, stopReason }`을 기록한다(Opus·Sonnet fallback 시 모델 변경 반영).
  - 매 턴·매 도구 실행 전에 `AbortSignal`을 확인하고, 중단·오류 때도 이미 끝난 턴의 `usage`가 유실되지 않게 `turn_end` 이벤트로 먼저 흘려보낸다.
- **NDJSON 프로토콜 확장**:
  - **먼저 수정**: `shared/claude/protocol.ts`의 `readGeneration()`이 `result`·`error` 외 모든 이벤트를 `onText(event.delta)`로 처리하는 부분을 `if (event.type === 'text')`로 좁혀 알 수 없는 이벤트에 안전하게 만든다.
  - 새 이벤트: `turn_start`, `tool_use`, `tool_result`, `turn_end`, `text`, `result`, `error`.
  - **중간 턴 텍스트 분리**: 에이전트가 도구 호출 전후에 쓰는 진행 문장("먼저 목차를 확인하겠습니다")이 최종 답변에 섞이면 인용 검사가 오염된다. `turn_start`마다 스트리밍 답변 버퍼를 새로 시작해 **마지막 턴의 텍스트만 최종 답변**으로 쓰고, 이전 턴 텍스트는 `toolTrace`에 남긴다.
- **인용 기준 경로 분리**:
  - `readPaths`: `read`로 본문을 연 개념 경로(`index.md` 제외). `checkAnswer()`의 `providedPaths`로 넘긴다.
  - `seenPaths`: `scan`·`grep` 결과에만 등장한 개념 경로. 조립/탐색 기록에 참고용으로 따로 표시한다.
  - `GLOSSARY.md`에 **"읽은 개념"** 용어를 추가한다.

### 6. 디버깅 화면 UI

- **`DebugControls`**: 최상단에 방식 선택 `SegmentedControl`을 둔다. `search`가 아닐 때는 `RetrievalSettings`를 숨기거나 비활성화한다. `all`에서 `recipe_db` 차단 배너와 고단가 구간 경고를 표시한다. `toc`·`agent`에서 "조립만 보기"는 초기 `system`·도구 정의·첫 user 메시지만 보여 준다.
- **`RunSummary`**: 방식 배지, 개념 수(`고른 개념` / `전체 개념` / `읽은 개념`), 턴 수(2턴 이상일 때), 입력·출력·캐시 읽기/쓰기 토큰, 추정 비용, 소요 시간.
- **`AssemblyRecordView`**: `mode`에 따라 검색 단계 카드(`search`), 전체 개념 요약(`all`), 도구 호출·중간 텍스트·턴별 토큰 타임라인(`toc`·`agent`)을 보여 준다.
- **`DebugResults` 비교표 + JSON 내보내기**:
  - `runs.ts`가 이미 메모리에 쌓는 실행 목록(`getRuns()`)을 활용해, 같은 번들의 실행을 한 줄씩 비교하는 간단한 **비교 탭(또는 접이식 비교표)**과 **JSON 내보내기** 버튼을 둔다.
  - 비교 열: 질문, 방식, 개념 수(고른/읽은), 턴 수, 입력·출력·캐시 쓰기·캐시 읽기 토큰, 추정 비용, 소요 시간, 인용 검사(OK / 지어낸 인용 / 미인용 / 근거 없음).
  - 실행 목록에서 과거 실행을 클릭해 상세 탭(기록·요청·답변·인용)을 다시 볼 수 있게 한다.

## 단계별 구현 계획

### 1단계: 방식 전환 틀 + `all` + 프롬프트 캐싱 + 실행 비교표

단일 호출 경로 안에서 서버 구조 변경을 최소화해 **기준선(`search`) vs 전체 넣기(`all`)** 차이와 캐싱 효과를 먼저 실측한다.

- `Request`·`PreparedRun` 판별 유니언 및 `mode` 추가 (`search`·`all`)
- `user.content` 텍스트 블록 배열 지원 + `search`·`all` 명시적 `cache_control`
- `all` 조립 함수, `recipe_db` 차단, 고단가 경고, `express.json` 4MB 상향, `ModelRequestView` 미리보기 잘라내기
- `shared/claude/models.ts` 가격표와 추정 비용 계산 순수 함수
- `DebugControls` 방식 토글, `RunSummary` 토큰·추정 비용 표시, `DebugResults` 실행 선택·비교표·JSON 내보내기
- `readGeneration()` 이벤트 분기 선행 수정

### 2단계: 도구 루프 + `toc` + `agent`

1단계 실측 결과를 본 뒤 도구 루프 갈래를 올린다.

- `readBundleMeta`를 `src/okf/`로 이동, `src/okf/tools.ts` (`read`·`scan`·`grep`) 순수 함수 작성
- `shared/claude/tools.ts` 도구 스키마 + `shared/claude/protocol.ts` 에이전트 NDJSON 이벤트
- `server/agent.ts` 수동 멀티턴 루프 + `POST /api/agent` + `bundleId` 허용 목록 검증
- `web/src/lib/claude/explore.ts` + `QaRunsDeps.explore` seam + `exploring` phase + 턴 경계 텍스트 분리 + `readPaths`/`seenPaths`
- `DebugControls`에 `toc`·`agent` 추가, `AssemblyRecordView` 탐색 타임라인, `RunSummary` 턴 수·누적 토큰

### 3단계: 문서 갱신 및 실측 비교 기록

- 새 **ADR 0007** 작성(ADR 0005의 단일 턴·단일 user 메시지 항목 대체, 브라우저 조립·서버 도구 실행 경계, `readPaths`/`seenPaths` 결정 기록)
- `docs/answer-pipeline.md`(§1 "서버는 번들을 보지 않는다" 갱신), `docs/retrieval-techniques/research.md`(3절 판정과 디버깅 실험 경로 관계 명시), `GLOSSARY.md`("읽은 개념" 등), `AGENTS.md`(디렉터리 구조도) 갱신
- 번들 4종 × 대표 질문(정확 일치·바꿔 말하기·숫자/조건·답 없음) 실측 비교 결과를 `.scratch/retrieval-modes/results.md`에 기록

## 고칠 곳

| 단계 | 위치 | 할 일 |
| --- | --- | --- |
| 1 | `src/okf/request.ts` | `buildAllModelRequest()`(또는 `mode` 분기), `AssembledDocument.source`, `user.content` 블록 배열 |
| 1 | `shared/claude/models.ts` | 모델별 가격표(확인일·Haiku 10만 토큰 구간)와 추정 비용 계산 함수 |
| 1 | `shared/claude/types.ts`, `protocol.ts`, `apiRequest.ts` | 텍스트 블록 배열 타입·검증, `cache_control` 배치, `readGeneration` 안전 분기, 413 문구 동기화 |
| 1 | `server/app.ts` | `express.json({ limit: '4mb' })` |
| 1 | `web/src/features/qa/runs.ts`, `labels.ts` | `QaInput.mode`, `PreparedRun` 판별 유니언 |
| 1 | `web/src/features/debug/` | `useDebugForm`, `DebugControls`, `DebugResults`(비교표·JSON 내보내기·실행 선택), `RunSummary`, `AssemblyRecordView`, `ModelRequestView`(잘라내기) |
| 2 | `src/okf/bundle-meta.ts`(이동), `src/okf/tools.ts`(신설) | `okf_version` 메타 공용화, `read`·`scan`·`grep` 순수 함수 |
| 2 | `shared/claude/tools.ts`(신설), `types.ts`, `protocol.ts` | 도구 스키마, `turn_start`/`tool_use`/`tool_result`/`turn_end` 이벤트, `Explore` 타입 |
| 2 | `server/agent.ts`(신설), `server/app.ts`, `server/index.ts` | 번들 허용 목록 로딩, 수동 멀티턴 루프, `POST /api/agent` |
| 2 | `web/src/lib/claude/explore.ts`(신설), `web/src/features/qa/runs.ts`, `QaSessionsProvider.tsx` | `Explore` seam, `exploring` phase, 턴 경계 답변 분리, `readPaths` 인용 검사 연동 |
| 2 | `web/src/features/debug/` | `toc`·`agent` 선택, 탐색 타임라인 UI |
| 3 | `docs/adr/0007-*.md`, `docs/answer-pipeline.md`, `docs/retrieval-techniques/research.md`, `GLOSSARY.md`, `AGENTS.md` | ADR 신설 및 문서 동기화 |

## 완료 조건

- **회귀 없음**: `mode` 미지정 또는 `search` 실행 결과가 기존과 완전히 같고 상담 화면·기존 테스트가 깨지지 않는다.
- **자동 검증**: 각 단계마다 `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm lint:comments`, `pnpm build:web` 통과.
- **1단계 단위·실측 검증**:
  - `tests/`에 `all` 조립(경로 정렬·`index.md` 제외), `cache_control` 위치, `user.content` 블록 검증, Haiku 10만 토큰 구간 추정 비용 테스트 추가.
  - 실제 API에서 `sample_mart_faq` 같은 질문 2회 연속 실행 시 2회차 `cacheRead > 0` 확인.
  - `recipe_db`에서 `all` 차단, 비교표 및 JSON 내보내기 동작 확인.
- **2단계 단위·실측 검증**:
  - `tests/`에 `src/okf/tools.ts`(정렬·상한·frontmatter 제거·없는 경로 오류), `server/agent.ts`(멀티턴·`response.content` 보존·턴 상한 마무리·중단 시 부분 usage·fallback 턴별 모델), `runs.ts`(mock `Explore` seam·중간 텍스트 분리·`readPaths` 인용 검사) 테스트 추가.
  - 실제 API에서 `toc`·`agent` 실행, 탐색 타임라인 표시, 2회차 `cacheRead > 0` 확인.

## 하지 않을 것

- 상담 화면(`ChatPage`)에 방식 토글 추가.
- 평가 화면(`/eval`)이나 CLI 배치 기반 다수 문항 자동 비교(후속 작업).
- LLM 기반 답변 채점(주장 일치 판정, 후속 작업).
- `recipe_db`의 `all` 방식 허용.
- `frontmatter`(신뢰 등급·상태) 모델 전달(ADR 0004 별도 축).
- 코드 주석 작성(`AGENTS.md` 주석 금지 규칙 준수).

## 착수 전 확인할 열린 항목

1. **`all` 방식에 `type: Topic` 허브와 `type: Reference` 원문 개념 포함 여부**: 기본안은 둘 다 포함하고 요청 조립 기록에 건수를 표시한다. (제외를 원하면 구현 전 변경.)
2. **작업 순서**: 현재 작업 트리의 `.scratch/answer-quality/` 변경을 먼저 커밋한 뒤 **1단계**부터 시작한다.

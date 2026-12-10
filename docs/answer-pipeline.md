# 질문에서 답변까지: 처리 순서와 고도화 지점

질문 하나가 웹 화면에서 답변이 되기까지 어떤 함수가 어떤 순서로 도는지 정리한다. 단계마다 지금 하는 일과 비어 있는 곳(고도화 후보)을 같이 적었다. 용어는 [GLOSSARY.md](../GLOSSARY.md)를 따른다. 모듈별 역할과 CLI 흐름은 [src/okf 모듈 구조](okf-modules.md)에 있다.

기준 시점은 2026-12-10다. 코드를 바꾸면 이 문서의 단계 설명과 요약표도 함께 고친다.

## 1. 한눈에 보기

기본 경로(상담 화면과 디버깅 화면의 `search` 방식)는 다음과 같다.

**번들 적재 → 검색 단계(`retrieve`: bigram 분해 → 주제 허브 가산 → 점수·기준·상한 → 링크 확장) → 신뢰 판정(`assess`) → 모델 요청 조립(지시문 + 답변 형식 + 말투 설정 + 날짜 + 본문) → API 파라미터 변환(`cache_control` 포함) → 생성 단계(스트리밍) → 인용 검사 → 화면 표시 → 대화 기록 저장**

흔히 "질문 분석 → 검색 → 개념 선택 → 말투 설정·보정 → 생성 → API 호출 → 인용 검사"로 짐작하는데, 세 군데가 다르다.

1. 질문 분석은 따로 있는 단계가 아니다. `retrieve()` 안에서 `bigrams()`가 질문을 두 글자 묶음으로 쪼개는 게 전부다.
2. 검색과 개념 선택은 `retrieve()` 한 함수 안에서 같이 일어난다. 짐작에 없던 주제 허브(Topic) 가산과 링크 확장이 여기 들어 있고, 선택이 끝나면 `ask()`가 신뢰 판정을 붙인다.
3. 말투는 설정만 있고 보정은 없다. 말투 설정은 생성 전에 system에 `<voice_guide>`로 들어갈 뿐이다. 생성 뒤에 바뀌는 건 화면 표시용 인용 정리뿐이고, 저장된 답변 텍스트는 그대로다.

단일 호출(`search`·`all`)에서는 OKF 처리가 전부 브라우저에서 돌고, Express 서버(`server/`)는 `POST /api/generate`로 API 키를 들고 Claude 호출만 중계하며 번들을 보지 않는다. 반면 디버깅 화면에서 도구 루프 방식(`toc`·`agent`)을 고르면 브라우저가 초기 요청(`toc` 또는 `index.md`)만 조립해 `POST /api/agent`로 보내고, 서버가 허용 목록(`server/bundles.ts`)으로 검증한 번들을 직접 읽어 `src/okf/tools.ts`의 도구(`read`·`scan`·`grep`)를 실행하는 멀티턴 루프(`server/agent.ts`의 `explore()`)를 돈다. 상담 화면(`ChatPage`)은 계속 단일 턴 `search` 방식만 쓴다.

```mermaid
flowchart TD
  subgraph BR["브라우저 (web/ + src/okf/)"]
    UI["ChatPage.ask / DebugPage.run"] --> START["runs.ts start() → prepare()"]
    START -->|"search (기본·상담)"| RET["ask() → retrieve() + assess()<br/>→ buildModelRequest() → toApiRequest()"]
    START -->|"all (디버깅)"| ALL["assessAllMode() → buildAllModelRequest()<br/>→ toApiRequest()"]
    START -->|"toc / agent (디버깅)"| TOC["buildTocModelRequest() / buildAgentModelRequest()<br/>→ toAgentApiRequest()"]
    RET -->|"고른 개념 0개"| SKIP["skipped"]
    ALL -->|"차단 / 개념 0개"| SKIP
    TOC -->|"개념 0개"| SKIP
    RET -->|"조립만 보기"| ASM["assembled"]
    ALL -->|"조립만 보기"| ASM
    TOC -->|"조립만 보기"| ASM
    RET -->|"단일 호출"| GEN["POST /api/generate"]
    ALL -->|"단일 호출 (TextBlock[])"| GEN
    TOC -->|"도구 루프"| AGENT["POST /api/agent"]
    READG["readGeneration() NDJSON"] --> CHECK["checkAnswer()<br/>search·all: providedPaths / toc·agent: readPaths"]
    READE["readExploration() NDJSON<br/>turn_start로 마지막 턴 분리"] --> CHECK
    CHECK --> SHOW["normalizeCitations / CitationCheckView / ExplorationTimeline"]
    SHOW --> HIST["localStorage okf.chat.v1 (상담) / RunComparisonTable (디버깅)"]
  end
  subgraph SV["server/ (127.0.0.1:3001)"]
    VALG["isGenerateInput() (4MB)"] --> SDKG["generate() → client.beta.messages.stream()"]
    VALA["isAgentInput() + loadAllowedBundle()"] --> SDKA["explore() ↔ executeBundleTool() (read·scan·grep)"]
  end
  GEN --> VALG
  AGENT --> VALA
  SDKG -.->|"text / result / error"| READG
  SDKA -.->|"turn_start / tool_use / tool_result / turn_end / text / result"| READE
```

## 2. 단계별 처리

### 2-1. 번들 적재 (질문 전에 한 번)

- 웹: `web/src/config/bundles.ts`가 `import.meta.glob`으로 `bundles/*/**/*.md`를 빌드할 때 문자열로 가져온다. `loadBundles()`는 `src/okf/bundle-meta.ts`의 `readBundleMeta()`로 루트 `index.md`의 `okf_version`을 검사해 없는 번들을 빼고 `console.warn` 한 줄만 남긴다. 남은 번들마다 검색 설정(`retrievalFor(id)` = `{...DEFAULT_OPTIONS, ...BUNDLE_RETRIEVAL[id]}`, `src/okf/search-settings.ts`), 번들별 답변 형식(`answerFormat`, 예: `hf_faq`·`recipe_db`), 말투 설정(기본값 `docs/voc-answer-guide.md`, `recipe_db`는 `null`로 끔)을 붙인다.
- 서버(도구 루프 전용): `server/bundles.ts`의 `loadAllowedBundle()`가 `isValidBundleId()`와 디렉터리 실존 확인 뒤 `loadBundle()`로 번들을 새로 읽고, 웹과 같은 `readBundleMeta()`로 `okf_version`을 확인한다.
- CLI: `src/okf/load.ts`의 `loadBundle()`이 디렉터리를 재귀로 읽는다. `okf_version` 검사는 하지 않는다.
- 검색 인덱스: `retrieve()`는 번들 객체마다 한 번 `Concept[]`, 경로 조회표, 개념별 bigram 빈도와 길이(본문·본문+메타), 제목+태그 bigram 집합, 주제 허브를 뺀 BM25 통계(`fields`마다 개념 수·df·평균 길이)를 만들어 `WeakMap`에 두고 재사용한다. 평가 화면에서 설정을 바꿀 때마다 7초씩 걸리던 재인덱싱이 캐시 뒤 Node 실측 기준 `sample_mart_faq` 호출당 약 0.2ms(30문항 × 6조합 약 0.05초 수준), `recipe_db` 호출당 약 3ms로 줄었다. 번들은 만든 뒤 바꾸지 않는다는 전제다(ADR 0004).

### 2-2. 실행 시작 (`web/src/features/qa/runs.ts`의 `start()`·`prepare()`)

- 생성·탐색 중인 실행이 있으면 `stop()`으로 중단한다. 실행은 늘 하나만 돈다.
- `prepare()`가 `input.mode ?? 'search'`(상담 화면은 생략해 `'search'`)에 따라 `PreparedRun` 판별 유니언을 만든다.
  - `search`: `ask()` → `buildModelRequest()` → `toApiRequest()`
  - `all`: `assessAllMode()` → `buildAllModelRequest()` → `toApiRequest()`
  - `toc`: `buildTocModelRequest()` → `toAgentApiRequest(..., 'toc')`
  - `agent`: `buildAgentModelRequest()` → `toAgentApiRequest(..., 'agent')`
- 고도화 포인트: LLM 질문 재작성, 리랭킹, 임베딩 검색처럼 검색 단계 안에 비동기 호출을 넣으려면 `ask()`·`prepare()`를 async로 바꿔야 한다. (도구 루프는 이미 `exploring` phase로 비동기 실행한다.)

### 2-3. 검색 단계 (`src/okf/retrieve.ts`의 `retrieve()`)

질문 분석, 검색, 개념 선택이 모두 이 함수 안에 있다. 검색 설정 항목별 상세 원리와 비유는 [검색 옵션의 개념과 원리](search-options.md)에 있다.

- 질문 분석은 `bigrams()`다. 소문자로 바꾸고 단어마다 연속한 두 글자를 집합(`Set`, 질문 내 반복 무시)에 넣는다. "상품을"은 {상품, 품을}이 된다. 조사를 떼는 장치는 따로 없고, bigram이 겹쳐서 "상품"이 살아남는다. 단독 1글자 한글 단어는 의존명사·단위 불용어(`수`, `것`, `개`, `분`, `원` 등 `SINGLE_CHAR_STOPWORDS`)가 아니면 그대로 토큰에 포함해 `밥`·`국`·`무`·`닭` 같은 한 글자 핵심어도 잡는다. 질문 쪽에서는 `questionBigrams()`가 어미·조사 bigram 목록(`나요`, `있나`, `하나`, `려면`, `으로` 등 `QUESTION_ENDING_BIGRAMS`)을 위치와 상관없이 뺀다. 형태소 분석·동의어 처리는 없다. 겹친 수 방식(`bigram`)에서는 "어떻게", "가능"처럼 목록에 없는 흔한 말도 어느 개념에서나 1점을 얻는다(ADR 0001). 기본값인 BM25는 이런 말의 점수를 IDF로 낮춘다.
- 점수 방식(`scoring`)은 `bm25`(기본, 2026-11-24부터)와 `bigram` 두 가지다. 개념 4개인 `knowledge`(`index.md` 제외)는 번들별 검색 설정으로 `bigram`을 쓴다. 같은 bigram을 쓰고 본문 점수 식만 다르다. `bm25`는 개념마다 bigram 출현 수(`bigramCounts()`)와 개념 길이를 인덱스에 두고, 겹친 bigram마다 `IDF × f(k1+1) / (f + k1(1 − b + b·|d|/avgdl))`를 더한다. IDF는 Lucene 방식 `ln(1 + (N − df + 0.5)/(df + 0.5))`이고 `N`·`df`·`avgdl`은 주제 허브를 뺀 개념으로 `fields`마다 센다. 기본값은 `k1 = 1.2`, `b = 0.75`다. 흔한 bigram은 점수를 거의 받지 못하고, 같은 bigram이 여러 번 나와도 점수가 포화하며, 긴 개념은 조금 깎인다. `matched`는 두 방식 모두 겹친 bigram 목록이다([ADR 0004](adr/0004-retrieval-prompt-citation-check.md)).
- 주제 허브 매칭(`topicArea()`)은 `type: Topic` 개념(`sample_mart_faq` 28개, `hf_faq` 24개)의 title·tags를 질문과 비교한다. description은 일부러 보지 않는다. 하나라도 겹친 허브가 링크하는 개념은 +1을 받는다. Topic 자체는 고른 개념이 되지 않는다.
- 점수는 `total = 본문 점수(겹친 bigram 수 또는 BM25) + 제목·태그 가산 + (주제 영역이면 1)`이다. 제목·태그 가산(`boostMeta`, `body+meta`일 때만 적용)은 `bigram`이면 겹친 title·tags bigram당 +1이고, `bm25`이면 `bm25MetaBonus`(title·tags bigram IDF 합의 0.35배 + 질문 단어와 일치하는 태그마다 `max(2.5, avgTagIdf)`)다. 겹친 수 방식은 총점이 기준(`minScore`, 기본 2) 이상인 개념만 남긴다. BM25 방식은 일치율(가산 전 BM25 점수 ÷ 질문 bigram의 IDF 합, 번들에 없는 bigram 포함)이 기준(기본 0.3) 이상인 개념만 남긴다. 일치율은 번들 크기가 달라도 같은 기준을 쓰려고 둔 값이고, 가산은 순위에만 쓴다. 본문 검색 텍스트에서 겹친 bigram이 0개인 개념은 기준이 0이어도, 주제 허브 가산만으로 기준을 넘어도 고르지 않는다(BM25에서 `boostMeta`로 태그가 정확·접두 일치한 경우만 후보 자격을 주지만 `ratio`가 0이라 양수 기준은 스스로 통과 못 함). 남은 개념을 총점 내림차순으로 정렬해 상한(`maxDocs`, 기본 3)까지 자른다. 선택 항목 `threshold: 'question'`(CLI `--threshold question`, 기본값 아님)이면 기준을 질문 판정에만 쓴다. 기준을 넘는 개념이 하나라도 있으면 기준 미만 개념도 총점순으로 상한까지 고르고, 없으면 0개다(ADR 0004).
- 링크 확장은 키워드로 고른 개념의 본문 링크만 한 단계 따라가 `via: 'link'`로 더한다. 깨진 링크, 번들 밖 링크, 개념이 아닌 대상, 상한 초과는 경고로 남긴다.
- 고도화 포인트:
  - 일치율 기준 0.3은 `sample_mart_faq`에서 정했다. 개념 4개인 `knowledge`처럼 아주 작은 번들에서는 IDF 통계가 작아 거의 고르지 않아서 겹친 수를 쓴다(ADR 0004).
  - 공통 기본값은 `boostMeta: false`지만, 주재료가 태그로 정규화된 `recipe_db`는 `BUNDLE_RETRIEVAL`에서 `boostMeta: true`를 켠다. 제목·태그를 필드별 BM25로 다루려면 BM25F로 간다.
  - 형태소 분석·BM25F·리랭킹·구조화 필터는 아직 없다([검색·답변 정확도 기술](retrieval-techniques/research.md)).
  - 상한에는 링크 확장으로 더한 개념도 들어간다. 키워드 개념이 3자리를 채우면 링크 확장은 사실상 꺼진다.
  - 검색 품질 회귀는 `pnpm compare`(`knowledge` q1~q8)와 `pnpm eval evals/<번들>.yaml`(점수 방식 2 × 설정 6 = 12조합)로 본다.

### 2-4. 신뢰 판정 (`src/okf/ask.ts` 후반, `src/okf/trust.ts`의 `assess()`)

- 신뢰 등급은 `generated.at`과 같거나 늦은 현재 검토 기록만 보고 정한다. 없으면 `unverified`, `human:` 기록이 있으면 `human-reviewed`, 나머지는 `machine-confirmed`다.
- `status`(draft·deprecated·unknown-status), `stale_after` 경과, 읽을 수 없는 `verified` 항목에는 주의를 붙인다. deprecated면 `superseded_by`를 번들 경로로 풀어 `replacement`에 담는다.
- 주의가 있어도 개념을 빼지 않는다(명세 §5.3). 대체 개념을 고른 개념에 더하지도 않는다.
- 고도화 포인트: 이 판정은 모델에 전혀 전달되지 않고, 디버깅 화면 `PickCard`의 배지로만 보인다. 가장 비어 있는 자리다. `buildModelRequest()`의 시그니처를 `AssessedPick[]`로 넓히면 `<document status="deprecated" tier="unverified">` 같은 표시를 붙일 수 있다. 아직 넘기지 않는다는 결정은 `docs/adr/0004-retrieval-prompt-citation-check.md`에 있다.

### 2-5. 모델 요청 조립, 답변 형식·말투 설정 포함 (`src/okf/request.ts`)

- `search`(`buildModelRequest()`): 고른 개념이 0개면 `request: null`(`skipped: 'no-picks'`)을 돌려준다. 고른 순서대로 frontmatter를 떼고 본문만 `<document path="…">` 블록으로 감싸며, 넣은 경로를 `providedPaths`로 남긴다.
- `all`(`buildAllModelRequest()`): `assessAllMode()`가 `recipe_db` 또는 본문 50만 자 초과 번들을 차단하고(`skipped: 'blocked'`), 추정 토큰이 `HAIKU_HIGH_TIER_TOKENS`(10만)를 넘는지 판정한다. 허용되면 `index.md`·`log.md`를 뺀 모든 개념(`Topic`·`Reference` 포함)을 경로 알파벳순으로 `<document>` 블록에 넣고, `user.content`를 `[블록 0: <today> + <documents> (cache_control), 블록 1: <question>]` `TextBlock[]` 배열로 만든다.
- `toc`(`buildTocModelRequest()`): 모든 개념의 `path | type | title | description | tags`만 모은 `<toc>` 블록(신뢰·상태 메타 제외)을 만들고(`recipe_db`처럼 `estimateTocTokens()`가 10만을 넘으면 화면에서 경고) `user.content` 블록 0(`<today> + <toc>`) 끝에 `cache_control`을 둔다. `providedPaths`는 빈 배열(`[]`)로 두고, 이후 `read` 도구로 연 `readPaths`가 인용 근거가 된다.
- `agent`(`buildAgentModelRequest()`): 루트 `index.md` 본문만 `<bundle_index>`로 넣고(`providedPaths: []`), 탐색은 도구 루프에 맡긴다.
- 지시문과 공통 구조: `buildInstruction(mode)`는 `search`·`all`에 `MODEL_INSTRUCTION`을, `toc`·`agent`에는 `read`로 본문을 열어 확인한 뒤 인용하라는 규칙과 도구 결과 주입 방어를 포함한 지시문을 만든다. 그 뒤에 `answerFormat`(`<answer_format>`)과 `voice`(`<voice_guide>`)를 붙여 `system`을 조립하고, `user` 앞부분에 `<today>`를 둔다.
- 고도화 포인트:
  - `search`·`all` 모델은 path와 본문만 보고, `toc`·`agent`의 `read`도 공정한 비교를 위해 frontmatter를 뗀다. 신뢰 정보(`verified`·`stale_after`)는 아직 모델에 넘기지 않는다(ADR 0004).
  - 상황별 말투 선택(불만 호소와 일반 문의)이나 생성 후 말투 점검이 없다.
  - 공통 지시문은 코드에 고정돼 있고, 번들별 출력 형식만 `BUNDLE_SETTINGS.answerFormat`(`web/src/config/answerFormats.ts`)으로 분리되어 있다.

### 2-6. API 파라미터 변환 (`shared/claude/apiRequest.ts`의 `toApiRequest()`·`toAgentApiRequest()`)

- `{model, max_tokens: 16000, output_config.effort, system, messages}`를 만든다. Opus와 Sonnet에는 서버 측 fallback beta(`SERVER_FALLBACK_BETA`)를 붙인다. thinking과 temperature는 보내지 않는다.
- `toApiRequest()`(`search`·`all`): `system`을 `[{ type: 'text', text: request.system, cache_control: { type: 'ephemeral' } }]`로 감싸 명시적 캐시 지점을 둔다. `all`은 `messages[0].content[0]`에도 이미 `cache_control`이 있어 질문 앞까지 캐시된다.
- `toAgentApiRequest()`(`toc`·`agent`): `tool_choice: { type: 'auto' }`와 도구 정의(`TOC_TOOLS: [READ_TOOL]`, `AGENT_TOOLS: [GREP_TOOL, READ_TOOL, SCAN_TOOL]`, 이름 알파벳순)를 붙인다. `toc`는 `system` 끝에 명시적 `cache_control`을 두고(`<toc>` 끝에도 있음), `agent`는 `system` 끝에 명시적 `cache_control`을 두고 요청 최상단 `cache_control: { type: 'ephemeral' }`로 자동 캐싱도 켠다.
- 같은 순수 함수가 브라우저(디버깅 화면 미리보기)와 서버(실제 호출)에서 두 번 돌아 미리보기와 실제 요청이 일치한다.

### 2-7. 분기 (`runs.ts`의 `start()`)

- `request === null`이면 `skipped`다(`search`에서 고른 개념 0개면 상담 화면에 고정 문구 `NO_PICKS_ANSWER` 표시, `all`에서 `recipe_db`면 차단 사유 표시).
- "조립만 보기"(`dryRun: true`)는 `assembled`다. 서버를 부르지 않으므로 키가 없어도 된다(`toc`·`agent`는 초기 요청과 도구 정의를 보여 준다).
- 그 밖에는 `search`·`all`은 `streaming`으로, `toc`·`agent`는 `exploring`으로 들어가 실행을 시작한다.
- 고도화 포인트: `search`에서 0개일 때 기준을 낮춰 다시 검색하거나, 가까운 주제 허브를 안내하거나, 되묻는 폴백이 없다.

### 2-8. 생성·탐색 단계 (브라우저 → 서버 → Claude)

- **단일 호출(`search`·`all`)**: 브라우저 `web/src/lib/claude/generate.ts`가 `POST /api/generate`를 보내고 Vite 프록시가 `127.0.0.1:3001`로 넘긴다. 서버 `server/app.ts`는 JSON 한도를 `4mb`로 받으며 `isGenerateInput()`이 `user` 메시지 1개(`string` 또는 `TextBlock[]`)와 알려진 `model`·`effort`를 검사한다. `server/generate.ts`의 `generate()`가 `client.beta.messages.stream()`을 열고 `text`·`result`·`error`를 NDJSON으로 흘려보내며, 브라우저 `readGeneration()`이 이를 읽는다.
- **도구 루프(`toc`·`agent`)**: 브라우저 `web/src/lib/claude/explore.ts`가 `POST /api/agent`를 부른다. 서버 `server/app.ts`는 `isAgentInput()`과 `loadAllowedBundle()`로 허용된 번들인지 검증한 뒤 `server/agent.ts`의 `explore()`를 실행한다.
  - `explore()`는 `message.content`를 원문 그대로(thinking 포함) assistant 이력에 남기고 `tool_use`마다 `src/okf/tools.ts`의 `executeBundleTool()`(`read`·`scan`·`grep`)를 실행해 `user` 메시지 하나에 `tool_result`를 모은다.
  - 도구 턴 상한(`toc` 1회, `agent` 8회)에 닿으면 `tools`를 빼지 않고(캐시 유지) `FINAL_TURN_INSTRUCTION` 텍스트 블록을 덧붙여 최종 답변만 받는다.
  - 매 턴 종료 시 `turn_end` 이벤트를 즉시 흘려보내고(`readExploration()`으로 수신), 브라우저 `runs.ts`는 `turn_start`마다 직전 턴 텍스트를 `trace`로 옮기고 `run.text`를 비워 마지막 턴 답변만 최종 답변으로 남긴다.
- 고도화 포인트: 재시도, 요청 로그는 아직 없다. 비용 표시는 `shared/claude/models.ts`의 `estimateRunCost()`가 계산한다(실측 청구액이 아닌 표준 가격표 기준 추정치).

### 2-9. 인용 검사 (`src/okf/answer.ts`의 `checkAnswer()`)

- 스트리밍·탐색이 정상 종료된 뒤에만 돈다. 모델이 거절했거나 중단·오류로 끝나면 건너뛴다. 답변 글이 비었거나 마무리 턴이 도구 호출로 끝난 경우도 오류(`no-answer`)로 본다.
- 기준 경로(`providedPathsOf(run)`): `search`·`all`은 요청에 넣은 `providedPaths`를, `toc`·`agent`는 `read` 도구로 본문을 연 개념(`readPaths`, `index.md` 제외)을 넘긴다. `scan`·`grep` 결과에만 보인 `seenPaths`는 포함하지 않으므로 본문을 열지 않고 인용하면 `unknownCitations`로 잡힌다.
- `[x.md]`와 `[a.md, b.md]` 꼴만 인용으로 센다. 결과는 네 가지다.
  - `cited`: 인용한 개념
  - `unknownCitations`: 근거 목록에 없는 개념을 인용한 것, 곧 지어낸 근거
  - `uncitedSentences`: 인용이 없는 문장
  - `noEvidence`: "확인할 수 없/확인하기 어렵"이 답변 어딘가에 있는지. 문장별이 아니라 답변 전체로 본다.
- 고도화 포인트: 인용한 개념에 정말 그 내용이 있는지(사실 확인)는 보지 않는다. `unknownCitations`가 나왔을 때 다시 생성하는 로직은 `runs.ts`의 `.then()`에 들어갈 자리다. 출처를 원문 개념까지 따라가는 `provenance.ts`의 `trace()`는 지금 CLI에서만 쓰인다.

### 2-10. 화면 표시 (`web/src/features/qa/citations.ts`의 `normalizeCitations()`)

- `[a.md, b.md]`를 `[a.md][b.md]`로 나눠 인용 칩으로 그린다.
- 상담 화면은 지어낸 인용을 `keepOnly`로 조용히 숨긴다. 인용 검사 결과는 고객에게 보이지 않고, 표시에도 생성 흐름에도 영향을 주지 않는다.
- 디버깅 화면은 탭 5개(요청 조립 기록, 모델 요청, 답변, 인용 검사, 비교)로 과정과 결과를 보여 준다. `RunSummary`에 방식 배지·개념 수·턴 수·토큰(입력·출력·캐시 읽기·캐시 쓰기)·추정 비용을 표시하고, `ExplorationTimeline`에 턴별 도구 호출과 `readPaths`/`seenPaths`를, `CitationCheckView`에 `seenPaths` 분리 안내를, `RunComparisonTable`에 실행 비교표와 JSON 내보내기를 둔다.

### 2-11. 대화 기록 (`chat/session.ts`, `chat/history.ts`)

- localStorage `okf.chat.v1`에 번들당 50턴까지 저장한다. phase가 바뀔 때만 저장한다.
- 고도화 포인트: 이전 턴은 검색 단계에도 모델 요청에도 들어가지 않는다. 그래서 "그럼 할인 상품은요?" 같은 후속 질문은 앞 대화 맥락 없이 처리된다.

## 3. 단계별 요약표

| # | 단계 | 파일 / 함수 | 지금 하는 일 | 비어 있는 것 (개선 후보) |
|---|---|---|---|---|
| 1 | 번들 적재 | `loadBundles()`, `loadAllowedBundle()`, `loadBundle()` | .md를 읽고 `readBundleMeta()`로 `okf_version` 검사, 설정·형식·말투 연결 (`retrieve()`가 `WeakMap` 인덱스 캐시) | CLI `okf_version` 검사 없음, `ask()`/`buildModelRequest()` 파싱 캐시 없음 |
| 2 | 실행 시작 | `runs.ts` `start()`·`prepare()` | 이전 실행 중단, 방식(`search`·`all`·`toc`·`agent`)별 요청 조립 | `search` 안의 비동기 검색 단계 없음 |
| 3-1 | 질문 분석 | `retrieve.ts` `bigrams()`·`questionBigrams()` | 소문자화 + 단어 안 bigram + 단독 1글자 한글, 질문 어미·조사 bigram 제외 | 동의어, 형태소 분석, 질문 재작성 |
| 3-2 | 주제 허브 | `topicArea()` | title·tags가 맞는 허브의 영역이면 +1 | 일치 강도와 상관없이 +1 고정 |
| 3-3 | 점수·선택 | `score()`, `retrieve()` | bigram 수 또는 BM25 + 가산(`bm25MetaBonus`), 기준(BM25는 일치율)·상한 | BM25F, 의미 검색, 리랭킹, 구조화 필터 |
| 3-4 | 링크 확장 | `retrieve()` 링크 루프 | 링크 한 단계 | 상한을 함께 써서 자리가 없음, 관련성 검사 없음 |
| 4 | 신뢰 판정 | `trust.ts` `assess()` | 등급·주의·대체 경로 계산 | 모델에 전달 안 됨, 순위에 반영 안 됨 |
| 5 | 모델 요청 조립·형식·말투 | `request.ts` `buildModelRequest()`·`buildAllModelRequest()`·`buildTocModelRequest()`·`buildAgentModelRequest()` | 방식별 지시문·`answer_format`·`voice_guide`·`today`·문서/`<toc>`/`<bundle_index>` 조립, `recipe_db` `all` 차단 | 메타 필드·신뢰 정보 미전달, 상황별 말투 없음 |
| 6 | API 파라미터 | `toApiRequest()`·`toAgentApiRequest()` | model, effort, max_tokens, fallback, `cache_control`, 도구 정의(`TOC_TOOLS`·`AGENT_TOOLS`) | 번들 크기·도구 비용 자동 제한 없음 |
| 7 | 분기 | `runs.ts` `start()` | skipped / assembled / streaming / exploring | `search` 0개일 때 폴백 없음 |
| 8 | 생성·탐색 단계 | `server/app.ts`, `server/generate.ts`, `server/agent.ts`, `src/okf/tools.ts` | 단일 턴(`POST /api/generate`, 4MB) 또는 수동 도구 루프(`POST /api/agent`, `read`·`scan`·`grep`) NDJSON 스트리밍 | 재시도, 요청 로그, LLM 답변 채점 |
| 9 | 인용 검사 | `answer.ts` `checkAnswer()` | 인용 형식, `providedPaths`/`readPaths` 대조, 인용 없는 문장 | 사실 확인 없음, 실패해도 다시 생성 안 함 |
| 10 | 표시 | `citations.ts`, `DebugResults.tsx`, `RunSummary.tsx`, `ExplorationTimeline.tsx`, `RunComparisonTable.tsx` | 인용 칩, 토큰·추정 비용, 탐색 타임라인, 비교표·JSON 내보내기 | 검사 결과가 자동 재시도로 이어지지 않음 |
| 11 | 대화 기록 | `chat/history.ts` | localStorage에 50턴(상담 화면) | 이전 턴을 검색·생성에 쓰지 않음 |

## 4. 웹과 CLI의 차이

| | 웹 | CLI |
|---|---|---|
| 지시문 | `buildInstruction(mode)` (`MODEL_INSTRUCTION` 기본 + `toc`·`agent` 지시문) | `INSTRUCTION` (`answer.ts`, 도입 1줄 + 규칙 4개) |
| 말투 설정·답변 형식·날짜 | 있음 | 없음 |
| 고른 개념 0개 | 모델 호출 생략(`skipped`), 고정 안내 문구 | `pnpm prompt`는 빈 `<documents>`를 포함한 프롬프트 출력 |
| 모델 호출 | 자동 (`/api/generate` 또는 디버깅 `/api/agent`) | 없음. `pnpm prompt`가 출력한 내용을 사람이 모델에 붙여 넣음 |
| 인용 검사 | 실제로 보낸 개념(`providedPaths` 또는 `readPaths`)과 비교 | `pnpm check-answer`. `--prompt` 없이 돌리면 검색 단계를 다시 돌리므로, 그 사이 번들이 바뀌었으면 결과가 어긋날 수 있음 |

`ask()`는 웹에서도 CLI용 `buildPrompt()` 결과를 매번 만들지만 웹은 쓰지 않는다. `INSTRUCTION`을 고쳐도 웹 답변은 바뀌지 않는다.

## 5. 고칠 때 알아둘 점

- `retrieve()`는 번들별 검색 인덱스를 재사용하지만, `ask()`(신뢰 판정용 frontmatter)와 `buildModelRequest()`는 아직 질문마다 파일을 다시 파싱한다.
- 기준 비교 대상은 점수 방식마다 다르다. 겹친 수(`bigram`)는 가산을 포함한 총점과 비교하므로 겹친 bigram이 1개뿐이어도 주제 영역 +1을 받으면 기준 2를 넘는다. 반면 BM25는 가산 전 BM25 점수 ÷ 질문 bigram IDF 합(일치율)과 비교하고, 가산은 순위에만 반영한다.
- `boostMeta`는 공통 기본값에서 꺼져 있다(`DEFAULT_OPTIONS`). 다만 주재료가 태그로 정규화된 `recipe_db`는 `BUNDLE_RETRIEVAL`에서 켜고 BM25 전용 가중치(`bm25MetaBonus`)를 적용한다(ADR 0001·0004).
- 인용 검사가 말투 설정에 묶여 있다. `NO_EVIDENCE`에 "확인하기 어렵"이 들어간 건 말투 가이드 문구를 근거 없음으로 인정하려는 것이다. 가이드 문구를 바꾸면 `answer.ts`의 이 정규식도 같이 바꿔야 한다.
- frontmatter를 통째로 떼고 보내므로(`read` 도구도 동일), 모델은 개념이 deprecated인지조차 모르고 그 본문을 근거로 인용할 수 있다.
- 프롬프트 인젝션 방어는 지시문 한 줄뿐이다. 지금은 번들이 저장소 안 파일이라 괜찮지만, 외부 자료를 번들로 받기 시작하면 먼저 막아야 할 곳이다.
- `.scratch/okf-web-ui/spec.md`에는 브라우저에서 SDK를 직접 부르고 `VITE_ANTHROPIC_API_KEY`를 쓴다고 적혀 있다. 실제로는 Express 서버가 루트 `.env`의 `ANTHROPIC_API_KEY`를 읽고 Vite 프록시를 거쳐 호출한다.
- 바꾼 효과는 디버깅 화면의 "조립만 보기"로 먼저 본다. 키 없이도 요청 조립 기록, 고른 이유, 신뢰 판정이 나온다. 검색 단계를 고쳤다면 `pnpm compare`로 회귀를 함께 확인한다. 탐색 방식 전환과 프롬프트 캐싱·도구 루프 결정은 [ADR 0007](adr/0007-retrieval-modes-caching-and-agent-loop.md)에 있다.

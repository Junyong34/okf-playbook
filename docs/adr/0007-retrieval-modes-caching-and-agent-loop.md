# 0007. 디버깅 화면의 탐색 방식 전환·프롬프트 캐싱·도구 루프

- 날짜: 2026-12-10
- 상태: 채택
- 대체: 디버깅 화면에 한해 [0005](0005-web-generation-and-state.md)의 "단일 턴"과 "user 메시지 하나만 허용" 제약을 대체한다. 상담 화면(`ChatPage`)은 기존 단일 턴 `search` 방식을 유지한다.
- 출처: `.scratch/retrieval-modes/spec.md`와 `src/okf/{request,bundle-meta,tools}.ts`·`shared/claude/{models,types,tools,apiRequest,protocol}.ts`·`server/{bundles,agent,app,index}.ts`·`web/src/lib/claude/explore.ts`·`web/src/features/qa/runs.ts`·`web/src/features/debug/` 구현

## 배경

기존 웹 화면은 `retrieve()`가 고른 개념만 모델 요청에 넣는 단일 턴 방식(`search`)만 지원했다. 이 구조만으로는 다음을 같은 조건에서 비교하기 어려웠다.

1. 검색 설정을 거치지 않고 번들 전체를 넣는 CAG(`all`)나 목차·도구 탐색(`toc`·`agent`)을 썼을 때 토큰 사용량·지연·비용·인용 품질이 얼마나 달라지는지 확인해야 했다.
2. `request.ts`가 `system`을 고정하고 `<today>`를 `user`로 빼 두었지만 `cache_control`이 없어 프롬프트 캐시가 적용되지 않았고, 캐시 쓰기·읽기와 Haiku 5.5의 10만 토큰 초과 고단가 구간을 반영한 비용 추정이 없었다.
3. 도구 기반 탐색(`toc`·`agent`)을 넣으려면 서버가 허용된 번들을 직접 읽어 도구를 실행하고 멀티턴 루프를 돌아야 하므로, [0005](0005-web-generation-and-state.md)가 전제한 "서버는 단일 `user` 메시지 한 번만 중계하고 번들을 보지 않는다"는 경계를 디버깅 화면에서 확장해야 했다.

## 결정

### 1. 4가지 탐색 방식과 2갈래 구현

- `src/okf/request.ts`의 `RETRIEVAL_MODES`로 `search`·`all`·`toc`·`agent` 네 방식을 둔다. 구현 갈래는 **단일 호출**(`search`·`all`, `POST /api/generate`)과 **도구 루프**(`toc`·`agent`, `POST /api/agent`) 둘뿐이다.
- `search`(기본값): `ask()` → `buildModelRequest()` → `toApiRequest()` 경로를 그대로 쓴다. 상담 화면(`ChatPage`)은 `QaInput.mode`를 생략하며 기본값 `'search'`로 동작해 기존 동작을 바꾸지 않는다.
- `all`: `buildAllModelRequest()`가 `readConcepts()` 순서(경로 알파벳순, `index.md`·`log.md`·비개념 파일 제외, `type: Topic` 허브와 `type: Reference` 원문 개념 포함)로 모든 개념 본문을 넣고 `all-concepts` 단계에 `Topic`·`Reference` 건수를 기록한다. `PreparedRun`은 `mode`별 판별 유니언으로 두고 `all`·`toc`·`agent`에 가짜 `Asked`를 만들지 않는다.
- `toc`: `buildTocModelRequest()`가 모든 개념의 경로·`type`·`title`·`description`·`tags`만 모은 `<toc>`를 초기 `user` 메시지에 넣고 `read` 도구만 허용한다(도구 턴 상한 `MAX_TOOL_TURNS.toc = 1`).
- `agent`: `buildAgentModelRequest()`가 루트 `index.md` 본문만 `<bundle_index>`로 넘기고 `grep`·`read`·`scan` 도구로 탐색한다(도구 턴 상한 `MAX_TOOL_TURNS.agent = 8`).

### 2. 프롬프트 캐싱과 도구 정의 정렬

- 단일 호출(`search`·`all`)과 `toc`는 질문이 바뀔 때마다 접두사를 재사용할 수 있도록 **질문(`<question>`) 앞에 명시적 `cache_control: { type: 'ephemeral' }`를 둔다.**
  - `search`: `toApiRequest()`가 `system`을 `TextBlock[]`로 감싸 끝에 `cache_control`을 둔다.
  - `all`: `buildAllModelRequest()`가 `user.content`를 2개 `TextBlock` 배열로 만들어 블록 0(`<today>` + `<documents>`) 끝에 `cache_control`을 두고 블록 1에 `<question>`만 분리한다. `toApiRequest()`가 `system` 끝에도 `cache_control`을 둔다.
  - `toc`: `buildTocModelRequest()`가 `user.content` 블록 0(`<today>` + `<toc>`) 끝에 `cache_control`을 두고 블록 1에 `<question>`을 두며, `toAgentApiRequest()`가 `system` 끝에도 `cache_control`을 둔다.
- `agent`는 턴마다 대화 이력이 길어지므로 `toAgentApiRequest()`가 요청 최상단에 자동 캐싱(`cache_control: { type: 'ephemeral' }`)을 둔다. 자동 캐싱 지점은 질문 뒤에 찍히므로, 질문이 바뀌어도 도구 정의와 지시문을 재사용하도록 `system` 끝에도 명시적 `cache_control`을 둔다. `messages`는 문자열로 유지한다.
- 디버깅 화면의 Cold/Warm은 1턴의 `cacheRead >= cacheWrite`이면 Warm으로 본다. `cacheRead > 0`만 보면 `search` 뒤에 실행한 `all`처럼 지시문만 재사용하고 문서를 새로 기록한 실행이 Warm으로 섞여 순위가 틀어진다.
- `shared/claude/tools.ts`의 도구 정의(`GREP_TOOL`, `READ_TOOL`, `SCAN_TOOL`)는 `strict: true`, `additionalProperties: false`, 모든 속성을 `required`에 넣고 선택 인자는 `['string', 'null']`·`['integer', 'null']` 형태로 둔다. `AGENT_TOOLS`는 `[GREP_TOOL, READ_TOOL, SCAN_TOOL]`로 **이름 알파벳순(`grep`, `read`, `scan`)** 정렬을 고정하고 `src/okf/tools.ts`·`readConcepts()` 출력도 경로 알파벳순을 유지해 캐시 접두사가 흔들리지 않게 한다.

### 3. 브라우저 초기 조립 · 서버 허용 목록 · 순수 메모리 도구 경계

- 초기 요청(`system`·첫 `user` 메시지)과 API 파라미터(`toApiRequest`·`toAgentApiRequest`) 조립은 브라우저와 공용 모듈(`src/okf/request.ts`·`shared/claude/`)에 둔다. `answerFormat`과 `voice`가 웹 설정(`web/src/config/`)에 있으므로, 서버는 `POST /api/agent`로 전달받은 초기 `request`를 `sanitizeUserContent()`로 정리해 사용한다.
- `readBundleMeta()`를 `web/src/lib/bundles/bundleMeta.ts`에서 `src/okf/bundle-meta.ts`로 옮겨 브라우저와 서버가 같은 `okf_version` 기준을 공유한다.
- `server/bundles.ts`의 `loadAllowedBundle()`은 `isValidBundleId()`(`/^[a-zA-Z0-9_-]+$/`) 검사, `DEFAULT_BUNDLES_DIR` 하위 실존 디렉터리 확인, 요청마다 `loadBundle()` 새로 읽기, `readBundleMeta(bundle) !== null` 확인을 통과한 번들만 연다.
- `src/okf/tools.ts`(`toolRead`·`toolScan`·`toolGrep`·`executeBundleTool`)는 메모리 `Bundle`(`Map<string, string>`)만 받는 순수 함수로 작성해 파일 시스템 경로 탈출을 차단하고 `node:test`에서 서버 없이 검증할 수 있게 한다.

### 4. 수동 멀티턴 루프 불변식 (`server/agent.ts` · `runs.ts`)

- `explore()`는 `client.beta.messages.stream()` + `finalMessage()`로 수동 멀티턴 루프를 돌며 다음 불변식을 지킨다.
  - **응답 블록 원문 보존**: assistant 이력에 `message.content`를 필터링 없이 그대로 넣는다(`thinking`·`redacted_thinking`·`text`·`tool_use` 보존).
  - **`tool_choice` 고정**: 항상 `{ type: 'auto' }`를 보낸다.
  - **중단 조건**: `message.stop_reason !== 'tool_use'`(`end_turn`, `max_tokens`, `refusal`, `stop_sequence` 등)이거나 이미 마무리 지시를 보낸 뒤(`wrapUpSent === true`)에는 도구를 실행하지 않고 종료한다.
  - **병렬 도구 결과와 오류**: 한 턴의 `tool_use` 블록은 순서대로 실행해 `{ role: 'user', content }` 메시지 하나에 묶고, 실패 시 루프를 깨지 않고 `is_error: true`를 돌려준다.
  - **턴 상한 마무리**: `toolTurns >= maxToolTurns`에 닿으면 `tools`를 빼지 않고(캐시 접두사 유지) 마지막 `tool_result` 뒤에 `FINAL_TURN_INSTRUCTION` 텍스트 블록을 덧붙여 최종 답변만 받는다.
  - **답변 없는 종료**: 마무리 턴에서도 모델이 도구를 부르거나 답변 글이 비면, 서버는 결과를 그대로 돌려주고 `runs.ts`가 `noAnswerErrorOf()`로 `error`(`no-answer`)로 처리한다. 빈 답변은 인용 검사와 순위에서 빠지고, 쓴 토큰과 추정 비용은 남는다. 거절(`refusal`)은 따로 다룬다.
  - **턴 단위 usage·중단 보존**: 매 턴 `finalMessage()` 직후 `turn_end` 이벤트를 즉시 내보내고, 매 턴·매 도구 실행 전에 `params.signal.aborted`를 검사한다. 중단·오류가 나도 이미 끝난 턴의 `usage`, `servedModel`, `fallbackUsed`가 `run.turns`에 남는다.
- **프로토콜 및 턴 경계 텍스트 분리**: `shared/claude/protocol.ts`의 `readGeneration()`이 `text` 이벤트일 때만 `onText()`를 호출하도록 좁히고, `POST /api/agent`용 `encodeAgentEvent()`·`readExploration()`·`isAgentInput()`을 둔다. `web/src/features/qa/runs.ts`는 `turn_start`가 올 때 직전 턴에 쌓인 `run.text`가 비어 있지 않으면 `trace`의 `{ kind: 'turn' }` 항목으로 옮기고 `run.text`를 비워, 마지막 턴 답변만 최종 답변과 `checkAnswer()` 대상이 되게 한다.

### 5. 인용 기준 경로(`readPaths` vs `seenPaths`)와 frontmatter 제거 통일

- `toc`·`agent` 방식에서 `checkAnswer()`의 `providedPaths`(`providedPathsOf(run)`)는 `read` 도구로 개념 본문을 연 `readPaths`만 사용한다(`index.md`는 제외).
- `scan`·`grep` 결과에만 등장하고 `read`로 열지 않은 경로는 `seenPaths`로 분리한다. 모델이 본문을 읽지 않고 목록·검색 결과만 보고 인용하면 `unknownCitations`로 잡히며, `ExplorationTimeline`과 `CitationCheckView`에서 두 목록을 구분해 보여 준다.
- 비교 공정성을 위해 `search`·`all`의 `<document>`와 `toc`·`agent`의 `read` 모두 frontmatter를 떼고 본문만 모델에 넘긴다. `toc` 목록과 `scan` 결과에서도 `verified`·`stale_after` 같은 신뢰·신선도 메타는 노출하지 않는다(`scan`의 필터·출력 `status`만 예외).

### 6. 크기 한도 · `recipe_db` 차단 · 추정 비용 계산

- `all` 방식의 큰 번들 요청을 수용하기 위해 `server/app.ts`의 `express.json` 한도를 `1mb`에서 `4mb`로 올리고, `shared/claude/protocol.ts`의 `badRequestError(413)` 문구도 `'모델 요청이 4MB를 넘습니다.'`로 맞춘다. `sanitizeUserContent()`는 `string | TextBlock[]`을 모두 허용하되 허용된 블록 속성(`type`, `text`, `cache_control`)만 남긴다.
- `assessAllMode()`는 `BLOCKED_ALL_BUNDLE_IDS`에 `recipe_db`를 넣고 `ALL_BLOCK_BODY_CHARS = 500_000`을 넘는 번들도 차단한다. 추정 입력이 `HAIKU_HIGH_TIER_TOKENS = 100_000`을 넘는 번들(예: `hf_faq`)은 `DebugControls`에서 경고 배너를 띄운다.
- `shared/claude/models.ts`의 `MODEL_PRICING`(확인일 `PRICING_CHECKED_AT = '2026-12-10'`, 출처 `PRICING_SOURCE`)과 `estimateTurnCost()`·`estimateRunCost()`는 턴마다 `usage.input + usage.cacheRead + usage.cacheWrite`가 `HAIKU_HIGH_TIER_PROMPT_TOKENS`(100,000)를 넘는지 확인해 Haiku 5.5 고단가 구간(`$0.10 → $0.50/MTok`, 캐시 읽기 `$0.01 → $0.05`, 5분 캐시 쓰기 `$0.125 → $0.625`)을 적용하고, fallback 시 `servedModel` 단가로 계산한다.
- 선택할 수 있는 모델(`ModelId`)은 3개지만, 가격표(`PricedModelId`)에는 서버 측 fallback이 고를 수 있는 `claude-opus-5`·`claude-opus-4-8`·`claude-sonnet-5`도 넣는다. 최상위 `usage`는 답한 시도만 담으므로, 거절된 시도는 `usage.iterations`에서 꺼내 `billedDeclines`로 남기고 거절한 모델 단가로 비용에만 더한다(토큰 수와 Cold/Warm 판정에는 넣지 않는다). 출력 전에 거절된 시도는 `bio`·`frontier_llm`·`reasoning_extraction` 분류만 과금된다([거절 과금 규칙](https://platform.claude.com/docs/en/build-with-claude/refusals-and-fallback#how-refusals-are-billed), 2026-12-10 확인). fallback 크레딧 할인은 반영하지 않는다.
- `toc`도 `recipe_db`에서는 목차만 약 11.7만 토큰으로 추정되므로 `estimateTocTokens()`로 같은 고단가 경고를 띄운다.

## 결과

- 디버깅 화면에서 `search`·`all`·`toc`·`agent` 방식을 전환해 토큰(입력·출력·캐시 읽기·캐시 쓰기), 추정 비용, 소요 시간, 인용 검사 결과를 `RunSummary`와 `RunComparisonTable`(JSON 내보내기 포함)에서 바로 비교할 수 있다.
- `POST /api/generate`와 `ChatPage`의 단일 턴 동작은 그대로 유지되며, 도구 실행이 필요한 경우에만 `POST /api/agent`가 허용 목록 안의 번들을 읽는다.
- 평가셋(`/eval`)·CLI 배치 비교와 LLM 기반 답변 채점은 이 결정 범위에 포함하지 않고 후속 작업으로 남긴다.

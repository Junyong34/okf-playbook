# 01. 개념이 1,000개를 넘는 번들에서 그래프 배치가 메인 스레드를 막는다

Status: done

## 무엇을 봤나

2026-11-27 `bundles/recipe_db/`(레시피 개념 1,156개, 개념 사이 링크 0개)를 만들고 그래프 화면 로딩만 쟀다(검색은 하지 않았다). 헤드리스 Chrome, 캐시를 끄고 잰 값이다.

| 화면 | `vite preview` (빌드) | `pnpm dev` |
| --- | --- | --- |
| `/graph?bundle=hf_faq` (개념 304개) 첫 그림까지 | 0.76초 | 3.0초 |
| `/graph?bundle=recipe_db` (개념 1,156개) 첫 그림까지 | 2.5초 (스크립트 1.9초) | 5.3초 (스크립트 3.6초) |
| recipe_db에서 노드 배치를 격자 → 연결 구조로 바꿀 때 다음 프레임까지 | 1.5초 | 3.3초 |
| recipe_db에서 격자로 바꾸기 · 휠 확대 | 0.17초 · 0.05초 | 0.15초 · 0.05초 |

배치를 마친 뒤의 조작(휠 확대, 격자·원형 전환)은 느리지 않다. 느린 곳은 "연결 구조" 배치다. `web/src/features/graph/graphLayout.ts`가 ForceAtlas2를 동기로 400번 돌리고 noverlap을 150번 돌리는데, 노드 수가 늘면서 그 시간이 메인 스레드를 막는다.

## 계획 (2026-11-27 사용자 승인)

1. **웹 워커로 배치 계산 옮기기.**
   - `web/src/features/graph/graphLayoutWorker.ts`를 추가해 `force` 배치 계산(`conceptPositions(graph, 'force')` 또는 좌표 계산)을 웹 워커에서 실행하고 좌표 목록만 돌려받는다.
   - `graphLayout.ts`의 순수 함수는 Node 테스트(`tests/web-graph-layout.test.ts`)와 워커가 함께 쓸 수 있도록 브라우저 전용 API에 의존하지 않는다.
   - 워커 요청마다 번호를 매겨 이전 요청의 늦은 응답은 버리고, 언마운트나 새 요청 시 정리한다. `Worker`가 없는 환경에서는 동기로 폴백한다.
2. **훅으로 결과 받기 (`useGraphLayout.ts`) + 캐시 + 상태 표시.**
   - `useGraphLayout(bundleId, graph, layout)` 훅을 만든다.
   - `layout === 'force'`이고 캐시에 없으면 먼저 `grid` 좌표로 즉시 그려 첫 프레임 멈춤을 없애고, 워커가 끝나면 `force` 좌표로 바꾼다.
   - 워커가 계산하는 동안 그래프 영역에 "배치 계산 중" 상태를 보여 준다(`role="status"`).
   - 계산한 `force` 좌표는 번들별 캐시에 저장해 같은 번들을 다시 열거나 다른 배치에서 `force`로 돌아오면 즉시 그린다.
   - 좌표가 `grid` → `force`로 갱신될 때 Sigma 렌더러를 매번 새로 띄우지 않고 기존 그래프 노드의 `x`·`y`를 갱신해 화면을 맞춘다.
3. **링크가 없는 번들 처리와 반복 횟수 조정.**
   - 개념 사이 간선이 0개인 번들(`graph.edges.length === 0`, 예: `recipe_db`)은 처음부터 `'grid'` 배치로 시작한다. 사용자가 드롭다운에서 `'force'`를 고르면 워커로 계산할 수 있다.
   - `force` 배치의 ForceAtlas2·noverlap 반복 횟수를 노드 수에 맞춰 줄이고, 큰 그래프에서는 Barnes-Hut 최적화를 켜 계산 시간을 줄인다. 같은 그래프는 항상 같은 좌표가 나와야 하며, 기존 단위 테스트("FAQ는 다른 주제보다 자기 주제에 가깝다")를 통과해야 한다.
4. **하지 않을 것.**
   - 첫 화면 메인 JS 크기(5.1MB, 모든 번들 `.md`를 미리 읽는 문제)는 그래프 배치와 다른 문제이므로 이 이슈에서 다루지 않는다.
   - 확인 번들(`recipe_db`)로 검색하지 않는다(그래프 로딩과 배치 전환 시간만 잰다).

## 완료 조건

- `tests/web-graph-layout.test.ts`에 반복 횟수 조정, 초기 배치 판정, 캐시/비동기 계산 로직 테스트가 있고 `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm build:web`이 모두 통과한다.
- 코드 주석을 쓰지 않는다(`pnpm lint:comments` 통과).
- `vite preview`로 `/graph?bundle=recipe_db`와 `/graph?bundle=hf_faq`의 첫 그림 시간과 격자 → 연결 구조 전환 시간을 다시 재서 아래 `## Comments`에 전/후 비교표로 남긴다.

## 관련

- [레시피 번들 이슈](../../retrieval-generalization/issues/02-recipe-bundle.md)

## Comments

### 2026-11-27 구현 및 재측정 완료

#### 바꾼 내용

- `web/src/features/graph/graphLayout.ts`: `defaultLayoutFor`(간선 0개 → `'grid'`, 간선 있음 → `'force'`), `forceLayoutParams`(노드 수 구간별 반복 횟수: `<=80` 400/150, `<=400` 200/80, `>400` 120/50 + Barnes-Hut), `computeForcePoints`/`applyPoints`, 번들·구조 키 기반 캐시(`graphCacheKey`, `createForceLayoutCache`), 요청 ID·취소·동기 폴백 실행기(`createForceLayoutRunner`) 추가.
- `web/src/features/graph/graphLayoutWorker.ts`: `computeForcePoints`를 웹 워커에서 실행하고 좌표 목록(`NodePoint[]`)만 메인 스레드로 반환.
- `web/src/features/graph/useGraphLayout.ts`: `useGraphLayout(bundleId, graph, layout)` 훅 추가. 미캐시 `force` 요청 시 `grid` 좌표를 즉시 반환하고 워커 완료 시 `force` 좌표로 갱신, 언마운트·전환 시 워커 종료, `Worker` 미지원·오류 시 동기 폴백.
- `web/src/features/graph/GraphCanvas.tsx` · `GraphPage.tsx` · `graph.css`: `key={layout}` 제거, 좌표 변경 시 Sigma 렌더러를 재생성하지 않고 `updateEachNodeAttributes`로 `x`·`y`만 갱신 후 `fitGraph`로 화면 맞춤(Sigma `setSetting` 뒤 `refresh()` 동기 보강으로 간선 재그리기 오류 방지), 계산 중 `role="status"` `aria-live="polite"` `"배치 계산 중"` 상태 배지 표시.
- `tests/web-graph-layout.test.ts`: 초기 배치, 반복 횟수·결정론(Barnes-Hut 포함), 캐시 키·적중, 워커 요청 ID 무시·취소·오류·동기 폴백 단위 테스트 추가.

#### 재측정 결과 (`vite preview`, 헤드리스 Chrome, 캐시 끔, 3회 측정 중앙값)

| 항목 | 수정 전 | 수정 후 | 비고 |
| --- | --- | --- | --- |
| `/graph?bundle=hf_faq` (개념 304개) 첫 그림까지 | 0.76초 | **0.70초** (안정 구간 0.67~0.70초) | 격자로 즉시 그린 뒤 워커가 ~0.53초 후 연결 구조 적용 (Sigma 유지) |
| `/graph?bundle=recipe_db` (개념 1,156개) 첫 그림까지 | 2.5초 | **0.83초** (0.74~1.14초) | 간선 0개 번들은 기본 배치 `'grid'`로 시작 |
| `recipe_db` 격자 → 연결 구조 전환 시 다음 프레임까지 (메인 스레드 멈춤) | 1.5초 | **0.015초** (14.7~15.4 ms) | `"배치 계산 중"` 즉시 표시, 워커 완료 **0.37초** (366~367 ms), Sigma 유지 |
| `recipe_db` 격자 → 연결 구조 재전환 (캐시 적중) | 1.5초 | **0.024초** (23.7~26.6 ms) | 워커 없이 즉시 반영 |
| `recipe_db` 격자·원형·문서 유형별 전환 | 0.17초 | **0.023~0.025초** (21.7~29.3 ms) | Sigma 재생성 제거 |

순수 Node 계산(`computeForcePoints`) 시간: `hf_faq` 158 ms → 73 ms (68~82 ms), `recipe_db` 3,344 ms → 314~367 ms.
검증: `pnpm test`(196/196 통과), `pnpm typecheck`, `pnpm lint`(`lint:comments`), `pnpm build:web`(워커 청크 생성 확인), 헤드리스 Chrome 콘솔 오류 0건.

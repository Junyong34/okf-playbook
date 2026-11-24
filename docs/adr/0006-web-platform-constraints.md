# 0006. 웹 빌드·라이브러리·브라우저 제약에 맞춘 선택

- 날짜: 2026-11-21
- 상태: 채택
- 출처: `web/vite.config.ts`·`web/src/styles/global.css`·`web/src/config/bundles.ts`·`web/src/lib/claude/generate.ts`·`web/src/features/` 주석을 옮겼다

## 배경

아래는 우리 설계가 아니라 도구·라이브러리·브라우저의 제약 때문에 정한 것이다. 코드만 보면 불필요해 보여서 지우기 쉽다.

## 결정

- **Vite 루트와 파일 접근.** Vite 루트는 `web/`이다. 번들(`bundles/`)과 말투 설정(`docs/`)은 저장소 루트에 있으므로 `server.fs.allow`에 저장소 루트를 연다.
- **glob은 문자열 리터럴.** `import.meta.glob` 패턴은 Vite 규칙상 문자열 리터럴이어야 한다. 상수로 빼지 않는다. .md는 내용을, 그 밖(asset)은 경로만 읽는다.
- **StyleX와 CSS 레이어.** StyleX 플러그인은 Fast Refresh 때문에 `react()`보다 앞에 둔다. `global.css`는 레이어 순서(`reset, astryx-base, astryx-theme`)를 가장 먼저 선언한다. StyleX 출력이 이 레이어들 뒤에 붙으므로 우리 스타일이 Astryx 기본값을 이긴다.
- **청크 크기 경고.** 첫 화면 청크 대부분은 Astryx 컴포넌트다. 지금은 경고 기준만 올렸다. 이슈: `.scratch/comment-cleanup/issues/05-chunk-size-warning.md`.
- **스트림 읽기.** `ReadableStream`의 `for await`는 Safari 26.4부터라 reader로 직접 읽는다. 중간에 멈추면 스트림을 취소한다.
- **Sigma와 WebGL2.** Sigma는 import할 때 WebGL2 전역을 읽는다. 그래서 동적 import 전에 WebGL2를 지원하는지 먼저 확인하고, 확인용 컨텍스트는 바로 버린다.
- **Astryx Citation 툴팁.** `Citation`은 기본 `title`을 붙인다. 우리 `Tooltip`과 브라우저 툴팁이 겹치지 않게 `title`을 지운다.
- **ChatLayout 높이.** `ChatLayout`은 `flex: 1`로 남은 높이를 채운다. 부모가 높이를 가진 세로 flex여야 입력창이 바닥에 붙는다.
- **루트 node 테스트가 읽는 웹 파일.** `tests/`가 `node --test`로 직접 불러오는 웹 파일(`qa/runs.ts`·`qa/registry.ts`·`chat/history.ts`·`chat/session.ts`·`graph/graphLayout.ts`·`qa/citations.ts`·`qa/labels.ts`·`lib/bundles/groupByBundle.ts`)은 Node가 `@okf`·`@` 별칭을 못 읽어서 상대 경로로만 import한다. 이 제약은 지금 사람이 지킨다. 이슈: `.scratch/comment-cleanup/issues/03-web-alias-for-node-tests.md`.
- **CommonJS 레이아웃 패키지.** `graphology-layout-forceatlas2`·`graphology-layout-noverlap`은 CommonJS라 루트(nodenext)와 웹(bundler)에서 default import 타입이 달라진다. 실행할 때는 양쪽 모두 함수가 들어오므로 쓰는 부분만 타입을 붙여 캐스트했다. 이슈: `.scratch/comment-cleanup/issues/04-graph-layout-cjs-cast.md`.

## 결과

- 위 항목을 되돌리기 전에 제약이 아직 있는지 확인한다(Safari 지원 범위, 라이브러리 버전).

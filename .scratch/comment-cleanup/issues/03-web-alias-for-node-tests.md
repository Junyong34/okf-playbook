# node 테스트가 읽는 웹 파일의 상대 경로 import를 사람이 지킨다

Status: needs-triage

## 문제

`tests/`가 `node --test`로 직접 불러오는 웹 파일은 `@okf`·`@claude`·`@` 별칭을 쓰면 안 된다. Node가 Vite·tsconfig 별칭을 읽지 못하기 때문이다. 지금은 파일마다 주석으로 "상대 경로로만 import한다"고 적어 지켰다(`qa/runs.ts`, `qa/registry.ts`, `chat/history.ts`, `chat/session.ts`, `graph/graphLayout.ts`). 주석이 없어진 지금은 별칭을 쓰면 `pnpm test`가 실패할 때에야 알게 된다. 그 결과 `runs.ts`는 `'../../../../src/okf/ask.ts'` 같은 깊은 상대 경로를 쓴다.

## 할 일

- 루트 `package.json`의 `imports`(Node subpath imports, 예: `"#okf/*": "./src/okf/*"`, `"#claude/*": "./shared/claude/*"`)를 정의하고, 웹 `tsconfig.json`·`vite.config.ts`도 같은 이름을 읽게 한다. 그러면 Node와 Vite가 같은 별칭을 쓴다.
- 또는 테스트 대상 웹 로직을 별칭 없는 공용 패키지로 옮긴다.
- 어느 쪽이든 깊은 상대 경로를 별칭으로 바꾸고 `pnpm test`·`pnpm typecheck`·`pnpm build:web`로 확인한다.

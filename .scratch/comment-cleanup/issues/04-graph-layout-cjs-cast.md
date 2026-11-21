# 그래프 레이아웃 패키지를 `as unknown as`로 캐스트한다

Status: needs-triage

## 문제

`web/src/features/graph/graphLayout.ts`는 `graphology-layout-forceatlas2`·`graphology-layout-noverlap`의 default import를 `as unknown as { assign …; inferSettings … }`로 캐스트한다. 두 패키지가 CommonJS라 루트 tsconfig(nodenext)와 웹 tsconfig(bundler)에서 default import 타입이 다르기 때문이다. 캐스트는 패키지 API가 바뀌어도 타입 검사가 알려 주지 않는다.

## 할 일

- 두 tsconfig의 `module`·`moduleResolution` 차이를 없애거나(이슈 03과 함께 볼 것), 패키지의 이름 있는 export(`assign` 등)를 import할 수 있는지 확인한다.
- 캐스트 없이 두 tsconfig에서 `pnpm typecheck`가 통과하게 한다. `tests/web-graph-layout.test.ts`로 동작을 확인한다.

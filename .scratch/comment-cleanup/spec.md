# 코드 주석 정리

Status: resolved

## 무엇을 했나

2026-11-21에 `src/`·`cli/`·`server/`·`shared/`·`tests/`·`scripts/`·`web/src/`·`web/vite.config.ts`의 주석 642개(642줄)와 `scripts/sync-okf-skills.sh` 머리말 6줄을 분류하고 지웠다. 지우기 전 원문은 이 브랜치의 부모 커밋(`b6014da`)에 있다.

| 분류 | 처리 | 줄 수 |
| --- | --- | --- |
| Tautology | 삭제 | 약 320 |
| Stale | 삭제 | 약 90 |
| Excuse | 삭제 + 이슈 6건 | 16 |
| Decision Record | ADR 0002~0006으로 옮긴 뒤 삭제 | 약 215 |

Excuse는 줄마다 셌다. 나머지는 근사치다: Stale은 끝난 실습을 가리키는 말(단계·레슨·회차·완료·TODO)이 있는 줄 84개에 개별 확인한 6개를 더했고, Decision Record는 명세 절(§)을 근거로 든 줄 136개에 웹·서버·검색의 설계 이유 줄을 더했다.

- Stale의 대부분은 끝난 실습의 안내다: `T1단계 (완료)`, `레슨: learn/lessons/…`, 단계별 규칙 설명(테스트와 레슨 HTML 모범 답안에 같은 내용이 있다), 테스트 머리말의 `--test-name-pattern` 안내, `TODO 실패` 언급.
- 그 밖의 Stale: `ask.ts`의 "0008 실습 5단계에서 정한다", `compare.ts`의 "q7·q8을 뒤에 더한다"(이미 더함), `registry.ts`의 "(지금은 import가 없다)", `vite.config.ts`의 "번들(knowledge/)"(지금은 `bundles/`).
- Decision Record는 영역별로 모았다: [0002](../../docs/adr/0002-ts-validator-rule-codes.md) 검증 규칙 코드, [0003](../../docs/adr/0003-spec-reading-rules.md) 명세 해석, [0004](../../docs/adr/0004-retrieval-prompt-citation-check.md) 검색·인용 검사, [0005](../../docs/adr/0005-web-generation-and-state.md) 웹 생성·상태, [0006](../../docs/adr/0006-web-platform-constraints.md) 플랫폼 제약. 주제 허브 처리 주석은 이미 [0001](../../docs/adr/0001-topic-retrieval.md)에 있었다.

## 다시 생기지 않게

`pnpm lint:comments`(`scripts/lint-comments.ts`)가 파일별 주석 수를 `scripts/comment-baseline.json`과 비교한다. 늘면 실패하고, 줄면 baseline을 낮추라고 실패한다. 다음 정리는 `/delete-comment` 스킬로 한다.

## 이슈

- [01](issues/01-attested-computation-rules.md) Attested Computation 검증 규칙이 없다
- [02](issues/02-reexport-shims.md) 옮긴 함수를 옛 경로에서 다시 내보낸다
- [03](issues/03-web-alias-for-node-tests.md) node 테스트가 읽는 웹 파일의 상대 경로 import를 사람이 지킨다
- [04](issues/04-graph-layout-cjs-cast.md) 그래프 레이아웃 패키지를 `as unknown as`로 캐스트한다
- [05](issues/05-chunk-size-warning.md) 청크 크기 경고 기준만 올렸다
- [06](issues/06-compare-table-basename.md) 비교표가 파일 이름 충돌이 없다고 가정한다

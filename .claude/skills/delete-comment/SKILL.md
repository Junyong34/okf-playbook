---
name: delete-comment
description: 코드 주석을 Tautology·Excuse·Stale·Decision Record로 분류해 지우고, 결정은 ADR로 옮기고 우회 구현은 이슈로 남긴 뒤 주석 lint baseline을 낮춘다. 사용자가 /delete-comment를 부르거나, 주석 정리, lint:comments 실패, comment-baseline.json 갱신을 말할 때 쓴다.
argument-hint: "[파일이나 디렉터리, 없으면 baseline에 남은 전체]"
---

# 주석 지우기

이 저장소는 코드 주석을 금지한다. `pnpm lint:comments`가 파일별 주석 수를 `scripts/comment-baseline.json`과 비교해, 늘면 실패하고 줄면 baseline을 낮추라고 실패한다(래칫). 이 스킬은 남은 주석을 줄인다.

## 1. 대상 정하기

인자가 있으면 그 파일·디렉터리만, 없으면 baseline에 남은 파일 전체가 대상이다.

```sh
pnpm -s lint:comments --list            # 범위 전체
pnpm -s lint:comments --list <파일> ...  # 일부
```

범위는 `scripts/lint-comments.ts`의 `SCOPE`다. `/// <reference>`, `// @ts-expect-error`, `/* @vite-ignore */` 같은 도구 지시문은 주석으로 세지 않는다. 지우지 않는다.

## 2. 주석마다 분류하기

주석만 보지 말고 주변 코드를 읽고 정한다.

| 분류 | 알아보는 법 | 처리 |
| --- | --- | --- |
| Tautology | 코드·이름·타입이 이미 말하는 것을 다시 말한다. 구역 머리줄(`// ── 출력 ──`), 필드 이름 풀이, CLI 사용법 반복 | 지운다 |
| Stale | 지금 코드와 맞지 않거나 끝난 일을 가리킨다. `(완료)`, 끝난 실습 단계 안내, 없는 경로, "나중에", "지금은" | 지운다. 문서(`learn/`, `docs/`)가 그 주석을 가리키면 문서를 고친다 |
| Excuse | 우회·임시 구현을 정당화한다. "~라서 캐스트한다", "~라서 경고만 올린다", "지금은 겹치지 않는다", "~하므로 다시 내보낸다" | 지우고 이슈를 만든다 |
| Decision Record | 코드만 봐서는 알 수 없는 중요한 이유. 명세 절(§) 해석, 라이브러리·브라우저 제약, 일부러 고른 트레이드오프 | ADR로 옮긴 뒤 지운다 |

애매하면 이렇게 판단한다.

- 지워도 다음 사람이 같은 실수를 안 하면 Tautology다.
- 지우면 누군가 그 코드를 "고쳐서" 망가뜨릴 것 같으면 Decision Record다.
- 이유가 "지금은 괜찮다"나 "시간이 없다"이면 Excuse다.
- 확인할 수 없는 사실을 말하면 코드를 열어 확인하고, 틀렸으면 Stale이다.

## 3. Decision Record 옮기기

- `docs/adr/`의 기존 ADR부터 찾는다. 같은 영역이면 그 ADR에 항목을 더한다. 0002 검증 규칙 코드, 0003 명세 해석, 0004 검색·인용 검사, 0005 웹 생성·상태, 0006 플랫폼 제약.
- 새 영역이면 다음 번호로 만든다. 형식은 `docs/adr/0001-topic-retrieval.md`(날짜, 상태, 배경, 결정, 결과)를 따르고, 머리에 `출처:`로 어느 파일의 주석을 옮겼는지 적는다.
- 줄 번호 말고 파일과 심볼 이름으로 가리킨다. 줄 번호는 주석을 지우면 바뀐다.
- `GLOSSARY.md`의 용어를 쓴다.

## 4. Excuse를 이슈로 만들기

`docs/agents/issue-tracker.md` 규칙을 따른다. 정리 작업 하나를 `.scratch/<slug>/`로 두고 `issues/NN-<slug>.md`를 번호순으로 만든다. 이전 정리는 `.scratch/comment-cleanup/`에 있으니 이어서 번호를 매기거나 새 slug를 쓴다.

이슈에는 `Status:` 줄(`docs/agents/triage-labels.md`), 지운 주석의 원문, 우회 구현이 깨지는 상황, 고치는 방법, 확인할 명령을 적는다.

## 5. 지우기

분류와 옮기기를 마친 파일만 지운다.

```sh
node scripts/lint-comments.ts --strip <파일> ...
```

`--strip`은 그 파일의 모든 주석을 지운다(도구 지시문 제외). 줄 전체 주석은 줄째로, 줄 끝 주석은 앞 공백과 함께 지우고, 겹친 빈 줄은 하나로 줄인다. 남겨야 할 주석이 있는 파일에는 쓰지 말고 Edit로 하나씩 지운다. 지운 뒤 `git diff`로 빈 블록(`catch { }`)이나 어색한 줄을 확인한다.

`git checkout <파일>`로 되돌리지 않는다. 지운 결과를 커밋하기 전이라면 원본으로 돌아가 버린다.

## 6. 확인과 baseline

```sh
pnpm -s lint:comments --update   # baseline 낮추기
pnpm lint && pnpm test && pnpm typecheck
```

baseline은 줄이기만 한다. 주석을 더하려고 `--update`를 쓰지 않는다.

## 7. 보고

분류별 개수, 만든 ADR·이슈 경로, 지운 줄 수(`git diff --shortstat`), baseline에 남은 주석 수를 알린다. 문서가 지운 주석을 가리키던 곳을 고쳤으면 그것도 적는다.

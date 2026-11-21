# 비교표가 파일 이름 충돌이 없다고 가정한다

Status: needs-triage

## 문제

`src/okf/compare.ts`의 `toMarkdown`은 경로의 파일 이름만 표에 쓴다. 지운 주석은 "지금 번들은 이름이 겹치지 않는다"였다. `pnpm compare --dir`로 다른 번들을 비교할 때 서로 다른 디렉터리에 같은 이름의 개념이 있으면 표에서 구별되지 않는다(예: `faqs/a/index.md`와 `topics/index.md` 같은 구조가 개념 이름에도 생기는 경우).

## 할 일

- 표에 쓰는 이름을 "충돌하지 않는 가장 짧은 경로 꼬리"로 만들거나 번들 루트 기준 경로를 그대로 쓴다.
- `tests/compare.test.ts`에 이름이 겹치는 두 개념 사례를 더한다. `evaluation.md`의 기존 표가 바뀌는지 확인한다.

# 옮긴 함수를 옛 경로에서 다시 내보낸다

Status: ready-for-human

## 문제

`concept.ts`로 옮긴 함수를 옛 모듈이 다시 내보낸다. 지운 주석은 "레슨·테스트가 이 경로로 import하므로"를 이유로 들었다.

- `src/okf/validate.ts`: `extractLinks`, `resolveLink`, `splitFrontmatter`, `Split`
- `src/okf/retrieve.ts`: `readConcepts`, `Concept`
- `src/okf/provenance.ts`: `classifyResource`
- `src/okf/trust.ts`: `dateText`

같은 함수에 import 경로가 둘이라 새 코드가 어느 쪽을 써야 하는지 알 수 없고, 다시 내보내는 이유가 코드에 드러나지 않는다.

## 할 일

- `tests/`의 import를 `concept.ts`로 바꾼다(`tests/validate.test.ts`, `tests/retrieve.test.ts`, `tests/trust.test.ts`, `tests/provenance.test.ts`).
- `learn/lessons/0003`·`0004`·`0007`·`0008`과 `learn/assets/`가 옛 경로를 안내하는지 확인한다. 레슨은 사용자의 학습 기록이라 사람이 정한다: 레슨 문구를 고칠지, 다시 내보내기를 남길지.
- 다시 내보내기를 지운다.

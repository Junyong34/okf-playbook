# Attested Computation 검증 규칙이 없다

Status: needs-triage

## 문제

`src/okf/validate.ts`는 공식 검증기 규칙을 옮겼지만 Attested Computation 규칙(W111~W114·W126·I205, §10)이 빠져 있다. 지운 주석은 "이 번들에는 계산 개념이 없다"를 이유로 들었다. `bundles/`에 계산 개념이 생기면 `pnpm validate`는 공식 검증기가 잡는 문제를 통과시킨다.

## 할 일

- 공식 `validate.py`의 §10 규칙을 `validate.ts`로 옮기고 `tests/validate.test.ts`에 사례를 더한다.
- [ADR 0002](../../../docs/adr/0002-ts-validator-rule-codes.md) 대응표에 줄을 더하고, AGENTS.md의 "Attested Computation 규칙(§10)만 아직 없다"를 지운다.
- `pnpm okf:validate`와 결과를 대조한다.

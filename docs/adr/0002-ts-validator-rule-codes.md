# 0002. TS 검증기를 기준으로 삼고 규칙마다 공식 코드를 대응시킨다

- 날짜: 2026-11-21
- 상태: 채택
- 출처: `src/okf/types.ts`의 `Rule`·`Level` 주석과 `src/okf/validate.ts` 머리말 주석을 옮겼다

## 배경

공식 스킬 `okf-generate`의 검증기는 Python(`.agents/skills/okf-generate/scripts/validate.py`)이다. 이 저장소는 검증 로직을 웹 화면에서도 다시 쓰려고 파일 시스템을 모르는 TS 모듈(`Bundle = Map<경로, 내용>`)로 만들었다. 두 검증기가 따로 있으면 어느 쪽이 맞는지 정해야 한다.

## 결정

- 이 저장소의 기준은 TS 검증기(`pnpm validate`)다. 공식 검증기(`pnpm okf:validate`)는 판정을 대조할 때만 쓴다. 두 결과가 다르면 명세를 읽고 TS를 고친다.
- `Level`의 `info`는 고칠 필요는 없지만 알아 둘 것이다. 공식 검증기의 I 코드와 같은 수준이다.
- 개념 frontmatter 값 규칙은 모두 경고다. 소비자는 그런 값을 거부하지 않고 무시하거나 다르게 읽기 때문이다.
- `link-outside-bundle`은 공식 검증기에 없다. 공식 검증기는 번들 루트 밖 링크를 외부로 보고 보고하지 않지만, 이 저장소는 경고한다.
- `team/relative-links`는 공식 규칙이 아니라 팀 규칙이다(`docs/team-rules.md`).
- `stale-concept`은 `--now`를 줄 때만 검사한다. 주지 않으면 시각에 따라 달라지는 검사는 하지 않는다.
- Attested Computation 규칙(W111~W114·W126·I205, §10)은 아직 옮기지 않았다. 이슈: `.scratch/comment-cleanup/issues/01-attested-computation-rules.md`.

## 규칙 ↔ 공식 코드 대응표

| 규칙 | 공식 코드 | 명세 | 뜻 |
| --- | --- | --- | --- |
| `yaml-parse` | E002·E007 | §4 · §11.1-1 | frontmatter 블록이 YAML 매핑으로 파싱되지 않음(닫는 `---` 없음, 중복 키 포함) |
| `not-a-concept` | W120 | §3.2-2 | frontmatter나 비어 있지 않은 type이 없는 .md. 적합성에는 영향 없음 |
| `index-frontmatter` | E004 | §8 | 하위 디렉터리 index.md에 frontmatter |
| `missing-root-index` | W125 | §8.1 | 번들 루트에 index.md가 없음 |
| `missing-okf-version` | W125 | §8.1 | 루트 index.md에 okf_version이 없음(SHOULD) |
| `unquoted-version` | W117 | §4 · §8.1 | okf_version이 따옴표 없는 숫자 등 문자열이 아님 |
| `bad-license` | W116 | §8.1 | license가 SPDX 표현식도 번들 안 파일도 아님 |
| `log-frontmatter` | E006 | §9 | log.md에 frontmatter |
| `log-date-heading` | E005 | §9 | log.md의 `##` 제목이 YYYY-MM-DD가 아님 |
| `log-order` | W118 | §9 | log.md 날짜가 최신순이 아님 |
| `unquoted-value` | W117 | §4 | type·title·description·status가 문자열이 아님 |
| `tags-not-list` | W110 | §4.1 · §11.2-2 | tags가 목록이 아님. 스칼라는 태그 하나로 읽힌다 |
| `unknown-status` | W105 | §5.4 | status가 draft·stable·deprecated가 아님. 소비자는 현재 지식이 아니라고 본다 |
| `superseded-without-deprecated` | W123 | §5.4 | superseded_by는 status: deprecated와 함께일 때만 뜻이 있다 |
| `bad-generated` | W102 | §5.2 | generated가 by를 가진 매핑이 아님 |
| `bad-actor` | W103 | §7 | 행위자가 `<producer>/<version>`이나 `<scheme>:<id>` 형식이 아님(예: `by: human`). 이 형식이 아니면 human-reviewed 등급을 받을 수 없다 |
| `incomplete-verified` | W104 | §5.2 · §11.2-3 | verified 항목에 by나 at이 없음. 소비자는 무시한다 |
| `bad-timestamp` | W101 | §5 | 시각 값이 허용 형식(오프셋 있는 date-time, 날짜만)이 아님 |
| `date-only-trust-time` | W122 | §5 | generated.at·verified[].at이 날짜만. 둘은 서로 비교하므로 date-time으로 쓴다 |
| `bad-usage-window` | W101 | §5.1 | usage_window가 `{ from, to }` 매핑이 아님 |
| `usage-count-window` | W109 | §5.1 | usage_count에 기간을 알려 줄 usage_window가 없음 |
| `missing-source-resource` | W106 | §5.1 | sources 항목에 resource가 없음. 소비자는 무시한다 |
| `duplicate-source-id` | W107 | §5.1 | sources id가 겹침 |
| `unknown-footnote` | W108 | §5.1 | 본문 각주 라벨에 맞는 sources id가 없음. 코드 블록·인라인 코드 안은 보지 않고, 라벨마다 한 번만 알린다 |
| `missing-path-target` | W116 | §6.2 | 경로 필드가 번들 안 파일을 가리키지 않음. URL·범위 설명·번들 밖은 외부라 보지 않는다 |
| `legacy-path` | W119 | §6.2 · §12.1 | v0.2 대체 해석(번들 루트 기준)으로만 풀리는 경로 필드. `/`를 붙인다 |
| `stale-verification` | I204 | §5.3 | 모든 검토 기록이 generated.at보다 이르다. 소비자는 unverified로 읽는다 |
| `stale-concept` | I201 | §5.5 | now ≥ stale_after. 다시 확인할 때다 |
| `unprefixed-extension-key` | I203 | §4.1 | 명세에 없는 키가 `x-` 접두사 없이 쓰였다. `timestamp`는 v0.1 대체 키(부록 B)라 명세 키로 본다 |
| `broken-link` | W115 | §6.1 | 대상이 번들에 없음. 거부 금지라 경고 |
| `link-outside-bundle` | 없음 | §6 | 번들 루트 밖을 가리킴 |
| `team/relative-links` | 없음 | 팀 규칙 | 번들 안 링크는 상대 경로만 |

## 결과

- 새 검증 규칙은 `src/okf/validate.ts`와 `tests/validate.test.ts`에 더하고 이 표에 한 줄을 더한다.
- 규칙 이름이 바뀌면 이 표도 함께 고친다. 코드에는 대응표를 두지 않는다.

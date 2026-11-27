# 식약처 조리식품의 레시피 DB 원본

- 자료: 조리식품의 레시피 DB (공공데이터포털 오픈API 15060073, 식품안전나라 Open API 서비스 `COOKRCP01`)
- 제공기관: 식품의약품안전처
- 공공데이터포털: https://www.data.go.kr/data/15060073/openapi.do
- API 안내: https://www.foodsafetykorea.go.kr/api/openApiInfo.do?svc_no=COOKRCP01
- 이용허락범위: 제한 없음 (공공데이터포털 표기, 2026-11-27 확인)
- 요청 주소(키를 뺐다): `http://openapi.foodsafetykorea.go.kr/api/<KEY>/COOKRCP01/json/1/1000`, `http://openapi.foodsafetykorea.go.kr/api/<KEY>/COOKRCP01/json/1001/1156`
- 받은 날짜: 2026-11-27 11:32:38 KST (`pnpm recipe:fetch`, 키는 루트 `.env`의 `FOODSAFETY_API_KEY`)
- `total_count`: 1,156. 두 응답의 `RESULT.CODE`가 모두 `INFO-000`이었고, `total_count`가 같았고, 행 수 합이 1,156이었고, `RCP_SEQ`가 겹치지 않았다.

| 파일 | 행 | 바이트 | SHA-256 |
| --- | --- | --- | --- |
| `cookrcp01-0001-1000.json` | 1,000 | 2,326,156 | `6ca678c43ee93038ca8f25c79c0b603efe5577fff9f6cb1115d7127849fa13a4` |
| `cookrcp01-1001-1156.json` | 156 | 346,743 | `fe9043df151ca18ba041367556250658328d5ecdb901d77dffca5cdda2fdf4de` |

두 파일은 응답 본문을 받은 바이트 그대로 저장했다. 다시 포맷하거나 정렬하지 않았다. 중복 보관을 피하기 위해 실제 JSON 파일은 `bundles/recipe_db/references/`에만 한 벌 두고 이 디렉터리에는 메타데이터 README만 남겼다. 인코딩은 UTF-8이다. 응답 모양은 `{"COOKRCP01": {"total_count", "row": [...], "RESULT": {"MSG", "CODE"}}}`이고 값은 모두 문자열이다. 한 행에는 필드 55개가 있다. `RCP_SEQ`는 18~3781 사이 숫자이고 1부터 이어지지 않는다.

API 데이터는 "업데이트주기 상시"라서 나중에 받으면 내용이 바뀔 수 있다. 그래서 다시 받지 않는다. 다시 받아야 하면 `bundles/recipe_db/log.md`에 날짜와 이유를 적고, 그 전 평가와 따로 센다. 받기 스크립트는 `bundles/recipe_db/references/`에 `cookrcp01-*` 파일이 있으면 받지 않고 끝난다.

## 건수

요리종류(`RCP_PAT2`): 반찬 574, 일품 181, 후식 142, 밥 119, 국&찌개 103, 기타 37.

조리방법(`RCP_WAY2`): 끓이기 326, 기타 310, 굽기 259, 볶기 108, 찌기 82, 튀기기 71.

## 빈 필드 (1,156행 기준)

| 필드 | 빈 행 |
| --- | --- |
| `RCP_SEQ`, `RCP_NM`, `RCP_WAY2`, `RCP_PAT2`, `INFO_ENG`, `INFO_CAR`, `INFO_PRO`, `INFO_FAT`, `INFO_NA` | 0 |
| `INFO_WGT` | 871 |
| `HASH_TAG` | 799 |
| `RCP_PARTS_DTLS` | 3 |
| `RCP_NA_TIP` | 54 |
| `ATT_FILE_NO_MAIN` | 2 |
| `ATT_FILE_NO_MK` | 1 |
| `MANUAL01`~`MANUAL06` | 3, 2, 1, 51, 54, 108 |
| `MANUAL07`~`MANUAL20` | 1,156 |
| `MANUAL_IMG01`~`MANUAL_IMG06` | 3, 2, 1, 51, 54, 108 |
| `MANUAL_IMG07`~`MANUAL_IMG20` | 1,156 |

영양성분 필드의 단위는 응답과 API 안내, 공공데이터포털 페이지 어디에도 없다(2026-11-27 확인).

이 원본으로 만드는 번들과 변환 규칙은 `bundles/recipe_db/log.md`와 `.scratch/retrieval-generalization/issues/02-recipe-bundle.md`를 본다.

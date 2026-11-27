# 원본 자료

* [조리식품의 레시피 DB 원본 JSON 1~1000번째 행](cookrcp01-0001-1000.json) - 식품안전나라 Open API `COOKRCP01` 응답 `json/1/1000`, 행 1,000개.
* [조리식품의 레시피 DB 원본 JSON 1001~1156번째 행](cookrcp01-1001-1156.json) - 식품안전나라 Open API `COOKRCP01` 응답 `json/1001/1156`, 행 156개.

## 출처와 이용 조건

* 자료: 조리식품의 레시피 DB (공공데이터포털 15060073, 식품안전나라 Open API `COOKRCP01`)
* 제공기관: 식품의약품안전처
* 출처 URL: [공공데이터포털 15060073](https://www.data.go.kr/data/15060073/openapi.do), [식품안전나라 Open API 안내](https://www.foodsafetykorea.go.kr/api/openApiInfo.do?svc_no=COOKRCP01)
* 요청 주소(키를 뺐다): `http://openapi.foodsafetykorea.go.kr/api/<KEY>/COOKRCP01/json/1/1000`, `http://openapi.foodsafetykorea.go.kr/api/<KEY>/COOKRCP01/json/1001/1156`
* 받은 날짜: 2026-11-27 11:32:38 KST
* `total_count`: 1,156
* 이용허락범위: 제한 없음 (공공데이터포털 표기, 2026-11-27 확인. 라이선스 이름이 따로 없어 루트 `index.md`의 `license` 필드는 비웠다)
* 파일: 응답 본문을 받은 바이트 그대로 두었다(UTF-8 JSON, 다시 포맷하거나 정렬하지 않았다)

| 파일 | 행 | 바이트 | SHA-256 |
| --- | --- | --- | --- |
| `cookrcp01-0001-1000.json` | 1,000 | 2,326,156 | `6ca678c43ee93038ca8f25c79c0b603efe5577fff9f6cb1115d7127849fa13a4` |
| `cookrcp01-1001-1156.json` | 156 | 346,743 | `fe9043df151ca18ba041367556250658328d5ecdb901d77dffca5cdda2fdf4de` |

레시피 출처 각주의 `RCP_SEQ N 행`은 그 파일의 `COOKRCP01.row` 배열에서 `RCP_SEQ` 값이 N인 행이다. 원본에 변경일자 필드가 없어 받은 날짜만 여기에 적는다.

영양성분(`INFO_WGT`·`INFO_ENG`·`INFO_CAR`·`INFO_PRO`·`INFO_FAT`·`INFO_NA`)의 단위는 응답, 식품안전나라 API 안내, 공공데이터포털 페이지 어디에도 없어 레시피 문서에 숫자만 옮겼다(2026-11-27 확인).

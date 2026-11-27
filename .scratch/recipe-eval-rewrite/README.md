# 레시피 평가셋 다시 쓰기 (2026-11-27)

`evals/recipe_db.yaml`을 사용자 말투의 추천·조건형 질문으로 바꾼 기록이다.

- `recipe_db.facts-v1.yaml`: 바꾸기 전 판(수치·재료 사실 확인형 40문항).
- `index.py`: 레시피 Markdown에서 요리종류·조리방법·주재료·재료·영양성분을 뽑아 `recipes.json`을 만든다.
- `build.py`: 질문마다 정답 조건(필터)을 두고 정답 후보 경로를 만든다. `counts`는 후보 수, `yaml`은 질문 목록을 찍는다.

```sh
python3 -I .scratch/recipe-eval-rewrite/index.py bundles/recipe_db
python3 -I .scratch/recipe-eval-rewrite/build.py counts
```

## 정답 규칙 (사용자 결정)

- 데이터로 확인되는 조건(요리종류, 조리방법, 재료, 이름, 영양 수치)만 정답 조건으로 쓴다. 아기·다이어트·손님·날씨 같은 조건은 빼고 `note`에 적는다.
- 그런 조건을 빼면 남는 요청이 없거나 번들에 없는 메뉴면 답 없음이다.
- "2개 추천"은 `count: 2`다. 서로 다른 정답 레시피를 2개 골라야 찾은 것이다.
- 재료 조건은 재료 목록(원본 `RCP_PARTS_DTLS`) 글자로 본다. 빌드 스크립트가 만든 주재료 태그는 검색기도 보는 메타라 정답 기준으로 쓰지 않았다.

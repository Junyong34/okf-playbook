import json, os, re, sys
R = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'recipes.json')))
def has(r, *ws): return any(w in r['ingredients'] for w in ws)
def title(r, pat): return re.search(pat, r['title']) is not None
JEON = r'전$|전\)|전,|전&|전과|전 |부침'
PORRIDGE = r'죽$|죽\)|죽 |죽과|죽&'
Q = [
 dict(id='baby-egg-side-dishes', text='아기가 먹을 수 있는 계란반찬 레시피 2개 추천해줘', types=['paraphrase'], split='tune', count=2,
      claim='계란(달걀)이 재료에 들어간 반찬 레시피 2개를 추천한다.', f=lambda r: r['kind']=='반찬' and has(r,'계란','달걀'),
      note='"아기가 먹을 수 있는"은 데이터에 없는 조건이라 정답 조건에서 뺐다. 계란이 든 반찬 중 아기·영유아용이라고 적힌 레시피는 없다. 답변은 이 점을 밝혀야 한다.'),
 dict(id='tofu-soup', text='두부 넣고 끓이는 국이나 찌개 하나 알려줘', types=['exact'], split='tune', claim='두부가 재료에 들어간 국&찌개 레시피를 하나 알려 준다.', f=lambda r: r['kind']=='국&찌개' and has(r,'두부')),
 dict(id='potato-onion-fridge', text='냉장고에 감자랑 양파밖에 없는데 뭐 해 먹을 수 있을까요? 두 가지만요', types=['paraphrase','ending-trap'], split='tune', count=2,
      claim='감자와 양파가 모두 재료에 들어간 레시피 2개를 알려 준다.', f=lambda r: has(r,'감자') and has(r,'양파'),
      note='"밖에 없는데"는 다른 재료가 없다는 뜻이지만 레시피마다 양념·부재료가 있어 감자와 양파가 모두 든 레시피를 정답으로 했다.'),
 dict(id='chicken-breast-diet', text='다이어트 중인데 닭가슴살 요리 3개만 알려줘', types=['exact'], split='tune', count=3,
      claim='닭가슴살이 재료에 들어간 레시피 3개를 알려 준다.', f=lambda r: has(r,'닭가슴살','닭 가슴살'), note='"다이어트"는 데이터에 없는 조건이라 정답 조건에서 뺐다.'),
 dict(id='baked-sweet-potato-dessert', text='오븐에 구워 먹는 고구마 디저트 있어?', types=['paraphrase'], split='tune',
      claim='요리종류 후식, 조리방법 굽기이고 고구마가 들어간 레시피를 알려 준다.', f=lambda r: r['kind']=='후식' and r['method']=='굽기' and has(r,'고구마'),
      note='디저트↔후식, 오븐에 구워↔조리방법 굽기. 오븐 사용 여부는 따로 보지 않았다.'),
 dict(id='steamed-shrimp', text='새우로 찜 요리 하고 싶은데 레시피 있어요?', types=['paraphrase','ending-trap'], split='holdout',
      claim='조리방법 찌기이고 새우가 들어간 레시피를 알려 준다.', f=lambda r: r['method']=='찌기' and has(r,'새우')),
 dict(id='rainy-day-jeon', text='비 오는 날 부침개 해 먹고 싶어요. 전 레시피 하나만 알려줘', types=['paraphrase'], split='tune',
      claim='이름에 전이나 부침이 들어간 레시피를 하나 알려 준다.', f=lambda r: title(r, JEON), note='"비 오는 날"은 데이터에 없는 조건이라 뺐다. 이름 끝이나 묶음 이름에 "전"이 붙은 레시피를 정답으로 했다.'),
 dict(id='kids-dessert', text='아이 간식으로 줄 만한 디저트 2개 추천해 주세요', types=['paraphrase'], split='holdout', count=2,
      claim='요리종류 후식인 레시피 2개를 추천한다.', f=lambda r: r['kind']=='후식', note='"아이 간식"은 데이터에 없는 조건이라 뺐다(본문에 아이를 언급한 후식도 있지만 조건으로 쓰지 않았다).'),
 dict(id='non-spicy-kimchi', text='매운 걸 못 먹는데 고춧가루 안 들어간 김치 있나요?', types=['paraphrase','ending-trap'], split='tune',
      claim='이름에 김치가 들어가고 재료에 고추·고춧가루가 없는 레시피를 알려 준다.', f=lambda r: r['kind']=='반찬' and title(r,'김치') and not has(r,'김치','고추','고춧','청양','페퍼','칠리'),
      note='부정 조건(고춧가루 없음)이다. 요리종류 반찬이고 이름에 김치가 들어간 레시피 중 재료에 고추·고춧가루·청양·칠리가 없고 김치를 재료로 쓰지 않는(김치를 담그는) 레시피를 정답으로 했다.'),
 dict(id='mushroom-one-dish', text='밥 대신 한 끼로 먹을 버섯 요리 두 개 알려줘', types=['paraphrase'], split='tune', count=2,
      claim='요리종류 일품이고 버섯이 들어간 레시피 2개를 알려 준다.', f=lambda r: r['kind']=='일품' and has(r,'버섯'), note='"한 끼"를 요리종류 일품으로 읽었다.'),
 dict(id='seaweed-soup', text='미역국 끓이는 법 알려줘', types=['exact'], split='tune', claim='이름에 미역국이 들어간 레시피의 만드는 법을 알려 준다.', f=lambda r: title(r,'미역국')),
 dict(id='kimchi-stew', text='김치찌개 레시피 있어요?', types=['exact','ending-trap'], split='holdout', claim='이름에 김치찌개가 들어간 레시피를 알려 준다.', f=lambda r: title(r,'김치찌개')),
 dict(id='doenjang-soup', text='된장 풀어서 끓이는 국 추천해줘', types=['exact'], split='tune', claim='된장이 재료에 들어간 국&찌개 레시피를 추천한다.', f=lambda r: r['kind']=='국&찌개' and has(r,'된장')),
 dict(id='low-kcal-rice', text='열량 300 이하인 밥 요리 하나 알려줘', types=['exact'], split='tune', claim='요리종류 밥이고 열량이 300 이하인 레시피를 알려 준다.', f=lambda r: r['kind']=='밥' and r['kcal']<=300,
      note='수치 비교 조건이다. 영양성분 표의 열량(단위는 원본에 없음)으로 골랐다. 키워드 검색은 수치를 비교하지 못한다.'),
 dict(id='high-protein-side', text='단백질이 20 넘는 반찬 2개 알려줘', types=['exact'], split='holdout', count=2, claim='요리종류 반찬이고 단백질이 20을 넘는 레시피 2개를 알려 준다.', f=lambda r: r['kind']=='반찬' and r['protein']>20,
      note='수치 비교 조건이다. 영양성분 표의 단백질로 골랐다.'),
 dict(id='low-sodium-soup', text='나트륨 100 이하인 국 있어?', types=['exact'], split='tune', claim='요리종류 국&찌개이고 나트륨이 100 이하인 레시피를 알려 준다.', f=lambda r: r['kind']=='국&찌개' and r['sodium']<=100,
      note='수치 비교 조건이다. 영양성분 표의 나트륨으로 골랐다.'),
 dict(id='fried-rice', text='볶음밥 종류 뭐 있어? 두 개만', types=['exact'], split='tune', count=2, claim='이름에 볶음밥이 들어간 레시피 2개를 알려 준다.', f=lambda r: title(r,'볶음밥')),
 dict(id='salmon', text='연어로 할 수 있는 요리 추천해줘', types=['exact'], split='tune', claim='연어가 재료에 들어간 레시피를 추천한다.', f=lambda r: has(r,'연어')),
 dict(id='broccoli-side', text='브로콜리로 만드는 반찬 있어요?', types=['paraphrase','ending-trap'], split='tune', claim='브로콜리(원본 표기 브로컬리 포함)가 재료에 들어간 반찬 레시피를 알려 준다.', f=lambda r: r['kind']=='반찬' and has(r,'브로콜리','브로컬리'),
      note='원본은 브로콜리와 브로컬리를 섞어 쓴다.'),
 dict(id='jjukkumi', text='쭈꾸미 들어간 요리 알려줘', types=['paraphrase'], split='holdout', claim='주꾸미(쭈꾸미)가 재료에 들어간 레시피를 알려 준다.', f=lambda r: has(r,'주꾸미','쭈꾸미'), note='표준어는 주꾸미다.'),
 dict(id='beef-for-guests', text='손님 초대할 때 낼 만한 소고기 일품요리 2개 추천해줘', types=['exact'], split='tune', count=2, claim='요리종류 일품이고 소고기(쇠고기)가 들어간 레시피 2개를 추천한다.', f=lambda r: r['kind']=='일품' and has(r,'소고기','쇠고기','한우','우둔'),
      note='"손님 초대"는 데이터에 없는 조건이라 뺐다. 재료에 소고기·쇠고기·한우·우둔이 적힌 레시피로 골랐다. 부위명(등심·안심)만 적힌 레시피는 돼지고기와 구별되지 않아 뺐다.'),
 dict(id='cold-soup', text='여름에 시원하게 먹을 냉국 있어?', types=['exact'], split='holdout', claim='이름에 냉국이 들어간 레시피를 알려 준다.', f=lambda r: title(r,'냉국'), note='"여름에"는 데이터에 없는 조건이라 뺐다.'),
 dict(id='porridge', text='속이 안 좋은데 죽 종류 두 개만 추천해줘', types=['paraphrase'], split='tune', count=2, claim='이름이 죽으로 끝나거나 죽이 단어로 들어간 레시피 2개를 추천한다.', f=lambda r: title(r, PORRIDGE), note='"속이 안 좋은데"는 데이터에 없는 조건이라 뺐다.'),
 dict(id='yogurt-dessert', text='요구르트 들어간 디저트 하나 알려줘', types=['paraphrase'], split='tune', claim='요리종류 후식이고 요구르트(요거트)가 들어간 레시피를 알려 준다.', f=lambda r: r['kind']=='후식' and has(r,'요구르트','요거트')),
 dict(id='baby-food', text='아기 이유식 만드는 법 있어요?', types=['exact','ending-trap'], split='tune', claim='이름에 이유식이 들어간 레시피의 만드는 법을 알려 준다.', f=lambda r: title(r,'이유식')),
 dict(id='kids-side-dishes', text='어린이용으로 나온 반찬 레시피 있나요?', types=['exact','ending-trap'], split='holdout', claim='이름에 어린이·영유아가 들어간 반찬 레시피를 알려 준다.', f=lambda r: r['kind']=='반찬' and title(r,'어린이|영유아|유아')),
 dict(id='tteokbokki', text='떡볶이 레시피 2개 알려줘', types=['exact'], split='tune', count=2, claim='이름에 떡볶이가 들어간 레시피 2개를 알려 준다.', f=lambda r: title(r,'떡볶이')),
 dict(id='shrimp-pasta', text='새우 들어간 파스타 있어?', types=['exact'], split='holdout', claim='이름에 파스타가 들어가고 새우가 재료에 있는 레시피를 알려 준다.', f=lambda r: title(r,'파스타') and has(r,'새우')),
 dict(id='tofu-side-and-soup', text='두부로 반찬 하나, 국 하나 만들고 싶어요. 하나씩 추천해줘', types=['multi'], split='tune',
      claims=[('두부가 들어간 반찬 레시피를 하나 추천한다.', lambda r: r['kind']=='반찬' and has(r,'두부')), ('두부가 들어간 국&찌개 레시피를 하나 추천한다.', lambda r: r['kind']=='국&찌개' and has(r,'두부'))]),
 dict(id='pork-rice-and-soup', text='돼지고기 들어간 밥 요리랑 국 하나씩 알려줘', types=['multi'], split='holdout',
      claims=[('돼지고기가 들어간 요리종류 밥 레시피를 알려 준다.', lambda r: r['kind']=='밥' and has(r,'돼지고기','돈육','삼겹','목살')), ('돼지고기가 들어간 국&찌개 레시피를 알려 준다.', lambda r: r['kind']=='국&찌개' and has(r,'돼지고기','돈육','삼겹','목살'))]),
 dict(id='pumpkin-dessert-and-side', text='단호박으로 디저트 하나, 반찬 하나 알려줘', types=['multi','paraphrase'], split='tune',
      claims=[('단호박이 들어간 후식 레시피를 알려 준다.', lambda r: r['kind']=='후식' and has(r,'단호박')), ('단호박이 들어간 반찬 레시피를 알려 준다.', lambda r: r['kind']=='반찬' and has(r,'단호박'))]),
 dict(id='mala-xiangguo', text='마라샹궈 레시피 알려줘', types=['no-answer'], split='tune', note='본문 전체에서 마라샹궈·샹궈 없음.'),
 dict(id='hotpot', text='집에서 훠궈 해 먹고 싶은데 레시피 있어요?', types=['no-answer'], split='tune', note='본문 전체에서 훠궈 없음.'),
 dict(id='pad-thai', text='팟타이 만드는 법 알려줘', types=['paraphrase'], split='holdout', claim='실곤약으로 만든 팟타이 계열 레시피(원본 이름 실곤약팟타야)의 만드는 법을 알려 준다.', f=lambda r: r['title']=='실곤약팟타야',
      note='원본 표기가 팟타야라서 팟타이와 bigram이 한 개(팟타)만 겹친다. 쌀국수 대신 실곤약을 쓴 변형이라는 점을 답변이 밝혀야 한다.'),
 dict(id='tanghulu', text='탕후루 만드는 법 알려줘', types=['no-answer'], split='holdout', note='본문 전체에서 탕후루 없음.'),
 dict(id='jjajang', text='짜장면 레시피 있나요?', types=['no-answer'], split='tune', note='본문 전체에서 짜장 없음.'),
 dict(id='lobster', text='랍스터 요리 하나 추천해줘', types=['no-answer'], split='holdout', note='본문 전체에서 랍스터·바닷가재 없음.'),
 dict(id='ten-minute-meals', text='10분 안에 만들 수 있는 요리 추천해줘', types=['no-answer'], split='tune', note='조리 시간 필드가 없다. 데이터에 없는 조건을 빼면 남는 요청이 없어 답 없음으로 했다.'),
]
def paths(f): return sorted({r['path'] for r in R if f(r)}, key=lambda p:(p.split('/')[1], int(re.search(r'rcp-(\d+)', p).group(1))))
mode = sys.argv[1] if len(sys.argv) > 1 else 'counts'
def q(s): return '"' + s.replace('\\', '\\\\').replace('"', '\\"') + '"'
lines = []
for d in Q:
    claims = d.get('claims') or ([(d['claim'], d['f'])] if 'f' in d else [])
    built = [(c, paths(f)) for c, f in claims]
    if mode == 'counts':
        print(d['id'], d['split'], [len(p) for _, p in built], d.get('count', 1)); continue
    lines += [f"  - id: {d['id']}", f"    text: {q(d['text'])}", f"    types: [{', '.join(d['types'])}]", f"    split: {d['split']}", "    review: draft"]
    if d.get('note'): lines.append(f"    note: {q(d['note'])}")
    if not built: lines.append("    claims: []")
    else:
        lines.append("    claims:")
        for c, p in built:
            lines.append(f"      - claim: {q(c)}")
            if d.get('count', 1) > 1: lines.append(f"        count: {d['count']}")
            lines.append(f"        paths: [{', '.join(p)}]")
    lines.append("")
if mode == 'yaml': print('\n'.join(lines))

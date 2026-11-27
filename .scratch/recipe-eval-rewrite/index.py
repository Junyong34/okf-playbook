import os, re, json, glob, sys
root = sys.argv[1]
out = []
for f in sorted(glob.glob(os.path.join(root, 'recipes/*/rcp-*.md'))):
    t = open(f, encoding='utf-8').read()
    title = re.search(r'^title: "(.*)"$', t, re.M).group(1)
    d = re.search(r'^description: "(.*)"$', t, re.M).group(1)
    m = re.match(r'요리종류 (.+?), 조리방법 (.+?)인 .* 레시피\.(?: 주재료: (.*)\.)?$', d)
    kind, method, mains = m.group(1), m.group(2), [x.strip() for x in (m.group(3) or '').split(',') if x.strip()]
    ing = re.search(r'# 재료\n\n(.*?)\n\n# ', t, re.S)
    nut = re.search(r'\| 열량 \| 탄수화물 \| 단백질 \| 지방 \| 나트륨 \|\n\| --- .*\n\| (.*) \|', t)
    nv = [x.strip() for x in nut.group(1).split('|')] if nut else []
    def num(x):
        try: return float(x)
        except: return None
    tip = re.search(r'# 저감 조리법 팁\n\n(.*?)(\[\^|\n\n|$)', t, re.S)
    out.append(dict(path=os.path.relpath(f, root), title=title, kind=kind, method=method, mains=mains,
        ingredients=(ing.group(1) if ing else ''), kcal=num(nv[0]) if nv else None, carb=num(nv[1]) if nv else None,
        protein=num(nv[2]) if nv else None, fat=num(nv[3]) if nv else None, sodium=num(nv[4]) if nv else None,
        tip=(tip.group(1).strip() if tip else ''), body=t.split('---',2)[2]))
json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'recipes.json'),'w'), ensure_ascii=False)
print(len(out))
from collections import Counter
print(Counter(r['kind'] for r in out)); print(Counter(r['method'] for r in out))
print(Counter(m for r in out for m in r['mains']).most_common(60))
print(sum(r['kcal'] is None for r in out), 'no kcal')

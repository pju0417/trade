"""v2 카드 쓰임 진단(기준 없음, 관찰만): V1 설정(생각하는 학생 3명, 묶음 A·B, 시드 0~99, AI 보통)에서 무엇을 사고 무엇이 남는지 센다."""
import sys, statistics as st
import os; sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'py'))
import trade2 as T
from collections import Counter, defaultdict
A,B=['Tropia','Mechania','Mineria'],['Grainia','Oilia','Technia']
ids={c['id']:c for c in T._make_industry_deck()}
for i,p in enumerate(T.POLICIES):
    for k in range(T.POLICY_COPIES): ids[f'P{i}-{k}']=dict(p,kind='policy',tier=0)
buy=Counter(); buyS=Counter(); pol=Counter(); tiles=Counter(); res=0; aid=0; bankb=0; n=0
pts=defaultdict(list); firstT3=[]; overflow=0; endcoins=[]; tilept=[]; cardpt=[]
tierS=Counter()
for grp in (A,B):
  for s in range(100):
    g=T.play_game(s,{x:T.Brain(smart=True) for x in grp}); n+=1
    for e in g.log:
      if e['type']=='buy':
        c=ids[e['card']]; who=e['who']; stu=who in grp
        key=('S' if stu else 'AI', c['kind'], c['tier'])
        buy[key]+=1
        if c['kind']=='policy': pol[('S' if stu else 'AI',c['key'])]+=1
        elif stu: tierS[(c['tier'],e['round'])]+=1
      elif e['type']=='reserve': res+= e['who'] in grp
      elif e['type']=='aid': aid+= e['who'] in grp
      elif e['type']=='bank_buy': bankb+= e['who'] in grp
      elif e['type']=='tile':
        for w in e['who']: tiles[('S' if w in grp else 'AI', e['tile'])]+=1
    for x in grp:
      c=g.n[x]; endcoins.append(c.coins); tilept.append(len(c.tiles)*T.TILE_POINTS); cardpt.append(c.points()-len(c.tiles)*T.TILE_POINTS)
print('games',n,'student-nations',n*3)
for k in sorted(buy): print(k, round(buy[k]/n,2),'per game')
print('policies', {k:round(v/n,2) for k,v in sorted(pol.items())})
print('tiles', {k:round(v/n,2) for k,v in sorted(tiles.items())})
print('per student: reserve',round(res/n/3,2),'aid',round(aid/n/3,2),'bank buys',round(bankb/n/3,2))
print('student end coins',st.mean(endcoins),'card pts',st.mean(cardpt),'tile pts',st.mean(tilept))
print('student pts>=12 share', sum(1 for a,b in zip(cardpt,tilept) if a+b>=12)/len(cardpt))
print('pts dist', Counter(min(a+b,20) for a,b in zip(cardpt,tilept)).most_common())
for t in (1,2,3): print('tier',t,'by round',[tierS[(t,r)] for r in range(1,9)])

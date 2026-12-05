"""규칙 v2 초안(docs/RULES_v2_draft.md) 시뮬레이션. 기준은 초안 7절에 실행 전에 적어 둔 V1~V5 그대로다.
실행: PYTHONDONTWRITEBYTECODE=1 python3 v2_check.py [판 수=100]  → docs/v2_check.md 에 쓸 표를 출력하고 v2_check.json 저장

V1 생각하는 학생 3명: 6개 나라 모두 평균 80점 이상 (학생 묶음 A=트로피아·메카니아·미네리아, B=그레니아·오일리아·테크니아)
V2 교환 안 하는 학생 3명(E10부터 은행 없음): 평균 60점 미만
V3 V1에서 나라별 평균 차이 15점 이하
V4 AI만 있는 판(AI 보통): AI 나라 평균 카드 3장 이상 (사용자 2026-12-04: 4장 → 3장, AI는 교환 상대 역할이면 됨)
관찰(기준 없음): AI 강함으로 V1·V4를 다시 돌려 학생과의 차이를 본다
V5 생각하는 학생 6명: 평균 70점 이상
"""
import json
import os
import statistics as st
import sys
from collections import Counter, defaultdict

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'py'))
import trade2 as T  # noqa: E402

N = int(sys.argv[1]) if len(sys.argv) > 1 else 100
SEEDS = range(N)
A, B = ['Tropia', 'Mechania', 'Mineria'], ['Grainia', 'Oilia', 'Technia']


def run(students, make, ai='normal'):
    per = defaultdict(list)
    extra = defaultdict(lambda: defaultdict(list))
    for s in SEEDS:
        g = T.play_game(s, {n: make() for n in students}, ai=ai)
        for n in g.n:
            sc = g.score(n)
            per[n].append(sc['total'])
            for k in ('dev', 'life', 'trade', 'cards', 'partners', 'used_by_others'):
                extra[n][k].append(sc[k])
        extra['_game']['trades'].append(sum(1 for e in g.log if e['type'] == 'trade'))
        extra['_game']['bank'].append(sum(1 for e in g.log if e['type'] == 'bank_buy'))
    return per, extra


def mean(x):
    return round(st.mean(x), 1)


out, rows = {}, []
smart = lambda: T.Brain(smart=True)
solo = lambda: T.Brain(smart=True, trade=False)

v1 = {}
for tag, grp in (('A', A), ('B', B)):
    per, ex = run(grp, smart)
    for n in grp:
        v1[n] = mean(per[n])
        rows.append(('V1 생각하는 학생', tag, n, mean(per[n]), mean(ex[n]['dev']), mean(ex[n]['life']), mean(ex[n]['trade']),
                     mean(ex[n]['cards']), mean(ex[n]['partners'])))
    out[f'V1_{tag}_trades_per_game'] = mean(ex['_game']['trades'])
v2 = {}
for tag, grp in (('A', A), ('B', B)):
    per, ex = run(grp, solo)
    for n in grp:
        v2[n] = mean(per[n])
        rows.append(('V2 교환 안 함', tag, n, mean(per[n]), mean(ex[n]['dev']), mean(ex[n]['life']), mean(ex[n]['trade']),
                     mean(ex[n]['cards']), mean(ex[n]['partners'])))
per, ex = run([], smart)
v4 = {n: mean(ex[n]['cards']) for n in per}
for n in per:
    rows.append(('V4 AI만', '-', n, mean(per[n]), mean(ex[n]['dev']), mean(ex[n]['life']), mean(ex[n]['trade']),
                 mean(ex[n]['cards']), mean(ex[n]['partners'])))
out['V4_trades_per_game'] = mean(ex['_game']['trades'])
# 관찰: AI 강함
for tag, grp in (('A', A), ('B', B)):
    per, ex = run(grp, smart, ai='strong')
    for n in grp:
        rows.append(('관찰 AI 강함 + 학생 3명', tag, n, mean(per[n]), mean(ex[n]['dev']), mean(ex[n]['life']), mean(ex[n]['trade']),
                     mean(ex[n]['cards']), mean(ex[n]['partners'])))
    out[f'strong_{tag}_ai_mean'] = mean([x for k in per if k not in grp for x in per[k]])
    out[f'strong_{tag}_student_mean'] = mean([x for k in grp for x in per[k]])
per, ex = run([], smart, ai='strong')
out['strong_V4_cards'] = {n: mean(ex[n]['cards']) for n in per}
per, ex = run(A + B, smart)
v5 = {n: mean(per[n]) for n in A + B}
for n in A + B:
    rows.append(('V5 학생 6명', '-', n, mean(per[n]), mean(ex[n]['dev']), mean(ex[n]['life']), mean(ex[n]['trade']),
                 mean(ex[n]['cards']), mean(ex[n]['partners'])))

out.update({
    'games_per_setting': N, 'seeds': f'0..{N - 1}',
    'V1': v1, 'V1_pass': all(x >= 80 for x in v1.values()),
    'V2': v2, 'V2_pass': st.mean(v2.values()) < 60,
    'V3_spread': round(max(v1.values()) - min(v1.values()), 1), 'V3_pass': max(v1.values()) - min(v1.values()) <= 15,
    'V4_cards': v4, 'V4_pass': all(v4[n] >= 3 for n in v4),
    'V5': v5, 'V5_pass': st.mean(v5.values()) >= 70,
})
# 식량 진단: 라운드마다 모든 나라가 만드는 식량 vs 먹어야 하는 식량(처음 생산 기준)
food_made = sum(q for c in T.COUNTRIES.values() for r, q in c.items() if r in T.FOOD)
out['food_made_start'] = food_made
out['food_need_by_round'] = {r: T.food_need(r) * len(T.COUNTRIES) for r in range(1, T.ROUNDS + 1)}

print('| 설정 | 묶음 | 나라 | 총점 | 발전 50 | 생활 25 | 무역 25 | 산업 카드 | 교환 상대 |')
print('| --- | --- | --- | --- | --- | --- | --- | --- | --- |')
for r in rows:
    print('| ' + ' | '.join(T.NAME_KO.get(x, x) if isinstance(x, str) else str(x) for x in r) + ' |')
print(json.dumps(out, ensure_ascii=False, indent=1))
with open(os.path.join(os.path.dirname(__file__), 'v2_check.json'), 'w', encoding='utf-8') as f:
    json.dump({'summary': out, 'rows': rows}, f, ensure_ascii=False, indent=1)

"""실험 X: AI 전용 3개국(노비아·아그레아·페리아)의 원자재·농산물 생산을 절반으로 (한 요인).

동기: 학생 원자재·농산물 나라(트로피아·그레니아·오일리아·미네리아)가 내놓아도 잘 안 팔린다(사용자, 2026-11-29).
         AI 전용 나라는 점수를 매기지 않으므로, 그 나라의 밀·바나나·연료·광물 생산을 줄여 학생과 겨루는 판매자를 줄인다.
요인   : 학생이 1명 이상일 때 Novia·Agrea·Ferria의 wheat·banana·fuel·ore 생산량 q → max(1, round(q * 0.5)).
         (사건 카드는 끔. 다른 것은 그대로.)
Pre-registered (written before the first run; do not tune the factor or criteria after seeing results)
  Pairs : same seed off/on, seeds 182000-182029 (30 games each).
  Group A students Tropia, Grainia, Oilia, Mineria (human_policy H).  Group B students Tropia, Mechania, Mineria (H).
  X1 selling   Group A: summed main-good units sold to other countries rises by >= 15%, and no raw student sells fewer.
  X2 scores    no student country's mean total falls by more than 2 points (A and B).
  X3 world     AI-only countries (Novia, Agrea, Ferria): mean happiness falls by <= 5 points each (A and B);
               emergency purchases (all 9 countries, G) rise by <= 20% (A and B).
  Reported, not judged: used export G, main-good units left unsold at the end, totals.
Usage: PYTHONDONTWRITEBYTECODE=1 python3 supply_cut.py  -> prints JSON, writes results/supply_cut.json
"""
import json
import os
import statistics as st
from collections import Counter

import paths  # noqa: F401
import classroom as C
from human_policy import play

RAW = ('wheat', 'banana', 'fuel', 'ore')
ADDED = ('Novia', 'Agrea', 'Ferria')


class Cut(C.ClassroomGame):
    def base_quantity(self, c, g, lv=None):
        q = super().base_quantity(c, g, lv)
        if self.students and lv is None and c.name in ADDED and g in RAW:
            q = max(1, round(q * 0.5))
        return q


def session(seed, stu, on):
    orig = C.ClassroomGame
    C.ClassroomGame = Cut if on else orig
    try:
        return C.Session(seed, stu)
    finally:
        C.ClassroomGame = orig


def one(seed, stu, on):
    s = session(seed, stu, on)
    while s.phase != 'finished':
        for n in stu:
            play(s, n)
        s.apply({'type': 'advance'})
    g = s.g
    sold = Counter()
    for t in g.transactions:
        for l in t['legs']:
            if l['seller'] != l['buyer'] and g.units[l['ids'][0]].good == g.cs[l['seller']].main:
                sold[l['seller']] += len(l['ids'])
    left = Counter(u.owner for u in g.units.values() if u.owner in g.cs and u.good == g.cs[u.owner].main and not u.used)
    return {'total': {n: s.results[n]['total'] for n in stu}, 'export': {n: s.results[n]['export_value'] for n in stu},
            'sold': {n: sold[n] for n in stu}, 'left': {n: left[n] for n in stu},
            'happy': {n: st.mean(g.cs[n].happiness) for n in ADDED}, 'emergency': sum(getattr(g, 'emergency', {}).values())}


def group(stu, a0=182000, k=30):
    res = {}
    for on in (False, True):
        rows = [one(seed, stu, on) for seed in range(a0, a0 + k)]
        mean = lambda key, n=None: round(st.mean(r[key][n] if n else r[key] for r in rows), 2)
        res['on' if on else 'off'] = {key: {n: mean(key, n) for n in rows[0][key]} for key in ('total', 'export', 'sold', 'left', 'happy')}
        res['on' if on else 'off']['emergency'] = mean('emergency')
    return res


def main():
    A = ['Tropia', 'Grainia', 'Oilia', 'Mineria']; B = ['Tropia', 'Mechania', 'Mineria']
    out = {'A': group(A), 'B': group(B)}
    a, b = out['A'], out['B']
    crit = {
        'X1_sold_up_15pct': sum(a['on']['sold'].values()) >= 1.15 * sum(a['off']['sold'].values()),
        'X1_no_raw_student_sells_less': {n: a['on']['sold'][n] >= a['off']['sold'][n] for n in A},
        'X2_no_drop_gt_2': {f'{gname}:{n}': grp['off']['total'][n] - grp['on']['total'][n] <= 2 for gname, grp, stu in (('A', a, A), ('B', b, B)) for n in stu},
        'X3_ai_happy_drop_le_5': {f'{gname}:{n}': grp['off']['happy'][n] - grp['on']['happy'][n] <= 5 for gname, grp in (('A', a), ('B', b)) for n in ADDED},
        'X3_emergency_up_le_20pct': {gname: grp['on']['emergency'] <= 1.2 * grp['off']['emergency'] + 1e-9 for gname, grp in (('A', a), ('B', b))},
    }
    crit['all_pass'] = all(v if isinstance(v, bool) else all(v.values()) for v in crit.values())
    out['criteria'] = crit
    os.makedirs(os.path.join(os.path.dirname(__file__), 'results'), exist_ok=True)
    with open(os.path.join(os.path.dirname(__file__), 'results', 'supply_cut.json'), 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()

"""Pollution gauge, aid and the global-contribution score (RULES_v1 section 12, 2026-12-01).

Pre-registered (set before the first run; do not tune constants or criteria after seeing results)
  Calibration (done before this check, recorded in docs/globe_check.md): with 3 students who make no
  environmental effort the gauge passes 40 around round 5 and 70 around round 8 (POLLUTION_SCALE 0.6).
  Session: classroom.Session, one student country at a time (all six), seeds 197000-197019, AI elsewhere.
  Policies
    H   human_policy.play (no aid, no add-on rules)
    HI  invest only: new_rules_check.play_h2 (contracts, agreements, park then port)
    HA  aid only: H, plus from round 2 every trading phase sends spare food (free stock beyond this round's
        needs) to WFP and, until the contribution goal is reached, cash above 150 G to WWF
    HM  mixed: HI, plus spare food to WFP every trading phase, plus the renewable plant instead of the port
  Criteria
    G1 0-student equivalence still holds (test_equivalence.py, checked separately)
    G2 HM mean total >= HA and >= HI for every country (mixing beats doing one thing)
    G3 HA mean total >= H and HI mean total >= H for every country (both kinds of spending pay off)
    G4 HA mean contribution points >= 8 (the aid goal is reachable)
    G5 3 students (Tropia, Mechania, Mineria) on seeds 197100-197119: with H the gauge passes 40 by round 6 in
       >= 70 % of games, and HM-for-all ends round 9 with a lower mean gauge than H-for-all
Usage: PYTHONDONTWRITEBYTECODE=1 python3 globe_check.py  -> prints JSON, writes results/globe_check.json
"""
import json
import os
import statistics as st

import paths  # noqa: F401
import classroom as C
import human_policy as H
from new_rules_check import play_h2

CS = ['Tropia', 'Grainia', 'Oilia', 'Mechania', 'Mineria', 'Technia']
SEEDS = range(197000, 197020)
FOOD = ('wheat', 'banana')


def spare_food(s, n):
    v = s.view(n)
    for row in v['stock']:
        if row['good'] in FOOD:
            q = row['free'] - H.keep_amount(v, row['good'])
            if q > 0:
                s.apply({'type': 'donate', 'country': n, 'org': 'wfp', 'good': row['good'], 'qty': q})


def play_ha(s, n):
    H.play(s, n)
    v = s.view(n)
    if v['phase'] == 'trading' and v['round'] >= 2:
        spare_food(s, n)
        v = s.view(n)
        left = v['aid']['goal'] - v['aid']['contrib']
        give = min(int(left) + 1, v['cash'] - 150)
        if left > 0 and give > 0:
            s.apply({'type': 'donate', 'country': n, 'org': 'wwf', 'cash': give})


def play_hm(s, n):
    v = s.view(n)
    if v['phase'] == 'invest' and v['progress']['main_levelled']:
        for kind in ('park', 'green'):
            f = next(x for x in v['facilities'] if x['kind'] == kind)
            if f['ok'] and v['cash'] >= f['cost'] + 60:
                s.apply({'type': 'build', 'country': n, 'kind': kind})
                break
        s.apply({'type': 'focus', 'country': n, 'good': v['main']})
        return
    play_h2(s, n)
    if v['phase'] == 'trading' and v['round'] >= 2:
        spare_food(s, n)


POL = {'H': H.play, 'HI': play_h2, 'HA': play_ha, 'HM': play_hm}


def one(policy, n, seed):
    s = C.Session(seed, [n])
    while s.phase != 'finished':
        POL[policy](s, n)
        assert s.apply({'type': 'advance'})['ok']
    r = s.results[n]
    return {'total': r['total'], 'contrib_pts': r['parts']['contrib'], 'cash': r['final_cash'], 'gauge': s.pollution}


def main():
    res = {}
    for p in POL:
        res[p] = {}
        for n in CS:
            rows = [one(p, n, seed) for seed in SEEDS]
            res[p][n] = {k: round(st.mean(x[k] for x in rows), 1) for k in rows[0]}
    # G5: three students together
    stu = ['Tropia', 'Mechania', 'Mineria']
    g5 = {}
    for p in ('H', 'HM'):
        hit, end = 0, []
        for seed in range(197100, 197120):
            s = C.Session(seed, stu)
            while s.phase != 'finished':
                for n in stu:
                    POL[p](s, n)
                s.apply({'type': 'advance'})
            hit += any(x['round'] <= 6 and x['after'] >= 40 for x in s.pollution_log)
            end.append(s.pollution)
        g5[p] = {'pass40_by_r6': hit / 20, 'end_gauge': round(st.mean(end), 1)}
    crit = {
        'G2_mix_best': {n: res['HM'][n]['total'] >= max(res['HA'][n]['total'], res['HI'][n]['total']) for n in CS},
        'G3_both_pay': {n: res['HA'][n]['total'] >= res['H'][n]['total'] and res['HI'][n]['total'] >= res['H'][n]['total'] for n in CS},
        'G4_aid_reachable': {n: res['HA'][n]['contrib_pts'] >= 8 for n in CS},
        'G5_gauge': {'H_reaches_40_by_r6': g5['H']['pass40_by_r6'] >= .7, 'HM_lower_end': g5['HM']['end_gauge'] < g5['H']['end_gauge']},
    }
    crit['all_pass'] = all(all(v.values()) for v in crit.values())
    out = {'seeds': [SEEDS.start, SEEDS.stop - 1], 'result': res, 'three_students': g5, 'criteria': crit}
    with open(os.path.join(os.path.dirname(__file__), 'results', 'globe_check.json'), 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()

"""Scenario sweep (2026-12-01): how the current rules (RULES_v1 sections 3, 10-12) behave across class set-ups.

Descriptive run, no pass/fail criteria. Each scenario plays full 9-round games and reports, per student country,
mean total, grade counts, final cash, contribution points and the end pollution gauge.

Scenarios (seeds 198000-198019, 20 games each)
  S1 one student (Tropia), careful student H
  S2 three students (Tropia, Mechania, Mineria), all H
  S3 three students, all HM (contracts, agreements, park/green plant, food aid)
  S4 three students mixed: Tropia HM, Mechania HA (aid only), Mineria H
  S5 six students, all HM
  S6 six students, all HA
  S7 three students, all HM, event cards on
  S8 three students, all N (do nothing)
  S9 three students, captain follower at 'normal' help
Usage: PYTHONDONTWRITEBYTECODE=1 python3 scenario_sweep.py  -> prints JSON, writes results/scenario_sweep.json
"""
import json
import os
import statistics as st
from collections import Counter

import paths  # noqa: F401
import classroom as C
import human_policy as H
from globe_check import play_ha, play_hm
from advisor_follower import follow

SEEDS = range(198000, 198020)
SIX = ['Tropia', 'Grainia', 'Oilia', 'Mechania', 'Mineria', 'Technia']
THREE = ['Tropia', 'Mechania', 'Mineria']
P = {'H': H.play, 'HM': play_hm, 'HA': play_ha, 'N': lambda s, n: None, 'F': lambda s, n: follow(s, n, 'normal')}
SCEN = {
    'S1_one_H': ({'Tropia': 'H'}, False),
    'S2_three_H': ({n: 'H' for n in THREE}, False),
    'S3_three_HM': ({n: 'HM' for n in THREE}, False),
    'S4_three_mixed': ({'Tropia': 'HM', 'Mechania': 'HA', 'Mineria': 'H'}, False),
    'S5_six_HM': ({n: 'HM' for n in SIX}, False),
    'S6_six_HA': ({n: 'HA' for n in SIX}, False),
    'S7_three_HM_events': ({n: 'HM' for n in THREE}, True),
    'S8_three_N': ({n: 'N' for n in THREE}, False),
    'S9_three_captain': ({n: 'F' for n in THREE}, False),
}


def run(policies, events):
    rows = {n: [] for n in policies}
    gauge, crisis = [], 0
    for seed in SEEDS:
        s = C.Session(seed, list(policies), events=events)
        while s.phase != 'finished':
            for n, p in policies.items():
                P[p](s, n)
            assert s.apply({'type': 'advance'})['ok']
        for n in policies:
            r = s.results[n]
            rows[n].append((r['total'], r['grade'], r['final_cash'], r['parts'].get('contrib', 0)))
        gauge.append(s.pollution)
        crisis += any(x['after'] >= 70 for x in s.pollution_log)
    out = {n: {'policy': policies[n], 'total': round(st.mean(x[0] for x in v), 1), 'min': round(min(x[0] for x in v), 1),
               'grades': dict(Counter(x[1] for x in v)), 'cash': round(st.mean(x[2] for x in v)),
               'contrib_pts': round(st.mean(x[3] for x in v), 1)} for n, v in rows.items()}
    return {'countries': out, 'end_gauge': round(st.mean(gauge), 1), 'crisis_games': crisis}


def main():
    res = {k: run(*v) for k, v in SCEN.items()}
    out = {'seeds': [SEEDS.start, SEEDS.stop - 1], 'scenarios': res}
    with open(os.path.join(os.path.dirname(__file__), 'results', 'scenario_sweep.json'), 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()

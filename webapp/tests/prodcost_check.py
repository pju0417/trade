"""생산비(RULES_v1 13절 뒤 14절, 2026-12-03 ③단계) 점검: 협상만 하는 거래에서 생산비 끔/켬, 한 요인만.

Pre-registered (written before the first run; do not tune the rate or criteria after seeing results)
  세션: Session(seed, students, market=False, prod_cost=False/True), 정책은 nego_check의 HN(학생 3명)과 HN+학생끼리(학생 6명).
  P2 학생 3명(트로피아·메카니아·미네리아), 시드 160000~160029: 생산비를 켜도 HN 평균 총점이 나라마다 5점 넘게 떨어지지 않는다
  P3 돈이 바닥나지 않는다: 학생 3명 판에서 못 낸 생산비(낼 돈 − 낸 돈)가 나라마다 낼 돈의 2% 이하
  P4 생산비가 실제로 체감된다: 학생 3명 판에서 한 판 생산비가 나라마다 평균 100G 이상
  보고만: 학생 6명(HN+학생끼리, 시드 160000~160019), 최종 현금, 라운드별 생산비
Usage: PYTHONDONTWRITEBYTECODE=1 python3 prodcost_check.py -> prints JSON, writes results/prodcost_check.json
"""
import json
import os
import statistics as st

import paths  # noqa: F401
import classroom as C
from nego_check import play_hn, play_hn_peer, TRIO, ALL6


def run(policy, stu, cost, a0, k, passes=1):
    rows = {n: [] for n in stu}
    for seed in range(a0, a0 + k):
        s = C.Session(seed, stu, market=False, prod_cost=cost)
        while s.phase != 'finished':
            for _ in range(passes if s.phase == 'trading' else 1):
                for n in stu:
                    policy(s, n)
            assert s.apply({'type': 'advance'})['ok']
        for n in stu:
            log = [x for x in s.prod_log if x['country'] == n]
            rows[n].append({'total': s.results[n]['total'], 'cash': s.results[n]['final_cash'],
                            'due': sum(x['due'] for x in log), 'paid': sum(x['paid'] for x in log),
                            'cut': sum(sum(x.get('cut', {}).values()) for x in log)})
    return {n: {'mean': round(st.mean(x['total'] for x in r), 1), 'min': round(min(x['total'] for x in r), 1),
                'grades': {g: sum(C.grade(x['total']) == g for x in r) for g in 'ABCD'},
                'final_cash': round(st.mean(x['cash'] for x in r), 1), 'cost_due': round(st.mean(x['due'] for x in r), 1),
                'cost_paid': round(st.mean(x['paid'] for x in r), 1),
                'unpaid_share': round(sum(x['due'] - x['paid'] for x in r) / max(1, sum(x['due'] for x in r)), 4),
                'cut_units': round(st.mean(x['cut'] for x in r), 2)}
            for n, r in rows.items()}


def main():
    res = {'trio_off': run(play_hn, TRIO, False, 160000, 30), 'trio_on': run(play_hn, TRIO, True, 160000, 30)}
    res['six_off'] = run(play_hn_peer, ALL6, False, 160000, 20, passes=2)
    res['six_on'] = run(play_hn_peer, ALL6, True, 160000, 20, passes=2)
    off, on = res['trio_off'], res['trio_on']
    res['criteria'] = {
        'P2_drop_le_5': {n: off[n]['mean'] - on[n]['mean'] <= 5 for n in TRIO},
        'P3_unpaid_le_2pct': {n: on[n]['unpaid_share'] <= .02 for n in TRIO},
        'P4_cost_ge_100': {n: on[n]['cost_due'] >= 100 for n in TRIO},
    }
    res['criteria']['all_pass'] = all(all(v.values()) for v in res['criteria'].values())
    os.makedirs(os.path.join(os.path.dirname(__file__), 'results'), exist_ok=True)
    with open(os.path.join(os.path.dirname(__file__), 'results', 'prodcost_check.json'), 'w', encoding='utf-8') as f:
        json.dump(res, f, ensure_ascii=False, indent=1)
    print(json.dumps(res, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()

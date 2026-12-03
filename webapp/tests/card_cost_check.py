"""착한 정책 카드의 생산비 상승(RULES_v1 14절, 2026-12-03 ④단계) 점검.

Pre-registered (written before the first run; do not tune the numbers or criteria after seeing results)
  C1 계산: 재생 에너지 또는 공정 무역 1장이면 개당 생산비 = round(기준가 × 0.4 × 1.25), 2장이면 × 1.5 (트로피아, 시드 7)
  C2 공정 무역 제값: 공정 무역을 붙인 학생에게 온 AI 사기 제안은 개당 처음 값이 시세(quote)의 100% 이상(반올림),
     최고 값이 시세의 110%(반올림). 붙이지 않은 학생은 90%·100% (시드 199500~199509, 학생 트로피아·그레니아, 한쪽만 붙임)
  C3 균형(한 요인 = 카드 생산비 상승 끔/켬): 학생 3명(트로피아·메카니아·미네리아), 시드 160000~160029, 정책 HNC =
     HN + 1라운드 투자에 재생 에너지, 2라운드 투자에 공정 무역(그 뒤는 HN 투자). 평균 총점이 5점 넘게 떨어지지 않고,
     못 낸 생산비가 낼 돈의 2% 이하
  보고만: 생산비 합계, 남은 돈, 수출(제값 효과)
Usage: PYTHONDONTWRITEBYTECODE=1 python3 card_cost_check.py -> prints JSON, writes results/card_cost_check.json
"""
import json
import os
import statistics as st

import paths  # noqa: F401
import classroom as C
from nego_check import play_hn, TRIO


def to_invest(s, r):
    while not (s.g.r == r and s.phase == 'invest'):
        s.apply({'type': 'advance'})


def c1():
    out = {}
    for cards in ((), ('green',), ('fairtrade',), ('green', 'fairtrade')):
        s = C.Session(7, ['Tropia'], market=False)
        for i, k in enumerate(cards):
            to_invest(s, i + 1)
            assert s.apply({'type': 'build', 'country': 'Tropia', 'kind': k})['ok'], k
        want = {g: max(1, round(C.PRICE[g] * .4 * (1 + .25 * len(cards)))) for g in C.PRICE}
        out['+'.join(cards) or 'none'] = s.view('Tropia')['production_cost']['per_unit'] == want
    return {'ok': all(out.values()), 'cases': out}


def c2():
    bad, seen = [], 0
    for seed in range(199500, 199510):
        s = C.Session(seed, ['Tropia', 'Grainia'], market=False)
        to_invest(s, 1)
        assert s.apply({'type': 'build', 'country': 'Tropia', 'kind': 'fairtrade'})['ok']
        while s.phase != 'finished':
            if s.phase == 'trading':
                for o in s.offers.values():
                    if o.get('ai') and o['round'] == s.g.r and 'checked' not in o:
                        o['checked'] = 1; seen += 1
                        q = s.g.quote(o['get']['good'], o['get']['gen']); unit = o['cash'] / o['get']['qty']
                        fair = o['to'] == 'Tropia'
                        want_open = s.g.round_price(q * (1.0 if fair else .9)); want_max = s.g.round_price(q * 1.1) if fair else q
                        if abs(unit - max(1, want_open)) > 1e-9 or o['max_unit'] != want_max:
                            bad.append((seed, s.g.r, o['to'], o['get']['good'], unit, want_open, o['max_unit'], want_max))
            s.apply({'type': 'advance'})
    return {'ok': seen > 0 and not bad, 'offers': seen, 'mismatch': bad[:10]}


def play_hnc(s, n):
    v = s.view(n)
    if v['phase'] == 'invest' and v['round'] in (1, 2):
        kind = 'green' if v['round'] == 1 else 'fairtrade'
        if s.apply({'type': 'build', 'country': n, 'kind': kind})['ok']:
            s.apply({'type': 'focus', 'country': n, 'good': v['main']})
            return
    play_hn(s, n)


def run(on, a0=160000, k=30):
    C.Session.card_cost_on = on
    rows = {n: [] for n in TRIO}
    try:
        for seed in range(a0, a0 + k):
            s = C.Session(seed, TRIO, market=False)
            while s.phase != 'finished':
                for n in TRIO:
                    play_hnc(s, n)
                assert s.apply({'type': 'advance'})['ok']
            for n in TRIO:
                log = [x for x in s.prod_log if x['country'] == n]
                rows[n].append({'total': s.results[n]['total'], 'cash': s.results[n]['final_cash'], 'export': s.results[n]['export_value'],
                                'due': sum(x['due'] for x in log), 'paid': sum(x['paid'] for x in log),
                            'cut': sum(sum(x.get('cut', {}).values()) for x in log)})
    finally:
        C.Session.card_cost_on = True
    return {n: {'mean': round(st.mean(x['total'] for x in r), 1), 'grades': {g: sum(C.grade(x['total']) == g for x in r) for g in 'ABCD'},
                'final_cash': round(st.mean(x['cash'] for x in r), 1), 'export': round(st.mean(x['export'] for x in r), 1),
                'cost_paid': round(st.mean(x['paid'] for x in r), 1),
                'unpaid_share': round(sum(x['due'] - x['paid'] for x in r) / max(1, sum(x['due'] for x in r)), 4),
                'cut_units': round(st.mean(x['cut'] for x in r), 2)} for n, r in rows.items()}


def main():
    res = {'C1': c1(), 'C2': c2(), 'off': run(False), 'on': run(True)}
    off, on = res['off'], res['on']
    res['criteria'] = {'C1_cost_math': res['C1']['ok'], 'C2_fair_price': res['C2']['ok'],
                       'C3_drop_le_5': {n: off[n]['mean'] - on[n]['mean'] <= 5 for n in TRIO},
                       'C3_unpaid_le_2pct': {n: on[n]['unpaid_share'] <= .02 for n in TRIO}}
    c = res['criteria']
    c['all_pass'] = c['C1_cost_math'] and c['C2_fair_price'] and all(c['C3_drop_le_5'].values()) and all(c['C3_unpaid_le_2pct'].values())
    os.makedirs(os.path.join(os.path.dirname(__file__), 'results'), exist_ok=True)
    with open(os.path.join(os.path.dirname(__file__), 'results', 'card_cost_check.json'), 'w', encoding='utf-8') as f:
        json.dump(res, f, ensure_ascii=False, indent=1, default=str)
    print(json.dumps(res, ensure_ascii=False, indent=1, default=str))


if __name__ == '__main__':
    main()

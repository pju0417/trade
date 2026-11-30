"""Student add-on rules (RULES_v1 section 11, 2026-11-30): contracts, tariffs/agreements, facilities, loans.

Pre-registered (set before running; do not tune after seeing results)
  Session: classroom.Session, one student country at a time (all six), seeds 190000-190019, AI elsewhere.
  Policies
    H   human_policy.play: ignores the new rules (still pays/collects the 10 % tariff).
    H2  H plus the new rules, the way a careful student would use them:
        listing  take every contract offer that free stock + this round's spare can cover; keep contract
                 goods out of the market listing
        trading  deliver to active contracts first (keeping this round's settlement needs)
        always   propose an agreement to every AI buyer of our contracts once trust >= 20
        invest   main industry first (as H); later rounds build park, then port, when cash >= cost + 60
        loan     none (loans are judged separately in H2L)
    H2L H2 plus a 100 G loan in round 1 (repaid in round 4).
  Criteria
    K1 0-student equivalence (test_equivalence.py) still holds          (checked separately)
    K2 H mean total drops by at most 5 points for every country vs. the rules without add-ons
    K3 H2 mean total >= H mean total and H2 final cash > H final cash for every country
    K4 H2 contract failure rate < 20 %
Usage: PYTHONDONTWRITEBYTECODE=1 python3 new_rules_check.py  -> prints JSON, writes results/new_rules_check.json
"""
import json
import os
import statistics as st

import paths  # noqa: F401
import classroom as C
import human_policy as H

CS = ['Tropia', 'Grainia', 'Oilia', 'Mechania', 'Mineria', 'Technia']
SEEDS = range(190000, 190020)


def contract_left(v, good):
    return sum(k['qty'] - k['delivered'] for k in v['contracts'] if k['status'] == 'active' and k['good'] == good)


def play_h2(s, n, loan=False):
    v = s.view(n)
    if loan and v['round'] == 1 and v['phase'] == 'listing' and v['loan']['ok']:
        s.apply({'type': 'loan', 'country': n, 'amount': 100})
    for k in v['contracts']:   # agreements with contract buyers
        if k['buyer'] not in v['ftas'] and len(v['ftas']) < v['fta_limit'] and v['trust'].get(k['buyer'], 0) >= v['fta_ai_trust']:
            s.apply({'type': 'fta_propose', 'country': n, 'to': k['buyer']})
            v = s.view(n)
    if v['phase'] == 'listing':
        for k in v['contracts']:
            if k['status'] != 'offer':
                continue
            free = sum(r['free'] for r in v['stock'] if r['good'] == k['good'])
            spare = free - H.keep_amount(v, k['good']) - contract_left(v, k['good'])
            if spare >= k['qty'] // 2:   # deliver half now, the rest from next round's output
                s.apply({'type': 'contract_take', 'country': n, 'id': k['id']})
                v = s.view(n)
        for row in v['stock']:
            extra = row['free'] - H.keep_amount(v, row['good']) - contract_left(v, row['good'])
            if extra <= 0:
                continue
            ref = v['quotes'][row['good']][row['gen']]
            others = [o['price'] for o in v['market'] if o['good'] == row['good'] and o['gen'] == row['gen'] and o['seller'] != n]
            price = max(1, min(int(ref * .9), (min(others) - 1) if others else ref))
            s.apply({'type': 'list', 'country': n, 'good': row['good'], 'gen': row['gen'], 'qty': extra, 'price': price})
        return
    if v['phase'] == 'trading':
        for k in v['contracts']:
            if k['status'] != 'active':
                continue
            v = s.view(n)
            free = sum(r['free'] for r in v['stock'] if r['good'] == k['good'])
            q = min(k['qty'] - k['delivered'], free - H.keep_amount(v, k['good']))
            if q > 0:
                s.apply({'type': 'contract_deliver', 'country': n, 'id': k['id'], 'qty': q})
        H.play(s, n)   # buy shortages as H does (listing was handled above)
        return
    if v['phase'] == 'invest':
        if not v['progress']['main_levelled']:
            H.play(s, n)
            return
        for kind in ('park', 'port'):
            f = next(x for x in v['facilities'] if x['kind'] == kind)
            if f['ok'] and v['cash'] >= f['cost'] + 60:
                s.apply({'type': 'build', 'country': n, 'kind': kind})
                break
        s.apply({'type': 'focus', 'country': n, 'good': v['main']})


def run(policy):
    out = {n: [] for n in CS}
    for n in CS:
        for seed in SEEDS:
            s = C.Session(seed, [n])
            while s.phase != 'finished':
                policy(s, n)
                assert s.apply({'type': 'advance'})['ok']
            r = s.results[n]
            out[n].append({'total': r['total'], 'cash': r['final_cash'], 'done': r['contracts_done'],
                           'failed': r['contracts_failed'], 'tpaid': r['tariff_paid'], 'tgot': r['tariff_collected'],
                           'debt': r['debt'], 'living': r['parts']['living']})
    return out


def summary(rows):
    m = lambda k: round(st.mean(x[k] for x in rows), 1)
    return {'total': m('total'), 'cash': m('cash'), 'living': m('living'), 'contracts_done': m('done'),
            'contracts_failed': m('failed'), 'tariff_paid': m('tpaid'), 'tariff_collected': m('tgot'), 'debt': m('debt')}


def main():
    # baseline: the same H without the add-on rules (tariff off, no contracts generated)
    saved = (C.TARIFF, C.PORT_TARIFF, C.CONTRACT_ROUNDS)
    C.TARIFF = C.PORT_TARIFF = 0; C.CONTRACT_ROUNDS = 0
    base = {n: summary(r) for n, r in run(H.play).items()}
    C.TARIFF, C.PORT_TARIFF, C.CONTRACT_ROUNDS = saved
    res = {'H_without_addons': base,
           'H': {n: summary(r) for n, r in run(H.play).items()},
           'H2': {n: summary(r) for n, r in run(play_h2).items()},
           'H2L': {n: summary(r) for n, r in run(lambda s, n: play_h2(s, n, loan=True)).items()}}
    taken = {n: res['H2'][n]['contracts_done'] + res['H2'][n]['contracts_failed'] for n in CS}
    crit = {
        'K2_H_drop_le_5': {n: base[n]['total'] - res['H'][n]['total'] <= 5 for n in CS},
        'K3_H2_ge_H': {n: res['H2'][n]['total'] >= res['H'][n]['total'] and res['H2'][n]['cash'] > res['H'][n]['cash'] for n in CS},
        'K4_fail_lt_20pct': {n: (res['H2'][n]['contracts_failed'] / taken[n] if taken[n] else 0) < .2 for n in CS},
    }
    crit['all_pass'] = all(all(v.values()) for v in crit.values())
    out = {'seeds': [SEEDS.start, SEEDS.stop - 1], 'games_per_policy_country': len(SEEDS), 'result': res, 'criteria': crit}
    with open(os.path.join(os.path.dirname(__file__), 'results', 'new_rules_check.json'), 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()

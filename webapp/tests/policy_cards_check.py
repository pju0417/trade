"""경영 카드 칸(정책 3 + 산업 투자 4)과 새 정책 카드 3장 점검 (RULES_v1 11절, 2026-12-03).

Pre-registered (written before the first run)
  P1 slots     학생 1명(트로피아), 시드 199000~199009: 투자 단계마다 장착을 시도하면 정책 카드는 3장, 산업 투자는 4장에서 막히고
               (그 뒤 장착은 '칸을 모두 썼어요'로 거절), 정책 카드는 1·2라운드처럼 아무 투자 라운드에나 장착된다.
  P2 farmlab   농업 연구소를 1라운드에 장착하면 2~9라운드 생산에서 우리 밀·바나나가 장착 안 한 같은 시드보다 라운드마다 정확히 1개씩 많다
               (시드 199100~199109, 학생은 다른 행동을 하지 않음).
  P3 fairtrade 공정 무역 인증을 장착한 학생이 계약을 다 보내면 받는 돈 = 수량×값 + 보너스×2 (시드 199200~199219 중 계약을 끝낸 판 전부).
  P4 aidhub    국제 협력 센터를 장착하고 돈 30G를 보내면 기여가 장착 안 한 같은 시드보다 1.5배(긴급 여부 같음) (시드 199300~199309).
  P5 학생 0명 등가성은 test_equivalence.py로 따로 본다.
Usage: PYTHONDONTWRITEBYTECODE=1 python3 policy_cards_check.py  -> prints JSON, writes results/policy_cards_check.json
"""
import json
import os
from collections import Counter

import paths  # noqa: F401
import classroom as C

N = 'Tropia'


def give(s, x):
    # 시험용 돈: 엔진 돈 장부(minted)도 같이 늘려 '돈 보존' 검사를 지킨다
    c = s.g.cs[N]; c.cash += x; c.tax += x; s.g.minted += x   # 나라 장부(tax)·세계 장부(minted) 함께


def to_invest(s, r):
    while not (s.g.r == r and s.phase == 'invest'):
        s.apply({'type': 'advance'})


def p1():
    out = []
    for seed in range(199000, 199010):
        s = C.Session(seed, [N])
        pol = inv = 0; refused = []
        kinds = list(C.FACILITIES)
        for r in range(1, 8):
            to_invest(s, r)
            give(s, 500)   # 돈 때문에 막히지 않게(칸 규칙만 본다)
            if r in (1, 2, 4):
                res = s.apply({'type': 'build', 'country': N, 'kind': kinds[pol % len(kinds)]})
                pol += res['ok']
                if not res['ok']: refused.append((r, 'build', res.get('error') or res.get('msg')))
            else:
                good = next((o['good'] for o in s.view(N)['invest_options'] if o['ok']), None)
                if good:
                    res = s.apply({'type': 'invest', 'country': N, 'good': good}); inv += res['ok']
        # 칸이 다 찬 뒤 시도: 8라운드는 투자 불가이므로 7라운드 뒤 새 세션에서 칸 꽉 채우기 점검은 아래 v로
        v = s.view(N)['policy']
        out.append({'seed': seed, 'policy': pol, 'invest': inv, 'refused': refused,
                    'slots_full': sum(1 for x in v['slots'] if x['card']), 'invest_full': sum(1 for x in v['invest_slots'] if x['card'])})
    # 4번째 정책 카드는 거절되는가
    s = C.Session(199000, [N]); fourth = None
    for r in range(1, 5):
        to_invest(s, r); give(s, 500)
        res = s.apply({'type': 'build', 'country': N, 'kind': list(C.FACILITIES)[r - 1]})
        if r == 4: fourth = res
    ok = all(x['policy'] == 3 and x['slots_full'] == 3 and x['invest'] == 4 and x['invest_full'] == 4 and not x['refused'] for x in out) \
        and fourth and not fourth['ok'] and '칸' in (fourth.get('error') or fourth.get('msg') or '')
    return {'ok': bool(ok), 'games': out[:3], 'fourth_policy': fourth}


def food_made(s):
    return Counter((u.born, u.good) for u in s.g.units.values() if u.origin == N and u.good in ('wheat', 'banana'))


def p2():
    bad = []
    for seed in range(199100, 199110):
        runs = []
        for lab in (False, True):
            s = C.Session(seed, [N]); to_invest(s, 1)
            if lab:
                assert s.apply({'type': 'build', 'country': N, 'kind': 'farmlab'})['ok']
            while s.phase != 'finished':
                s.apply({'type': 'advance'})
            runs.append(food_made(s))
        off, on = runs
        for r in range(2, 10):
            for good in ('wheat', 'banana'):
                if on[(r, good)] - off[(r, good)] != 1:
                    bad.append((seed, r, good, off[(r, good)], on[(r, good)]))
    return {'ok': not bad, 'mismatch': bad[:10]}


def p3():
    done = 0; bad = []
    for seed in range(199200, 199220):
        s = C.Session(seed, [N]); to_invest(s, 1); give(s, 200)
        assert s.apply({'type': 'build', 'country': N, 'kind': 'fairtrade'})['ok']
        while s.phase != 'finished' and done < 10**6:
            if s.phase == 'trading':
                v = s.view(N)
                for k in v.get('contracts', []):
                    if k['status'] == 'active':
                        left = k['qty'] - k['delivered']
                        free = sum(r['free'] for r in v['stock'] if r['good'] == k['good'] and r['gen'] >= k['gen'])
                        if free >= left:
                            cash0 = s.g.cs[N].cash
                            res = s.apply({'type': 'contract_deliver', 'country': N, 'id': k['id'], 'qty': left})
                            if res['ok']:
                                done += 1
                                paid = s.g.cs[N].cash - cash0
                                want = left * k['price'] + 2 * k['bonus']
                                if not (want * 0.89 <= paid <= want):   # 받은 돈에서 관세(최대 10%)가 빠질 수 있다
                                    bad.append((seed, k['id'], paid, want))
                for k in v.get('contracts', []):
                    if k['status'] == 'offer':
                        s.apply({'type': 'contract_take', 'country': N, 'id': k['id']})
            s.apply({'type': 'advance'})
    return {'ok': done > 0 and not bad, 'completed': done, 'mismatch': bad[:10]}


def p4():
    bad = []
    for seed in range(199300, 199310):
        got = []
        for hub in (False, True):
            s = C.Session(seed, [N]); to_invest(s, 1)
            if hub:
                assert s.apply({'type': 'build', 'country': N, 'kind': 'aidhub'})['ok']
            else:
                assert s.apply({'type': 'build', 'country': N, 'kind': 'park'})['ok']   # 같은 돈·칸을 쓰게
            c0 = s.contrib.get(N, 0)
            assert s.apply({'type': 'donate', 'country': N, 'org': 'msf', 'cash': 30})['ok']
            got.append(s.contrib.get(N, 0) - c0)
        if abs(got[1] - 1.5 * got[0]) > 1e-6:
            bad.append((seed, got))
    return {'ok': not bad, 'mismatch': bad}


def main():
    res = {'P1_slots': p1(), 'P2_farmlab': p2(), 'P3_fairtrade': p3(), 'P4_aidhub': p4()}
    res['all_pass'] = all(v['ok'] for v in res.values())
    os.makedirs(os.path.join(os.path.dirname(__file__), 'results'), exist_ok=True)
    with open(os.path.join(os.path.dirname(__file__), 'results', 'policy_cards_check.json'), 'w', encoding='utf-8') as f:
        json.dump(res, f, ensure_ascii=False, indent=1, default=str)
    print(json.dumps(res, ensure_ascii=False, indent=1, default=str))


if __name__ == '__main__':
    main()

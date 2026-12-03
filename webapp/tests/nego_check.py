"""협상만 하는 거래(2026-12-03 2단계, Session(..., market=False)) 점검.

Pre-registered (written before the first run; do not tune the rules or criteria after seeing results)
  비교 기준: 예전 방식(market=True)의 신중한 학생 H(human_policy.play), 같은 학생·시드.
  정책 HN(협상만 하는 신중한 학생, 화면에서 할 수 있는 것만):
    판매 등록  할 일 없음(시장에 못 내놓음)
    거래      AI가 보낸 사기 제안: 남는 물건(keep_amount를 뺀 것)이 수량만큼 있으면 전체 값을 기준 가격×수량으로 다시 부른다
              (AI가 받으면 성사, 아니면 처음 값에 판다). 의뢰 게시판의 남는 물건은 게시된 수량·값으로 팔기 제안.
              모자란 물건(H와 같은 목록)은 시세판 가장 싼 줄에 1G를 세 번 불러 흥정한 뒤 AI의 마지막 값에 산다(기준×1.5 넘으면 안 삼).
    투자      H와 같다(대표 산업 1번, 주력 그대로)
  N1 학생 0명 등가성: test_equivalence.py(따로 실행)
  N2 학생 3명(트로피아·메카니아·미네리아), 시드 160000~160029: HN 평균 총점이 H(예전 방식)보다 5점 넘게 낮은 나라가 없다
  N3 같은 판에서 HN 평균 총점이 나라마다 80 이상
  N4 안전: 협상만 하는 거래에서 무작위 행동(흥정·반대 가격·물건+돈 포함) 10판(시드 160500~160509) 내부 오류 0, verify 통과,
     기록 재생 결과가 같다
  보고만: 학생 6명 HN, 거래 수(받은 제안·판 제안·흥정해서 산 것), 아무것도 안 함(N) 점수
Usage: PYTHONDONTWRITEBYTECODE=1 python3 nego_check.py -> prints JSON, writes results/nego_check.json
"""
import json
import os
import random
import statistics as st
from collections import Counter

import paths  # noqa: F401
import classroom as C
from human_policy import play as play_h, keep_amount

TRIO = ['Tropia', 'Mechania', 'Mineria']
ALL6 = list(C.ORIGINAL)
STATS = Counter()


def surplus(v, good, gen=None):
    free = sum(r['free'] for r in v['stock'] if r['good'] == good and (gen is None or r['gen'] == gen))
    return free - keep_amount(v, good)


def play_hn(s, n):
    v = s.view(n)
    if v['phase'] in ('listing', 'invest'):
        if v['phase'] == 'invest':
            play_h(s, n)
        return
    if v['phase'] != 'trading':
        return
    # 1) AI가 보낸 사기 제안
    for o in [o for o in v['offers'] if o['status'] == 'pending' and o['to'] == n and o.get('ai')]:
        g = o['get']
        if surplus(s.view(n), g['good'], g['gen']) < g['qty']:
            continue
        STATS['ai_offers_seen'] += 1
        top = v['quotes'][g['good']][g['gen']] * g['qty']
        r = s.apply({'type': 'counter', 'country': n, 'offer': o['id'], 'cash': top})
        if r.get('ok') and r.get('accepted'):
            STATS['sold_by_counter'] += 1
        else:
            r = s.apply({'type': 'respond', 'country': n, 'offer': o['id'], 'accept': True})
            STATS['sold_at_offer'] += bool(r.get('ok') and r.get('accepted', True) is not False)
    # 2) 의뢰 게시판
    v = s.view(n)
    for q in v['requests']:
        if q['country'] == n:
            continue
        k = min(q['qty'], surplus(s.view(n), q['good']))
        if k <= 0:
            continue
        gens = sorted({r['gen'] for r in s.view(n)['stock'] if r['good'] == q['good'] and r['free'] > 0})
        if not gens:
            continue
        r = s.apply({'type': 'offer', 'country': n, 'to': q['country'], 'kind': 'sell',
                     'give': {'good': q['good'], 'gen': gens[0], 'qty': k}, 'cash': q['price'] * k})
        STATS['sold_by_request'] += bool(r.get('ok') and r.get('accepted'))
    # 3) 모자란 물건은 시세판에서 흥정해서 산다
    v = s.view(n)
    wants = [(r['good'], r['short']) for r in v['settlement']['rows'] if r['short'] > 0]
    main = next((o for o in v['invest_options'] if o['main']), None)
    if main and main['ore'] and not v['progress']['main_levelled']:
        have = sum(r['free'] for r in v['stock'] if r['good'] == 'ore')
        due = sum(r['need'] for r in v['settlement']['rows'] if r['good'] == 'ore')
        if have - due < main['ore']:
            wants.append(('ore', main['ore'] - (have - due)))
    for good, k in wants:
        for _ in range(k):
            v = s.view(n)
            cands = sorted((o for o in v['market'] if o['good'] == good and o['seller'] != n
                            and o['price'] <= 1.5 * o['reference']), key=lambda o: (o['price'], o['oid']))
            if not cands:
                break
            o = cands[0]
            last = None
            for _ in range(3):
                r = s.apply({'type': 'bid', 'country': n, 'oids': [o['oid']], 'qty': 1, 'price': 1})
                if r.get('counter_unit'):
                    last = r['counter_unit']
            r = s.apply({'type': 'bid', 'country': n, 'oids': [o['oid']], 'qty': 1, 'price': last or o['price']})
            STATS['bought_by_bid'] += bool(r.get('ok') and r.get('accepted'))


def play_hn_peer(s, n):
    """(1차 실행 뒤 추가, 보고만) HN + 학생 나라끼리: 다른 학생의 모자란 물건(peer_requests)에 기준 가격으로 팔기 제안,
    받은 학생 제안은 이번 정산에 필요하고 기준 가격×1.2 이하면 수락."""
    play_hn(s, n)
    v = s.view(n)
    if v['phase'] != 'trading':
        return
    for o in [o for o in v['offers'] if o['status'] == 'pending' and o['to'] == n and not o.get('ai')]:
        side = o['give'] if o['kind'] in ('sell', 'barter') else None
        short = {r['good']: r['short'] for r in s.view(n)['settlement']['rows']}
        if o['kind'] == 'sell' and side and short.get(side['good'], 0) > 0 and o['cash'] <= 1.2 * v['quotes'][side['good']][side['gen']] * side['qty']:
            r = s.apply({'type': 'respond', 'country': n, 'offer': o['id'], 'accept': True}); STATS['peer_bought'] += bool(r.get('ok'))
    for q in s.view(n)['peer_requests']:
        if q['country'] == n:
            continue
        k = min(q['qty'], surplus(s.view(n), q['good']))
        gens = sorted({r['gen'] for r in s.view(n)['stock'] if r['good'] == q['good'] and r['free'] > 0})
        if k > 0 and gens and not any(o['status'] == 'pending' and o['from'] == n and o['to'] == q['country'] for o in s.view(n)['offers']):
            r = s.apply({'type': 'offer', 'country': n, 'to': q['country'], 'kind': 'sell',
                         'give': {'good': q['good'], 'gen': gens[0], 'qty': k}, 'cash': q['price'] * k})
            STATS['peer_offers'] += bool(r.get('ok'))


def run_rounds(policy, stu, market, a0, k, passes=2):
    """학생끼리 제안을 주고받을 수 있게 거래 단계에서 학생마다 두 번씩 돌린다."""
    out = {n: [] for n in stu}
    for seed in range(a0, a0 + k):
        s = C.Session(seed, stu, market=market)
        while s.phase != 'finished':
            for _ in range(passes if s.phase == 'trading' else 1):
                for n in stu:
                    policy(s, n)
            assert s.apply({'type': 'advance'})['ok']
        for n in stu:
            out[n].append(s.results[n])
    return {n: {'mean': round(st.mean(x['total'] for x in rs), 1), 'min': round(min(x['total'] for x in rs), 1),
                'export': round(st.mean(x['export_value'] for x in rs), 1),
                'grades': {g: sum(C.grade(x['total']) == g for x in rs) for g in 'ABCD'}} for n, rs in out.items()}


def run(policy, stu, market, a0, k):
    out = {n: [] for n in stu}
    for seed in range(a0, a0 + k):
        s = C.Session(seed, stu, market=market)
        while s.phase != 'finished':
            for n in stu:
                policy(s, n)
            assert s.apply({'type': 'advance'})['ok']
        for n in stu:
            out[n].append(s.results[n])
    return {n: {'mean': round(st.mean(x['total'] for x in rs), 1), 'min': round(min(x['total'] for x in rs), 1),
                'export': round(st.mean(x['export_value'] for x in rs), 1),
                'grades': {g: sum(C.grade(x['total']) == g for x in rs) for g in 'ABCD'}} for n, rs in out.items()}


def random_nego_action(rng, s, n):
    v = s.view(n)
    t = rng.random()
    others = [m for m in v['countries'] if m != n]
    if v['phase'] == 'trading' and t < .25 and v['market']:
        o = rng.choice(v['market'])
        return {'type': 'bid', 'country': n, 'oids': [o['oid']], 'qty': rng.randint(1, 3), 'price': rng.randint(1, 60)}
    mine = [o for o in v['offers'] if o['status'] == 'pending' and o['to'] == n]
    if mine and t < .45:
        o = rng.choice(mine)
        if o.get('ai') and rng.random() < .5:
            return {'type': 'counter', 'country': n, 'offer': o['id'], 'cash': rng.randint(1, 200)}
        return {'type': 'respond', 'country': n, 'offer': o['id'], 'accept': rng.random() < .6}
    if t < .7 and v['stock']:
        a, b = rng.choice(v['stock']), rng.choice(C.GOODS)
        give = {'good': a['good'], 'gen': a['gen'], 'qty': rng.randint(1, 3)}
        get = {'good': b, 'gen': 1, 'qty': rng.randint(1, 3)}
        kind = rng.choice(['sell', 'buy', 'barter'])
        act = {'type': 'offer', 'country': n, 'to': rng.choice(others), 'kind': kind}
        if kind == 'sell':
            act.update(give=give, cash=rng.randint(1, 120))
        elif kind == 'buy':
            act.update(get=get, cash=rng.randint(1, 120))
        else:
            act.update(give=give, get=get)
            if rng.random() < .5:
                act.update(cash=rng.randint(1, 40), cash_from=rng.choice(['from', 'to']))
        return act
    return {'type': 'list', 'country': n, 'good': 'wheat', 'gen': 1, 'qty': 1, 'price': 5}   # 막혀야 함


def fuzz(a0=160500, k=10):
    stats = Counter()
    for seed in range(a0, a0 + k):
        rng = random.Random(seed)
        stu = rng.sample(list(C.ORIGINAL), rng.choice((1, 3, 6)))
        s = C.Session(seed, stu, market=False)
        while s.phase != 'finished':
            for _ in range(rng.randint(0, 30)):
                n = rng.choice(stu)
                r = s.apply(random_nego_action(rng, s, n))
                assert 'error' not in r, (seed, r)
                stats['actions'] += 1; stats['ok'] += r['ok']
            assert s.apply({'type': 'advance'})['ok']
            s.g.verify()
        s2 = C.Session.replay(seed, stu, s.log, market=False)
        assert json.dumps(s.results, sort_keys=True) == json.dumps(s2.results, sort_keys=True), seed
        stats['games'] += 1
    return dict(stats)


def main():
    res = {'H_market': run(play_h, TRIO, True, 160000, 30), 'HN_nego': run(play_hn, TRIO, False, 160000, 30)}
    res['trade_counts_trio'] = dict(STATS); STATS.clear()
    res['HN_six'] = run(play_hn, ALL6, False, 160000, 20)
    res['N_nego'] = run(lambda s, n: None, TRIO, False, 160000, 10)
    # 보고만(1차 실행 뒤 추가): 학생 6명이 서로 협상할 때, 같은 시드의 예전 방식 H 6명과 비교
    STATS.clear()
    res['HN_six_peer'] = run_rounds(play_hn_peer, ALL6, False, 160000, 20)
    res['trade_counts_six_peer'] = dict(STATS); STATS.clear()
    res['H_six_market'] = run(play_h, ALL6, True, 160000, 20)
    res['fuzz'] = fuzz()
    h, hn = res['H_market'], res['HN_nego']
    res['criteria'] = {
        'N2_drop_le_5': {n: h[n]['mean'] - hn[n]['mean'] <= 5 for n in TRIO},
        'N3_mean_ge_80': {n: hn[n]['mean'] >= 80 for n in TRIO},
        'N4_fuzz_safe': res['fuzz']['games'] == 10,
    }
    c = res['criteria']
    c['all_pass'] = all(c['N2_drop_le_5'].values()) and all(c['N3_mean_ge_80'].values()) and c['N4_fuzz_safe']
    os.makedirs(os.path.join(os.path.dirname(__file__), 'results'), exist_ok=True)
    with open(os.path.join(os.path.dirname(__file__), 'results', 'nego_check.json'), 'w', encoding='utf-8') as f:
        json.dump(res, f, ensure_ascii=False, indent=1)
    print(json.dumps(res, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()

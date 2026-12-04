"""학생 의뢰서(RULES_v1 13절, 2026-12-04) 확인. 실행: PYTHONDONTWRITEBYTECODE=1 python3 want_check.py
W1 협상 준비 때 올린 의뢰서에 거래가 시작되면 AI가 답한다(3곳까지, 학생이 부른 값 ≥ 답 값 ≥ 바닥값)
W2 답을 사면 돈·물건이 옮겨지고(장부 검사 통과), 다 구하면 나머지 답이 닫힌다
W3 2장까지, 같은 물건 1장, 시장 방식(market=True)에서는 거부, 라운드가 끝나면 닫힌다
W4 바닥값보다 싸게 두 번 부르면 철회, 내리면 답이 모두 닫힌다
시드 0~19, 학생 트로피아·그레니아."""
import paths  # noqa: F401
import classroom as C

fails = 0
def ok(name, cond, extra=''):
    global fails
    if not cond:
        fails += 1; print('FAIL', name, extra)

for seed in range(20):
    s = C.Session(seed, ['Tropia', 'Grainia'], market=False)
    T = lambda **a: s.apply({'country': 'Tropia', **a})
    r1 = T(type='want', good='fuel', qty=2, price=28); ok('W1 post', r1['ok'], r1)
    ok('W3 same good', not T(type='want', good='fuel', qty=1, price=28)['ok'])
    ok('W3 second', T(type='want', good='ore', qty=1, price=20)['ok'])
    ok('W3 third', not T(type='want', good='machine', qty=1, price=50)['ok'])
    ok('W3 peers see it', any(q.get('posted') and q['good'] == 'fuel' for q in s.view('Grainia')['peer_requests']))
    s.apply({'type': 'advance'})
    ans = [o for o in s.view('Tropia')['offers'] if o.get('want') == r1['want'] and o['status'] == 'pending']
    ok('W1 answers 1..3', 1 <= len(ans) <= 3, (seed, len(ans)))
    for o in ans:
        unit = o['cash'] / o['give']['qty']
        ok('W1 price <= asked', unit <= 28 or o['note'].startswith('개당'), (seed, o))
    if ans:
        o = ans[0]; cash0 = s.g.cs['Tropia'].cash; have0 = s.g.count(s.g.cs['Tropia'], 'fuel')
        r = T(type='respond', offer=o['id'], accept=True)
        ok('W2 bought', r['ok'] and r.get('accepted'), r)
        ok('W2 goods moved', s.g.count(s.g.cs['Tropia'], 'fuel') == have0 + o['give']['qty'])
        ok('W2 cash paid', s.g.cs['Tropia'].cash < cash0)
        w = s.wants[r1['want']]
        if w['got'] >= w['qty']:
            ok('W2 others closed', all(x['status'] != 'pending' for x in s.offers.values() if x.get('want') == w['id']))
    # W4 on the ore request
    ore = [o for o in s.view('Tropia')['offers'] if o.get('want') and o['give']['good'] == 'ore' and o['status'] == 'pending']
    if ore:
        o = ore[0]
        T(type='counter', offer=o['id'], cash=1); r = T(type='counter', offer=o['id'], cash=1)
        ok('W4 withdraws', s.offers[o['id']]['status'] == 'rejected', r)
    wid = [w['id'] for w in s.wants.values() if w['status'] == 'open']
    for i in wid:
        T(type='unwant', want=i)
        ok('W4 unwant closes answers', all(x['status'] != 'pending' for x in s.offers.values() if x.get('want') == i))
    ok('W3 new want after unwant', T(type='want', good='electronics', qty=1, price=80)['ok'])
    s.apply({'type': 'advance'})
    ok('W3 closed at round end', all(w['status'] != 'open' for w in s.wants.values()))
    s.g.verify()
m = C.Session(0, ['Tropia'], market=True)
ok('W3 market mode refuses', not m.apply({'country': 'Tropia', 'type': 'want', 'good': 'fuel', 'qty': 1, 'price': 30})['ok'])
print('want_check:', 'all pass (20 seeds)' if not fails else f'{fails} failures')

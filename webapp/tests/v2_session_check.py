"""v2 수업 세션 검사(trade2_session.py).
S1 학생 0명 세션 = trade2.play_game(seed) (시드 0~29, AI 보통·강함): 모든 나라 점수와 엔진 기록이 같다.
S2 무작위 학생 행동 300판(시드 0~299, 학생 3명): 규칙 밖 오류(error) 0, 기록을 다시 돌리면 같은 상태.
S3 화면 상태(view·teacher_view)가 JSON으로 바뀐다.
실행: PYTHONDONTWRITEBYTECODE=1 python3 webapp/tests/v2_session_check.py
"""
import json
from collections import Counter
import os
import random
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'py'))
import trade2 as T  # noqa: E402
from trade2_session import Session  # noqa: E402

fail = []

# S1
for ai in ('normal', 'strong'):
    for seed in range(30):
        s = Session(seed, [], ai)
        while s.phase != 'finished':
            assert s.apply({'type': 'advance'})['ok']
        g = T.play_game(seed, ai=ai)
        if [s.g.score(n) for n in g.n] != [g.score(n) for n in g.n] or s.g.log != g.log:
            fail.append(f'S1 {ai} seed {seed}')
print('S1 학생 0명 = play_game:', 'ok' if not any(f.startswith('S1') for f in fail) else 'FAIL')

# S2, S3
STUD = [['Tropia', 'Oilia', 'Technia'], ['Grainia', 'Mechania', 'Mineria']]
errors = oks = 0
for seed in range(300):
    rng = random.Random(seed)
    studs = STUD[seed % 2]
    s = Session(seed, studs)
    while s.phase != 'finished':
        for _ in range(rng.randint(3, 12)):
            n = rng.choice(studs)
            v = s.view(n)
            kind = rng.choice(['offer', 'offer', 'post', 'unpost', 'respond', 'withdraw', 'buy', 'buy', 'reserve', 'aid', 'bank_buy', 'bank_sell'])
            to = rng.choice([m for m in s.g.n if m != n])
            r1, r2 = rng.sample(T.RES, 2)
            if kind == 'post':
                a = {'type': 'post', 'need': {r1: rng.randint(1, 3)}, 'give': {r2: rng.randint(0, 3)}, 'coins': rng.randint(0, 3)}
            elif kind == 'unpost':
                a = {'type': 'unpost'}
            elif kind == 'offer':
                a = {'type': 'offer', 'to': to, 'give': {r1: rng.randint(0, 2)}, 'get': {r2: rng.randint(1, 2)}, 'coins': rng.randint(-2, 3)}
            elif kind in ('respond', 'withdraw'):
                ids = [o['id'] for o in v['offers']] or [0]
                a = {'type': kind, 'offer': rng.choice(ids), 'accept': rng.random() < .7}
            elif kind in ('buy', 'reserve'):
                cards = [c['id'] for row in v['table'].values() for c in row] + [c['id'] for c in v['policy_table'] + v['reserved']]
                ok = [c['id'] for row in v['table'].values() for c in row if c['can_buy']] + [c['id'] for c in v['policy_table'] + v['reserved'] if c['can_buy']]
                a = {'type': kind, 'card': rng.choice(ok if ok and rng.random() < .8 else cards)}
            elif kind in ('bank_buy', 'bank_sell'):
                a = {'type': kind, 'res': r1}
            else:
                a = {'type': 'aid'}
            r = s.apply({**a, 'country': n})
            oks += r['ok']
            if 'error' in r:
                errors += 1
                fail.append(f'S2 seed {seed} {a} {r["error"]}')
        s.apply({'type': 'advance'})
        if seed < 20:
            json.dumps(s.view(studs[0])); json.dumps(s.teacher_view())
    again = Session.replay(seed, studs, s.log)
    if again.results != s.results or again.g.log != s.g.log:
        fail.append(f'S2 replay seed {seed}')
print(f'S2 무작위 300판: 성공한 행동 {oks}, 오류 {errors}, 다시 돌리기', 'ok' if not any('replay' in f for f in fail) else 'FAIL')
print('S3 view JSON: ok')
# S4 금화만 주고 자원 받기(사용자 2026-12-06 버그: '한쪽만 주는 제안' 조건이 뒤바뀌어 거부됨)
s4 = Session(0, ['Tropia'])
r4 = s4.apply({'type': 'offer', 'country': 'Tropia', 'to': 'Grainia', 'give': {}, 'get': {'banana': 1}, 'coins': 3})
bad4 = [s4.apply({'type': 'offer', 'country': 'Tropia', 'to': 'Grainia', 'give': g, 'get': t, 'coins': c})['ok']
        for g, t, c in (({'banana': 1}, {}, 0), ({}, {'wheat': 1}, -2), ({}, {'wheat': 1}, 0))]
print('S4 금화만 주는 제안:', 'ok' if r4['ok'] and not any(bad4) else 'FAIL', r4.get('msg'))
if not r4['ok'] or any(bad4):
    fail.append(f'S4 coin-only {r4} {bad4}')
# S5 무역 게시판(사용자 2026-12-12): AI 답은 신뢰도 기준을 지킨다(신뢰도 0이면 학생이 주는 가치 >= 받는 가치), 신뢰도는 라운드에 한 번만 오른다
import math
import random as _r
n5, bad5, low5, trust_max = 0, [], 0, 0
for seed in range(60):
    rng = _r.Random(seed)
    s5 = Session(seed, ['Tropia', 'Mineria'])
    while s5.phase != 'finished':
        if s5.phase == 'exchange':
            for who in ('Tropia', 'Mineria'):
                v = s5.view(who)
                have = [r for r in T.RES if v['stock'][r]]
                if not have:
                    continue
                gv = rng.choice(have)
                need = rng.choice([r for r in T.RES if r != gv])
                before = Counter(s5.g.trust)
                cap = rng.randint(1, 8)
                r = s5.apply({'type': 'post', 'country': who, 'need': {need: rng.randint(1, 2)}, 'give': {gv: v['stock'][gv]}, 'coins': rng.randint(0, 2), 'cap': cap})
                for i in (s5.posts.get(who) or {}).get('answers', []):
                    o = s5.offers[i]; n5 += 1
                    tr = before[(o['from'], who)]
                    recv = T.worth(o['get']) - o['coins'] + (1 if s5.g.n[who].has('fair') and o['get'] else 0)
                    V = T.worth(o['give'])
                    need_v = max(-(-V // 2), math.ceil((0.85 if s5.g.n[who].has('pact') else 1) * V - 1e-9) - tr)
                    if T.worth(o['get']) - o['coins'] > cap:
                        bad5.append((seed, 'cap', o, cap))
                    if recv < need_v or o['coins'] > 0 or tr == 0 and not s5.g.n[who].has('pact') and recv < V:
                        bad5.append((seed, o, tr))
                    low5 += recv < T.worth(o['give'])
                if s5.posts.get(who, {}).get('answers') and rng.random() < .7:
                    s5.apply({'type': 'respond', 'country': who, 'offer': s5.posts[who]['answers'][0], 'accept': True})
        s5.apply({'type': 'advance'})
    trust_max = max(trust_max, max(s5.g.trust.values() or [0]))
    if any(q > T.TRUST_MAX for q in s5.g.trust.values()) or any(q > s5.g.r for q in s5.g.trust.values()):
        bad5.append((seed, 'trust', dict(s5.g.trust)))
print(f'S5 게시판 답 {n5}개, 기준 어김 {len(bad5)}, 학생에게 유리한 답 {low5}, 최대 신뢰도 {trust_max}')
if bad5 or not n5:
    fail.append(f'S5 board {bad5[:3]}')
if fail:
    print('\n'.join(fail[:20]))
    sys.exit(1)
print('all checks passed')

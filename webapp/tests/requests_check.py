"""의뢰 게시판(state.requests)이 AI 나라의 실제 대답과 맞는가?

Pre-registered: seeds 181000-181019, students Tropia, Oilia, Mineria, all phases of listing/trading with H policy.
  R1  every request (country, good, qty, price) offered as a direct 'sell' of gen-1 goods for qty*price
      is accepted by _ai_answer (pure check, no state change).
  R2  the same offer at qty+1 or at price+1 per unit is refused (the board shows the limit, not less).
  R3  0-student sessions are unchanged (requests is read-only; test_equivalence covers results).
Usage: PYTHONDONTWRITEBYTECODE=1 python3 requests_check.py
"""
import json

import paths  # noqa: F401
import classroom as C
from human_policy import play

STU = ['Tropia', 'Oilia', 'Mineria']


def offer(frm, req, qty, unit):
    return {'from': frm, 'to': req['country'], 'kind': 'sell', 'give': {'good': req['good'], 'gen': 1, 'qty': qty}, 'cash': unit * qty}


def main():
    n = r1 = r2 = 0; bad = []
    for seed in range(181000, 181020):
        s = C.Session(seed, STU)
        while s.phase != 'finished':
            if s.phase in ('listing', 'trading'):
                for q in s.view(STU[0])['requests']:
                    n += 1
                    ok, note = s._ai_answer(offer(STU[0], q, q['qty'], q['price']))
                    r1 += ok
                    if not ok: bad.append((seed, s.g.r, s.phase, q, note))
                    more = not s._ai_answer(offer(STU[0], q, q['qty'] + 1, q['price']))[0]
                    dear = not s._ai_answer(offer(STU[0], q, q['qty'], q['price'] + 1))[0]
                    r2 += more and dear
                    if not (more and dear): bad.append((seed, s.g.r, s.phase, q, 'limit', more, dear))
            for c in STU:
                play(s, c)
            s.apply({'type': 'advance'})
    out = {'requests': n, 'R1_accepted': r1, 'R2_limit_exact': r2, 'all_pass': n > 0 and r1 == n and r2 == n, 'mismatches': bad[:10]}
    print(json.dumps(out, ensure_ascii=False, default=str, indent=1))


if __name__ == '__main__':
    main()

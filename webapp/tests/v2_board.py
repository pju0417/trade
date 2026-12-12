"""무역 게시판 시뮬레이션(docs/v2_check.md E18, 기준은 실행 전에 적음).
실행: PYTHONDONTWRITEBYTECODE=1 python3 v2_board.py [판 수=100]  → 표 출력, v2_board.json 저장

B1 '게시판만 쓰는 학생' 평균 >= 70
B2 그 평균 <= 생각하는 학생 평균 - 5
관찰: 생각하는 학생이 게시판도 쓰면(게시판 먼저, 그다음 직접 제안)

게시판 학생: 목표 카드(생각하는 학생과 같은 고르기)에 모자란 것 + 식량을 '필요한 것'으로, 남는 것 전부를 '줄 수 있는 것'으로,
남는 금화를 금화로 올린다. 온 답(trade2.board_answers 순서)을 차례로 받는다(아직 필요하면). 직접 제안은 하지 않는다.
받은 제안에는 생각하는 학생처럼 답한다. 라운드에 trade2.BOARD_POSTS번까지 올린다.
"""
import json
import os
import statistics as st
import sys
from collections import Counter, defaultdict

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'py'))
import trade2 as T  # noqa: E402

N = int(sys.argv[1]) if len(sys.argv) > 1 else 100
A, B = ['Tropia', 'Mechania', 'Mineria'], ['Grainia', 'Oilia', 'Technia']


class Board(T.Brain):
    def __init__(self, direct=False, cap=None):
        super().__init__(smart=True)
        self.direct, self.cap = direct, cap
        self.posts = {}
        self.stat = Counter()

    def propose(self, g, c, brains, order):
        done = 0
        if self.posts.get(g.r, 0) < T.BOARD_POSTS:
            need = Counter(dict(self.wants(g, c)))
            give = self.surplus(g, c)
            for r in need:
                give.pop(r, None)
            if need and (give or self.spare_coins(g, c)):
                self.posts[g.r] = self.posts.get(g.r, 0) + 1
                self.stat['posts'] += 1
                ais = [n for n in order if n not in g.students]
                ans = T.board_answers(g, brains, c.name, need, +give, self.spare_coins(g, c), ais, self.cap)
                self.stat['answers'] += len(ans)
                for n, out, get, pay in ans:
                    still = Counter(dict(self.wants(g, c)))
                    if not any(still[r] for r in out):
                        continue
                    try:
                        g.trade(n, c.name, out, get, -pay)
                    except T.RuleError:
                        continue
                    self.stat['took'] += 1
                    self.stat['gain'] += T.worth(out) - T.worth(get) - pay
                    done += 1
                    self.choose(g, c)
        if self.direct:
            done += super().propose(g, c, brains, order)
        return done


def run(make):
    per, parts, stat = defaultdict(list), defaultdict(lambda: defaultdict(list)), Counter()
    for grp in (A, B):
        for s in range(N):
            brains = {n: make() for n in grp}
            g = T.play_game(s, brains)
            for n in grp:
                sc = g.score(n)
                per[n].append(sc['total'])
                for k in ('dev', 'life', 'trade', 'cards', 'partners'):
                    parts[n][k].append(sc[k])
                if isinstance(brains[n], Board):
                    stat.update(brains[n].stat)
            stat['trust_end'] += sum(g.trust.values())
            stat['pairs'] += len(g.trust)
    return per, parts, stat


mean = lambda x: round(st.mean(x), 1)
CAP = int(os.environ.get('BOARD_CAP', T.BOARD_CAP))   # E19: 게시판 가치 상한(0이면 상한 없음 = E18)
res, out = {}, {'games_per_group': N, 'seeds': f'0..{N - 1}', 'cap': CAP}
for tag, make in (('board', lambda: Board(cap=CAP or None)), ('smart', lambda: T.Brain(smart=True)), ('smart+board', lambda: Board(direct=True, cap=CAP or None))):
    per, parts, stat = run(make)
    res[tag] = per
    out[tag] = {T.NAME_KO[n]: mean(per[n]) for n in A + B}
    out[tag + '_mean'] = mean([x for n in per for x in per[n]])
    out[tag + '_parts'] = {k: mean([x for n in parts for x in parts[n][k]]) for k in ('dev', 'life', 'trade', 'cards', 'partners')}
    if stat['posts']:
        out[tag + '_board'] = {'posts_per_student_game': round(stat['posts'] / (6 * N), 2),
                               'answers_per_post': round(stat['answers'] / stat['posts'], 2),
                               'taken_per_student_game': round(stat['took'] / (6 * N), 2),
                               'student_gain_per_take': round(stat['gain'] / max(1, stat['took']), 2)}
    out[tag + '_trust_end_avg_pair'] = round(stat['trust_end'] / max(1, stat['pairs']), 2)

b, s = out['board_mean'], out['smart_mean']
out['B1'] = f'{b} >= 70 → ' + ('통과' if b >= 70 else '실패')
out['B2'] = f'{b} <= {s} - 5 → ' + ('통과' if b <= s - 5 else '실패')
print('| 나라 | 게시판만 | 생각하는 학생 | 생각 + 게시판 |')
print('| --- | --- | --- | --- |')
for n in A + B:
    k = T.NAME_KO[n]
    print(f"| {k} | {out['board'][k]} | {out['smart'][k]} | {out['smart+board'][k]} |")
print(json.dumps(out, ensure_ascii=False, indent=1))
with open(os.path.join(os.path.dirname(__file__), 'v2_board.json'), 'w', encoding='utf-8') as f:
    json.dump(out, f, ensure_ascii=False, indent=1)

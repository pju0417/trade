"""v2 마루 선장 추종 시뮬레이션: 선장 말(js/advisor-v2.js adviceFor2)만 따르는 학생을 흉내 낸다.
실행: PYTHONDONTWRITEBYTECODE=1 python3 v2_follower.py [판 수=100]  → 표 출력, v2_follower.json 저장

기준(실행 전에 정함, 2026-12-08, docs/v2_check.md 'E11 선장 추종'):
F1 선장 코치(교사 설정 '많이') 추종 평균 >= 무역 안 함 평균 + 15   (조언이 도움이 된다)
F2 추종 평균 <= 생각하는 학생 평균 - 5                (조언이 생각을 대신하지 않는다)
F3 추종 학생 생활 점수 평균 >= 20 (25점 만점)         (식량 경고가 제 역할을 한다)
관찰: '보통'(1라운드만 코치, 2라운드부터는 질문·경고뿐이라 경고만 따름)과 '경고만' 추종, 나라별 차이, 거절된 제안 수

추종 학생이 하는 일(조언 그대로). E20(2026-12-13)부터 선장 버튼이 게시판을 열어 아래 무역은 게시판으로 한다(_board):
- 무역: 식량이 모자라면 식량을, '가장 가까운 카드'(nearest)의 모자란 자원을 '많이 가진 나라'(holder) 한 곳에 달라고 한다.
  줄 것은 조언이 말하지 않으므로 학생이 고르는 꼴로 흉내: 카드·식량에 안 쓰는 자원 중 많은 것부터 같은 개수,
  거절되면 하나 더 얹어 한 번 더(그래도 거절이면 그만). 금화는 얹지 않는다.
- 받은 제안: '이득인지 보고 답해요' → 생각하는 학생과 같은 판단(Brain.answer, 목표만 nearest).
- 개발: 지을 수 있으면 점수가 가장 높은 카드(같으면 대표 자원), 없으면 nearest 시설을 찜. 구호는 조언이 없어 안 한다.
"""
import json
import os
import statistics as st
import sys
from collections import Counter, defaultdict

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'py'))
import trade2 as T  # noqa: E402

N = int(sys.argv[1]) if len(sys.argv) > 1 else 100
SEEDS = range(N)
A, B = ['Tropia', 'Mechania', 'Mineria'], ['Grainia', 'Oilia', 'Technia']
COACH_MANY = int(os.environ.get('COACH_MANY', 2))   # '많이'가 코치인 라운드 수(js/advisor-ui.js V2_MANY_COACH_ROUNDS). E11은 8(늘 코치)


class Follower(T.Brain):
    def __init__(self, level='coach'):
        super().__init__(smart=True)
        self.level = level             # 'coach'(많이) | 'normal'(1라운드만 코치) | 'warn'(경고만: 식량·짓기 기회)
        self.refused = 0

    def cards(self, g, c):
        tbl = [x for t in (1, 2, 3) for x in g.table[t]]
        pol = [p for p in g.policy_table if not c.has(p['key'])] if len(c.policies) < T.POLICY_MAX else []
        return list(c.reserved) + tbl + pol

    def nearest(self, g, c):
        best = None
        for x in self.cards(g, c):
            miss = g.missing(c, x)
            if g.can_pay(c, x) or not sum(miss.values()) or x.get('coins', 0) > c.coins:
                continue
            gap = sum(miss.values()) - (0.5 if x.get('prod') == T.MAIN[c.name] else 0) - x['points'] * 0.1
            if best is None or gap < best[0]:
                best = (gap, x)
        return best[1] if best else None

    def coach(self, g):
        if self.level == 'coach':
            return g.r <= COACH_MANY
        return self.level == 'normal' and g.r <= 1

    def choose(self, g, c):
        self.target = self.nearest(g, c) if self.coach(g) else None
        return self.target

    def _ask(self, g, c, brains, p, want):
        sur = self.surplus(g, c)
        for r in want:
            sur[r] = 0
        n = sum(want.values())
        for extra in (0, 1):
            give, left = Counter(), Counter(sur)
            for _ in range(n + extra):
                r = max((x for x in T.RES if left[x] > 0), key=lambda x: (left[x], x), default=None)
                if r is None:
                    break
                give[r] += 1; left[r] -= 1
            if not give:
                return False
            if brains[p].answer(g, g.n[p], c.name, give, want, 0):
                try:
                    g.trade(c.name, p, give, want, 0)
                    return True
                except T.RuleError:
                    return False
            self.refused += 1
        return False

    def _board(self, g, c, brains, order, need):
        """선장 버튼이 여는 게시판(E20): 필요한 것 = need, 줄 수 있는 것 = 카드·식량에 안 쓰는 것 전부, 상한 기본, 금화 0. 온 답을 차례로 받는다."""
        give = self.surplus(g, c)
        for r in need:
            give.pop(r, None)
        give = +give
        if not give:
            return 0
        done = 0
        ais = [n for n in order if n not in g.students]
        for n, out, get, pay in T.board_answers(g, brains, c.name, need, give, 0, ais, T.BOARD_CAP):
            try:
                g.trade(n, c.name, out, get, -pay); done += 1
            except T.RuleError:
                continue
        if not done:
            self.refused += 1
        return done

    def propose(self, g, c, brains, order):
        if getattr(self, 'posted', None) == g.r:      # 같은 라운드에 한 번만(학생이 조언 하나에 한 번 올림)
            return 0
        self.posted = g.r
        need = Counter()
        short = self.keep(g, c)['_food_short']
        if short:
            need[min(T.FOOD, key=lambda x: c.count(x))] += short
        if self.coach(g) and self.target and self.target in self.cards(g, c):
            need.update(g.missing(c, self.target))
        return self._board(g, c, brains, order, +need) if need else 0

    def buy(self, g, c):
        ok = [x for x in self.cards(g, c) if g.can_pay(c, x)]
        if ok:
            pick = max(ok, key=lambda x: (x['points'], x.get('prod') == T.MAIN[c.name], x['id']))
            g.buy(c.name, pick['id'])
            return pick
        return None   # 학생 화면에 찜하기가 없다(2026-12-10), 선장도 찜하기를 권하지 않는다

    def settle_prep(self, g, c):
        pass


def run(students, make):
    per, life, cards, partners, refused = defaultdict(list), defaultdict(list), defaultdict(list), defaultdict(list), []
    for s in SEEDS:
        brains = {n: make() for n in students}
        g = T.play_game(s, brains)
        for n in students:
            sc = g.score(n)
            per[n].append(sc['total']); life[n].append(sc['life'])
            cards[n].append(sc['cards'] + sc['policies']); partners[n].append(sc['partners'])
        refused.append(sum(getattr(b, 'refused', 0) for b in brains.values()))
    return per, life, cards, partners, refused


def mean(x):
    return round(st.mean(x), 1)


setups = {
    'coach': lambda: Follower('coach'),
    'normal': lambda: Follower('normal'),
    'warn': lambda: Follower('warn'),
    'smart': lambda: T.Brain(smart=True),
    'solo': lambda: T.Brain(smart=True, trade=False),
}
res, rows = {}, []
for key, make in setups.items():
    tot, lf = {}, {}
    for grp in (A, B):
        per, life, cards, partners, refused = run(grp, make)
        for n in grp:
            tot[n], lf[n] = mean(per[n]), mean(life[n])
            grades = Counter('A' if x >= 90 else 'B' if x >= 80 else 'C' if x >= 60 else 'D' for x in per[n])
            rows.append((key, n, tot[n], lf[n], mean(cards[n]), mean(partners[n]), dict(grades)))
        res.setdefault(key + '_refused_per_game', []).append(mean(refused))
    res[key] = tot
    res[key + '_life'] = lf
    res[key + '_mean'] = mean(tot.values())

c, nm, w, sm, so = res['coach_mean'], res['normal_mean'], res['warn_mean'], res['smart_mean'], res['solo_mean']
res['F1_pass'] = c >= so + 15
res['F2_pass'] = c <= sm - 5
res['F3_life'] = mean(res['coach_life'].values())
res['F3_pass'] = res['F3_life'] >= 20

print(f'판 수 {N} (시드 0~{N - 1}), 학생 3명(A=트로피아·메카니아·미네리아, B=그레니아·오일리아·테크니아), AI 보통\n')
print('| 학생 | 나라 | 점수 | 생활 | 카드 | 무역 상대 | 등급(판 수) |')
print('|---|---|---|---|---|---|---|')
KO = {'coach': '선장 추종(많이)', 'normal': '선장 추종(보통)', 'warn': '선장 추종(경고만)', 'smart': '생각하는 학생', 'solo': '무역 안 함'}
for k, n, t, l, cd, p, gr in rows:
    print(f'| {KO[k]} | {T.NAME_KO[n]} | {t} | {l} | {cd} | {p} | {" ".join(f"{g}{gr[g]}" for g in "ABCD" if g in gr)} |')
print(f'\n평균: 추종(많이) {c}, 추종(보통) {nm}, 추종(경고만) {w}, 생각 {sm}, 무역 안 함 {so}')
print(f"F1 {c} >= {so} + 15 → {'통과' if res['F1_pass'] else '실패'}")
print(f"F2 {c} <= {sm} - 5 → {'통과' if res['F2_pass'] else '실패'}")
print(f"F3 생활 {res['F3_life']} >= 20 → {'통과' if res['F3_pass'] else '실패'}")
print('거절된 제안/판(A, B):', {k: v for k, v in res.items() if k.endswith('refused_per_game')})
res['coach_many_rounds'] = COACH_MANY
with open(os.path.join(os.path.dirname(__file__), 'v2_follower.json'), 'w', encoding='utf-8') as f:
    json.dump(res, f, ensure_ascii=False, indent=1)

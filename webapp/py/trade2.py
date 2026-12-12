"""무역 게임 v2 엔진: 자원 교환 + 카드 사기 (docs/RULES_v2_draft.md, 2026-12-04 초안).

원본 v17 엔진과 상관없는 새 규칙이다. 표준 라이브러리만 쓰고, 같은 시드면 같은 판이 나온다.
한 라운드 = 생산 → 교환 → 카드 사기 → 정산. 8라운드 뒤 나라별 목표 달성도(100점).
행동은 모두 Game의 메서드(trade, buy, reserve, aid, bank_buy, bank_sell)로 하고, 실패하면 RuleError를 낸다.
"""
from collections import Counter, deque
import math
import random

RES = ('banana', 'wheat', 'fuel', 'ore', 'machine', 'electronics')
RAW = ('banana', 'wheat', 'fuel', 'ore')
FOOD = ('banana', 'wheat')
VALUE = {'banana': 1, 'wheat': 1, 'fuel': 2, 'ore': 2, 'machine': 3, 'electronics': 4}
KO = {'banana': '바나나', 'wheat': '밀', 'fuel': '연료', 'ore': '광물', 'machine': '기계', 'electronics': '전자제품'}

ROUNDS = 8
START_COINS, INCOME = 10, 2
CAP = 12                              # 창고 한도(자원 수)
BANK_MARKUP, BANK_BUY_PER_ROUND, BANK_SELL = 2, 1, 1
BANK_OPEN = False                     # E10(사용자 2026-12-05): 은행에서 자원을 사고팔지 않는다. 자원은 나라끼리 교환만. 창고 넘침 정산(1금화)은 그대로
TARGET_POINTS = 12                    # 나라 목표 점수(잠정)
# 신뢰도(사용자 2026-12-12): AI 나라와 학생 나라 사이. 그 둘이 무역한 라운드마다 +1(라운드에 한 번), 최대 3.
# AI가 학생 제안을 받는 기준 = 받을 가치 >= 줄 가치 - 신뢰도(1칸에 가치 1), 단 줄 가치의 절반(올림) 아래로는 안 내려감.
# 신뢰도 0이면 가치가 같거나 높을 때만 받고, 신뢰가 쌓일수록 학생에게 유리한 제안도 받는다(무역 협정은 줄 가치 x 0.85에서 뺌).
# 학생이 없거나 AI끼리·학생끼리는 예전 그대로(Brain.accept).
TRUST_MAX = 3
BOARD_ANSWERS = 3                     # 무역 게시판: 등록 1번에 답하는 AI 나라 수
BOARD_POSTS = 3                       # 학생 한 명이 한 라운드에 게시판에 올릴 수 있는 횟수
BOARD_CAP = 4                         # 게시판 '줄 수 있는 것' 가치 상한 기본값(학생이 1~BOARD_CAP_MAX로 바꿈, 사용자 2026-12-12)
BOARD_CAP_MAX = 10
RESERVE_MAX, POLICY_MAX = 2, 3
SHOW = 3                              # 단계마다 펼치는 카드 수
TILES_SHOWN, TILE_POINTS = 4, 3


def food_need(r):
    # 실험 E1(사용자 2026-12-04): 2/3/4 → 1/2/2. 세계 식량 생산 14개/라운드보다 적게
    return 1 if r <= 3 else 2


COUNTRIES = {
    'Tropia':   {'banana': 3, 'wheat': 1},
    'Grainia':  {'wheat': 3, 'banana': 1},
    'Oilia':    {'fuel': 3, 'ore': 1},
    'Mechania': {'machine': 2, 'wheat': 1},
    'Mineria':  {'ore': 3, 'fuel': 1, 'wheat': 1},             # 실험 E13(a)(사용자 2026-12-08): 밀 1 더함
    'Technia':  {'electronics': 2, 'machine': 1, 'wheat': 1},   # 실험 E4(사용자 2026-12-04): 밀 1 더함
    'Agrea':    {'banana': 2, 'wheat': 2},
    'Novia':    {'machine': 1, 'electronics': 1, 'wheat': 1},
    'Ferria':   {'ore': 2, 'fuel': 2},
}
MAIN = {'Tropia': 'banana', 'Grainia': 'wheat', 'Oilia': 'fuel', 'Mechania': 'machine', 'Mineria': 'ore',
        'Technia': 'electronics', 'Agrea': 'banana', 'Novia': 'machine', 'Ferria': 'ore'}
NAME_KO = {'Tropia': '트로피아', 'Grainia': '그레니아', 'Oilia': '오일리아', 'Mechania': '메카니아', 'Mineria': '미네리아',
           'Technia': '테크니아', 'Agrea': '아그레아', 'Novia': '노비아', 'Ferria': '페리아'}
EVALUATED = ('Tropia', 'Grainia', 'Oilia', 'Mechania', 'Mineria', 'Technia')


class RuleError(Exception):
    pass


# ---------------------------------------------------------------- 카드 (같은 카드 묶음을 모든 판에서 쓴다, 섞는 순서만 시드)
def _make_industry_deck():
    # 실험 E7(사용자 2026-12-04): 금화도 카드 값의 한 칸. 산업 카드 금화 기초 1 · 발전 2 · 첨단 3(전 2), 자원 개수 그대로
    rng = random.Random(20261204)
    deck, cid = [], 0

    def card(tier, prod, cost, coins, pts):
        nonlocal cid
        cid += 1
        return {'id': f'I{cid}', 'kind': 'industry', 'tier': tier, 'prod': prod, 'cost': dict(cost), 'coins': coins, 'points': pts}

    for prod in RAW:                     # 기초 24장: 원자재 생산, 다른 원자재 2종 3~4개
        for k in range(6):
            a, b = rng.sample([x for x in RAW if x != prod], 2)
            n = 3 if k < 3 else 4
            # 실험 E2(사용자 2026-12-04): 4개짜리 기초 카드 12장은 b 1개를 기계 1개로(개수 그대로)
            cost = {a: 2, b: 1} if n == 3 else {a: 2, b: 1, 'machine': 1}
            deck.append(card(1, prod, cost, 1, 0 if n == 3 else 1))
    for prod in RES:                     # 발전 18장: 3종 5~6개, 기계 1(기계 카드는 전자제품 1)
        for k in range(3):
            hi = 'electronics' if prod == 'machine' else 'machine'
            if k == 1 and prod != 'electronics':   # 실험 E3(사용자 2026-12-04): 발전 카드 5장 더 전자제품(기계 대신)
                hi = 'electronics'
            a, b = rng.sample([x for x in RAW if x != prod], 2)
            n = 5 + (k % 2)
            cost = Counter({hi: 1, a: 2, b: n - 3})
            deck.append(card(2, prod, cost, 2, 2))
    for prod in RES:                     # 첨단 12장: 7~8개, 전자제품 1~2, 금화 2
        for k in range(2):
            a, b = rng.sample([x for x in RAW if x != prod], 2)
            e = 2 if k else 1
            m = 0 if prod == 'machine' else 1
            rest = (7 + k) - e - m
            cost = Counter({'electronics': e, a: rest - rest // 2, b: rest // 2})
            if m:
                cost['machine'] += 1
            if prod == 'electronics':    # 전자제품 카드는 전자제품 대신 기계로
                cost['machine'] += cost.pop('electronics')
            deck.append(card(3, prod, cost, 3, 4))
    return deck


# 실험 E6(사용자 2026-12-04): 정책 카드는 나라 예산(금화) 중심. 자원은 1개만 남기고 나머지는 가치만큼 금화로(값 합계 그대로)
# 시설 이름(사용자 2026-12-05: 자원을 카드로 파는 것처럼 보이지 않게, 산업 카드를 나라에 짓는 시설로 보인다. 화면용, 규칙·점수와 무관)
FACILITY = {
    'wheat': ('밀밭', '관개 농장', '스마트 농장'),
    'banana': ('바나나 농원', '열대 대농원', '스마트 온실'),
    'fuel': ('유전', '정유 공장', '해상 유전'),
    'ore': ('광산', '제련소', '첨단 광산'),
    'machine': ('기계 공장', '자동차 공장', '로봇 공장'),
    'electronics': ('전자 공장', '컴퓨터 공장', '반도체 공장'),
}


def facility_name(card):
    return card['name'] if card['kind'] == 'policy' else FACILITY[card['prod']][card['tier'] - 1]


POLICIES = [
    {'key': 'pact', 'name': '무역 협정', 'cost': {}, 'coins': 4, 'points': 1, 'text': 'AI가 우리 제안을 더 쉽게 받아 줘요'},
    {'key': 'farmlab', 'name': '농업 연구소', 'cost': {'machine': 1}, 'coins': 2, 'points': 1, 'text': '식량 생산 +1'},
    {'key': 'park', 'name': '공원·병원', 'cost': {'banana': 1}, 'coins': 4, 'points': 2, 'text': '생활 실패 1번을 막아 줘요'},
    {'key': 'green', 'name': '재생 에너지', 'cost': {'machine': 1}, 'coins': 4, 'points': 2, 'text': '짓는 값의 연료 1개를 아무 자원으로(라운드 1번)'},
    {'key': 'fair', 'name': '공정 무역 인증', 'cost': {'banana': 1}, 'coins': 3, 'points': 2, 'text': 'AI가 우리 물건을 1금화 더 쳐줘요'},
    {'key': 'aidhub', 'name': '국제 협력 센터', 'cost': {'wheat': 1}, 'coins': 2, 'points': 1, 'text': '구호 1번에 1점(3번까지)'},
]
# 실험 E8(사용자 2026-12-04): 정책 카드 점수 +1
for _p in POLICIES:
    _p['points'] += 1
POLICY_COPIES = 2

TILES = [
    {'key': 'wfp', 'name': '세계 식량 계획', 'need': 'food3', 'text': '식량 시설 3곳'},
    {'key': 'iea', 'name': '국제 에너지 기구', 'need': 'energy3', 'text': '연료·광물 시설 3곳'},
    {'key': 'wto', 'name': '세계 무역 기구', 'need': 'partners5', 'text': '5개 나라 이상과 무역'},
    {'key': 'msf', 'name': '국경 없는 의사회', 'need': 'policy2aid2', 'text': '정책 2개 + 구호 2번'},
    {'key': 'tech', 'name': '국제 기술 협력', 'need': 'tech2', 'text': '기계·전자제품 시설 2곳'},
    {'key': 'undp', 'name': '유엔 개발 계획', 'need': 'industry5', 'text': '시설 5곳'},
]


# ---------------------------------------------------------------- 나라
class Nation:
    def __init__(self, name):
        self.name = name
        self.base = Counter(COUNTRIES[name])
        self.stock = {r: deque() for r in RES}     # 자원마다 만든 나라 이름(쓰인 수출을 세려고)
        self.coins = START_COINS
        self.cards, self.policies, self.tiles, self.reserved = [], [], [], []
        self.partners = set()
        self.life_ok = []                          # 라운드마다 생활 성공 여부
        self.aid = 0
        self.bank_bought = 0
        self.green_used = False
        self.park_left = 0
        self.trades = 0

    def count(self, r):
        return len(self.stock[r])

    def total(self):
        return sum(len(q) for q in self.stock.values())

    def production(self):
        p = Counter(self.base)
        for c in self.cards:
            p[c['prod']] += 1
        if self.has('farmlab'):
            p[MAIN[self.name] if MAIN[self.name] in FOOD else 'wheat'] += 1
        return p

    def discount(self):
        return Counter(c['prod'] for c in self.cards)

    def has(self, key):
        return any(p['key'] == key for p in self.policies)

    def points(self):
        return (sum(c['points'] for c in self.cards) + sum(p['points'] for p in self.policies)
                + TILE_POINTS * len(self.tiles) + (min(3, self.aid_points) if self.has('aidhub') else 0))

    aid_points = 0


# ---------------------------------------------------------------- 게임
class Game:
    def __init__(self, seed, students=()):
        self.seed = seed
        self.rng = random.Random(seed)
        self.students = set(students)
        self.n = {k: Nation(k) for k in COUNTRIES}
        decks = {1: [], 2: [], 3: []}
        for c in _make_industry_deck():
            decks[c['tier']].append(dict(c))
        for t in decks:
            self.rng.shuffle(decks[t])
        self.decks = decks
        self.table = {t: [decks[t].pop() for _ in range(SHOW)] for t in decks}
        pol = [dict(p, id=f'P{i}-{k}', kind='policy', tier=0) for i, p in enumerate(POLICIES) for k in range(POLICY_COPIES)]
        self.rng.shuffle(pol)
        self.policy_deck = pol
        self.policy_table = [pol.pop() for _ in range(SHOW)]
        tiles = [dict(t) for t in TILES]
        self.rng.shuffle(tiles)
        self.tiles = tiles[:TILES_SHOWN]
        self.r = 0
        self.phase = None
        self.log = []                 # {'round','type',...}
        self.used_foreign = Counter() # 만든 나라 -> 다른 나라 카드 값으로 쓰인 개수
        self.trust = Counter()        # (AI 나라, 학생 나라) -> 신뢰도 0~TRUST_MAX
        self.trust_round = {}         # (AI 나라, 학생 나라) -> 마지막으로 신뢰도가 오른 라운드

    # ---- 진행
    def start_round(self):
        self.r += 1
        for c in self.n.values():
            for r, q in c.production().items():
                c.stock[r].extend([c.name] * q)
            c.coins += INCOME
            c.bank_bought = 0
            c.green_used = False
        self.phase = 'trade'

    def end_trade(self):
        self.phase = 'buy'

    def end_round(self):
        need = food_need(self.r)
        for c in self.n.values():
            have = c.count('banana') + c.count('wheat')
            if have >= need:
                for _ in range(need):   # 많은 쪽부터, 우리 나라에서 만든 것부터 먹는다
                    f = max(FOOD, key=lambda x: c.count(x))
                    self._pop(c, f, own_first=True)
                c.life_ok.append(True)
            else:
                for f in FOOD:
                    while c.count(f):
                        self._pop(c, f, own_first=True)
                if c.has('park') and c.park_left > 0:
                    c.park_left -= 1; c.life_ok.append(True)
                else:
                    c.life_ok.append(False)
            over = c.total() - CAP     # 창고 넘친 것은 은행에 1금화씩(값 싼 것부터)
            while over > 0:
                r = min((x for x in RES if c.count(x)), key=lambda x: (VALUE[x], -c.count(x)))
                self._pop(c, r, own_first=True); c.coins += BANK_SELL; over -= 1
        self._check_tiles()
        self.phase = 'done' if self.r >= ROUNDS else 'end'

    # ---- 도우미
    def _pop(self, c, r, own_first=False):
        q = c.stock[r]
        if not q:
            raise RuleError(f'{KO[r]}이(가) 없어요.')
        if own_first:
            for i, o in enumerate(q):
                if o == c.name:
                    del q[i]
                    return o
        else:
            for i, o in enumerate(q):
                if o != c.name:
                    del q[i]
                    return o
        return q.popleft()

    def _need_phase(self, *ph):
        if self.phase not in ph:
            raise RuleError('지금은 할 수 없어요.')

    def card_price(self, c, card):
        """이 나라가 이 카드를 살 때 실제로 낼 자원(할인 뺀 값)과 금화."""
        cost = Counter(card['cost'])
        if card['kind'] == 'industry':
            for r, d in c.discount().items():
                cost[r] = max(0, cost[r] - d)
        return +cost, card.get('coins', 0)

    def can_pay(self, c, card):
        cost, coins = self.card_price(c, card)
        if c.coins < coins:
            return False
        short = sum(max(0, q - c.count(r)) for r, q in cost.items())
        if short == 0:
            return True
        if short == 1 and cost.get('fuel', 0) > c.count('fuel') and c.has('green') and not c.green_used:
            return c.total() - sum(min(q, c.count(r)) for r, q in cost.items()) >= 1
        return False

    def missing(self, c, card):
        cost, _ = self.card_price(c, card)
        return Counter({r: q - c.count(r) for r, q in cost.items() if q > c.count(r)})

    # ---- 행동
    def trade(self, a, b, give, get, coins=0):
        """a가 b에게 give(자원 Counter)와 coins(양수: a→b, 음수: b→a)를 주고 get을 받는다. 둘 다 동의한 교환."""
        self._need_phase('trade')
        A, B = self.n[a], self.n[b]
        if a == b:
            raise RuleError('다른 나라와 바꿔요.')
        give, get = Counter(give), Counter(get)
        if not give and not get:
            raise RuleError('바꿀 것을 정해요.')
        if set(give) & set(get):
            raise RuleError('같은 자원끼리는 바꾸지 않아요.')
        for r, q in give.items():
            if A.count(r) < q:
                raise RuleError(f'{NAME_KO[a]} 창고에 {KO[r]}이(가) 모자라요.')
        for r, q in get.items():
            if B.count(r) < q:
                raise RuleError(f'{NAME_KO[b]} 창고에 {KO[r]}이(가) 모자라요.')
        if coins > 0 and A.coins < coins or coins < 0 and B.coins < -coins:
            raise RuleError('금화가 모자라요.')
        for r, q in give.items():
            for _ in range(q):
                B.stock[r].append(self._pop(A, r, own_first=True))
        for r, q in get.items():
            for _ in range(q):
                A.stock[r].append(self._pop(B, r, own_first=True))
        A.coins -= coins; B.coins += coins
        A.partners.add(b); B.partners.add(a); A.trades += 1; B.trades += 1
        if (a in self.students) != (b in self.students):
            k = (b, a) if a in self.students else (a, b)
            if self.trust_round.get(k) != self.r and self.trust[k] < TRUST_MAX:
                self.trust[k] += 1; self.trust_round[k] = self.r
        self.log.append({'round': self.r, 'type': 'trade', 'a': a, 'b': b, 'give': dict(give), 'get': dict(get), 'coins': coins})

    def buy(self, who, card_id):
        self._need_phase('buy')
        c = self.n[who]
        card, where = self._find(c, card_id)
        if card['kind'] == 'policy':
            if len(c.policies) >= POLICY_MAX:
                raise RuleError(f'정책은 {POLICY_MAX}개까지예요.')
            if c.has(card['key']):
                raise RuleError('같은 정책은 한 번만.')
        if not self.can_pay(c, card):
            raise RuleError('자원이나 금화가 모자라요.')
        cost, coins = self.card_price(c, card)
        left = Counter(cost)                     # 아직 낼 것(재생 에너지 대체 자원이 뒤에 낼 것을 먹지 않게)
        for r, q in cost.items():
            for _ in range(q):
                left[r] -= 1
                if c.count(r):
                    o = self._pop(c, r)          # 다른 나라에서 온 것부터 쓴다
                else:                            # 재생 에너지: 연료 1개를 아무 자원으로
                    alt = max((x for x in RES if c.count(x) > left[x]), key=lambda x: (-VALUE[x], c.count(x)))
                    o = self._pop(c, alt); c.green_used = True
                if o != who:
                    self.used_foreign[o] += 1
        c.coins -= coins
        self._take(where, card)
        if card['kind'] == 'industry':
            c.cards.append(card)
        else:
            c.policies.append(card)
            if card['key'] == 'park':
                c.park_left = 1
        self.log.append({'round': self.r, 'type': 'buy', 'who': who, 'card': card['id']})
        return card

    def reserve(self, who, card_id):
        self._need_phase('buy')
        c = self.n[who]
        if len(c.reserved) >= RESERVE_MAX:
            raise RuleError(f'찜하기는 {RESERVE_MAX}장까지예요.')
        card, where = self._find(c, card_id)
        if where == 'reserved' or card['kind'] != 'industry':
            raise RuleError('펼쳐진 시설만 찜할 수 있어요.')
        self._take(where, card)
        c.reserved.append(card)
        self.log.append({'round': self.r, 'type': 'reserve', 'who': who, 'card': card['id']})

    def aid(self, who):
        """식량 2개를 국제기구에 보낸다(구호)."""
        self._need_phase('trade', 'buy')
        c = self.n[who]
        if c.count('banana') + c.count('wheat') < 2:
            raise RuleError('식량이 2개 있어야 해요.')
        for _ in range(2):
            self._pop(c, max(FOOD, key=lambda x: c.count(x)), own_first=True)
        c.aid += 1
        if c.has('aidhub'):
            c.aid_points = c.aid_points + 1
        self.log.append({'round': self.r, 'type': 'aid', 'who': who})

    def bank_buy(self, who, r):
        self._need_phase('trade', 'buy')
        c = self.n[who]
        price = VALUE[r] + BANK_MARKUP
        if not BANK_OPEN:
            raise RuleError('자원은 은행에서 살 수 없어요. 다른 나라와 무역해요.')
        if c.bank_bought >= BANK_BUY_PER_ROUND:
            raise RuleError('은행에서는 라운드에 1개만 살 수 있어요.')
        if c.coins < price:
            raise RuleError('금화가 모자라요.')
        c.coins -= price; c.bank_bought += 1
        c.stock[r].append('bank')
        self.log.append({'round': self.r, 'type': 'bank_buy', 'who': who, 'res': r})

    def bank_sell(self, who, r, q=1):
        c = self.n[who]
        for _ in range(q):
            self._pop(c, r, own_first=True); c.coins += BANK_SELL

    def _find(self, c, card_id):
        for t, row in self.table.items():
            for card in row:
                if card['id'] == card_id:
                    return card, ('table', t)
        for card in self.policy_table:
            if card['id'] == card_id:
                return card, ('policy', None)
        for card in c.reserved:
            if card['id'] == card_id:
                return card, 'reserved'
        raise RuleError('그 시설·정책은 없어요.')

    def _take(self, where, card):
        if where == 'reserved':
            for c in self.n.values():
                if card in c.reserved:
                    c.reserved.remove(card)
            return
        kind, t = where
        if kind == 'table':
            row = self.table[t]; row.remove(card)
            if self.decks[t]:
                row.append(self.decks[t].pop())
        else:
            self.policy_table.remove(card)
            if self.policy_deck:
                self.policy_table.append(self.policy_deck.pop())

    def _tile_ok(self, c, need):
        prods = Counter(x['prod'] for x in c.cards)
        return {'food3': prods['banana'] + prods['wheat'] >= 3,
                'energy3': prods['fuel'] + prods['ore'] >= 3,
                'partners5': len(c.partners) >= 5,
                'policy2aid2': len(c.policies) >= 2 and c.aid >= 2,
                'tech2': prods['machine'] + prods['electronics'] >= 2,
                'industry5': len(c.cards) >= 5}[need]

    def _check_tiles(self):
        for t in list(self.tiles):
            got = [c for c in self.n.values() if self._tile_ok(c, t['need'])]
            for c in got:
                c.tiles.append(t)
            if got:
                self.tiles.remove(t)
                self.log.append({'round': self.r, 'type': 'tile', 'tile': t['key'], 'who': [c.name for c in got]})

    # ---- 점수
    def score(self, who):
        c = self.n[who]
        dev = 50 * min(1, c.points() / TARGET_POINTS)
        life = 25 * sum(c.life_ok) / ROUNDS
        trade = 12.5 * min(1, len(c.partners) / 5) + 12.5 * min(1, self.used_foreign[who] / 10)
        total = dev + life + trade
        grade = 'A' if total >= 90 else 'B' if total >= 80 else 'C' if total >= 60 else 'D'
        return {'total': round(total, 1), 'grade': grade, 'dev': round(dev, 1), 'life': round(life, 1), 'trade': round(trade, 1),
                'points': c.points(), 'cards': len(c.cards), 'policies': len(c.policies), 'tiles': len(c.tiles),
                'partners': len(c.partners), 'used_by_others': self.used_foreign[who], 'coins': c.coins}

    def table_cards(self):
        return [card for t in (1, 2, 3) for card in self.table[t]] + list(self.policy_table)


# ---------------------------------------------------------------- AI 나라(그리고 시뮬레이션의 학생 흉내)
def worth(cnt):
    return sum(VALUE[r] * q for r, q in Counter(cnt).items())


class Brain:
    """한 나라의 판단. smart=False가 AI 나라(초안 6절), smart=True는 '생각하는 학생' 흉내.
    trade=False면 교환을 하지 않는다(은행만, 제안도 모두 거절)."""
    def __init__(self, smart=False, trade=True, accept=0.8):
        self.smart, self.trade_on, self.accept = smart, trade, accept
        self.target = None

    # 목표 카드: AI = 모자란 가치가 가장 작은 카드, 학생 = 점수·생산 대비 모자란 가치가 좋은 카드
    def choose(self, g, c):
        best, key = None, None
        for card in g.table_cards() + c.reserved:
            if card['kind'] == 'policy' and (len(c.policies) >= POLICY_MAX or c.has(card['key'])):
                continue
            miss = worth(g.missing(c, card)) + max(0, card.get('coins', 0) - c.coins)
            gain = card['points'] * 3 + (VALUE[card['prod']] * max(1, ROUNDS - g.r) / 2 if card['kind'] == 'industry' else 0)
            if self.smart:
                gain += 4 * sum(1 for t in g.tiles if self._helps(g, c, card, t))
                k = (-(gain / (miss + 2)), card['id'])
            else:
                k = (miss, -card['points'], card['id'])
            if key is None or k < key:
                best, key = card, k
        self.target = best
        return best

    def _helps(self, g, c, card, t):
        if g._tile_ok(c, t['need']):
            return False
        if card['kind'] == 'policy':
            return t['need'] == 'policy2aid2'
        p = card['prod']
        return {'food3': p in FOOD, 'energy3': p in ('fuel', 'ore'), 'tech2': p in ('machine', 'electronics'),
                'industry5': True}.get(t['need'], False)

    def keep(self, g, c):
        """지켜 둘 자원: 목표 카드 값 + 이번 정산 식량."""
        k = Counter()
        if self.target and (self.target in g.table_cards() or self.target in c.reserved):
            k.update(g.card_price(c, self.target)[0])
        food = food_need(g.r) + (2 if self.smart and c.has('aidhub') else 0)
        f_in = k['banana'] + k['wheat']
        for f in sorted(FOOD, key=lambda x: -c.count(x)):
            take = min(c.count(f) - k[f] if c.count(f) > k[f] else 0, food)
            k[f] += take; food -= take
        k['_food_short'] = max(0, food)
        return k

    def surplus(self, g, c):
        k = self.keep(g, c)
        return Counter({r: c.count(r) - k[r] for r in RES if c.count(r) > k[r]})

    def wants(self, g, c):
        """모자란 자원(값 비싼 것부터): 목표 카드 + 정산 식량."""
        w = Counter()
        if self.target:
            w.update(g.missing(c, self.target))
        short = self.keep(g, c)['_food_short']
        if short:
            w[min(FOOD, key=lambda x: c.count(x))] += short
        return sorted(w.items(), key=lambda x: (-VALUE[x[0]], x[0]))

    def spare_coins(self, g, c):
        need = self.target.get('coins', 0) if self.target else 0
        return max(0, c.coins - need - (3 if self.smart else 4))

    # 남이 낸 제안을 받을까
    def answer(self, g, c, other, give, get, coins):
        """other가 c에게 give를 주고 get을 가져가려 한다(coins: other→c). 받으면 True."""
        if not self.trade_on:
            return False
        sur = self.surplus(g, c)
        if any(sur[r] < q for r, q in get.items()):
            return False
        o = g.n[other]
        recv = worth(give) + coins + (1 if o.has('fair') and give else 0)
        if coins < 0 and c.coins + coins < 4:
            return False
        return recv >= self.need_value(g, c, other, worth(get)) - 1e-9

    def need_value(self, g, c, other, V):
        """우리가 가치 V를 줄 때 other에게서 받아야 하는 가치. AI가 학생을 상대하면 신뢰도에 따라, 아니면 accept 비율. 무역 협정은 -0.15."""
        pact = 0.15 if g.n[other].has('pact') else 0
        if other in g.students and c.name not in g.students:
            return max(math.ceil(V / 2), math.ceil((1 - pact) * V - 1e-9) - g.trust[(c.name, other)])
        return (self.accept - pact) * V

    def board_answer(self, g, c, other, need, give, coins_max, cap=None):
        """무역 게시판: other(학생)가 need를 찾고 give·금화 coins_max까지 내놓았다(cap: 학생이 낼 자원 가치 + 금화 상한). 이 나라가 답할 제안
        (우리가 줄 것, 우리가 받을 것, 학생이 낼 금화) 또는 None. answer()가 받는 제안 중 학생에게 가장 덜 드는 것."""
        if not self.trade_on:
            return None
        sur = self.surplus(g, c)
        out = Counter({r: min(q, sur[r]) for r, q in need.items() if min(q, sur[r]) > 0})
        O = g.n[other]
        avail = Counter({r: min(q, O.count(r)) for r, q in give.items() if r not in need and min(q, O.count(r)) > 0})
        cmax = max(0, min(coins_max, O.coins))
        fair = 1 if O.has('fair') else 0
        wants = {r for r, _ in self.wants(g, c)}
        while out:
            target = math.ceil(self.need_value(g, c, other, worth(out)) - 1e-9)
            get, left = Counter(), Counter(avail)
            recv = lambda: worth(get) + (fair if get else 0)
            for r in sorted(left, key=lambda x: (x not in wants, -VALUE[x], x)):   # 넘치지 않게 큰 것부터(원하는 것 먼저)
                while left[r] and recv() + VALUE[r] <= target and (cap is None or worth(get) + VALUE[r] <= cap):
                    get[r] += 1; left[r] -= 1
            coins = max(0, target - recv())
            if coins and coins > cmax:                       # 금화로 못 맞추면 가장 싼 자원 하나를 더
                extra = [r for r in left if left[r]]
                if extra:
                    r = min(extra, key=lambda x: (VALUE[x], x))
                    get[r] += 1; coins = max(0, target - recv())
            if (get or coins) and coins <= cmax and (cap is None or worth(get) + coins <= cap) \
                    and self.answer(g, c, other, get, out, coins):
                return +out, +get, coins
            r = min(out, key=lambda x: (VALUE[x], x))      # 맞출 수 없으면 우리가 줄 것을 줄여 본다
            out[r] -= 1
            out = +out
        return None

    # 교환 단계: 모자란 것을 남는 것으로 바꾸자고 제안
    def propose(self, g, c, brains, order):
        if not self.trade_on:
            return 0
        done = 0
        for m, q in self.wants(g, c):
            partners = sorted((p for p in order if p != c.name), key=lambda p: -brains[p].surplus(g, g.n[p])[m])
            for p in partners:
                if q <= 0:
                    break
                P = g.n[p]
                avail = brains[p].surplus(g, P)[m]
                k = min(q, avail)
                if k <= 0:
                    continue
                want = Counter({m: k})
                V = worth(want)
                sur = self.surplus(g, c)
                sur[m] = 0
                pref = brains[p].wants(g, P)
                give = Counter()
                for r, need in pref:            # 상대가 원하는 것부터
                    while sur[r] > 0 and need > 0 and worth(give) < V:
                        give[r] += 1; sur[r] -= 1; need -= 1
                for r in sorted(RES, key=lambda x: VALUE[x]):   # 그다음 값싼 남는 것
                    while sur[r] > 0 and worth(give) + VALUE[r] <= V:
                        give[r] += 1; sur[r] -= 1
                coins = V - worth(give)
                if coins > 0 and coins > self.spare_coins(g, c):
                    continue
                if coins < 0 and not self.smart:
                    coins = 0          # AI는 더 주고 거스름을 받지 않는다(간단히)
                if not give and coins <= 0:
                    continue
                if brains[p].answer(g, P, c.name, give, want, coins):
                    try:
                        g.trade(c.name, p, give, want, coins)
                    except RuleError:
                        continue
                    q -= k; done += 1
        return done

    # 카드 사기 단계
    def buy(self, g, c):
        if self.target and self.target in g.table_cards() + c.reserved and not g.can_pay(c, self.target):
            miss = g.missing(c, self.target)
            if BANK_OPEN and sum(miss.values()) == 1 and c.bank_bought < BANK_BUY_PER_ROUND:
                r = next(iter(miss))
                if c.coins - (VALUE[r] + BANK_MARKUP) >= self.target.get('coins', 0):
                    g.bank_buy(c.name, r)
        cands = [x for x in g.table_cards() + c.reserved if g.can_pay(c, x)
                 and not (x['kind'] == 'policy' and (len(c.policies) >= POLICY_MAX or c.has(x['key'])))]
        if self.target in cands:
            pick = self.target
        elif cands and (self.smart or not self.target):
            pick = max(cands, key=lambda x: (x['points'] * 3 + (VALUE[x['prod']] if x['kind'] == 'industry' else 0), x['id']))
        elif cands:
            pick = max(cands, key=lambda x: (x['points'], x['id']))
        else:
            pick = None
        if pick:
            g.buy(c.name, pick['id'])
            return pick
        if self.smart and self.target and self.target['kind'] == 'industry' and self.target['tier'] >= 2 \
                and self.target in g.table_cards() and len(c.reserved) < RESERVE_MAX:
            g.reserve(c.name, self.target['id'])
        return None

    def settle_prep(self, g, c):
        """정산 전에: 식량이 모자라면 은행에서 1개, 남는 식량으로 구호(학생 흉내만)."""
        short = food_need(g.r) - c.count('banana') - c.count('wheat')
        if BANK_OPEN and short > 0 and c.bank_bought < BANK_BUY_PER_ROUND and c.coins >= VALUE['wheat'] + BANK_MARKUP:
            g.bank_buy(c.name, 'wheat')
        if self.smart and c.count('banana') + c.count('wheat') >= food_need(g.r) + 2 + (2 if g.r < ROUNDS else 0) \
                and (c.has('aidhub') or any(t['need'] == 'policy2aid2' for t in g.tiles)):
            g.aid(c.name)


def board_answers(g, brains, who, need, give, coins, ais, cap=None):
    """무역 게시판: who가 need를 찾고 give·금화 coins까지 내놓았을 때 AI 나라들(ais 순서)의 답.
    [(AI 나라, 그 나라가 줄 것, 받을 것, 학생이 낼 금화)], 필요한 것을 많이 채우는 것 먼저, 같으면 학생에게 덜 드는 것, BOARD_ANSWERS개까지."""
    need, give = Counter(need), Counter(give)
    found = []
    for i, n in enumerate(ais):
        ans = brains[n].board_answer(g, g.n[n], who, need, give, coins, cap)
        if ans:
            out, get, pay = ans
            found.append((-sum(min(out[r], need[r]) * VALUE[r] for r in out), worth(get) + pay, i, n, out, get, pay))
    found.sort(key=lambda x: x[:3])
    return [(n, out, get, pay) for *_, n, out, get, pay in found[:BOARD_ANSWERS]]


def play_round(g, brains):
    """한 라운드를 정해진 순서로 돌린다(시뮬레이션·AI용). 나라 순서는 라운드마다 돌아간다."""
    g.start_round()
    names = list(g.n)
    k = (g.r - 1) % len(names)
    order = names[k:] + names[:k]
    for n in order:
        brains[n].choose(g, g.n[n])
    for _ in range(3):                    # 교환은 세 바퀴까지(제안이 없으면 멈춤)
        if not sum(brains[n].propose(g, g.n[n], brains, order) for n in order):
            break
        for n in order:
            brains[n].choose(g, g.n[n])
    g.end_trade()
    for n in order:
        brains[n].buy(g, g.n[n])
    for n in order:
        brains[n].settle_prep(g, g.n[n])
    g.end_round()


# AI 수준(사용자 2026-12-04): 교사가 고른다. 기본 'normal' = 초안 6절 AI(목표 카드는 모자란 것이 가장 적은 것, 찜하기 없음).
# 'strong' = 생각하는 학생과 같은 판단(점수·생산 대비로 목표를 고르고 타일을 노리며 찜하기도 함).
AI_LEVELS = {'normal': dict(smart=False), 'strong': dict(smart=True)}
AI_DEFAULT = 'normal'


def play_game(seed, student_brains=None, ai=AI_DEFAULT):
    """student_brains: {나라: Brain}. 나머지는 AI 나라(수준 ai)."""
    if ai not in AI_LEVELS:
        raise RuleError(f'AI 수준은 {", ".join(AI_LEVELS)} 중 하나예요')
    g = Game(seed, students=(student_brains or {}).keys())
    g.ai_level = ai
    brains = {n: Brain(**AI_LEVELS[ai]) for n in g.n}
    brains.update(student_brains or {})
    for _ in range(ROUNDS):
        play_round(g, brains)
    return g

"""무역 게임 v2 수업 세션: trade2.Game을 교사 화면(Pyodide)에서 돌린다(docs/RULES_v2_draft.md).

v1의 classroom.Session과 같은 꼴로 쓴다: apply(action) → {ok, msg, ...}, view(나라), teacher_view(), log, replay().
한 라운드 = 교환(exchange) → 짓기(buy: 시설 짓기·정책 펼치기, 자원은 은행 없이 나라끼리 교환만). 'advance'가 단계를 넘긴다.
- 교환: 학생은 아무 나라에 제안(offer)한다. AI 나라는 바로 답하고, 학생 나라는 respond할 때까지 기다린다.
  AI 나라는 라운드 시작에 학생에게 제안을 1개씩 보낼 수 있다(학생 1명에게 2개까지).
  교환 단계가 끝날 때 AI 나라끼리 시뮬레이션과 같은 순서로 바꾼다.
- 짓기: 학생이 먼저 짓고(buy·reserve), 단계가 끝날 때 AI 나라가 산 뒤 정산한다.
학생이 없으면 trade2.play_game(seed, ai=...)과 결과가 같다(webapp/tests/v2_session_check.py).
"""
import math
from collections import Counter

import trade2 as T
from trade2 import RuleError

def josa(word, a, b):
    """받침이 있으면 a, 없으면 b(예: josa('기계', '은', '는') → '는')."""
    c = word[-1]
    return a if '가' <= c <= '힣' and (ord(c) - 0xAC00) % 28 else b


PHASE_KO = {'exchange': '무역', 'buy': '개발', 'finished': '끝'}   # 화면 단계 이름(사용자 2026-12-08: 교환 → 무역, 짓기 → 개발)
TIER_KO = {1: '기초', 2: '발전', 3: '첨단'}
AI_OFFERS_PER_STUDENT = 2


class Session:
    rules = 'v2'

    def __init__(self, seed, students, ai=T.AI_DEFAULT):
        students = list(students)
        if len(set(students)) != len(students) or any(s not in T.EVALUATED for s in students):
            raise ValueError('students must be distinct original countries')
        if ai not in T.AI_LEVELS:
            raise ValueError('unknown ai level')
        self.seed = int(seed)
        self.initial_students = list(students)
        self.ai = ai
        self.g = T.Game(self.seed, students=students)
        self.brains = {n: T.Brain(**T.AI_LEVELS[ai]) for n in self.g.n}
        self.log = []
        self.offers = {}
        self.offer_seq = 0
        self.posts = {}            # 학생 -> 이번 라운드 무역 게시판 글 {id, round, need, give, coins, answers}
        self.post_count = Counter()  # (학생, 라운드) -> 올린 횟수
        self.post_seq = 0
        self.results = None
        self.phase = None
        self.round_log_start = 0
        self.recap = None          # 지난 라운드 나라별 현황(화면 '라운드 결과' 카드용, 읽기만)
        self._begin_round()

    @classmethod
    def replay(cls, seed, students, log, ai=T.AI_DEFAULT):
        s = cls(seed, students, ai)
        for a in log:
            s.apply(a)
        return s

    # ------------------------------------------------------------------ 진행
    def _ai(self):
        return [n for n in self.order if n not in self.g.students]

    def _begin_round(self):
        g = self.g
        g.start_round()
        self.round_log_start = len(g.log)
        self.round_points = {n: c.points() for n, c in g.n.items()}
        names = list(g.n)
        k = (g.r - 1) % len(names)
        self.order = names[k:] + names[:k]
        for n in self._ai():
            self.brains[n].choose(g, g.n[n])
        self.phase = 'exchange'
        self._ai_offers()

    def _end_exchange(self):
        g = self.g
        ai = self._ai()
        for _ in range(3):                      # trade2.play_round과 같은 순서
            if not sum(self.brains[n].propose(g, g.n[n], self.brains, ai) for n in ai):
                break
            for n in ai:
                self.brains[n].choose(g, g.n[n])
        for o in self.offers.values():
            if o['status'] == 'pending':
                o['status'] = 'expired'
        self.posts = {}
        g.end_trade()
        self.phase = 'buy'

    def _end_buy(self):
        g = self.g
        for n in self._ai():
            self.brains[n].buy(g, g.n[n])
        for n in self._ai():
            self.brains[n].settle_prep(g, g.n[n])
        g.end_round()
        self.recap = self._recap()
        if g.phase == 'done':
            self.phase = 'finished'
            self.results = self._results()
        else:
            self._begin_round()

    # ------------------------------------------------------------------ 행동
    def apply(self, action):
        self.log.append(action)
        try:
            out = self._dispatch(dict(action))
            return {'ok': True, **(out or {})}
        except RuleError as e:
            return {'ok': False, 'msg': str(e)}
        except Exception as e:  # 규칙 밖 오류: 이 행동 없이 처음부터 다시 돌려 되돌린다
            bad = self.log.pop()
            fresh = Session.replay(self.seed, self.initial_students, self.log, self.ai)
            self.__dict__.update(fresh.__dict__)
            return {'ok': False, 'msg': '처리 중 문제가 생겨 이 행동을 취소했어요.', 'error': repr(e)[:300], 'rejected_action': bad}

    def _dispatch(self, a):
        t = a.get('type')
        if t == 'advance':
            return self._advance()
        if t == 'set_controller':
            return self._set_controller(a.get('country'), a.get('mode'))
        if self.phase == 'finished':
            raise RuleError('게임이 끝났어요.')
        who = a.get('country')
        if who not in self.g.students:
            raise RuleError('학생이 맡은 나라가 아니에요.')
        h = {'offer': self._offer, 'respond': self._respond, 'withdraw': self._withdraw,
             'post': self._post, 'unpost': self._unpost,
             'buy': self._buy, 'reserve': self._reserve, 'aid': self._aid,
             'bank_buy': self._bank_buy, 'bank_sell': self._bank_sell}.get(t)
        if h is None:
            raise RuleError('알 수 없는 행동이에요.')
        return h(who, a)

    def _advance(self):
        if self.phase == 'exchange':
            self._end_exchange()
        elif self.phase == 'buy':
            self._end_buy()
        else:
            raise RuleError('게임이 끝났어요.')
        return {'msg': f'{self.g.r}라운드 {PHASE_KO[self.phase]}', 'phase': self.phase, 'round': self.g.r}

    def _set_controller(self, country, mode):
        if country not in T.EVALUATED or mode not in ('ai', 'student'):
            raise RuleError('나라 또는 방식이 올바르지 않아요.')
        if mode == 'ai':
            self.g.students.discard(country)
            for o in self.offers.values():
                if o['status'] == 'pending' and country in (o['from'], o['to']):
                    o['status'] = 'cancelled'
            self.brains[country].choose(self.g, self.g.n[country])
        else:
            self.g.students.add(country)
        return {'msg': f'{T.NAME_KO[country]}: {"AI" if mode == "ai" else "학생"}'}

    # 도우미
    @staticmethod
    def _bundle(v, what):
        if v is None:
            return Counter()
        if not isinstance(v, dict):
            raise RuleError(f'{what}이(가) 올바르지 않아요.')
        out = Counter()
        for r, q in v.items():
            if r not in T.RES or type(q) is not int or not 0 <= q <= 30:
                raise RuleError(f'{what}이(가) 올바르지 않아요.')
            if q:
                out[r] = q
        return out

    def _need(self, *ph):
        if self.phase not in ph:
            raise RuleError({'exchange': '무역 단계에만 할 수 있어요.', 'buy': '개발 단계에만 할 수 있어요.'}[ph[0]]
                            if len(ph) == 1 else '지금은 할 수 없어요.')

    def _words(self, cnt):
        return ' + '.join(f'{T.KO[r]} {q}' for r, q in cnt.items() if q) or '없음'

    # 교환
    def _offer(self, who, a):
        self._need('exchange')
        g = self.g
        to = a.get('to')
        if to not in g.n or to == who:
            raise RuleError('제안할 나라를 골라요.')
        give, get = self._bundle(a.get('give'), '줄 것'), self._bundle(a.get('get'), '받을 것')
        coins = a.get('coins', 0)
        if type(coins) is not int or abs(coins) > 99:
            raise RuleError('금화는 정수로 적어요.')
        if not give and not get:
            raise RuleError('주고받을 자원을 골라요.')
        if set(give) & set(get):
            raise RuleError('같은 자원끼리는 바꾸지 않아요.')
        # 우리가 아무것도 안 주거나(자원·금화 모두 없음) 아무것도 안 받으면 안 된다. 금화만 주고 자원을 받는 것은 된다.
        if not give and coins <= 0 or not get and coins >= 0:
            raise RuleError('한쪽만 주는 제안은 안 돼요.')
        me = g.n[who]
        for r, q in give.items():
            if me.count(r) < q:
                raise RuleError(f'우리 창고에 {T.KO[r]}{josa(T.KO[r], "이", "가")} 모자라요.')
        if coins > me.coins:
            raise RuleError('금화가 모자라요.')
        self.offer_seq += 1
        o = {'id': self.offer_seq, 'round': g.r, 'from': who, 'to': to, 'give': dict(give), 'get': dict(get),
             'coins': coins, 'status': 'pending', 'ai': False, 'note': ''}
        self.offers[o['id']] = o
        if to in g.students:
            return {'msg': f'{T.NAME_KO[to]}에 제안을 보냈어요.', 'offer': o['id']}
        brain, P = self.brains[to], g.n[to]
        if brain.answer(g, P, who, give, get, coins):
            g.trade(who, to, give, get, coins)
            o['status'] = 'accepted'
            brain.choose(g, P)
            return {'msg': f'{T.NAME_KO[to]}{josa(T.NAME_KO[to], "이", "가")} 받아들였어요.', 'accepted': True, 'offer': o['id']}
        o['status'] = 'rejected'
        o['note'] = self._why_not(to, who, give, get, coins)
        return {'msg': o['note'], 'accepted': False, 'offer': o['id']}

    def _why_not(self, ai, other, give, get, coins):
        g, b, c = self.g, self.brains[ai], self.g.n[ai]
        sur = b.surplus(g, c)
        keep = [r for r, q in get.items() if sur[r] < q]
        if keep:
            gone = [r for r in keep if c.count(r) == 0]
            if gone:
                w = T.KO[gone[0]]
                return f'우리는 {w}{josa(w, "이", "가")} 없어요.'
            spare = [r for r in keep if sur[r] > 0]
            if spare:
                w = T.KO[spare[0]]
                return f'{w}{josa(w, "은", "는")} {sur[spare[0]]}개까지만 줄 수 있어요.'
            w = T.KO[keep[0]]
            return f'{w}{josa(w, "은", "는")} 우리도 필요해요.'
        if coins < 0 and c.coins + coins < 4:
            return '우리도 금화가 모자라요.'
        o = g.n[other]
        recv = T.worth(give) + coins + (1 if o.has('fair') and give else 0)
        more = max(1, math.ceil(b.need_value(g, c, other, T.worth(get)) - recv - 1e-9))
        return f'금화 {more}개를 더 주면 할게요.'

    def _ai_offers(self):
        """라운드 시작: AI 나라가 목표 카드에 모자란 자원을 가진 학생에게 바꾸자고 제안한다."""
        g = self.g
        studs = [n for n in self.order if n in g.students]
        if not studs:
            return
        got = Counter()
        for n in self._ai():
            b, c = self.brains[n], g.n[n]
            if not b.trade_on:
                continue
            done = False
            for m, q in b.wants(g, c):
                for s in studs:
                    if done or got[s] >= AI_OFFERS_PER_STUDENT:
                        continue
                    S = g.n[s]
                    spare = S.count(m) - (T.food_need(g.r) if m in T.FOOD else 0) - (1 if m == T.MAIN[s] else 0)
                    k = min(q, spare)
                    if k <= 0:
                        continue
                    want = Counter({m: k})
                    V = T.worth(want)
                    sur = b.surplus(g, c)
                    sur[m] = 0
                    give = Counter()
                    for r in sorted(T.RES, key=lambda x: (T.VALUE[x], x)):
                        while sur[r] > 0 and T.worth(give) + T.VALUE[r] <= V:
                            give[r] += 1; sur[r] -= 1
                    coins = V - T.worth(give)
                    if coins > b.spare_coins(g, c):
                        continue
                    if not give and coins <= 0:
                        continue
                    self.offer_seq += 1
                    self.offers[self.offer_seq] = {'id': self.offer_seq, 'round': g.r, 'from': n, 'to': s,
                                                   'give': dict(give), 'get': dict(want), 'coins': coins,
                                                   'status': 'pending', 'ai': True, 'note': ''}
                    got[s] += 1
                    done = True
                if done:
                    break

    def _respond(self, who, a):
        self._need('exchange')
        o = self.offers.get(a.get('offer'))
        if not o or o['to'] != who or o['status'] != 'pending':
            raise RuleError('답할 수 있는 제안이 아니에요.')
        if not a.get('accept'):
            o['status'] = 'rejected'
            return {'msg': '거절했어요.'}
        try:
            self.g.trade(o['from'], who, Counter(o['give']), Counter(o['get']), o['coins'])
        except RuleError as e:
            o['status'] = 'expired'
            raise RuleError(f'지금은 바꿀 수 없어요: {e}')
        o['status'] = 'accepted'
        if o['from'] not in self.g.students:
            self.brains[o['from']].choose(self.g, self.g.n[o['from']])
        nm = T.NAME_KO[o['from']]
        return {'msg': f'{nm}{josa(nm, "과", "와")} 바꿨어요.', 'accepted': True}

    # 무역 게시판(사용자 2026-12-12): 학생이 필요한 것·줄 수 있는 것을 올리면 AI 나라가 제안으로 답한다(신뢰도 기준)
    def _post(self, who, a):
        self._need('exchange')
        g = self.g
        need, give = self._bundle(a.get('need'), '필요한 것'), self._bundle(a.get('give'), '줄 수 있는 것')
        coins = a.get('coins', 0)
        if type(coins) is not int or not 0 <= coins <= 99:
            raise RuleError('금화는 0 이상 정수로 적어요.')
        cap = a.get('cap', T.BOARD_CAP)
        if type(cap) is not int or not 1 <= cap <= T.BOARD_CAP_MAX:
            raise RuleError(f'가치 상한은 1~{T.BOARD_CAP_MAX}로 정해요.')
        if not need:
            raise RuleError('필요한 자원을 골라요.')
        if not give and not coins:
            raise RuleError('줄 수 있는 자원이나 금화를 골라요.')
        if set(need) & set(give):
            raise RuleError('같은 자원을 찾으면서 줄 수는 없어요.')
        me = g.n[who]
        for r, q in give.items():
            if me.count(r) < q:
                raise RuleError(f'우리 창고에 {T.KO[r]}{josa(T.KO[r], "이", "가")} 모자라요.')
        if self.post_count[(who, g.r)] >= T.BOARD_POSTS:
            raise RuleError(f'게시판에는 한 라운드에 {T.BOARD_POSTS}번까지 올려요.')
        self.post_count[(who, g.r)] += 1
        self._drop_post(who)
        self.post_seq += 1
        post = {'id': self.post_seq, 'round': g.r, 'country': who, 'need': dict(need), 'give': dict(give), 'coins': coins, 'cap': cap, 'answers': []}
        self.posts[who] = post
        for n, out, get, pay in T.board_answers(g, self.brains, who, need, give, coins, self._ai(), cap):
            self.offer_seq += 1
            self.offers[self.offer_seq] = {'id': self.offer_seq, 'round': g.r, 'from': n, 'to': who, 'give': dict(out), 'get': dict(get),
                                           'coins': -pay, 'status': 'pending', 'ai': True, 'post': post['id'], 'note': ''}
            post['answers'].append(self.offer_seq)
        k = len(post['answers'])
        return {'msg': f'{k}개 나라가 답했어요. 받은 제안을 봐요.' if k else '지금은 답한 나라가 없어요. 줄 것을 늘려 보거나 직접 무역해요.',
                'post': post['id'], 'answers': k}

    def _drop_post(self, who):
        old = self.posts.pop(who, None)
        if old:
            for i in old['answers']:
                if self.offers[i]['status'] == 'pending':
                    self.offers[i]['status'] = 'cancelled'

    def _unpost(self, who, a):
        self._need('exchange')
        if who not in self.posts:
            raise RuleError('올린 글이 없어요.')
        self._drop_post(who)
        return {'msg': '게시판 글을 내렸어요.'}

    def _withdraw(self, who, a):
        o = self.offers.get(a.get('offer'))
        if not o or o['from'] != who or o['status'] != 'pending':
            raise RuleError('거둘 수 있는 제안이 아니에요.')
        o['status'] = 'withdrawn'
        return {'msg': '제안을 거뒀어요.'}

    # 카드·은행·구호
    def _buy(self, who, a):
        self._need('buy')
        card = self.g.buy(who, a.get('card'))
        nm = self._card_name(card)
        return {'msg': f'{nm}{josa(nm, "을", "를")} ' + ('펼쳤어요.' if card['kind'] == 'policy' else '지었어요.'), 'card': card['id']}

    def _reserve(self, who, a):
        self._need('buy')
        self.g.reserve(who, a.get('card'))
        return {'msg': '시설 자리를 찜했어요.'}

    def _aid(self, who, a):
        self._need('exchange', 'buy')
        self.g.aid(who)
        return {'msg': '식량 2개를 구호로 보냈어요.'}

    def _bank_buy(self, who, a):
        self._need('exchange', 'buy')
        r = a.get('res')
        if r not in T.RES:
            raise RuleError('자원을 골라요.')
        self.g.bank_buy(who, r)
        return {'msg': f'은행에서 {T.KO[r]} 1개를 샀어요.'}

    def _bank_sell(self, who, a):
        self._need('exchange', 'buy')
        r = a.get('res')
        if r not in T.RES:
            raise RuleError('자원을 골라요.')
        if not T.BANK_OPEN:
            raise RuleError('자원은 은행에 팔 수 없어요. 다른 나라와 무역해요.')
        self.g.bank_sell(who, r, 1)
        self.g.log.append({'round': self.g.r, 'type': 'bank_sell', 'who': who, 'res': r})
        return {'msg': f'{T.KO[r]} 1개를 은행에 팔았어요(+{T.BANK_SELL}금화).'}

    # ------------------------------------------------------------------ 보기
    def _recap(self):
        """막 끝난 라운드의 나라별 현황: 점수(+얻은 점수), 지은 시설·편 정책, 받은 타일, 식량, 무역한 나라 수."""
        g = self.g
        ev = [e for e in g.log[self.round_log_start:]]
        rows = []
        for n, c in g.n.items():
            bought = {e['card'] for e in ev if e['type'] == 'buy' and e['who'] == n}
            built = [{'name': self._card_name(x), 'kind': x['kind'], 'tier': x['tier']} for x in c.cards + c.policies if x['id'] in bought]
            tiles = [t['name'] for e in ev if e['type'] == 'tile' and n in e['who'] for t in c.tiles if t['key'] == e['tile']]
            partners = {e['b'] if e['a'] == n else e['a'] for e in ev if e['type'] == 'trade' and n in (e['a'], e['b'])}
            rows.append({'country': n, 'label': T.NAME_KO[n], 'student': n in g.students, 'evaluated': n in T.EVALUATED,
                         'points': c.points(), 'gain': c.points() - self.round_points.get(n, 0), 'built': built, 'tiles': tiles,
                         'life': bool(c.life_ok[-1]) if c.life_ok else True, 'partners': len(partners), 'coins': c.coins})
        return {'round': g.r, 'nations': rows}

    @staticmethod
    def _card_name(card):
        if card['kind'] == 'policy':
            return card['name']
        return T.facility_name(card)

    def _card_view(self, card, c=None):
        v = {'id': card['id'], 'kind': card['kind'], 'tier': card['tier'], 'name': self._card_name(card),
             'cost': dict(card['cost']), 'coins': card.get('coins', 0), 'points': card['points']}
        if card['kind'] == 'industry':
            v['prod'] = card['prod']
        else:
            v.update(key=card['key'], text=card['text'])
        if c is not None:
            cost, coins = self.g.card_price(c, card)
            miss = self.g.missing(c, card)
            v.update(price=dict(cost), missing=dict(miss), coins_short=max(0, coins - c.coins),
                     can_buy=self.g.can_pay(c, card) and not (card['kind'] == 'policy' and (len(c.policies) >= T.POLICY_MAX or c.has(card['key']))))
        return v

    def _trade_views(self, who=None):
        out = []
        for e in self.g.log[self.round_log_start:]:
            if e['type'] != 'trade' or who and who not in (e['a'], e['b']):
                continue
            legs = [{'seller': e['a'], 'buyer': e['b'], 'good': r, 'label': T.KO[r], 'gen': 1, 'qty': q} for r, q in e['give'].items()]
            legs += [{'seller': e['b'], 'buyer': e['a'], 'good': r, 'label': T.KO[r], 'gen': 1, 'qty': q} for r, q in e['get'].items()]
            cash = None
            if e['coins']:
                p, q = (e['a'], e['b']) if e['coins'] > 0 else (e['b'], e['a'])
                cash = {'payer': p, 'payee': q, 'amount': abs(e['coins'])}
            out.append({'channel': 'direct', 'legs': legs, 'cash': cash, 'tariff': None})
        return out

    def _tile_view(self, t, c=None):
        v = {'key': t['key'], 'name': t['name'], 'text': t['text'], 'points': T.TILE_POINTS}
        if c is not None:
            v['done'] = self.g._tile_ok(c, t['need'])
        return v

    def _common(self):
        g = self.g
        return {'rules': 'v2', 'round': g.r, 'rounds': T.ROUNDS, 'phase': self.phase, 'phase_label': PHASE_KO[self.phase],
                'students': sorted(g.students), 'countries': list(g.n),
                'names': dict(T.NAME_KO), 'goods': dict(T.KO), 'values': dict(T.VALUE),
                'food_need': T.food_need(g.r), 'food_plan': {r: T.food_need(r) for r in range(1, T.ROUNDS + 1)},
                'rule': {'cap': T.CAP, 'bank_open': T.BANK_OPEN, 'bank_markup': T.BANK_MARKUP, 'bank_sell': T.BANK_SELL, 'income': T.INCOME,
                         'target_points': T.TARGET_POINTS, 'reserve_max': T.RESERVE_MAX, 'policy_max': T.POLICY_MAX,
                         'tile_points': T.TILE_POINTS},
                'profiles': {n: {'main': T.MAIN[n], 'expand': None, 'focus': T.MAIN[n],
                                 'levels': {r: q for r, q in c.production().items() if q},
                                 'student': n in g.students, 'evaluated': n in T.EVALUATED} for n, c in g.n.items()},
                'world_trades': self._trade_views(),
                'tiles': [self._tile_view(t) for t in g.tiles],
                'deck_left': {str(t): len(g.decks[t]) for t in (1, 2, 3)},
                'events': [self._event_view(e) for e in g.log[self.round_log_start:] if e['type'] in ('buy', 'tile', 'aid')],
                'ai_level': self.ai, 'recap': self.recap}

    def _event_view(self, e):
        if e['type'] == 'buy':
            return {'type': 'buy', 'who': e['who'], 'card': e['card'], 'kind': 'policy' if e['card'].startswith('P') else 'industry'}
        if e['type'] == 'tile':
            return {'type': 'tile', 'who': list(e['who']), 'tile': e['tile']}
        return {'type': e['type'], 'who': e['who']}

    def view(self, n):
        g = self.g
        c = g.n[n]
        v = self._common()
        sc = g.score(n)
        v.update({
            'country': n, 'label': T.NAME_KO[n], 'is_student': n in g.students, 'main': T.MAIN[n],
            'coins': c.coins, 'stock': {r: c.count(r) for r in T.RES}, 'stock_total': c.total(),
            'production': {r: q for r, q in c.production().items() if q}, 'discount': dict(c.discount()),
            'table': {str(t): [self._card_view(x, c) for x in g.table[t]] for t in (1, 2, 3)},
            'policy_table': [self._card_view(x, c) for x in g.policy_table],
            'reserved': [self._card_view(x, c) for x in c.reserved],
            'cards': [self._card_view(x) for x in c.cards], 'policies': [self._card_view(x) for x in c.policies],
            'my_tiles': [self._tile_view(t) for t in c.tiles],
            'tile_progress': [self._tile_view(t, c) for t in g.tiles],
            'points': c.points(), 'life_ok': list(c.life_ok), 'aid': c.aid, 'park_left': c.park_left,
            'bank_bought': c.bank_bought, 'partners': sorted(c.partners), 'used_by_others': g.used_foreign[n],
            'bought_this_round': any(e['type'] == 'buy' and e['who'] == n for e in g.log[self.round_log_start:]),
            'score': sc,
            'offers': [dict(o) for o in self.offers.values() if n in (o['from'], o['to']) and o['round'] >= g.r - 1],
            'transactions_this_round': self._trade_views(n),
            'others': {m: {'coins': d.coins, 'stock': {r: d.count(r) for r in T.RES}, 'points': d.points(),
                           'cards': len(d.cards), 'policies': [p['key'] for p in d.policies]}
                       for m, d in g.n.items() if m != n},
            'results': self.results,
            'trust': {m: g.trust[(m, n)] for m in g.n if m != n and m not in g.students} if n in g.students else {},
            'trust_max': T.TRUST_MAX, 'board_cap': T.BOARD_CAP, 'board_cap_max': T.BOARD_CAP_MAX,
            'post': self.posts.get(n), 'posts_left': T.BOARD_POSTS - self.post_count[(n, g.r)],
            'board': [dict(p) for m, p in self.posts.items() if m != n],
        })
        return v

    def teacher_view(self):
        g = self.g
        v = self._common()
        rows = []
        for n, c in g.n.items():
            sc = g.score(n)
            rows.append({'country': n, 'label': T.NAME_KO[n], 'student': n in g.students, 'evaluated': n in T.EVALUATED,
                         'cash': c.coins, 'coins': c.coins, 'levels': {r: q for r, q in c.production().items() if q},
                         'stock': {r: c.count(r) for r in T.RES}, 'cards': len(c.cards), 'policies': len(c.policies),
                         'tiles': len(c.tiles), 'points': c.points(), 'life_ok': list(c.life_ok),
                         'partners': len(c.partners), 'score': sc if n in T.EVALUATED else None,
                         'invested_this_round': any(e['type'] == 'buy' and e['who'] == n for e in g.log[self.round_log_start:])})
        v.update({'seed': self.seed, 'nations': rows, 'log_length': len(self.log),
                  'market': [], 'pending_offers': sum(o['status'] == 'pending' and not o['ai'] for o in self.offers.values()),
                  'transactions_this_round': len(self._trade_views()), 'results': self.results})
        return v

    def _results(self):
        out = {}
        for n in T.EVALUATED:
            s = self.g.score(n)
            out[n] = {'label': T.NAME_KO[n], 'student': n in self.g.students, 'total': s['total'], 'grade': s['grade'],
                      'parts': {'dev': s['dev'], 'life': s['life'], 'trade': s['trade']},
                      'points': s['points'], 'cards': s['cards'], 'policies': s['policies'], 'tiles': s['tiles'],
                      'partners': s['partners'], 'used_by_others': s['used_by_others'], 'final_cash': s['coins']}
        return out


"""Classroom session for the #11 trade game: the validated v17 engine with student-controlled countries.

The economy is exactly sim_lib.make_game(seed, fee=1.0, l3_flat=True) (confirmed rules v1).
Students replace the AI's decisions for their countries only; production, settlement,
national operation, emergency purchase, prices and the AI countries are the original engine.

Round flow (core_engine.Game.run split into teacher-advanced phases):
  start      production, verify, AI investment plans, AI listings (order_actors 'listing')
  listing    students see the AI listings and list / cancel / reprice goods
             -> advance: demand snapshot, AI buy sweep 0
  trading    students buy from the market, make direct offers, list more
             -> advance: AI buy sweep 1, students' unsold listings return to stock,
                pending offers expire, settlement (food, electronics, operation, income)
  invest     students invest (once, R1-R7) and choose next round's focus industry
             -> advance: AI investment, focus, prices; next round or finished

With no students the call sequence is identical to core_engine.Game.run (tested).
Additions for human players (none of them changes an AI-only game):
  * A student's public listing is its consent to sell. AI countries buy it from the market
    only at or below the reference price (quote of that good and generation), and in their
    direct negotiation only at or below their negotiation ask, paying the student's price.
    AI countries never barter with a student automatically and never take unlisted stock.
  * A student's direct offer to an AI country is answered with the engine's own negotiation
    terms (seller ask = reference x (0.95 - trust concession), buyer pays at most reference,
    barter value ratio 0.75-1.33 with a real need on the AI side).
  * Students' unsold listings return to stock when trading closes each round.
  * The AI-only investment safeguards (cash reserve, household guard, next-cycle input
    check) do not block a student; the legal rules (R1-R7, once per round, cost, ore,
    machine generation, level < 4, expansion from R3) still apply.
"""
from __future__ import annotations

import dataclasses
import math
import random
from collections import Counter

import sim_lib as L
from reference_engine import GOODS, FOOD, DURABLES, PRICE

ORIGINAL = ('Tropia', 'Grainia', 'Oilia', 'Mechania', 'Mineria', 'Technia')
ADDED = ('Novia', 'Agrea', 'Ferria')
# Web-app export targets v2 (docs/webapp_human_play.md, applied 2026-11-20): P75 of human-style (H2)
# students in this web app, rounded up to 5G. SIM_TARGETS = simulator targets (final_validation.targets()).
TARGETS = {'Tropia': 255, 'Grainia': 205, 'Oilia': 425, 'Mechania': 155, 'Mineria': 330, 'Technia': 475}
SIM_TARGETS = {'Tropia': 205, 'Grainia': 155, 'Oilia': 340, 'Mechania': 235, 'Mineria': 315, 'Technia': 765}
NAME_KO = {'Tropia': '트로피아', 'Grainia': '그레니아', 'Oilia': '오일리아', 'Mechania': '메카니아',
           'Mineria': '미네리아', 'Technia': '테크니아', 'Novia': '노비아', 'Agrea': '아그레아', 'Ferria': '페리아'}
GOOD_KO = {'wheat': '밀', 'banana': '바나나', 'fuel': '연료', 'ore': '광물', 'machine': '기계', 'electronics': '전자제품'}
PHASE_KO = {'listing': '판매 등록', 'trading': '거래', 'invest': '투자·주력 선택', 'finished': '게임 끝'}
MAX_PRICE = 9999
MAX_QTY = 99


# ---- optional rule: world event cards (docs/RULES_v1.md section 10; off by default) --------------------
# One event per round R2-R8; the 7 kinds each appear once, order and targets from the room seed.
# An event changes only that round's production (ClassroomGame.base_quantity during production()).
# 6학년 2학기 사회 3단원 「지구촌 사람들」 2주제(교과서 140~151쪽)와 연결한 사건 카드(2026-11-30).
# 지구촌을 위협하는 문제 4가지(자원과 에너지 고갈, 생태계 파괴, 기후변화, 난민, 142쪽)와
# 지속가능한 미래를 위한 노력(국제기구·기업, 148~151쪽). 효과는 그 라운드 생산량만 바꾼다.
EVENT_KINDS = {
    'drought':  {'title': '기후변화: 가뭄', 'problem': '기후변화', 'targets': ('Tropia', 'Grainia', 'Agrea'), 'good': 'main', 'delta': -2,
                 'text': '{c}에 비가 오지 않아 땅이 말랐어요. 이번 라운드 {g}을(를) 2개 덜 만들어요.',
                 'cause': '화석 연료를 많이 쓰면 지구가 더워지고, 가뭄 같은 기상 이변이 잦아져요.',
                 'think': '가뭄이 든 나라의 식량이 모자라면 다른 나라에는 어떤 영향이 있을까요?', 'page': '교과서 142~143쪽'},
    'flood':    {'title': '기후변화: 홍수', 'problem': '기후변화', 'targets': ('*',), 'good': 'banana', 'delta': -1,
                 'text': '남쪽 바다에 큰비와 태풍이 몰려왔어요. 바나나를 만드는 나라는 모두 바나나를 1개씩 덜 만들어요.',
                 'cause': '바다가 따뜻해지면 태풍과 큰비가 더 세지고 잦아져요.',
                 'think': '한 지역의 홍수가 왜 멀리 떨어진 나라의 장바구니까지 바꿀까요?', 'page': '교과서 142~143쪽'},
    'depletion': {'title': '자원과 에너지 고갈', 'problem': '자원과 에너지 고갈', 'targets': ('Oilia',), 'good': 'fuel', 'delta': -1,
                 'text': '{c}의 오래된 유전에서 석유가 줄어들고 있어요. 이번 라운드 연료를 1개 덜 만들어요.',
                 'cause': '사람들이 자원을 많이 쓰면서 지구의 자원이 줄어들고 있어요.',
                 'think': '연료가 귀해지면 연료를 수입하는 나라는 무엇을 준비해야 할까요?', 'page': '교과서 142쪽'},
    'ecosystem': {'title': '생태계 파괴', 'problem': '생태계 파괴', 'targets': ('Mineria', 'Ferria'), 'good': 'ore', 'delta': -1,
                 'text': '{c}에서 광산을 마구 넓히다 숲과 동물의 집이 사라졌어요. 정부가 광산 일부를 닫아 이번 라운드 광물을 1개 덜 캐요.',
                 'cause': '자연환경을 무분별하게 개발하면 동식물이 살 곳이 사라져요.',
                 'think': '개발과 자연 보호 사이에서 우리 나라라면 어떻게 정할까요?', 'page': '교과서 142쪽'},
    'refugees': {'title': '분쟁과 난민', 'problem': '난민', 'targets': ('Novia', 'Agrea', 'Ferria'), 'good': 'main', 'delta': -2,
                 'text': '{c}에서 분쟁이 일어나 많은 사람이 고향을 떠났어요. 일할 사람이 줄어 이번 라운드 {g}을(를) 2개 덜 만들어요.',
                 'cause': '전쟁, 재난, 기후 등의 문제로 살던 곳을 떠나는 난민이 늘고 있어요.',
                 'think': '난민을 돕기 위해 국가와 국제기구(국제 연합 난민 기구)는 무엇을 할 수 있을까요?', 'page': '교과서 142·150쪽'},
    'aidfarm':  {'title': '국제기구의 농업 지원', 'problem': '지속가능한 미래를 위한 노력', 'targets': ('Tropia', 'Grainia', 'Agrea'), 'good': 'main', 'delta': 3,
                 'text': '국제기구가 {c}에 가뭄에 강한 씨앗과 물 아끼는 농사법을 알려 줬어요. 이번 라운드 {g}을(를) 3개 더 만들어요.',
                 'cause': '세계 여러 나라로 구성된 국제기구는 함께 해결해야 할 지구촌 문제에 힘을 모아요.',
                 'think': '국제기구가 없다면 이 나라는 혼자 문제를 해결할 수 있었을까요?', 'page': '교과서 150쪽'},
    'greentech': {'title': '친환경 기술 개발', 'problem': '지속가능한 미래를 위한 노력', 'targets': ('Technia', 'Novia'), 'good': 'electronics', 'delta': 1,
                 'text': '{c}의 기업이 자원을 적게 쓰는 전자제품 기술을 개발했어요. 이번 라운드 전자제품을 1개 더 만들어요.',
                 'cause': '기업은 자원을 적게 쓰고 오염을 줄이는 제품을 만들어 지속가능한 미래에 힘을 보태요.',
                 'think': '우리가 녹색 제품을 고르면 기업은 어떻게 달라질까요?', 'page': '교과서 149쪽'},
}
EVENT_ROUNDS = range(2, 9)


def make_events(seed, game):
    """{round: event} for R2-R8, deterministic from the seed."""
    rng = random.Random(int(seed) * 7919 + 11)
    kinds = list(EVENT_KINDS)
    rng.shuffle(kinds)
    out = {}
    for r, k in zip(EVENT_ROUNDS, kinds):
        e = EVENT_KINDS[k]
        target = rng.choice(e['targets'])
        good = game.cs[target].main if e['good'] == 'main' else e['good']
        out[r] = {'round': r, 'kind': k, 'title': e['title'], 'country': None if target == '*' else target,
                  'good': good, 'delta': e['delta'],
                  'text': e['text'].format(c=NAME_KO.get(target, ''), g=GOOD_KO[good]),
                  'problem': e['problem'], 'cause': e['cause'], 'think': e['think'], 'page': e['page']}
    return out


def total_score(m, n, targets=None):
    """Confirmed-rules total (= final_validation.total) with the web-app targets by default."""
    T = TARGETS if targets is None else targets
    x = m[n]
    main_up = x['main_ups'] >= 1
    well_cut = min(x['happy'] / 4, x['op_short'])
    return (x['score'] - x['econ_old'] + 20 * min(1, x['useful_export_noswap'] / T[n])
            - x['cap_old'] + (15 if main_up else 0) - well_cut)


def grade(t):
    return 'A' if t >= 90 else 'B' if t >= 80 else 'C' if t >= 60 else 'D'


# 학생 나라는 1·2라운드에 전자제품 정산을 하지 않는다(사용자 결정 2026-11-30, RULES_v1 4절).
# 1라운드에는 AI 나라가 거래 시작과 동시에 전자제품을 모두 사 가서 학생이 살 수 없었다. AI 나라는 그대로.
ELEC_FREE_ROUNDS = (1, 2)

# 학생용 추가 규칙(사용자 결정 2026-11-30, RULES_v1 11절). 모두 학생 나라가 낀 경우에만 작동한다(학생 0명이면 원래 엔진).
TARIFF = 0.10            # 관세: 물건을 산 나라 정부가 판 나라에게서 판매액의 10%를 걷는다(협정국끼리는 없음)
PORT_TARIFF = 0.05       # 항구 확장을 지은 나라의 수출에 붙는 관세
FTA_LIMIT, FTA_LIMIT_OFFICE, FTA_AI_TRUST = 2, 3, 20
CONTRACT_LIMIT, CONTRACT_LIMIT_PORT = 2, 3
CONTRACT_MARKUP, CONTRACT_BONUS, CONTRACT_ROUNDS, CONTRACT_TERM, CONTRACT_FAIL_TRUST = 1.25, 0.2, 7, 2, 10
FACILITIES = {
    'port': {'label': '항구 확장', 'cost': 70, 'text': '우리 수출에 붙는 관세가 절반(5%)이 되고, 계약을 3개까지 받아요.'},
    'office': {'label': '무역 사무소', 'cost': 50, 'text': '협정을 3개까지 맺고, 모든 나라와 신뢰도가 20 올라요.'},
    'park': {'label': '공원·병원', 'cost': 60, 'text': '다음 정산부터 라운드마다 만족도가 5 올라요(최대 100).'},
    'green': {'label': '재생 에너지 발전소', 'cost': 60, 'text': '우리 나라가 내는 오염이 절반이 되고, 지구촌 기여 60이 쌓여요. 대신 생산비가 25% 올라요.'},
    # 2026-12-03 정책 선택지 넓힘(사용자): 7장 중 3장
    'fairtrade': {'label': '공정 무역 인증', 'cost': 50, 'text': '일하는 사람에게 제값을 줘요. 생산비가 25% 오르지만, 다른 나라가 제값(기준 가격, 최고 1.1배)에 사 주고 계약 보너스가 2배가 돼요.'},
    'aidhub': {'label': '국제 협력 센터', 'cost': 50, 'text': '구호로 보낸 돈·식량이 지구촌 기여로 1.5배 쌓여요.'},
    'farmlab': {'label': '농업 연구소', 'cost': 70, 'text': '우리 나라가 만드는 밀·바나나가 라운드마다 1개씩 늘어요.'},
}
PARK_LIFT = 5
# 경영 카드 칸(사용자 결정 2026-12-03): 정책 카드 3칸 + 산업 투자 4칸 = 7칸. 투자 단계(1~7라운드)마다 카드 1장, 정책은 아무 라운드에나.
POLICY_SLOTS, INVEST_SLOTS = 3, 4
# 생산비(사용자 결정 2026-12-03 ③단계): 학생 나라는 물건 1개를 만들 때마다 기준 가격의 40%를 나라 돈으로 낸다.
PROD_COST_RATE = 0.4
PROD_COST = {k: max(1, round(v * PROD_COST_RATE)) for k, v in PRICE.items()}   # 밀·바나나 4, 광물 8, 연료 12, 기계 20, 전자제품 32
# 착한 정책의 대가(사용자 결정 2026-12-03 ④단계): 재생 에너지·공정 무역 카드를 붙인 나라는 생산비가 카드마다 25% 오른다.
CARD_COST_UP = {'green': 0.25, 'fairtrade': 0.25}
FAIRTRADE_OPEN, FAIRTRADE_MAX = 1.0, 1.1   # 공정 무역 제품: AI 사기 제안 처음 값(보통 0.9), AI가 받아 주는 최고 값(보통 1.0) × 기준 가격
FAIRTRADE_MULT, AIDHUB_MULT, FARMLAB_PLUS = 2, 1.5, 1
# 지구 오염 게이지·구호·지구촌 기여 점수(사용자 결정 2026-12-01, RULES_v1 12절, 사회 3단원 연결). 학생이 있을 때만.
POLLUTION_WEIGHT = {'fuel': 1.0, 'ore': 1.0, 'machine': 1.0, 'electronics': 1.0}   # 그 라운드에 만든 1개당
POLLUTION_SCALE = 0.6        # 게이지 = Σ(나라별 배출) × SCALE (아래 보정 기록 참고)
POLLUTION_RECOVER = 2        # 라운드마다 자연이 되살리는 양
POLLUTION_STAGES = (40, 70)  # 주의(기후변화 사건 추가), 위기(모든 나라 식량 −1, 만족도 −5)
CRISIS_HAPPY = 5
GREEN_CUT = 0.5              # 재생 에너지 발전소: 우리 나라 배출 절반
WWF_PER_POINT = 10           # 환경 단체 기여 10당 게이지 −1
CONTRIB_GOAL, CONTRIB_POINTS, URGENT_BONUS = 300, 10, 1.5
CONTRIB_INVEST = True        # 산업 투자·시설에 쓴 돈도 '지속가능 투자'로 기여에 쌓인다(2차 설계, docs/globe_check.md)
AID_ORGS = {
    'unhcr': {'label': '국제 연합 난민 기구(UNHCR)', 'text': '난민을 보호하고, 난민이 생활하는 데 필요한 물품, 의료, 교육 등을 제공해요.',
              'goods': ('wheat', 'banana'), 'urgent': ('난민',), 'page': '교과서 150쪽'},
    'wfp':   {'label': '세계 식량 계획(WFP)', 'text': '가뭄·홍수 같은 재난으로 식량이 모자란 사람들에게 식량을 나눠요.',
              'goods': ('wheat', 'banana'), 'urgent': ('기후변화',), 'page': '지도서 331쪽, 국제 연합 전문 기구'},
    'msf':   {'label': '국경 없는 의사회', 'text': '전쟁이나 질병, 자연재해 등으로 고통받는 사람들에게 차별 없이 의료를 제공해요.',
              'goods': (), 'urgent': ('난민', '기후변화'), 'page': '교과서 150쪽'},
    'wwf':   {'label': '세계 자연 기금', 'text': '생물 다양성을 보전하고 기후변화에 대응해요. 보낸 만큼 지구 오염 게이지가 내려가요.',
              'goods': (), 'urgent': ('생태계 파괴', '자원과 에너지 고갈'), 'page': '교과서 150쪽'},
}
STUDENT_START_BONUS = 200   # 학생 나라 시작 돈 +200G(사용자 결정 2026-11-30: 현금보다 목표 달성도가 기준이니 쓸 돈을 넉넉히)
LOAN_AMOUNTS, LOAN_RATE, LOAN_LATE, LOAN_TERM, LOAN_LAST_ROUND = (50, 100), 0.2, 0.1, 3, 6


class ClassroomGame(L.Emergency):
    """sim_lib.make_game(seed, fee=1.0, l3_flat=True) plus student hooks."""
    mult = 1.0
    l3_flat = True
    skip = ()
    no_invest = ()
    pairs = ()
    levelup_k = {}
    main_k = {}
    students = frozenset()

    event_prod = {}       # {(round, country or '*', good): delta} - world event cards (off = empty)
    _producing = False

    def __init__(self, seed, students=()):
        self.students = set(students)
        self.student_plan = {}
        self.student_focus = {}
        self._student_investing = None
        self.ftas = set()          # frozenset({a, b}) 무역 협정
        self.facilities = {}       # 나라 -> set(시설)
        self.tariff_log = []       # {round, collector, payer, amount}
        self.climate_prod = {}     # {(round, country, good): delta} 오염 게이지가 부른 기후변화
        self.policy_effects = {}   # 나라 -> Counter: 정책 카드가 지금까지 낸 효과(아낀 관세 G, 만족도, 줄인 오염)
        self.crisis_rounds = set() # 위기 단계였던 라운드(정산 때 만족도 −5)
        super().__init__(seed, mode='baseline', operating_profile='light')
        # 학생 나라 시작 돈: 처음부터 가진 돈으로 본다(시작 장부·자산 기준·현금 관찰 기록 모두 함께 올린다)
        for n in sorted(self.students):
            c = self.cs[n]; b = STUDENT_START_BONUS
            c.cash += b; c.start += b; self.initial_cash += b; self.initial_assets[n] += b
            if hasattr(self, 'last_cash_state') and n in self.last_cash_state:
                self.last_cash_state[n] = self._money(c)

    # --- tariffs and trade agreements (student countries only) -----------------------------
    def fta(self, a, b):
        return frozenset((a, b)) in self.ftas

    reserved = None   # Counter((나라, 물건)) AI가 학생에게 보낸 사기 제안만큼 '필요'를 잡아 둠(협상만 하는 거래, 학생 있을 때만)

    def need(self, c, g):
        n = super().need(c, g)
        if self.reserved:
            n = max(0, n - self.reserved.get((c.name, g), 0))
        return n

    def has(self, n, kind):
        return kind in self.facilities.get(n, ())

    def tariff_rate(self, seller, buyer):
        if seller == buyer or self.fta(seller, buyer) or not (seller in self.students or buyer in self.students):
            return 0
        return PORT_TARIFF if self.has(seller, 'port') else TARIFF

    def settle_transaction(self, legs, cash, channel, action_id):
        fresh = action_id not in self.applied
        ok = super().settle_transaction(legs, cash, channel, action_id)
        if ok and fresh and cash and self.students:
            buyer, seller, amount = cash
            rate = self.tariff_rate(seller, buyer)
            t = int(amount * rate + .5) if rate else 0
            full = int(amount * TARIFF + .5)   # 협정·항구 확장이 없을 때 냈을 관세(화면 표시용)
            if rate == PORT_TARIFF:   # 항구 확장 카드가 아낀 관세
                self.policy_effects.setdefault(seller, Counter())['port'] += full - t
            if t == 0 and seller != buyer and self.fta(seller, buyer) and (seller in self.students or buyer in self.students):
                # 협정국끼리는 관세가 없다: 아낀 돈만 기록(돈은 움직이지 않음)
                self.tariff_log.append({'round': self.r, 'collector': buyer, 'payer': seller, 'amount': 0,
                                        'saved': full, 'gross': amount, 'action': action_id, 'fta': True})
            if t > 0:
                # 산 나라 정부가 판 나라에게서 관세를 걷는다(돈은 두 나라 사이에서만 옮겨 간다)
                S, B = self.cs[seller], self.cs[buyer]
                t = min(t, S.cash)
                S.cash -= t; S.tax -= t; B.cash += t; B.tax += t   # 정부 사이 돈(관세)이라 세금 장부로
                self.tariff_log.append({'round': self.r, 'collector': buyer, 'payer': seller, 'amount': t,
                                        'saved': full - t, 'gross': amount, 'action': action_id})
        return ok

    # --- world event cards: change this round's production only ---------------------------
    def production(self):
        first = self.r not in self.produced_rounds
        self._producing = True
        try:
            done = super().production()
        finally:
            self._producing = False
        # machines are made to order (machine_quantity), so a higher cap would change nothing:
        # a machine event adds the units after production instead
        if first and self.event_prod:
            for (r, n, g), d in self.event_prod.items():
                if r == self.r and g == 'machine' and d > 0 and n in self.cs:
                    c = self.cs[n]
                    self.mint(c, 'machine', d, self.tech_for(c, 'machine'))
        return done

    def base_quantity(self, c, g, lv=None):
        q = super().base_quantity(c, g, lv)
        if self._producing and lv is None and self.event_prod and g != 'machine':
            d = self.event_prod.get((self.r, c.name, g), 0) + self.event_prod.get((self.r, '*', g), 0)
            if d:
                q = max(1, q + d)
        if self._producing and lv is None and self.climate_prod and g in FOOD:
            d = self.climate_prod.get((self.r, c.name, g), 0)
            if d:
                q = max(1, q + d)
        if self._producing and lv is None and g in FOOD and c.levels.get(g, 0) > 0 and self.has(c.name, 'farmlab'):
            q += FARMLAB_PLUS   # 농업 연구소(학생 나라만): 기후 피해·최소 1개를 따진 뒤에 더한다(늘 +1)
        return q

    # --- electronics settlement waived for student countries in rounds 1-2 ---------------
    def elec_free(self, c, r=None):
        return c.name in self.students and (self.r if r is None else r) in ELEC_FREE_ROUNDS

    def settle_round(self, c):
        free, park = self.elec_free(c), self.has(c.name, 'park')
        crisis = self.r in self.crisis_rounds
        if not (free or park or crisis) or (self.r, c.name) in self.settled:
            return super().settle_round(c)
        # 엔진 정산: 만족도 = 35 + 40×식량 + 25×전자제품 충족. 면제 라운드는 전자제품 충족을 1로 보고,
        # 필요 칸(need_slots, 무역 점수의 분모)에서도 뺀다. 가진 전자제품은 평소처럼 '사용'으로 기록된다.
        # 공원·병원은 만족도 +5(최대 100).
        want = math.ceil(self.pop() / 2)
        ids = sorted(self.ids(c, 'electronics'), key=lambda i: (-self.units[i].gen, i))[:want]
        eff = sum((1, .8, .6)[min(2, max(0, self.global_gen['electronics'] - self.units[i].gen))] for i in ids)
        lift = 25 * (1 - min(1, eff / want)) if free else 0
        ok = super().settle_round(c)
        if ok:
            if free:
                c.need_slots -= want
            if park:
                self.policy_effects.setdefault(c.name, Counter())['park'] += max(0, min(PARK_LIFT, 100 - c.happy))
            lift = min(lift + (PARK_LIFT if park else 0) - (CRISIS_HAPPY if crisis else 0), 100 - c.happy)
            lift = max(lift, -c.happy)
            if lift != 0:
                tax = lambda h: 10 + int(math.floor(h / 10 + .5))
                old = c.happy
                c.happy = round(old + lift, 6); c.happiness[-1] = c.happy
                diff = max(tax(c.happy) - tax(old), -c.cash)   # 위기 단계로 세금이 줄어도 돈이 0 아래로 가지 않게
                c.cash += diff; c.tax += diff; self.minted += diff
        return ok

    # --- student decisions replace AI decisions for student countries -------------------
    def plan(self, c):
        if c.name in self.students:
            if self._student_investing == c.name:
                key = (self.r, c.name)
                g = self.student_plan.get(key)
                self.plan_cache[key] = g
                return g
            return None
        return super().plan(c)

    def reserve(self, c):
        if self._student_investing == c.name:
            return 0
        return super().reserve(c)

    def prepare_orders(self, c):
        if c.name in self.students:
            return
        return super().prepare_orders(c)

    def buy_phase(self, c, sweep):
        if c.name in self.students:
            return
        return super().buy_phase(c, sweep)

    def invest(self, c, action_id=None):
        if c.name in self.students and self._student_investing != c.name:
            return False
        return super().invest(c, action_id)

    def choose_focus(self, c):
        if c.name in self.students:
            f = self.student_focus.get(c.name)
            if f in c.levels:
                c.focus = f
            return
        return super().choose_focus(c)

    # --- AI deals with a student only through what the student listed -----------------
    def negotiate(self, c, g, n, min_gen=1, budget=None, tag='direct'):
        # reference_engine.Game.negotiate, unchanged for AI sellers. A student seller is never
        # bartered with automatically; in the cash round its PUBLIC LISTING is its consent:
        # the AI buys listed units at the student's own price if that price is not above the
        # AI's negotiation ask (reference x (0.95 - trust concession)).
        if not self.opt.negotiations or not self.opt.trade_enabled or c.style == 'idle' or n <= 0:
            return 0
        budget = c.cash if budget is None else min(budget, c.cash)
        candidates = sorted([z for z in self.cs.values() if z is not c and z.style != 'idle'],
                            key=lambda z: self.noise(self.r, tag, c.name, g, z.name))
        for s in candidates:
            if s.name in self.students:
                continue
            supply = self.get_surplus(s, g, min_gen)
            if not supply:
                continue
            uid = supply[0]; ref = self.quote(g, self.units[uid].gen)
            for h in GOODS:
                if h == g or self.need(s, h) <= 0:
                    continue
                give = self.get_surplus(c, h)
                if not give:
                    continue
                hv = self.quote(h, self.units[give[0]].gen)
                for q in range(1, min(n, len(supply), 3) + 1):
                    k = max(1, int(math.floor(q * ref / hv + .5)))
                    if k > len(give) or k > self.need(s, h):
                        continue
                    ratio = k * hv / (q * ref)
                    if not .75 <= ratio <= 1.33:
                        continue
                    legs = [{'seller': s.name, 'buyer': c.name, 'ids': supply[:q]},
                            {'seller': c.name, 'buyer': s.name, 'ids': give[:k]}]
                    act = f'barter:{self.r}:{len(self.transactions)}'
                    if self.settle_transaction(legs, None, 'barter', act):
                        return q
        for s in candidates:
            if s.name in self.students:
                got = self._buy_student_listing(c, s, g, n, min_gen, budget)
                if got:
                    return got
                continue
            supply = self.get_surplus(s, g, min_gen)
            if not supply:
                continue
            uid = supply[0]; ref = self.quote(g, self.units[uid].gen)
            desired = self.round_price(ref * .8)  # noqa: F841 (kept from the reference)
            pair = tuple(sorted((s.name, c.name)))
            concession = .05 * min(1, self.trust[pair] / 60)
            ask = self.round_price(ref * (.95 - concession))
            self.counteroffers += 1
            qty = min(n, len(supply), budget // ask, c.cash // ask)
            if qty <= 0:
                continue
            act = f'direct:{self.r}:{len(self.transactions)}'
            if self.settle_transaction([{'seller': s.name, 'buyer': c.name, 'ids': supply[:qty]}],
                                       (c.name, s.name, qty * ask), 'direct', act):
                self.counter_accepted += 1; return qty
        return 0

    def _buy_student_listing(self, c, s, g, n, min_gen, budget):
        listed = sorted((o for o in self.orders.values() if o.seller == s.name and o.good == g and o.gen >= min_gen),
                        key=lambda o: (-o.gen, o.price, o.oid))
        pair = tuple(sorted((s.name, c.name)))
        for o in listed:
            ask = self.round_price(self.quote(g, o.gen) * (.95 - .05 * min(1, self.trust[pair] / 60)))
            if o.price > ask:
                continue
            qty = min(n, len(o.units), budget // o.price, c.cash // o.price)
            if qty <= 0:
                continue
            act = f'direct:{self.r}:{len(self.transactions)}'
            if self.settle_transaction([{'seller': s.name, 'buyer': c.name, 'ids': o.units[:qty]}],
                                       (c.name, s.name, qty * o.price), 'direct', act):
                return qty
        return 0

    def market_buy(self, c, g, n, budget, min_gen=1, tag='market'):
        # reference_engine.Game.market_buy, plus: a student's listing above the reference
        # price is not bought by an AI country (no effect when there are no students).
        if c.style == 'idle' or not self.opt.trade_enabled:
            return 0
        got = 0; spent = 0
        offers = sorted([o for o in self.orders.values() if o.good == g and o.gen >= min_gen and o.seller != c.name
                         and (o.seller not in self.students or o.price <= self.quote(g, o.gen))],
                        key=lambda o: (o.price, self.noise(self.r, tag, c.name, o.seller, o.oid)))
        for o in offers:
            if got >= n:
                break
            if o.oid not in self.orders:
                continue
            qty = min(n - got, len(o.units), c.cash // o.price, (budget - spent) // o.price)
            if qty <= 0:
                continue
            ids = o.units[:qty]; action = f'market:{self.r}:{len(self.transactions)}:{o.oid}:{c.name}'
            if self.settle_transaction([{'seller': o.seller, 'buyer': c.name, 'ids': ids}],
                                       (c.name, o.seller, qty * o.price), 'market', action):
                got += qty; spent += qty * o.price
        return got


class ActionError(Exception):
    pass


class Session:
    """One classroom game. All state changes go through apply(); the log replays exactly."""

    def __init__(self, seed, students, events=False, market=True, prod_cost=None):
        students = list(students)
        if len(set(students)) != len(students) or any(s not in ORIGINAL for s in students):
            raise ValueError('students must be distinct original countries')
        self.seed = int(seed)
        self.initial_students = list(students)
        self.g = ClassroomGame(self.seed, students)
        self.events_on = bool(events)
        self.events = make_events(self.seed, self.g) if self.events_on else {}
        self.g.event_prod = {(r, e['country'] or '*', e['good']): e['delta'] for r, e in self.events.items()}
        self.log = []
        self.offers = {}
        self.offer_seq = 0
        # 거래 방식(사용자 2026-12-03 2단계): market=False면 학생은 시장에 내놓거나 바로 사지 못하고 나라와 협상만 한다.
        # 시장은 AI 나라끼리 거래(엔진 그대로)와 학생이 보는 시세판으로만 남는다. 기본 True는 예전 방식(옛 검증 스크립트용).
        self.market_on = bool(market)
        # 생산비: 따로 정하지 않으면 협상만 하는 새 수업(market=False)에서 켜진다(예전 저장 수업은 그대로)
        self.prod_cost_on = (not self.market_on) if prod_cost is None else bool(prod_cost)
        self.prod_log = []                             # {round, country, due, paid, by_good}
        self.bids = {}                                 # (라운드, 산 나라, 판 나라, 물건) -> 흥정 횟수
        self.wants = {}; self.want_seq = 0             # 학생 의뢰서(협상만 하는 거래, 2026-12-04): 사고 싶은 물건·개수·개당 최고가
        self.invest_seq = 0
        self.contracts = {}; self.contract_seq = 0     # 납품 계약
        self.fta_offers = {}; self.fta_seq = 0         # 학생끼리 협정 제안
        self.loans = {}                                # 나라 -> 대출
        self.built_rounds = set()                      # (라운드, 나라): 시설을 지은 라운드(투자 1번을 씀)
        self.policy_cards = {}                         # 나라 -> [(카드, 장착한 라운드)] 정책 카드 칸 순서대로(3칸)
        self.invest_cards = {}                         # 나라 -> [(물건, 오른 레벨, 라운드)] 산업 투자 칸(4칸, 학생 나라만)
        self.pollution = 0.0                            # 지구 오염 게이지 0~100
        self.pollution_log = []                         # [{round, before, emitted, recovered, wwf, after, by: {나라: 배출}}]
        self.wwf_cut = 0.0                              # 이번 라운드 환경 단체 기여로 내린 양
        self.contrib = {}                               # 나라 -> 지구촌 기여량
        self.donations = []                             # {round, country, org, cash, good, qty, value, urgent}
        self.made_round = {}                            # 나라 -> 이번 라운드에 만든 물건 수
        self.phase = None
        self.results = None
        self.tx_round_start = 0
        self._begin_round(1)

    @classmethod
    def replay(cls, seed, students, log, events=False, market=True, prod_cost=None):
        s = cls(seed, students, events, market, prod_cost)
        for a in log:
            s.apply(a)
        return s

    # ------------------------------------------------------------------ phases
    def _begin_round(self, r):
        g = self.g
        g.r = r; g.round_useful = Counter()
        before = {n: Counter(c.produced) for n, c in g.cs.items()}
        g.production(); g.verify()
        self.made_round = {n: Counter({k: v - before[n].get(k, 0) for k, v in c.produced.items() if v - before[n].get(k, 0)})
                           for n, c in g.cs.items()}
        self._charge_production()
        if g.flag('budget_plans'):
            for c in g.cs.values():
                g.plan(c)
        # AI countries list first, so students see the AI prices when they set theirs.
        # (Same call order as core_engine.Game.run; student countries are skipped.)
        self.ai_listed = set()
        for c in g.order_actors('listing'):
            g.prepare_orders(c)
            if c.name not in g.students:
                self.ai_listed.add(c.name)
        self.tx_round_start = len(g.transactions)
        for o in self.fta_offers.values():
            if o['status'] == 'pending':
                o['status'] = 'expired'
        self._make_contracts()
        self.phase = 'listing'

    card_cost_on = True   # 실험용: False면 ④단계 카드 생산비 상승을 끈다

    def prod_unit_cost(self, n, good):
        """학생 나라 n이 물건 good 1개를 만드는 비용: 기준가 40% × (1 + 붙인 착한 정책 카드마다 25%)."""
        up = sum(v for k, v in CARD_COST_UP.items() if self.card_cost_on and self.g.has(n, k))
        return max(1, round(PRICE[good] * PROD_COST_RATE * (1 + up)))

    def _charge_production(self):
        """생산비: 학생 나라가 이번 라운드에 만든 물건마다 생산비를 낸다.
        돈이 모자라면 낼 수 있는 만큼만 만든다(사용자 결정 2026-12-03): 대표 산업이 아닌 물건부터, 비싼 것부터
        이번 라운드에 만든 물건을 '못 만든 것'으로 되돌린다(엔진 장부 created·produced도 함께 되돌림)."""
        g = self.g
        if not self.prod_cost_on or not g.students:
            return
        for n in sorted(g.students):
            c = g.cs[n]
            made = Counter(self.made_round.get(n, {}))
            if not made:
                continue
            unit = {k: self.prod_unit_cost(n, k) for k in made}
            due = sum(unit[k] * q for k, q in made.items())
            cut = Counter()
            if due > c.cash:
                fresh = sorted((u for u in g.units.values() if u.owner == n and u.born == g.r and u.order is None and not u.used
                                and u.uid in c.stock and made.get(u.good, 0) > 0),
                               key=lambda u: (u.good == c.main, -unit[u.good], -u.uid))
                for u in fresh:
                    if due <= c.cash:
                        break
                    c.stock.discard(u.uid); u.owner = None   # 만들지 못한 물건: 누구 것도 아니게(번호는 엔진 기록에 남겨 둠)
                    g.created[u.good] -= 1; c.produced[u.good] -= 1
                    made[u.good] -= 1; cut[u.good] += 1; due -= unit[u.good]
                made = +made
                self.made_round[n] = Counter(made)
            paid = min(due, c.cash)
            c.cash -= paid; c.tax -= paid; g.minted -= paid   # 나라 돈이 생산비로 나간다(시설 짓기와 같은 장부 처리)
            self.prod_log.append({'round': g.r, 'country': n, 'due': due, 'paid': paid,
                                  'by_good': {k: unit[k] * q for k, q in made.items()}, 'made': dict(made), 'cut': dict(+cut)})

    def production_view(self, n):
        if not self.prod_cost_on:
            return None
        mine = [x for x in self.prod_log if x['country'] == n]
        now = next((x for x in mine if x['round'] == self.g.r), None)
        up = sum(v for k, v in CARD_COST_UP.items() if self.card_cost_on and self.g.has(n, k))
        return {'rate': int(round(PROD_COST_RATE * (1 + up) * 100)), 'per_unit': {k: self.prod_unit_cost(n, k) for k in PRICE},
                'card_up': {k: int(v * 100) for k, v in CARD_COST_UP.items() if self.card_cost_on and self.g.has(n, k)},
                'round': now, 'total_paid': sum(x['paid'] for x in mine),
                'by_round': [{'round': x['round'], 'paid': x['paid'], 'due': x['due']} for x in mine]}

    def _end_listing(self):
        g = self.g
        for c in g.order_actors('listing'):  # a country handed to the AI during this phase
            if c.name not in g.students and c.name not in self.ai_listed:
                g.prepare_orders(c)
        g.demand_snapshot()
        self._ai_offers()   # 협상만 하는 거래: AI가 시장에서 사기 전에 학생 나라에 먼저 사기 제안(그만큼 필요를 잡아 둠)
        for c in g.order_actors('buy0'):
            g.buy_phase(c, 0)
        self.phase = 'trading'
        for w in self.wants.values():   # 판매 등록 때 올린 의뢰서: 거래가 시작되면 AI 나라가 답한다
            if w['status'] == 'open' and w['round'] == g.r:
                self._answer_want(w)

    def _end_trading(self):
        g = self.g
        for o in self.offers.values():   # 학생이 답하지 않은 AI 사기 제안은 끝내고, 잡아 둔 필요를 풀어 AI가 시장에서 산다
            if o['status'] == 'pending' and o.get('ai'):
                o['status'] = 'expired'; self._release(o)
        for sweep in range(1, g.opt.round_sweeps):
            for c in g.order_actors(f'buy{sweep}'):
                g.buy_phase(c, sweep)
        g.verify()
        for o in list(g.orders.values()):
            if o.seller in g.students:
                g.remove_order_ids(list(o.units))
        for o in self.offers.values():
            if o['status'] == 'pending':
                o['status'] = 'expired'
        for w in self.wants.values():   # 의뢰서는 그 라운드까지
            if w['status'] == 'open':
                w['status'] = 'closed'
        self._close_contracts()
        for c in g.cs.values():
            g.settle_round(c)
        self._repay_loans()
        self.phase = 'invest'

    def _end_invest(self):
        g = self.g
        r = g.r
        for c in g.order_actors('invest'):
            if c.name not in g.students:
                g.invest(c, action_id=f'invest:{r}:{c.name}')
        for c in g.cs.values():
            g.choose_focus(c); c.cash_rounds.append(c.cash)
        g.update_prices(); g.verify()
        g.round_history.append({'round': r, 'cash': {n: c.cash for n, c in g.cs.items()},
                                'listed': sum(len(o.units) for o in g.orders.values()),
                                'transactions': len(g.transactions)})
        self._pollute()
        if r == 9:
            self.phase = 'finished'
            self.results = self._results()
        else:
            self._plan_climate(r + 1)
            self._begin_round(r + 1)

    # ------------------------------------------------------------------ actions
    def apply(self, action):
        """Apply one action dict. Returns {'ok': bool, 'msg': str, ...}. Every call is logged."""
        self.log.append(action)
        try:
            out = self._dispatch(dict(action))
            self.g.verify()
            return {'ok': True, **(out or {})}
        except ActionError as e:
            return {'ok': False, 'msg': str(e)}
        except Exception as e:  # engine invariant broken: roll back by exact replay without it
            bad = self.log.pop()
            fresh = Session.replay(self.seed, self.initial_students, self.log, self.events_on, self.market_on, self.prod_cost_on)  # 사건 카드·거래 방식·생산비도 그대로
            self.__dict__.update(fresh.__dict__)
            return {'ok': False, 'msg': '처리 중 문제가 생겨 이 행동을 취소했어요.', 'error': repr(e)[:300],
                    'rejected_action': bad}

    def _dispatch(self, a):
        t = a.get('type')
        if t == 'advance':
            return self._advance()
        if t == 'set_controller':
            return self._set_controller(a.get('country'), a.get('mode'))
        if self.phase == 'finished':
            raise ActionError('게임이 끝났어요.')
        who = a.get('country')
        if who not in self.g.students:
            raise ActionError('학생이 맡은 나라가 아니에요.')
        c = self.g.cs[who]
        handler = {'list': self._list, 'cancel': self._cancel, 'reprice': self._reprice, 'buy': self._buy,
                   'offer': self._offer, 'respond': self._respond, 'withdraw': self._withdraw,
                   'invest': self._invest, 'focus': self._focus,
                   'contract_take': self._contract_take, 'contract_deliver': self._contract_deliver,
                   'fta_propose': self._fta_propose, 'fta_respond': self._fta_respond,
                   'build': self._build, 'loan': self._loan, 'donate': self._donate,
                   'bid': self._bid, 'counter': self._counter, 'want': self._want, 'unwant': self._unwant}.get(t)
        if handler is None:
            raise ActionError('알 수 없는 행동이에요.')
        return handler(c, a)

    def _advance(self):
        if self.phase == 'listing':
            self._end_listing()
        elif self.phase == 'trading':
            self._end_trading()
        elif self.phase == 'invest':
            self._end_invest()
        else:
            raise ActionError('게임이 끝났어요.')
        return {'msg': f'{self.g.r}라운드 {PHASE_KO[self.phase]} 단계', 'phase': self.phase, 'round': self.g.r}

    def _set_controller(self, country, mode):
        if country not in ORIGINAL or mode not in ('ai', 'student'):
            raise ActionError('나라 또는 방식이 올바르지 않아요.')
        if mode == 'ai':
            self.g.students.discard(country)
            for o in self.offers.values():
                if o['status'] == 'pending' and country in (o['from'], o['to']):
                    o['status'] = 'cancelled'
        else:
            self.g.students.add(country)
        return {'msg': f'{NAME_KO[country]}: {"AI" if mode == "ai" else "학생"}'}

    # helpers
    @staticmethod
    def _int(v, lo, hi, what):
        if type(v) is not int or not lo <= v <= hi:
            raise ActionError(f'{what}은(는) {lo}~{hi} 사이 정수여야 해요.')
        return v

    @staticmethod
    def _good(v):
        if v not in GOODS:
            raise ActionError('물건 종류가 올바르지 않아요.')
        return v

    def _gen(self, good, v):
        gen = 1 if v is None else v
        if good not in DURABLES and gen != 1:
            raise ActionError('기계·전자제품만 세대가 있어요.')
        return self._int(gen, 1, 3, '세대')

    def _free_ids(self, c, good, gen):
        return [i for i in self.g.ids(c, good) if self.g.units[i].gen == gen]

    def _need_phase(self, *phases):
        if self.phase not in phases:
            raise ActionError(f'지금은 {PHASE_KO[self.phase]} 단계라서 할 수 없어요.')

    # market
    def _list(self, c, a):
        self._need_phase('listing', 'trading')
        if not self.market_on:
            raise ActionError('시장에는 내놓을 수 없어요. 의뢰 게시판을 보고 그 나라와 협상해서 팔아요.')
        good = self._good(a.get('good')); gen = self._gen(good, a.get('gen'))
        qty = self._int(a.get('qty'), 1, MAX_QTY, '수량')
        price = self._int(a.get('price'), 1, MAX_PRICE, '가격')
        ids = self._free_ids(c, good, gen)
        if len(ids) < qty:
            raise ActionError(f'창고에 내놓을 수 있는 {GOOD_KO[good]}이(가) {len(ids)}개뿐이에요.')
        oid = self.g.make_order(c, ids[:qty], price)
        return {'msg': f'{GOOD_KO[good]} {qty}개를 개당 {price}G에 내놓았어요.', 'oid': oid}

    def _own_order(self, c, a):
        o = self.g.orders.get(a.get('oid'))
        if o is None or o.seller != c.name:
            raise ActionError('내 판매 목록에 없는 물건이에요.')
        return o

    def _cancel(self, c, a):
        self._need_phase('listing', 'trading')
        o = self._own_order(c, a)
        n = len(o.units); good = o.good
        self.g.remove_order_ids(list(o.units))
        return {'msg': f'{GOOD_KO[good]} {n}개를 창고로 되돌렸어요.'}

    def _reprice(self, c, a):
        self._need_phase('listing', 'trading')
        o = self._own_order(c, a)
        o.price = self._int(a.get('price'), 1, MAX_PRICE, '가격')
        return {'msg': f'{GOOD_KO[o.good]} 가격을 {o.price}G로 바꿨어요.'}

    def _buy(self, c, a):
        self._need_phase('trading')
        if not self.market_on:
            raise ActionError('시장은 시세판이에요. 그 나라와 협상해서 사요.')
        o = self.g.orders.get(a.get('oid'))
        if o is None:
            raise ActionError('이미 팔렸거나 없는 물건이에요.')
        if o.seller == c.name:
            raise ActionError('내 물건은 살 수 없어요.')
        qty = self._int(a.get('qty'), 1, MAX_QTY, '수량')
        if qty > len(o.units):
            raise ActionError(f'{len(o.units)}개만 남아 있어요.')
        cost = qty * o.price
        if c.cash < cost:
            raise ActionError(f'돈이 모자라요. {cost}G가 필요해요.')
        good, seller, price = o.good, o.seller, o.price
        act = f'smarket:{self.g.r}:{len(self.g.transactions)}:{o.oid}:{c.name}'
        if not self.g.settle_transaction([{'seller': seller, 'buyer': c.name, 'ids': o.units[:qty]}],
                                         (c.name, seller, cost), 'market', act):
            raise ActionError('거래가 처리되지 않았어요.')
        return {'msg': f'{NAME_KO[seller]}에서 {GOOD_KO[good]} {qty}개를 {cost}G에 샀어요.'}

    # direct offers
    def _side(self, v, label):
        if v is None:
            return None
        if not isinstance(v, dict):
            raise ActionError(f'{label} 물건 정보가 올바르지 않아요.')
        good = self._good(v.get('good'))
        return {'good': good, 'gen': self._gen(good, v.get('gen')),
                'qty': self._int(v.get('qty'), 1, MAX_QTY, '수량')}

    def _offer(self, c, a):
        self._need_phase('trading')
        to = a.get('to')
        if to not in self.g.cs or to == c.name:
            raise ActionError('거래할 나라를 다시 골라 주세요.')
        kind = a.get('kind')
        give = self._side(a.get('give'), '줄')
        get = self._side(a.get('get'), '받을')
        cash = a.get('cash')
        if kind == 'sell':
            if give is None or get is not None:
                raise ActionError('팔 물건만 정해 주세요.')
            cash = self._int(cash, 1, MAX_PRICE * MAX_QTY, '금액')
        elif kind == 'buy':
            if get is None or give is not None:
                raise ActionError('살 물건만 정해 주세요.')
            cash = self._int(cash, 1, MAX_PRICE * MAX_QTY, '금액')
        elif kind == 'barter':
            if give is None or get is None:
                raise ActionError('주고받을 물건을 모두 정해 주세요.')
            if give['good'] == get['good']:
                raise ActionError('같은 물건끼리는 바꿀 수 없어요.')
            # 물건+돈 맞거래(2026-12-03): cash_from = 'from'(제안한 나라가 돈을 더 얹음) | 'to'(상대가 돈을 더 얹음)
            cash = self._int(cash, 0, MAX_PRICE * MAX_QTY, '금액') if cash not in (None, '', 0) else 0
        else:
            raise ActionError('거래 종류가 올바르지 않아요.')
        self.offer_seq += 1
        oid = self.offer_seq
        offer = {'id': oid, 'round': self.g.r, 'from': c.name, 'to': to, 'kind': kind,
                 'give': give, 'get': get, 'cash': cash, 'status': 'pending', 'note': ''}
        if kind == 'barter' and cash:
            offer['cash_from'] = 'to' if a.get('cash_from') == 'to' else 'from'
        if not self.market_on and kind == 'buy' and to not in self.g.students:
            # AI가 시장(시세판)에 내놓은 물건이면 그 물건을 두고 흥정한다
            listed = [o for o in sorted(self.g.orders.values(), key=lambda o: (o.price, o.oid))
                      if o.seller == to and o.good == get['good'] and self.g.units[o.units[0]].gen == get['gen']]
            if sum(len(o.units) for o in listed) >= get['qty']:
                self.offer_seq -= 1
                return self._bid(c, {'oids': [o.oid for o in listed], 'qty': get['qty'], 'price': max(1, cash // get['qty'])})
        self._check_offer(offer, before=True)
        self.offers[oid] = offer
        if to in self.g.students:
            return {'msg': f'{NAME_KO[to]}에 제안을 보냈어요.', 'offer': oid}
        self._counter_cash = None
        ok, note = self._ai_answer(offer)
        offer['note'] = note
        if not ok:
            offer['status'] = 'rejected'
            out = {'msg': f'{NAME_KO[to]}: {note}', 'offer': oid, 'accepted': False}
            if self._counter_cash:   # AI의 반대 가격(전체 금액): 화면에서 '그 값에 하기'
                offer['counter'] = self._counter_cash; out['counter'] = self._counter_cash
            return out
        self._execute(offer)
        return {'msg': f'{NAME_KO[to]}이(가) 제안을 받아들였어요.', 'offer': oid, 'accepted': True}

    def _legs(self, o):
        """Units are chosen at execution time from each giver's free (unlisted) stock."""
        g = self.g
        a, b = g.cs[o['from']], g.cs[o['to']]
        legs = []
        if o['give']:
            ids = self._free_ids(a, o['give']['good'], o['give']['gen'])[:o['give']['qty']]
            legs.append({'seller': a.name, 'buyer': b.name, 'ids': ids})
        if o['get']:
            ids = self._free_ids(b, o['get']['good'], o['get']['gen'])[:o['get']['qty']]
            legs.append({'seller': b.name, 'buyer': a.name, 'ids': ids})
        return legs

    def _check_offer(self, o, before=False):
        g = self.g
        a, b = g.cs[o['from']], g.cs[o['to']]
        if o['give']:
            have = len(self._free_ids(a, o['give']['good'], o['give']['gen']))
            if have < o['give']['qty']:
                who = '내' if before else NAME_KO[a.name]
                raise ActionError(f'{who} 창고에 {GOOD_KO[o["give"]["good"]]}이(가) {have}개뿐이에요(판매 중인 물건 제외).')
        if o['get'] and b.name in g.students:
            have = len(self._free_ids(b, o['get']['good'], o['get']['gen']))
            if have < o['get']['qty']:
                raise ActionError(f'{NAME_KO[b.name]} 창고에 {GOOD_KO[o["get"]["good"]]}이(가) {have}개뿐이에요.')
        payer = a if o['kind'] == 'buy' else b if o['kind'] == 'sell' else None
        if o['kind'] == 'barter' and o.get('cash'):
            payer = a if o.get('cash_from') == 'from' else b
        if payer is not None and payer.name in g.students and payer.cash < o['cash']:
            raise ActionError(f'{NAME_KO[payer.name]}의 돈이 모자라요({o["cash"]}G 필요).')

    def _execute(self, o):
        g = self.g
        legs = self._legs(o)
        if o['kind'] == 'barter':
            channel = 'barter'
            cash = None
            if o.get('cash'):   # 물건+돈: 돈은 얹는 나라가 상대에게(엔진 점수는 다리가 둘이면 기준 가치로 센다)
                payer, payee = (o['from'], o['to']) if o.get('cash_from') == 'from' else (o['to'], o['from'])
                if g.cs[payer].cash < o['cash']:
                    raise ActionError(f'{NAME_KO[payer]}의 돈이 모자라요({o["cash"]}G 필요).')
                cash = (payer, payee, o['cash'])
        else:
            leg = legs[0]
            cash, channel = (leg['buyer'], leg['seller'], o['cash']), 'direct'
        act = f'offer:{g.r}:{o["id"]}'
        if not g.settle_transaction(legs, cash, channel, act):
            raise ActionError('거래가 처리되지 않았어요. 물건이나 돈이 모자랄 수 있어요.')
        o['status'] = 'accepted'

    def _ai_answer(self, o):
        """AI country answers a student's offer with the engine's own negotiation terms."""
        g = self.g
        s = g.cs[o['to']]; c = g.cs[o['from']]
        pair = tuple(sorted((s.name, c.name)))
        if o['kind'] in ('buy', 'barter'):
            want = o['get']
            supply = [i for i in g.get_surplus(s, want['good'], want['gen']) if g.units[i].gen == want['gen']]
            if len(supply) < want['qty']:
                return False, f'{GOOD_KO[want["good"]]}은(는) {len(supply)}개까지만 내줄 수 있어요.'
        if o['kind'] == 'buy':
            ref = g.quote(want['good'], want['gen'])
            concession = .05 * min(1, g.trust.get(pair, 0) / 60)
            ask = g.round_price(ref * (.95 - concession))
            if o['cash'] < ask * want['qty']:
                self._counter_cash = ask * want['qty']
                return False, f'개당 {ask}G 이상이면 팔게요(모두 {ask * want["qty"]}G).'
            return True, ''
        if o['kind'] == 'sell':
            give = o['give']
            need = g.need(s, give['good'])
            if need < give['qty']:
                return False, (f'{GOOD_KO[give["good"]]}이(가) 지금은 필요 없어요.' if need <= 0
                               else f'{GOOD_KO[give["good"]]}은(는) {need}개만 필요해요.')
            ref = g.quote(give['good'], give['gen'])
            if self.card_cost_on and c.name in g.students and g.has(c.name, 'fairtrade'):
                ref = g.round_price(ref * FAIRTRADE_MAX)   # 공정 무역 제품은 조금 더 주고 산다
            if o['cash'] > ref * give['qty']:
                self._counter_cash = ref * give['qty']
                return False, f'개당 {ref}G 이하면 살게요(모두 {ref * give["qty"]}G).'
            essentials = sum(max(0, g.food_need() - g.count(s, f)) * g.quote(f) for f in FOOD if f != give['good'])
            keep = essentials + (0 if give['good'] in FOOD else 15)
            if o['cash'] > max(0, s.cash - keep):
                return False, '지금은 돈이 부족해요.'
            return True, ''
        # barter
        give = o['give']
        need = g.need(s, give['good'])
        if need < give['qty']:
            return False, (f'{GOOD_KO[give["good"]]}이(가) 지금은 필요 없어요.' if need <= 0
                           else f'{GOOD_KO[give["good"]]}은(는) {need}개만 필요해요.')
        hv = g.quote(give['good'], give['gen']); ref = g.quote(want['good'], want['gen'])
        extra = o.get('cash') or 0   # 물건+돈: 얹은 돈을 그쪽 가치에 더한다
        mine = give['qty'] * hv + (extra if o.get('cash_from') == 'from' else 0)
        theirs = want['qty'] * ref + (extra if o.get('cash_from') == 'to' else 0)
        if extra and o.get('cash_from') == 'to':
            essentials = sum(max(0, g.food_need() - g.count(s, f)) * g.quote(f) for f in FOOD)
            if extra > max(0, s.cash - essentials - 15):
                return False, '지금은 돈을 더 얹을 여유가 없어요.'
        ratio = mine / theirs
        if ratio < .75:
            return False, '내가 주는 물건의 가치가 너무 적어요.'
        if ratio > 1.33:
            return False, '내가 주는 물건이 너무 많아요. 조금 줄여도 돼요.'
        return True, ''

    def _pending(self, a, who, field):
        o = self.offers.get(a.get('offer'))
        if o is None or o[field] != who.name:
            raise ActionError('해당 제안이 없어요.')
        if o['status'] != 'pending':
            raise ActionError('이미 끝난 제안이에요.')
        return o

    def _respond(self, c, a):
        self._need_phase('trading')
        o = self._pending(a, c, 'to')
        if not a.get('accept'):
            o['status'] = 'rejected'; self._release(o)
            return {'msg': '제안을 거절했어요.'}
        if o.get('ai') and o['kind'] == 'sell':
            return self._take_ai_sale(c, o, o['cash'])
        if o.get('ai') and self.g.cs[o['from']].cash < o['cash']:
            # 돈이 없어 거래 못 함: 제안을 닫고 잡아 둔 필요를 푼다(ActionError면 되돌려지므로 결과로 알린다)
            o['status'] = 'expired'; self._release(o)
            return {'msg': f'{NAME_KO[o["from"]]} 정부가 지금 {o["cash"]}G가 없어 제안이 없어졌어요.', 'accepted': False}
        self._check_offer(o)
        self._execute(o)
        self._release(o)
        return {'msg': f'{NAME_KO[o["from"]]}의 제안을 받아들였어요.'}

    # ---- 협상만 하는 거래(2026-12-03): 시세판 물건 흥정, AI가 먼저 보내는 사기 제안, 학생의 반대 가격
    BID_STEPS = 3   # AI가 시세판 물건 값을 깎아 주는 횟수(그 라운드, 그 나라·물건마다)

    def bid_floor(self, buyer, seller, listed):
        """AI가 시세판 물건을 더는 깎아 주지 않는 개당 값: 내놓은 값의 85%(신뢰도 60이면 80%)."""
        trust = self.g.trust.get(tuple(sorted((buyer, seller))), 0)
        return max(1, min(listed, int(listed * (.85 - .05 * min(1, trust / 60)))))

    def bid_price(self, listed, floor, k):
        """k번 흥정한 뒤 AI가 받아 주는 개당 값: 내놓은 값에서 바닥값까지 고르게 내려가고, 바닥값 위에서는 적어도 1G씩 내려간다."""
        p = listed
        for i in range(1, min(k, self.BID_STEPS) + 1):
            step = listed - round((listed - floor) * i / self.BID_STEPS)
            p = max(floor, min(p - 1, step))
        return p

    def _bid(self, c, a):
        """시세판(AI가 시장에 내놓은 물건)에 개당 값을 부른다. 내놓은 값 이상이면 바로, 아니면 AI가 반대 가격으로 흥정."""
        self._need_phase('trading')
        g = self.g
        oids = a.get('oids') or [a.get('oid')]
        orders = [g.orders[x] for x in oids if x in g.orders]
        if not orders:
            raise ActionError('이미 팔렸거나 없는 물건이에요.')
        seller, good = orders[0].seller, orders[0].good
        gen = g.units[orders[0].units[0]].gen
        if any(o.seller != seller or o.good != good or g.units[o.units[0]].gen != gen for o in orders):
            raise ActionError('같은 나라의 같은 물건만 한꺼번에 흥정할 수 있어요.')
        if seller == c.name:
            raise ActionError('내 물건은 살 수 없어요.')
        if seller in g.students:
            raise ActionError('학생 나라와는 협상 테이블에서 제안하세요.')
        units = [u for o in sorted(orders, key=lambda o: (o.price, o.oid)) for u in o.units]
        qty = self._int(a.get('qty'), 1, len(units), '수량')
        price = self._int(a.get('price'), 1, MAX_PRICE, '개당 값')
        listed = min(o.price for o in orders)
        floor = self.bid_floor(c.name, seller, listed)
        key = (g.r, c.name, seller, good)
        tries = self.bids.get(key, 0)
        need = self.bid_price(listed, floor, tries)   # 이번에 받아 줄 개당 값
        if price < need:
            tries += 1; self.bids[key] = tries
            counter = self.bid_price(listed, floor, tries)
            last = tries >= self.BID_STEPS or counter == floor
            note = f'더는 못 깎아요. 개당 {counter}G예요.' if last else f'개당 {counter}G면 팔게요.'
            return {'msg': f'{NAME_KO[seller]}: {note}', 'accepted': False, 'counter': counter * qty,
                    'counter_unit': counter, 'last': last}
        price = min(price, listed)   # 내놓은 값보다 더 부르면 내놓은 값으로
        cost = price * qty
        if c.cash < cost:
            raise ActionError(f'돈이 모자라요. {cost}G가 필요해요.')
        act = f'sbid:{g.r}:{len(g.transactions)}:{seller}:{c.name}'
        if not g.settle_transaction([{'seller': seller, 'buyer': c.name, 'ids': units[:qty]}], (c.name, seller, cost), 'direct', act):
            raise ActionError('거래가 처리되지 않았어요.')
        cut = listed - price
        return {'msg': f'{NAME_KO[seller]}에서 {GOOD_KO[good]} {qty}개를 {cost}G에 샀어요' + (f'(개당 {cut}G 깎음).' if cut else '.'),
                'accepted': True}

    def _ai_offers(self):
        """거래 단계 시작: AI 나라가 시장에서 못 구한 물건을 가진 학생 나라에 '사고 싶어요' 제안을 먼저 보낸다.
        개당 처음 값은 기준 가격의 90%, 학생이 반대 가격을 부르면 기준 가격까지는 받아 준다(_counter)."""
        g = self.g
        if self.market_on or not g.students:
            return
        made = Counter()
        studs = sorted(g.students)
        for n in sorted(g.cs):
            if n in g.students:
                continue
            s = g.cs[n]
            for gi, good in enumerate(GOODS):
                need = g.need(s, good)
                if need <= 0:
                    continue
                ref = g.quote(good, 1)
                essentials = sum(max(0, g.food_need() - g.count(s, f)) * g.quote(f) for f in FOOD if f != good)
                budget = max(0, s.cash - essentials - (0 if good in FOOD else 15))
                want = min(need, budget // ref if ref else need)
                k = (g.r + gi + sorted(g.cs).index(n)) % len(studs)   # 학생마다 고르게 돌아가며
                for st in studs[k:] + studs[:k]:
                    if want <= 0 or made[st] >= 6:
                        break
                    by_gen = Counter(g.units[i].gen for i in g.ids(g.cs[st], good))
                    if not by_gen:
                        continue
                    gen = max(by_gen, key=lambda x: (by_gen[x], -x))
                    unit_ref = g.quote(good, gen)
                    qty = min(want, by_gen[gen], max(0, budget // unit_ref) if unit_ref else want)
                    if qty <= 0:
                        continue
                    fair = self.card_cost_on and g.has(st, 'fairtrade')   # 공정 무역 제품은 제값부터
                    unit = max(1, g.round_price(unit_ref * (FAIRTRADE_OPEN if fair else .9)))
                    self.offer_seq += 1
                    self.offers[self.offer_seq] = {'id': self.offer_seq, 'round': g.r, 'from': n, 'to': st, 'kind': 'buy',
                                                   'give': None, 'get': {'good': good, 'gen': gen, 'qty': qty},
                                                   'cash': unit * qty, 'status': 'pending', 'note': '', 'ai': True,
                                                   'max_unit': g.round_price(unit_ref * FAIRTRADE_MAX) if fair else unit_ref,
                                                   'counters': 0, 'reserved': qty, 'fair': fair}
                    if g.reserved is None:
                        g.reserved = Counter()
                    g.reserved[(n, good)] += qty
                    made[st] += 1; want -= qty; budget -= unit_ref * qty

    def _release(self, o):
        if o.get('ai') and o.get('reserved'):
            k = (o['from'], o['get']['good'])
            self.g.reserved[k] = max(0, self.g.reserved.get(k, 0) - o['reserved'])
            o['reserved'] = 0

    def _counter(self, c, a):
        """AI가 보낸 사기 제안에 학생이 전체 값을 다시 부른다. 기준 가격 이하이고 AI 돈이 되면 받아 주고, 두 번 넘게 비싸면 철회."""
        self._need_phase('trading')
        o = self._pending(a, c, 'to')
        if not o.get('ai'):
            raise ActionError('AI 나라가 보낸 제안에만 값을 다시 부를 수 있어요.')
        cash = self._int(a.get('cash'), 1, MAX_PRICE * MAX_QTY, '금액')
        if o['kind'] == 'sell':   # 의뢰서에 온 '팔게요' 제안: 바닥값까지는 깎아 준다
            low = o['min_unit'] * o['give']['qty']
            if cash >= low:
                return self._take_ai_sale(c, o, min(cash, o['cash']))
            o['counters'] += 1
            if o['counters'] >= 2:
                o['status'] = 'rejected'; o['note'] = '너무 싸요'
                return {'msg': f'{NAME_KO[o["from"]]}: 그 값엔 못 팔아요.', 'accepted': False}
            o['note'] = f'개당 {o["min_unit"]}G까지'
            said = '더는 못 깎아요. ' if low >= o['cash'] else ''
            return {'msg': f'{NAME_KO[o["from"]]}: {said}개당 {o["min_unit"]}G(모두 {low}G)까지는 깎아 줄게요.' if not said
                    else f'{NAME_KO[o["from"]]}: {said}개당 {o["min_unit"]}G예요.', 'accepted': False, 'counter': low}
        top = o['max_unit'] * o['get']['qty']
        buyer = self.g.cs[o['from']]
        if cash <= top and buyer.cash >= cash:
            o['cash'] = cash
            self._check_offer(o)
            self._execute(o)
            self._release(o)
            return {'msg': f'{NAME_KO[o["from"]]}: 좋아요, {cash}G에 살게요.', 'accepted': True}
        o['counters'] += 1
        if o['counters'] >= 2:
            o['status'] = 'rejected'; o['note'] = '너무 비싸요'; self._release(o)
            return {'msg': f'{NAME_KO[o["from"]]}: 그 값엔 못 사요. 다른 나라를 알아볼게요.', 'accepted': False}
        o['note'] = f'개당 {o["max_unit"]}G까지'
        return {'msg': f'{NAME_KO[o["from"]]}: 개당 {o["max_unit"]}G(모두 {top}G)까지는 낼 수 있어요.', 'accepted': False,
                'counter': top}

    # ---- 학생 의뢰서(2026-12-04): 학생도 AI처럼 '사고 싶어요'를 올린다. 물건이 남는 AI 나라가 '팔게요' 제안으로 답한다.
    WANT_OPEN = 2       # 한 라운드에 열어 둘 수 있는 의뢰서
    WANT_ANSWERS = 3    # 의뢰서 하나에 답하는 AI 나라 수(싼 나라부터)

    def _want(self, c, a):
        self._need_phase('listing', 'trading')
        if self.market_on:
            raise ActionError('의뢰서는 협상만 하는 수업에서 써요. 시장에서 사 주세요.')
        good = self._good(a.get('good'))
        gen = self._gen(good, a.get('gen'))
        qty = self._int(a.get('qty'), 1, MAX_QTY, '수량')
        price = self._int(a.get('price'), 1, MAX_PRICE, '개당 값')
        mine = [w for w in self.wants.values() if w['country'] == c.name and w['status'] == 'open']
        if len(mine) >= self.WANT_OPEN:
            raise ActionError(f'의뢰서는 {self.WANT_OPEN}장까지 올릴 수 있어요. 하나를 내리고 올려 주세요.')
        if any(w['good'] == good and w['gen'] == gen for w in mine):
            raise ActionError('같은 물건 의뢰서가 이미 있어요.')
        if c.cash < price * qty:
            raise ActionError(f'돈이 모자라요. 모두 {price * qty}G가 필요해요.')
        self.want_seq += 1
        w = {'id': self.want_seq, 'round': self.g.r, 'country': c.name, 'good': good, 'gen': gen, 'qty': qty,
             'price': price, 'status': 'open', 'got': 0}
        self.wants[w['id']] = w
        if self.phase != 'trading':
            return {'msg': '의뢰서를 올렸어요. 거래가 시작되면 파는 나라가 답해요.', 'want': w['id']}
        n = self._answer_want(w)
        return {'msg': f'의뢰서를 올렸어요. {n}개 나라가 팔겠다고 했어요.' if n else '의뢰서를 올렸어요. 아직 팔겠다는 AI 나라가 없어요.',
                'want': w['id'], 'answers': n}

    def _unwant(self, c, a):
        self._need_phase('listing', 'trading')
        w = self.wants.get(a.get('want'))
        if w is None or w['country'] != c.name or w['status'] != 'open':
            raise ActionError('내릴 의뢰서가 없어요.')
        w['status'] = 'closed'
        self._close_want_offers(w, '의뢰서를 내렸어요')
        return {'msg': '의뢰서를 내렸어요.'}

    def _close_want_offers(self, w, note):
        for o in self.offers.values():
            if o.get('want') == w['id'] and o['status'] == 'pending':
                o['status'] = 'cancelled'; o['note'] = note

    def _sale_units(self, s, good, gen, oids=()):
        """AI 나라가 팔 수 있는 물건: 시세판에 내놓은 것(싼 주문부터) + 창고의 남는 것."""
        g = self.g
        ids = [u for oid in oids if oid in g.orders and g.orders[oid].seller == s.name for u in g.orders[oid].units]
        ids += [i for i in g.get_surplus(s, good, gen) if g.units[i].gen == gen and g.units[i].order is None and i not in ids]
        return ids

    def _answer_want(self, w):
        """의뢰서에 AI 나라가 답한다: 내놓은 값(없으면 시세)과 학생이 부른 값 사이, 흥정 바닥값 밑으로는 안 내려간다."""
        g = self.g
        if w['status'] != 'open':
            return 0
        left = w['qty'] - w['got']
        done = {o['from'] for o in self.offers.values() if o.get('want') == w['id']}
        cands = []
        for n in sorted(g.cs):
            if n in g.students or n in done:
                continue
            s = g.cs[n]
            listed = sorted((o for o in g.orders.values() if o.seller == n and o.good == w['good'] and g.units[o.units[0]].gen == w['gen']),
                            key=lambda o: (o.price, o.oid))
            ids = self._sale_units(s, w['good'], w['gen'], [o.oid for o in listed])
            if not ids:
                continue
            ask = min(o.price for o in listed) if listed else g.quote(w['good'], w['gen'])
            floor = self.bid_floor(w['country'], n, ask)
            unit = max(floor, min(ask, w['price']))
            cands.append((unit, n, min(left, len(ids)), [o.oid for o in listed], floor))
        cands.sort()
        for unit, n, qty, oids, floor in cands[:self.WANT_ANSWERS]:
            self.offer_seq += 1
            note = '의뢰서 보고 왔어요' if unit <= w['price'] else f'개당 {unit}G면 팔게요'
            self.offers[self.offer_seq] = {'id': self.offer_seq, 'round': g.r, 'from': n, 'to': w['country'], 'kind': 'sell',
                                           'give': {'good': w['good'], 'gen': w['gen'], 'qty': qty}, 'get': None,
                                           'cash': unit * qty, 'status': 'pending', 'note': note, 'ai': True,
                                           'want': w['id'], 'oids': oids, 'min_unit': floor, 'counters': 0}
        return len(cands[:self.WANT_ANSWERS])

    def _take_ai_sale(self, c, o, cash):
        """의뢰서에 온 AI의 '팔게요' 제안을 받아들인다(그사이 다른 나라에 팔렸으면 제안이 없어진다)."""
        g = self.g
        s = g.cs[o['from']]; give = o['give']
        ids = self._sale_units(s, give['good'], give['gen'], o.get('oids') or [])
        if len(ids) < give['qty']:
            o['status'] = 'expired'; o['note'] = '이미 다른 나라에 팔렸어요'
            return {'msg': f'{NAME_KO[s.name]}: 그사이 다른 나라에 팔렸어요.', 'accepted': False}
        if c.cash < cash:
            raise ActionError(f'돈이 모자라요. {cash}G가 필요해요.')
        act = f'want:{g.r}:{o["id"]}'
        if not g.settle_transaction([{'seller': s.name, 'buyer': c.name, 'ids': ids[:give['qty']]}], (c.name, s.name, cash), 'direct', act):
            raise ActionError('거래가 처리되지 않았어요.')
        o['cash'] = cash; o['status'] = 'accepted'
        w = self.wants.get(o.get('want'))
        if w and w['status'] == 'open':
            w['got'] += give['qty']
            if w['got'] >= w['qty']:
                w['status'] = 'done'; self._close_want_offers(w, '다른 나라와 거래했어요')
            else:   # 아직 모자라면 남은 제안의 개수를 줄인다
                for x in self.offers.values():
                    if x.get('want') == w['id'] and x['status'] == 'pending' and x['give']['qty'] > w['qty'] - w['got']:
                        unit = x['cash'] // x['give']['qty']; x['give']['qty'] = w['qty'] - w['got']; x['cash'] = unit * x['give']['qty']
        return {'msg': f'{NAME_KO[s.name]}에서 {GOOD_KO[give["good"]]} {give["qty"]}개를 {cash}G에 샀어요.', 'accepted': True}

    def _withdraw(self, c, a):
        self._need_phase('trading')
        o = self._pending(a, c, 'from')
        o['status'] = 'cancelled'
        return {'msg': '제안을 취소했어요.'}

    # investment and focus
    def invest_options(self, c):
        g = self.g
        out = []
        cands = [x for x, lv in c.levels.items() if lv < 4]
        if c.expand not in c.levels:
            cands.append(c.expand)
        for x in cands:
            lv = c.levels.get(x, 0)
            cost = g.upgrade_cost(c, x)
            ore, mg = g.upgrade_requirements(c, x)
            reasons = []
            if self.phase != 'invest':
                reasons.append('투자 단계가 아니에요')
            if g.r >= 8:
                reasons.append('투자는 7라운드까지만 할 수 있어요')
            if (g.r, c.name) in g.invested_rounds or (g.r, c.name) in self.built_rounds:
                reasons.append('이번 라운드에 이미 투자했어요')
            if c.name in g.students and self.free_slots(c.name, 'invest') <= 0:   # 산업 투자 칸 4개(사용자 2026-12-03)
                reasons.append(f'산업 투자 칸 {INVEST_SLOTS}개를 모두 썼어요')
            if x not in c.levels and g.r < 3:
                reasons.append('새 산업은 3라운드부터 시작할 수 있어요')
            if c.cash < cost:
                reasons.append(f'돈이 {cost - c.cash}G 모자라요')
            have_ore = g.count(c, 'ore')
            if have_ore < ore:
                reasons.append(f'광물이 {ore - have_ore}개 모자라요')
            if mg and not g.ids(c, 'machine', min_gen=mg):
                reasons.append(f'{mg}세대 이상 기계가 필요해요')
            out.append({'good': x, 'label': GOOD_KO[x], 'level': lv, 'next_level': lv + 1,
                        'new_industry': x not in c.levels, 'main': x == c.main, 'cost': cost,
                        'ore': ore, 'machine_gen': mg, 'ok': not reasons, 'reasons': reasons})
        return out

    def _invest(self, c, a):
        self._need_phase('invest')
        good = self._good(a.get('good'))
        opt = next((o for o in self.invest_options(c) if o['good'] == good), None)
        if opt is None:
            raise ActionError(f'{GOOD_KO[good]}에는 투자할 수 없어요.')
        if not opt['ok']:
            raise ActionError(' / '.join(opt['reasons']))
        g = self.g
        key = (g.r, c.name)
        g.student_plan[key] = good
        old_policy = g.policy
        self.invest_seq += 1
        g._student_investing = c.name
        g.policy = dataclasses.replace(old_policy, funded_development=False)
        try:
            ok = g.invest(c, action_id=f'sinvest:{g.r}:{c.name}:{self.invest_seq}')
        finally:
            g.policy = old_policy
            g._student_investing = None
        if not ok:
            raise ActionError('투자가 처리되지 않았어요.')
        lv = c.levels[good]
        if c.name in g.students:   # 산업 투자는 투자 칸(4칸)에 카드로 붙는다(사용자 2026-12-03)
            self.invest_cards.setdefault(c.name, []).append((good, lv, g.r))
        if CONTRIB_INVEST and g.students:
            self.contrib[c.name] = self.contrib.get(c.name, 0) + opt['cost']
        return {'msg': f'{GOOD_KO[good]} 산업을 레벨 {lv}(으)로 올렸어요({opt["cost"]}G).'}

    def _focus(self, c, a):
        self._need_phase('invest')
        good = self._good(a.get('good'))
        if good not in c.levels:
            raise ActionError('우리 나라가 생산하는 산업만 주력으로 고를 수 있어요.')
        self.g.student_focus[c.name] = good
        return {'msg': f'다음 라운드 주력 산업: {GOOD_KO[good]}'}

    # ------------------------------------------------------------------ contracts
    def _make_contracts(self):
        """라운드 시작: 학생 나라마다 AI 나라의 납품 계약 2장(우리가 만드는 식량·연료·광물, 기준가 1.25배, 2라운드 안, 완료 보너스)."""
        g = self.g; r = g.r
        if r > CONTRACT_ROUNDS or not g.students:
            return
        ai = [n for n in g.cs if n not in g.students]
        for n in sorted(g.students):
            c = g.cs[n]
            rng = random.Random(f'contract:{self.seed}:{r}:{n}')
            # 기계·전자제품은 주문 생산·장비라 창고에 쌓이지 않으니 계약에서 뺀다(식량·연료·광물만)
            goods = [x for x in sorted(c.levels, key=lambda x: (x != c.main, x)) if c.levels[x] > 0 and x not in DURABLES][:2]
            if not goods:
                continue
            if len(goods) == 1:
                goods = goods * 2
            buyers = ai[:]; rng.shuffle(buyers)
            used = set()
            for good in goods:
                gen = g.tech_for(c, good)
                qty = max(2, min(6, g.base_quantity(c, good)))
                price = g.round_price(g.quote(good, gen) * CONTRACT_MARKUP)
                bonus = max(5, int(qty * price * CONTRACT_BONUS + .5))
                buyer = next((b for b in buyers if b not in used and g.cs[b].cash >= qty * price + bonus), None)
                if buyer is None:
                    continue
                used.add(buyer)
                self.contract_seq += 1
                self.contracts[self.contract_seq] = {
                    'id': self.contract_seq, 'round': r, 'country': n, 'buyer': buyer, 'good': good, 'gen': gen,
                    'qty': qty, 'price': price, 'bonus': bonus, 'deadline': min(9, r + CONTRACT_TERM),
                    'delivered': 0, 'paid': 0, 'status': 'offer'}

    def contract_limit(self, n):
        return CONTRACT_LIMIT_PORT if self.g.has(n, 'port') else CONTRACT_LIMIT

    def _my_contract(self, c, a, status):
        k = self.contracts.get(a.get('id'))
        if k is None or k['country'] != c.name:
            raise ActionError('우리 나라 계약이 아니에요.')
        if k['status'] != status:
            raise ActionError({'offer': '이미 받았거나 끝난 계약이에요.', 'active': '진행 중인 계약이 아니에요.'}[status])
        return k

    def _contract_take(self, c, a):
        self._need_phase('listing', 'trading')
        k = self._my_contract(c, a, 'offer')
        active = sum(1 for x in self.contracts.values() if x['country'] == c.name and x['status'] == 'active')
        lim = self.contract_limit(c.name)
        if active >= lim:
            raise ActionError(f'계약은 동시에 {lim}개까지 받을 수 있어요.')
        k['status'] = 'active'
        return {'msg': f'{NAME_KO[k["buyer"]]}와 계약했어요: {k["deadline"]}라운드까지 {GOOD_KO[k["good"]]} {k["qty"]}개.'}

    def _contract_deliver(self, c, a):
        self._need_phase('trading')
        g = self.g
        k = self._my_contract(c, a, 'active')
        left = k['qty'] - k['delivered']
        qty = self._int(a.get('qty'), 1, left, '납품 수량')
        ids = [i for i in g.ids(c, k['good']) if g.units[i].gen >= k['gen']][:qty]
        if len(ids) < qty:
            raise ActionError(f'창고에 보낼 수 있는 {GOOD_KO[k["good"]]}이(가) {len(ids)}개뿐이에요(판매 중인 물건 제외).')
        done = qty == left
        extra = k['bonus'] * (FAIRTRADE_MULT - 1) if done and g.has(c.name, 'fairtrade') else 0   # 공정 무역 인증
        amount = qty * k['price'] + (k['bonus'] if done else 0) + extra
        b = g.cs[k['buyer']]
        if b.cash < amount:
            raise ActionError(f'{NAME_KO[b.name]} 정부가 지금 {amount}G가 없어요. 다음 라운드에 다시 보내 봐요.')
        before = c.cash
        act = f'contract:{g.r}:{k["id"]}:{k["delivered"]}'
        if not g.settle_transaction([{'seller': c.name, 'buyer': b.name, 'ids': ids}], (b.name, c.name, amount), 'direct', act):
            raise ActionError('납품이 처리되지 않았어요.')
        if extra:
            g.policy_effects.setdefault(c.name, Counter())['fairtrade'] += extra
        k['delivered'] += qty; k['paid'] += amount
        got = c.cash - before
        tax = amount - got
        if done:
            k['status'] = 'done'
        msg = (f'{NAME_KO[b.name]}에 {GOOD_KO[k["good"]]} {qty}개를 보냈어요. +{got}G'
               + (f'(관세 {tax}G 냄)' if tax else '')
               + (f' · 계약 완료! 보너스 {k["bonus"]}G 포함' if done else f' · {k["qty"] - k["delivered"]}개 남음'))
        return {'msg': msg}

    def _close_contracts(self):
        g = self.g
        for k in self.contracts.values():
            if k['status'] == 'offer' and k['round'] <= g.r:
                k['status'] = 'expired'
            elif k['status'] == 'active' and k['deadline'] <= g.r:
                k['status'] = 'failed'
                pair = tuple(sorted((k['country'], k['buyer'])))
                g.trust[pair] = max(0, g.trust.get(pair, 0) - CONTRACT_FAIL_TRUST)

    # ------------------------------------------------------------------ trade agreements
    def fta_limit(self, n):
        return FTA_LIMIT_OFFICE if self.g.has(n, 'office') else FTA_LIMIT

    def fta_partners(self, n):
        return sorted(m for p in self.g.ftas if n in p for m in p if m != n)

    def _fta_room(self, n):
        if len(self.fta_partners(n)) >= self.fta_limit(n):
            raise ActionError(f'{NAME_KO[n]}은(는) 협정을 {self.fta_limit(n)}개까지 맺을 수 있어요.')

    def _fta_propose(self, c, a):
        g = self.g
        to = a.get('to')
        if to not in g.cs or to == c.name:
            raise ActionError('협정할 나라를 다시 골라 주세요.')
        if g.fta(c.name, to):
            raise ActionError('이미 협정을 맺은 나라예요.')
        self._fta_room(c.name)
        if to in g.students:
            self._fta_room(to)
            if any(o['status'] == 'pending' and {o['from'], o['to']} == {c.name, to} for o in self.fta_offers.values()):
                raise ActionError('이미 협정 제안이 오가고 있어요.')
            self.fta_seq += 1
            self.fta_offers[self.fta_seq] = {'id': self.fta_seq, 'round': g.r, 'from': c.name, 'to': to, 'status': 'pending'}
            return {'msg': f'{NAME_KO[to]}에 무역 협정을 제안했어요.'}
        t = g.trust.get(tuple(sorted((c.name, to))), 0)
        if t < FTA_AI_TRUST:
            return {'msg': f'{NAME_KO[to]}: 신뢰도가 {t}예요. {FTA_AI_TRUST} 이상이면 협정을 맺을게요(직접 거래·계약을 하면 라운드마다 10씩 올라요).',
                    'accepted': False}
        g.ftas.add(frozenset((c.name, to)))
        return {'msg': f'{NAME_KO[to]}와 무역 협정을 맺었어요! 이제 서로 관세가 없어요.', 'accepted': True}

    def _fta_respond(self, c, a):
        o = self.fta_offers.get(a.get('id'))
        if o is None or o['to'] != c.name or o['status'] != 'pending':
            raise ActionError('해당 협정 제안이 없어요.')
        if not a.get('accept'):
            o['status'] = 'rejected'
            return {'msg': '협정 제안을 거절했어요.'}
        self._fta_room(c.name); self._fta_room(o['from'])
        o['status'] = 'accepted'
        self.g.ftas.add(frozenset((c.name, o['from'])))
        return {'msg': f'{NAME_KO[o["from"]]}와 무역 협정을 맺었어요! 이제 서로 관세가 없어요.'}

    # ------------------------------------------------------------------ facilities
    def facility_options(self, c):
        g = self.g
        out = []
        for kind, f in FACILITIES.items():
            reasons = []
            built = g.has(c.name, kind)
            if built:
                reasons.append('이미 지었어요')
            if self.phase != 'invest':
                reasons.append('투자 단계가 아니에요')
            if g.r >= 8:
                reasons.append('7라운드까지만 지을 수 있어요')
            if (g.r, c.name) in g.invested_rounds or (g.r, c.name) in self.built_rounds:
                reasons.append('이번 라운드에 이미 투자했어요')
            if c.cash < f['cost']:
                reasons.append(f'돈이 {f["cost"] - c.cash}G 모자라요')
            if not built and self.free_slots(c.name, 'policy') <= 0:
                reasons.append(f'정책 카드 칸 {POLICY_SLOTS}개를 모두 썼어요')
            out.append({'kind': kind, 'label': f['label'], 'cost': f['cost'], 'text': f['text'], 'built': built,
                        'ok': not reasons, 'reasons': reasons})
        return out

    def _build(self, c, a):
        self._need_phase('invest')
        g = self.g
        opt = next((o for o in self.facility_options(c) if o['kind'] == a.get('kind')), None)
        if opt is None:
            raise ActionError('지을 수 있는 시설이 아니에요.')
        if not opt['ok']:
            raise ActionError(' / '.join(opt['reasons']))
        cost = opt['cost']
        c.cash -= cost; c.tax -= cost; g.minted -= cost   # 나라 돈이 시설로 나간다(긴급 조달과 같은 장부 처리)
        g.facilities.setdefault(c.name, set()).add(opt['kind'])
        self.policy_cards.setdefault(c.name, []).append((opt['kind'], g.r))
        self.built_rounds.add((g.r, c.name))
        if opt['kind'] == 'green' or CONTRIB_INVEST:
            self.contrib[c.name] = self.contrib.get(c.name, 0) + cost
        if opt['kind'] == 'office':
            for m in g.cs:
                if m != c.name:
                    pair = tuple(sorted((c.name, m)))
                    g.trust[pair] = min(100, g.trust.get(pair, 0) + 20)
        return {'msg': f'정책 카드 「{opt["label"]}」을(를) 장착했어요({cost}G). {opt["text"]}'}

    def free_slots(self, n, kind='policy'):
        if kind == 'invest':
            return INVEST_SLOTS - len(self.invest_cards.get(n, []))
        return POLICY_SLOTS - len(self.policy_cards.get(n, []))

    def policy_view(self, n):
        """경영 카드 칸: 정책 카드 3칸 + 산업 투자 4칸, 카드마다 지금까지 낸 효과."""
        g = self.g
        cards = self.policy_cards.get(n, [])
        slots = [{'open': True, 'card': c[0], 'since': c[1], 'label': FACILITIES[c[0]]['label']} if c else {'open': True, 'card': None}
                 for c in (cards + [None] * POLICY_SLOTS)[:POLICY_SLOTS]]
        inv = self.invest_cards.get(n, [])
        islots = [{'card': 'invest', 'good': c[0], 'level': c[1], 'since': c[2], 'label': f'{GOOD_KO[c[0]]} 산업 Lv.{c[1]}'} if c else {'card': None}
                  for c in (inv + [None] * INVEST_SLOTS)[:INVEST_SLOTS]]
        eff = g.policy_effects.get(n, Counter())
        return {'slots': slots, 'invest_slots': islots,
                'effects': {'port': eff.get('port', 0), 'park': eff.get('park', 0), 'green': round(eff.get('green', 0), 1),
                            'fairtrade': eff.get('fairtrade', 0), 'aidhub': round(eff.get('aidhub', 0), 1)},
                'free': max(0, self.free_slots(n)), 'free_invest': max(0, self.free_slots(n, 'invest'))}

    # ------------------------------------------------------------------ loans
    def loan_view(self, c):
        g = self.g
        k = self.loans.get(c.name)
        active = k if k and k['status'] == 'active' else None
        reason = ('지금 갚을 대출이 있어요' if active else '게임이 끝났어요' if self.phase == 'finished'
                  else f'대출은 {LOAN_LAST_ROUND}라운드까지만 받을 수 있어요' if g.r > LOAN_LAST_ROUND else '')
        return {'active': dict(active) if active else None, 'last': dict(k) if k and not active else None,
                'options': [{'amount': x, 'repay': int(x * (1 + LOAN_RATE) + .5), 'due_round': g.r + LOAN_TERM}
                            for x in LOAN_AMOUNTS],
                'ok': not reason, 'reason': reason, 'rate': int(LOAN_RATE * 100), 'late': int(LOAN_LATE * 100),
                'term': LOAN_TERM}

    def _loan(self, c, a):
        g = self.g
        v = self.loan_view(c)
        if not v['ok']:
            raise ActionError(v['reason'])
        amount = a.get('amount')
        if amount not in LOAN_AMOUNTS:
            raise ActionError('대출은 50G 또는 100G예요.')
        c.cash += amount; c.tax += amount; g.minted += amount
        due = int(amount * (1 + LOAN_RATE) + .5)
        self.loans[c.name] = {'amount': amount, 'due': due, 'due_round': g.r + LOAN_TERM, 'paid': 0,
                              'taken': g.r, 'status': 'active'}
        return {'msg': f'{amount}G를 빌렸어요. {g.r + LOAN_TERM}라운드 거래가 끝날 때 {due}G를 갚아요.'}

    def _repay_loans(self):
        g = self.g
        for n, k in self.loans.items():
            if k['status'] != 'active' or k['due_round'] > g.r:
                continue
            c = g.cs[n]
            pay = min(k['due'], c.cash)
            c.cash -= pay; c.tax -= pay; g.minted -= pay
            k['paid'] += pay
            left = k['due'] - pay
            if left <= 0:
                k['status'] = 'paid'; k['due'] = 0
            elif g.r < 9:
                k['due'] = int(left * (1 + LOAN_LATE) + .5); k['due_round'] = g.r + 1   # 못 갚은 돈에 10%가 붙어 다음 라운드로
            else:
                k['status'] = 'unpaid'; k['due'] = left

    # ------------------------------------------------------------------ pollution gauge
    def stage(self, level=None):
        lv = self.pollution if level is None else level
        return 2 if lv >= POLLUTION_STAGES[1] else 1 if lv >= POLLUTION_STAGES[0] else 0

    def emission(self, n):
        g = self.g
        e = sum(POLLUTION_WEIGHT.get(k, 0) * v for k, v in self.made_round.get(n, {}).items())
        return e * (GREEN_CUT if g.has(n, 'green') else 1)

    def _pollute(self):
        """라운드 끝: 모든 나라가 이번 라운드에 만든 연료·광물·기계·전자제품만큼 게이지가 오르고, 자연이 조금 되살린다."""
        g = self.g
        if not g.students:
            return
        by = {n: round(self.emission(n) * POLLUTION_SCALE, 2) for n in g.cs}
        for n in g.cs:
            if g.has(n, 'green'):   # 재생 에너지 발전소 카드가 줄인 오염(절반)
                g.policy_effects.setdefault(n, Counter())['green'] += round(by[n] / GREEN_CUT * (1 - GREEN_CUT), 2)
        before = self.pollution
        emitted = sum(by.values())
        self.pollution = max(0.0, min(100.0, before + emitted - POLLUTION_RECOVER))
        self.pollution_log.append({'round': g.r, 'before': round(before, 1), 'emitted': round(emitted, 1),
                                   'recovered': POLLUTION_RECOVER, 'wwf': round(self.wwf_cut, 1),
                                   'after': round(self.pollution, 1), 'by': by})
        self.wwf_cut = 0.0

    def _plan_climate(self, r):
        """다음 라운드 생산 전: 주의 단계면 한 나라 식량 −1(시드로 정함), 위기 단계면 모든 나라 식량 −1과 정산 때 만족도 −5."""
        g = self.g
        if not g.students:
            return
        st = self.stage()
        if st >= 1:
            rng = random.Random(f'climate:{self.seed}:{r}')
            n = rng.choice(sorted(g.cs))
            food = max((f for f in FOOD if g.cs[n].levels.get(f, 0) > 0), key=lambda f: g.cs[n].levels[f], default=None)
            if food:
                g.climate_prod[(r, n, food)] = g.climate_prod.get((r, n, food), 0) - 1
        if st >= 2:
            for n, c in g.cs.items():
                for f in FOOD:
                    if c.levels.get(f, 0) > 0:
                        g.climate_prod[(r, n, f)] = g.climate_prod.get((r, n, f), 0) - 1
            g.crisis_rounds.add(r)

    def pollution_view(self, n=None):
        g = self.g
        if not g.students:
            return None
        nxt = sorted({(k[1], k[2]): v for k, v in g.climate_prod.items() if k[0] == g.r}.items())
        return {'level': round(self.pollution, 1), 'stage': self.stage(), 'stages': list(POLLUTION_STAGES),
                'recover': POLLUTION_RECOVER, 'history': [{'round': x['round'], 'after': x['after'], 'emitted': x['emitted']} for x in self.pollution_log],
                'climate_now': [{'country': c, 'label': NAME_KO[c], 'good': f, 'delta': d} for (c, f), d in nxt],
                'crisis_now': g.r in g.crisis_rounds,
                'mine_last': (self.pollution_log[-1]['by'].get(n) if self.pollution_log and n else None),
                'green': g.has(n, 'green') if n else None}

    # ------------------------------------------------------------------ aid and contribution
    def urgent(self, org):
        e = self.events.get(self.g.r) if self.events_on else None
        return bool(e and e.get('problem') in AID_ORGS[org]['urgent'])

    def contrib_points(self, n):
        return CONTRIB_POINTS * min(1, self.contrib.get(n, 0) / CONTRIB_GOAL)

    def _donate(self, c, a):
        self._need_phase('listing', 'trading', 'invest')
        g = self.g
        org = a.get('org')
        if org not in AID_ORGS:
            raise ActionError('구호 단체를 다시 골라 주세요.')
        o = AID_ORGS[org]
        good = a.get('good')
        if good:
            if good not in o['goods']:
                raise ActionError(f'{o["label"]}에는 돈{"이나 식량" if o["goods"] else ""}을 보낼 수 있어요.')
            qty = self._int(a.get('qty'), 1, MAX_QTY, '수량')
            have = len(g.ids(c, good))
            if have < qty:
                raise ActionError(f'창고에 보낼 수 있는 {GOOD_KO[good]}이(가) {have}개뿐이에요(판매 중인 물건 제외).')
            g.consume(c, good, qty, 'aid')
            value, cash = qty * g.quote(good), 0
        else:
            cash = self._int(a.get('cash'), 1, MAX_PRICE * MAX_QTY, '금액')
            if c.cash < cash:
                raise ActionError(f'돈이 모자라요. 지금 {c.cash}G예요.')
            c.cash -= cash; c.tax -= cash; g.minted -= cash   # 나라 밖 단체로 나가는 돈
            value, qty = cash, 0
        urgent = self.urgent(org)
        pts = value * (URGENT_BONUS if urgent else 1)
        if g.has(c.name, 'aidhub'):   # 국제 협력 센터
            g.policy_effects.setdefault(c.name, Counter())['aidhub'] += round(pts * (AIDHUB_MULT - 1), 1)
            pts *= AIDHUB_MULT
        self.contrib[c.name] = self.contrib.get(c.name, 0) + pts
        cut = 0.0
        if org == 'wwf':
            cut = min(self.pollution, pts / WWF_PER_POINT)
            self.pollution -= cut; self.wwf_cut += cut
        e = self.events.get(g.r) if self.events_on else None
        if urgent and e and e.get('country') and e['country'] != c.name:
            pair = tuple(sorted((c.name, e['country'])))
            g.trust[pair] = min(100, g.trust.get(pair, 0) + 10)
        self.donations.append({'round': g.r, 'country': c.name, 'org': org, 'cash': cash, 'good': good, 'qty': qty,
                               'value': value, 'points': round(pts, 1), 'urgent': urgent})
        what = f'{GOOD_KO[good]} {qty}개' if good else f'{cash}G'
        return {'msg': f'{o["label"]}에 {what}을(를) 보냈어요. 지구촌 기여 +{round(pts)}{" (긴급 요청 1.5배)" if urgent else ""}'
                       + (f' · 오염 게이지 −{cut:.1f}' if cut else '') + f' · 기여 점수 {self.contrib_points(c.name):.1f}/{CONTRIB_POINTS}점'}

    def aid_view(self, n):
        g = self.g
        if not g.students:
            return None
        mine = [d for d in self.donations if d['country'] == n]
        return {'orgs': [{'id': k, 'label': o['label'], 'text': o['text'], 'goods': list(o['goods']), 'urgent': self.urgent(k),
                          'page': o['page']} for k, o in AID_ORGS.items()],
                'contrib': round(self.contrib.get(n, 0), 1), 'goal': CONTRIB_GOAL, 'points': round(self.contrib_points(n), 2),
                'max_points': CONTRIB_POINTS, 'urgent_bonus': URGENT_BONUS, 'wwf_per_point': WWF_PER_POINT,
                'mine': mine[-8:], 'class_total': round(sum(self.contrib.values()), 1)}

    def tariff_view(self, n):
        g = self.g
        mine = [t for t in g.tariff_log if n in (t['collector'], t['payer'])]
        now = [t for t in mine if t['round'] == g.r]
        return {'rate': int(TARIFF * 100), 'export_rate': int((PORT_TARIFF if g.has(n, 'port') else TARIFF) * 100),
                'paid_round': sum(t['amount'] for t in now if t['payer'] == n),
                'collected_round': sum(t['amount'] for t in now if t['collector'] == n),
                'paid_total': sum(t['amount'] for t in mine if t['payer'] == n),
                'collected_total': sum(t['amount'] for t in mine if t['collector'] == n),
                # 협정·항구 확장으로 아낀 관세(판 나라 기준)와 라운드별 기록(라운드 카드 결산용)
                'saved_round': sum(t.get('saved', 0) for t in now if t['payer'] == n),
                'saved_total': sum(t.get('saved', 0) for t in mine if t['payer'] == n),
                'by_round': [{'round': r, 'paid': sum(t['amount'] for t in mine if t['round'] == r and t['payer'] == n),
                              'collected': sum(t['amount'] for t in mine if t['round'] == r and t['collector'] == n),
                              'saved': sum(t.get('saved', 0) for t in mine if t['round'] == r and t['payer'] == n)}
                             for r in sorted({t['round'] for t in mine})]}

    # ------------------------------------------------------------------ views
    def _stock(self, c):
        g = self.g
        rows = {}
        for i in sorted(c.stock):
            u = g.units[i]
            k = (u.good, u.gen)
            r = rows.setdefault(k, {'good': u.good, 'label': GOOD_KO[u.good], 'gen': u.gen,
                                    'free': 0, 'listed': 0, 'own_made': 0, 'imported': 0})
            r['listed' if u.order is not None else 'free'] += 1
            r['own_made' if u.origin == c.name else 'imported'] += 1
        return sorted(rows.values(), key=lambda r: (GOODS.index(r['good']), r['gen']))

    def _order_view(self, o):
        return {'oid': o.oid, 'seller': o.seller, 'seller_label': NAME_KO[o.seller],
                'seller_is_student': o.seller in self.g.students, 'good': o.good,
                'label': GOOD_KO[o.good], 'gen': o.gen, 'qty': len(o.units), 'price': o.price,
                'reference': self.g.quote(o.good, o.gen)}

    def _tx_view(self, t, me):
        g = self.g
        legs = []
        for leg in t['legs']:
            u = g.units[leg['ids'][0]]
            legs.append({'seller': leg['seller'], 'buyer': leg['buyer'], 'good': u.good, 'label': GOOD_KO[u.good],
                         'gen': u.gen, 'qty': len(leg['ids'])})
        cash = None
        if t['cash']:
            cash = {'payer': t['cash'][0], 'payee': t['cash'][1], 'amount': t['cash'][2]}
        tl = next((x for x in g.tariff_log if x.get('action') == t.get('action_id')), None)
        tariff = {'amount': tl['amount'], 'payer': tl['payer'], 'collector': tl['collector'], 'saved': tl.get('saved', 0),
                  'fta': bool(tl.get('fta'))} if tl else None
        return {'round': t['round'], 'channel': t['channel'], 'legs': legs, 'cash': cash, 'tariff': tariff}

    def _operating_schedule(self):
        p = self.g.operating_policy
        return {'fuel': list(p.fuel_rounds), 'ore': list(p.ore_rounds)}

    def settlement_plan(self):
        """정산 달력(읽기만): 1~9라운드 끝 정산에 필요한 물건. 식량·전자제품은 라운드마다, 연료·광물은 정해진 라운드만.
        settlement_preview와 같은 계산(food_need, pop, operating_policy)을 미래 라운드에 적용한 것."""
        g, p = self.g, self.g.operating_policy
        plan = []
        for r in range(1, 10):
            rows = [{'good': f, 'label': GOOD_KO[f], 'need': g.food_need(r), 'kind': 'food'} for f in FOOD]
            if not (g.students and r in ELEC_FREE_ROUNDS):  # 학생 나라는 1·2라운드 전자제품 정산 없음
                rows.append({'good': 'electronics', 'label': GOOD_KO['electronics'], 'need': math.ceil(g.pop(r) / 2), 'kind': 'life'})
            for h, rounds in (('fuel', p.fuel_rounds), ('ore', p.ore_rounds)):
                if r in rounds:
                    rows.append({'good': h, 'label': GOOD_KO[h], 'need': 1, 'kind': 'operating'})
            plan.append({'round': r, 'rows': rows})
        return plan

    def settlement_preview(self, c):
        """What this round's settlement will need, from free (unlisted) stock."""
        g = self.g
        rows = []
        settled = (g.r, c.name) in g.settled
        for f in FOOD:
            rows.append({'good': f, 'label': GOOD_KO[f], 'need': g.food_need(), 'have': g.count(c, f),
                         'purpose': '식량'})
        if not g.elec_free(c):
            rows.append({'good': 'electronics', 'label': GOOD_KO['electronics'], 'need': math.ceil(g.pop() / 2),
                         'have': g.count(c, 'electronics'), 'purpose': '생활(쓰고 없어지지 않음)'})
        due = {'fuel': int(g.r in g.operating_policy.fuel_rounds), 'ore': int(g.r in g.operating_policy.ore_rounds)}
        for h in ('fuel', 'ore'):
            if due[h]:
                rows.append({'good': h, 'label': GOOD_KO[h], 'need': due[h], 'have': g.count(c, h),
                             'purpose': f'국가 운영(없으면 {L.BASE[h]}G 긴급 조달, 생활 점수 −1)'})
        for r in rows:
            r['short'] = max(0, r['need'] - r['have'])
        return {'settled': settled, 'rows': rows}

    def progress(self, n):
        g = self.g
        c = g.cs[n]
        ex = L.export_measures(g)[n]
        led = [x for x in g.operating_ledger if x['country'] == n]
        short = sum(1 for x in led if any(x['missing'].values()))
        return {'export_value': ex['useful_export_noswap'], 'export_target': TARGETS.get(n),
                'main_levelled': c.levels[c.main] >= 2, 'avg_happy': (sum(c.happiness) / len(c.happiness)) if c.happiness else None,
                'operating_short_days': short, 'emergency_paid': getattr(g, 'emergency', {}).get(n, 0)}

    def ai_requests(self):
        """의뢰 게시판: AI 나라가 지금 직접 사 줄 물건(_ai_answer의 '팔기' 조건과 같은 계산, 상태를 바꾸지 않음).
        qty = 필요한 수와 쓸 수 있는 돈으로 살 수 있는 수 중 작은 값, price = 개당 최고가(1세대 기준 가격)."""
        g = self.g
        if self.phase not in ('listing', 'trading'):
            return []
        out = []
        for n, s in g.cs.items():
            if n in g.students:
                continue
            for good in GOODS:
                need = g.need(s, good)
                if need <= 0:
                    continue
                price = g.quote(good, 1)
                essentials = sum(max(0, g.food_need() - g.count(s, f)) * g.quote(f) for f in FOOD if f != good)
                budget = max(0, s.cash - essentials - (0 if good in FOOD else 15))
                qty = min(need, budget // price) if price > 0 else need
                if qty > 0:
                    out.append({'country': n, 'good': good, 'label': GOOD_KO[good], 'qty': int(qty), 'price': price})
        return out

    def peer_requests(self):
        g = self.g
        if self.market_on or self.phase not in ('listing', 'trading'):
            return []
        out = []
        for n in sorted(g.students):
            for row in self.settlement_preview(g.cs[n])['rows']:
                if row['short'] > 0:
                    out.append({'country': n, 'good': row['good'], 'label': GOOD_KO[row['good']], 'qty': row['short'],
                                'price': g.quote(row['good'], 1), 'student': True})
        for w in self.wants.values():   # 학생이 올린 의뢰서(개당 값 = 그 학생이 부른 최고가)
            if w['status'] == 'open' and w['round'] == g.r:
                out = [x for x in out if not (x['country'] == w['country'] and x['good'] == w['good'])]
                out.append({'country': w['country'], 'good': w['good'], 'label': GOOD_KO[w['good']], 'qty': w['qty'] - w['got'],
                            'price': w['price'], 'student': True, 'posted': True})
        return out

    def _common(self):
        g = self.g
        return {'round': g.r, 'phase': self.phase,
                'phase_label': '협상 준비' if self.phase == 'listing' and not self.market_on else PHASE_KO[self.phase],
                'students': sorted(g.students), 'countries': list(g.cs),
                'names': {n: NAME_KO[n] for n in g.cs}, 'goods': {k: GOOD_KO[k] for k in GOODS},
                'base_prices': dict(PRICE), 'prices': {k: round(v, 2) for k, v in g.prices.items()},
                'quotes': {k: {gen: g.quote(k, gen) for gen in ((1, 2, 3) if k in DURABLES else (1,))} for k in GOODS},
                # 기계·전자제품을 만드는 나라들의 세대(가장 낮은 것): 시장에 없을 때 값을 어림하는 데 쓴다(읽기만)
                'maker_gen': {k: min([getattr(c, 'machine_tech' if k == 'machine' else 'elec_tech') for c in g.cs.values()
                                      if c.levels.get(k, 0) > 0] or [1]) for k in DURABLES},
                'population': g.pop(), 'food_need': g.food_need(),
                'operating_schedule': self._operating_schedule(),
                'settlement_plan': self.settlement_plan(),
                'market': [self._order_view(o) for o in sorted(g.orders.values(), key=lambda o: (o.good, o.gen, o.price, o.oid))],
                # for the world map: every country's industries and all trades of this round
                'profiles': {n: {'main': c.main, 'expand': c.expand, 'focus': c.focus, 'levels': dict(c.levels),
                                 'student': n in g.students, 'evaluated': n in ORIGINAL} for n, c in g.cs.items()},
                'world_trades': [self._tx_view(t, None) for t in g.transactions[self.tx_round_start:]],
                # world event card of this round (None when the option is off or no event this round)
                'event': self.events.get(g.r) if self.phase != 'finished' else None, 'events_on': self.events_on,
                # 의뢰 게시판: AI 나라가 직접 거래로 사 줄 물건
                'requests': self.ai_requests(),
                # 학생 나라끼리: 이번 정산에 모자란 물건(협상만 하는 거래에서 서로 팔 수 있게 보여 줌, 값은 기준 가격)
                'peer_requests': self.peer_requests(),
                # 거래 방식: False면 학생은 협상만(시장은 시세판), 2026-12-03
                'market_open': self.market_on}

    def view(self, n):
        """Everything one student's screen needs."""
        g = self.g
        c = g.cs[n]
        mine = lambda o: n in (o['from'], o['to'])
        v = self._common()
        v.update({
            'country': n, 'label': NAME_KO[n], 'is_student': n in g.students,
            'cash': c.cash, 'main': c.main, 'expand': c.expand, 'focus': c.focus,
            'next_focus': g.student_focus.get(n, c.focus), 'levels': dict(c.levels),
            'machine_gen': c.machine_tech, 'electronics_gen': c.elec_tech,
            'happiness': list(c.happiness), 'cash_by_round': list(c.cash_rounds),
            'stock': self._stock(c),
            'my_orders': [self._order_view(o) for o in g.orders.values() if o.seller == n],
            'settlement': self.settlement_preview(c),
            'invest_options': self.invest_options(c),
            'invested_this_round': (g.r, n) in g.invested_rounds,
            'upgrades': [{'round': r, 'good': x, 'label': GOOD_KO[x], 'level': lv} for r, x, lv in c.upgrade_rounds],
            'offers': [{k: v for k, v in o.items() if k not in ('max_unit', 'reserved', 'oids', 'min_unit')} for o in self.offers.values() if mine(o)],
            'wants': [dict(w) for w in self.wants.values() if w['country'] == n and w['round'] == g.r],
            'transactions_this_round': [self._tx_view(t, n) for t in g.transactions[self.tx_round_start:]
                                        if any(n in (l['seller'], l['buyer']) for l in t['legs'])],
            'trust': {m: g.trust.get(tuple(sorted((n, m))), 0) for m in g.cs if m != n},
            'progress': self.progress(n),
            'results': self.results,
            # 학생용 추가 규칙(RULES_v1 11절)
            'contracts': [dict(k, buyer_label=NAME_KO[k['buyer']], label=GOOD_KO[k['good']])
                          for k in self.contracts.values() if k['country'] == n
                          and (k['status'] in ('offer', 'active') or k['deadline'] >= g.r - 1)],
            'contract_limit': self.contract_limit(n),
            'ftas': self.fta_partners(n), 'fta_limit': self.fta_limit(n), 'fta_ai_trust': FTA_AI_TRUST,
            'fta_offers': [dict(o) for o in self.fta_offers.values() if n in (o['from'], o['to']) and o['round'] >= g.r - 1],
            'tariff': self.tariff_view(n),
            'production_cost': self.production_view(n),
            'facilities': self.facility_options(c),
            'policy': self.policy_view(n),
            'loan': self.loan_view(c),
            'pollution': self.pollution_view(n),
            'aid': self.aid_view(n),
        })
        return v

    def teacher_view(self):
        g = self.g
        v = self._common()
        rows = []
        for n, c in g.cs.items():
            rows.append({'country': n, 'label': NAME_KO[n], 'student': n in g.students, 'evaluated': n in ORIGINAL,
                         'cash': c.cash, 'levels': dict(c.levels), 'focus': c.focus,
                         'happy': c.happiness[-1] if c.happiness else None,
                         'stock': {k: g.count(c, k, False) for k in GOODS},
                         'invested_this_round': (g.r, n) in g.invested_rounds,
                         'listed': sum(len(o.units) for o in g.orders.values() if o.seller == n),
                         'ftas': self.fta_partners(n), 'facilities': sorted(g.facilities.get(n, ())),
                         'loan_due': (self.loans.get(n) or {}).get('due') if (self.loans.get(n) or {}).get('status') == 'active' else None,
                         'progress': self.progress(n) if n in ORIGINAL else None})
        v.update({'seed': self.seed, 'nations': rows, 'log_length': len(self.log), 'pollution': self.pollution_view(),
                  'contrib': {n: round(x, 1) for n, x in self.contrib.items()},
                  # 학생이 보낸 제안만(AI 나라의 사기 제안은 거래 단계가 끝나면 저절로 끝나므로 넘기기 확인에 넣지 않음)
                  'pending_offers': sum(o['status'] == 'pending' and not o.get('ai') for o in self.offers.values()),
                  'transactions_this_round': len(g.transactions) - self.tx_round_start,
                  'results': self.results})
        return v

    def _results(self):
        m = L.run_metrics(self.g)
        out = {}
        for n in ORIGINAL:
            x = m[n]
            t = total_score(m, n)
            well = x['well_pts'] - min(x['happy'] / 4, x['op_short'])
            parts = {'export': 20 * min(1, x['useful_export_noswap'] / TARGETS[n]),
                     'industry': 15 if x['main_ups'] >= 1 else 0, 'living': well,
                     'trade': x['trade_pts'], 'utilization': x['util_pts'], 'cash': x['reserve_pts']}
            if self.g.students:
                # RULES_v1 12절: 현금 5점 → 지구촌 기여 10점(무역 25점은 20점으로 비율대로)
                cp = self.contrib_points(n)
                t = t - x['reserve_pts'] - .2 * x['trade_pts'] + cp
                parts = {'export': parts['export'], 'industry': parts['industry'], 'living': well,
                         'trade': .8 * x['trade_pts'], 'utilization': x['util_pts'], 'contrib': cp}
            out[n] = {'label': NAME_KO[n], 'student': n in self.g.students, 'total': t, 'grade': grade(t),
                      'parts': parts, 'contrib': round(self.contrib.get(n, 0), 1),
                      'export_value': x['useful_export_noswap'], 'export_target': TARGETS[n],
                      'operating_short_days': x['op_short'], 'emergency_paid': x['emergency'],
                      'final_cash': x['cash'], 'avg_happy': x['happy'],
                      'contracts_done': sum(1 for k in self.contracts.values() if k['country'] == n and k['status'] == 'done'),
                      'contracts_failed': sum(1 for k in self.contracts.values() if k['country'] == n and k['status'] == 'failed'),
                      'debt': (self.loans.get(n) or {}).get('due', 0) if (self.loans.get(n) or {}).get('status') == 'unpaid' else 0,
                      'tariff_paid': self.tariff_view(n)['paid_total'], 'tariff_collected': self.tariff_view(n)['collected_total']}
        return out

// Student-side API. A UI (any framework) only needs this object:
//
//   const server = await openServer(parseRoomCode(code).server)
//   const me = new StudentClient({ transport: server.room(code), country: 'Tropia', token: '4821' })
//   me.onState((state) => render(state))     // full state of my country, see webapp/API.md
//   await me.connect()                       // -> {ok, msg}
//   await me.list('banana', 3, 12)           // every action resolves to {ok, msg, ...}
//
// Actions are checked by the teacher's engine; a refused action returns ok:false and a
// Korean message that can be shown to the student as is.

export class StudentClient {
  constructor({ transport, country, token }) {
    this.transport = transport;
    this.country = country;
    this.token = String(token);
    this.state = null;
    this.listeners = new Set();
  }

  onState(fn) {
    this.listeners.add(fn);
    if (this.state) fn(this.state);
    return () => this.listeners.delete(fn);
  }

  async connect() {
    await this.transport.studentStart(this.country, (json) => {
      this.state = JSON.parse(json);
      for (const fn of this.listeners) fn(this.state);
    });
    return this.send({ type: 'hello' });
  }

  async send(action) {
    try {
      return await this.transport.send(this.country, this.token, action);
    } catch (e) {
      return { ok: false, msg: String(e.message || e) };
    }
  }

  // market (phases: listing, trading; buying only in trading)
  list(good, qty, price, gen = 1) { return this.send({ type: 'list', good, gen, qty, price }); }
  cancel(oid) { return this.send({ type: 'cancel', oid }); }
  reprice(oid, price) { return this.send({ type: 'reprice', oid, price }); }
  buy(oid, qty) { return this.send({ type: 'buy', oid, qty }); }

  // direct offers (trading). give/get: {good, qty, gen?}; cash: whole G
  offerSell(to, give, cash) { return this.send({ type: 'offer', kind: 'sell', to, give, cash }); }
  offerBuy(to, get, cash) { return this.send({ type: 'offer', kind: 'buy', to, get, cash }); }
  // 물물교환(물건+돈도 가능): cash = 얹는 돈 G, cashFrom = 'from'(우리가 얹음) | 'to'(상대가 얹음)
  offerBarter(to, give, get, cash = 0, cashFrom = 'from') { return this.send({ type: 'offer', kind: 'barter', to, give, get, ...(cash ? { cash, cash_from: cashFrom } : {}) }); }
  // 협상만 하는 거래(2026-12-03): 시세판 물건에 개당 값 부르기, AI가 보낸 사기 제안에 전체 값 다시 부르기
  bid(oids, qty, price) { return this.send({ type: 'bid', oids, qty, price }); }
  counter(offerId, cash) { return this.send({ type: 'counter', offer: offerId, cash }); }
  // 학생 의뢰서(2026-12-04): 사고 싶은 물건·개수·개당 최고가를 올리면 AI 나라가 '팔게요' 제안으로 답한다
  want(good, qty, price, gen = 1) { return this.send({ type: 'want', good, gen, qty, price }); }
  unwant(id) { return this.send({ type: 'unwant', want: id }); }
  respond(offerId, accept) { return this.send({ type: 'respond', offer: offerId, accept: !!accept }); }
  withdraw(offerId) { return this.send({ type: 'withdraw', offer: offerId }); }

  // 규칙 v2(자원 교환 + 카드, state.rules === 'v2'): give/get = {자원: 개수}, coins = 우리가 줄 금화(음수면 상대가 줌)
  trade2(to, give, get, coins = 0) { return this.send({ type: 'offer', to, give, get, coins }); }   // 교환 단계
  // 무역 게시판(2026-12-12): 필요한 것·줄 수 있는 것(+금화)을 올리면 AI 나라가 '받은 제안'으로 답한다(신뢰도 기준)
  post(need, give, coins = 0, cap = 4) { return this.send({ type: 'post', need, give, coins, cap }); }   // 개수는 모두 '○개까지', cap = 줄 수 있는 가치 상한
  unpost() { return this.send({ type: 'unpost' }); }
  buyCard(card) { return this.send({ type: 'buy', card }); }                                      // 카드 사기 단계
  reserveCard(card) { return this.send({ type: 'reserve', card }); }                              // 카드 사기 단계, 2장까지
  aid() { return this.send({ type: 'aid' }); }                                                    // 식량 2개 구호
  bankBuy(res) { return this.send({ type: 'bank_buy', res }); }                                   // 가치 + 2금화, 라운드 1개
  bankSell(res) { return this.send({ type: 'bank_sell', res }); }                                 // 1금화

  // progress: "ready" for the next phase (shared by everyone playing this country)
  // at: 이 화면이 보던 단계('라운드:단계'). 서버가 이미 다음 단계면 거절한다
  ready(on = true, at = null) { return this.send({ type: 'ready', ready: !!on, ...(at ? { at } : {}) }); }

  // investment phase
  invest(good) { return this.send({ type: 'invest', good }); }
  focus(good) { return this.send({ type: 'focus', good }); }

  // add-on rules (RULES_v1 section 11)
  contractTake(id) { return this.send({ type: 'contract_take', id }); }            // listing, trading
  contractDeliver(id, qty) { return this.send({ type: 'contract_deliver', id, qty }); } // trading
  ftaPropose(to) { return this.send({ type: 'fta_propose', to }); }               // any phase
  ftaRespond(id, accept) { return this.send({ type: 'fta_respond', id, accept: !!accept }); }
  build(kind) { return this.send({ type: 'build', kind }); }                      // invest: port | office | park
  loan(amount) { return this.send({ type: 'loan', amount }); }                    // 50 | 100, rounds 1-6
  donateCash(org, cash) { return this.send({ type: 'donate', org, cash }); }       // unhcr | wfp | msf | wwf (RULES_v1 12)
  donateGoods(org, good, qty) { return this.send({ type: 'donate', org, good, qty }); } // food to unhcr | wfp
}

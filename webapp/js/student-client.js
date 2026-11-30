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
  offerBarter(to, give, get) { return this.send({ type: 'offer', kind: 'barter', to, give, get }); }
  respond(offerId, accept) { return this.send({ type: 'respond', offer: offerId, accept: !!accept }); }
  withdraw(offerId) { return this.send({ type: 'withdraw', offer: offerId }); }

  // progress: "ready" for the next phase (shared by everyone playing this country)
  ready(on = true) { return this.send({ type: 'ready', ready: !!on }); }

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

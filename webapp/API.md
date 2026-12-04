# 무역 게임 웹앱 API (화면 디자인용)

화면(디자인)을 새로 만들 때는 **이 문서의 객체만 쓰면 된다.** 게임 규칙·계산은 모두 교사 화면에서 도는 엔진(`webapp/py/classroom.py` + 검증된 v17 엔진)이 한다. 화면은 상태를 그리고 행동을 보내기만 한다.

바꾸면 안 되는 것: `webapp/py/`, `webapp/engine_bundle.json`, `webapp/js/engine-*.js`, `webapp/js/host.js`, `webapp/js/student-client.js`, `webapp/js/transport.js`, `webapp/vendor/`.
바꿔도 되는 것: `webapp/*.html`, `webapp/js/host-ui.js`, `webapp/js/student-ui.js`, `webapp/js/lobby.js`, `webapp/js/dom.js`, CSS, 이미지. React 등 다른 틀로 새로 만들어도 된다. 서버 목록은 `webapp/js/config.js`(`FIREBASE_SETUP.md`).

화면을 만들 때 주의: 남은 시간처럼 1초마다 바뀌는 값은 그 글자만 바꾸고, 버튼이 있는 부분 전체를 1초마다 다시 그리지 않는다(누르는 순간 버튼이 바뀌면 클릭이 빠진다).

## 학생 화면: `StudentClient`

```js
import { StudentClient } from './js/student-client.js';
import { openServer, parseRoomCode, serverList } from './js/transport.js';

const code = parseRoomCode('2-K7QPM-1');            // null이면 잘못된 방 코드. code.server = '2'
const server = await openServer(code.server);       // 서버 연결(페이지당 하나)
const me = new StudentClient({ transport: server.room(code.code), country: 'Tropia', token: '4821' });
me.onState((state) => draw(state));     // 상태가 바뀔 때마다 전체 상태가 온다
const r = await me.connect();            // {ok, msg}
const leave = server.presence.join({ role: 'student', room: code.code, country: 'Tropia' }); // 접속 인원에 표시
```

- 방 코드는 `서버-수업-방번호`다(예: `2-K7QPM-1`). 로컬 시험 모드는 서버 자리가 `L`이다.
- 같은 나라에 여러 기기가 같은 접속 번호로 들어와도 된다(모둠). 모두 같은 상태를 받고, 누가 누르든 차례대로 처리된다.

모든 행동은 `Promise<{ok, msg, ...}>`를 돌려준다. `ok:false`면 `msg`(한국어)를 그대로 보여 주면 된다. 화면에서 미리 막지 않아도 엔진이 규칙을 검사한다.

| 메서드 | 단계 | 설명 |
| --- | --- | --- |
| `list(good, qty, price, gen=1)` | 판매 등록, 거래 | 창고 물건을 시장에 내놓기. 가격은 1G 이상 정수 |
| `cancel(oid)` | 판매 등록, 거래 | 내 판매 물건 거두기 |
| `reprice(oid, price)` | 판매 등록, 거래 | 가격 바꾸기 |
| `buy(oid, qty)` | 거래 | 시장 물건 사기 |
| `offerSell(to, {good, qty, gen}, cash)` | 거래 | 다른 나라에 돈 받고 팔겠다고 제안 |
| `offerBuy(to, {good, qty, gen}, cash)` | 거래 | 다른 나라 물건을 돈 주고 사겠다고 제안 |
| `offerBarter(to, give, get)` | 거래 | 물물교환 제안(같은 물건끼리는 안 됨) |
| `respond(offerId, accept)` | 거래 | 나에게 온 제안 수락/거절 |
| `withdraw(offerId)` | 거래 | 내가 보낸 제안 취소 |
| `ready(on)` | 모든 단계 | 우리 나라 "준비 완료"(on=true) / 취소(false). 모둠이면 누가 눌러도 나라 단위 |
| `invest(good)` | 투자 | 산업 레벨 업(라운드당 1번, 1~7라운드) |
| `focus(good)` | 투자 | 다음 라운드 주력 산업 |
| `contractTake(id)` | 판매 등록, 거래 | 납품 계약 받기(동시에 `contract_limit`개까지) |
| `contractDeliver(id, qty)` | 거래 | 계약 상대에게 물건 보내기(개당 계약가, 다 보내면 보너스, 관세 적용) |
| `ftaPropose(to)` / `ftaRespond(id, accept)` | 언제나 | 무역 협정 제안·답(AI 나라는 신뢰도 `fta_ai_trust` 이상이면 바로 맺음) |
| `build(kind)` | 투자 | 시설 짓기 `port`·`office`·`park`(그 라운드 투자 1번을 씀) |
| `donateCash(org, cash)` / `donateGoods(org, good, qty)` | 판매 등록, 거래, 투자 | 구호: `unhcr`·`wfp`(돈·식량), `msf`·`wwf`(돈) (RULES_v1 12절) |
| `loan(amount)` | 언제나(1~6라운드) | 50 또는 100G 대출, 3라운드 뒤 20% 더해 자동 상환 |

- 판매 등록 단계가 시작될 때 AI 나라들의 판매 물건이 이미 `market`에 올라와 있다. 학생은 그 가격을 보고 정한다.
- 물건 키: `wheat` 밀, `banana` 바나나, `fuel` 연료, `ore` 광물, `machine` 기계, `electronics` 전자제품. `gen`(세대)은 기계·전자제품만 1~3이다.
- AI 나라에 보낸 제안은 바로 답이 온다: `{ok:true, accepted:true|false, msg}`. 거절이면 `msg`에 조건이 들어 있다(예: "개당 18G 이상이면 팔게요").
- 학생 나라에 보낸 제안은 상대가 `respond`할 때까지 `pending`이다. 거래 단계가 끝나면 `expired`가 된다.

## 학생 상태 `state` (주요 필드)

| 필드 | 뜻 |
| --- | --- |
| `round`, `phase`, `phase_label` | 1~9, `listing`/`trading`/`invest`/`finished`, 한국어 이름 |
| `country`, `label`, `is_student` | 내 나라 키·이름, 지금 학생이 운영 중인지(false면 선생님이 AI에게 맡김) |
| `cash`, `main`, `focus`, `next_focus`, `levels` | 돈, 대표 산업, 이번 주력, 다음 주력, 산업별 레벨 `{banana:2, ...}` |
| `stock` | `[{good, label, gen, free, listed, own_made, imported}]` free=창고, listed=판매 중 |
| `my_orders` | 내 판매 목록 `[{oid, good, label, gen, qty, price, reference}]` |
| `market` | 모든 판매 목록 `[{oid, seller, seller_label, seller_is_student, good, label, gen, qty, price, reference}]` |
| `settlement` | 이번 라운드 정산에 필요한 것 `{settled, rows:[{good, label, purpose, need, have, short}]}` |
| `operating_schedule` | `{fuel:[3,6,9], ore:[4,8]}` |
| `settlement_plan` | 정산 달력(읽기만) `[{round, rows:[{good, label, need, kind}]}]` 1~9라운드. `kind` = `food`(밀·바나나, 1→5R 2→8R 3개) · `life`(전자제품, 없어지지 않음) · `operating`(연료·광물 1개). `settlement_preview`와 같은 계산 |
| `invest_options` | `[{good, label, level, next_level, new_industry, main, cost, ore, machine_gen, ok, reasons:[...]}]` |
| `offers` | 나와 관련된 제안 `[{id, round, from, to, kind, give, get, cash, status, note}]`. 협상만 하는 거래: AI 나라가 보낸 사기 제안은 `ai: true`·`kind:'buy'`·`counters`(다시 부른 횟수), 물물교환에 돈을 얹으면 `cash`·`cash_from`, AI가 거절한 학생 제안에는 `counter`(AI 반대 가격, 전체 G) |
| `transactions_this_round` | `[{channel, legs:[{seller, buyer, good, label, gen, qty}], cash:{payer, payee, amount}, tariff:{amount, payer, collector, saved, fta} 또는 null}]` (관세는 학생이 낀 돈 거래만) |
| `progress` | `{export_value, export_target, main_levelled, avg_happy, operating_short_days, emergency_paid}` |
| `happiness`, `cash_by_round`, `upgrades`, `trust` | 라운드별 만족도·현금, 투자 기록, 나라별 신뢰도 |
| `quotes`, `prices`, `base_prices` | 기준 가격 `{good:{gen:G}}`, 시세, 기초 가격 |
| `maker_gen` | `{machine, electronics: 세대}` 그 물건을 만드는 나라들의 가장 낮은 세대(시장에 없을 때 값 어림용, 읽기만) |
| `names`, `goods` | 나라·물건 한국어 이름 |
| `profiles` | 지도용 나라 정보 `{나라: {main, expand, focus, levels:{산업:레벨}, student, evaluated}}`(9개국 모두). `evaluated`=false는 AI 전용 추가 3개국 |
| `world_trades` | 이번 라운드의 모든 거래(지도 무역로용). 형식은 `transactions_this_round`와 같음. 교사 상태에도 있음 |
| `room` | 진행 정보 `{code, mode, paused, ready:[나라], need:[나라], countdown_ms, deadline_ms, phase_seconds, advisor, unlock, tutorial}`. `advisor` = 선장 도움 수준(`many`·`normal`·`alerts`·`off`, 교사가 정함). `unlock` = 학생 화면 기능 열기(`step` 라운드마다 하나씩, `all` 처음부터, `js/unlock.js`, 화면만 바뀜). `tutorial` = 연습 항해(`play.html?tutorial=1`, 3라운드 미션, `js/tutorial-ui.js`). 남은 시간은 상태를 받은 순간 기준(받은 뒤 흐른 시간을 빼서 표시; `paused`면 멈춤) |
| `contracts`, `contract_limit` | 납품 계약 `[{id, round, buyer, buyer_label, good, label, gen, qty, price, bonus, deadline, delivered, paid, status: offer·active·done·failed·expired}]` (RULES_v1 11절) |
| `ftas`, `fta_limit`, `fta_ai_trust`, `fta_offers` | 협정 상대 나라 목록, 한도, AI가 받아 주는 신뢰도, 학생끼리 제안 `[{id, from, to, status}]` |
| `tariff` | `{rate, export_rate, paid_round, collected_round, paid_total, collected_total, saved_round, saved_total, by_round: [{round, paid, collected, saved}]}` 관세(%·G). `saved` = 협정·항구 확장으로 아낀 관세(판 나라 기준) |
| `facilities` | `[{kind, label, cost, text, built, ok, reasons}]` 정책 카드(시설) |
| `policy` | `{slots: [{open, card, since, label}] ×3 (정책 칸), invest_slots: [{card:'invest'|null, good, level, since, label}] ×4 (산업 투자 칸), effects: {port: 아낀 관세 G, park: 올린 만족도, green: 줄인 오염, fairtrade: 더 받은 계약 보너스 G, aidhub: 더 쌓인 기여}, free, free_invest}` 경영 카드 칸(2026-12-03) |
| `pollution` | `{level, stage: 0 깨끗·1 주의·2 위기, stages, recover, history: [{round, after, emitted}], climate_now: [{country, label, good, delta}], crisis_now, mine_last, green}` 학생이 없으면 null |
| `aid` | `{orgs: [{id, label, text, goods, urgent, page}], contrib, goal, points, max_points, urgent_bonus, wwf_per_point, mine: [...], class_total}` |
| `loan` | `{active: {amount, due, due_round, paid, taken, status} \| null, last, options: [{amount, repay, due_round}], ok, reason, rate, late, term}` |
| `market_open` | `false`면 협상만 하는 거래(시장은 시세판, RULES_v1 13절). 학생 행동 `list`·`buy` 대신 `bid {oids, qty, price(개당)}` → `{accepted, counter(전체), counter_unit, last}`, AI 사기 제안에 `counter {offer, cash(전체)}`, 물물교환 `offer`에 `cash`·`cash_from('from'|'to')`. 학생 의뢰서(2026-12-04): `want {good, gen, qty, price(개당 최고)}` → `{want, answers}`, `unwant {want}`. 내 의뢰서는 `wants [{id, round, good, gen, qty, price, status('open'|'done'|'closed'), got}]`, AI의 답은 `offers`의 `ai:true`·`kind:'sell'`·`want`(받기 `respond`, 깎기 `counter`), 다른 학생에게는 `peer_requests`의 `posted:true`. 이 수업의 `phase_label`은 listing 때 '협상 준비' |
| `production_cost` | 생산비(RULES_v1 14절) `{rate: 40, per_unit: {물건: G}, round: {round, due, paid, by_good, made} 또는 null, total_paid, by_round}`. 생산비가 없는 수업이면 `null` |
| `peer_requests` | 학생 나라의 이번 정산에 모자란 물건 `[{country, good, label, qty, price(기준), student:true}]`(협상만 하는 거래) |
| `requests` | 의뢰 게시판: AI 나라가 직접 거래로 사 줄 물건 `[{country, good, label, qty, price}]`(판매 등록·거래 단계만). qty개까지, 개당 price G 이하로 '팔기' 제안하면 그 나라가 받아들인다(`requests_check.py`). 거래가 시작되면 AI가 시장에서 먼저 사므로 거래 단계에는 남은 것만 보인다 |
| `event`, `events_on` | 이번 라운드 세계 사건 `{round, kind, title, country(없으면 모든 해당 나라), good, delta, text}` 또는 `null`, 사건 카드를 켰는지(RULES_v1 §10). 교사 상태에도 있음 |
| `results` | 게임이 끝나면 나라별 `{total, grade, parts:{export, industry, living, trade, utilization, cash}, ...}` |

## 진행 방식

| `room.mode` | 넘어가는 때 |
| --- | --- |
| `teacher` | 선생님이 넘길 때만 |
| `ready` | 학생 나라가 모두 "준비 완료"를 누르면 `countdown_ms` 뒤(기본 5초). 그 사이 누가 취소하면 멈춤 |
| `ready_timer` | 위와 같고, 단계 시간(`deadline_ms`)이 끝나도 넘어감 |

선생님은 언제든 넘기거나 모든 방을 멈출 수 있다(`paused`). "1라운드는 선생님이 넘김"을 켜면 1라운드의 `mode`는 `teacher`다.

## 교사 화면: `ClassHost` (여러 방)

```js
import { EngineClient } from './js/engine-client.js';
import { ClassHost, browserStorage, savedClasses, DEFAULT_SETTINGS } from './js/host.js';
import { openServer, serverList, countOnline } from './js/transport.js';

serverList()                                   // [{id:'1', name:'1서버', capacity:90, ...}]
await countOnline(serverList()[0])             // 지금 접속 인원(연결을 유지하지 않고 읽음)
const engine = new EngineClient(); await engine.init();          // Pyodide + 엔진 (처음 몇 초)
const cls = new ClassHost({ engine, server: await openServer('1'), storage: browserStorage, onChange: (summary) => draw(summary) });
await cls.create({ students: ['Tropia', 'Oilia', 'Mineria'], rooms: 3,
                   settings: { mode: 'ready_timer', firstRoundTeacher: true, countdownSec: 2,
                               timer: { listing: 90, trading: 150, invest: 60 } } });
// 또는 이어하기: await cls.restore(savedClasses(browserStorage)[0])
cls.startTicker();                             // 타이머·자동 진행(0.5초마다 확인)
await cls.advance('1-K7QPM-2')                 // 이 방 다음 단계
await cls.advanceAll()                         // 모든 방 다음 단계
await cls.pause() / cls.resume()               // 모든 방 멈춤(시간도 멈춤) / 다시 시작
await cls.setSettings({ mode: 'teacher' })     // 진행 방식·시간 바꾸기(지금 단계 시간은 새로 셈)
await cls.teacherAction(code, { type: 'set_controller', country: 'Mineria', mode: 'ai' })  // 결석 학생 나라를 AI에게
await cls.finish({ clearServer: true })        // 수업 끝내기(서버의 방 자료 삭제)
```

`summary`: `{cls, server, settings, paused, server_online, rooms:[{code, view, info, tokens, online:[나라]}]}`
- `view`: 방의 교사 상태 — `round, phase, seed, students, nations:[{country, label, student, cash, levels, focus, happy, stock, listed, invested_this_round, progress}], market, pending_offers, transactions_this_round, log_length, results`
- `info`: 위의 `room`과 같은 진행 정보
- `tokens`: `{나라: 접속 번호}`
- `online`: 그 방에 지금 접속한 학생 기기의 나라 목록(같은 나라가 여러 번이면 모둠 기기 수)

교사 화면을 닫거나 새로고침해도 방마다 행동 기록이 브라우저에 저장되어 있어 `restore`로 똑같이 이어진다.

## 세계 지도 (`js/world-engine.js`)

9개국 가상 세계 지도 부품. 상태를 그리기만 한다. 학생 화면(`student-ui.js`)은 `createWorld`를 바로 쓰고(`theme: 'game'`, `card: false`, 나라를 누르면 학생 화면의 나라 창), 교사 화면은 `js/world-map.js`의 `updateWorldMap(element, state, { onPropose })`가 감싸서 쓴다(WebGL이 없으면 2D 지도). 데모는 `version2/world-map-demo.html`(기본은 게임과 같은 지도, `?political`이면 예전 정치 색 지도).

```js
import { createWorld } from './world-engine.js';   // three.js r128·모델을 알아서 불러온다
const map = await createWorld(element, { me: 'Tropia', panel: false, political: false, onSelect: key => {} });
map.update(state);   // names, country, profiles, world_trades, round, phase_label을 쓴다
```

- `profiles[나라].levels`에 따라 산업 건물 수가, 산업 하나라도 레벨 3이 되면 산을 넘던 길이 터널로 바뀌고(`map.tunnels()`로 확인), `world_trades`에 따라 이번 라운드 무역로가 바뀐다.
- 선택: `natBar: false`(아래쪽 나라 버튼 줄 숨김, 좁은 화면), `theme: 'game'`(지도 컨트롤·이름표를 HUD와 같은 어두운 청록·금색, 이모지 대신 선 아이콘), `card: false`(나라를 눌러도 지도 엔진의 나라 카드를 띄우지 않고 `onSelect`만 부름), `controls: false`(배경용: 확대 버튼·나라 버튼 줄·범례·안내·카드를 모두 숨김, 첫 화면에서 씀). `map.flyTo(x, z, 거리, 초)`와 `map.nations[i].center`로 처음 시점을 정할 수 있다.
- 점검: `map.audit()`가 지형에 뜨거나 묻힌 집·풍경 물건, 비탈에 걸친 공항, 끊긴 길, 물 위의 길을 목록으로 돌려준다(지도 코드를 고친 뒤 0인지 확인).
- 수도 화면 좌표: `map.capitalScreen(나라, 높이=0.6)` → `{x, y, ok}`. 학생 화면은 모자란 물건 말풍선(`#need-bubble`)을 우리 수도 위에 붙인다.
- 마을 분위기: `map.setMood(나라, 'happy' | 'sad' | null)`(수도 위 불꽃 / 회색 구름), `map.moods()`로 확인.
- `map.flyToNation('Oilia')`, `map.selectNation('Oilia')`, `opts.onSelect(나라)`로 다른 화면과 연결한다.

## 조언 캐릭터 (`js/advisor-ui.js`)

학생 화면 왼쪽 아래의 '마루 선장'. 상태를 읽고 조언만 한다(게임 행동은 하지 않는다).

```js
const adv = createAdvisor({ root: element, storageKey: 'trade-advisor-tour:방:나라', onAction: (a) => {} });
adv.update(state);   // 상태가 바뀔 때마다
```

- 그림 바꾸기(디자인 담당): `face(mood)`가 SVG 문자열을 돌려준다. `mood`는 `''`(보통), `'warn'`(걱정), `'happy'`(기쁨). 눈 깜빡임은 `.eye` 클래스, 크기·말풍선은 `game.css`의 `.advisor`, `.advisor-face`, `.advisor-bubble`, `.advisor-focus`(안내 중 강조 테두리).
- `onAction` 값: `'market:sell'`, `'market:buy'`, `'invest'`, `'trade'`, `'goals'`, `'result'`, `'trade:나라:물건:수량:'`(사기 제안서에 나라·물건·수량을 채워 열기, 값은 비움).
- 조언 목록은 `adviceFor(state, stage)`가 `{id, type: 'rule' | 'strategy', mood, text(HTML), action?: [버튼 글, onAction 값]}`로 만든다. `rule` = 모자람·다음 라운드 연료·광물·받은 제안·투자 마감처럼 모르면 손해 보는 규칙 사실, `strategy` = 무엇을 얼마에 팔고 언제 투자할지.
- 도움 수준(`state.room.advisor`, `stageFor(level, round)`): `many` = 매 라운드 코치(구체적 예시), `normal` = 1라운드 코치 → 2~3라운드 질문 힌트 → 4라운드부터 규칙 경고만 저절로(학생이 선장을 누르면 힌트), `alerts` = 규칙 경고만, `off` = 선장 없음. 어떤 수준에서도 수량·가격을 칸에 미리 채우지 않는다(사기 제안서는 코치 단계에서 나라·물건·수량만).

// Student view: a full-screen world map with a strategy-game HUD.
//   top left   resources (money and every good: icon + number, red badge when short at settlement)
//   left       menu (market, direct trade, investment, goals, log)
//   window     opens by itself when a phase starts (market in listing/trading, investment, result)
//   top right  notifications (shortages, offers to me, action results, phase changes)
//   bottom right  "turn" button = ready for the next phase
// All game actions go through StudentClient; the engine checks every rule.
import { StudentClient } from './student-client.js';
import { openServer, parseRoomCode, serverList, LOCAL_FLAG } from './transport.js';
import { esc, $, render, num, fmt } from './dom.js';
import { updateWorldMap, applyMapBackground } from './world-map.js';
import { goodIcon, uiIcon } from './good-icons.js';
import { countryColor, countryFlag } from './country-flags.js';
import { createAdvisor } from './advisor-ui.js';
import { badgeIcon, createFun } from './fun-ui.js';
import { FEATURES, unlocked, at as featureAt } from './unlock.js';
import { createTutorial } from './tutorial-ui.js';
import { loreHtml } from './nation-lore.js';
import { createV2 } from './student2-ui.js';

applyMapBackground($('#entry-map'));

const drafts = {};
let me = null;
let S = null;
let stateAt = 0;
let lastMsg = '';
let leavePresence = null;
let joining = false;
let world = null;          // 3D world (world-engine.js) or null
let worldFallback = false; // 2D atlas when WebGL is not available
let win = null;            // open window: market | trade | invest | goals | log | result | nation
let marketTab = 'buy';
let marketGood = null;
const bidReply = {};
const bidPick = {};         // 시세판에서 고른 줄(물건마다 첫 oid)
        // 시세판 흥정: 줄(첫 oid)마다 AI의 반대 가격 {unit, last, text}      // 시장에서 고른 물건(물건 진열대에서 누름). null이면 단계에 맞게 저절로 고른다
let nationKey = null;
let phaseKey = null;
let advisor = null;
let tutorial = null;      // 연습 항해 미션(tutorial-ui.js, S.room.tutorial일 때만)
const visited = new Set(); // 이번 라운드에 열어 본 창(새로 열린 기능의 '새' 표시를 지운다)
// 규칙 v2 화면(student2-ui.js, S.rules === 'v2')
const v2 = createV2({ S: () => S, me: () => me, drafts, stepper: (...a) => stepper(...a), openWin: (k) => openWin(k), nationKey: () => nationKey, result: (r) => result(r), draw: () => draw(), pushToast: (t) => pushToast(t), world: () => world, closeWin: () => { win = null; draw(); }, soundOn: () => (fun ? fun.soundOn() : true) });
const V2 = () => S?.rules === 'v2';
let fun = null;           // 거래 연출·라운드 카드·배지·시상식·소리(fun-ui.js)       // 마루 선장(조언 캐릭터)
const toasts = [];         // {id, kind, icon, title, text, actions, until, sig}
const dismissed = new Set();
let toastSeq = 0;

const MODE = { teacher: '선생님이 넘겨요', ready: '모두 준비하면 넘어가요', ready_timer: '모두 준비하거나 시간이 끝나면 넘어가요' };
let negoReq = null;        // 의뢰 게시판에서 '협상하기'로 왔을 때 그 의뢰 {to, good, qty, price}
let negoReply = null;      // 협상 테이블 위 상대 사절의 대답 {to, tone: 'yes'|'no'|'wait', text}
let needWas = '';          // 지난번 주민 요청(모자란 물건) 서명: 다 구하면 '주민들이 기뻐해요'
const COUNTRIES = { Tropia: '트로피아', Grainia: '그레니아', Oilia: '오일리아', Mechania: '메카니아', Mineria: '미네리아', Technia: '테크니아' };
const START_DIST = 50; // camera distance of the first view (world home view = about 100)
const GOODS = ['wheat', 'banana', 'fuel', 'ore', 'machine', 'electronics'];
const GEN_GOODS = ['machine', 'electronics'];
const PARTS = { export: '수출', industry: '산업', living: '생활', trade: '무역', utilization: '물건 활용', contrib: '지구촌 기여', cash: '현금' };

const params = new URLSearchParams(location.search);
for (const k of ['room', 'country', 'pin']) if (params.get(k)) drafts['join-' + k] = params.get(k);
// 새로고침해도 다시 들어가게: 이 탭에서 성공한 접속 번호를 방·나라별로 기억한다(탭을 닫으면 잊음)
const pinKey = (room, country) => `trade-pin:${(parseRoomCode(room) || {}).code || room}:${country}`;
const session = { get: (k) => { try { return sessionStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch (e) { /* private mode */ } } };
if (drafts['join-room'] && drafts['join-country'] && !drafts['join-pin']) { const p = session.get(pinKey(drafts['join-room'], drafts['join-country'])); if (p) drafts['join-pin'] = p; }

// ---------------------------------------------------------------- joining
function joinForm() {
  $('#game').hidden = true;
  $('#app').hidden = false;
  render($('#app'), `
    <section class="panel join-panel">
    <a class="back" href="index.html${LOCAL_FLAG ? '?local=1' : ''}">← 첫 화면</a>
    <h1>학생 입장</h1>
    <p>선생님이 알려 준 방 코드와 접속 번호를 입력하세요.</p>
    <p><label>방 코드 <input data-k="join-room" autocomplete="off" placeholder="예: 1-K7QPM-2"></label></p>
    <p><label>나라 <select data-k="join-country">${Object.entries(COUNTRIES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label></p>
    <p><label>접속 번호 <input data-k="join-pin" inputmode="numeric" autocomplete="off"></label></p>
    <p><button data-act="join" ${joining ? 'disabled' : ''}>${joining ? '연결 중…' : '들어가기'}</button></p>
    <p id="msg" role="status">${esc(lastMsg)}</p></section>`, drafts);
}

async function join() {
  const parsed = parseRoomCode(drafts['join-room']);
  const country = drafts['join-country'] || 'Tropia';
  const pin = (drafts['join-pin'] || '').trim();
  if (!parsed || !pin) { lastMsg = '방 코드(예: 1-K7QPM-2)와 접속 번호를 입력해 주세요.'; return joinForm(); }
  if (!serverList().some((x) => x.id === parsed.server)) { lastMsg = '이 방 코드의 서버가 이 화면에 설정되어 있지 않아요. 선생님께 주소를 확인해 주세요.'; return joinForm(); }
  if (joining) return;
  joining = true;
  lastMsg = '';
  joinForm();
  let transport;
  try {
    const server = await openServer(parsed.server);
    transport = server.room(parsed.code);
    me = new StudentClient({ transport, country, token: pin });
    me.onState((state) => { S = state; stateAt = Date.now(); draw(); });
    const r = await me.connect();
    lastMsg = r.ok ? '' : r.msg;
    if (!r.ok) { me = null; transport.close(); return; }
    leavePresence = server.presence.join({ role: 'student', room: parsed.code, country });
    session.set(pinKey(parsed.code, country), pin);
    advisor = createAdvisor({ root: $('#advisor'), storageKey: `trade-advisor-tour:${parsed.code}:${country}`, onAction: advisorAction });
    fun = createFun({ root: $('#fun'), storageKey: `trade-fun:${parsed.code}:${country}`, toast: pushToast, onAction: advisorAction });
    tutorial = createTutorial({ root: $('#hud-mission'), end: $('#tut-end'), storageKey: `trade-tutorial:${parsed.code}:${country}`, onAction: advisorAction });
    history.replaceState(null, '', `?room=${parsed.code}&country=${country}${LOCAL_FLAG ? '&local=1' : ''}`);
    draw();
  } catch (err) {
    transport?.close();
    me = null;
    S = null;
    lastMsg = err.message;
  } finally {
    joining = false;
    if (!me) joinForm();
  }
}

// ---------------------------------------------------------------- helpers
const label = (g) => (S ? S.goods[g] : g);
const gname = (n) => (S ? S.names[n] || n : n);
const genTxt = (good, gen) => (GEN_GOODS.includes(good) ? ` ${gen}세대` : '');
const icon = (g) => `<span class="g-${g}">${goodIcon(g)}</span>`;
const goodOptions = (sel) => GOODS.map((g) => `<option value="${g}" ${g === sel ? 'selected' : ''}>${S.goods[g]}</option>`).join('');
const mmss = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;
const left = (v) => (v === null || v === undefined ? null : (S.room.paused ? v : Math.max(0, v - (Date.now() - stateAt))));
const trading = () => S.phase === 'trading';
const selling = () => S.phase === 'listing' || S.phase === 'trading';
const incoming = (o) => o.status === 'pending' && o.to === S.country && trading();
const shortages = () => (V2() ? v2.foodShort() : S.phase === 'invest' || S.phase === 'finished' ? [] : S.settlement.rows.filter((r) => r.short > 0));
const myResult = () => Object.values(S.results || {}).find((r) => r.label === S.label);

function txText(t) {
  const legs = t.legs.map((l) => `${gname(l.seller)}→${gname(l.buyer)} ${l.label}${genTxt(l.good, l.gen)} ${l.qty}개`).join(', ');
  const cash = t.cash ? ` / ${gname(t.cash.payer)}→${gname(t.cash.payee)} ${t.cash.amount}G` : '';
  return `[${{ market: '시장', direct: '직접', barter: '물물교환' }[t.channel]}] ${legs}${cash}`;
}
function offerText(o) {
  const side = (s) => (s ? `${S.goods[s.good]}${genTxt(s.good, s.gen)} ${s.qty}개` : '');
  if (o.kind === 'sell') return `${gname(o.from)} → ${gname(o.to)}: ${side(o.give)}을(를) ${o.cash}G에 팔기`;
  if (o.kind === 'buy') return `${gname(o.from)} → ${gname(o.to)}: ${side(o.get)}을(를) ${o.cash}G에 사기`;
  return `${gname(o.from)}의 ${side(o.give)} ↔ ${gname(o.to)}의 ${side(o.get)}`;
}

// ---------------------------------------------------------------- map
async function ensureWorld() {
  if (world || worldFallback || ensureWorld.busy) return;
  ensureWorld.busy = true; ensureWorld.at = Date.now();
  try {
    const { createWorld } = await import('./world-engine.js');
    world = await createWorld($('#world'), {
      panel: false, political: false, theme: 'game', card: false, me: S.country, flagBase: new URL('../assets/flags/', import.meta.url).href, natBar: !matchMedia('(max-width: 700px)').matches,
      onSelect: (key) => { if (key && key !== S?.country) openNation(key); },
    });
    $('#world').__wm = world;   // 화면 검사용(카메라 위치 읽기)
    world.update(S);
    // Start like a strategy game: our country in the middle, neighbours and their cards around it.
    const home = world.nations?.find((n) => n.key === S.country);
    // Shift the target left so our country sits to the right of the window on wide screens.
    const shift = innerWidth > 900 ? START_DIST * 0.22 : 0;
    if (home && !introOpen) setTimeout(() => world?.flyTo(home.center.x - shift, home.center.z, START_DIST, 1.6), 400);
  } catch (e) {
    worldFallback = true;
    $('#world').classList.add('fallback');
    updateWorldMap($('#world'), S, { onPropose: (k) => { openTrade(k); } });
  } finally { ensureWorld.busy = false; }
}
function updateMap() {
  if (world) {
    world.update(S);
    // 우리 마을 분위기: 국민 만족도가 높으면 수도 위에 불꽃, 낮으면 회색 구름
    const h = (S.happiness || [])[(S.happiness || []).length - 1];
    if (world.setMood) world.setMood(S.country, h == null ? null : h >= 85 ? 'happy' : h < 65 ? 'sad' : null);
  }
  else if (worldFallback) updateWorldMap($('#world'), S, { onPropose: (k) => { openTrade(k); } });
  else ensureWorld();
}

// ---------------------------------------------------------------- HUD: resources and turn
function stockOf(good) {
  const rows = S.stock.filter((r) => r.good === good);
  return { free: rows.reduce((a, r) => a + r.free, 0), listed: rows.reduce((a, r) => a + r.listed, 0), rows };
}
function drawTop() {
  if (V2()) { render($('#hud-top'), v2.top(), drafts); updateClock(); return; }
  const short = new Map();
  for (const r of shortages()) short.set(r.good, (short.get(r.good) || 0) + r.short);
  const res = GOODS.map((g) => {
    const s = stockOf(g); const sh = short.get(g);
    const gens = GEN_GOODS.includes(g) && s.rows.length ? s.rows.map((r) => `${r.gen}세대 ${r.free}개`).join(', ') : '';
    const tip = `${label(g)}: 창고 ${s.free}개${s.listed ? `, 판매 중 ${s.listed}개` : ''}${gens ? ` (${gens})` : ''}${sh ? ` · 정산 때 ${sh}개 모자람` : ''}`;
    return `<div class="res${sh ? ' short' : ''}" ${sh ? `data-short="-${sh}"` : ''} title="${esc(tip)}" aria-label="${esc(tip)}">${icon(g)}<b>${s.free}</b>${s.listed ? `<small>+${s.listed}</small>` : ''}</div>`;
  }).join('');
  const phase = S.phase === 'finished' ? '게임 끝' : `${S.round}라운드 · ${S.phase_label}`;
  render($('#hud-top'), `
    <div class="hud-stock"><div class="res money" title="돈">${uiIcon('coin', 'coin')}<b>${S.cash}<small class="unit">G</small></b></div>${res}</div>
    <button class="res turn" data-act="win" data-win="calendar" title="정산 달력 보기" aria-label="${esc(S.label)} ${esc(phase)}, 정산 달력 보기"><strong>${esc(S.label)} · ${esc(phase)}</strong><span id="clock">${S.room?.paused ? '잠시 멈춤' : ''}</span></button>
    ${settleChip()}
    ${S.event ? `<div class="res event-chip" title="${esc(S.event.text)}">${goodIcon(S.event.good)}<span><small>이번 라운드 사건</small><b>${esc(S.event.title)}</b></span></div>` : ''}`, drafts);
  updateClock();
}

function drawTurn() {
  if (!S.room || S.phase === 'finished') { render($('#hud-turn'), '', drafts); return; }
  const R = S.room; const mine = R.ready.includes(S.country);
  const next = { listing: '거래로', trading: '투자로', invest: '다음 라운드로', exchange: '개발로', buy: '다음 라운드로' }[S.phase] || '다음으로';
  const phaseIcon = { exchange: 'trading', buy: 'invest' }[S.phase] || S.phase;
  // 턴 다이얼: 바깥 고리 = 준비한 나라 수, 가운데 = 지금 단계 그림, 아래 = 누르면 할 일
  const C = 2 * Math.PI * 46, frac = R.need.length ? R.ready.length / R.need.length : 0;
  const ring = `<svg class="turn-ring" viewBox="0 0 104 104" aria-hidden="true"><circle cx="52" cy="52" r="46" class="track"/><circle cx="52" cy="52" r="46" class="fill" stroke-dasharray="${(C * frac).toFixed(1)} ${C.toFixed(1)}"/></svg>`;
  const dial = (cls, attrs, label, sub) => `<button class="turn-dial ${cls}" ${attrs} aria-label="${label}">${ring}<span class="dial-core">${uiIcon(mine ? 'check' : phaseIcon)}</span><span class="dial-label">${label}${sub ? `<small>${sub}</small>` : ''}</span></button>`;
  const btn = !S.is_student ? dial('waiting', 'disabled', 'AI 운영 중', '')
    : mine ? dial('waiting', 'data-act="ready" data-on="0"', '준비 끝', '누르면 취소')
      : dial('', 'data-act="ready" data-on="1"', '준비 완료', next);
  render($('#hud-turn'), `<div class="turn-note">${esc(MODE[R.mode])} · 준비 <b>${R.ready.length}/${R.need.length}</b><b id="countdown"></b></div>${btn}`, drafts);
  updateClock();
}

function updateClock() {
  if (!S?.room || S.phase === 'finished') return;
  const R = S.room;
  const dl = left(R.deadline_ms); const cd = left(R.countdown_ms);
  const clock = $('#clock'); const countdown = $('#countdown');
  const time = R.paused ? '잠시 멈춤' : dl !== null ? `남은 시간 ${mmss(dl)}` : MODE[R.mode];
  if (clock && clock.textContent !== time) clock.textContent = time;
  const nx = cd !== null ? ` · ${Math.ceil(cd / 1000)}초 뒤 넘어가요` : '';
  if (countdown && countdown.textContent !== nx) countdown.textContent = nx;
}
setInterval(updateClock, 1000);

// ---------------------------------------------------------------- menu
// 새로 열린 기능: 이번 라운드에 열렸고 아직 그 창을 안 열어 봤으면 메뉴에 '새' 표시
const fresh = (k) => FEATURES.some((f) => f.win === k && featureAt(S, f).round === S.round && unlocked(S, f.key)) && !visited.has(k);
function drawMenu() {
  const inc = V2() ? 0 : S.offers.filter(incoming).length;
  const items = V2() ? v2.menuItems() : [
    ['market', 'market', '시장', selling(), 0],
    ...(unlocked(S, 'trade') ? [['trade', 'trade', '협상', trading(), inc]] : []),
    ...(unlocked(S, 'deals') ? [['deals', 'news', '계약', dealsHot(), dealsBadge()]] : []),
    ...(S.pollution && unlocked(S, 'globe') ? [['globe', 'compass', '지구촌', (S.aid?.orgs || []).some((o) => o.urgent), 0]] : []),
    ...(unlocked(S, 'invest') ? [['invest', 'invest', '경영', S.phase === 'invest', 0]] : []),
    ['goals', 'goals', '목표', false, shortages().length],
    ['log', 'log', '기록', false, 0],
  ];
  if (S.phase === 'finished' && !V2()) items.unshift(['result', 'result', '결과', true, 0]); // v2는 menuItems가 넣음
  const snd = fun ? fun.soundOn() : true;
  render($('#hud-menu'), items.map(([k, ico, t, hot, badge]) => `<button data-act="win" data-win="${k}" aria-pressed="${win === k}" class="${hot ? 'hot' : ''} ${fresh(k) ? 'fresh' : ''}">
    <span class="ico">${uiIcon(ico)}</span>${t}${badge ? `<span class="badge">${badge}</span>` : fresh(k) ? '<span class="badge new">새</span>' : ''}</button>`).join('')
    + (V2() ? '' : `<button data-act="sound" class="menu-sound" aria-pressed="${snd}" aria-label="소리 ${snd ? '끄기' : '켜기'}"><span class="ico">${uiIcon(snd ? 'sound' : 'mute')}</span>소리</button>`), drafts);
}

// ---------------------------------------------------------------- notifications
// 잠깐 뜨는 알림은 2개까지만(새것이 오면 오래된 것을 닫고, 같은 제목은 바꿔 끼운다). 정보를 한꺼번에 쏟지 않게.
const TOAST_MAX = 2;
function pushToast(t) {
  const id = ++toastSeq;
  const same = toasts.findIndex((x) => x.title === t.title); if (same >= 0) toasts.splice(same, 1);
  while (toasts.length >= TOAST_MAX) toasts.shift();
  toasts.push({ id, ...t, until: t.ms ? Date.now() + t.ms : null });
  drawToasts();
  if (t.ms) setTimeout(() => { const i = toasts.findIndex((x) => x.id === id); if (i >= 0) { toasts.splice(i, 1); drawToasts(); } }, t.ms);
}
function persistentToasts() {
  const out = [];
  if (V2()) {
    if (S.room?.paused) out.push({ sig: 'paused', kind: 'warn', icon: 'pause', title: '잠시 멈췄어요', text: '선생님이 게임을 멈췄어요.' });
    if (!S.is_student && S.phase !== 'finished') out.push({ sig: 'ai', kind: 'warn', icon: 'ai', title: 'AI가 운영 중', text: '지금은 선생님이 우리 나라를 AI에게 맡겼어요.' });
    return [...out, ...v2.toasts()].filter((t) => !dismissed.has(t.sig));
  }
  if (S.room?.paused) out.push({ sig: 'paused', kind: 'warn', icon: 'pause', title: '잠시 멈췄어요', text: '선생님이 게임을 멈췄어요. 시간도 멈춰 있어요.' });
  if (!S.is_student && S.phase !== 'finished') out.push({ sig: 'ai', kind: 'warn', icon: 'ai', title: 'AI가 운영 중', text: '지금은 선생님이 우리 나라를 AI에게 맡겼어요.' });
  const sh = trading() ? shortages() : []; // 주민 요청 카드는 살 수 있는 거래 단계에만(다른 단계는 수도 말풍선·정산 준비 칩으로)
  if (sh.length) {
    const sig = 'short:' + S.round + ':' + sh.map((r) => `${r.good}${r.short}`).join(',');
    // 주민 요청서: 모자란 물건마다 그림·채운 정도·몇 개 더
    const rows = sh.map((r) => `<div class="need-row">${icon(r.good)}<span class="need-name">${esc(r.label)}<small>${esc(r.purpose.split('(')[0].trim())}</small></span>
      <span class="need-bar" aria-hidden="true"><i style="width:${Math.round(100 * Math.min(1, r.have / Math.max(1, r.need)))}%"></i></span><em>${r.short}개 더</em></div>`).join('');
    out.push({ sig, kind: 'warn need', icon: 'warn', title: `${S.label} 주민들이 기다려요`,
      html: `${rows}<p class="need-foot">${S.round}라운드(이번 라운드) 정산 전에 구해야 해요.</p>${needMoney(sh)}`,
      text: sh.map((r) => `${r.label} ${r.short}개 (${r.purpose})`).join(', '),
      actions: [[S.market_open === false ? (trading() ? '시세판에서 구하기' : '시세판 보기') : trading() ? '시장에서 구하기' : '시장 보기', 'market'], ['협상하기', 'trade']] });
  }
  for (const o of (S.fta_offers || []).filter((x) => x.status === 'pending' && x.to === S.country)) {
    out.push({ sig: 'fta:' + o.id, kind: 'envoy', icon: 'mail', title: `${gname(o.from)}가 무역 협정을 제안했어요`,
      text: '협정을 맺으면 두 나라 사이 거래에 관세가 없어져요.', actions: [['수락', `fta:${o.id}:1`], ['거절', `fta:${o.id}:0`]] });
  }
  const aiAnswers = S.offers.filter((o) => incoming(o) && o.ai && o.kind === 'sell' && o.status === 'pending');
  if (aiAnswers.length) { // 의뢰서에 온 '팔게요' 답(2026-12-04)
    const goods = [...new Set(aiAnswers.map((o) => o.give.good))];
    out.push({ sig: 'aianswers:' + aiAnswers.map((o) => o.id).join(','), kind: 'envoy', icon: 'mail', title: `의뢰서에 답이 왔어요 ${aiAnswers.length}건`,
      text: goods.map((g) => label(g)).join(', '), html: `<div class="envoy-deal">${goods.map((g) => icon(g)).join('')}<span class="deal-side"><small>${goods.map((g) => esc(label(g))).join(' · ')}</small>${aiAnswers.slice(0, 3).map((o) => countryFlag(o.from)).join('')}</span></div>`,
      actions: [['답 보기', `mgood:${goods[0]}`]] });
  }
  const aiOffers = S.offers.filter((o) => incoming(o) && o.ai && o.kind === 'buy');
  if (aiOffers.length) { // AI 나라의 사기 제안은 카드 하나로 모아 시장(팔기 쪽)으로 안내
    const goods = [...new Set(aiOffers.map((o) => o.get.good))];
    out.push({ sig: 'aioffers:' + aiOffers.map((o) => o.id).join(','), kind: 'envoy', icon: 'mail', title: `사고 싶다는 제안 ${aiOffers.length}건`,
      text: goods.map((g) => label(g)).join(', '), html: `<div class="envoy-deal">${goods.map((g) => icon(g)).join('')}<span class="deal-side"><small>${goods.map((g) => esc(label(g))).join(' · ')}</small>${aiOffers.slice(0, 3).map((o) => countryFlag(o.from)).join('')}</span></div>`,
      actions: [['제안 보기', `mgood:${goods[0]}`]] });
  }
  for (const o of S.offers.filter((x) => incoming(x) && !x.ai)) {
    out.push({ sig: 'offer:' + o.id, kind: 'envoy', icon: 'mail', title: `${gname(o.from)} 사절단이 왔어요`, text: offerText(o), html: envoyHtml(o),
      actions: [['수락', `respond:${o.id}:1`], ['거절', `respond:${o.id}:0`]] });
  }
  return out.filter((t) => !dismissed.has(t.sig));
}
// 주민 요청 카드 아래: 시장에 없는 물건, 돈이 모자란 정도, 그다음에 살 물건(몇 라운드 뒤)
function needMoney(sh) {
  const none = sh.filter((r) => !(S.market || []).some((o) => o.good === r.good && o.seller !== S.country));
  const cost = sh.filter((r) => !none.includes(r)).reduce((a, r) => a + r.short * priceOf(r.good), 0);
  const out = [];
  for (const r of none) out.push(S.market_open === false ? `시세판에 ${esc(r.label)}이(가) 없어요. 의뢰서를 올려 보세요.`
    : `아직 시장에 ${esc(r.label)}을(를) 파는 나라가 없어요. 협상하기로 만드는 나라에 물어보거나 다음 라운드 시장을 기다려요.`);
  if (cost > S.cash) out.push(`사려면 약 ${cost}G가 필요한데 지금 ${S.cash}G예요. <b>${cost - S.cash}G 모자라요.</b> 남는 물건을 팔면 살 수 있어요.`);
  const later = upcomingBuys().filter((x) => x.round > S.round).slice(0, 2);
  if (later.length) out.push(`그다음: ${esc(buysText(later))}`);
  return out.length ? `<p class="need-money">${out.join('<br>')}</p>` : '';
}
function drawToasts() {
  if (!S) return;
  const list = [...persistentToasts(), ...toasts.slice().reverse()];
  render($('#toasts'), list.map((t) => `<div class="toast ${t.kind || ''}" role="status"><span class="t-ico">${t.badge ? badgeIcon(t.badge) : uiIcon(t.icon || 'bell')}</span>
    <div class="t-body"><b>${esc(t.title)}</b>${t.html || esc(t.text || '')}
    ${t.actions ? `<div class="t-actions">${t.actions.map(([txt, a]) => `<button class="btn ${a.endsWith(':0') ? 'ghost' : ''}" data-act="toast" data-do="${esc(a)}">${esc(txt)}</button>`).join('')}</div>` : ''}</div>
    <button class="x" data-act="dismiss" data-sig="${esc(t.sig || '')}" data-id="${t.id || ''}" aria-label="알림 닫기">${uiIcon('cross')}</button></div>`).join(''), drafts);
}

// 물건 더미: 그림을 개수만큼(최대 5개) 겹쳐 놓고 숫자를 붙인다
function pile(good, qty) {
  const n = Math.max(1, Math.min(5, qty || 1));
  return `<span class="pile">${Array.from({ length: n }, () => icon(good)).join('')}<b>${qty}</b></span>`;
}
const coins = (g) => `<span class="pile coins">${uiIcon('coin', 'coin')}${g >= 30 ? uiIcon('coin', 'coin') : ''}${g >= 80 ? uiIcon('coin', 'coin') : ''}<b>${g}G</b></span>`;
// 받은 제안: 상대가 내미는 것 ↔ 우리가 내줄 것
function envoyHtml(o) {
  const side = (x) => (x ? pile(x.good, x.qty) : '');
  const theirs = o.kind === 'buy' ? coins(o.cash) : side(o.give);
  const ours = o.kind === 'sell' ? coins(o.cash) : side(o.get);
  return `<div class="envoy-deal">${countryFlag(o.from)}<span class="deal-side"><small>받을 것</small>${theirs}</span><span class="deal-x">${uiIcon('trade')}</span><span class="deal-side"><small>줄 것</small>${ours}</span></div>`;
}

// 의뢰 게시판: AI 나라가 직접 거래로 사 줄 물건. 내 창고에 있는 물건만 보여 준다(qty·price는 그 나라가 받아들이는 한도)
function requestBoard(good = null) {
  const mine = [...(S.requests || []), ...(S.peer_requests || [])].filter((q) => q.country !== S.country && (!good || q.good === good) && stockOf(q.good).free + stockOf(q.good).listed > 0);
  if (!mine.length) return '';
  const note = S.market_open === false ? (trading() ? '협상하기를 눌러 팔자고 제안해요.' : '거래 단계에 팔자고 제안할 수 있어요.')
    : trading() ? '시장에서 못 구한 물건이에요. 직접 협상해서 팔아 보세요.'
    : '거래가 시작되면 이 나라들이 시장에서 싼 물건부터 사 가요. 남는 물건은 거래 단계에 직접 팔 수 있어요.';
  return `<div class="board"><h3>${uiIcon('news')} 의뢰 게시판 <small>다른 나라가 사고 싶어해요</small></h3><p class="board-tip">${note}</p>
    <ul class="board-list">${mine.map((q) => `<li class="board-note${q.student ? ' peer' : ''}">${countryFlag(q.country)}<div><b>${esc(gname(q.country))}${q.student ? ` <small>학생 나라 · ${q.posted ? '의뢰서' : '모자라요'}</small>` : ''}</b>
      <span>${icon(q.good)} ${esc(q.label)} <b>${q.qty}개</b>${q.student && !q.posted ? ` · 기준 ${q.price}G` : `까지 · 개당 <b>${q.price}G</b> 이하`}</span></div>
      ${trading() ? `<button class="btn" data-act="request" data-to="${q.country}" data-good="${q.good}">협상하기</button>` : ''}</li>`).join('')}</ul></div>`;
}

// ---------------------------------------------------------------- windows
function openWin(k) { win = k; visited.add(k); drawWindow(); drawMenu(); tutorial?.update(S, win); }
function openNation(key) { nationKey = key; openWin('nation'); }
function openTrade(to) { if (to) drafts['of-to'] = to; openWin('trade'); }

// 같은 나라·물건·세대·가격의 주문은 한 줄로 합친다(엔진은 내놓을 때마다 주문을 따로 만든다).
function mergeOrders(list) {
  const m = new Map();
  for (const o of list) {
    const k = `${o.seller}|${o.good}|${o.gen}|${o.price}`;
    if (m.has(k)) { const x = m.get(k); x.qty += o.qty; x.oids.push(o.oid); }
    else m.set(k, { ...o, oids: [o.oid] });
  }
  return [...m.values()];
}
const buyCtl = (o) => `<div class="controls">${stepper('bq-' + o.oid, { max: o.qty, label: '구매 수량', unit: '개' })}<button class="btn" data-act="buy" data-oid="${o.oid}" data-oids="${o.oids.join(',')}">사기</button></div>`;

// 시장: 화면을 꽉 채우는 창. 왼쪽(휴대폰은 위) 물건 진열대에서 물건을 고르면 그 물건의 사기·팔기만 보인다.
function pickMarketGood() {
  if (marketGood && GOODS.includes(marketGood)) return marketGood;
  const short = shortages()[0]?.good;
  if (trading() && short) return short;
  if (marketTab === 'sell') { const own = S.stock.find((r) => r.free > 0 && r.good === S.main) || S.stock.find((r) => r.free > 0); if (own) return own.good; }
  if (short) return short;
  return S.market.find((o) => o.seller !== S.country)?.good || S.main || GOODS[0];
}
function marketShelf(cur, offers) {
  const short = new Map(); for (const r of shortages()) short.set(r.good, (short.get(r.good) || 0) + r.short);
  const asked = new Set((S.requests || []).filter((q) => q.country !== S.country).map((q) => q.good));
  return `<nav class="mk-shelf" aria-label="물건 고르기">${GOODS.map((g) => {
    const os = offers.filter((o) => o.good === g), cnt = os.reduce((a, o) => a + o.qty, 0);
    const low = os.length ? Math.min(...os.map((o) => o.price)) : null, st = stockOf(g), sh = short.get(g);
    return `<button class="mk-good${g === cur ? ' on' : ''}${sh ? ' short' : ''}" data-act="mgood" data-good="${g}" aria-pressed="${g === cur}">
      <span class="mk-pic">${goodIcon(g)}</span><b>${esc(label(g))}</b>
      <small>${cnt ? `${S.market_open === false ? '' : '시장 '}${cnt}개 · ${low}G부터` : S.market_open === false ? '파는 나라 없음' : '시장에 없음'}</small><small>내 창고 ${st.free}개${st.listed ? ` · 판매 중 ${st.listed}` : ''}</small>
      ${sh ? `<i class="mk-flag bad">−${sh}</i>` : asked.has(g) && st.free + st.listed > 0 ? `<i class="mk-flag ask" title="의뢰가 있어요">의뢰</i>` : ''}</button>`;
  }).join('')}</nav>`;
}
function marketWindow() {
  const offers = mergeOrders(S.market.filter((x) => x.seller !== S.country));
  const g = pickMarketGood();
  const items = offers.filter((o) => o.good === g).sort((a, b) => a.price - b.price);
  if (!S.market_open) return negoMarket(g, offers, items);
  const buy = items.map((o) => {
    const cls = o.price < o.reference ? 'cheap' : o.price > o.reference ? 'dear' : '';
    return `<li class="row"><div class="name"><b class="country-label">${countryFlag(o.seller)}${esc(o.seller_label)}</b><small>${o.seller_is_student ? '학생 · ' : ''}${genTxt(o.good, o.gen).trim() ? genTxt(o.good, o.gen).trim() + ' · ' : ''}${o.qty}개 판매 중</small></div>
      <div class="price ${cls}">${o.price}G<small>기준 ${o.reference}G</small></div>
      ${trading() ? buyCtl(o) : ''}</li>`;
  }).join('');
  const sell = S.stock.filter((r) => r.free > 0 && r.good === g).map((r) => {
    const k = `${r.good}-${r.gen}`;
    return `<li class="row">${icon(r.good)}<div class="name"><b>${esc(r.label)}${genTxt(r.good, r.gen)}</b><small>창고 ${r.free}개 · 기준 ${S.quotes[r.good][r.gen]}G</small></div>
      <div class="controls"><label class="inline">수량${stepper('lq-' + k, { max: r.free, label: '내놓을 수량', unit: '개' })}</label>
      <label class="inline">개당${stepper('lp-' + k, { max: 999, value: S.quotes[r.good][r.gen], label: '개당 가격', unit: 'G' })}</label>
      <button class="btn" data-act="list" data-good="${r.good}" data-gen="${r.gen}">내놓기</button></div></li>`;
  }).join('');
  const mine = S.my_orders.filter((o) => o.good === g).map((o) => `<li class="row">${icon(o.good)}<div class="name"><b>${esc(o.label)}${genTxt(o.good, o.gen)} ${o.qty}개</b><small>기준 ${o.reference}G</small></div>
    <div class="price">${o.price}G</div>
    <div class="controls">${stepper('rp-' + o.oid, { max: 999, value: o.price, label: '새 가격', unit: 'G' })}<button class="btn ghost" data-act="reprice" data-oid="${o.oid}">가격 변경</button>
    <button class="btn ghost" data-act="cancel" data-oid="${o.oid}">거두기</button></div></li>`).join('');
  const st = stockOf(g), need = shortages().filter((r) => r.good === g).reduce((a, r) => a + r.short, 0);
  const head = `<header class="mk-head"><span class="mk-pic big">${goodIcon(g)}</span><div><h3>${esc(label(g))}</h3>
    <p>기준 ${S.quotes[g][1]}G${GEN_GOODS.includes(g) ? ' (1세대)' : ''} · 내 창고 ${st.free}개${st.listed ? ` · 판매 중 ${st.listed}개` : ''}${need ? ` · <b class="dear">정산 때 ${need}개 모자라요</b>` : ''}</p></div></header>`;
  const buyCol = `<section class="mk-col buy"><h4>${uiIcon('market')} 사기 <small>${trading() ? '초록 = 기준보다 쌈' : '거래 단계에 살 수 있어요'}</small></h4>
    <ul class="rows">${buy || `<li class="row empty">지금 시장에 ${esc(label(g))}이(가) 없어요.${trading() ? ' 협상 테이블에서 직접 사 볼 수 있어요.' : ''}</li>`}</ul></section>`;
  const sellCol = `<section class="mk-col sell"><h4>${uiIcon('listing')} 팔기 <small>판매 중엔 정산에 못 써요 · 안 팔리면 돌아와요</small></h4>
    ${S.tariff ? `<p class="tariff-note">${uiIcon('coin', 'coin')} 팔리면 판매액의 <b>${S.tariff.export_rate}%</b>는 관세로 내요${(S.ftas || []).length ? ` · 협정국(${S.ftas.map((n) => esc(gname(n))).join('·')})은 0%` : ''}</p>` : ''}
    ${selling() ? requestBoard(g) : ''}<ul class="rows">${selling() ? (sell || `<li class="row empty">창고에 내놓을 ${esc(label(g))}이(가) 없어요.</li>`) : '<li class="row empty">팔기는 판매 등록·거래 단계에 할 수 있어요.</li>'}</ul>
    ${mine ? `<h5>내 판매 목록</h5><ul class="rows">${mine}</ul>` : ''}</section>`;
  return [`시장 · ${S.phase_label}`, `<div class="mk">${marketShelf(g, offers)}<div class="mk-main">${head}<div class="mk-cols">${buyCol}${sellCol}</div></div></div>`];
}

// 협상만 하는 거래(2026-12-03): 시장은 시세판. 사기 = 줄을 골라 개당 값을 불러 흥정 + 의뢰서(2026-12-04), 팔기 = AI의 사기 제안·의뢰·협상 테이블
// 시세판(2026-12-04): 한 줄 = 한 나라(만드는 나라 먼저, 싼 값 순). 줄을 눌러 고른 나라만 흥정 칸이 열린다.
function rowsFirst(g) { // 시세판 맨 위 줄(만드는 나라 먼저, 싼 값 순)의 첫 oid
  const rows = mergeOrders(S.market.filter((x) => x.seller !== S.country && x.good === g));
  rows.sort((a, b) => Number(makes(b.seller, g)) - Number(makes(a.seller, g)) || a.price - b.price || a.seller_label.localeCompare(b.seller_label));
  return trading() ? rows[0]?.oid : null;
}
const makes = (n, g) => (S.profiles?.[n]?.levels?.[g] || 0) > 0;
function boardRow(o, g, open) {
  const cls = o.price < o.reference ? 'cheap' : o.price > o.reference ? 'dear' : '';
  const rep = bidReply[o.oid], gen = genTxt(o.good, o.gen).trim();
  const head = `<button class="q-head" data-act="pick-row" data-good="${g}" data-oid="${o.oid}" aria-expanded="${open}">
      <span class="q-who">${countryFlag(o.seller)}<b>${esc(o.seller_label)}</b><i class="q-tag ${makes(o.seller, g) ? 'maker' : ''}">${makes(o.seller, g) ? '만드는 나라' : '남는 것'}</i></span>
      <span class="q-qty">${gen ? gen + ' · ' : ''}${o.qty}개</span><span class="q-price ${cls}">${o.price}G</span></button>`;
  const body = open && trading() ? `<div class="q-body"><div class="controls"><label class="inline">수량${stepper('bq-' + o.oid, { max: o.qty, label: '살 수량', unit: '개' })}</label>
        <label class="inline">개당${stepper('bp-' + o.oid, { max: 999, value: o.price, label: '부를 값', unit: 'G' })}</label>
        <button class="btn" data-act="bid" data-oid="${o.oid}" data-oids="${o.oids.join(',')}">값 부르기</button></div>
      ${rep ? `<div class="bid-reply ${rep.last ? 'last' : ''}">${countryFlag(o.seller)}<span>${esc(rep.text)}</span><button class="btn" data-act="bid" data-oid="${o.oid}" data-oids="${o.oids.join(',')}" data-price="${rep.unit}">개당 ${rep.unit}G에 사기</button></div>` : ''}</div>` : '';
  return `<li class="qrow${open ? ' on' : ''}">${head}${body}</li>`;
}
// 의뢰서: 내가 올린 것 + AI 나라의 '팔게요' 답 + 새로 쓰기
function wantsHtml(g) {
  const mine = (S.wants || []).filter((w) => w.good === g);
  const open = (S.wants || []).filter((w) => w.status === 'open');
  const answers = S.offers.filter((o) => incoming(o) && o.ai && o.kind === 'sell' && o.give.good === g && o.status === 'pending');
  const ST = { open: '답을 기다려요', done: '다 구했어요', closed: '내림' };
  const list = mine.map((w) => `<li class="want-note ${w.status}">${uiIcon('news')}<div><b>${esc(label(g))}${genTxt(g, w.gen)} ${w.qty}개 · 개당 ${w.price}G까지</b>
      <small>${w.got ? `${w.got}개 구함 · ` : ''}${ST[w.status] || ''}</small></div>${w.status === 'open' ? `<button class="btn ghost" data-act="unwant" data-id="${w.id}">내리기</button>` : ''}</li>`).join('');
  const ans = answers.map((o) => `<li class="row ai-offer">${countryFlag(o.from)}<div class="name"><b>${esc(gname(o.from))}</b>
      <small>${o.give.qty}개를 <b>${o.cash}G</b>에 팔게요 (개당 ${Math.round(o.cash / o.give.qty * 10) / 10}G)${o.note ? ' · ' + esc(o.note) : ''}</small></div>
      <div class="controls"><button class="btn" data-act="respond" data-id="${o.id}" data-acc="1">사기</button>
      <label class="inline">전체${stepper('co-' + o.id, { max: 9999, value: o.cash, label: '다시 부를 전체 값', unit: 'G' })}</label><button class="btn ghost" data-act="counter" data-id="${o.id}">값 부르기</button>
      <button class="btn ghost" data-act="respond" data-id="${o.id}" data-acc="0">거절</button></div></li>`).join('');
  const need = shortages().filter((r) => r.good === g).reduce((a, r) => a + r.short, 0);
  const canPost = selling() && open.length < 2 && !mine.some((w) => w.status === 'open');
  const form = canPost ? `<div class="want-form">${GEN_GOODS.includes(g) ? `<label class="inline">세대${stepper('wg-' + g, { max: 3, label: '세대' })}</label>` : ''}
      <label class="inline">수량${stepper('wq-' + g, { max: 20, value: need || 1, label: '사고 싶은 수량', unit: '개' })}</label>
      <label class="inline">개당 최고${stepper('wp-' + g, { max: 999, value: S.quotes[g][1], label: '개당 최고 값', unit: 'G' })}</label>
      <button class="btn" data-act="want" data-good="${g}">${uiIcon('mail')} 의뢰서 올리기</button></div>` : '';
  if (!list && !ans && !form) return '';
  return `<div class="wants"><h5>${uiIcon('news')} 의뢰서 <small>사고 싶다고 올리면 파는 나라가 답해요 · 2장까지</small></h5>
    ${list ? `<ul class="rows">${list}</ul>` : ''}${ans ? `<ul class="rows">${ans}</ul>` : ''}${form}</div>`;
}
function negoMarket(g, offers, items) {
  const rows = items.slice().sort((a, b) => Number(makes(b.seller, g)) - Number(makes(a.seller, g)) || a.price - b.price || a.seller_label.localeCompare(b.seller_label));   // rowsFirst와 같은 순서
  const pick = bidPick[g] === undefined ? (trading() ? rows[0]?.oid : null) : rows.some((o) => o.oid === bidPick[g]) ? bidPick[g] : null; // 처음엔 맨 위 줄이 열려 있다
  const board = rows.map((o) => boardRow(o, g, o.oid === pick)).join('');
  const mine = S.offers.filter((o) => incoming(o) && o.ai && o.kind === 'buy' && o.get.good === g).map((o) => `<li class="row ai-offer">${countryFlag(o.from)}<div class="name"><b>${esc(gname(o.from))}</b>
      <small>${o.fair ? '<span class="tag fair">공정 무역 제품</span> ' : ''}${esc(label(g))}${genTxt(g, o.get.gen)} ${o.get.qty}개를 <b>${o.cash}G</b>에 사고 싶어요 (개당 ${Math.round(o.cash / o.get.qty * 10) / 10}G)${o.note ? ' · ' + esc(o.note) : ''}</small></div>
      <div class="controls"><button class="btn" data-act="respond" data-id="${o.id}" data-acc="1">팔기</button>
      <label class="inline">전체${stepper('co-' + o.id, { max: 9999, value: o.cash, step: 1, label: '다시 부를 전체 값', unit: 'G' })}</label><button class="btn ghost" data-act="counter" data-id="${o.id}">값 부르기</button>
      <button class="btn ghost" data-act="respond" data-id="${o.id}" data-acc="0">거절</button></div>
      ${S.tariff ? (() => { const tx = Math.round(o.cash * S.tariff.export_rate / 100), pc = prodCostOf(g, o.get.qty), net = o.cash - tx - pc;
        return `<small class="tariff-mini">관세 −${tx}G${pc ? ` · 만든 비용 −${pc}G` : ''} → 남는 돈 <b class="${net >= 0 ? 'up' : 'dear'}">${net >= 0 ? '+' : ''}${net}G</b></small>`; })() : ''}</li>`).join('');
  const st = stockOf(g), need = shortages().filter((r) => r.good === g).reduce((a, r) => a + r.short, 0);
  const sellers = new Set(rows.map((o) => o.seller)).size, low = rows.length ? Math.min(...rows.map((o) => o.price)) : null;
  const head = `<header class="mk-head"><span class="mk-pic big">${goodIcon(g)}</span><div><h3>${esc(label(g))}</h3>
    <p>기준 ${S.quotes[g][1]}G${GEN_GOODS.includes(g) ? ' (1세대)' : ''} · 내 창고 ${st.free}개${need ? ` · <b class="dear">정산 때 ${need}개 모자라요</b>` : ''}</p></div></header>`;
  const buyCol = `<section class="mk-col buy"><h4>${uiIcon('market')} 시세판 <small>${sellers ? `파는 나라 ${sellers}곳 · 가장 싼 값 ${low}G` : '파는 나라 없음'}</small></h4>
    <p class="board-tip">${trading() ? '나라를 눌러 값을 불러요. 싸게 부르면 흥정이 시작돼요.' : '값만 봐요. 흥정은 거래 단계에.'}</p>
    <ul class="qboard">${board || `<li class="row empty">지금 ${esc(label(g))}을(를) 파는 나라가 없어요. 의뢰서를 올려 보세요.</li>`}</ul>
    ${wantsHtml(g)}</section>`;
  const makeIt = (S.levels?.[g] || 0) > 0;
  const sellCol = `<section class="mk-col sell"><h4>${uiIcon('listing')} 팔기 · 협상 <small>사고 싶다는 나라와 협상해요</small></h4>
    ${S.tariff && st.free ? `<p class="tariff-note">${uiIcon('coin', 'coin')}<span>팔면 판매액의 <b>${S.tariff.export_rate}%</b>는 관세${(S.ftas || []).length ? ` · 협정국(${S.ftas.map((n) => esc(gname(n))).join('·')})은 0%` : ''}</span></p>` : ''}
    ${makeIt && prodCostOf(g) ? `<p class="tariff-note prod">${uiIcon('invest')}<span>만든 비용 개당 <b>${prodCostOf(g)}G</b>${Object.keys(S.production_cost?.card_up || {}).length ? ` (생산비 ${S.production_cost.rate}%)` : ''} · 이보다 싸게 팔면 손해</span></p>` : ''}
    ${mine ? `<h5>사고 싶다는 제안</h5><ul class="rows">${mine}</ul>` : ''}
    ${selling() ? requestBoard(g) : ''}
    ${trading() && st.free ? `<p class="nego-go"><button class="btn ghost" data-act="propose-sell" data-good="${g}">${uiIcon('mail')} 협상 테이블에서 팔기 제안</button></p>` : ''}
    ${!mine && !requestBoard(g) ? `<p class="win-note">${!st.free ? '창고에 팔 물건이 없어요.' : trading() ? '아직 이 물건을 사겠다는 나라가 없어요.' : '거래가 시작되면 사고 싶은 나라가 제안을 보내요.'}</p>` : ''}</section>`;
  return [`시세판 · ${S.phase_label}`, `<div class="mk">${marketShelf(g, offers)}<div class="mk-main">${head}<div class="mk-cols">${buyCol}${sellCol}</div></div></div>`];
}

// [−] 값 [+] : 숫자 칸을 직접 치지 않고 눌러서 정한다(칸에 직접 쳐도 된다)
function stepper(key, { min = 1, max = 999, value = 1, step = 1, unit = '', label = '' } = {}) {
  return `<span class="stepper" data-min="${min}" data-max="${max}" data-step="${step}"${label ? ` aria-label="${esc(label)}"` : ''}>
    <button type="button" data-act="step" data-k="${key}" data-d="-1" aria-label="${esc(label)} 줄이기">−</button><input data-k="${key}" type="number" inputmode="numeric" min="${min}" max="${max}" value="${value}"${label ? ` aria-label="${esc(label)}"` : ''}>${unit ? `<i>${unit}</i>` : ''}<button type="button" data-act="step" data-k="${key}" data-d="1" aria-label="${esc(label)} 늘리기">+</button></span>`;
}
function offerSide(side, title, selected) {
  return `<div class="line offer-${side}">${title ? `<b style="min-width:84px">${title}</b>` : ''}
    <label>물건 <select data-k="of-${side}-good">${goodOptions(selected)}</select></label>
    <label class="generation">세대 ${stepper(`of-${side}-gen`, { max: 3, label: '세대' })}</label>
    <label>수량 ${stepper(`of-${side}-qty`, { label: '수량', unit: '개' })}</label></div>`;
}
function tradeWindow() {
  const others = S.countries.filter((n) => n !== S.country);
  const offers = S.offers.slice().reverse().sort((a, b) => Number(incoming(b)) - Number(incoming(a))).map((o) => {
    const status = { pending: '기다리는 중', accepted: '성사', rejected: '거절', cancelled: '취소', expired: '만료' }[o.status];
    const btn = o.status === 'pending' && trading()
      ? (o.to === S.country ? `<button class="btn" data-act="respond" data-id="${o.id}" data-acc="1">수락</button>${o.ai ? `${stepper('co-' + o.id, { max: 9999, value: o.cash, label: '다시 부를 전체 값', unit: 'G' })}<button class="btn ghost" data-act="counter" data-id="${o.id}">값 부르기</button>` : ''}<button class="btn ghost" data-act="respond" data-id="${o.id}" data-acc="0">거절</button>`
        : `<button class="btn ghost" data-act="withdraw" data-id="${o.id}">취소</button>`) : '';
    return `<li class="row ${incoming(o) ? 'incoming' : ''}"><div class="name">${incoming(o) ? '<span class="tag">나에게 온 제안</span> ' : ''}${esc(offerText(o))}
      <small>${o.round}라운드 · ${status}${o.note ? ' · ' + esc(o.note) : ''}</small></div><div class="controls">${btn}</div></li>`;
  }).join('');
  const to = drafts['of-to'] && others.includes(drafts['of-to']) ? drafts['of-to'] : others[0];
  const kind = drafts['of-kind'] || 'sell';
  const KINDS = [['sell', '팔기', '물건을 주고 돈을 받아요'], ['buy', '사기', '돈을 주고 물건을 받아요'], ['barter', '물물교환', '물건끼리 바꿔요']];
  const reply = negoReply && negoReply.to === to ? `<div class="nego-reply ${negoReply.tone}" role="status">${countryFlag(to)}<p>${esc(negoReply.text)}</p>${negoReply.tone === 'yes' ? `<span class="stamp">성사</span>` : negoReply.tone === 'no' && negoReply.counter ? `<button class="btn" data-act="offer" data-cash="${negoReply.counter}">그 값(모두 ${negoReply.counter}G)에 하기</button>` : negoReply.tone === 'no' ? `<span class="stamp no">거절</span>` : ''}</div>` : '';
  const form = trading() ? `<div class="nego offer-form">
      <div class="nego-seats">
        <div class="seat me">${countryFlag(S.country)}<b>${esc(S.label)}</b><small>우리 나라</small></div>
        <div class="nego-title">${uiIcon('trading')}<b>협상 테이블</b></div>
        <div class="seat them">${countryFlag(to)}<b>${esc(gname(to))}</b><small>${S.students.includes(to) ? '학생 나라' : 'AI 나라'}</small></div>
      </div>
      <div class="nego-pick" role="group" aria-label="협상할 나라">${others.map((n) => `<button data-act="nego-to" data-to="${n}" aria-pressed="${n === to}" style="--nc:${countryColor(n)}">${countryFlag(n)}${esc(gname(n))}</button>`).join('')}</div>
      <select data-k="of-to" hidden>${others.map((n) => `<option value="${n}">${esc(gname(n))}</option>`).join('')}</select>
      <div class="nego-kind" role="group" aria-label="거래 방법">${KINDS.map(([k, t, h]) => `<button data-act="nego-kind" data-kind="${k}" aria-pressed="${k === kind}" title="${h}">${t}</button>`).join('')}</div>
      <select data-k="of-kind" hidden>${KINDS.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select>
      <div class="nego-table">
        <div class="tray offer-give"><h4>우리가 내놓을 것</h4>${offerSide('give', '', 'banana')}</div>
        <div class="tray offer-get"><h4>${esc(gname(to))}에게 받을 것</h4>${offerSide('get', '', 'wheat')}</div>
        <div class="tray offer-mix"><h4>돈도 얹기 (물건+돈)</h4><label>누가 <select data-k="of-cashfrom"><option value="none">안 얹음</option><option value="from">우리가 더 줌</option><option value="to">상대가 더 줌</option></select></label> ${uiIcon('coin', 'coin')} ${stepper('of-mixcash', { min: 0, max: 9999, value: 0, step: 5, label: '얹는 돈', unit: 'G' })}</div>
        <div class="tray offer-cash"><h4>${kind === 'buy' ? '우리가 낼 돈' : '받을 돈'} (전체)</h4>${uiIcon('coin', 'coin')} ${stepper('of-cash', { max: 9999, value: 10, step: 5, label: '물건값 전체', unit: 'G' })}
          <p class="nego-calc" aria-live="polite"></p></div>
      </div>
      <div class="nego-hints"></div>
      ${reply}
      <p class="nego-go"><button class="btn" data-act="offer">${uiIcon('mail')} 제안서 내밀기</button></p></div>`
    : '<p class="win-note">협상은 거래 단계에 할 수 있어요.</p>';
  return ['협상 · 직접 거래', `${requestBoard()}${form}<h3>주고받은 제안</h3><ul class="rows">${offers || '<li class="row">아직 제안이 없어요.</li>'}</ul>`];
}

// 버튼마다 '투자 단계가 아니에요'를 붙이지 않는다(창 위에 한 줄로)
const why = (o) => (o.reasons || []).filter((r) => r !== '투자 단계가 아니에요');
function investWindow() {
  const buys = S.phase === 'invest' ? upcomingBuys() : [], need = buys.reduce((a, x) => a + x.qty * x.price, 0);
  const focus = `<div class="form"><div class="line"><label>다음 라운드 주력 산업 <select data-k="focus">${Object.keys(S.levels).map((g) => `<option value="${g}" ${g === S.next_focus ? 'selected' : ''}>${esc(label(g))}</option>`).join('')}</select></label>
    <button class="btn" data-act="focus">정하기</button></div></div>`;
  const plan = buys.length ? `<div class="money-plan ${S.cash >= need ? 'ok' : 'short'}"><b>${uiIcon('coin', 'coin')} 앞으로 살 물건</b>
    <ul>${buys.map((x) => `<li>${icon(x.good)} ${esc(label(x.good))} ${x.qty}개 <span>${x.round}R</span> <em>${costText(x.good, x.qty)}</em></li>`).join('')}</ul>
    <p>지금 ${S.cash}G · 필요 약 ${need}G${S.cash >= need ? '' : ` · <b>${need - S.cash}G 모자라요</b>`}</p></div>` : '';
  return ['나라 경영', `${dashboardHtml()}${S.phase === 'invest' ? '' : '<p class="win-note">투자는 투자 단계에 라운드당 1번(1~7라운드)</p>'}${policyHtml()}${S.phase === 'invest' ? plan : ''}
    ${S.phase === 'invest' ? `<h3>주력 산업 <small class="win-note">지금 ${esc(label(S.focus))}${S.next_focus !== S.focus ? ` → 다음 ${esc(label(S.next_focus))}` : ''}</small></h3>${focus}` : ''}
    ${bankHtml()}`];
}

// ---------------------------------------------------------------- 나라 경영: 상황판 + 정책 카드 슬롯 (2026-12-01)
// 상황판: 나라 살림을 한눈에(누르면 그 창). 경영 카드: 정책 3칸 + 산업 투자 4칸, 투자 단계(1~7라운드)마다 카드 1장(떼어 낼 수 없음, 2026-12-03).
const CARD_ICON = { port: 'ship', office: 'mail', park: 'happy', green: 'compass', fairtrade: 'check', aidhub: 'badge', farmlab: 'invest' };
const CARD_SHORT = { port: '수출 관세 절반 · 계약 3개', office: '협정 3개 · 신뢰도 +20', park: '만족도 라운드마다 +5', green: '우리 오염 절반 · 기여 +60 · 생산비 +25%', fairtrade: '제값에 팔기 · 계약 보너스 2배 · 생산비 +25%', aidhub: '구호 기여 1.5배', farmlab: '밀·바나나 라운드마다 +1' };
function dashboardHtml() {
  const hap = (S.happiness || []).slice(-1)[0], prev = (S.happiness || []).slice(-2)[0];
  const lv = S.levels[S.main] || 0, ups = Object.values(S.levels).reduce((a, x) => a + x, 0);
  const P = S.pollution, A = S.aid, L = S.loan?.active;
  const trust = Object.values(S.trust || {}); const avgT = trust.length ? Math.round(trust.reduce((a, x) => a + x, 0) / trust.length) : 0;
  const tile = (win, ico, t, big, small, cls = '') => `<button class="dash-tile ${cls}" data-act="win" data-win="${win}"><span class="d-ico">${ico}</span><small>${t}</small><b>${big}</b><i>${small}</i></button>`;
  return `<div class="dashboard">
    ${tile('invest', uiIcon('coin', 'coin'), '나라 금고', `${S.cash}G`, L ? `대출 ${L.due}G · ${L.due_round}R에 갚기` : '빚 없음', L && S.cash < L.due ? 'warn' : '')}
    ${tile('goals', uiIcon('happy'), '국민 만족도', hap === undefined ? '-' : Math.round(hap), hap === undefined ? '첫 정산 전' : prev !== undefined && hap !== prev ? `지난 라운드보다 ${hap > prev ? '+' : ''}${Math.round(hap - prev)}` : '그대로', hap !== undefined && hap < 70 ? 'warn' : '')}
    ${tile('invest', icon(S.main), '산업', `Lv.${lv}`, `대표 ${esc(label(S.main))} · 산업 레벨 합 ${ups}`, S.progress.main_levelled ? 'ok' : '')}
    ${unlocked(S, 'deals') ? tile('deals', uiIcon('mail'), '외교', `협정 ${(S.ftas || []).length}/${S.fta_limit || 2}`, `평균 신뢰도 ${avgT}`) : ''}
    ${P && unlocked(S, 'globe') ? tile('globe', uiIcon('compass'), '지구 오염', Math.round(P.level), `${['깨끗', '주의', '위기'][P.stage]} · 우리 배출 ${P.mine_last ?? 0}`, P.stage === 2 ? 'warn' : '') : ''}
    ${A && unlocked(S, 'globe') ? tile('globe', uiIcon('badge'), '지구촌 기여', `${A.points}/${A.max_points}점`, `기여 ${A.contrib}/${A.goal}`, A.points >= A.max_points ? 'ok' : '') : ''}
  </div>`;
}
function policyEffect(kind) {
  const E = S.policy?.effects || {}, T = S.tariff || {};
  if (kind === 'port') return `수출 관세 ${T.export_rate ?? 5}% · 계약 ${S.contract_limit}개까지 · 지금까지 아낀 관세 <b>${E.port || 0}G</b>`;
  if (kind === 'office') return `협정 ${(S.ftas || []).length}/${S.fta_limit}개 · 모든 나라 신뢰도 +20`;
  if (kind === 'park') return `라운드마다 만족도 +5 · 지금까지 <b>+${E.park || 0}</b>`;
  if (kind === 'green') return `우리 오염 배출 절반 · 지금까지 줄인 오염 <b>${E.green || 0}</b> · 생산비 +25%`;
  if (kind === 'fairtrade') return `제값에 팔기 · 계약 보너스 2배 · 더 받은 보너스 <b>${E.fairtrade || 0}G</b> · 생산비 +25%`;
  if (kind === 'aidhub') return `구호 기여 1.5배 · 지금까지 더 쌓인 기여 <b>${E.aidhub || 0}</b>`;
  if (kind === 'farmlab') return '우리 밀·바나나 라운드마다 +1';
  return '';
}
// 착한 정책 카드(생산비 +25%)의 돈 계획(사용자 2026-12-03, 화면만): 이번 라운드에 만든 양으로 어림한다
const COST_UP_CARDS = ['green', 'fairtrade'];
function prodCostAt(upPct) {
  const made = S.production_cost?.round?.made || {}, base = S.base_prices || {};
  return Object.entries(made).reduce((a, [g, q]) => a + Math.max(1, Math.round((base[g] || 0) * 0.4 * (1 + upPct / 100))) * q, 0);
}
function cardCostPlan(f) {
  const P = S.production_cost; if (!P || !P.round) return '';
  const up = Object.values(P.card_up || {}).reduce((a, x) => a + x, 0);
  const now = prodCostAt(up), after = prodCostAt(up + 25), left = S.cash - f.cost;
  const short = left < after;
  return `<small class="cost-plan ${short ? 'dear' : ''}">생산비 라운드마다 약 <b>+${after - now}G</b> · 붙이면 남는 돈 ${left}G / 다음 생산비 약 ${after}G${short ? ' → 덜 만들 수 있어요' : ''}</small>`;
}
function policyHtml() {
  const P = S.policy, fs = S.facilities || []; if (!P) return '';
  const byKind = Object.fromEntries(fs.map((f) => [f.kind, f]));
  const slot = (x, i, kind) => {
    if (!x.card) return `<div class="p-slot empty ${kind === 'invest' ? 'k-invest-empty' : ''}"><small>${kind === 'invest' ? '투자' : '정책'} ${i + 1}</small><b>빈 칸</b></div>`;
    if (x.card === 'invest') return `<div class="p-slot on k-invest"><span class="p-ico">${icon(x.good)}</span><small>${x.since}R</small><b>${esc(x.label)}</b></div>`;
    const f = byKind[x.card] || {};
    return `<div class="p-slot on k-${x.card}"><span class="p-ico">${uiIcon(CARD_ICON[x.card] || 'badge')}</span><small>${x.since}R부터</small><b>${esc(f.label || x.label || x.card)}</b><i>${policyEffect(x.card)}</i></div>`;
  };
  // 산업 투자 카드(대표 산업 먼저)는 투자 칸 4개에, 정책 카드는 정책 칸 3개에 붙는다(사용자 2026-12-03)
  const buys = S.phase === 'invest' ? upcomingBuys() : [], need = buys.reduce((a, x) => a + x.qty * x.price, 0);
  const inv = (S.invest_options || []).slice().sort((a, b) => Number(b.main) - Number(a.main)).map((o) => {
    const mats = [o.ore && `광물 ${o.ore}`, o.machine_gen && `기계 ${o.machine_gen}세대+`].filter(Boolean);
    const no = why(o).filter((t) => t !== '투자 단계가 아니에요');
    return `<div class="p-card k-invest ${o.ok ? 'ready' : ''}"><span class="p-ico">${icon(o.good)}</span>
    <b>${esc(o.label)} Lv.${o.level}→${o.next_level}</b><small>${[o.main && '대표 산업', o.new_industry && '새 산업', mats.length && mats.join(' · ')].filter(Boolean).join(' · ') || '생산 늘리기'}</small><em>${o.cost}G</em>
    ${o.ok ? `<button class="btn" data-act="invest" data-good="${o.good}">장착</button>` : S.phase === 'invest' && no.length ? `<small class="dear" title="${esc(no.join(' · '))}">${esc(no[0])}</small>` : ''}
    ${o.ok && need && S.cash - o.cost < need ? `<small class="dear">투자하면 ${S.cash - o.cost}G 남아요 · 살 물건 약 ${need}G</small>` : ''}</div>`;
  }).join('');
  const pol = fs.filter((f) => !f.built).map((f) => `<div class="p-card k-${f.kind} ${f.ok ? 'ready' : ''}"><span class="p-ico">${uiIcon(CARD_ICON[f.kind] || 'badge')}</span>
    <b>${esc(f.label)}</b><small title="${esc(f.text)}">${esc(CARD_SHORT[f.kind] || f.text)}</small><em>${f.cost}G</em>
    ${COST_UP_CARDS.includes(f.kind) ? cardCostPlan(f) : ''}
    ${f.ok ? `<button class="btn" data-act="build" data-kind="${f.kind}">장착</button>` : S.phase === 'invest' ? `<small class="dear" title="${esc(f.reasons.join(' · '))}">${esc(f.reasons.filter((r) => r !== '투자 단계가 아니에요')[0] || '')}</small>` : ''}</div>`).join('');
  const islots = P.invest_slots || [];
  return `<h3>${uiIcon('badge')} 경영 카드 ${helpBtn('policy')}</h3>
    ${helpText('policy', '투자 단계(1~7라운드)마다 카드 1장을 붙여요. 정책 3칸, 산업 투자 4칸. 붙이면 뗄 수 없어요.')}
    <div class="p-row"><span class="p-row-t">정책 ${P.slots.filter((x) => x.card).length}/${P.slots.length}</span><div class="p-slots">${P.slots.map((x, i) => slot(x, i, 'policy')).join('')}</div></div>
    ${islots.length ? `<div class="p-row"><span class="p-row-t">투자 ${islots.filter((x) => x.card).length}/${islots.length}</span><div class="p-slots inv">${islots.map((x, i) => slot(x, i, 'invest')).join('')}</div></div>` : ''}
    ${inv ? `<h4 class="p-hand-t">산업 투자 카드</h4><div class="p-hand">${inv}</div>` : ''}
    ${pol ? `<h4 class="p-hand-t">정책 카드 <small>7장 중 3장</small></h4><div class="p-hand">${pol}</div>` : ''}`;
}

// (이전) 시설 목록 — 정책 카드로 바뀜(policyHtml)
function facilitiesHtml() {
  const fs = S.facilities || []; if (!fs.length) return '';
  return `<h3>시설 짓기 <small class="win-note">각각 한 번, 산업 투자 대신</small></h3><ul class="rows">${fs.map((f) => `<li class="row ${f.built ? 'done' : ''}">
    <span class="fac-ico">${uiIcon(f.kind === 'port' ? 'ship' : f.kind === 'office' ? 'mail' : 'happy')}</span>
    <div class="name"><b>${esc(f.label)}${f.built ? ' · 지었음' : ''}</b><small>${esc(f.text)}</small>
    ${!f.built && !f.ok && S.phase === 'invest' ? `<small class="dear">${esc(f.reasons.join(' · '))}</small>` : ''}</div>
    <div class="price">${f.cost}G</div>${f.ok ? `<button class="btn" data-act="build" data-kind="${f.kind}">짓기</button>` : ''}</li>`).join('')}</ul>`;
}
// 은행: 50·100G를 빌리고 3라운드 뒤 20%를 더해 갚는다(못 갚으면 남은 돈에 10%가 붙어 다음 라운드로)
function bankHtml() {
  const L = S.loan; if (!L || !unlocked(S, 'bank')) return '';
  const a = L.active;
  const body = a ? `<p class="loan-now">${uiIcon('coin', 'coin')} 빌린 돈 <b>${a.amount}G</b> · <b>${a.due_round}R</b>에 <b>${a.due}G</b> 갚기
      ${S.cash >= a.due ? '<em class="ok">갚을 수 있어요</em>' : `<em class="short">${a.due - S.cash}G 더 필요</em>`}</p>`
    : `<ul class="rows">${L.options.map((o) => `<li class="row"><div class="name"><b>${o.amount}G 빌리기</b>
      <small>${o.due_round}R에 ${o.repay}G 갚기</small></div>
      ${L.ok ? `<button class="btn ghost" data-act="loan" data-amount="${o.amount}">빌리기</button>` : ''}</li>`).join('')}</ul>
      ${L.ok ? '' : `<p class="win-note">${esc(L.reason)}</p>`}${L.last && L.last.status === 'unpaid' ? `<p class="dear">갚지 못한 빚 ${L.last.due}G</p>` : ''}`;
  return `<h3>은행 대출 <small class="win-note">이자 ${L.rate}%</small> ${helpBtn('bank')}</h3>
    ${helpText('bank', `${L.term}라운드 뒤 거래가 끝날 때 갚아요. 한 번에 하나만. 돈이 모자라면 있는 만큼 갚고, 남은 돈에 ${L.late}%가 붙어 다음 라운드로 넘어가요.`)}${body}`;
}

// ---------------------------------------------------------------- 지구촌: 오염 게이지·구호·기여 점수 (RULES_v1 12절)
const STAGE = [['깨끗', 'ok'], ['주의', 'warn'], ['위기', 'bad']];
// 지구 오염: 오른쪽 위 지구. 오염이 오를수록 바다·땅이 어두워지고 매연이 낀다(40 주의, 70 위기)
function drawGlobe() {
  const el = $('#hud-globe'); if (!el) return;
  const P = S.pollution;
  if (!P || !unlocked(S, 'globe')) { render(el, '', drafts); el.hidden = true; return; }
  el.hidden = false;
  const lv = Math.max(0, Math.min(100, P.level)), k = lv / 100;
  const mix = (a, b) => '#' + a.map((x, i) => Math.round(x + (b[i] - x) * k).toString(16).padStart(2, '0')).join('');
  const sea = mix([58, 150, 220], [38, 36, 40]), land = mix([96, 190, 92], [52, 48, 40]), [t, cls] = STAGE[P.stage];
  const smoke = lv >= 20 ? `<g class="smog" opacity="${Math.min(.9, (lv - 15) / 80).toFixed(2)}"><circle cx="20" cy="22" r="9"/><circle cx="30" cy="18" r="8"/><circle cx="42" cy="22" r="9"/><circle cx="24" cy="44" r="8"/><circle cx="38" cy="46" r="9"/></g>` : '';
  render(el, `<button class="globe-btn ${cls}" data-act="win" data-win="globe" title="지구 오염 ${Math.round(lv)}/100 · ${t}" aria-label="지구 오염 ${Math.round(lv)}, ${t}. 지구촌 창 열기">
    <svg viewBox="0 0 64 64" aria-hidden="true"><defs><clipPath id="gl-c"><circle cx="32" cy="32" r="27"/></clipPath><radialGradient id="gl-s" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></radialGradient></defs>
      <circle cx="32" cy="32" r="27" fill="${sea}"/>
      <g clip-path="url(#gl-c)" fill="${land}"><path d="M12 18c6-6 14-6 18-2 3 3 0 7 4 9 3 2 1 7-3 8-5 1-6 6-10 6-5 0-4-6-8-8-4-2-6-9-1-13Z"/><path d="M38 12c5-2 12 1 15 6 2 4-2 6 1 10 2 4-1 8-5 7-3-1-4-5-8-5-4 0-6-4-5-8 0-4-1-8 2-10Z"/><path d="M34 42c4-2 9 0 11 4 2 5-3 9-8 9-4 0-7-3-6-7 0-2 1-5 3-6Z"/></g>
      <g clip-path="url(#gl-c)">${smoke}</g><circle cx="32" cy="32" r="27" fill="url(#gl-s)"/></svg>
    <span class="globe-num">${Math.round(lv)}</span><small>${t}</small></button>`, drafts);
}
const ORG_SHORT = { unhcr: '난민 돕기', wfp: '굶주린 사람에게 식량', msf: '아픈 사람 치료', wwf: '자연 지키기 · 보내면 오염 ↓' };
function globeWindow() {
  const P = S.pollution, A = S.aid;
  if (!P || !A) return ['지구촌', '<p>학생이 있는 게임에서만 열려요.</p>'];
  const [t, cls] = STAGE[P.stage];
  const marks = P.stages.map((x) => `<i class="mark" style="left:${x}%"></i>`).join('');
  const hist = P.history.length ? ` · 지난 ${P.history.map((h) => `${h.round}R ${Math.round(h.after)}`).join(' → ')}` : '';
  const now = P.crisis_now ? '<p class="dear">위기! 모든 나라 식량 −1 · 만족도 −5</p>'
    : P.climate_now.length ? `<p class="dear">기후변화: ${P.climate_now.map((x) => `${esc(x.label)} ${esc(label(x.good))} ${x.delta}`).join(', ')}</p>` : '';
  const food = S.stock.filter((r) => ['wheat', 'banana'].includes(r.good) && r.free > 0);
  const org = (o) => `<li class="row org ${o.urgent ? 'urgent' : ''}"><div class="name" title="${esc(o.text)}"><b>${esc(o.label)}${o.urgent ? ` <span class="tag">긴급 · 기여 ${A.urgent_bonus}배</span>` : ''}</b><small>${esc(ORG_SHORT[o.id] || o.text)}</small></div>
    <div class="controls">${stepper('dc-' + o.id, { max: Math.max(1, S.cash), value: 10, step: 10, label: '보낼 돈', unit: 'G' })}<button class="btn ghost" data-act="donate-cash" data-org="${o.id}">돈 보내기</button>
    ${o.goods.length && food.length ? `<select data-k="dg-${o.id}">${food.map((r) => `<option value="${r.good}">${esc(r.label)} (창고 ${r.free})</option>`).join('')}</select>${stepper('dgq-' + o.id, { max: Math.max(1, ...food.map((r) => r.free)), label: '보낼 수량', unit: '개' })}<button class="btn ghost" data-act="donate-good" data-org="${o.id}">식량 보내기</button>` : ''}</div></li>`;
  const pct = Math.min(100, Math.round(100 * A.contrib / A.goal));
  return ['지구촌', `
    <h3>${uiIcon('compass')} 지구 오염 ${helpBtn('gauge')}</h3>
    ${helpText('gauge', `연료·광물·기계·전자제품을 만들면 올라가고, 라운드마다 ${P.recover}씩 내려가요. <b>${P.stages[0]}</b> 넘으면 기후변화, <b>${P.stages[1]}</b> 넘으면 모든 나라 식량이 줄어요.`)}
    <div class="globe-gauge ${cls}"><span class="gauge-track">${marks}<i style="width:${Math.min(100, P.level)}%"></i></span><b>${P.level} / 100 · ${t}</b></div>
    ${now}<p class="win-note">우리 배출 <b>${P.mine_last ?? 0}</b>${P.green ? ' (발전소로 절반)' : ''}${hist}</p>
    <h3>${uiIcon('happy')} 지구촌 기여 <small class="win-note">${A.points}/${A.max_points}점</small> ${helpBtn('contrib')}</h3>
    ${helpText('contrib', '구호로 보낸 돈·식량과 산업 투자·정책 카드에 쓴 돈이 쌓여요.')}
    <div class="contrib"><span class="deal-bar"><i style="width:${pct}%"></i></span><small>${A.contrib} / ${A.goal}</small></div>
    <h3>${uiIcon('mail')} 구호 보내기 ${helpBtn('aid')}</h3>
    ${helpText('aid', `남는 돈이나 식량을 보내요. 세계 자연 기금은 기여 ${A.wwf_per_point}마다 오염 −1. '긴급' 단체는 기여 ${A.urgent_bonus}배.`)}
    <ul class="rows">${A.orgs.map(org).join('')}</ul>
    ${A.mine.length ? `<details class="deal-past"><summary>우리가 보낸 구호 ${A.mine.length}건</summary><ul class="rows">${A.mine.map((x) => `<li class="row"><div class="name"><b>${x.round}R · ${esc((A.orgs.find((o) => o.id === x.org) || {}).label || x.org)}</b><small>${x.good ? `${esc(label(x.good))} ${x.qty}개` : `${x.cash}G`} → 기여 +${x.points}${x.urgent ? ' (긴급)' : ''}</small></div></li>`).join('')}</ul></details>` : ''}`];
}

// ---------------------------------------------------------------- 계약·협정 창
const dealsOpen = () => S.phase === 'listing' || S.phase === 'trading';
function dealsBadge() {
  return (S.contracts || []).filter((k) => k.status === 'offer').length * (dealsOpen() ? 1 : 0)
    + (S.fta_offers || []).filter((o) => o.status === 'pending' && o.to === S.country).length;
}
function dealsHot() { return dealsOpen() && (S.contracts || []).some((k) => k.status === 'offer' || (k.status === 'active' && trading())); }
function contractRow(k) {
  const left = k.qty - k.delivered, free = stockOf(k.good).free;
  const head = `${countryFlag(k.buyer)}<div class="name"><b>${esc(k.buyer_label)} · ${icon(k.good)} ${esc(k.label)} ${k.qty}개</b>
    <small>개당 <b>${k.price}G</b> (기준 ${S.quotes[k.good][1]}G) · 보너스 <b>${k.bonus}G</b> · ${k.deadline}R까지</small>`;
  if (k.status === 'offer') {
    return `<li class="row deal offer">${head}<small>모두 ${k.qty * k.price + k.bonus}G · 창고 ${free}개</small></div>
      ${dealsOpen() ? `<button class="btn" data-act="take" data-id="${k.id}">계약하기</button>` : ''}</li>`;
  }
  if (k.status === 'active') {
    const can = Math.min(left, free);
    return `<li class="row deal active">${head}<span class="deal-bar"><i style="width:${Math.round(100 * k.delivered / k.qty)}%"></i></span>
      <small>${k.delivered}/${k.qty}개 보냄 · 받은 돈 ${k.paid}G</small></div>
      ${trading() && can > 0 ? `<div class="controls">${stepper('dq-' + k.id, { max: can, value: can, label: '보낼 수량', unit: '개' })}<button class="btn" data-act="deliver" data-id="${k.id}">보내기</button></div>`
        : `<small class="win-note">${trading() ? '창고에 없어요' : '거래 단계에 보내요'}</small>`}</li>`;
  }
  const st = { done: ['완료', 'ok'], failed: ['기한 지남 · 신뢰도 −10', 'dear'], expired: ['받지 않음', ''] }[k.status] || ['', ''];
  return `<li class="row deal past"><div class="name"><b>${esc(k.buyer_label)} · ${esc(k.label)} ${k.delivered}/${k.qty}개</b><small class="${st[1]}">${st[0]}</small></div></li>`;
}
function dealsWindow() {
  const ks = S.contracts || [];
  const offers = ks.filter((k) => k.status === 'offer'), active = ks.filter((k) => k.status === 'active');
  const past = ks.filter((k) => !['offer', 'active'].includes(k.status) && k.status !== 'expired');
  const T = S.tariff || {};
  const partners = S.ftas || [];
  const others = S.countries.filter((n) => n !== S.country);
  const fta = (S.fta_offers || []).filter((o) => o.status === 'pending');
  const ftaRow = (n) => {
    const t = (S.trust || {})[n] || 0, ai = !S.students.includes(n);
    const inc = fta.find((o) => o.from === n && o.to === S.country), out = fta.find((o) => o.from === S.country && o.to === n);
    const ctl = partners.includes(n) ? '<em class="ok">협정 중 · 관세 없음</em>'
      : inc ? `<button class="btn" data-act="fta-respond" data-id="${inc.id}" data-acc="1">수락</button><button class="btn ghost" data-act="fta-respond" data-id="${inc.id}" data-acc="0">거절</button>`
        : out ? '<em>답을 기다려요</em>'
          : partners.length >= S.fta_limit ? '' : `<button class="btn ghost" data-act="fta" data-to="${n}">협정 맺기</button>`;
    return `<li class="row fta">${countryFlag(n)}<div class="name"><b>${esc(gname(n))}</b><small>${ai ? `신뢰도 ${t}` : '학생 나라'}</small></div><div class="controls">${ctl}</div></li>`;
  };
  return ['계약 · 무역 협정', `
    <h3>${uiIcon('news')} 납품 계약 <small class="win-note">${active.length}/${S.contract_limit}개</small> ${helpBtn('contract')}</h3>
    ${helpText('contract', '다른 나라 정부가 시장보다 비싸게 사 줘요. 기한 안에 다 보내면 보너스, 못 지키면 그 나라 신뢰도 −10.')}
    <ul class="rows">${[...active, ...offers].map(contractRow).join('') || '<li class="row">지금은 계약이 없어요.</li>'}</ul>
    ${past.length ? `<details class="deal-past"><summary>지난 계약 ${past.length}개</summary><ul class="rows">${past.map(contractRow).join('')}</ul></details>` : ''}
    <h3>${uiIcon('mail')} 무역 협정 · 관세 <small class="win-note">협정 ${partners.length}/${S.fta_limit}개 · 관세 ${T.export_rate ?? T.rate}%</small> ${helpBtn('fta')}</h3>
    ${helpText('fta', `물건을 판 나라는 판매액의 ${T.rate}%를 관세로 내요. 협정을 맺은 나라끼리는 관세가 없어요. AI 나라와는 신뢰도 ${S.fta_ai_trust} 이상이면 협정할 수 있어요.`)}
    <p class="tariff-sum" title="지금까지 ${T.paid_total || 0}G 냄 · ${T.collected_total || 0}G 걷음">이번 라운드 관세 · 냄 <b>${T.paid_round || 0}G</b> · 걷음 <b>${T.collected_round || 0}G</b></p>
    <ul class="rows">${others.map(ftaRow).join('')}</ul>`];
}

// ---------------------------------------------------------------- 규칙 설명 '?' (사용자 2026-12-02: 설명 문장은 늘 펼치지 않는다)
const helpOpen = new Set();
const helpBtn = (id) => `<button class="help-q" data-act="help" data-help="${id}" aria-expanded="${helpOpen.has(id)}" aria-label="설명 보기" title="설명 보기">?</button>`;
const helpText = (id, html) => (helpOpen.has(id) ? `<p class="board-tip help-text">${html}</p>` : '');

// ---------------------------------------------------------------- 정산 달력·나라 소개
// 정산 = 라운드가 끝날 때 창고에서 필요한 물건을 쓰는 것(state.settlement_plan: 1~9라운드에 필요한 개수)
const CAL_GOODS = ['wheat', 'banana', 'electronics', 'fuel', 'ore'];
const GOOD_STORY = {
  banana: '햇볕이 뜨거운 따뜻한 나라라 바나나 농장이 많아요.', wheat: '넓은 들판에서 밀을 많이 길러요.',
  fuel: '땅속에 석유가 많아 연료를 만들어요.', ore: '산과 광산이 많아 광물을 캐요.',
  machine: '공장이 많아 기계를 잘 만들어요.', electronics: '기술이 뛰어나 전자제품을 만들어요.',
};
const needIn = (r, good) => ((S.settlement_plan || []).find((x) => x.round === r)?.rows.find((x) => x.good === good) || {}).need || 0;
// 이번 라운드 정산이 끝났으면(투자 단계) 다음 라운드부터 본다
const planFrom = () => (S.phase === 'invest' || S.settlement?.settled ? S.round + 1 : S.round);
// 다가오는 정산 마감: 연료·광물은 다음에 쓰는 라운드, 식량은 늘어나는 라운드
function deadlines() {
  if (!S.settlement_plan || S.phase === 'finished') return [];
  const from = planFrom(), out = [];
  for (const g of ['fuel', 'ore']) {
    for (let r = from; r <= 9; r++) { const n = needIn(r, g); if (n) { out.push({ round: r, good: g, need: n, have: stockOf(g).free }); break; } }
  }
  // 전자제품: 쓰고 없어지지 않으니 창고 개수가 필요한 개수보다 처음 모자라는 라운드(모자라지 않으면 이번 정산 기준 '준비됨')
  { const have = stockOf('electronics').free; let r0 = null;
    for (let r = from; r <= 9; r++) if (needIn(r, 'electronics') > have) { r0 = r; break; }
    const r = r0 ?? from; if (needIn(r, 'electronics')) out.push({ round: r, good: 'electronics', need: needIn(r, 'electronics'), have, keep: true }); }
  for (let r = Math.max(from, 2); r <= 9; r++) if (needIn(r, 'wheat') > needIn(r - 1, 'wheat')) { out.push({ round: r, food: true, need: needIn(r, 'wheat') }); break; }
  for (const k of (S.contracts || []).filter((x) => x.status === 'active')) {
    out.push({ round: k.deadline, good: k.good, need: k.qty - k.delivered, have: stockOf(k.good).free, contract: k.buyer_label });
  }
  const L = S.loan?.active;
  if (L) out.push({ round: L.due_round, loan: true, need: L.due, have: S.cash });
  return out.sort((a, b) => a.round - b.round);
}
// 몇 라운드 뒤인지: 이번 라운드 / 다음 라운드 / N라운드 뒤
function whenText(r) { const k = r - S.round; return k <= 0 ? '이번 라운드' : k === 1 ? '다음 라운드' : `${k}라운드 뒤`; }
// 짧게(사용자 2026-12-02): 무엇 몇 개 · 몇 라운드. 목록에서는 라운드를 제목에 한 번만 쓴다(withRound = false)
function deadlineText(x, withRound = true) {
  const r = withRound ? ` · ${x.round}R` : '';
  if (x.contract) return `${x.contract} 납품 ${label(x.good)} ${x.need}개${r}`;
  if (x.loan) return `대출 ${x.need}G 갚기${r}`;
  return x.food ? `밀·바나나 ${x.need}개씩${withRound ? ` · ${x.round}R부터` : ' (이번부터)'}` : x.keep ? `${label(x.good)} ${x.need}개 갖고 있기${r}` : `${label(x.good)} ${x.need}개${r}`;
}
// 앞으로 사야 할 물건(우리가 만들지 않는 것만): 정산 달력을 따라 창고를 써 보며 처음 모자라는 라운드와 대략 값
// 값 = 시장의 가장 싼 다른 나라 물건. 시장에 없으면 지금 시세로 어림한다. 기계·전자제품은 만드는 나라가 다음 라운드에
// 세대를 올릴 수 있어 '지금 세대 ~ 한 세대 위' 범위로 보여 주고, 계산은 넉넉하게 위쪽 값을 쓴다.
function priceRange(g) {
  const ls = (S.market || []).filter((o) => o.good === g && o.seller !== S.country).map((o) => o.price);
  if (ls.length) return [Math.min(...ls), Math.min(...ls)];
  const q = (S.quotes || {})[g] || {}, mg = (S.maker_gen || {})[g];
  if (mg) return [q[mg] || 0, q[mg + 1] || q[mg] || 0];
  const p = Math.round((S.prices || {})[g] || q[1] || 0); return [p, p];
}
const priceOf = (g) => priceRange(g)[1];
const costText = (g, n) => { const [lo, hi] = priceRange(g); return lo === hi ? `약 ${n * hi}G` : `약 ${n * lo}~${n * hi}G`; };
function upcomingBuys(rounds = 3) {
  if (!S.settlement_plan || S.phase === 'finished') return [];
  const from = planFrom(), out = [];
  for (const g of CAL_GOODS) {
    if ((S.levels[g] || 0) > 0) continue; // 우리가 만드는 물건은 생산으로 채워진다
    let have = stockOf(g).free + stockOf(g).listed, first = null, qty = 0;
    for (let r = from; r < from + rounds && r <= 9; r++) {
      const n = needIn(r, g); if (!n) continue;
      if (g === 'electronics') { if (n > have) { first = first ?? r; qty += n - have; have = n; } } // 쓰고 없어지지 않음
      else { const short = Math.max(0, n - have); have = Math.max(0, have - n); if (short) { first = first ?? r; qty += short; } }
    }
    if (qty) out.push({ good: g, qty, round: first, price: priceOf(g) });
  }
  return out.sort((a, b) => a.round - b.round);
}
function buysText(list) { return list.map((x) => `${x.round}라운드(${whenText(x.round)}) ${label(x.good)} ${x.qty}개 ${costText(x.good, x.qty)}`).join(', '); }
// 정산 달력(9라운드 표)은 화면에 늘 펼쳐 두지 않고, 위쪽 라운드 표시나 정산 준비 칩을 누를 때만 연다(사용자 2026-12-02).
// 정산 내역은 바로 다음 정산(가장 가까운 라운드) 하나만 보여 준다.
function nextDeadlines() {
  const d = deadlines(); if (!d.length) return d;
  return d.filter((x) => x.round === d[0].round);
}
function deadlineList() {
  const d = nextDeadlines();
  return d.length ? `<ul class="deadlines">${d.map((x) => `<li class="${x.food ? '' : x.have >= x.need ? 'ok' : 'short'}" data-round="${x.round}">${x.food ? icon('wheat') + icon('banana') : x.loan ? uiIcon('coin', 'coin') : icon(x.good)}<span class="dl-text">${esc(deadlineText(x, false))}</span>${x.food ? '' : `<em>${x.have >= x.need ? '준비됨' : `${x.need - x.have}${x.loan ? 'G' : '개'} 더`}</em>`}</li>`).join('')}</ul>` : '';
}
function calendarHtml() {
  // 앞으로 3라운드만(사용자 2026-12-02: 9라운드 표·창고 열은 너무 복잡). 필요 없는 물건 줄은 뺀다
  const from = planFrom();
  const plan = (S.settlement_plan || []).filter((p) => p.round >= from && p.round < from + 3); if (!plan.length) return '';
  const head = plan.map((p) => `<th class="${p.round === S.round ? 'now' : ''}">${p.round === S.round ? '이번' : `${p.round}R`}<small>${p.round === S.round ? `${p.round}R` : whenText(p.round)}</small></th>`).join('');
  const rows = CAL_GOODS.filter((g) => plan.some((p) => needIn(p.round, g))).map((g) => `<tr><th>${icon(g)}<span>${esc(label(g))}</span></th>${plan.map((p) => { const n = needIn(p.round, g); return `<td class="${p.round === S.round ? 'now' : ''}${n && (g === 'fuel' || g === 'ore') ? ' op' : ''}">${n ? `${n}개` : '-'}</td>`; }).join('')}</tr>`).join('');
  return `<div class="cal-wrap"><table class="settle-cal"><thead><tr><th></th>${head}</tr></thead><tbody>${rows}</tbody></table></div>
    <p class="win-note">라운드가 끝날 때 쓰는 개수 · 전자제품은 갖고만 있으면 돼요</p>`;
}
// HUD: 다음 정산 준비(연료·광물 마감)
function settleChip() {
  const d = nextDeadlines().filter((x) => !x.food && !x.contract && !x.loan && !(x.keep && x.have >= x.need)).slice(0, 3); // 전자제품은 모자랄 때만
  if (!d.length) return '';
  const tip = d.map(deadlineText).join(' / ');
  return `<button class="res settle-chip" data-act="win" data-win="calendar" title="${esc(tip)} · 누르면 정산 달력" aria-label="정산 준비: ${esc(tip)}. 정산 달력 보기"><small>정산 준비</small>
    ${d.map((x) => `<span class="sc-line ${x.have >= x.need ? 'ok' : 'short'}">${icon(x.good)}<b>${x.round}R까지 ${x.need}개</b><i>${x.have >= x.need ? '준비됨' : `지금 ${x.have}개`}</i></span>`).join('')}</button>`;
}
const introKey = () => `trade-intro:${S.room?.code || 'solo'}:${S.country}`;
function introSeen() { try { return localStorage.getItem(introKey()) === '1'; } catch (e) { return false; } }
function markIntro() { try { localStorage.setItem(introKey(), '1'); } catch (e) { /* private mode */ } }
function introWindow() { return [`${S.label}에 온 걸 환영해요`, `${introBody()}<p class="intro-go"><button class="btn" data-act="win" data-win="market">시장으로 가기</button></p>`]; }
function introBody() {
  if (V2()) return v2.introBody();
  const made = Object.entries(S.levels).filter(([, lv]) => lv > 0).map(([g]) => g);
  const buy = CAL_GOODS.filter((g) => !made.includes(g));
  const target = S.progress?.export_target;
  // 처음 소개는 정산 대신 나라 이야기(역사·인구·기후, js/nation-lore.js). 정산은 위쪽 라운드 표시를 누르면 본다
  return `
    <p class="intro-lead">${esc(GOOD_STORY[S.main] || '')} 이제 여러분이 ${esc(S.label)}를 이끌어요.</p>
    <div class="intro-grid">
      <div class="intro-box main"><small>대표 산업</small><b>${icon(S.main)} ${esc(label(S.main))} <span class="lv">Lv.${S.levels[S.main] || 0}</span></b>
        <p>한 번 키우면 산업 점수 만점</p></div>
      <div class="intro-box"><small>우리가 만드는 물건</small><b>${made.map((g) => `${icon(g)} ${esc(label(g))} <span class="lv">Lv.${S.levels[g]}</span>`).join('<br>')}</b></div>
      <div class="intro-box need"><small>사 와야 하는 물건</small><b>${buy.map((g) => `${icon(g)} ${esc(label(g))}`).join('<br>') || '없어요'}</b></div>
      ${target ? `<div class="intro-box"><small>수출 목표</small><b>${target}G</b><p>다른 나라가 쓴 우리 물건 값</p></div>` : ''}
    </div>
    ${loreHtml(S.country, esc)}`;
}
// 처음 들어올 때: 지도를 불러오는 동안 전체 화면으로 우리 나라 소개. 지도가 준비되면 '게임 시작하기'가 켜진다
let introOpen = false;
function mapReady() {
  if (worldFallback) return true;
  if (!world) return false;
  const m = world.models ? world.models() : null;
  return !m || m.loaded + m.failed >= m.total || Date.now() - (ensureWorld.at || 0) > 15000;
}
// 늦게 들어왔거나 단계 시간이 흐르는 중이면 지도를 기다리지 않고 바로 시작할 수 있다(지도는 뒤에서 계속 불러온다)
const hurry = () => !!S && (S.round > 1 || S.phase !== (V2() ? 'exchange' : 'listing') || (S.room && S.room.deadline_ms !== null && S.room.deadline_ms !== undefined));
function drawIntroScreen() {
  const el = $('#intro-screen');
  if (!introOpen) { if (!el.hidden) { el.hidden = true; el.innerHTML = ''; } return; }
  const ready = mapReady();
  if (!el.dataset.built) {
    el.hidden = false; el.dataset.built = '1';
    el.innerHTML = `<div class="intro-card"><header class="intro-head">${countryFlag(S.country)}<div><small>${S.round}라운드 · 우리 나라 소개</small><h1>${esc(S.label)}에 온 걸 환영해요</h1></div></header>
      <div class="intro-scroll">${introBody()}</div>
      <footer class="intro-foot"><div class="intro-load"><span class="bar"><i></i></span><b></b></div>
        <button class="btn intro-start" data-act="intro-start" disabled>게임 시작하기</button></footer></div>`;
  }
  const btn = el.querySelector('.intro-start'), status = el.querySelector('.intro-load b'), quick = !ready && hurry();
  el.classList.toggle('ready', ready);
  btn.disabled = !ready && !quick;
  const t = ready ? '지도가 준비됐어요!' : quick ? '시간이 흐르고 있어요. 바로 시작해도 지도는 곧 나타나요.' : '세계 지도를 준비하고 있어요…';
  if (status.textContent !== t) status.textContent = t;
}
setInterval(() => { if (introOpen) drawIntroScreen(); }, 500);
function startGame() {
  introOpen = false; markIntro(); drawIntroScreen();
  if (V2()) { v2.stage($('#fun'), false); advisor?.update(S); }   // v2: 소개를 닫으면 바로 '1라운드 · 무역' 알림판
  const home = world?.nations?.find((n) => n.key === S.country);
  const shift = innerWidth > 900 ? START_DIST * 0.22 : 0;
  if (home) world.flyTo(home.center.x - shift, home.center.z, START_DIST, 1.6);
}

function goalsWindow() {
  const p = S.progress;
  const pct = p.export_target > 0 ? Math.min(100, p.export_value / p.export_target * 100) : 0;
  const st = S.settlement.rows.map((r) => `<tr><td>${icon(r.good)} ${esc(r.label)}</td><td>${esc(r.purpose)}</td><td>${r.need}</td><td>${r.have}</td><td class="${r.short ? 'bad' : ''}">${r.short ? `${r.short}개 부족` : '충분'}</td></tr>`).join('');
  return ['우리 나라 목표', `
    <h3>수출 목표</h3><p>다른 나라에서 쓰인 우리 물건 <b>${fmt(p.export_value, 0)}</b> / ${p.export_target}G</p>
    <div class="bar"><i style="width:${pct}%"></i></div>
    <div class="stat"><span>대표 산업(${esc(label(S.main))})을 키웠나요?</span><b>${p.main_levelled ? '키웠어요' : '아직이에요'}</b></div>
    <div class="stat"><span>평균 만족도</span><b>${fmt(p.avg_happy)}</b></div>
    <div class="stat"><span>운영 자원 부족</span><b>${p.operating_short_days}일</b></div>
    <div class="stat"><span>급히 산 자원 비용</span><b>${p.emergency_paid}G</b></div>
    <h3>배지 <small class="win-note">${fun ? `${fun.earnedCount()}/${fun.badgeTotal}` : ''}</small></h3>${fun ? fun.badgesHtml(true) : ''}
    <h3>이번 라운드 정산</h3><table><thead><tr><th>물건</th><th>쓰임</th><th>필요</th><th>창고</th><th>상태</th></tr></thead><tbody>${st}</tbody></table>
    <h3>다음 정산${nextDeadlines().length ? ` · ${nextDeadlines()[0].round}R` : ''}</h3>${deadlineList()}
    <p><button class="btn ghost" data-act="win" data-win="calendar">정산 달력 보기</button> <button class="btn ghost" data-act="win" data-win="intro">우리 나라 소개 다시 보기</button></p>`];
}
// 정산 달력 창: 위쪽 라운드 표시·정산 준비 칩을 누르면 열린다
function calendarWindow() {
  const d = nextDeadlines();
  return ['정산 달력', `
    <h3>다음 정산${d.length ? ` · ${d[0].round}R (${whenText(d[0].round)})` : ''}</h3>${deadlineList() || '<p class="win-note">남은 정산이 없어요.</p>'}
    <h3>앞으로 3라운드</h3>${calendarHtml()}`];
}

function logWindow() {
  const mine = S.transactions_this_round.map((t) => `<li class="row">${esc(txText(t))}</li>`).join('');
  return ['이번 라운드 기록', `<h3>우리 나라 거래</h3><ul class="rows">${mine || '<li class="row">아직 거래가 없어요.</li>'}</ul>
    <h3>세계의 거래</h3><ul class="rows">${(S.world_trades || []).map((t) => `<li class="row">${esc(txText(t))}</li>`).join('') || '<li class="row">아직 거래가 없어요.</li>'}</ul>`];
}

function nationWindow() {
  const key = nationKey; const p = S.profiles?.[key] || {};
  const listings = mergeOrders(S.market.filter((o) => o.seller === key)).sort((a, b) => a.price - b.price);
  const levels = Object.entries(p.levels || {}).filter(([, lv]) => lv > 0).map(([g, lv]) => `${icon(g)} ${esc(label(g))} Lv.${lv}`).join(' · ');
  const canTrade = trading() && S.countries.includes(key);
  return [gname(key), `<p>${p.student ? '학생이 운영해요' : 'AI가 운영해요'}${p.evaluated === false ? ' · AI 전용 나라' : ''}</p>
    ${GOOD_STORY[p.main] ? `<p class="intro-lead">${esc(GOOD_STORY[p.main])}</p>` : ''}
    ${loreHtml(key, esc)}
    <p>대표 산업 <b>${esc(label(p.main) || '-')}</b> · 주력 <b>${esc(label(p.focus) || '-')}</b></p><p>${levels}</p>
    <h3>시장에 내놓은 물건</h3><ul class="rows">${listings.map((o) => `<li class="row">${icon(o.good)}<div class="name"><b>${esc(o.label)}${genTxt(o.good, o.gen)}</b><small>${o.qty}개</small></div>
      <div class="price">${o.price}G<small>기준 ${o.reference}G</small></div>${trading() ? buyCtl(o) : ''}</li>`).join('') || '<li class="row">지금 내놓은 물건이 없어요.</li>'}</ul>
    ${S.countries.includes(key) ? `<p style="margin-top:12px"><button class="btn" data-act="propose" data-to="${key}" ${canTrade ? '' : 'disabled'}>${canTrade ? '직접 거래 제안하기' : '거래 단계에서 제안할 수 있어요'}</button></p>` : '<p class="win-note">이 나라와는 직접 거래할 수 없어요.</p>'}`];
}

function resultWindow() {
  const r = myResult();
  if (!r) return ['결과', '<p>결과를 계산하는 중이에요.</p>'];
  return ['결과 · 우리 나라 목표 달성도', `<p><span class="big-score">${fmt(r.total)}</span> 점 · <span class="tag" style="font-size:1.1rem">${esc(r.grade)} 등급</span></p>
    ${Object.entries(PARTS).filter(([k]) => r.parts[k] !== undefined).map(([k, t]) => `<div class="stat"><span>${t}</span><b>${fmt(r.parts[k])}점</b></div>`).join('')}`];
}

const WINDOWS = { intro: introWindow, globe: globeWindow, deals: dealsWindow, market: marketWindow, trade: tradeWindow, invest: investWindow, goals: goalsWindow, calendar: calendarWindow, log: logWindow, nation: nationWindow, result: resultWindow };
// 시장 창은 위쪽 재고 줄(높이가 바뀜) 바로 아래부터 화면 끝까지 채운다(넓은 화면)
function fitMarket() {
  const el = $('#window'), top = $('#hud-top');
  if (!el) return;
  // 연습 항해 미션 패널이 시장 창과 같은 줄(넓은 화면 오른쪽 위)에 있으면 그 아래부터
  const mis = $('#hud-mission'), mr = mis && !mis.hidden ? mis.getBoundingClientRect() : null;
  const misBottom = mr && mr.height && mr.top < 60 && mr.left < innerWidth - 144 ? mr.bottom : 0;
  el.style.top = win === 'market' && top && innerWidth > 700 ? `${Math.round(Math.max(top.getBoundingClientRect().bottom, misBottom) - el.offsetParent?.getBoundingClientRect().top + 8)}px` : '';
}
addEventListener('resize', fitMarket);
function drawWindow() {
  const el = $('#window');
  const W = V2() ? v2.windows : WINDOWS;
  if (!win || !S || !W[win] || (win === 'nation' && !nationKey)) { el.hidden = true; render(el, '', drafts); $('#game').classList.remove('v2-win'); return; }
  const [title, body] = W[win]();
  el.hidden = false; el.className = `hud-window win-${win}${V2() ? ' v2' : ''}`;
  $('#game').classList.toggle('v2-win', V2());   // v2: 창이 열리면 지도 나라 막대·거래 표·확대 버튼·준비 안내를 숨긴다(화면이 복잡, 2026-12-10)
  fitMarket();
  const emblem = win === 'nation' ? countryFlag(nationKey) : win === 'intro' ? countryFlag(S.country) : uiIcon(V2() ? ({ cards: 'goals', swap: 'trade', mine: 'invest', bank: 'coin', goals: 'result', more: 'log' }[win] || win) : win);
  render(el, `<header class="win-head"><span class="win-emblem">${emblem}</span><h2>${esc(title)}</h2><button class="close" data-act="close" aria-label="창 닫기">${uiIcon('cross')}</button></header>
    <div class="win-body">${lastMsg ? `<p class="win-note" role="status">${esc(lastMsg)}</p>` : ''}${body}</div>`, drafts);
  syncOfferForm();
}

// 생산비(RULES_v1 14절): 물건 qty개를 만든 비용. 생산비가 없는 수업이면 0
function prodCostOf(good, qty = 1) { const u = S.production_cost?.per_unit?.[good]; return u ? u * qty : 0; }

// 관세 영수증: 판 나라가 판매액의 관세를 내고, 산 나라 정부가 걷는다(협정국은 0%). 학생이 낀 돈 거래만.
function tariffReceipt(kind, to, cash) {
  if (kind === 'barter') return '';
  const fta = (S.ftas || []).includes(to);
  if (kind === 'sell') {
    const rate = fta ? 0 : S.tariff.export_rate, t = Math.round(cash * rate / 100), full = Math.round(cash * S.tariff.rate / 100);
    const pc = prodCostOf($('.offer-form select[data-k="of-give-good"]')?.value, num($('.offer-form input[data-k="of-give-qty"]')?.value || 1));   // 팔 물건을 만든 비용
    return `<div class="tariff-receipt ${fta ? 'fta' : ''}"><span>받을 돈 <b>${cash}G</b></span><span>관세 ${rate}% <b class="down">−${t}G</b></span><span>실제로 받는 돈 <b>${cash - t}G</b></span>
      ${pc ? `<span>만든 비용 <b class="down">−${pc}G</b></span><span>남는 돈 <b class="${cash - t - pc >= 0 ? 'up' : 'down'}">${cash - t - pc >= 0 ? '+' : ''}${cash - t - pc}G</b></span><span></span>` : ''}
      ${fta ? `<em>협정국이라 관세 0G · ${full}G 아낌</em>` : `<em>협정을 맺으면 관세 0G(${t}G 아낌)</em>`}</div>`;
  }
  const rate = fta ? 0 : S.tariff.rate, t = Math.round(cash * rate / 100);
  return `<div class="tariff-receipt buy ${fta ? 'fta' : ''}"><span>낼 돈 <b>${cash}G</b></span>${fta ? '<em>협정국이라 관세 없음</em>' : `<span>상대가 내는 관세 <b class="up">+${t}G</b> → 우리 정부</span>`}</div>`;
}

// 협상 테이블 도움말: 전체 값 ÷ 수량 = 개당 값, 의뢰 한도(개당 값 × 수량 = 전체 최대), 판매 중이라 못 쓰는 재고
function syncNegoHints() {
  const form = $('.offer-form'); if (!form) return;
  const val = (k) => form.querySelector(`input[data-k="${k}"], select[data-k="${k}"]`)?.value; // 조절기 버튼도 data-k가 있어서 입력 칸만
  const kind = val('of-kind'), to = val('of-to'), cash = num(val('of-cash'));
  const side = kind === 'buy' ? 'get' : 'give', good = val(`of-${side}-good`), qty = Math.max(1, num(val(`of-${side}-qty`)) || 1);
  const calc = form.querySelector('.nego-calc'), hints = form.querySelector('.nego-hints');
  if (calc) {
    const per = Number.isFinite(cash) ? Math.round(cash / qty * 10) / 10 : null;
    const req = negoReq && kind === 'sell' && negoReq.to === to && negoReq.good === good ? negoReq : null;
    calc.innerHTML = kind === 'barter' ? '' : `${esc(label(good))} ${qty}개에 전체 <b>${Number.isFinite(cash) ? cash : '-'}G</b> = 개당 <b>${per === null ? '-' : per}G</b>`
      + (S.tariff && Number.isFinite(cash) && cash > 0 ? tariffReceipt(kind, to, cash) : '')
      + (req ? `<br><span class="${qty > req.qty || (per !== null && per > req.price) ? 'over' : 'fit'}">의뢰 한도: 개당 ${req.price}G 이하, ${req.qty}개까지 → ${Math.min(qty, req.qty)}개면 전체 <b>${Math.min(qty, req.qty) * req.price}G</b>까지 받아 줘요</span>` : '');
  }
  if (hints) {
    const g = kind === 'buy' ? null : val('of-give-good'), st = g ? stockOf(g) : null;
    hints.innerHTML = st && st.listed ? `<p class="nego-listed">${icon(g)} ${esc(label(g))} ${st.listed}개는 시장에 판매 중이라 제안에 쓸 수 없어요(창고 ${st.free}개).
      <button class="btn ghost" data-act="unlist" data-good="${g}">판매 거두기</button></p>` : '';
  }
}
document.addEventListener('input', (e) => { if (e.target.closest('.offer-form')) syncNegoHints(); if (e.target.closest('.swap-form')) v2?.syncSwap(); });

function syncOfferForm() {
  const form = $('.offer-form');
  if (!form) return;
  setTimeout(syncNegoHints, 0);
  const kind = $('[data-k="of-kind"]', form).value;
  $('.offer-give', form).hidden = kind === 'buy';
  $('.offer-get', form).hidden = kind === 'sell';
  $('.offer-cash', form).hidden = kind === 'barter';
  const mix = $('.offer-mix', form); if (mix) mix.hidden = kind !== 'barter';
  for (const side of ['give', 'get']) {
    const good = form.querySelector(`[data-k="of-${side}-good"]`).value;
    form.querySelector(`[data-k="of-${side}-gen"]`).closest('label').hidden = !GEN_GOODS.includes(good);
  }
}
document.addEventListener('change', (e) => { if (e.target.closest('.offer-form')) syncOfferForm(); });

// ---------------------------------------------------------------- draw
function onPhase() {
  const key = `${S.round}:${S.phase}`;
  if (key === phaseKey) return;
  const first = phaseKey === null;
  if (!first && phaseKey.split(':')[0] !== String(S.round)) visited.clear();
  phaseKey = key;
  lastMsg = '';
  negoReply = null;
  // The market opens by itself on its turn; other phases open their own window.
  marketGood = null; // 단계가 바뀌면 물건을 다시 고른다(판매 등록: 대표 물건, 거래: 모자란 물건)
  for (const k in bidPick) delete bidPick[k];
  if (V2()) win = v2.onPhase(S.phase);
  else if (S.phase === 'listing') { marketTab = 'sell'; win = 'market'; }
  else if (S.phase === 'trading') { marketTab = 'buy'; win = 'market'; }
  else if (S.phase === 'invest') win = 'invest';
  else if (S.phase === 'finished') win = 'result';
  // 처음 들어올 때: 지도를 불러오는 동안 전체 화면 소개(이 기기에서 방·나라당 한 번, 나중에는 목표 창에서 다시 보기)
  if (first && S.is_student && S.phase !== 'finished' && !introSeen()) introOpen = true;
  // 단계 시작 알림은 띄우지 않는다: 위쪽 단계 표시·단계별 창·라운드 카드·선장이 이미 알려 준다
}

function draw() {
  if (!S) return;
  $('#app').hidden = true;
  $('#entry-map').style.display = 'none';
  $('#game').hidden = false;
  onPhase();
  if (win) visited.add(win);
  updateMap();
  drawIntroScreen();
  drawTop();
  drawGlobe();
  drawMenu();
  drawTurn();
  drawWindow();
  drawToasts();
  drawNeeds();
  if (V2()) { v2.stage($('#fun'), introOpen); if (!introOpen) advisor?.update(S); return; }   // 소개 화면이 닫힌 뒤 알림판 → 선장   // v2: 단계 알림판·라운드 결과, 조언은 advisor-v2.js
  tutorial?.update(S, win);
  fun?.update(S);      // 라운드 카드를 먼저 그려야 선장이 카드가 닫힐 때까지 기다린다
  advisor?.update(S);
}

// 주민 요청: 우리 수도 위 말풍선(모자란 물건 그림), 다 구하면 '주민들이 기뻐해요'
function drawNeeds() {
  const sh = shortages();
  const sig = sh.length ? `${S.round}:` + sh.map((r) => `${r.good}${r.short}`).join(',') : '';
  if (needWas && !sig && needWas.startsWith(`${S.round}:`) && trading()) {
    pushToast({ kind: 'ok', icon: 'happy', title: `${S.label} 주민들이 기뻐해요!`, text: '필요한 물건을 모두 구했어요. 정산 걱정 끝!', ms: 5000 });
  }
  needWas = sig;
  render($('#need-bubble'), sh.length ? `<button data-act="toast" data-do="${V2() ? 'swap' : 'market'}" aria-label="주민 요청: ${esc(sh.map((r) => `${r.label} ${r.short}개`).join(', '))}">
    ${sh.map((r) => `<span class="nb-item">${icon(r.good)}<b>${r.short}</b></span>`).join('')}</button>` : '', drafts);
}
function placeNeeds() {
  requestAnimationFrame(placeNeeds);
  const el = $('#need-bubble'); if (!el) return;
  const p = S && world?.capitalScreen && el.firstElementChild ? world.capitalScreen(S.country, 0.75) : null;
  if (!p || !p.ok) { if (!el.hidden) el.hidden = true; return; }
  el.hidden = false; el.style.transform = `translate(${p.x.toFixed(0)}px, ${p.y.toFixed(0)}px)`;
}
requestAnimationFrame(placeNeeds);

// 입력값을 바꿀 때 화면에 이미 있는 칸에도 바로 넣는다(창이 열려 있으면 다시 그리지 않으므로)
function setDraft(k, v) {
  drafts[k] = String(v);
  for (const el of document.querySelectorAll(`[data-k="${CSS.escape(k)}"]`)) el.value = String(v);
}
// 조언 버튼: 알맞은 창을 연다(게임 행동은 학생이 직접 한다)
function advisorAction(a) {
  if (V2() && (a.startsWith('swap') || a.startsWith('seek:'))) return v2.advise(a);   // 'swap', 'swap:got', 'seek:카드'
  if (a.startsWith('market:')) { // 'market:sell:물건-세대:수량' → 팔기 탭에 수량을 채워 연다
    const [, tab, gk, qty] = a.split(':'); marketTab = tab; if (gk) marketGood = gk.split('-')[0]; openWin('market'); if (gk && qty) setDraft('lq-' + gk, qty); return; }
  if (a.startsWith('trade:')) { // 'trade:나라:물건:수량:값' → 사기 제안서를 채워서 연다
    const [, to, good, qty, cash] = a.split(':');
    for (const [k, v] of Object.entries({ 'of-kind': 'buy', 'of-get-good': good, 'of-get-qty': qty, 'of-cash': cash, 'of-to': to })) if (v) setDraft(k, v); // 값(가격)은 비워 두면 학생이 정한다
    openWin('trade'); return;
  }
  openWin(a);
}

// ---------------------------------------------------------------- actions
async function act(el) {
  const a = el.dataset.act;
  if (a === 'join') return join();
  if (!me) return;
  if (V2() && a.startsWith('v2-') || V2() && a === 'toast' && el.dataset.do?.startsWith('v2')) { await v2.act(el); return; }
  if (a === 'win') { win = win === el.dataset.win ? null : el.dataset.win; return draw(); }
  if (a === 'sound') { fun?.toggleSound(); return V2() ? draw() : drawMenu(); }
  if (a === 'help') { const k = el.dataset.help; if (helpOpen.has(k)) helpOpen.delete(k); else helpOpen.add(k); return drawWindow(); }
  if (a === 'step') {
    const box = el.closest('.stepper'), input = box.querySelector('input'), lo = Number(box.dataset.min), hi = Number(box.dataset.max), st = Number(box.dataset.step) || 1;
    let v = num(input.value); if (!Number.isFinite(v)) v = lo;
    v = Math.max(lo, Math.min(hi, v + st * Number(el.dataset.d))); input.value = v; drafts[el.dataset.k] = String(v);
    if (el.closest('.offer-form')) syncNegoHints();
    if (el.closest('.swap-form')) v2?.syncSwap();
    if (/^bd-need-/.test(el.dataset.k)) { drafts['bd-edit'] = '1'; return drawWindow(); }   // v2 게시판: 필요한 자원은 '줄 수 있는 것'에서 빠진다
    return;
  }
  if (a === 'close') { win = null; return draw(); }
  if (a === 'intro-start') { if (mapReady() || hurry()) startGame(); return; }
  if (a === 'mtab') { marketTab = el.dataset.tab; return drawWindow(); }
  if (a === 'mgood') { marketGood = el.dataset.good; return drawWindow(); }
  if (a === 'propose') { openTrade(el.dataset.to); return; }
  if (a === 'propose-sell') { drafts['of-kind'] = 'sell'; drafts['of-give-good'] = el.dataset.good; negoReply = null; return openWin('trade'); }
  if (a === 'request') { // 의뢰 → 협상 테이블에 그 나라·팔기·물건을 놓는다(수량·값은 학생이 정한다)
    drafts['of-to'] = el.dataset.to; drafts['of-kind'] = 'sell'; drafts['of-give-good'] = el.dataset.good; negoReply = null;
    const q = (S.requests || []).find((x) => x.country === el.dataset.to && x.good === el.dataset.good);
    negoReq = q ? { to: q.country, good: q.good, qty: q.qty, price: q.price } : null;
    return openWin('trade');
  }
  if (a === 'nego-to') { drafts['of-to'] = el.dataset.to; return drawWindow(); }
  if (a === 'nego-kind') { drafts['of-kind'] = el.dataset.kind; return drawWindow(); }
  if (a === 'dismiss') {
    if (el.dataset.sig) dismissed.add(el.dataset.sig);
    const i = toasts.findIndex((t) => String(t.id) === el.dataset.id); if (i >= 0) toasts.splice(i, 1);
    return drawToasts();
  }
  if (a === 'toast') {
    const d = el.dataset.do;
    if (d.startsWith('respond:')) { const [, id, acc] = d.split(':'); return result(await me.respond(num(id), acc === '1')); }
    if (d.startsWith('mgood:')) { marketGood = d.split(':')[1]; return openWin('market'); }
    if (d.startsWith('fta:')) { const [, id, acc] = d.split(':'); return result(await me.ftaRespond(num(id), acc === '1')); }
    if (d === 'market') { marketTab = 'buy'; marketGood = null; }
    return openWin(d);
  }
  let r;
  // 조절기(−/+)의 버튼에도 data-k가 붙어 있으니 입력 칸(input·select)에서만 읽는다
  const d = (k) => (drafts[k] !== undefined ? drafts[k] : document.querySelector(`input[data-k="${CSS.escape(k)}"], select[data-k="${CSS.escape(k)}"]`)?.value);
  if (a === 'list') {
    const k = `${el.dataset.good}-${el.dataset.gen}`;
    const price = d('lp-' + k) === undefined || d('lp-' + k) === '' ? S.quotes[el.dataset.good][el.dataset.gen] : num(d('lp-' + k));
    r = await me.list(el.dataset.good, num(d('lq-' + k)), price, num(el.dataset.gen));
    if (r.ok) { delete drafts['lq-' + k]; delete drafts['lp-' + k]; }
  } else if (a === 'reprice') r = await me.reprice(num(el.dataset.oid), num(d('rp-' + el.dataset.oid)));
  else if (a === 'cancel') r = await me.cancel(num(el.dataset.oid));
  else if (a === 'unlist') { // 협상에 쓰려고 그 물건의 판매를 모두 거둔다
    for (const o of S.my_orders.filter((x) => x.good === el.dataset.good)) { r = await me.cancel(o.oid); if (!r?.ok) break; }
    if (r?.ok) r = { ...r, msg: `${label(el.dataset.good)} 판매를 거뒀어요. 이제 제안에 쓸 수 있어요.` };
  }
  else if (a === 'buy') { // 합쳐진 줄: 주문을 차례로 사서 원하는 수량을 채운다
    let want = num(d('bq-' + el.dataset.oid) || 1), got = 0;
    for (const oid of (el.dataset.oids || el.dataset.oid).split(',').map(Number)) {
      const o = S.market.find((x) => x.oid === oid); if (!o || want <= 0) continue;
      const q = Math.min(want, o.qty); r = await me.buy(oid, q);
      if (!r.ok) break; want -= q; got += q;
    }
    if (got && r && !r.ok) r = { ok: true, msg: `${got}개를 샀어요. 나머지는 살 수 없었어요: ${r.msg || ''}` };
  }
  else if (a === 'offer') {
    const kind = d('of-kind') || 'sell';
    const side = (p, g) => {
      const good = d(`of-${p}-good`) || g;
      const gen = GEN_GOODS.includes(good) ? num(d(`of-${p}-gen`) || 1) : 1;
      return { good, gen, qty: num(d(`of-${p}-qty`) || 1) };
    };
    const to = d('of-to') || S.countries.find((n) => n !== S.country);
    const cash = el.dataset.cash ? num(el.dataset.cash) : num(d('of-cash'));   // data-cash = AI가 부른 반대 가격에 하기
    if (el.dataset.cash) setDraft('of-cash', el.dataset.cash);
    const mixFrom = d('of-cashfrom') || 'none', mixCash = num(d('of-mixcash') || 0);
    r = kind === 'sell' ? await me.offerSell(to, side('give', 'banana'), cash)
      : kind === 'buy' ? await me.offerBuy(to, side('get', 'wheat'), cash)
        : await me.offerBarter(to, side('give', 'banana'), side('get', 'wheat'), mixFrom !== 'none' && mixCash > 0 ? mixCash : 0, mixFrom === 'to' ? 'to' : 'from');
    if (r?.ok) {
      const name = gname(to);
      negoReply = r.accepted === true ? { to, tone: 'yes', text: `${name}: 좋아요, 거래합시다! 배가 곧 떠나요.` }
        : r.accepted === false ? { to, tone: 'no', text: (r.msg || '').replace(/^[^:]*:\s*/, `${name}: `) || `${name}: 이번엔 어렵겠어요.`, counter: r.counter, last: r.last }
          : { to, tone: 'wait', text: `${name}에 제안서를 보냈어요. 답을 기다려요.` };
      if (win === 'trade') { drawWindow(); r = null; } // 대답은 협상 테이블 위에 보인다(알림을 겹쳐 띄우지 않음)
    }
  } else if (a === 'bid') { // 시세판 흥정: 개당 값 부르기(data-price = AI 반대 가격에 사기)
    const oid = el.dataset.oid, oids = (el.dataset.oids || oid).split(',').map(Number);
    const price = el.dataset.price ? num(el.dataset.price) : num(d('bp-' + oid) || 0) || (S.market.find((x) => x.oid === Number(oid))?.price ?? 1);
    r = await me.bid(oids, num(d('bq-' + oid) || 1), price);
    if (r?.ok && r.accepted === false) { bidReply[oid] = { unit: r.counter_unit, last: r.last, text: r.msg }; drawWindow(); r = null; }
    else if (r?.ok) delete bidReply[oid];
  } else if (a === 'pick-row') { // 시세판: 나라 줄을 눌러 흥정 칸 열기(다시 누르면 닫기)
    const g = el.dataset.good, oid = num(el.dataset.oid);
    const cur = bidPick[g] === undefined ? (rowsFirst(g)) : bidPick[g]; bidPick[g] = cur === oid ? null : oid; drawWindow(); return;
  } else if (a === 'want') {
    const g = el.dataset.good;
    r = await me.want(g, num(d('wq-' + g) || 1), num(d('wp-' + g) || S.quotes[g][1]), GEN_GOODS.includes(g) ? num(d('wg-' + g) || 1) : 1);
  } else if (a === 'unwant') r = await me.unwant(num(el.dataset.id));
  else if (a === 'counter') {
    r = await me.counter(num(el.dataset.id), num(d('co-' + el.dataset.id)));
  } else if (a === 'respond') r = await me.respond(num(el.dataset.id), el.dataset.acc === '1');
  else if (a === 'withdraw') r = await me.withdraw(num(el.dataset.id));
  else if (a === 'ready') { r = await me.ready(el.dataset.on === '1', S ? `${S.round}:${S.phase}` : null); if (r?.ok) { draw(); r = null; } } // 준비 표시는 다이얼이 보여 준다(알림 없음)
  else if (a === 'invest') r = await me.invest(el.dataset.good);
  else if (a === 'take') r = await me.contractTake(num(el.dataset.id));
  else if (a === 'deliver') { r = await me.contractDeliver(num(el.dataset.id), num(d('dq-' + el.dataset.id))); if (r.ok) delete drafts['dq-' + el.dataset.id]; }
  else if (a === 'fta') r = await me.ftaPropose(el.dataset.to);
  else if (a === 'fta-respond') r = await me.ftaRespond(num(el.dataset.id), el.dataset.acc === '1');
  else if (a === 'build') r = await me.build(el.dataset.kind);
  else if (a === 'loan') r = await me.loan(num(el.dataset.amount));
  else if (a === 'donate-cash') { r = await me.donateCash(el.dataset.org, num(d('dc-' + el.dataset.org))); if (r.ok) delete drafts['dc-' + el.dataset.org]; }
  else if (a === 'donate-good') { const o = el.dataset.org; r = await me.donateGoods(o, d('dg-' + o) || 'banana', num(d('dgq-' + o))); if (r.ok) delete drafts['dgq-' + o]; }
  else if (a === 'focus') r = await me.focus(d('focus') || S.next_focus);
  // 거래가 성사되면 거래 연출(출항!·입항!)이 알려 주므로 '완료' 알림은 띄우지 않는다(잠깐 알림은 2개까지라 밀려나지 않게)
  if (r?.ok && r.accepted !== false && ['respond', 'bid', 'counter'].includes(a) && el.dataset.acc !== '0') { draw(); r = null; }
  if (r) result(r);
}
function result(r) {
  // AI 나라에 보낸 제안은 ok:true여도 accepted:false면 거절이다
  const good = r.ok && r.accepted !== false;
  pushToast({ kind: good ? 'ok' : 'warn', icon: good ? 'check' : 'cross', title: !r.ok ? '안 됐어요' : r.accepted === false ? '거절됐어요' : r.accepted ? '거래 성사!' : '완료', text: r.msg, ms: good ? 2500 : 5000 });
  draw();
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el) { e.preventDefault(); el.disabled = true; act(el).catch((err) => { if (S) pushToast({ kind: 'warn', icon: 'cross', title: '오류', text: err.message, ms: 6000 }); else { lastMsg = err.message; joinForm(); } }).finally(() => { el.disabled = false; }); }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && win) { win = null; draw(); } });

window.addEventListener('pagehide', () => { if (leavePresence) leavePresence(); });
joinForm();
if (drafts['join-room'] && drafts['join-pin']) join();

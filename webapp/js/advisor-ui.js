// Advisor character "마루 선장" for the student screen.
// - First time a student enters a game: a short tour of the screen (resource bar, goals, turn button).
// - Every phase: concrete advice computed from the student's own state (surplus to sell, shortages to buy,
//   the cheapest seller, which industry to invest in), with a button that opens the right window.
// The advisor only reads the state and suggests; it never sends game actions itself.
//
//   const adv = createAdvisor({ root: element, storageKey, onAction: (action) => {...} });
//   adv.update(state)    // after every state change
import { esc } from './dom.js';
import { goodIcon } from './good-icons.js';
import { openingNow, unlocked } from './unlock.js';
import { adviceFor2, tour2 } from './advisor-v2.js';

const NAME = '마루 선장';
const GEN_GOODS = ['machine', 'electronics'];

function face(mood) {
  const portrait = mood === 'warn' || mood === 'happy' ? mood : 'normal';
  const src = new URL(`../assets/advisor/female/${portrait}.png`, import.meta.url);
  return `<img src="${esc(src)}" alt="" width="256" height="256">`;
}

// 받침에 맞는 조사: j('바나나', '이', '가') → '바나나가'
function j(word, withB, withoutB) {
  const w = String(word), c = w.charCodeAt(w.length - 1);
  const has = c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 !== 0 : false;
  return w + (has ? withB : withoutB);
}
const icon = (g) => `<span class="g-${g}">${goodIcon(g)}</span>`;
const genTxt = (g, gen) => (GEN_GOODS.includes(g) ? ` ${gen}세대` : '');

function needOf(S, good) { return S.settlement.rows.filter((r) => r.good === good).reduce((a, r) => a + r.need, 0); }
function freeOf(S, good) { return S.stock.filter((r) => r.good === good).reduce((a, r) => a + r.free, 0); }
function listedOf(S, good) { return S.my_orders.filter((o) => o.good === good).reduce((a, o) => a + o.qty, 0); }
function cheapest(S, good) { return S.market.filter((o) => o.good === good && o.seller !== S.country).sort((a, b) => a.price - b.price)[0]; }

// 도움 수준(교사가 고름, state.room.advisor): many = 매 라운드 코치, normal = 1라운드 코치 → 2~3라운드 질문 힌트
// → 4라운드부터 규칙 경고만(전략 힌트는 선장을 눌렀을 때만), alerts = 규칙 경고만, off = 선장 없음.
export const ADVISOR_LEVELS = { many: '많이', normal: '보통(점점 줄어듦)', alerts: '경고만', off: '끔' };
// v2 '많이'는 1~2라운드만 코치, 3라운드부터 힌트(E12, 사용자 2026-12-08: 선장 말만 따라도 생각하는 학생보다 높아서)
export const V2_MANY_COACH_ROUNDS = 2;
export function stageFor(level, round, rules) {
  if (level === 'many') return rules === 'v2' && round > V2_MANY_COACH_ROUNDS ? 'hint' : 'coach';
  if (level === 'alerts' || level === 'off') return 'quiet';
  return round <= 1 ? 'coach' : round <= 3 ? 'hint' : 'quiet';
}

// 조언 목록: {id, type: 'rule' | 'strategy', mood, text(html), action?: [버튼 글, onAction 값]}
// rule = 모르면 손해 보는 규칙 사실(모자람, 다음 라운드 연료·광물, 받은 제안, 투자 마감) → 늘 알려 준다.
// strategy = 무엇을 얼마에 팔고 언제 투자할지 → 결과를 비슷하게 만들기 쉬워서 단계에 따라 줄인다.
//   coach = 구체적 예시(숫자는 칸에 채우지 않음), hint = 사실 + 질문, quiet = 학생이 선장을 눌렀을 때만 hint.
export function adviceFor(S, stage = 'coach') {
  if (S.rules === 'v2') return adviceFor2(S, stage);   // v2 카드 게임(advisor-v2.js)
  const tips = [];
  const L = (g) => S.goods[g];
  const coach = stage === 'coach';
  const R = (id, mood, text, action) => tips.push({ id, type: 'rule', mood, text, action });
  const T = (id, mood, text, action) => tips.push({ id, type: 'strategy', mood, text, action });
  if (S.phase === 'finished') {
    const r = Object.values(S.results || {}).find((x) => x.label === S.label);
    if (r) R('end', r.total >= 80 ? 'happy' : '', r.total >= 80 ? `훌륭해요! <b>${r.grade}등급</b>이에요.` : `<b>${r.grade}등급</b>이에요. 점수표에서 낮은 부분을 찾아봐요.`, ['결과 보기', 'result']);
    return tips;
  }
  if (!S.is_student) return [{ id: 'ai', type: 'rule', mood: '', text: '지금은 AI가 우리 나라를 맡고 있어요.' }];
  // 새로 열린 기능 소개(라운드마다 하나씩 열기, unlock.js): 열리는 단계에 한 번, 맨 앞에
  const opening = openingNow(S);
  if (opening.length) {
    R(`unlock-${S.round}-${S.phase}`, 'happy', `<b>새 기능!</b> ${opening.map((f) => `<br><b>${f.title}</b> · ${f.text}`).join('')}`,
      [`${opening[0].title} 열기`, opening[0].win]);
  }
  const short = S.settlement.rows.filter((r) => r.short > 0);
  const nextR = S.round + 1, sched = S.operating_schedule || { fuel: [], ore: [] };
  const upcoming = [['fuel', sched.fuel], ['ore', sched.ore]].filter(([g, rs]) => rs.includes(nextR) && freeOf(S, g) - needOf(S, g) < 1).map(([g]) => g);
  const makersOf = (good) => Object.entries(S.profiles || {}).filter(([k, pr]) => k !== S.country && S.countries.includes(k) && pr.levels && pr.levels[good] > 0).map(([k]) => k);

  const nego = S.market_open === false, MK = nego ? '시세판' : '시장';   // 협상만 하는 거래: 시장 = 시세판
  if (S.phase === 'listing') {
    if (short.length) R('pre-short', 'warn', `${short.map((r) => `${icon(r.good)} <b>${esc(r.label)} ${r.short}개</b>`).join(', ')} 모자라요. ${nego ? '<b>의뢰서</b>를 올려 두면 거래 때 답이 와요.' : '<b>거래</b> 단계에 사요.'}`, [`${MK} 보기`, nego ? `market:buy:${short[0].good}-1` : 'market:buy']);
    const surplus = S.stock.filter((r) => r.free > 0).map((r) => ({ ...r, extra: r.free - (r.gen === 1 || !GEN_GOODS.includes(r.good) ? needOf(S, r.good) : 0) })).filter((r) => r.extra > 0).sort((a, b) => (b.good === S.main) - (a.good === S.main) || b.extra - a.extra);
    if (surplus.length) {
      const g = surplus[0], q = S.quotes[g.good][g.gen], rival = cheapest(S, g.good), name = esc(j(g.label + genTxt(g.good, g.gen), '이', '가'));
      if (S.market_open === false) T('sell-' + g.good, '', coach   // 협상만 하는 거래: 시장에 내놓지 않고 제안을 기다린다
        ? `${icon(g.good)} <b>${name}</b> <b>${g.extra}개</b> 남아요. 거래가 시작되면 사겠다는 제안이 와요(기준 <b>${q}G</b>).`
        : `${icon(g.good)} <b>${name}</b> <b>${g.extra}개</b> 남아요. 누가 사 줄지 의뢰 게시판을 볼까요?`,
        ['의뢰 보기', `market:sell:${g.good}-${g.gen}`]);
      else T('sell-' + g.good, '', coach
        ? `${icon(g.good)} <b>${name}</b> <b>${g.extra}개</b> 남아요. 절반쯤 팔아 봐요(기준 <b>${q}G</b>${rival ? ` · 최저 ${rival.price}G` : ''}).`
        : `${icon(g.good)} <b>${name}</b> <b>${g.extra}개</b> 남아요. 몇 개를 얼마에 팔까요?`,
        ['팔기 창 열기', 'market:sell']);
    } else if (coach && S.my_orders.length) T('listed', 'happy', `좋아요! 다 했으면 <b>준비 완료</b>를 눌러요.`);
  }
  if (S.phase === 'trading') {
    for (const r of short) {
      const c = cheapest(S, r.good), makers = makersOf(r.good), names = makers.map((k) => S.names[k] || k), what = `${icon(r.good)} <b>${esc(j(r.label, '이', '가'))}</b> <b>${r.short}개</b> 모자라요.`;
      if (!coach) R('short-' + r.good, 'warn', nego ? `${what} 흥정할까요, 의뢰서를 올릴까요?` : `${what} 시장과 협상 중 어디서 살까요?`, [`${MK} 열기`, nego ? `market:buy:${r.good}-1` : 'market:buy']);
      else if (c) R('short-' + r.good, 'warn', `${what} ${esc(c.seller_label)} <b>${c.price}G</b>가 가장 싸요.${nego ? ' 값을 불러 흥정해 봐요.' : ''}`, [`${MK} 열기`, `market:buy:${r.good}-1`]);
      else if (nego) R('short-' + r.good, 'warn', `${what} 시세판에 없으니 <b>의뢰서</b>를 올려 봐요(기준 ${S.quotes[r.good][1]}G).`, ['의뢰서 쓰기', `market:buy:${r.good}-1`]);
      else R('short-' + r.good, 'warn', `${what} 시장에 없으니 ${names.length ? `<b>${esc(names[0])}</b>에 ` : ''}<b>직접 사자고 제안</b>해 봐요(기준 ${S.quotes[r.good][1]}G).`, ['제안서 쓰기', `trade:${makers[0] || ''}:${r.good}:${r.short}:`]);
    }
    const inc = S.offers.filter((o) => o.status === 'pending' && o.to === S.country);
    if (inc.length) R('offer', '', `제안이 <b>${inc.length}개</b> 왔어요. 이득인지 보고 답해요.`, ['제안 보기', 'trade']);
    for (const g of upcoming) R('next-' + g, 'warn', `${nextR}라운드에 ${icon(g)} <b>${esc(L(g))} 1개</b>가 필요해요. 없으면 비싸게 급히 사요.`, [`${MK} 열기`, 'market:buy']);
    if (coach && !short.length && !inc.length) T('ok-trade', 'happy', `필요한 물건은 다 있어요. 다 했으면 <b>준비 완료</b>!`);
  }
  if (S.phase === 'invest') {
    const main = S.invest_options.find((o) => o.main), any = S.invest_options.filter((o) => o.ok);
    const lastChance = S.round >= 6 && S.round <= 7 && !S.progress.main_levelled;
    if (lastChance) R('inv-deadline', 'warn', `투자는 <b>7라운드까지</b>! 대표 산업을 키워야 산업 점수 15점이에요.`, ['투자 창 열기', 'invest']);
    if (!S.progress.main_levelled && main && !lastChance) T('inv-main', main.ok ? '' : 'warn', main.ok
      ? (coach ? `대표 산업 ${icon(main.good)} <b>${esc(j(main.label, '을', '를'))}</b> 키우면 <b>산업 점수 15점</b>! 비용 <b>${main.cost}G</b>.`
        : `대표 산업을 언제 키울까요? 일찍 키우면 더 많이 만들고, 늦게 키우면 돈을 아껴요.`)
      : `대표 산업 ${icon(main.good)} <b>${esc(j(main.label, '은', '는'))}</b> 아직 못 키워요: ${esc(main.reasons.join(', '))}.`, ['투자 창 열기', 'invest']);
    else if (coach && S.progress.main_levelled && any.length) T('inv-more', 'happy', `대표 산업은 키웠어요. 다음 라운드에 살 물건 값은 남겨 둬요.`, ['투자 창 열기', 'invest']);
    if (S.cash < 60) T('cash-low', 'warn', coach ? `돈이 <b>${S.cash}G</b>뿐이에요. 살 물건 값은 남겨 둬요.` : `돈이 <b>${S.cash}G</b> 남았어요. 다음에 무엇을 사야 할까요?`);
    for (const g of upcoming) R('next-' + g, 'warn', `다음 라운드에 ${icon(g)} <b>${esc(j(L(g), '이', '가'))}</b> 필요해요. 살 돈을 남겨 둬요.`);
  }
  addonAdvice(S, coach, R, T);
  if (coach && !tips.length) T('idle-' + S.phase, '', '할 일을 다 했으면 <b>준비 완료</b>!');
  return tips;
}

// 학생용 추가 규칙(계약·협정·대출, RULES_v1 11절)과 지구촌(오염 게이지·구호·기여, 12절) 조언.
// 규칙 경고(R)는 늘 보이고, 전략 힌트(T)는 코치 단계에서만 구체적으로 말한다(그 밖에는 질문만).
function addonAdvice(S, coach, R, T) {
  const ks = unlocked(S, 'deals') ? S.contracts || [] : [];
  const left = (k) => k.qty - k.delivered;
  // 계약 기한: 이번 라운드 거래가 끝나면 마감
  for (const k of ks.filter((x) => x.status === 'active' && x.deadline === S.round && left(x) > 0)) {
    if (S.phase === 'listing' || S.phase === 'trading') {
      R('contract-due-' + k.id, 'warn', `계약 마감! ${esc(k.buyer_label)}에 ${icon(k.good)} <b>${esc(k.label)} ${left(k)}개</b>를 이번 거래 단계에 보내요.`, ['계약 창 열기', 'deals']);
    }
  }
  // 대출 상환: 갚는 라운드인데 돈이 모자람
  const L = S.loan && S.loan.active;
  if (L && L.due_round === S.round && S.cash < L.due && S.phase !== 'invest') {
    R('loan-due', 'warn', `이번 라운드에 대출 <b>${L.due}G</b>를 갚아요. <b>${L.due - S.cash}G</b> 모자라요.`, ['투자 창 열기', 'invest']);
  }
  // 학생끼리 협정 제안
  const fta = (unlocked(S, 'deals') ? S.fta_offers || [] : []).filter((o) => o.status === 'pending' && o.to === S.country);
  if (fta.length) R('fta-in', '', `${esc(fta.map((o) => S.names[o.from] || o.from).join('·'))}에서 <b>무역 협정</b>을 제안했어요. 맺으면 관세가 없어요.`, ['계약 창 열기', 'deals']);
  // 지구 오염 게이지
  const P = unlocked(S, 'globe') ? S.pollution : null;
  if (P && P.stage > 0 && S.phase === 'listing') {
    R('pollution-' + P.stage, 'warn', P.stage === 2
      ? `지구 오염 <b>${Math.round(P.level)}</b>, <b>위기</b>예요! 모든 나라 식량이 줄어요.`
      : `지구 오염 <b>${Math.round(P.level)}</b>, <b>주의</b>예요. ${P.stages[1]}을 넘으면 모든 나라가 피해를 입어요.`, ['지구촌 창 열기', 'globe']);
  }
  // 긴급 구호 요청(사건 카드와 맞는 단체)
  const urgent = (unlocked(S, 'globe') && S.aid && S.aid.orgs || []).filter((o) => o.urgent);
  if (urgent.length && S.phase !== 'invest') T('aid-urgent', '', coach
    ? `<b>${esc(urgent[0].label)}</b> 긴급 요청! 지금 보내면 기여 <b>${S.aid.urgent_bonus}배</b>예요.`
    : `긴급 구호 요청이 왔어요. 도울까요?`, ['지구촌 창 열기', 'globe']);
  // 계약 제안(판매 등록)·납품(거래)
  if (S.phase === 'listing') {
    const offer = ks.filter((k) => k.status === 'offer').map((k) => ({ k, free: freeOf(S, k.good) - needOf(S, k.good) })).sort((a, b) => b.free - a.free)[0];
    if (offer && ks.filter((k) => k.status === 'active').length < S.contract_limit) {
      const k = offer.k;
      T('contract-offer', '', coach
        ? `${esc(k.buyer_label)}가 ${icon(k.good)} <b>${esc(k.label)} ${k.qty}개</b>를 개당 <b>${k.price}G</b>에 사겠대요(기준 ${S.quotes[k.good][1]}G).`
        : `계약이 들어왔어요. 기한을 지킬 수 있을까요?`, ['계약 창 열기', 'deals']);
    }
  }
  if (S.phase === 'trading' && coach) {
    const k = ks.find((x) => x.status === 'active' && left(x) > 0 && freeOf(S, x.good) - needOf(S, x.good) > 0);
    if (k) T('contract-send', 'happy', `계약한 ${icon(k.good)} <b>${esc(j(k.label, '을', '를'))}</b> 보낼 수 있어요(개당 <b>${k.price}G</b>).`, ['계약 창 열기', 'deals']);
  }
  // 지구촌 기여: 투자 단계에 돈을 어디에 쓸지
  const A = unlocked(S, 'globe') ? S.aid : null;
  if (A && S.phase === 'invest' && S.progress.main_levelled && A.points < A.max_points) {
    T('contrib', '', coach
      ? `지구촌 기여 <b>${A.points}/${A.max_points}점</b>이에요. 투자와 구호가 모두 쌓여요.`
      : `남는 돈을 투자에 쓸까요, 구호에 쓸까요?`, ['지구촌 창 열기', 'globe']);
  }
}

// First-visit tour. target = CSS selector to highlight, show = 이 단계에서 열어 둘 창(''이면 창을 닫고 지도만).
// 설명하는 화면을 실제로 열어 놓고 가리킨다(사용자 2026-12-02). 안내가 끝나면 지금 단계의 창(시장/경영)으로 돌아간다.
function tour(S) {
  if (S.rules === 'v2') return tour2(S, NAME);
  const p = S.progress;
  return [
    { show: '', text: `안녕! 나는 <b>${NAME}</b>이야. ${esc(j(S.label, '을', '를'))} 함께 키워 보자!` },
    { show: '', target: '#hud-top .hud-stock', text: '위쪽은 <b>창고</b>야. 빨간 숫자는 <b>모자란</b> 물건이야.' },
    { show: 'calendar', target: '#window', text: '라운드 표시를 누르면 <b>정산 달력</b>이 열려. 라운드마다 쓰는 물건이 나와.' },
    { show: 'market', target: '#window', text: unlocked(S, 'trade') ? '여기는 <b>시장</b>이야. 남는 물건은 팔고, 모자란 물건은 사.'
      : '여기는 <b>시장</b>이야. 남는 물건은 팔고, 모자란 물건은 사. 다른 메뉴는 하나씩 열려.' },
    { show: 'goals', target: '#window', text: `목표는 우리 물건 <b>${p.export_target}G</b>어치 팔기, 대표 산업 키우기야.` },
    { show: '', target: '#hud-turn', text: '할 일을 마치면 <b>준비 완료</b>를 눌러.' },
    { show: '', target: '#advisor .advisor-face', text: '헷갈리면 나를 눌러!' },
  ];
}
const PHASE_WIN = { listing: 'market', trading: 'market', invest: 'invest', exchange: 'cards', buy: 'cards', finished: 'result' };

export function createAdvisor({ root, storageKey, onAction }) {
  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode: keep in memory only */ } },
  };
  let S = null, tips = [], all = [], manual = false, idx = 0, open = false, seen = new Set(), steps = null, step = 0, shown = -1, lastPhase = null, lastRound = null, autoRound = null, waitCard = null, highlighted = null;
  const muted = () => store.get('trade-advisor-muted') === '1';
  // 새 기능 소개(한 번만): 'unlock-…'(v1 기능 열기)·'new-…'(v2 처음 나온 기능). 소개한 것은 이 기기·이 나라에 남긴다
  const isIntro = (x) => x.id.startsWith('unlock-') || x.id.startsWith('new-');
  const introKey = storageKey + ':intro';
  const introDone = () => { try { return new Set(JSON.parse(store.get(introKey) || '[]')); } catch (e) { return new Set(); } };
  const markIntro = (id) => { const d = introDone(); d.add(id); store.set(introKey, JSON.stringify([...d])); };
  root.className = 'advisor';
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-adv]'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const a = b.dataset.adv;
    if (a === 'face') { if (steps) return draw(); open = !open; if (open && S) { idx = 0; manual = true; computeTips(); } }
    else if (a === 'next') idx = (idx + 1) % tips.length;
    else if (a === 'close') { open = false; tips.forEach((t) => seen.add(t.id)); manual = false; if (S) computeTips(); }
    else if (a === 'go') { open = false; seen.add(tips[idx].id); onAction(b.dataset.do); }
    else if (a === 'tour-next') { step++; if (step >= steps.length) endTour(); }
    else if (a === 'tour-skip') endTour();
    else if (a === 'mute') { store.set('trade-advisor-muted', muted() ? '0' : '1'); open = false; }
    draw();
  });
  function endTour() { steps = null; shown = -1; store.set(storageKey, 'done'); open = false; idx = 0; if (S) onAction(PHASE_WIN[S.phase] || 'market'); }
  // 선장이 말할 때: 화면을 어둡게 하고 선장과 가리키는 곳만 밝게(스포트라이트)
  const LIFT = '.hud-menu, .hud-top, .hud-turn, .hud-globe, .hud-window, .advisor';
  let lifted = null;
  function highlight(sel) {
    if (highlighted) highlighted.classList.remove('advisor-focus');
    if (lifted) lifted.classList.remove('advisor-lift');
    highlighted = sel ? document.querySelector(sel) : null;
    lifted = highlighted ? highlighted.closest(LIFT) : null;
    if (highlighted) highlighted.classList.add('advisor-focus');
    if (lifted && lifted !== root) lifted.classList.add('advisor-lift');
  }
  let dim = null;
  function setDim(on) {
    if (on && !dim) {
      dim = document.createElement('div'); dim.className = 'advisor-dim';
      root.parentElement.insertBefore(dim, root);
      // 어두운 막은 보기만 한다(눌러도 그 아래가 눌린다). 선장 밖을 누르면 말풍선이 닫히고, 누른 것은 그대로 동작한다.
      document.addEventListener('click', (e) => {
        if (steps || !open || root.contains(e.target)) return;
        open = false; tips.forEach((t) => seen.add(t.id)); manual = false; if (S) computeTips(); draw();
      }, true);
    }
    if (dim) dim.hidden = !on;
    root.classList.toggle('spot', !!on);
  }
  // 조언 버튼이 여는 창 = 강조할 곳
  const TARGET = (a) => !a ? null : a.startsWith('swap') || a.startsWith('seek') || a.startsWith('board:') ? '#hud-menu [data-win=swap]' : a.startsWith('market') ? '#hud-menu [data-win=market]' : a.startsWith('trade') ? '#hud-menu [data-win=trade]'
    : a === 'globe' ? '#hud-globe .globe-btn, #hud-menu [data-win=globe]' : `#hud-menu [data-win=${a}]`;
  const cardOpen = () => !!document.querySelector('#fun:not([hidden]) .fun-card');
  function draw() {
    if (!S) return;
    const t = steps ? null : tips[idx];
    const mood = steps ? 'happy' : (open && t ? t.mood : '');
    const unseen = !steps && tips.some((x) => !seen.has(x.id));
    let bubble = '';
    if (steps) {
      const st = steps[step];
      if (st.show !== undefined && shown !== step) { shown = step; onAction(st.show); } // 설명하는 창을 먼저 연다
      highlight(st.target);
      bubble = `<div class="advisor-bubble" role="dialog" aria-label="${NAME}의 안내"><b class="advisor-name">${NAME}</b><p>${st.text}</p>
        <div class="advisor-actions"><button class="btn" data-adv="tour-next">${step === steps.length - 1 ? '시작하기' : '다음'} (${step + 1}/${steps.length})</button><button class="btn ghost" data-adv="tour-skip">건너뛰기</button></div></div>`;
    } else {
      highlight(open && t && t.action ? TARGET(t.action[1]) : null);
      if (open && t) bubble = `<div class="advisor-bubble ${t.mood || ''}" role="status"><b class="advisor-name">${NAME}</b><p>${t.text}</p>
        <div class="advisor-actions">${t.action ? `<button class="btn" data-adv="go" data-do="${t.action[1]}">${t.action[0]}</button>` : ''}
        ${tips.length > 1 ? `<button class="btn ghost" data-adv="next">다른 조언 (${idx + 1}/${tips.length})</button>` : ''}
        <button class="btn ghost" data-adv="close">알겠어요</button></div>
        <button class="advisor-mute" data-adv="mute">${muted() ? '조언 자동으로 보이기' : '자동으로 열지 않기'}</button></div>`;
    }
    root.innerHTML = `<button class="advisor-face ${unseen && !open ? 'has-tip' : ''}" data-adv="face" aria-label="${NAME}: 조언 보기">${face(mood)}${unseen && !open ? '<span class="advisor-dot">!</span>' : ''}</button>${bubble}`;
    setDim(!!bubble);
  }
  let auto = [];
  // 저절로 보여 주는 조언(auto): 코치·힌트 단계는 전부, 조용한 단계는 규칙 경고만.
  // 선장을 누르면(manual) 전략 힌트까지(경고만 수준이면 규칙 경고만, 없으면 '스스로 정해 볼 차례').
  function computeTips() {
    const level = (S.room && S.room.advisor) || 'normal', stage = stageFor(level, S.round, S.rules);
    all = adviceFor(S, stage === 'quiet' ? 'hint' : stage);
    auto = stage === 'quiet' ? all.filter((t) => t.type === 'rule') : all;
    const asked = level === 'alerts' ? auto : all;
    const done = introDone();
    const keep = (t) => !(t.id.startsWith('new-') && done.has(t.id) && !(open && tips[idx]?.id === t.id));
    tips = manual ? (asked.filter(keep).length ? asked.filter(keep) : [{ id: 'self', type: 'strategy', mood: 'happy', text: '이번에는 여러분이 스스로 정해 볼 차례예요. 목표 창에서 우리 나라 상황을 살펴봐요.', action: ['목표 보기', 'goals'] }]) : auto.filter(keep);
    if (idx >= tips.length) idx = 0;
  }
  const api = {
    update(state) {
      S = state;
      const level = (S.room && S.room.advisor) || 'normal';
      root.hidden = level === 'off';
      if (level === 'off') { highlight(null); root.innerHTML = ''; return; }
      computeTips();
      if (steps === null && store.get(storageKey) !== 'done' && S.phase !== 'finished' && S.is_student) {
        if (cardOpen()) { clearTimeout(waitCard); waitCard = setTimeout(() => api.update(S), 700); return draw(); }   // 라운드 카드·단계 알림판이 닫힌 뒤에 안내
        steps = tour(S); step = 0;
      }
      // 저절로 여는 때(사용자 2026-12-13 '선장 설명이 귀찮다'): 새 기능이 처음 나올 때만(v1 'unlock-', v2 'new-').
      // 한 번 소개한 기능은 이 기기에서 다시 저절로 열지 않는다(introKey). 경고·전략 조언은 선장 얼굴의 '!'로만 알리고, 누르면 본다.
      const key = `${S.round}:${S.phase}`;
      if (S.round !== lastRound) { seen = new Set(); lastRound = S.round; }
      if (key !== lastPhase) { lastPhase = key; manual = false; open = false; idx = 0; }
      const intro = tips.find((x) => isIntro(x) && !introDone().has(x.id));
      if (!steps && !muted() && !open && intro) {
        if (cardOpen()) { clearTimeout(waitCard); waitCard = setTimeout(() => api.update(S), 700); } // 라운드 카드를 닫은 뒤에
        else { open = true; idx = Math.max(0, tips.indexOf(intro)); markIntro(intro.id); }
      }
      draw();
    },
  };
  return api;
}

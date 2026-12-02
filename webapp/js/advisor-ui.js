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
export function stageFor(level, round) {
  if (level === 'many') return 'coach';
  if (level === 'alerts' || level === 'off') return 'quiet';
  return round <= 1 ? 'coach' : round <= 3 ? 'hint' : 'quiet';
}

// 조언 목록: {id, type: 'rule' | 'strategy', mood, text(html), action?: [버튼 글, onAction 값]}
// rule = 모르면 손해 보는 규칙 사실(모자람, 다음 라운드 연료·광물, 받은 제안, 투자 마감) → 늘 알려 준다.
// strategy = 무엇을 얼마에 팔고 언제 투자할지 → 결과를 비슷하게 만들기 쉬워서 단계에 따라 줄인다.
//   coach = 구체적 예시(숫자는 칸에 채우지 않음), hint = 사실 + 질문, quiet = 학생이 선장을 눌렀을 때만 hint.
export function adviceFor(S, stage = 'coach') {
  const tips = [];
  const L = (g) => S.goods[g];
  const coach = stage === 'coach';
  const R = (id, mood, text, action) => tips.push({ id, type: 'rule', mood, text, action });
  const T = (id, mood, text, action) => tips.push({ id, type: 'strategy', mood, text, action });
  if (S.phase === 'finished') {
    const r = Object.values(S.results || {}).find((x) => x.label === S.label);
    if (r) R('end', r.total >= 80 ? 'happy' : '', r.total >= 80 ? `훌륭해요! <b>${r.grade}등급</b>이에요. 무역으로 우리 나라를 잘 키웠어요.` : `<b>${r.grade}등급</b>이에요. 점수표에서 어느 부분이 낮은지 보고 다음에는 그 부분을 노려 봐요.`, ['결과 보기', 'result']);
    return tips;
  }
  if (!S.is_student) return [{ id: 'ai', type: 'rule', mood: '', text: '지금은 선생님이 우리 나라를 AI에게 맡겼어요. 다시 맡게 되면 알려 줄게요.' }];
  // 새로 열린 기능 소개(라운드마다 하나씩 열기, unlock.js): 열리는 단계에 한 번, 맨 앞에
  const opening = openingNow(S);
  if (opening.length) {
    R(`unlock-${S.round}-${S.phase}`, 'happy', `<b>새 기능이 열렸어요!</b> ${opening.map((f) => `<br><b>${f.title}</b>: ${f.text}`).join('')}`,
      [`${opening[0].title} 열기`, opening[0].win]);
  }
  const short = S.settlement.rows.filter((r) => r.short > 0);
  const nextR = S.round + 1, sched = S.operating_schedule || { fuel: [], ore: [] };
  const upcoming = [['fuel', sched.fuel], ['ore', sched.ore]].filter(([g, rs]) => rs.includes(nextR) && freeOf(S, g) - needOf(S, g) < 1).map(([g]) => g);
  const makersOf = (good) => Object.entries(S.profiles || {}).filter(([k, pr]) => k !== S.country && S.countries.includes(k) && pr.levels && pr.levels[good] > 0).map(([k]) => k);

  if (S.phase === 'listing') {
    if (short.length) R('pre-short', 'warn', `이번 정산에 ${short.map((r) => `${icon(r.good)} <b>${esc(r.label)} ${r.short}개</b>`).join(', ')}가 모자라요. 다음 <b>거래</b> 단계에서 구해야 해요.`, ['시장 가격 보기', 'market:buy']);
    const surplus = S.stock.filter((r) => r.free > 0).map((r) => ({ ...r, extra: r.free - (r.gen === 1 || !GEN_GOODS.includes(r.good) ? needOf(S, r.good) : 0) })).filter((r) => r.extra > 0).sort((a, b) => (b.good === S.main) - (a.good === S.main) || b.extra - a.extra);
    if (surplus.length) {
      const g = surplus[0], q = S.quotes[g.good][g.gen], rival = cheapest(S, g.good), name = esc(j(g.label + genTxt(g.good, g.gen), '이', '가'));
      T('sell-' + g.good, '', coach
        ? `${icon(g.good)} <b>${name}</b> 이번 정산에 쓰고도 <b>${g.extra}개</b> 남아요. 예를 들어 절반쯤 내놓고 나머지는 남겨 둘 수 있어요. 기준 가격은 <b>${q}G</b>${rival ? `, 지금 가장 싸게 파는 나라는 ${esc(rival.seller_label)} ${rival.price}G` : ''}예요. 다른 나라가 사서 쓰면 <b>수출 점수</b>가 올라가요.`
        : `${icon(g.good)} <b>${name}</b> <b>${g.extra}개</b> 남아요. 몇 개를 팔고 몇 개를 남길까요? 다른 나라보다 싸게 팔면 잘 팔리지만 돈은 덜 벌고, 비싸게 팔면 안 팔릴 수도 있어요.`,
        ['팔기 창 열기', 'market:sell']);
    } else if (coach && S.my_orders.length) T('listed', 'happy', `좋아요! 시장에 물건을 ${S.my_orders.reduce((a, o) => a + o.qty, 0)}개 내놓았어요. 다 했으면 오른쪽 아래 <b>준비 완료</b>를 눌러요.`);
  }
  if (S.phase === 'trading') {
    for (const r of short) {
      const c = cheapest(S, r.good), makers = makersOf(r.good), names = makers.map((k) => S.names[k] || k), what = `${icon(r.good)} <b>${esc(j(r.label, '이', '가'))}</b> <b>${r.short}개</b> 모자라요(${esc(r.purpose)}).`;
      if (!coach) R('short-' + r.good, 'warn', `${what} 정산 전에 구해야 해요. 시장과 직접 거래 중 어디가 나을까요?`, ['시장 열기', 'market:buy']);
      else if (c) R('short-' + r.good, 'warn', `${what} <b>${esc(j(c.seller_label, '이', '가'))}</b> <b>${c.price}G</b>에 팔고 있어요. 정산 전에 구해 두세요.`, ['시장 열기', 'market:buy']);
      else R('short-' + r.good, 'warn', `${what} 시장에는 없어요. ${names.length ? `<b>${esc(names.join('·'))}</b>에서 만들어요. ` : ''}<b>직접 사겠다고 제안</b>해 보세요. 값은 여러분이 정해요(기준 가격 개당 ${S.quotes[r.good][1]}G). 그 나라도 남는 게 없으면 거절해요.`, ['제안서 쓰기', `trade:${makers[0] || ''}:${r.good}:${r.short}:`]);
    }
    const inc = S.offers.filter((o) => o.status === 'pending' && o.to === S.country);
    if (inc.length) R('offer', '', `다른 나라에서 제안이 <b>${inc.length}개</b> 왔어요. 우리에게 이득인지 보고 수락하거나 거절해요.`, ['제안 보기', 'trade']);
    for (const g of upcoming) R('next-' + g, 'warn', `다음 ${nextR}라운드에 나라를 운영하려면 ${icon(g)} <b>${esc(L(g))} 1묶음</b>이 필요해요. 없으면 급히 사느라 돈이 들고 생활 점수도 깎여요.`, ['시장 열기', 'market:buy']);
    if (coach && !short.length && !inc.length) T('ok-trade', 'happy', `이번 정산에 필요한 물건은 다 있어요. 남는 물건이 팔리길 기다리거나, 다 했으면 <b>준비 완료</b>를 눌러요.`);
  }
  if (S.phase === 'invest') {
    const main = S.invest_options.find((o) => o.main), any = S.invest_options.filter((o) => o.ok);
    const lastChance = S.round >= 6 && S.round <= 7 && !S.progress.main_levelled;
    if (lastChance) R('inv-deadline', 'warn', `투자는 <b>7라운드까지</b>예요. 대표 산업을 한 번도 안 키우면 산업 점수 15점을 못 받아요.`, ['투자 창 열기', 'invest']);
    if (!S.progress.main_levelled && main && !lastChance) T('inv-main', main.ok ? '' : 'warn', main.ok
      ? (coach ? `대표 산업 ${icon(main.good)} <b>${esc(j(main.label, '을', '를'))}</b> 한 번 키우면 <b>산업 점수 15점</b>을 다 받아요. 비용은 <b>${main.cost}G</b>예요.`
        : `대표 산업을 한 번이라도 키우면 산업 점수 15점이에요. 언제 키울까요? 일찍 키우면 물건을 더 많이 만들고, 늦게 키우면 그동안 돈을 아낄 수 있어요(투자는 7라운드까지).`)
      : `대표 산업 ${icon(main.good)} <b>${esc(j(main.label, '은', '는'))}</b> 아직 못 키워요: ${esc(main.reasons.join(', '))}.`, ['투자 창 열기', 'invest']);
    else if (coach && S.progress.main_levelled && any.length) T('inv-more', 'happy', `대표 산업은 이미 키웠어요. 돈이 넉넉하면 더 키울 수 있어요. 다음 라운드에 살 물건 값은 남겨 두세요.`, ['투자 창 열기', 'invest']);
    if (S.cash < 60) T('cash-low', 'warn', coach ? `돈이 <b>${S.cash}G</b>밖에 없어요. 다음 라운드에 모자란 물건을 사려면 돈을 조금 남겨 두는 게 좋아요.` : `돈이 <b>${S.cash}G</b> 남았어요. 다음 라운드에 무엇을 사야 하는지 먼저 생각해 봐요.`);
    for (const g of upcoming) R('next-' + g, 'warn', `다음 라운드에 ${icon(g)} <b>${esc(j(L(g), '이', '가'))}</b> 필요해요. 투자하고 남은 돈으로 살 수 있는지 확인해요.`);
  }
  addonAdvice(S, coach, R, T);
  if (coach && !tips.length) T('idle-' + S.phase, '', '지금 할 일은 다 했어요. 오른쪽 아래 <b>준비 완료</b>를 눌러 다음 단계로 가요.');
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
      R('contract-due-' + k.id, 'warn', `${esc(k.buyer_label)}와 맺은 계약이 <b>이번 라운드 거래가 끝나면</b> 마감이에요. ${icon(k.good)} <b>${esc(k.label)} ${left(k)}개</b>를 더 보내야 해요. 못 지키면 신뢰도가 10 떨어져요.`, ['계약 창 열기', 'deals']);
    }
  }
  // 대출 상환: 갚는 라운드인데 돈이 모자람
  const L = S.loan && S.loan.active;
  if (L && L.due_round === S.round && S.cash < L.due && S.phase !== 'invest') {
    R('loan-due', 'warn', `이번 라운드 거래가 끝날 때 대출 <b>${L.due}G</b>를 갚아요. 지금 ${S.cash}G라 <b>${L.due - S.cash}G</b>가 모자라요. 모자라면 남은 돈에 ${S.loan.late}%가 더 붙어요.`, ['투자 창 열기', 'invest']);
  }
  // 학생끼리 협정 제안
  const fta = (unlocked(S, 'deals') ? S.fta_offers || [] : []).filter((o) => o.status === 'pending' && o.to === S.country);
  if (fta.length) R('fta-in', '', `${esc(fta.map((o) => S.names[o.from] || o.from).join('·'))}에서 <b>무역 협정</b>을 제안했어요. 협정을 맺으면 두 나라 사이 거래에 관세가 없어져요.`, ['계약 창 열기', 'deals']);
  // 지구 오염 게이지
  const P = unlocked(S, 'globe') ? S.pollution : null;
  if (P && P.stage > 0 && S.phase === 'listing') {
    R('pollution-' + P.stage, 'warn', P.stage === 2
      ? `지구 오염이 <b>${Math.round(P.level)}</b>으로 <b>위기</b> 단계예요. 모든 나라 식량이 줄고 만족도도 떨어져요. 세계 자연 기금 구호나 재생 에너지 발전소로 줄일 수 있어요.`
      : `지구 오염이 <b>${Math.round(P.level)}</b>으로 <b>주의</b> 단계예요. 기후변화로 식량이 줄어드는 나라가 생겨요. ${P.stages[1]}을 넘으면 모든 나라가 피해를 입어요.`, ['지구촌 창 열기', 'globe']);
  }
  // 긴급 구호 요청(사건 카드와 맞는 단체)
  const urgent = (unlocked(S, 'globe') && S.aid && S.aid.orgs || []).filter((o) => o.urgent);
  if (urgent.length && S.phase !== 'invest') T('aid-urgent', '', coach
    ? `이번 라운드 사건으로 <b>${esc(urgent[0].label)}</b>에 긴급 요청이 왔어요. 지금 보내면 지구촌 기여가 <b>${S.aid.urgent_bonus}배</b>로 쌓여요. 남는 식량이 있다면 보내 볼 수 있어요.`
    : `지구촌에 긴급 구호 요청이 왔어요. 도울까요, 우리 나라 투자에 쓸까요?`, ['지구촌 창 열기', 'globe']);
  // 계약 제안(판매 등록)·납품(거래)
  if (S.phase === 'listing') {
    const offer = ks.filter((k) => k.status === 'offer').map((k) => ({ k, free: freeOf(S, k.good) - needOf(S, k.good) })).sort((a, b) => b.free - a.free)[0];
    if (offer && ks.filter((k) => k.status === 'active').length < S.contract_limit) {
      const k = offer.k;
      T('contract-offer', '', coach
        ? `${esc(k.buyer_label)} 정부가 ${icon(k.good)} <b>${esc(k.label)} ${k.qty}개</b>를 개당 <b>${k.price}G</b>(기준 ${S.quotes[k.good][1]}G)에 사겠대요. 창고에 남는 ${esc(j(k.label, '이', '가'))} ${Math.max(0, offer.free)}개 있어요. ${k.deadline}라운드까지 다 보내면 보너스 ${k.bonus}G!`
        : `계약이 들어왔어요. 시장보다 비싸게 팔 수 있지만 기한을 지켜야 해요. 받을까요?`, ['계약 창 열기', 'deals']);
    }
  }
  if (S.phase === 'trading' && coach) {
    const k = ks.find((x) => x.status === 'active' && left(x) > 0 && freeOf(S, x.good) - needOf(S, x.good) > 0);
    if (k) T('contract-send', 'happy', `계약한 ${icon(k.good)} <b>${esc(j(k.label, '을', '를'))}</b> 보낼 수 있어요. ${esc(k.buyer_label)}에 보내면 개당 <b>${k.price}G</b>를 받아요.`, ['계약 창 열기', 'deals']);
  }
  // 지구촌 기여: 투자 단계에 돈을 어디에 쓸지
  const A = unlocked(S, 'globe') ? S.aid : null;
  if (A && S.phase === 'invest' && S.progress.main_levelled && A.points < A.max_points) {
    T('contrib', '', coach
      ? `지구촌 기여 점수가 <b>${A.points}/${A.max_points}점</b>이에요. 산업 투자·시설에 쓴 돈과 구호로 보낸 돈·식량이 모두 쌓여요(만점 기여 ${A.goal}).`
      : `남는 돈을 어디에 쓸까요? 산업·시설 투자도, 구호도 지구촌 기여에 쌓여요. 각각 무엇이 좋을지 생각해 봐요.`, ['지구촌 창 열기', 'globe']);
  }
}

// First-visit tour. target = CSS selector to highlight, show = 이 단계에서 열어 둘 창(''이면 창을 닫고 지도만).
// 설명하는 화면을 실제로 열어 놓고 가리킨다(사용자 2026-12-02). 안내가 끝나면 지금 단계의 창(시장/경영)으로 돌아간다.
function tour(S) {
  const p = S.progress;
  return [
    { show: '', text: `안녕! 나는 <b>${NAME}</b>이야. ${esc(j(S.label, '을', '를'))} 함께 키워 보자. 처음이니까 화면부터 같이 볼까?` },
    { show: '', target: '#hud-top .hud-stock', text: '위쪽은 <b>창고</b>야. 돈과 물건 6가지가 몇 개 있는지 보여 줘. 빨간 숫자는 <b>정산 때 모자란</b> 물건이야.' },
    { show: 'calendar', target: '#window', text: '위쪽 <b>라운드 표시</b>나 <b>정산 준비</b>를 누르면 이 <b>정산 달력</b>이 열려. 라운드가 끝날 때 창고에서 쓰는 물건을 앞으로 3라운드까지 보여 줘.' },
    { show: 'market', target: '#window', text: unlocked(S, 'trade') ? '여기는 <b>시장</b>이야. 판매 등록 단계에 남는 물건을 내놓고, 거래 단계에 다른 나라 물건을 사. 다른 창도 왼쪽 메뉴로 열 수 있어.'
      : '여기는 <b>시장</b>이야. 판매 등록 단계에 남는 물건을 내놓고, 거래 단계에 다른 나라 물건을 사. 왼쪽 메뉴는 라운드가 지나면 <b>하나씩 늘어나고</b>, 그때마다 내가 알려 줄게.' },
    { show: 'goals', target: '#window', text: `여기는 <b>목표</b> 창이야. 다른 나라가 우리 물건을 <b>${p.export_target}G</b>어치 써 주는 게 목표야. 그리고 대표 산업을 한 번 키우고, 먹을 것·쓸 것을 모자라지 않게 챙기면 돼.` },
    { show: '', target: '#hud-turn', text: '한 라운드는 <b>판매 등록 → 거래 → 투자</b> 순서야. 할 일을 마치면 <b>준비 완료</b>를 눌러.' },
    { show: '', target: '#advisor .advisor-face', text: '헷갈리면 언제든 나를 눌러! 지금 무엇을 하면 좋은지 알려 줄게.' },
  ];
}
const PHASE_WIN = { listing: 'market', trading: 'market', invest: 'invest', finished: 'result' };

export function createAdvisor({ root, storageKey, onAction }) {
  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode: keep in memory only */ } },
  };
  let S = null, tips = [], all = [], manual = false, idx = 0, open = false, seen = new Set(), steps = null, step = 0, shown = -1, lastPhase = null, lastRound = null, autoRound = null, waitCard = null, highlighted = null;
  const muted = () => store.get('trade-advisor-muted') === '1';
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
  function endTour() { steps = null; shown = -1; store.set(storageKey, 'done'); open = true; idx = 0; if (S) onAction(PHASE_WIN[S.phase] || 'market'); }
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
  const TARGET = (a) => !a ? null : a.startsWith('market') ? '#hud-menu [data-win=market]' : a.startsWith('trade') ? '#hud-menu [data-win=trade]'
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
    const level = (S.room && S.room.advisor) || 'normal', stage = stageFor(level, S.round);
    all = adviceFor(S, stage === 'quiet' ? 'hint' : stage);
    auto = stage === 'quiet' ? all.filter((t) => t.type === 'rule') : all;
    const asked = level === 'alerts' ? auto : all;
    tips = manual ? (asked.length ? asked : [{ id: 'self', type: 'strategy', mood: 'happy', text: '이번에는 여러분이 스스로 정해 볼 차례예요. 목표 창에서 우리 나라 상황을 살펴봐요.', action: ['목표 보기', 'goals'] }]) : auto;
    if (idx >= tips.length) idx = 0;
  }
  const api = {
    update(state) {
      S = state;
      const level = (S.room && S.room.advisor) || 'normal';
      root.hidden = level === 'off';
      if (level === 'off') { highlight(null); root.innerHTML = ''; return; }
      computeTips();
      if (steps === null && store.get(storageKey) !== 'done' && S.phase !== 'finished' && S.is_student) { steps = tour(S); step = 0; }
      // 저절로 여는 때(2026-12-01 줄임): 새 경고가 생겼을 때만, 같은 경고는 한 라운드에 한 번.
      // 코치 단계에서는 각 단계의 첫 조언도 연다. 전략 힌트는 선장 얼굴의 '!'로만 알린다.
      // 거래 단계 '모자라요'는 주민 요청 카드가 이미 보여 주므로 저절로 열지 않는다. 라운드 카드가 떠 있으면 기다린다.
      const key = `${S.round}:${S.phase}`;
      if (S.round !== lastRound) { seen = new Set(); lastRound = S.round; }
      const newPhase = key !== lastPhase;
      if (newPhase) { lastPhase = key; manual = false; open = false; idx = 0; }
      const coachNow = stageFor(level, S.round) === 'coach';
      const loud = (x) => x.mood === 'warn' && !(S.phase === 'trading' && x.id.startsWith('short-'));
      const fresh = tips.filter((x) => !seen.has(x.id));
      // 새 기능 소개는 늘 한 번 연다. 코치 단계가 아니면 그 밖에 저절로 여는 것은 라운드당 한 번(나머지는 얼굴의 '!')
      const intro = fresh.find((x) => x.id.startsWith('unlock-'));
      const pick = intro || (coachNow ? (fresh.find(loud) || (newPhase ? fresh[0] : null)) : (autoRound !== S.round ? fresh.find(loud) : null));
      if (!steps && !muted() && !open && pick) {
        if (cardOpen()) { clearTimeout(waitCard); waitCard = setTimeout(() => api.update(S), 700); } // 라운드 카드를 닫은 뒤에
        else { open = true; idx = Math.max(0, tips.indexOf(pick)); autoRound = S.round; }
      }
      draw();
    },
  };
  return api;
}

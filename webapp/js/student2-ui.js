// 학생 화면 · 규칙 v2(자원 교환 + 카드, docs/RULES_v2_draft.md, state.rules === 'v2').
// 지도·HUD 틀·알림·준비 다이얼은 student-ui.js가 그리고, 여기서는 v2의 위쪽 막대·메뉴·창·알림·행동만 만든다.
//   카드 탁자(cards): 산업 카드 3단계 + 정책 카드 + 국제기구 타일. 카드 사기 단계에 사기·찜하기
//   교환(swap): 나라를 고르고 줄 것·받을 것·금화를 정해 제안. AI는 바로 답한다
//   우리 나라(mine) · 목표(goals) · 은행·구호(bank) · 기록(log) · 다른 나라(nation) · 결과(result)
import { esc } from './dom.js';
import { goodIcon, uiIcon } from './good-icons.js';
import { countryColor, countryFlag } from './country-flags.js';

const RES = ['banana', 'wheat', 'fuel', 'ore', 'machine', 'electronics'];
const FOOD = ['banana', 'wheat'];
const TIER = { 1: '기초', 2: '발전', 3: '첨단' };
const OFFER_STATUS = { pending: '기다리는 중', accepted: '성사', rejected: '거절', withdrawn: '거둠', cancelled: '취소', expired: '끝남' };

export function createV2(ctx) {
  // ctx: { S(), me(), drafts, stepper, openWin(k), nationKey(), result(r), draw(), pushToast(t) }
  const S = () => ctx.S();
  let reply = null;        // 교환 테이블 위 AI 대답 {to, tone, text}
  let cardPick = null;     // 카드 탁자에서 고른 카드 id
  const icon = (r) => `<span class="g-${r}">${goodIcon(r)}</span>`;
  const label = (r) => S().goods[r] || r;
  const gname = (n) => S().names[n] || n;
  const coin = (n, cls = '') => `<span class="v2-coin ${cls}">${uiIcon('coin', 'coin')}<b>${n}</b></span>`;
  const exchange = () => S().phase === 'exchange';
  const buying = () => S().phase === 'buy';
  const incoming = (o) => o.status === 'pending' && o.to === S().country && exchange();
  const foodHave = () => FOOD.reduce((a, r) => a + S().stock[r], 0);
  const foodShort = () => (S().phase === 'finished' ? 0 : Math.max(0, S().food_need - foodHave()));
  const allCards = () => [...Object.values(S().table).flat(), ...S().policy_table, ...S().reserved];
  const cardById = (id) => allCards().find((c) => c.id === id);
  const worth = (cnt) => Object.entries(cnt).reduce((a, [r, q]) => a + (S().values[r] || 0) * q, 0);
  const bundleTxt = (cnt) => Object.entries(cnt).filter(([, q]) => q).map(([r, q]) => `${label(r)} ${q}`).join(' + ');
  const pileHtml = (cnt, coins) => `${Object.entries(cnt).filter(([, q]) => q).map(([r, q]) => `<span class="v2-chip">${icon(r)}<b>${q}</b></span>`).join('')}${coins ? coin(coins) : ''}` || '<span class="v2-none">없음</span>';

  // ---------------------------------------------------------------- 위쪽 막대
  function top() {
    const s = S();
    const sh = foodShort();
    const res = RES.map((r) => {
      const short = FOOD.includes(r) && sh > 0;
      const tip = `${label(r)} ${s.stock[r]}개 · 라운드마다 +${s.production[r] || 0}${short ? ` · 식량 ${sh}개 모자람` : ''}`;
      return `<div class="res${short ? ' short' : ''}" title="${esc(tip)}" aria-label="${esc(tip)}">${icon(r)}<b>${s.stock[r]}</b>${s.production[r] ? `<small>+${s.production[r]}</small>` : ''}</div>`;
    }).join('');
    const phase = s.phase === 'finished' ? '게임 끝' : `${s.round}/${s.rounds}라운드 · ${s.phase_label}`;
    const full = s.stock_total > s.rule.cap;
    return `
    <div class="hud-stock"><div class="res money" title="금화">${uiIcon('coin', 'coin')}<b>${s.coins}</b></div>${res}
      <div class="res v2-cap${full ? ' short' : ''}" title="창고 한도 ${s.rule.cap}개. 넘친 것은 정산 때 1금화에 팔려요"><small>창고</small><b>${s.stock_total}/${s.rule.cap}</b></div></div>
    <button class="res turn" data-act="win" data-win="goals" aria-label="${esc(s.label)} ${esc(phase)}, 목표 보기"><strong>${esc(s.label)} · ${esc(phase)}</strong><span id="clock">${s.room?.paused ? '잠시 멈춤' : ''}</span></button>
    <button class="res v2-points" data-act="win" data-win="goals" title="발전 점수(카드·타일) / 목표"><small>발전</small><b>${s.points}/${s.rule.target_points}</b></button>
    ${s.phase !== 'finished' ? `<div class="res settle-chip v2-food${sh ? ' warn' : ''}" title="이번 라운드 끝에 국민이 먹는 식량(밀·바나나)">${icon('wheat')}<span><small>식량 정산</small><b>${foodHave()}/${s.food_need}${sh ? ` · ${sh}개 모자라요` : ''}</b></span></div>` : ''}`;
  }

  // ---------------------------------------------------------------- 메뉴
  function menuItems() {
    const s = S();
    const inc = s.offers.filter(incoming).length;
    const items = [
      ['cards', 'goals', '카드', buying(), buying() && !s.bought_this_round ? allCards().filter((c) => c.can_buy).length : 0],
      ['swap', 'trade', '교환', exchange(), inc],
      ['mine', 'invest', '우리 나라', false, 0],
      ['bank', 'coin', '은행·구호', false, 0],
      ['goals', 'result', '목표', false, foodShort() ? 1 : 0],
      ['log', 'log', '기록', false, 0],
    ];
    if (s.phase === 'finished') items.unshift(['result', 'result', '결과', true, 0]);
    return items;
  }

  // ---------------------------------------------------------------- 카드
  function costHtml(c) {
    const price = c.price || c.cost;
    const parts = Object.entries(price).filter(([, q]) => q).map(([r, q]) => {
      const miss = c.missing?.[r] || 0;
      const off = (c.cost[r] || 0) - q;
      return `<span class="v2-cost${miss ? ' miss' : ''}" title="${esc(label(r))} ${q}개${off ? ` (할인 ${off})` : ''}${miss ? ` · ${miss}개 모자람` : ''}">${icon(r)}<b>${q}</b>${miss ? `<i>-${miss}</i>` : ''}</span>`;
    });
    if (c.coins) parts.push(`<span class="v2-cost coins${c.coins_short ? ' miss' : ''}" title="금화 ${c.coins}개${c.coins_short ? ` · ${c.coins_short}개 모자람` : ''}">${uiIcon('coin', 'coin')}<b>${c.coins}</b></span>`);
    return parts.join('') || '<span class="v2-none">무료</span>';
  }
  function cardHtml(c, where = '') {
    const s = S();
    const ok = c.can_buy && buying() && !s.bought_this_round && s.is_student;
    const head = c.kind === 'industry'
      ? `<span class="v2-prod">${icon(c.prod)}<small>+1</small></span><b>${esc(label(c.prod))}</b><small>${TIER[c.tier]}</small>`
      : `<span class="v2-prod pol">${uiIcon('news')}</span><b>${esc(c.name)}</b><small>정책</small>`;
    const pick = cardPick === c.id;
    return `<button class="v2-card t${c.tier} ${c.kind}${ok ? ' can' : ''}${pick ? ' on' : ''}" data-act="v2-pick" data-card="${c.id}" aria-pressed="${pick}" style="${c.prod ? `--cc:${resColor(c.prod)}` : ''}">
      <span class="v2-card-head">${head}<em class="v2-pts">${c.points}</em></span>
      ${c.text ? `<span class="v2-text">${esc(c.text)}</span>` : ''}
      <span class="v2-costs">${costHtml(c)}</span>${where ? `<span class="v2-where">${where}</span>` : ''}</button>`;
  }
  function pickPanel() {
    const s = S();
    const c = cardPick && cardById(cardPick);
    if (!c) return `<p class="v2-tip">카드를 누르면 사기·찜하기·모자란 자원 구하기가 나와요.</p>`;
    const miss = Object.entries(c.missing || {}).filter(([, q]) => q);
    const reserved = s.reserved.some((x) => x.id === c.id);
    const canBuy = c.can_buy && buying() && !s.bought_this_round && s.is_student;
    const why = !s.is_student ? 'AI가 운영 중이에요'
      : !buying() ? '카드는 카드 사기 단계에 사요'
        : s.bought_this_round ? '이번 라운드에는 이미 샀어요'
          : c.kind === 'policy' && s.policies.length >= s.rule.policy_max ? `정책 카드는 ${s.rule.policy_max}장까지예요`
            : c.kind === 'policy' && s.policies.some((p) => p.key === c.key) ? '같은 정책은 한 장만'
              : miss.length || c.coins_short ? '자원이나 금화가 모자라요' : '';
    return `<div class="v2-pick">
      <div class="v2-pick-card">${cardHtml(c)}</div>
      <div class="v2-pick-body">
        <p><b>${esc(c.name)}</b> · 점수 ${c.points}${c.kind === 'industry' ? ` · 사면 ${esc(label(c.prod))} 생산 라운드마다 +1, 다음 카드값 ${esc(label(c.prod))} 1개 할인` : ''}</p>
        ${miss.length ? `<p class="v2-miss">모자란 것: ${miss.map(([r, q]) => `${icon(r)} ${esc(label(r))} ${q}개`).join(' · ')}${c.coins_short ? ` · 금화 ${c.coins_short}` : ''}</p>` : c.coins_short ? `<p class="v2-miss">금화 ${c.coins_short}개 모자라요</p>` : '<p class="v2-ok">지금 살 수 있어요</p>'}
        <p class="v2-pick-go">
          <button class="btn" data-act="v2-buy" data-card="${c.id}" ${canBuy ? '' : 'disabled'}>사기</button>
          ${c.kind === 'industry' && !reserved ? `<button class="btn ghost" data-act="v2-reserve" data-card="${c.id}" ${buying() && s.reserved.length < s.rule.reserve_max && s.is_student ? '' : 'disabled'} title="내 앞에 두면 다른 나라가 못 사요(${s.rule.reserve_max}장까지)">찜하기</button>` : ''}
          ${miss.length && exchange() ? `<button class="btn ghost" data-act="v2-seek" data-card="${c.id}">교환으로 구하기</button>` : ''}
        </p>${why ? `<p class="win-note">${esc(why)}</p>` : ''}</div></div>`;
  }
  function cardsWindow() {
    const s = S();
    const rows = [1, 2, 3].map((t) => `<div class="v2-row"><h4>${TIER[t]} <small>${s.deck_left[t]}장 남음</small></h4><div class="v2-cards">${s.table[t].map((c) => cardHtml(c)).join('')}</div></div>`).join('');
    const pol = `<div class="v2-row"><h4>정책 카드 <small>${s.policies.length}/${s.rule.policy_max}장</small></h4><div class="v2-cards">${s.policy_table.map((c) => cardHtml(c)).join('')}</div></div>`;
    const res = s.reserved.length ? `<div class="v2-row mine"><h4>찜한 카드 <small>${s.reserved.length}/${s.rule.reserve_max}</small></h4><div class="v2-cards">${s.reserved.map((c) => cardHtml(c, '찜함')).join('')}</div></div>` : '';
    const tiles = `<div class="v2-row tiles"><h4>국제기구 <small>조건을 채우면 ${s.rule.tile_points}점</small></h4><div class="v2-tiles">${s.tile_progress.map((t) => `<div class="v2-tile${t.done ? ' done' : ''}"><b>${esc(t.name)}</b><small>${esc(t.text)}</small></div>`).join('') || '<p class="win-note">남은 타일이 없어요.</p>'}</div></div>`;
    const note = buying() ? (s.bought_this_round ? '이번 라운드 카드를 샀어요. 준비 완료를 눌러요.' : '카드 1장을 사거나, 찜하거나, 그냥 넘어가요.') : exchange() ? '지금은 교환 단계. 살 카드를 정하고 모자란 자원을 구해요.' : '';
    return ['카드 탁자', `${note ? `<p class="v2-tip">${esc(note)}</p>` : ''}${pickPanel()}${res}${rows}${pol}${tiles}`];
  }

  // ---------------------------------------------------------------- 교환
  function swapTo() {   // 고른 나라(없으면 null = 나라 목록)
    const s = S();
    const to = ctx.drafts['sw-to'];
    return to && to !== s.country && s.others[to] ? to : null;
  }
  const qty = (k) => Math.max(0, Number(ctx.drafts[k] || 0) || 0);
  function swapDraft() {
    const give = {}, get = {};
    const s = S(), them = s.others[swapTo()]?.stock || {};
    for (const r of RES) {   // 화면에 보이는(가진) 만큼만
      const g = Math.min(qty('sw-give-' + r), s.stock[r]), t = Math.min(qty('sw-get-' + r), them[r] || 0);
      if (g) give[r] = g; if (t) get[r] = t;
    }
    const n = Number(ctx.drafts['sw-coins'] || 0) || 0;
    return { give, get, coins: ctx.drafts['sw-dir'] === 'get' ? -n : n };
  }
  function swapSummary() {
    const { give, get, coins } = swapDraft();
    const g = worth(give) + Math.max(0, coins), r = worth(get) + Math.max(0, -coins);
    const diff = r - g;
    return `<span>주는 가치 <b>${g}</b></span><span>받는 가치 <b>${r}</b></span><span class="${diff > 0 ? 'down' : diff < 0 ? 'up' : ''}">${diff > 0 ? `상대가 ${diff}만큼 손해 → 거절할 수 있어요` : diff < 0 ? `우리가 ${-diff}만큼 더 줘요` : '가치가 같아요'}</span>`;
  }
  function syncSwap() { const el = document.querySelector('.v2-swap-sum'); if (el) el.innerHTML = swapSummary(); }
  function swapWindow() {
    const s = S();
    const to = swapTo();
    const st = ctx.stepper;
    const kind = (n) => (s.students.includes(n) ? '학생' : 'AI');
    const stockChips = (stock, coins) => `${RES.filter((r) => stock[r]).map((r) => `<span class="v2-chip" title="${esc(label(r))} ${stock[r]}개">${icon(r)}<b>${stock[r]}</b></span>`).join('') || '<span class="v2-none">자원 없음</span>'}${coin(coins)}`;
    // 왼쪽: 우리 나라
    const us = `<aside class="v2-us"><header>${countryFlag(s.country)}<b>${esc(s.label)}</b><small>우리 나라</small></header>
      <ul>${RES.map((r) => `<li class="${s.stock[r] ? '' : 'zero'}">${icon(r)}<span class="v2-us-name">${esc(label(r))}</span><b>${s.stock[r]}</b></li>`).join('')}
      <li>${uiIcon('coin', 'coin')}<span class="v2-us-name">금화</span><b>${s.coins}</b></li></ul></aside>`;
    let right;
    if (!to) {
      const others = s.countries.filter((n) => n !== s.country);
      right = `<h4 class="v2-them-title">${exchange() ? '교환할 나라를 골라요' : '나라들의 창고'}</h4>
        <ul class="v2-nations">${others.map((n) => `<li><button data-act="v2-to" data-to="${n}" style="--nc:${countryColor(n)}" ${exchange() ? '' : 'disabled'}>
          <span class="v2-nat-name">${countryFlag(n)}<b>${esc(gname(n))}</b><small>${kind(n)}</small></span>
          <span class="v2-nat-stock">${stockChips(s.others[n].stock, s.others[n].coins)}</span></button></li>`).join('')}</ul>
        ${exchange() ? '' : '<p class="win-note">교환은 교환 단계에 해요.</p>'}`;
    } else {
      const them = s.others[to];
      const dir = ctx.drafts['sw-dir'] === 'get' ? 'get' : 'give';
      const tray = (side, stock, title) => {
        const rows = RES.filter((r) => stock[r]).map((r) => `<li>${icon(r)}<span class="v2-tray-name">${esc(label(r))}<small>${stock[r]}개 · 가치 ${s.values[r]}</small></span>
          ${st(`sw-${side}-${r}`, { min: 0, max: stock[r], value: qty(`sw-${side}-${r}`), label: `${label(r)} ${side === 'give' ? '줄' : '받을'} 개수` })}</li>`).join('');
        return `<div class="v2-tray ${side}"><h5>${title}</h5><ul>${rows || '<li class="v2-none">자원이 없어요</li>'}</ul></div>`;
      };
      const rep = reply && reply.to === to ? `<div class="nego-reply ${reply.tone}" role="status">${countryFlag(to)}<p>${esc(reply.text)}</p>${reply.tone === 'yes' ? '<span class="stamp">성사</span>' : reply.tone === 'no' ? '<span class="stamp no">거절</span>' : ''}</div>` : '';
      right = `<header class="v2-them-head"><button class="btn ghost" data-act="v2-back">← 나라 목록</button>
          <span class="v2-nat-name">${countryFlag(to)}<b>${esc(gname(to))}</b><small>${kind(to)}</small></span></header>
        <p class="v2-nat-stock">${stockChips(them.stock, them.coins)}</p>
        ${exchange() ? `<div class="v2-trays">${tray('give', s.stock, '우리가 줄 것')}${tray('get', them.stock, `${esc(gname(to))}에게 받을 것`)}</div>
        <div class="v2-coins-row">${uiIcon('coin', 'coin')} 금화 <span class="v2-dir" role="group">
          <button data-act="v2-dir" data-dir="give" aria-pressed="${dir === 'give'}">우리가 줌</button><button data-act="v2-dir" data-dir="get" aria-pressed="${dir === 'get'}">상대가 줌</button></span>
          ${st('sw-coins', { min: 0, max: 30, value: qty('sw-coins'), label: '금화' })}</div>
        <p class="v2-swap-sum" aria-live="polite">${swapSummary()}</p>
        ${rep}
        <p class="nego-go"><button class="btn ghost" data-act="v2-clear">비우기</button> <button class="btn" data-act="v2-offer">${uiIcon('mail')} 교환 걸기</button></p>
        <p class="v2-tip">${s.students.includes(to) ? '학생 나라는 상대가 수락해야 바뀌어요.' : 'AI 나라는 바로 답해요.'}</p>` : '<p class="win-note">교환은 교환 단계에 해요.</p>'}`;
    }
    const form = `<div class="v2-swap swap-form">${us}<section class="v2-them">${right}</section></div>`;
    const inc = s.offers.filter(incoming).length;
    const tab = ctx.drafts['sw-tab'] === 'got' ? 'got' : 'make';
    const tabs = `<div class="v2-tabs" role="tablist"><button role="tab" data-act="v2-tab" data-tab="make" aria-selected="${tab === 'make'}">${uiIcon('mail')} 교환 걸기</button><button role="tab" data-act="v2-tab" data-tab="got" aria-selected="${tab === 'got'}">받은 제안${inc ? ` <b class="v2-tab-n">${inc}</b>` : ''}</button></div>`;
    if (tab === 'make') return ['교환', tabs + form];
    const list = s.offers.slice().reverse().sort((a, b) => Number(incoming(b)) - Number(incoming(a))).map((o) => {
      const mine = o.from === s.country;
      const btn = o.status === 'pending' && exchange()
        ? (mine ? `<button class="btn ghost" data-act="v2-withdraw" data-id="${o.id}">거두기</button>`
          : `<button class="btn" data-act="v2-respond" data-id="${o.id}" data-acc="1">수락</button><button class="btn ghost" data-act="v2-respond" data-id="${o.id}" data-acc="0">거절</button>`) : '';
      const give = mine ? o.give : o.get, get = mine ? o.get : o.give;
      const coinsOut = mine ? Math.max(0, o.coins) : Math.max(0, -o.coins), coinsIn = mine ? Math.max(0, -o.coins) : Math.max(0, o.coins);
      return `<li class="row ${incoming(o) ? 'incoming' : ''}"><div class="name">${countryFlag(mine ? o.to : o.from)} <b>${esc(gname(mine ? o.to : o.from))}</b> ${incoming(o) ? '<span class="tag">나에게 온 제안</span>' : ''}
        <span class="v2-deal"><small>줄 것</small>${pileHtml(give, coinsOut)}<span class="deal-x">${uiIcon('trade')}</span><small>받을 것</small>${pileHtml(get, coinsIn)}</span>
        <small>${o.round}라운드 · ${OFFER_STATUS[o.status] || o.status}${o.note ? ' · ' + esc(o.note) : ''}</small></div><div class="controls">${btn}</div></li>`;
    }).join('');
    return ['교환', `${tabs}<ul class="rows v2-offers">${list || '<li class="row">아직 제안이 없어요.</li>'}</ul>`];
  }

  // ---------------------------------------------------------------- 우리 나라 · 목표 · 은행 · 기록 · 다른 나라 · 결과
  function mineWindow() {
    const s = S();
    const prod = RES.filter((r) => s.production[r]).map((r) => `<span class="v2-chip">${icon(r)}<b>+${s.production[r]}</b></span>`).join('');
    const disc = RES.filter((r) => s.discount[r]).map((r) => `<span class="v2-chip">${icon(r)}<b>-${s.discount[r]}</b></span>`).join('') || '<span class="v2-none">없음</span>';
    return [s.label, `<div class="stat"><span>라운드마다 만드는 것</span><b>${prod}</b></div>
      <div class="stat"><span>카드값 할인(산업 카드)</span><b>${disc}</b></div>
      <div class="stat"><span>수입</span><b>라운드마다 금화 ${s.rule.income}</b></div>
      <h3>산업 카드 ${s.cards.length}장</h3><div class="v2-cards small">${s.cards.map((c) => cardHtml(c)).join('') || '<p class="win-note">아직 없어요.</p>'}</div>
      <h3>정책 카드 ${s.policies.length}/${s.rule.policy_max}</h3><div class="v2-cards small">${s.policies.map((c) => cardHtml(c)).join('') || '<p class="win-note">아직 없어요.</p>'}</div>
      <h3>국제기구 타일</h3><div class="v2-tiles">${s.my_tiles.map((t) => `<div class="v2-tile done"><b>${esc(t.name)}</b><small>${esc(t.text)}</small></div>`).join('') || '<p class="win-note">아직 없어요.</p>'}</div>`];
  }
  function goalsWindow() {
    const s = S();
    const sc = s.score;
    const lifeRounds = s.life_ok.filter(Boolean).length;
    const foods = Object.entries(s.food_plan).map(([r, n]) => `<span class="v2-food-r${Number(r) === s.round ? ' now' : ''}${s.life_ok[r - 1] === false ? ' bad' : s.life_ok[r - 1] ? ' ok' : ''}"><small>${r}R</small><b>${n}</b></span>`).join('');
    return ['우리 나라 목표', `<p class="v2-tip">8라운드 뒤 목표 달성도 100점(A ≥ 90, B ≥ 80, C ≥ 60).</p>
      <div class="stat"><span>발전 · 카드·타일 점수 ${s.points}/${s.rule.target_points}</span><b>${sc.dev}/50</b></div><div class="bar"><i style="width:${Math.min(100, s.points / s.rule.target_points * 100)}%"></i></div>
      <div class="stat"><span>국민 생활 · 식량 정산 성공 ${lifeRounds}/${s.rounds}라운드</span><b>${sc.life}/25</b></div>
      <div class="stat"><span>무역 · 교환한 나라 ${s.partners.length}/5 + 우리 자원이 다른 나라 카드에 ${s.used_by_others}/10개</span><b>${sc.trade}/25</b></div>
      <div class="stat"><span>지금까지</span><b>${sc.total}점 · ${sc.grade}</b></div>
      <h3>식량 정산 (밀·바나나 아무거나)</h3><div class="v2-food-plan">${foods}</div>
      <h3>국제기구 타일</h3><div class="v2-tiles">${s.tile_progress.map((t) => `<div class="v2-tile${t.done ? ' done' : ''}"><b>${esc(t.name)}</b><small>${esc(t.text)}</small></div>`).join('')}</div>`];
  }
  function bankWindow() {
    const s = S();
    const open = (exchange() || buying()) && s.is_student;
    const left = s.bank_bought < 1;
    const rows = RES.map((r) => `<tr><td>${icon(r)} ${esc(label(r))}</td><td class="num">${s.stock[r]}</td>
      <td><button class="btn" data-act="v2-bank-buy" data-res="${r}" ${open && left && s.coins >= s.values[r] + s.rule.bank_markup ? '' : 'disabled'}>사기 ${coin(s.values[r] + s.rule.bank_markup)}</button></td>
      <td><button class="btn ghost" data-act="v2-bank-sell" data-res="${r}" ${open && s.stock[r] ? '' : 'disabled'}>팔기 +${s.rule.bank_sell}</button></td></tr>`).join('');
    const aidOn = open && foodHave() >= 2;
    const hub = s.policies.some((p) => p.key === 'aidhub');
    return ['은행 · 구호', `<h3>은행 <small>교환보다 비싸요 · 사기는 라운드에 1개 (${left ? '남음' : '이번 라운드 씀'})</small></h3>
      <table><thead><tr><th>자원</th><th>창고</th><th>사기</th><th>팔기</th></tr></thead><tbody>${rows}</tbody></table>
      <h3>구호 <small>지금까지 ${s.aid}번</small></h3>
      <p>식량 2개를 국제기구에 보내요.${hub ? ' 국제 협력 센터: 1번에 1점(3점까지).' : ' 국제 협력 센터 카드가 있으면 점수가 돼요.'}</p>
      <p><button class="btn" data-act="v2-aid" ${aidOn ? '' : 'disabled'}>${icon('wheat')} 식량 2개 보내기</button></p>`];
  }
  function logWindow() {
    const s = S();
    const tx = (t) => {
      const a = t.legs[0]?.seller, b = t.legs.find((l) => l.seller !== a)?.seller || t.legs[0]?.buyer;
      const side = (n) => t.legs.filter((l) => l.seller === n).map((l) => `${l.label} ${l.qty}`).join(', ') + (t.cash && t.cash.payer === n ? `${t.legs.some((l) => l.seller === n) ? ' + ' : ''}금화 ${t.cash.amount}` : '');
      return `${gname(a)}(${side(a) || '-'}) ↔ ${gname(b)}(${side(b) || '-'})`;
    };
    const ev = s.events.map((e) => e.type === 'buy' ? `${gname(e.who)}: 카드를 샀어요` : e.type === 'tile' ? `${e.who.map(gname).join('·')}: 국제기구 타일` : `${gname(e.who)}: 구호`);
    return ['이번 라운드 기록', `<h3>우리 나라 교환</h3><ul class="rows">${s.transactions_this_round.map((t) => `<li class="row">${esc(tx(t))}</li>`).join('') || '<li class="row">아직 없어요.</li>'}</ul>
      <h3>세계 소식</h3><ul class="rows">${ev.map((x) => `<li class="row">${esc(x)}</li>`).join('') || '<li class="row">아직 없어요.</li>'}</ul>
      <h3>세계의 교환</h3><ul class="rows">${s.world_trades.map((t) => `<li class="row">${esc(tx(t))}</li>`).join('') || '<li class="row">아직 없어요.</li>'}</ul>`];
  }
  function nationWindow() {
    const s = S();
    const key = ctx.nationKey();
    const o = s.others[key];
    if (!o) return [gname(key), '<p>정보가 없어요.</p>'];
    const p = s.profiles[key] || {};
    return [gname(key), `<p>${p.student ? '학생 나라' : 'AI 나라'}${p.evaluated === false ? ' · AI 전용' : ''} · 발전 점수 ${o.points} · 산업 카드 ${o.cards}장</p>
      <div class="stat"><span>라운드마다 만드는 것</span><b>${Object.entries(p.levels || {}).map(([r, q]) => `<span class="v2-chip">${icon(r)}<b>+${q}</b></span>`).join('')}</b></div>
      <div class="stat"><span>창고</span><b>${pileHtml(o.stock)}</b></div>
      <div class="stat"><span>금화</span><b>${o.coins}</b></div>
      <p style="margin-top:12px"><button class="btn" data-act="v2-swap-with" data-to="${key}" ${exchange() ? '' : 'disabled'}>${exchange() ? '이 나라와 교환하기' : '교환 단계에 할 수 있어요'}</button></p>`];
  }
  function resultWindow() {
    const s = S();
    const r = s.results?.[s.country];
    if (!r) return ['결과', '<p>결과를 계산하는 중이에요.</p>'];
    const PARTS = { dev: ['발전', 50], life: ['국민 생활', 25], trade: ['무역', 25] };
    return ['결과 · 우리 나라 목표 달성도', `<p><span class="big-score">${r.total}</span> 점 · <span class="tag" style="font-size:1.1rem">${esc(r.grade)} 등급</span></p>
      ${Object.entries(PARTS).map(([k, [t, m]]) => `<div class="stat"><span>${t}</span><b>${r.parts[k]}/${m}점</b></div>`).join('')}
      <p class="v2-tip">산업 카드 ${r.cards}장 · 정책 카드 ${r.policies}장 · 타일 ${r.tiles}개 · 교환한 나라 ${r.partners}곳</p>
      <h3>다른 나라</h3><ul class="rows">${Object.entries(s.results).filter(([n]) => n !== s.country).map(([n, x]) => `<li class="row">${countryFlag(n)} <div class="name"><b>${esc(x.label)}</b><small>${x.student ? '학생' : 'AI'}</small></div><div class="price">${x.total}점 · ${x.grade}</div></li>`).join('')}</ul>`];
  }
  function introBody() {
    const s = S();
    const prod = RES.filter((r) => s.production[r]);
    const need = RES.filter((r) => !s.production[r]);
    return `<p class="intro-lead">이제 여러분이 ${esc(s.label)}를 이끌어요. 자원을 다른 나라와 바꿔 카드를 사고, 나라를 키워요.</p>
      <div class="intro-grid">
        <div class="intro-box main"><small>대표 자원</small><b>${icon(s.main)} ${esc(label(s.main))}</b></div>
        <div class="intro-box"><small>라운드마다 만드는 것</small><b>${prod.map((r) => `${icon(r)} ${esc(label(r))} ${s.production[r]}`).join('<br>')}</b></div>
        <div class="intro-box need"><small>교환으로 구할 것</small><b>${need.map((r) => `${icon(r)} ${esc(label(r))}`).join('<br>')}</b></div>
        <div class="intro-box"><small>한 라운드</small><b>교환 → 카드 사기</b><p>끝에 식량(밀·바나나)을 먹어요</p></div>
      </div>`;
  }

  // ---------------------------------------------------------------- 알림
  function toasts() {
    const s = S();
    const out = [];
    // 교환 제안은 알림 창을 띄우지 않는다: 메뉴 '교환'의 숫자와 교환 창 '받은 제안' 탭에서 본다.
    const sh = foodShort();
    if (sh && buying()) out.push({ sig: `v2food:${s.round}:${sh}`, kind: 'warn', icon: 'warn', title: `식량이 ${sh}개 모자라요`, text: '라운드 끝에 국민이 먹어요. 은행에서 살 수 있어요.', actions: [['은행', 'bank']] });
    if (s.stock_total > s.rule.cap && buying()) out.push({ sig: `v2cap:${s.round}:${s.stock_total}`, kind: 'warn', icon: 'warn', title: '창고가 넘쳐요', text: `${s.rule.cap}개를 넘는 것은 정산 때 1금화에 팔려요.` });
    return out;
  }

  // ---------------------------------------------------------------- 행동
  function clearSwap() { for (const k of Object.keys(ctx.drafts)) if (/^sw-(give|get)-|^sw-coins$/.test(k)) delete ctx.drafts[k]; }
  async function act(el) {
    const a = el.dataset.act;
    const me = ctx.me();
    const s = S();
    if (a === 'v2-pick') { cardPick = cardPick === el.dataset.card ? null : el.dataset.card; ctx.draw(); return true; }
    if (a === 'v2-to') { if (ctx.drafts['sw-to'] !== el.dataset.to) clearSwap(); ctx.drafts['sw-to'] = el.dataset.to; reply = null; ctx.draw(); return true; }
    if (a === 'v2-back') { delete ctx.drafts['sw-to']; reply = null; ctx.draw(); return true; }
    if (a === 'v2-dir') { ctx.drafts['sw-dir'] = el.dataset.dir; ctx.draw(); return true; }
    if (a === 'v2-tab') { ctx.drafts['sw-tab'] = el.dataset.tab; ctx.draw(); return true; }
    if (a === 'v2-clear') { clearSwap(); reply = null; ctx.draw(); return true; }
    if (a === 'v2-swap-with') { ctx.drafts['sw-tab'] = 'make'; ctx.drafts['sw-to'] = el.dataset.to; reply = null; ctx.openWin('swap'); return true; }
    if (a === 'v2-seek') { // 고른 카드에 모자란 자원을 '받을 것'에 채우고, 그 자원이 가장 많은 나라를 고른다
      const c = cardById(el.dataset.card); if (!c) return true;
      for (const k of Object.keys(ctx.drafts)) if (/^sw-(give|get)-|^sw-coins$/.test(k)) delete ctx.drafts[k];
      const miss = Object.entries(c.missing).filter(([, q]) => q);
      for (const [r, q] of miss) ctx.drafts['sw-get-' + r] = String(q);
      const best = s.countries.filter((n) => n !== s.country).sort((x, y) => miss.reduce((t, [r]) => t + s.others[y].stock[r] - s.others[x].stock[r], 0))[0];
      if (best) ctx.drafts['sw-to'] = best;
      ctx.drafts['sw-tab'] = 'make';
      reply = null; ctx.openWin('swap'); return true;
    }
    if (a === 'toast' && el.dataset.do?.startsWith('v2respond:')) { const [, id, acc] = el.dataset.do.split(':'); ctx.result(await me.respond(Number(id), acc === '1')); return true; }
    let r = null;
    if (a === 'v2-offer') {
      const to = swapTo();
      if (!to) return true;
      const { give, get, coins } = swapDraft();
      r = await me.trade2(to, give, get, coins);
      if (r.ok) {
        reply = r.accepted === true ? { to, tone: 'yes', text: `${gname(to)}: 좋아요, 바꿔요!` }
          : r.accepted === false ? { to, tone: 'no', text: `${gname(to)}: ${r.msg}` } : { to, tone: 'wait', text: `${gname(to)}에 제안을 보냈어요. 답을 기다려요.` };
        if (r.accepted) for (const k of Object.keys(ctx.drafts)) if (/^sw-(give|get)-|^sw-coins$/.test(k)) delete ctx.drafts[k];
        ctx.draw(); return true;
      }
    } else if (a === 'v2-respond') r = await me.respond(Number(el.dataset.id), el.dataset.acc === '1');
    else if (a === 'v2-withdraw') r = await me.withdraw(Number(el.dataset.id));
    else if (a === 'v2-buy') { r = await me.buyCard(el.dataset.card); if (r.ok) cardPick = null; }
    else if (a === 'v2-reserve') { r = await me.reserveCard(el.dataset.card); if (r.ok) cardPick = null; }
    else if (a === 'v2-bank-buy') r = await me.bankBuy(el.dataset.res);
    else if (a === 'v2-bank-sell') r = await me.bankSell(el.dataset.res);
    else if (a === 'v2-aid') r = await me.aid();
    else return false;
    if (r) ctx.result(r);
    return true;
  }

  function onPhase(phase) {
    reply = null; cardPick = null;
    return phase === 'finished' ? 'result' : 'cards';
  }

  return {
    top, menuItems, toasts, act, onPhase, introBody, syncSwap,
    windows: { cards: cardsWindow, swap: swapWindow, mine: mineWindow, goals: goalsWindow, bank: bankWindow, log: logWindow, nation: nationWindow, result: resultWindow, intro: () => [`${S().label}에 온 걸 환영해요`, introBody()] },
    foodShort: () => (foodShort() ? [{ good: S().stock.wheat <= S().stock.banana ? 'wheat' : 'banana', label: '식량', short: foodShort() }] : []),
  };
}

function resColor(r) {
  return { banana: '#e9c46a', wheat: '#d9a441', fuel: '#5c5c66', ore: '#8d99ae', machine: '#4f7cac', electronics: '#7a5ea8' }[r] || '#888';
}

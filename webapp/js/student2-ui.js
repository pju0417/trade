// 학생 화면 · 규칙 v2(자원 무역 + 카드, docs/RULES_v2_draft.md, state.rules === 'v2').
// 지도·HUD 틀·알림·준비 다이얼은 student-ui.js가 그리고, 여기서는 v2의 위쪽 막대·메뉴·창·알림·행동만 만든다.
//   시설·정책(cards): 시설 3단계 + 정책 + 국제기구 타일. 무역 단계에 목표 카드 정하기, 개발 단계에 짓기·펼치기
//   무역(swap): 나라를 고르고 줄 것·받을 것·금화를 정해 제안. AI는 바로 답한다
//   우리 나라(mine) · 목표(goals) · 구호(bank, 은행 자원 사고팔기는 E10부터 없음) · 기록(log) · 다른 나라(nation) · 결과(result)
import { esc } from './dom.js';
import { goodIcon, uiIcon } from './good-icons.js';
import { countryColor, countryFlag } from './country-flags.js';
import { cardFace } from './card-art.js';

const RES = ['banana', 'wheat', 'fuel', 'ore', 'machine', 'electronics'];
const FOOD = ['banana', 'wheat'];
const TIER = { 1: '기초', 2: '발전', 3: '첨단' };
const VERB = (c) => (c.kind === 'policy' ? '펼치기' : '짓기');
const OFFER_STATUS = { pending: '기다리는 중', accepted: '성사', rejected: '거절', withdrawn: '거둠', cancelled: '취소', expired: '끝남' };

export function createV2(ctx) {
  // ctx: { S(), me(), drafts, stepper, openWin(k), nationKey(), result(r), draw(), pushToast(t) }
  const S = () => ctx.S();
  let wasDuo = innerWidth > 1100;   // 창 크기가 바뀌어 좌우 배치가 바뀌면 다시 그린다
  addEventListener('resize', () => { const d = innerWidth > 1100; if (d !== wasDuo && S()) ctx.draw(); wasDuo = d; });
  let reply = null;        // 무역 테이블 위 AI 대답 {to, tone, text}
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

  // ---------------------------------------------------------------- 목표 카드·진행 표시(화면만, 규칙 그대로, 사용자 2026-12-06, 2026-12-10 '화면이 복잡')
  // 목표 카드 = 무역 단계에 '이번에 지을 것' 1장을 정해 두는 화면 메모(drafts 'v2-cart'). 예전 장바구니와 찜하기 버튼을 하나로 합쳤다
  // (학생 화면에서 찜하기는 뺐다, 엔진 규칙은 그대로). 무역 창 위에 보이고, 나라를 고르면 모자란 자원을 '받을 것'에 채운다.
  // 개발 단계에는 목표 카드를 먼저 골라 둔다.
  const cart = () => { const c = cardById(ctx.drafts['v2-cart']); return c && S().phase !== 'finished' ? c : null; };
  const cartMiss = (c) => Object.entries(c?.missing || {}).filter(([, q]) => q);
  function steps() {
    const s = S();
    if (s.phase === 'finished') return '';
    const now = exchange() ? 1 : 2;
    const st = (i, t) => `<span class="${i === now ? 'on' : i < now ? 'done' : ''}">${t}</span>`;
    return `<div class="v2-steps" aria-label="이번 라운드 순서">${st(1, '① 무역')}<i>›</i>${st(2, '② 개발')}<i>›</i>${st(3, `③ 정산 · 식량 ${foodHave()}/${s.food_need}`)}</div>`;
  }
  function cartPanel(where) {
    const s = S(), c = cart();
    if (!c) return where === 'swap' && exchange() ? (duo() ? `<p class="v2-cart empty">오른쪽에서 <b>목표 카드</b>를 하나 골라요.</p>`
      : `<p class="v2-cart empty"><button class="btn ghost" data-act="win" data-win="cards">목표 카드 고르기</button></p>`) : '';
    const price = c.price || c.cost;
    const need = Object.entries(price).filter(([, q]) => q).map(([r, q]) => {
      const miss = c.missing?.[r] || 0;
      return `<span class="v2-cost${miss ? ' miss' : ''}" title="${esc(label(r))} ${q}개 필요 · 가진 것 ${s.stock[r]}">${icon(r)}<b>${Math.min(s.stock[r], q)}/${q}</b></span>`;
    }).join('') + (c.coins ? `<span class="v2-cost coins${c.coins_short ? ' miss' : ''}">${uiIcon('coin', 'coin')}<b>${Math.min(s.coins, c.coins)}/${c.coins}</b></span>` : '');
    const ready = !cartMiss(c).length && !c.coins_short;
    return `<div class="v2-cart${ready ? ' ready' : ''}"><span class="v2-cart-tag">${uiIcon('goals')} 목표 카드</span>
      <b class="v2-cart-name">${esc(c.name)}</b><span class="v2-cart-need">${need}</span>
      <span class="v2-cart-st">${ready ? (buying() ? '지금 지을 수 있어요' : '다 모였어요!') : '빨간 것을 무역으로 구해요'}</span></div>`;
  }
  // 고른 나라에서 목표 카드에 모자란 자원을 '받을 것'에 넣는다(그 나라가 가진 만큼)
  function fillFromCart(to) {
    const them = S().others[to]?.stock || {};
    for (const [r, q] of cartMiss(cart())) { const n = Math.min(q, them[r] || 0); if (n) ctx.drafts['sw-get-' + r] = String(n); }
  }

  // ---------------------------------------------------------------- 위쪽 막대
  function top() {
    const s = S();
    const sh = foodShort();
    const res = RES.map((r) => {
      const short = FOOD.includes(r) && sh > 0;
      const tip = `${label(r)} ${s.stock[r]}개 · 라운드마다 +${s.production[r] || 0}${short ? ` · 식량 ${sh}개 모자람` : ''}`;
      return `<div class="res v2-res${short ? ' short' : ''}${whoRes === r ? ' on' : ''}" data-act="v2-who" data-r="${r}" role="button" tabindex="0" aria-expanded="${whoRes === r}" title="${esc(tip)} · 누르면 가진 나라" aria-label="${esc(tip)}, 누르면 가진 나라 보기">${icon(r)}<b>${s.stock[r]}</b>${s.production[r] ? `<small>+${s.production[r]}</small>` : ''}</div>`;
    }).join('');
    if (whoRes) setTimeout(drawWho, 0);   // 위쪽 막대를 새로 그리면 말풍선 숫자·자리도 새로
    const phase = s.phase === 'finished' ? '게임 끝' : `${s.round}/${s.rounds}라운드 · ${s.phase_label}`;
    const full = s.stock_total > s.rule.cap;
    return `
    <div class="hud-stock"><div class="res money" title="금화">${uiIcon('coin', 'coin')}<b>${s.coins}</b></div>${res}
      <div class="res v2-cap${full ? ' short' : ''}" title="창고 한도 ${s.rule.cap}개. 넘친 것은 정산 때 1금화에 팔려요"><small>창고</small><b>${s.stock_total}/${s.rule.cap}</b></div></div>
    <button class="res turn" data-act="win" data-win="goals" aria-label="${esc(s.label)} ${esc(phase)}, 목표 보기"><strong>${esc(s.label)} · ${esc(phase)}</strong><span id="clock">${s.room?.paused ? '잠시 멈춤' : ''}</span></button>
    <button class="res v2-points" data-act="win" data-win="goals" title="발전 점수(시설·정책·타일) / 목표"><small>발전</small><b>${s.points}/${s.rule.target_points}</b></button>
    ${s.phase !== 'finished' ? `<div class="res settle-chip v2-food${sh ? ' warn' : ''}" title="이번 라운드 끝에 국민이 먹는 식량(밀·바나나)">${icon('wheat')}<span><small>식량 정산</small><b>${foodHave()}/${s.food_need}${sh ? ` · ${sh}개 모자라요` : ''}</b></span></div>` : ''}`;
  }

  // ---------------------------------------------------------------- 자원을 가진 나라(사용자 2026-12-10, 화면만)
  // 위쪽 막대의 자원을 누르면 그 자원을 가진 나라를 많은 순서로 작은 말풍선에 보인다(국기·이름·개수).
  // 무역 단계에는 나라를 누르면 그 나라와의 무역 칸이 열리고 '받을 것'에 그 자원 1개가 들어간다. 다른 곳을 누르면 닫힌다.
  let whoRes = null, whoPop = null;
  function closeWho() { whoRes = null; if (whoPop) { whoPop.remove(); whoPop = null; } document.querySelectorAll('.v2-res.on').forEach((e) => { e.classList.remove('on'); e.setAttribute('aria-expanded', 'false'); }); }
  function drawWho() {
    const s = S(), r = whoRes, at = r && document.querySelector(`#hud-top .v2-res[data-r="${r}"]`);
    if (!at || !s) { closeWho(); return; }
    const list = s.countries.filter((n) => n !== s.country && s.others[n].stock[r] > 0).sort((a, b) => s.others[b].stock[r] - s.others[a].stock[r]);
    const go = exchange() && s.is_student;
    const row = (n) => `${countryFlag(n)}<span>${esc(gname(n))}</span><b>${s.others[n].stock[r]}</b>`;
    if (!whoPop) { whoPop = document.createElement('div'); whoPop.className = 'v2-who-pop'; whoPop.setAttribute('role', 'dialog'); document.body.appendChild(whoPop); }
    whoPop.setAttribute('aria-label', `${label(r)}을 가진 나라`);
    whoPop.innerHTML = `<header>${icon(r)}<b>${esc(label(r))}</b> 가진 나라</header>${list.length ? `<ul>${list.map((n) => `<li>${go
      ? `<button data-act="v2-who-go" data-to="${n}" data-r="${r}" title="${esc(gname(n))}와 무역하기">${row(n)}</button>` : `<span class="v2-who-row">${row(n)}</span>`}</li>`).join('')}</ul>`
      : '<p>가진 나라가 없어요</p>'}`;
    const b = at.getBoundingClientRect(), w = whoPop.offsetWidth;
    whoPop.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, b.left + b.width / 2 - w / 2))}px`;
    whoPop.style.top = `${b.bottom + 6}px`;
    at.classList.add('on'); at.setAttribute('aria-expanded', 'true');
  }
  document.addEventListener('pointerdown', (e) => { if (whoRes && !e.target.closest('.v2-who-pop, [data-act=v2-who]')) closeWho(); }, true);
  addEventListener('resize', () => { if (whoRes) drawWho(); });

  // ---------------------------------------------------------------- 메뉴
  function menuItems() {
    const s = S();
    const inc = s.offers.filter(incoming).length;
    const canBuild = buying() && !s.bought_this_round ? allCards().filter((c) => c.can_buy).length : 0;
    // 메뉴는 3~4개만(사용자 2026-12-10 '화면이 복잡'): 넓은 화면은 무역·개발 한 창이라 메뉴도 하나. 우리 나라·구호·기록·소리는 '더보기'
    const items = duo()
      ? [[exchange() ? 'swap' : 'cards', 'trade', '무역·개발', exchange() || buying(), inc + canBuild]]
      : [['swap', 'trade', '무역', exchange(), inc], ['cards', 'invest', '개발', buying(), canBuild]];
    items.push(['goals', 'result', '목표', false, foodShort() ? 1 : 0], ['more', 'log', '더보기', false, 0]);
    if (s.phase === 'finished') return [['result', 'result', '결과', true, 0], ...items.slice(-2)];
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
  // 보드게임 카드(사용자 2026-12-06): 카드 앞면 전체를 card-art.js의 cardFace(SVG 250×350)가 그린다
  function cardHtml(c, where = '') {
    const s = S();
    const ok = c.can_buy && buying() && !s.bought_this_round && s.is_student;
    const pick = cardPick === c.id;
    const tip = c.kind === 'industry' ? `${c.name} · ${TIER[c.tier]} · ${label(c.prod)} 생산 +1 · 점수 ${c.points}` : `${c.name} · 정책 · ${c.text} · 점수 ${c.points}`;
    return `<button class="v2-card t${c.tier} ${c.kind}${ok ? ' can' : ''}${pick ? ' on' : ''}" data-act="v2-pick" data-card="${c.id}" aria-pressed="${pick}" aria-label="${esc(tip)}" title="${esc(tip)}">
      ${cardFace(c, { label })}${where ? `<span class="v2-where">${where}</span>` : ''}</button>`;
  }
  function pickPanel() {
    const s = S();
    const c = cardPick && cardById(cardPick);
    if (!c) return `<p class="v2-tip">${exchange() ? '카드를 눌러 <b>목표</b>로 정해요.' : '카드를 눌러 지어요.'}</p>`;
    const miss = Object.entries(c.missing || {}).filter(([, q]) => q);
    const canBuy = c.can_buy && buying() && !s.bought_this_round && s.is_student;
    const why = !s.is_student ? 'AI가 운영 중이에요'
      : exchange() ? '② 개발 단계에 지어요'
      : !buying() ? ''
        : s.bought_this_round ? '이번 라운드에는 이미 지었어요'
          : c.kind === 'policy' && s.policies.length >= s.rule.policy_max ? `정책은 ${s.rule.policy_max}개까지예요`
            : c.kind === 'policy' && s.policies.some((p) => p.key === c.key) ? '같은 정책은 한 번만'
              : miss.length || c.coins_short ? '자원이나 금화가 모자라요' : '';
    return `<div class="v2-pick">
      <div class="v2-pick-card">${cardHtml(c)}</div>
      <div class="v2-pick-body">
        <p><b>${esc(c.name)}</b> · 점수 ${c.points}${c.kind === 'industry' ? ` · 지으면 ${esc(label(c.prod))} 생산 라운드마다 +1, 다음 짓는 값 ${esc(label(c.prod))} 1개 할인` : ''}</p>
        ${miss.length ? `<p class="v2-miss">모자란 것: ${miss.map(([r, q]) => `${icon(r)} ${esc(label(r))} ${q}개`).join(' · ')}${c.coins_short ? ` · 금화 ${c.coins_short}` : ''}</p>` : c.coins_short ? `<p class="v2-miss">금화 ${c.coins_short}개 모자라요</p>` : '<p class="v2-ok">지금 살 수 있어요</p>'}
        <p class="v2-pick-go">
          ${exchange() ? (ctx.drafts['v2-cart'] === c.id ? `<button class="btn ghost" data-act="v2-uncart">목표에서 빼기</button>` : `<button class="btn" data-act="v2-cart" data-card="${c.id}">목표로 정하기</button>`)
            : `<button class="btn" data-act="v2-buy" data-card="${c.id}" ${canBuy ? '' : 'disabled'}>${VERB(c)}</button>`}
        </p>${why ? `<p class="win-note">${esc(why)}</p>` : ''}</div></div>`;
  }
  function cardsBody() {
    const s = S();
    const rows = [1, 2, 3].map((t) => `<div class="v2-row"><h4>${TIER[t]} <small>${s.deck_left[t]}장 남음</small></h4><div class="v2-cards">${s.table[t].map((c) => cardHtml(c)).join('')}</div></div>`).join('');
    const pol = `<div class="v2-row"><h4>정책 <small>${s.policies.length}/${s.rule.policy_max}개</small></h4><div class="v2-cards">${s.policy_table.map((c) => cardHtml(c)).join('')}</div></div>`;
    const res = s.reserved.length ? `<div class="v2-row mine"><h4>찜한 시설 <small>${s.reserved.length}/${s.rule.reserve_max}</small></h4><div class="v2-cards">${s.reserved.map((c) => cardHtml(c, '찜함')).join('')}</div></div>` : '';
    const tiles = `<div class="v2-row tiles"><h4>국제기구 <small>조건을 채우면 ${s.rule.tile_points}점</small></h4><div class="v2-tiles">${s.tile_progress.map((t) => `<div class="v2-tile${t.done ? ' done' : ''}"><b>${esc(t.name)}</b><small>${esc(t.text)}</small></div>`).join('') || '<p class="win-note">남은 타일이 없어요.</p>'}</div></div>`;
    return `${pickPanel()}${res}${rows}${pol}${tiles}`;
  }
  function cardsWindow() {
    if (duo()) return duoWindow();
    return ['시설·정책', `${sideTabs('cards')}${steps()}${cardPick ? '' : cartPanel('cards')}${cardsBody()}`];
  }
  // 무역·개발 한 창(사용자 2026-12-09 '무역과 카드가 별개 탭이라 조작이 어렵다'): 넓은 화면은 왼쪽 무역·오른쪽 시설·정책,
  // 지금 단계 쪽을 밝게. 좁은 화면은 창 위 '① 무역 | ② 개발' 전환 버튼으로 오간다. 메뉴 키(cards·swap)는 그대로.
  const duo = () => innerWidth > 1100 && S().phase !== 'finished';
  function sideTabs(now) {
    if (S().phase === 'finished') return '';
    const b = (k, t, on) => `<button data-act="win" data-win="${k}" aria-pressed="${now === k}" class="${on ? 'now' : ''}">${t}</button>`;
    return `<div class="v2-side-tabs" role="group" aria-label="무역과 개발 오가기">${b('swap', `${uiIcon('trade')} ① 무역`, exchange())}${b('cards', `${uiIcon('invest')} ② 개발 · 시설·정책`, buying())}</div>`;
  }
  function duoWindow() {
    const col = (cls, on, title, body) => `<section class="v2-duo-col ${cls}${on ? ' now' : ''}"><h3 class="v2-duo-h">${title}</h3>${body}</section>`;
    return ['무역 · 개발', `${steps()}${cartPanel('swap')}<div class="v2-duo">${col('trade', exchange(), `${uiIcon('trade')} ① 무역`, swapBody())}${col('build', buying(), `${uiIcon('invest')} ② 개발 · 시설·정책`, cardsBody())}</div>`];
  }

  // ---------------------------------------------------------------- 무역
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
    if (duo()) return duoWindow();
    return ['무역', `${sideTabs('swap')}${steps()}${cartPanel('swap')}${swapBody()}`];
  }
  // 신뢰도(사용자 2026-12-12): AI 나라와 무역한 라운드마다 1칸, 3칸까지. 칸마다 AI가 가치 1만큼 봐준다
  const HEART = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 14s-5.5-3.4-5.5-7.2C2.5 4.6 4 3.2 5.7 3.2c1 0 1.8.5 2.3 1.3.5-.8 1.3-1.3 2.3-1.3 1.7 0 3.2 1.4 3.2 3.6C13.5 10.6 8 14 8 14z"/></svg>';
  function hearts(n) {
    const s = S(), k = s.trust?.[n];
    if (k === undefined) return '';
    const max = s.trust_max || 3;
    return `<span class="v2-trust" title="신뢰도 ${k}/${max}${k ? ` · 가치 ${k}만큼 봐줘요` : ' · 가치가 같아야 받아요'}" aria-label="신뢰도 ${k}">${Array.from({ length: max }, (_, i) => `<i class="${i < k ? 'on' : ''}">${HEART}</i>`).join('')}</span>`;
  }
  function swapTab() {
    const t = ctx.drafts['sw-tab'];
    if (t === 'got' || t === 'make') return t;
    return S().is_student && exchange() ? 'board' : 'make';
  }
  // 무역 게시판: 필요한 것(목표 카드에 모자란 것·식량이 미리 채워짐)과 줄 수 있는 것(+금화)을 올리면 AI 나라가 '받은 제안'으로 답한다
  function boardPrefill() {   // 학생이 '필요한 것'을 고치기 전까지는 목표 카드(+식량)를 따라간다
    const s = S(), key = `${s.round}`;
    if (ctx.drafts['bd-round'] !== key) { for (const k of Object.keys(ctx.drafts)) if (/^bd-/.test(k)) delete ctx.drafts[k]; ctx.drafts['bd-round'] = key; }
    if (ctx.drafts['bd-edit']) return;
    for (const k of Object.keys(ctx.drafts)) if (/^bd-need-/.test(k)) delete ctx.drafts[k];
    const need = {};
    for (const [r, q] of cartMiss(cart())) need[r] = q;
    const fs = foodShort();
    if (fs) { const f = FOOD.slice().sort((a, b) => s.stock[a] - s.stock[b])[0]; need[f] = (need[f] || 0) + fs; }
    for (const [r, q] of Object.entries(need)) ctx.drafts['bd-need-' + r] = String(q);
  }
  function boardDraft() {
    const need = {}, give = {}, s = S();
    for (const r of RES) {
      const n = qty('bd-need-' + r), g = Math.min(qty('bd-give-' + r), s.stock[r]);
      if (n) need[r] = n; else if (g) give[r] = g;
    }
    const cap = ctx.drafts['bd-cap'] === undefined ? (s.board_cap || 4) : Math.max(1, qty('bd-cap'));
    return { need, give, coins: Math.min(qty('bd-coins'), s.coins), cap };
  }
  function boardBody() {
    const s = S(), st = ctx.stepper, p = s.post;
    if (!exchange()) return '<p class="win-note">게시판은 무역 단계에 써요.</p>';
    boardPrefill();
    const ans = p ? s.offers.filter((o) => o.post === p.id) : [];
    const wait = ans.filter((o) => o.status === 'pending').length;
    const mine = p ? `<div class="v2-post"><span class="v2-cart-tag">${uiIcon('bell')} 올린 글</span>
        <span class="v2-deal"><small>필요해요</small>${pileHtml(p.need, 0)}<span class="deal-x">${uiIcon('trade')}</span><small>줄 수 있어요</small>${pileHtml(p.give, p.coins)}<em class="v2-cap">가치 ${p.cap}까지</em></span>
        <span class="v2-post-st">${ans.length ? `답 ${ans.length}개${wait ? ` · 기다리는 답 ${wait}개` : ''}` : '답한 나라가 없어요'}</span>
        <span class="v2-post-go">${wait ? `<button class="btn" data-act="v2-tab" data-tab="got">${uiIcon('mail')} 답 보기</button>` : ''}<button class="btn ghost" data-act="v2-unpost">내리기</button></span></div>` : '';
    const { need, cap } = boardDraft();
    const row = (side, r, max) => `<li>${icon(r)}<span class="v2-tray-name">${esc(label(r))}<small>${side === 'give' ? `${s.stock[r]}개 · ` : ''}가치 ${s.values[r]}</small></span>
      ${st(`bd-${side}-${r}`, { min: 0, max, value: qty(`bd-${side}-${r}`), label: `${label(r)} ${side === 'need' ? '필요한' : '줄 수 있는'} 개수` })}</li>`;
    const needRows = RES.map((r) => row('need', r, 9)).join('');
    const giveRows = RES.filter((r) => s.stock[r] && !need[r]).map((r) => row('give', r, s.stock[r])).join('') || '<li class="v2-none">줄 자원이 없어요</li>';
    const left = s.posts_left ?? 0;
    return `${mine}${peersHtml()}<div class="v2-trays board"><div class="v2-tray need"><h5>필요한 것 <small>○개까지</small></h5><ul>${needRows}</ul></div>
        <div class="v2-tray give"><h5>줄 수 있는 것 <small>○개까지</small></h5><ul>${giveRows}</ul>
        <div class="v2-coins-row">${uiIcon('coin', 'coin')} 금화도 ${st('bd-coins', { min: 0, max: s.coins, value: qty('bd-coins'), label: '줄 수 있는 금화' })}</div>
        <div class="v2-coins-row v2-cap-row"><b>모두 합해 가치</b> ${st('bd-cap', { min: 1, max: s.board_cap_max || 10, value: cap, label: '줄 수 있는 가치 상한' })} <b>까지</b></div></div></div>
      <p class="nego-go"><button class="btn" data-act="v2-post" ${left > 0 ? '' : 'disabled'}>${uiIcon('bell')} ${p ? '다시 올리기' : '게시판에 올리기'}</button> <small class="v2-post-left">남은 횟수 ${left}</small></p>
      <p class="v2-tip">상대가 이 안에서 가치를 맞춰 제안해요. <span class="v2-trust"><i class="on">${HEART}</i></span> 신뢰가 쌓이면 AI가 더 봐줘요.</p>`;
  }
  // 학생끼리 게시판 보기(사용자 2026-12-12): 다른 학생의 글 → '제안 만들기'를 누르면 그 학생과 직접 무역 칸이 채워진다
  const canHelp = (p) => Object.entries(p.need).reduce((t, [r, q]) => t + Math.min(q, S().stock[r] || 0), 0);
  const peerPosts = () => (S().board || []).filter((p) => p.country !== S().country);
  function peersHtml() {
    const list = peerPosts();
    if (!list.length) return '';
    const rows = list.slice().sort((a, b) => canHelp(b) - canHelp(a)).map((p) => `<li class="v2-peer${canHelp(p) ? ' help' : ''}">
        <span class="v2-nat-name">${countryFlag(p.country)}<b>${esc(gname(p.country))}</b><small>학생</small></span>
        <span class="v2-deal"><small>필요해요</small>${pileHtml(p.need, 0)}<span class="deal-x">${uiIcon('trade')}</span><small>줄 수 있어요</small>${pileHtml(p.give, p.coins)}<em class="v2-cap">가치 ${p.cap}까지</em></span>
        ${canHelp(p) ? `<button class="btn" data-act="v2-peer" data-to="${p.country}">${uiIcon('mail')} 제안 만들기</button>` : '<small class="v2-none">우리에게 없는 자원이에요</small>'}</li>`).join('');
    return `<div class="v2-peers"><h5>다른 학생의 글</h5><ul>${rows}</ul></div>`;
  }
  function fillFromPeer(to) {   // 그 학생이 필요한 것을 우리가 가진 만큼 주고, 그 학생이 줄 수 있는 것을 같은 가치까지 받는다
    const s = S(), p = peerPosts().find((x) => x.country === to);
    if (!p) return;
    clearSwap();
    const give = {};
    for (const [r, q] of Object.entries(p.need)) { const n = Math.min(q, s.stock[r] || 0); if (n) give[r] = n; }
    const V = Math.min(worth(give), p.cap || Infinity), them = s.others[to]?.stock || {};   // 받을 것은 그 학생의 가치 상한까지
    const get = {};
    let got = 0;
    for (const r of Object.keys(p.give).sort((a, b) => s.values[b] - s.values[a])) {
      let n = Math.min(p.give[r], them[r] || 0);
      while (n > 0 && got + s.values[r] <= V) { get[r] = (get[r] || 0) + 1; got += s.values[r]; n--; }
    }
    for (const [r, q] of Object.entries(give)) ctx.drafts['sw-give-' + r] = String(q);
    for (const [r, q] of Object.entries(get)) ctx.drafts['sw-get-' + r] = String(q);
    const c = Math.min(p.coins || 0, V - got, s.others[to]?.coins || 0);
    if (c > 0) { ctx.drafts['sw-coins'] = String(c); ctx.drafts['sw-dir'] = 'get'; }
    ctx.drafts['sw-to'] = to; ctx.drafts['sw-tab'] = 'make';
  }
  function swapBody() {
    const s = S();
    const to = swapTo();
    const st = ctx.stepper;
    const kind = (n) => (s.students.includes(n) ? '학생' : 'AI');
    const stockChips = (stock, coins) => `${RES.filter((r) => stock[r]).map((r) => `<span class="v2-chip" title="${esc(label(r))} ${stock[r]}개">${icon(r)}<b>${stock[r]}</b></span>`).join('') || '<span class="v2-none">자원 없음</span>'}${coin(coins)}`;
    let right;
    if (!to) {
      const want = cartMiss(cart()).map(([r]) => r);
      const has = (n) => want.reduce((t, r) => t + Math.min(s.others[n].stock[r], cart().missing[r]), 0);
      const others = s.countries.filter((n) => n !== s.country).sort((a, b) => (want.length ? has(b) - has(a) : 0));
      right = `<h4 class="v2-them-title">${exchange() ? '무역할 나라를 골라요' : '나라들의 창고'}</h4>
        <ul class="v2-nations">${others.map((n) => `<li><button data-act="v2-to" data-to="${n}" style="--nc:${countryColor(n)}" ${exchange() ? '' : 'disabled'}>
          <span class="v2-nat-name">${countryFlag(n)}<b>${esc(gname(n))}</b><small>${kind(n)}</small>${hearts(n)}${peerPosts().some((p) => p.country === n) ? '<em class="v2-has post">게시판 글</em>' : ''}${want.length && has(n) ? `<em class="v2-has">목표 자원 ${has(n)}개</em>` : ''}</span>
          <span class="v2-nat-stock">${stockChips(s.others[n].stock, s.others[n].coins)}</span></button></li>`).join('')}</ul>
        ${exchange() ? '' : '<p class="win-note">무역은 무역 단계에 해요.</p>'}`;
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
          <span class="v2-nat-name">${countryFlag(to)}<b>${esc(gname(to))}</b><small>${kind(to)}</small>${hearts(to)}</span></header>
        ${exchange() ? '' : `<p class="v2-nat-stock">${stockChips(them.stock, them.coins)}</p>`}
        ${exchange() ? `<div class="v2-trays">${tray('give', s.stock, '우리가 줄 것')}${tray('get', them.stock, `${esc(gname(to))}에게 받을 것`)}</div>
        <div class="v2-coins-row">${uiIcon('coin', 'coin')} 금화 <span class="v2-dir" role="group">
          <button data-act="v2-dir" data-dir="give" aria-pressed="${dir === 'give'}">우리가 줌</button><button data-act="v2-dir" data-dir="get" aria-pressed="${dir === 'get'}">상대가 줌</button></span>
          ${st('sw-coins', { min: 0, max: 30, value: qty('sw-coins'), label: '금화' })}</div>
        <p class="v2-swap-sum" aria-live="polite">${swapSummary()}</p>
        ${rep}
        <p class="nego-go"><button class="btn ghost" data-act="v2-clear">비우기</button> <button class="btn" data-act="v2-offer">${uiIcon('mail')} 무역 제안하기</button></p>
        <p class="v2-tip">${s.students.includes(to) ? '학생 나라는 상대가 수락해야 바뀌어요.' : 'AI 나라는 바로 답해요.'}</p>` : '<p class="win-note">무역은 무역 단계에 해요.</p>'}`;
    }
    const form = `<div class="v2-swap swap-form solo"><section class="v2-them">${right}</section></div>`;
    const inc = s.offers.filter(incoming).length;
    const tab = swapTab();
    const tb = (k, t) => `<button role="tab" data-act="v2-tab" data-tab="${k}" aria-selected="${tab === k}">${t}</button>`;
    const tabs = `<div class="v2-tabs" role="tablist">${s.is_student ? tb('board', `${uiIcon('bell')} 게시판${peerPosts().filter(canHelp).length ? ` <b class="v2-tab-n">${peerPosts().filter(canHelp).length}</b>` : ''}`) : ''}${tb('make', `${uiIcon('mail')} 직접 무역`)}${tb('got', `받은 제안${inc ? ` <b class="v2-tab-n">${inc}</b>` : ''}`)}</div>`;
    if (tab === 'board') return tabs + boardBody();
    if (tab === 'make') return tabs + form;
    const list = s.offers.slice().reverse().sort((a, b) => Number(incoming(b)) - Number(incoming(a))).map((o) => {
      const mine = o.from === s.country;
      const btn = o.status === 'pending' && exchange()
        ? (mine ? `<button class="btn ghost" data-act="v2-withdraw" data-id="${o.id}">거두기</button>`
          : `<button class="btn" data-act="v2-respond" data-id="${o.id}" data-acc="1">수락</button><button class="btn ghost" data-act="v2-respond" data-id="${o.id}" data-acc="0">거절</button>`) : '';
      const give = mine ? o.give : o.get, get = mine ? o.get : o.give;
      const coinsOut = mine ? Math.max(0, o.coins) : Math.max(0, -o.coins), coinsIn = mine ? Math.max(0, -o.coins) : Math.max(0, o.coins);
      return `<li class="row ${incoming(o) ? 'incoming' : ''}"><div class="name">${countryFlag(mine ? o.to : o.from)} <b>${esc(gname(mine ? o.to : o.from))}</b>${hearts(mine ? o.to : o.from)} ${o.post ? '<span class="tag board">게시판 답</span>' : incoming(o) ? '<span class="tag">나에게 온 제안</span>' : ''}
        <span class="v2-deal"><small>줄 것</small>${pileHtml(give, coinsOut)}<span class="deal-x">${uiIcon('trade')}</span><small>받을 것</small>${pileHtml(get, coinsIn)}</span>
        <small>${o.round}라운드 · ${OFFER_STATUS[o.status] || o.status}${o.note ? ' · ' + esc(o.note) : ''}</small></div><div class="controls">${btn}</div></li>`;
    }).join('');
    return `${tabs}<ul class="rows v2-offers">${list || '<li class="row">아직 제안이 없어요.</li>'}</ul>`;
  }

  // ---------------------------------------------------------------- 우리 나라 · 목표 · 은행 · 기록 · 다른 나라 · 결과
  function mineWindow() {
    const s = S();
    const prod = RES.filter((r) => s.production[r]).map((r) => `<span class="v2-chip">${icon(r)}<b>+${s.production[r]}</b></span>`).join('');
    const disc = RES.filter((r) => s.discount[r]).map((r) => `<span class="v2-chip">${icon(r)}<b>-${s.discount[r]}</b></span>`).join('') || '<span class="v2-none">없음</span>';
    return [s.label, `<div class="stat"><span>라운드마다 만드는 것</span><b>${prod}</b></div>
      <div class="stat"><span>짓는 값 할인(시설)</span><b>${disc}</b></div>
      <div class="stat"><span>수입</span><b>라운드마다 금화 ${s.rule.income}</b></div>
      <h3>시설 ${s.cards.length}곳</h3><div class="v2-cards small">${s.cards.map((c) => cardHtml(c)).join('') || '<p class="win-note">아직 없어요.</p>'}</div>
      <h3>정책 ${s.policies.length}/${s.rule.policy_max}</h3><div class="v2-cards small">${s.policies.map((c) => cardHtml(c)).join('') || '<p class="win-note">아직 없어요.</p>'}</div>
      <h3>국제기구 타일</h3><div class="v2-tiles">${s.my_tiles.map((t) => `<div class="v2-tile done"><b>${esc(t.name)}</b><small>${esc(t.text)}</small></div>`).join('') || '<p class="win-note">아직 없어요.</p>'}</div>`];
  }
  function goalsWindow() {
    const s = S();
    const sc = s.score;
    const lifeRounds = s.life_ok.filter(Boolean).length;
    const foods = Object.entries(s.food_plan).map(([r, n]) => `<span class="v2-food-r${Number(r) === s.round ? ' now' : ''}${s.life_ok[r - 1] === false ? ' bad' : s.life_ok[r - 1] ? ' ok' : ''}"><small>${r}R</small><b>${n}</b></span>`).join('');
    return ['우리 나라 목표', `<p class="v2-tip">8라운드 뒤 목표 달성도 100점(A ≥ 90, B ≥ 80, C ≥ 60).</p>
      <div class="stat"><span>발전 · 시설·정책·타일 점수 ${s.points}/${s.rule.target_points}</span><b>${sc.dev}/50</b></div><div class="bar"><i style="width:${Math.min(100, s.points / s.rule.target_points * 100)}%"></i></div>
      <div class="stat"><span>국민 생활 · 식량 정산 성공 ${lifeRounds}/${s.rounds}라운드</span><b>${sc.life}/25</b></div>
      <div class="stat"><span>무역 · 거래한 나라 ${s.partners.length}/5 + 우리 자원이 다른 나라 시설·정책에 ${s.used_by_others}/10개</span><b>${sc.trade}/25</b></div>
      <div class="stat"><span>지금까지</span><b>${sc.total}점 · ${sc.grade}</b></div>
      <h3>식량 정산 (밀·바나나 아무거나)</h3><div class="v2-food-plan">${foods}</div>
      <h3>국제기구 타일</h3><div class="v2-tiles">${s.tile_progress.map((t) => `<div class="v2-tile${t.done ? ' done' : ''}"><b>${esc(t.name)}</b><small>${esc(t.text)}</small></div>`).join('')}</div>`];
  }
  function bankWindow() { // 은행 자원 사고팔기는 없앴다(E10, 사용자 2026-12-05: 자원은 나라끼리 무역만). 구호만 남김
    const s = S();
    const open = (exchange() || buying()) && s.is_student;
    const aidOn = open && foodHave() >= 2;
    const hub = s.policies.some((p) => p.key === 'aidhub');
    return ['구호', `<h3>구호 <small>지금까지 ${s.aid}번</small></h3>
      <p>식량 2개를 국제기구에 보내요.${hub ? ' 국제 협력 센터: 1번에 1점(3점까지).' : ' 국제 협력 센터 정책이 있으면 점수가 돼요.'}</p>
      <p><button class="btn" data-act="v2-aid" ${aidOn ? '' : 'disabled'}>${icon('wheat')} 식량 2개 보내기</button></p>
      <p class="win-note">자원은 은행에서 사고팔 수 없어요. 다른 나라와 무역해요.</p>`];
  }
  function logWindow() {
    const s = S();
    const tx = (t) => {
      const a = t.legs[0]?.seller, b = t.legs.find((l) => l.seller !== a)?.seller || t.legs[0]?.buyer;
      const side = (n) => t.legs.filter((l) => l.seller === n).map((l) => `${l.label} ${l.qty}`).join(', ') + (t.cash && t.cash.payer === n ? `${t.legs.some((l) => l.seller === n) ? ' + ' : ''}금화 ${t.cash.amount}` : '');
      return `${gname(a)}(${side(a) || '-'}) ↔ ${gname(b)}(${side(b) || '-'})`;
    };
    const ev = s.events.map((e) => e.type === 'buy' ? `${gname(e.who)}: ${e.kind === 'policy' ? '정책을 펼쳤어요' : '시설을 지었어요'}` : e.type === 'tile' ? `${e.who.map(gname).join('·')}: 국제기구 타일` : `${gname(e.who)}: 구호`);
    return ['이번 라운드 기록', `<h3>우리 나라 무역</h3><ul class="rows">${s.transactions_this_round.map((t) => `<li class="row">${esc(tx(t))}</li>`).join('') || '<li class="row">아직 없어요.</li>'}</ul>
      <h3>세계 소식</h3><ul class="rows">${ev.map((x) => `<li class="row">${esc(x)}</li>`).join('') || '<li class="row">아직 없어요.</li>'}</ul>
      <h3>세계의 무역</h3><ul class="rows">${s.world_trades.map((t) => `<li class="row">${esc(tx(t))}</li>`).join('') || '<li class="row">아직 없어요.</li>'}</ul>`];
  }
  function nationWindow() {
    const s = S();
    const key = ctx.nationKey();
    const o = s.others[key];
    if (!o) return [gname(key), '<p>정보가 없어요.</p>'];
    const p = s.profiles[key] || {};
    return [gname(key), `<p>${p.student ? '학생 나라' : 'AI 나라'}${p.evaluated === false ? ' · AI 전용' : ''} · 발전 점수 ${o.points} · 시설 ${o.cards}곳</p>
      <div class="stat"><span>라운드마다 만드는 것</span><b>${Object.entries(p.levels || {}).map(([r, q]) => `<span class="v2-chip">${icon(r)}<b>+${q}</b></span>`).join('')}</b></div>
      <div class="stat"><span>창고</span><b>${pileHtml(o.stock)}</b></div>
      <div class="stat"><span>금화</span><b>${o.coins}</b></div>
      <p style="margin-top:12px"><button class="btn" data-act="v2-swap-with" data-to="${key}" ${exchange() ? '' : 'disabled'}>${exchange() ? '이 나라와 무역하기' : '무역 단계에 할 수 있어요'}</button></p>`];
  }
  function resultWindow() {
    const s = S();
    const r = s.results?.[s.country];
    if (!r) return ['결과', '<p>결과를 계산하는 중이에요.</p>'];
    const PARTS = { dev: ['발전', 50], life: ['국민 생활', 25], trade: ['무역', 25] };
    return ['결과 · 우리 나라 목표 달성도', `<p><span class="big-score">${r.total}</span> 점 · <span class="tag" style="font-size:1.1rem">${esc(r.grade)} 등급</span></p>
      ${Object.entries(PARTS).map(([k, [t, m]]) => `<div class="stat"><span>${t}</span><b>${r.parts[k]}/${m}점</b></div>`).join('')}
      <p class="v2-tip">시설 ${r.cards}곳 · 정책 ${r.policies}개 · 타일 ${r.tiles}개 · 무역한 나라 ${r.partners}곳</p>
      <h3>다른 나라</h3><ul class="rows">${Object.entries(s.results).filter(([n]) => n !== s.country).map(([n, x]) => `<li class="row">${countryFlag(n)} <div class="name"><b>${esc(x.label)}</b><small>${x.student ? '학생' : 'AI'}</small></div><div class="price">${x.total}점 · ${x.grade}</div></li>`).join('')}</ul>`];
  }
  function introBody() {
    const s = S();
    const prod = RES.filter((r) => s.production[r]);
    const need = RES.filter((r) => !s.production[r]);
    return `<p class="intro-lead">이제 여러분이 ${esc(s.label)}를 이끌어요. 자원을 다른 나라와 바꿔 시설을 짓고 정책을 펼쳐 나라를 키워요.</p>
      <div class="intro-grid">
        <div class="intro-box main"><small>대표 자원</small><b>${icon(s.main)} ${esc(label(s.main))}</b></div>
        <div class="intro-box"><small>라운드마다 만드는 것</small><b>${prod.map((r) => `${icon(r)} ${esc(label(r))} ${s.production[r]}`).join('<br>')}</b></div>
        <div class="intro-box need"><small>무역으로 구할 것</small><b>${need.map((r) => `${icon(r)} ${esc(label(r))}`).join('<br>')}</b></div>
        <div class="intro-box"><small>한 라운드</small><b>① 무역 → ② 개발 → ③ 정산</b><p>지을 카드를 목표로 정하고, 모자란 자원을 바꿔요. 끝에 식량을 먹어요</p></div>
      </div>`;
  }

  // ---------------------------------------------------------------- 알림
  function toasts() {
    const s = S();
    const out = [];
    // 무역 제안은 알림 창을 띄우지 않는다: 메뉴 '무역'의 숫자와 무역 창 '받은 제안' 탭에서 본다.
    const sh = foodShort();
    if (sh && exchange()) out.push({ sig: `v2food:${s.round}:${sh}`, kind: 'warn', icon: 'warn', title: `식량이 ${sh}개 모자라요`, text: '라운드 끝에 국민이 먹어요. 다른 나라와 무역해요.', actions: [['무역', 'swap']] });
    if (s.stock_total > s.rule.cap && buying()) out.push({ sig: `v2cap:${s.round}:${s.stock_total}`, kind: 'warn', icon: 'warn', title: '창고가 넘쳐요', text: `${s.rule.cap}개를 넘는 것은 정산 때 1금화에 팔려요.` });
    return out;
  }

  // ---------------------------------------------------------------- 행동
  function clearSwap() { for (const k of Object.keys(ctx.drafts)) if (/^sw-(give|get)-|^sw-coins$/.test(k)) delete ctx.drafts[k]; }
  // 고른 카드에 모자란 자원을 '받을 것'에 채우고, 그 자원이 가장 많은 나라를 고른다
  function seek(id) {
    const s = S(), c = cardById(id); if (!c) return true;
    clearSwap();
    if (exchange()) ctx.drafts['v2-cart'] = id;
    const miss = Object.entries(c.missing || {}).filter(([, q]) => q);
    for (const [r, q] of miss) ctx.drafts['sw-get-' + r] = String(q);
    const best = s.countries.filter((n) => n !== s.country).sort((x, y) => miss.reduce((t, [r]) => t + s.others[y].stock[r] - s.others[x].stock[r], 0))[0];
    if (best) ctx.drafts['sw-to'] = best;
    ctx.drafts['sw-tab'] = 'make';
    reply = null; ctx.openWin('swap'); return true;
  }
  // 선장 조언 버튼: 'swap' | 'swap:got' | 'seek:카드'
  function advise(a) {
    if (a.startsWith('seek:')) return seek(a.slice(5));
    if (a.startsWith('board:')) {   // 선장 '목표로 정하고 게시판': 목표 카드를 정하고 게시판(필요한 것은 목표 카드를 따라감)
      if (exchange() && cardById(a.slice(6))) { ctx.drafts['v2-cart'] = a.slice(6); delete ctx.drafts['bd-edit']; }
      delete ctx.drafts['sw-tab']; delete ctx.drafts['sw-to']; reply = null; ctx.openWin('swap'); return true;
    }
    if (a === 'swap:got') ctx.drafts['sw-tab'] = 'got'; else delete ctx.drafts['sw-tab'];   // 'swap'은 게시판부터
    if (a === 'swap:got') delete ctx.drafts['sw-to'];
    reply = null; ctx.openWin('swap'); return true;
  }

  async function act(el) {
    const a = el.dataset.act;
    const me = ctx.me();
    const s = S();
    if (a === 'v2-who') { const r = el.dataset.r; if (whoRes === r) closeWho(); else { closeWho(); whoRes = r; drawWho(); } return true; }
    if (a === 'v2-who-go') {
      closeWho(); clearSwap();
      ctx.drafts['sw-to'] = el.dataset.to; ctx.drafts['sw-get-' + el.dataset.r] = '1'; ctx.drafts['sw-tab'] = 'make';
      reply = null; ctx.openWin('swap'); return true;
    }
    if (a === 'v2-pick') { cardPick = cardPick === el.dataset.card ? null : el.dataset.card; ctx.draw(); return true; }
    if (a === 'v2-to') { if (ctx.drafts['sw-to'] !== el.dataset.to) { clearSwap(); fillFromCart(el.dataset.to); } ctx.drafts['sw-to'] = el.dataset.to; reply = null; ctx.draw(); return true; }
    if (a === 'v2-cart') { ctx.drafts['v2-cart'] = el.dataset.card; cardPick = null; ctx.draw(); return true; }
    if (a === 'v2-uncart') { delete ctx.drafts['v2-cart']; ctx.draw(); return true; }
    if (a === 'v2-back') { delete ctx.drafts['sw-to']; reply = null; ctx.draw(); return true; }
    if (a === 'v2-dir') { ctx.drafts['sw-dir'] = el.dataset.dir; ctx.draw(); return true; }
    if (a === 'v2-tab') { ctx.drafts['sw-tab'] = el.dataset.tab; ctx.draw(); return true; }
    if (a === 'v2-post') {
      const { need, give, coins, cap } = boardDraft();
      const r = await me.post(need, give, coins, cap);
      if (r.ok && r.answers) ctx.drafts['sw-tab'] = 'got';
      ctx.result(r); return true;
    }
    if (a === 'v2-peer') { fillFromPeer(el.dataset.to); reply = null; ctx.draw(); return true; }
    if (a === 'v2-unpost') { ctx.result(await me.unpost()); return true; }
    if (a === 'v2-clear') { clearSwap(); reply = null; ctx.draw(); return true; }
    if (a === 'v2-swap-with') { ctx.drafts['sw-tab'] = 'make'; ctx.drafts['sw-to'] = el.dataset.to; reply = null; ctx.openWin('swap'); return true; }
    if (a === 'v2-seek') return seek(el.dataset.card);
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
    else if (a === 'v2-buy') { const c = cardById(el.dataset.card); r = await me.buyCard(el.dataset.card); if (r.ok) { cardPick = null; if (c) setTimeout(() => buildFx(c, el), 60); } }
    else if (a === 'v2-aid') r = await me.aid();
    else return false;
    if (r) ctx.result(r);
    return true;
  }

  // ---------------------------------------------------------------- 단계 알림판·라운드 결과(사용자 2026-12-08 '라운드가 진행된다는 느낌이 없다')
  // 단계가 바뀌면 화면 전체에 '1라운드 · 무역' 알림판(저절로 닫힘), 새 라운드 앞에는 지난 라운드 나라별 현황 카드(눌러서 닫음).
  // #fun 층을 쓴다(v2에서는 fun-ui가 쓰지 않음). 선장은 .fun-card가 떠 있는 동안 기다린다. 같은 탭에서 본 것은 다시 띄우지 않는다.
  const STAGE = {
    exchange: { name: '무역', icon: 'trade', text: '다른 나라와 자원을 바꿔요. 목표 카드에 모자란 자원을 모아요.' },
    buy: { name: '개발', icon: 'invest', text: '시설 1곳을 짓거나 정책 1개를 펼쳐요.' },
  };
  let stageKey = null, stageQueue = [], stageTimer = null, stageRoot = null;
  const ss = { get: (k) => { try { return sessionStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch (e) { /* 저장 안 됨 */ } } };
  function stageNext() {
    clearTimeout(stageTimer);
    if (stageRoot.querySelector('.v2-recap')) runOthersFx();   // 라운드 결과 카드를 닫으면 다른 나라 건설 연출
    const html = stageQueue.shift();
    if (!html) { stageRoot.innerHTML = ''; stageRoot.hidden = true; return; }
    stageRoot.hidden = false;
    stageRoot.innerHTML = html;
    if (stageRoot.querySelector('.v2-banner')) stageTimer = setTimeout(stageNext, 2600);   // 알림판은 저절로, 결과 카드는 눌러서 닫는다
  }
  function bannerHtml(s) {
    const st = STAGE[s.phase];
    const step = (k, i, t) => `<li class="${k === s.phase ? 'on' : (k === 'exchange' && s.phase === 'buy') ? 'done' : ''}">${i} ${t}</li>`;
    return `<div class="fun-backdrop" data-v2s="next"></div><div class="fun-card v2-banner ${s.phase}" role="dialog" aria-label="${s.round}라운드 ${st.name}" data-v2s="next">
      <small class="v2-banner-round">${s.round}라운드 <i>/ ${s.rounds}</i></small>
      <h2><span class="v2-banner-ico">${uiIcon(st.icon)}</span>${st.name}</h2>
      <p>${st.text}</p>
      <ol class="v2-banner-steps">${step('exchange', '①', '무역')}${step('buy', '②', '개발')}<li>③ 정산 · 식량 ${s.food_need}개</li></ol></div>`;
  }
  function recapHtml(s) {
    const r = s.recap, me = s.country;
    const rows = r.nations.slice().sort((a, b) => (b.country === me) - (a.country === me));
    const did = (x) => [...x.built.map((b) => `<span class="v2-rc-did ${b.kind}">${b.kind === 'policy' ? '정책' : '시설'} ${esc(b.name)}</span>`),
      ...x.tiles.map((t) => `<span class="v2-rc-did tile">타일 ${esc(t)}</span>`)].join('') || '<span class="v2-none">없음</span>';
    const end = s.phase === 'finished';
    return `<div class="fun-backdrop"></div><div class="fun-card v2-recap" role="dialog" aria-label="${r.round}라운드 결과">
      <header class="fun-head"><span class="fun-emblem">${uiIcon('result')}</span><h2>${r.round}라운드 결과</h2></header>
      <ul class="v2-rc">${rows.map((x) => `<li class="${x.country === me ? 'me' : ''}${x.evaluated ? '' : ' aionly'}">
        <span class="v2-rc-name">${countryFlag(x.country)}<b>${esc(x.label)}</b><small>${x.country === me ? '우리 나라' : x.student ? '학생' : x.evaluated ? 'AI' : 'AI 전용'}</small></span>
        <span class="v2-rc-pts" title="발전 점수"><b>${x.points}</b><small>점</small>${x.gain ? `<em>+${x.gain}</em>` : ''}</span>
        <span class="v2-rc-what">${did(x)}</span>
        <span class="v2-rc-food ${x.life ? 'ok' : 'bad'}" title="식량 정산">${icon('wheat')}${x.life ? '배부름' : '배고픔'}</span>
        <span class="v2-rc-trade" title="이번 라운드 무역한 나라">${uiIcon('trade')}${x.partners}</span></li>`).join('')}</ul>
      <p class="v2-rc-go"><button class="btn" data-v2s="next">${end ? '최종 결과 보기' : `${s.round}라운드 시작 →`}</button></p></div>`;
  }
  function stage(root, blocked) {
    const s = S();
    if (!root || !s || blocked) return;
    if (!stageRoot) { stageRoot = root; root.addEventListener('click', (e) => { if (e.target.closest('[data-v2s]')) { e.preventDefault(); e.stopPropagation(); stageNext(); } }); }
    const key = s.phase === 'finished' ? 'end' : `${s.round}:${s.phase}`;
    if (key === stageKey) return;
    stageKey = key;
    const sk = `trade-v2stage:${ctx.drafts['join-room'] || 'local'}:${s.country}`;
    if (ss.get(sk) === key) return;            // 새로고침: 이미 본 단계
    ss.set(sk, key);
    stageQueue = [];
    if (s.recap && ((s.phase === 'exchange' && s.round > 1) || s.phase === 'finished')) { queueOthersFx(); stageQueue.push(recapHtml(s)); }
    if (STAGE[s.phase]) stageQueue.push(bannerHtml(s));
    stageNext();
  }

  // ---------------------------------------------------------------- 건설·정책 연출(사용자 2026-12-09 '나라가 발전하는 모습이 보이면 좋겠다', 화면만)
  // 우리가 지으면: 창을 닫고 카드가 튀어 올랐다가 지도 가운데로 날아가 사라지고, 카메라가 우리 나라로 다가가 새 건물이 땅에서 솟는다
  // (정책은 수도에 금빛 기둥). 연출이 끝나면 원래 보던 곳으로 돌아간다. 다른 나라가 지은 것은 라운드 결과 카드를 닫은 뒤 지도에서 작게.
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let fxLayer = null;
  function buildFx(c, fromEl) {
    const s = S(), w = ctx.world?.();
    const from = (fromEl?.closest('.v2-pick')?.querySelector('.v2-card') || document.querySelector(`#window .v2-card[data-card="${c.id}"]`))?.getBoundingClientRect();
    ctx.closeWin?.();
    const view = w?.getState ? w.getState() : null;
    // 국토 전체 → 건설 자리로 확대(1.5초씩) → 기초·비계·크레인과 함께 한 층씩 올라감(2.6초) → 원래 보던 곳으로
    const pol = c.kind === 'policy', dur = calm() ? 3600 : pol ? 6400 : 7400;
    if (w?.celebrate) w.celebrate(s.country, { kind: c.kind, good: c.prod, site: true, fly: !calm(), zoomIn: true, dist: pol ? 3.2 : 2.1, delay: calm() ? 0 : 3.05 });
    if (view && !calm()) setTimeout(() => ctx.world?.()?.flyTo(view.x, view.z, view.dist, 1.4), dur - 200);
    if (!fxLayer) { fxLayer = document.createElement('div'); fxLayer.className = 'v2-fx'; document.body.appendChild(fxLayer); }
    const verb = c.kind === 'policy' ? '펼쳤어요' : '지었어요';
    const r = from && from.width ? from : { left: innerWidth / 2 - 70, top: innerHeight / 2 - 98, width: 140, height: 196 };
    fxLayer.innerHTML = `<div class="v2-fx-card ${c.kind}" style="left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;
      --dx:${innerWidth / 2 - (r.left + r.width / 2)}px;--dy:${innerHeight * 0.52 - (r.top + r.height / 2)}px">${cardFace(c, { label })}<b class="v2-fx-stamp">${c.kind === 'policy' ? '정책!' : '건설!'}</b></div>
      <div class="v2-fx-label ${c.kind}">${uiIcon(c.kind === 'policy' ? 'goals' : 'invest')}<span><b>${esc(c.name)}</b> ${verb}!<small>${c.kind === 'industry' ? `${esc(label(c.prod))} 생산 라운드마다 +1 · ` : ''}발전 +${c.points}점</small></span></div>`;
    fxLayer.classList.remove('go'); void fxLayer.offsetWidth; fxLayer.classList.add('go');
    if (calm()) fxLayer.classList.add('calm');
    fxLayer.style.setProperty('--fx-dur', `${dur / 1000}s`);
    clearTimeout(buildFx.t); buildFx.t = setTimeout(() => { fxLayer.innerHTML = ''; fxLayer.classList.remove('go', 'calm'); }, dur);
  }
  // 라운드가 끝나 나라들이 지은 것(라운드 결과 recap): 우리 나라는 이미 연출했으니 빼고, 결과 카드를 닫으면 지도에서 차례로
  let fxRound = null, fxPending = [];
  function queueOthersFx() {
    const s = S();
    if (!s.recap || fxRound === s.recap.round) return;
    fxRound = s.recap.round;
    fxPending = s.recap.nations.filter((x) => x.country !== s.country).flatMap((x) => x.built.map((b) => ({ who: x.country, kind: b.kind })));
  }
  function runOthersFx() {
    const w = ctx.world?.(); if (!w?.celebrate) { fxPending = []; return; }
    fxPending.forEach((f, i) => w.celebrate(f.who, { kind: f.kind, delay: 0.2 + i * 0.25 }));
    fxPending = [];
  }

  // 더보기(사용자 2026-12-10): 자주 안 쓰는 창을 한곳에
  function moreWindow() {
    const b = (k, ico, t) => `<button class="v2-more-btn" data-act="win" data-win="${k}"><span class="ico">${uiIcon(ico)}</span>${t}</button>`;
    const snd = ctx.soundOn ? ctx.soundOn() : true;
    return ['더보기', `<div class="v2-more">${b('mine', 'invest', '우리 나라')}${b('bank', 'coin', '구호')}${b('log', 'log', '기록')}
      <button class="v2-more-btn" data-act="sound" aria-pressed="${snd}"><span class="ico">${uiIcon(snd ? 'sound' : 'mute')}</span>소리 ${snd ? '끄기' : '켜기'}</button></div>`];
  }

  function onPhase(phase) {
    reply = null; cardPick = null;
    if (phase === 'buy' && cart()) cardPick = cart().id;   // 개발 단계: 목표 카드를 골라 둔다
    return phase === 'finished' ? 'result' : 'cards';
  }

  return {
    top, menuItems, toasts, act, onPhase, introBody, syncSwap, advise, stage,
    windows: { more: moreWindow, cards: cardsWindow, swap: swapWindow, mine: mineWindow, goals: goalsWindow, bank: bankWindow, log: logWindow, nation: nationWindow, result: resultWindow, intro: () => [`${S().label}에 온 걸 환영해요`, introBody()] },
    foodShort: () => (foodShort() ? [{ good: S().stock.wheat <= S().stock.banana ? 'wheat' : 'banana', label: '식량', short: foodShort() }] : []),
  };
}

function resColor(r) {
  return { banana: '#e9c46a', wheat: '#d9a441', fuel: '#5c5c66', ore: '#8d99ae', machine: '#4f7cac', electronics: '#7a5ea8' }[r] || '#888';
}

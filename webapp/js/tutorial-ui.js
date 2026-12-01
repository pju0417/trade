// 연습 항해(튜토리얼, 사용자 2026-12-02): play.html?tutorial=1로 3라운드만 하며 기능을 한 번씩 해 본다.
// 라운드마다 미션 2~3개를 오른쪽에 체크리스트로 보여 주고(누르면 그 창), 4라운드가 되면 끝 화면을 띄운다.
// 상태를 읽기만 한다. 점수·규칙과 상관없고, S.room.tutorial이 아니면 아무것도 그리지 않는다.
//   const t = createTutorial({ root, end, storageKey, onAction });  t.update(state, openWindow)
import { esc } from './dom.js';
import { uiIcon } from './good-icons.js';

export const TUTORIAL_ROUNDS = 3;
const legs = (S) => (S.transactions_this_round || []).flatMap((t) => t.legs || []);
const levelSum = (S) => Object.values(S.levels || {}).reduce((a, x) => a + x, 0);

// done(S, ctx): ctx = {base: 처음 산업 레벨 합, seen: 열어 본 창 Set, bank: 3라운드 투자 단계에 경영 창을 열었는지}
const MISSIONS = {
  1: [
    { id: 'sell', phase: '판매 등록', text: '남는 물건을 시장에 내놓기', go: 'market:sell',
      done: (S) => (S.my_orders || []).length > 0 || legs(S).some((l) => l.seller === S.country) },
    { id: 'buy', phase: '거래', text: '시장에서 다른 나라 물건 1번 사기', hint: '3라운드 정산에 쓸 연료를 미리 사 둬도 좋아요', go: 'market:buy',
      done: (S) => legs(S).some((l) => l.buyer === S.country) },
    { id: 'invest', phase: '투자', text: '산업을 키우거나 정책 카드 장착하기', go: 'invest',
      done: (S, c) => levelSum(S) > c.base || (S.policy?.slots || []).some((x) => x.card) },
  ],
  2: [
    { id: 'contract', phase: '판매 등록', text: '계약 창에서 납품 계약 1장 받기', go: 'deals',
      done: (S) => (S.contracts || []).some((k) => ['active', 'done', 'failed'].includes(k.status)) },
    { id: 'offer', phase: '거래', text: '협상 테이블에서 제안서 1번 내밀기', hint: '사기·팔기·물물교환 중 하나를 골라 값을 정해요', go: 'trade',
      done: (S) => (S.offers || []).some((o) => o.from === S.country) },
  ],
  3: [
    { id: 'globe', phase: '언제든', text: '오른쪽 위 지구를 눌러 오염 보기', go: 'globe', done: (S, c) => c.seen.has('globe') },
    { id: 'aid', phase: '언제든', text: '구호 단체에 돈이나 식량 보내기', go: 'globe', done: (S) => (S.aid?.mine || []).length > 0 },
    { id: 'bank', phase: '투자', text: '경영 창에서 은행 대출 조건 읽어 보기', go: 'invest', done: (S, c) => c.bank },
  ],
};
const LEARNED = ['시장에서 팔고 사기', '정산(라운드 끝에 쓰는 물건)', '나라 경영(산업·정책 카드)', '협상(직접 거래)', '납품 계약', '지구촌(오염·구호)', '은행 대출'];

export function createTutorial({ root, end, storageKey, onAction }) {
  const store = {
    get: () => { try { return JSON.parse(localStorage.getItem(storageKey) || 'null'); } catch (e) { return null; } },
    set: (v) => { try { localStorage.setItem(storageKey, JSON.stringify(v)); } catch (e) { /* private mode */ } },
  };
  const saved = store.get() || {};
  const done = new Set(saved.done || []);
  const ctx = { base: saved.base ?? null, seen: new Set(), bank: !!saved.bank };
  let S = null, folded = false;
  const click = (e) => {
    const b = e.target.closest('[data-tut]'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    if (b.dataset.tut === 'go') onAction(b.dataset.do);
    else if (b.dataset.tut === 'fold') { folded = !folded; draw(); }
  };
  root.addEventListener('click', click);
  function save() { store.set({ done: [...done], base: ctx.base, bank: ctx.bank }); }
  function draw() {
    const on = !!S?.room?.tutorial && S.is_student;
    const over = on && (S.phase === 'finished' || S.round > TUTORIAL_ROUNDS);
    root.hidden = !on || over;
    end.hidden = !over;
    if (over && !end.dataset.built) {
      end.dataset.built = '1';
      const all = Object.values(MISSIONS).flat(), n = all.filter((m) => done.has(m.id)).length;
      end.innerHTML = `<div class="tut-card"><span class="tut-medal">${uiIcon('badge')}</span>
        <small>연습 항해 · ${TUTORIAL_ROUNDS}라운드</small><h1>연습 항해 끝!</h1>
        <p>미션 <b>${n}/${all.length}</b>개를 해냈어요. 이제 진짜 게임에서 9라운드 동안 나라를 이끌어요.</p>
        <h3>연습 항해에서 열어 본 기능</h3><ul class="tut-learned">${LEARNED.map((t) => `<li>${uiIcon('check')} ${esc(t)}</li>`).join('')}</ul>
        <ul class="tut-missed">${all.filter((m) => !done.has(m.id)).map((m) => `<li>아직 못 해 본 것: ${esc(m.text)}</li>`).join('')}</ul>
        <div class="tut-go"><a class="btn" href="index.html" target="_top">처음 화면으로</a>
          <a class="btn ghost" href="play.html?local=1&tutorial=1" target="_top">한 번 더 연습</a>
          <a class="btn ghost" href="play.html?local=1" target="_top">AI와 9라운드 해 보기</a></div></div>`;
    }
    if (root.hidden) { root.innerHTML = ''; return; }
    const list = MISSIONS[S.round] || [];
    const n = list.filter((m) => done.has(m.id)).length;
    root.innerHTML = `<div class="tut-panel ${folded ? 'folded' : ''}">
      <button class="tut-head" data-tut="fold" aria-expanded="${!folded}"><span>${uiIcon('compass')}</span><b>연습 항해 ${S.round}/${TUTORIAL_ROUNDS}라운드</b><em>${n}/${list.length}</em></button>
      ${folded ? '' : `<ul class="tut-list">${list.map((m) => `<li class="${done.has(m.id) ? 'done' : ''}" title="${esc(m.text + (m.hint ? ' · ' + m.hint : ''))}"><span class="tut-check">${done.has(m.id) ? uiIcon('check') : ''}</span>
        <div><small>${esc(m.phase)}</small><b>${esc(m.text)}</b></div>
        ${done.has(m.id) ? '' : `<button class="btn ghost" data-tut="go" data-do="${esc(m.go)}">열기</button>`}</li>`).join('')}</ul>
      ${n === list.length ? '<p class="tut-foot">이번 라운드 미션 완료! 준비 완료를 눌러 넘어가요.</p>' : ''}`}</div>`;
  }
  return {
    update(state, openWin) {
      S = state;
      if (!S?.room?.tutorial) { root.hidden = true; end.hidden = true; return; }
      if (ctx.base === null && S.round === 1 && S.phase !== 'invest') { ctx.base = levelSum(S); save(); }
      if (openWin) ctx.seen.add(openWin);
      if (openWin === 'invest' && S.round === 3 && S.phase === 'invest') ctx.bank = true;
      let changed = false;
      for (const m of MISSIONS[S.round] || []) if (!done.has(m.id) && m.done(S, { ...ctx, base: ctx.base ?? levelSum(S) })) { done.add(m.id); changed = true; }
      if (changed) save();
      draw();
    },
  };
}

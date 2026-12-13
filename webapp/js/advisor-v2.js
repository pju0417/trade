// v2 규칙(자원 무역 + 시설·정책 카드)용 마루 선장 조언과 첫 안내.
// advisor-ui.js가 S.rules === 'v2'일 때 부른다. 상태를 읽기만 하고, 버튼은 창을 여는 것까지만 한다.
// 조언 꼴은 v1과 같다: {id, type: 'rule' | 'strategy', mood, text(html), action?: [버튼 글, onAction 값]}
// 규칙 경고 = 식량 정산·창고 한도·받은 제안·짓기 기회, 전략 = 무엇을 지을지·누구와 바꿀지(단계에 따라 줄임).
import { esc } from './dom.js';
import { goodIcon } from './good-icons.js';

const FOOD = ['wheat', 'banana'];
const icon = (g) => `<span class="g-${g}">${goodIcon(g)}</span>`;
function j(word, withB, withoutB) {
  const w = String(word), c = w.charCodeAt(w.length - 1);
  const has = c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 !== 0 : false;
  return w + (has ? withB : withoutB);
}
const jo = (w, a, b) => j(w, a, b).slice(String(w).length);   // 조사만
const sum = (o) => Object.values(o || {}).reduce((a, q) => a + q, 0);
const foodHave = (S) => FOOD.reduce((a, r) => a + (S.stock[r] || 0), 0);
const foodMade = (S) => FOOD.reduce((a, r) => a + (S.production[r] || 0), 0);
function cards(S) {
  const tbl = [1, 2, 3].flatMap((t) => S.table[String(t)] || []);
  const pol = S.policies.length < S.rule.policy_max ? S.policy_table.filter((c) => !S.policies.some((p) => p.key === c.key)) : [];
  return [...S.reserved, ...tbl, ...pol];
}
// 가장 가까운 카드: 모자란 자원이 적고, 점수가 높은 것. 대표 자원을 만드는 시설을 조금 앞세운다.
function nearest(S) {
  return cards(S).filter((c) => !c.can_buy && sum(c.missing) > 0 && !c.coins_short)
    .map((c) => ({ c, gap: sum(c.missing) - (c.prod === S.main ? 0.5 : 0) - c.points * 0.1 }))
    .sort((a, b) => a.gap - b.gap)[0]?.c;
}
// 모자란 자원을 가장 많이 가진 다른 나라
function holder(S, res) {
  return S.countries.filter((n) => n !== S.country).sort((a, b) => res.reduce((t, r) => t + S.others[b].stock[r] - S.others[a].stock[r], 0))[0];
}

export function adviceFor2(S, stage = 'coach') {
  const tips = [];
  const coach = stage === 'coach';
  const R = (id, mood, text, action) => tips.push({ id, type: 'rule', mood, text, action });
  const T = (id, mood, text, action) => tips.push({ id, type: 'strategy', mood, text, action });
  const L = (r) => esc(S.goods[r] || r);
  if (S.phase === 'finished') {
    const r = Object.values(S.results || {}).find((x) => x.label === S.label);
    if (r) R('end', r.total >= 80 ? 'happy' : '', r.total >= 80 ? `훌륭해요! <b>${r.grade}등급</b>이에요.` : `<b>${r.grade}등급</b>이에요. 점수표에서 낮은 부분을 찾아봐요.`, ['결과 보기', 'result']);
    return tips;
  }
  if (!S.is_student) return [{ id: 'ai', type: 'rule', mood: '', text: '지금은 AI가 우리 나라를 맡고 있어요.' }];
  const short = Math.max(0, S.food_need - foodHave(S));
  const over = S.stock_total - S.rule.cap;
  const buyable = cards(S).filter((c) => c.can_buy);
  const best = buyable.sort((a, b) => b.points - a.points || (b.prod === S.main) - (a.prod === S.main))[0];
  const near = nearest(S);

  // 처음 나온 기능 소개(한 번만, advisor-ui가 'new-'를 저절로 한 번 연다)
  const incoming = S.offers.filter((o) => o.status === 'pending' && o.to === S.country);
  if (S.phase === 'exchange' && incoming.length) R('new-offer', 'happy', '<b>받은 제안</b>이 왔어! 이득이면 <b>수락</b>해.', ['받은 제안 보기', 'swap:got']);
  if (S.phase === 'buy') R('new-buy', 'happy', '<b>② 개발</b> 단계야. 모은 자원으로 카드 <b>한 장</b>을 지어.', ['시설·정책 보기', 'cards']);
  if (S.phase === 'exchange' && Object.values(S.trust || {}).some((k) => k > 0)) R('new-trust', 'happy', '<b>하트</b>가 생겼어! 하트가 쌓인 나라는 조금 손해여도 받아 줘.', ['게시판 열기', 'swap']);
  if (S.phase === 'exchange' && (S.board || []).length) R('new-peer', 'happy', '게시판에 <b>다른 학생의 글</b>이 올라왔어. 도와줄 수 있는지 봐!', ['게시판 보기', 'swap']);
  if (S.phase === 'exchange') {
    if (short) R('food', 'warn', `${icon('wheat')} 식량이 <b>${short}개</b> 모자라요. 라운드 끝에 먹으니 무역으로 구해요.`, ['무역 열기', 'swap']);
    const inc = S.offers.filter((o) => o.status === 'pending' && o.to === S.country);
    if (inc.length) R('offer', '', `무역 제안이 <b>${inc.length}개</b> 왔어요. 이득인지 보고 답해요.`, ['받은 제안 보기', 'swap:got']);
    if (over > 0) R('cap', 'warn', `창고가 넘쳐요(<b>${S.stock_total}/${S.rule.cap}</b>). 넘친 것은 1금화에 팔리니 남는 자원을 바꿔요.`, ['무역 열기', 'swap']);
    if (best) T('can-' + best.id, 'happy', coach
      ? `지금 자원으로 <b>${esc(best.name)}</b>${jo(best.name, '을', '를')} 지을 수 있어요. ② 개발 단계에 지어요.`
      : '지금 지을 수 있는 카드가 있어요. 무엇을 지을까요?', ['시설·정책 보기', 'cards']);
    if (near) {
      const miss = Object.entries(near.missing).filter(([, q]) => q);
      const who = holder(S, miss.map(([r]) => r));
      T('near-' + near.id, '', coach
        ? `<b>${esc(near.name)}</b>까지 ${miss.map(([r, q]) => `${icon(r)} ${L(r)} <b>${q}개</b>`).join(', ')}만 더 있으면 돼요. <b>게시판</b>에 올리면 다른 나라가 제안해요.`
        : `<b>${esc(near.name)}</b>에 무엇이 모자랄까요? 누가 가지고 있을까요?`,
      coach ? ['목표로 정하고 게시판', 'board:' + near.id] : ['시설·정책 보기', 'cards']);
    }
    // 게시판(2026-12-13): 답이 없었으면 고치는 법, 다른 학생 글에 줄 수 있으면 알려 줌, 신뢰도 하트
    if (S.post) {
      const ans = S.offers.filter((o) => o.post === S.post.id);
      if (!ans.length) T('post-none', '', coach ? '게시판에 답이 없었어요. <b>줄 수 있는 것</b>을 늘리거나 <b>가치</b>를 올려 다시 올려 봐요.' : '게시판에 답이 없었어요. 무엇을 바꿔 볼까요?', ['게시판 열기', 'swap']);
    }
    const peer = (S.board || []).find((p) => Object.entries(p.need).some(([r]) => (S.stock[r] || 0) > 0));
    if (peer) {
      const r = Object.keys(peer.need).find((x) => (S.stock[x] || 0) > 0);
      T('peer-' + peer.country, '', coach ? `<b>${esc(S.names[peer.country])}</b>${jo(S.names[peer.country], '이', '가')} 게시판에서 ${icon(r)} ${L(r)}${jo(L(r), '을', '를')} 찾아요. 우리가 줄 수 있어요.`
        : `게시판에 다른 학생의 글이 있어요. 도와줄 수 있을까요?`, ['게시판 보기', 'swap']);
    }
    if (coach && !tips.length) T('ok-ex', 'happy', '무역할 것이 없으면 <b>준비 완료</b>를 눌러요.');
  }
  if (S.phase === 'buy') {
    if (!S.bought_this_round && buyable.length) R('build', 'happy', `지을 수 있는 카드가 <b>${buyable.length}장</b> 있어요. 라운드에 한 장만 지어요.`, ['시설·정책 보기', 'cards']);
    if (short) R('food-late', 'warn', `식량이 <b>${short}개</b> 모자라 생활 점수가 떨어져요. 다음에는 무역 때 먼저 구해요.`);
    const nextNeed = S.food_plan[S.round + 1];
    if (nextNeed && foodMade(S) < nextNeed && !short) R('food-next', 'warn', `다음 라운드 식량은 <b>${nextNeed}개</b>인데 우리는 <b>${foodMade(S)}개</b>만 만들어요. 무역할 자원을 남겨 둬요.`);
    if (coach && !S.bought_this_round && !buyable.length) T('none', '', '지금은 지을 것이 없어요. <b>준비 완료</b>를 누르고 다음 무역을 준비해요.');   // 학생 화면에 찜하기는 없다(2026-12-10)
    if (coach && S.bought_this_round) T('built', 'happy', '잘했어요! <b>준비 완료</b>를 눌러요.');
  }
  if (coach && !S.policies.length && S.round >= 3 && S.phase === 'exchange') T('policy', '', '정책 카드도 점수가 되고 좋은 효과가 있어요.', ['시설·정책 보기', 'cards']);
  if (coach && !tips.length) T('idle-' + S.phase, '', '할 일을 다 했으면 <b>준비 완료</b>!');
  return tips;
}

// 첫 안내는 꼭 필요한 다섯 가지만(사용자 2026-12-13 '선장 설명이 귀찮다'). 나머지는 처음 나올 때 'new-' 소개로 한 번.
export function tour2(S, NAME) {
  return [
    { show: '', text: `안녕! 나는 <b>${NAME}</b>이야. ${esc(j(S.label, '을', '를'))} 함께 키워 보자!` },
    { show: '', target: '#hud-top .hud-stock', text: '위쪽은 <b>창고</b>야. 라운드 끝에 국민이 <b>식량</b>을 먹어.' },
    { show: 'cards', target: '#window', text: '자원으로 <b>시설</b>을 짓거나 <b>정책</b>을 펼치면 점수가 올라. 지을 카드를 <b>목표</b>로 정해 둬!' },
    { show: 'swap', target: '#window .v2-tray.need', text: '모자란 자원은 <b>게시판</b>에 올려. 다른 나라가 제안을 보내 줘.' },
    { show: '', target: '#hud-turn', text: '할 일을 마치면 <b>준비 완료</b>! 헷갈리면 나를 눌러.' },
  ];
}

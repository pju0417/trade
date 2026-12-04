// 학생 화면 기능을 라운드마다 하나씩 연다(사용자 2026-12-02). 화면만 늦게 보여 주고 규칙·점수는 처음부터 같다.
// 1라운드: 시장·목표·기록 → 1라운드 투자 단계: 경영 → 2라운드: 협상·계약 → 3라운드: 지구촌 → 3라운드 투자 단계: 은행.
// 협상만 하는 수업(market_open === false, 2026-12-04)은 시장에서 사고팔 수 없으니 협상을 1라운드 거래 단계에 연다(`nego`).
// 교사가 '처음부터 모두 보이기'(settings.unlock = 'all')를 고르면 모두 열린 채로 시작한다.
const ORDER = ['listing', 'trading', 'invest'];

export const FEATURES = [
  { key: 'invest', win: 'invest', round: 1, phase: 'invest', title: '나라 경영',
    text: '번 돈으로 <b>산업을 키우거나</b> <b>정책 카드</b>를 장착해요.' },
  { key: 'trade', win: 'trade', round: 2, phase: 'listing', nego: { round: 1, phase: 'trading' }, title: '협상',
    text: '다른 나라와 <b>직접 값을 정해</b> 사고팔아요.' },
  { key: 'deals', win: 'deals', round: 2, phase: 'listing', title: '계약',
    text: '다른 나라가 <b>기준 가격보다 비싸게</b> 사 줘요. 기한을 지켜요.' },
  { key: 'globe', win: 'globe', round: 3, phase: 'listing', title: '지구촌',
    text: '공업 물건을 만들면 <b>지구 오염</b>이 올라요. 구호를 보내면 기여 점수!' },
  { key: 'bank', win: 'invest', round: 3, phase: 'invest', title: '은행',
    text: '<b>50G나 100G를 빌려요</b>. 3라운드 뒤 이자 20%를 더해 갚아요.' },
];

export const at = (S, f) => (S && S.market_open === false && f.nego ? { ...f, ...f.nego } : f);   // 이 수업에서 그 기능이 열리는 때
const pos = (S) => (S.phase === 'finished' ? [99, 0] : [S.round, Math.max(0, ORDER.indexOf(S.phase))]);
const allOpen = (S) => !S || !S.room || S.room.unlock === 'all' || !S.is_student;

export function unlocked(S, key) {
  const f0 = FEATURES.find((x) => x.key === key);
  if (!f0 || allOpen(S)) return true;
  const f = at(S, f0);
  const [r, p] = pos(S);
  return r > f.round || (r === f.round && p >= ORDER.indexOf(f.phase));
}

// 지금 단계에 막 열린 기능(그 단계에서만): 선장이 소개하고 메뉴에 '새' 표시
export function openingNow(S) {
  if (allOpen(S) || S.phase === 'finished') return [];
  return FEATURES.map((f) => at(S, f)).filter((f) => f.round === S.round && f.phase === S.phase);
}

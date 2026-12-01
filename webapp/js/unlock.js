// 학생 화면 기능을 라운드마다 하나씩 연다(사용자 2026-12-02). 화면만 늦게 보여 주고 규칙·점수는 처음부터 같다.
// 1라운드: 시장·목표·기록 → 1라운드 투자 단계: 경영 → 2라운드: 협상·계약 → 3라운드: 지구촌 → 3라운드 투자 단계: 은행.
// 교사가 '처음부터 모두 보이기'(settings.unlock = 'all')를 고르면 모두 열린 채로 시작한다.
const ORDER = ['listing', 'trading', 'invest'];

export const FEATURES = [
  { key: 'invest', win: 'invest', round: 1, phase: 'invest', title: '나라 경영',
    text: '번 돈으로 <b>산업을 키우거나</b> <b>정책 카드</b>를 장착할 수 있어요. 대표 산업을 한 번 키우면 산업 점수 만점이에요.' },
  { key: 'trade', win: 'trade', round: 2, phase: 'listing', title: '협상',
    text: '시장 말고 다른 나라와 <b>직접 값을 정해</b> 사고팔거나 물물교환할 수 있어요(거래 단계).' },
  { key: 'deals', win: 'deals', round: 2, phase: 'listing', title: '계약',
    text: '다른 나라 정부가 <b>시장보다 비싸게</b> 사 주는 납품 계약이에요. 기한 안에 보내면 보너스도 받아요.' },
  { key: 'globe', win: 'globe', round: 3, phase: 'listing', title: '지구촌',
    text: '연료·광물·기계·전자제품을 만들면 <b>지구 오염</b>이 올라가요. 구호 단체를 돕거나 오염을 줄이면 지구촌 기여 점수가 쌓여요.' },
  { key: 'bank', win: 'invest', round: 3, phase: 'invest', title: '은행',
    text: '돈이 모자라면 <b>50G나 100G를 빌릴 수</b> 있어요. 3라운드 뒤에 이자 20%를 더해 갚아요.' },
];

const pos = (S) => (S.phase === 'finished' ? [99, 0] : [S.round, Math.max(0, ORDER.indexOf(S.phase))]);
const allOpen = (S) => !S || !S.room || S.room.unlock === 'all' || !S.is_student;

export function unlocked(S, key) {
  const f = FEATURES.find((x) => x.key === key);
  if (!f || allOpen(S)) return true;
  const [r, p] = pos(S);
  return r > f.round || (r === f.round && p >= ORDER.indexOf(f.phase));
}

// 지금 단계에 막 열린 기능(그 단계에서만): 선장이 소개하고 메뉴에 '새' 표시
export function openingNow(S) {
  if (allOpen(S) || S.phase === 'finished') return [];
  return FEATURES.filter((f) => f.round === S.round && f.phase === S.phase);
}

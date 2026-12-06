// 규칙 v2 시설·정책 카드 그림(보드게임 카드 느낌, 사용자 2026-12-05). 화면 전용, 규칙·점수와 무관.
// cardArt(card) → 인라인 SVG 문자열(viewBox 120×84). 시설은 자원(prod)·단계(tier), 정책은 key로 고른다.
// 그림은 단순한 평면 도형만 쓴다(외부 파일 없음, 학교 네트워크에서도 그대로).

const W = 120, H = 84;

// 하늘·땅 바탕: 자원마다 색 분위기
const SKY = {
  wheat: ['#ffe9a8', '#fff6d8'], banana: ['#b8f0d0', '#effbe9'], fuel: ['#f8c9a0', '#fde9d6'],
  ore: ['#c9d3e6', '#eef1f7'], machine: ['#bcd7f2', '#e8f2fc'], electronics: ['#d6c8f4', '#f1ecfd'],
  pact: ['#a9dcf2', '#e6f6fc'], farmlab: ['#c9f0c0', '#f0fbe9'], park: ['#bfe8f8', '#eef9fd'],
  green: ['#c4eef0', '#eefcfb'], fair: ['#f9dca0', '#fff5dc'], aidhub: ['#cfe0fb', '#f1f6fe'],
};

function bg(key, ground = '#7cbf5a', far = '#a9d98a') {
  const [a, b] = SKY[key] || SKY.wheat;
  return `<defs><linearGradient id="ca-sky-${key}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset=".7" stop-color="${b}"/><stop offset="1" stop-color="#fffdf4"/></linearGradient>
    <linearGradient id="ca-far-${key}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${far}"/><stop offset="1" stop-color="${ground}"/></linearGradient>
    <linearGradient id="ca-gnd-${key}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${ground}"/><stop offset="1" stop-color="#3b2a1c" stop-opacity=".55"/></linearGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#ca-sky-${key})"/>
  <path d="M0 52 L14 40 L24 46 L38 32 L52 44 L64 38 L80 46 L96 34 L110 44 L120 40 V60 H0Z" fill="#9fb4c9" opacity=".45"/>
  <path d="M0 58 Q20 46 42 54 T86 50 T120 54 V84 H0Z" fill="url(#ca-far-${key})"/>
  <path d="M0 64 Q30 58 60 63 T120 62 V84 H0Z" fill="${ground}"/><path d="M0 64 Q30 58 60 63 T120 62 V84 H0Z" fill="url(#ca-gnd-${key})" opacity=".55"/>
  <g class="ink" stroke="#3b2a1c" stroke-width=".55" stroke-linejoin="round" stroke-linecap="round" stroke-opacity=".8">`;
}
const sun = (x = 100, y = 16, r = 7) => `<circle cx="${x}" cy="${y}" r="${r + 4}" fill="#fff4b8" opacity=".6"/><circle cx="${x}" cy="${y}" r="${r}" fill="#ffd34d"/>`;
const cloud = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})" fill="#fff" opacity=".9"><circle cx="0" cy="0" r="5"/><circle cx="6" cy="-2" r="6"/><circle cx="12" cy="0" r="5"/><rect x="0" y="0" width="12" height="5"/></g>`;
const smoke = (x, y) => `<g fill="#d8d8de" opacity=".85"><circle cx="${x}" cy="${y}" r="3"/><circle cx="${x + 4}" cy="${y - 5}" r="4"/><circle cx="${x + 9}" cy="${y - 11}" r="5"/></g>`;

// ---- 밀
function stalk(x, y, h = 12) {
  return `<g stroke="#b9852a" stroke-width="1" fill="#f2c14e"><line x1="${x}" y1="${y}" x2="${x}" y2="${y - h}"/>
    <ellipse cx="${x}" cy="${y - h - 2}" rx="1.8" ry="3.6"/><ellipse cx="${x - 2.2}" cy="${y - h + 2}" rx="1.4" ry="2.8" transform="rotate(-25 ${x - 2.2} ${y - h + 2})"/>
    <ellipse cx="${x + 2.2}" cy="${y - h + 2}" rx="1.4" ry="2.8" transform="rotate(25 ${x + 2.2} ${y - h + 2})"/></g>`;
}
function field(y0 = 66, rows = 3, color = '#e7b545') {
  let s = '';
  for (let i = 0; i < rows; i++) s += `<path d="M0 ${y0 + i * 6} Q60 ${y0 - 3 + i * 6} 120 ${y0 + i * 6} V${y0 + 3 + i * 6} Q60 ${y0 + i * 6} 0 ${y0 + 3 + i * 6}Z" fill="${color}" opacity="${0.75 + i * 0.08}"/>`;
  return s;
}
function barn(x, y) {
  return `<g><rect x="${x}" y="${y - 14}" width="18" height="14" fill="#c8483c"/><path d="M${x - 2} ${y - 14} L${x + 9} ${y - 23} L${x + 20} ${y - 14}Z" fill="#8f2f28"/>
    <rect x="${x + 6}" y="${y - 8}" width="6" height="8" fill="#fff3e0"/><path d="M${x + 6} ${y - 8} L${x + 12} ${y} M${x + 12} ${y - 8} L${x + 6} ${y}" stroke="#c8483c" stroke-width="1"/></g>`;
}
function windmill(x, y) {
  return `<g><path d="M${x - 4} ${y} L${x - 2} ${y - 22} L${x + 2} ${y - 22} L${x + 4} ${y}Z" fill="#f3ece0" stroke="#9b8b73" stroke-width=".8"/>
    <g transform="translate(${x} ${y - 22})" fill="#fff" stroke="#9b8b73" stroke-width=".8"><rect x="-1.5" y="-14" width="3" height="14" transform="rotate(20)"/><rect x="-1.5" y="-14" width="3" height="14" transform="rotate(110)"/>
    <rect x="-1.5" y="-14" width="3" height="14" transform="rotate(200)"/><rect x="-1.5" y="-14" width="3" height="14" transform="rotate(290)"/><circle r="2" fill="#9b8b73"/></g></g>`;
}
const wheat = [
  () => `${bg('wheat', '#d9a640', '#b5d77f')}${sun()}${cloud(14, 16)}${barn(90, 60)}${field(64, 3)}${[12, 22, 32, 42, 52, 62, 72].map((x) => stalk(x, 70, 11)).join('')}`,
  () => `${bg('wheat', '#d9a640', '#b5d77f')}${sun(18, 14)}${windmill(96, 60)}${field(62, 4)}
    <path d="M0 74 Q40 70 70 74 T120 72 V77 Q90 77 70 79 T0 79Z" fill="#5fb3e6"/>${[10, 20, 30, 40, 50].map((x) => stalk(x, 68, 10)).join('')}${barn(64, 60)}`,
  () => `${bg('wheat', '#c99a3a', '#b5d77f')}${sun(102, 12, 6)}
    <g><rect x="20" y="30" width="46" height="34" rx="2" fill="#dff3f7" stroke="#7aa7b3" stroke-width="1.2"/>
    ${[0, 1, 2].map((i) => `<rect x="24" y="${34 + i * 10}" width="38" height="6" fill="#7cc35a"/><rect x="24" y="${39 + i * 10}" width="38" height="1.5" fill="#7aa7b3"/>`).join('')}
    <rect x="16" y="26" width="54" height="5" fill="#4b6f7a"/></g>
    <g transform="translate(86 26)"><rect x="-8" y="-2" width="16" height="4" rx="2" fill="#3e4a59"/><line x1="-12" y1="-4" x2="-4" y2="-4" stroke="#3e4a59" stroke-width="1.5"/><line x1="4" y1="-4" x2="12" y2="-4" stroke="#3e4a59" stroke-width="1.5"/><circle cy="3" r="1.5" fill="#ff5a5a"/></g>
    <g transform="translate(78 54)"><rect width="26" height="10" fill="#2f4f86" transform="skewX(-20)"/><path d="M2 2 H24 M-1 6 H21" stroke="#9ec1f0" stroke-width=".8" transform="skewX(-20)"/><rect x="10" y="10" width="2" height="6" fill="#555"/></g>${field(66, 2)}`,
];

// ---- 바나나
function palm(x, y, s = 1, fruit = true) {
  return `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-1.5 0 Q-3 -14 0 -26 L2 -26 Q0 -14 1.5 0Z" fill="#8a6239"/>
    <g fill="#3f9e4a"><path d="M1 -26 Q-12 -32 -20 -22 Q-10 -26 1 -24Z"/><path d="M1 -26 Q14 -33 21 -22 Q10 -27 1 -24Z"/><path d="M1 -26 Q-4 -38 -14 -38 Q-4 -33 0 -25Z"/><path d="M1 -26 Q8 -39 17 -36 Q7 -33 1 -25Z"/></g>
    ${fruit ? `<g fill="#ffd23f" stroke="#c99a1c" stroke-width=".5"><path d="M-1 -23 q-4 3 -2 7 q1 -4 3 -6Z"/><path d="M1 -23 q-1 4 1 7 q0 -4 1 -6Z"/><path d="M3 -23 q3 3 2 7 q-1 -4 -3 -6Z"/></g>` : ''}</g>`;
}
function crate(x, y) {
  return `<g><rect x="${x}" y="${y - 8}" width="10" height="8" fill="#c08a4a" stroke="#7d5428" stroke-width=".8"/><path d="M${x} ${y - 4} H${x + 10}" stroke="#7d5428" stroke-width=".8"/><circle cx="${x + 5}" cy="${y - 9}" r="2.5" fill="#ffd23f"/></g>`;
}
const banana = [
  () => `${bg('banana', '#62b04f', '#93cf73')}${sun()}${cloud(12, 14)}${palm(34, 70, 1.05)}${palm(70, 72, 1.2)}${crate(92, 72)}`,
  () => `${bg('banana', '#5aa648', '#93cf73')}${sun(16, 14)}${palm(14, 66, .8)}${palm(36, 68, .95)}${palm(58, 66, .85)}${palm(80, 68, 1)}${palm(104, 66, .8)}
    <g transform="translate(40 74)"><rect width="26" height="8" rx="1" fill="#e5533d"/><rect x="26" y="2" width="9" height="6" rx="1" fill="#f6e3b4"/><circle cx="6" cy="9" r="2.5" fill="#333"/><circle cx="28" cy="9" r="2.5" fill="#333"/>${crate(3, 0)}${crate(14, 0)}</g>`,
  () => `${bg('banana', '#5aa648', '#93cf73')}${sun(104, 12, 6)}
    <path d="M14 70 A46 42 0 0 1 106 70Z" fill="#d6f3ec" stroke="#6fb3a8" stroke-width="1.4"/>
    <path d="M60 28 V70 M37 34 Q48 50 46 70 M83 34 Q72 50 74 70 M18 54 H102" stroke="#6fb3a8" stroke-width="1" fill="none"/>
    ${palm(44, 68, .75)}${palm(76, 68, .75)}<circle cx="60" cy="40" r="3" fill="#ff8a3d"/><path d="M14 70 H106" stroke="#4f8b80" stroke-width="2"/>`,
];

// ---- 연료
function pumpjack(x, y, s = 1) {
  return `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-12 0 L-4 -18 L4 -18 L12 0" fill="none" stroke="#3a3f4a" stroke-width="2.2"/>
    <g transform="rotate(-12 0 -18)"><rect x="-20" y="-21" width="34" height="5" rx="1" fill="#e0b13a" stroke="#3a3f4a" stroke-width="1"/><path d="M14 -24 q6 3 0 11Z" fill="#3a3f4a"/></g>
    <line x1="16" y1="-12" x2="16" y2="0" stroke="#3a3f4a" stroke-width="1.4"/><rect x="-24" y="-8" width="8" height="8" fill="#c8483c"/><circle cx="0" cy="-18" r="2" fill="#3a3f4a"/></g>`;
}
function tank(x, y, w = 16, h = 14, c = '#e8e8ec') {
  return `<g><rect x="${x}" y="${y - h}" width="${w}" height="${h}" fill="${c}" stroke="#8a8f99" stroke-width=".8"/><ellipse cx="${x + w / 2}" cy="${y - h}" rx="${w / 2}" ry="2.5" fill="#f6f6f8" stroke="#8a8f99" stroke-width=".8"/><rect x="${x}" y="${y - h / 2}" width="${w}" height="2" fill="#e5533d"/></g>`;
}
const fuel = [
  () => `${bg('fuel', '#c9a067', '#dcb985')}${sun()}${cloud(10, 14)}${pumpjack(44, 70, 1.25)}${pumpjack(94, 66, .7)}<path d="M60 70 q4 -6 8 0 q-4 4 -8 0Z" fill="#2b2b33"/>`,
  () => `${bg('fuel', '#b99a6c', '#dcb985')}${sun(14, 14)}
    <rect x="62" y="22" width="6" height="44" fill="#8a8f99"/><rect x="74" y="30" width="5" height="36" fill="#9aa0aa"/><path d="M65 22 q-3 -8 0 -12 q3 4 0 12Z" fill="#ff8a3d"/><path d="M65 18 q-1 -3 0 -5 q1 2 0 5Z" fill="#ffd34d"/>
    ${tank(16, 68, 20, 16)}${tank(38, 68, 16, 12)}${tank(86, 68, 22, 18)}<path d="M54 54 H62 M68 46 H74 M79 50 H86" stroke="#6b707a" stroke-width="2"/>`,
  () => `<defs><linearGradient id="ca-sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4fa3d9"/><stop offset="1" stop-color="#2a6fa8"/></linearGradient></defs>
    <rect width="${W}" height="${H}" fill="#ffd9b0"/><rect width="${W}" height="52" fill="#fbc79a"/>${sun(20, 16)}${cloud(84, 14)}
    <rect y="56" width="${W}" height="28" fill="url(#ca-sea)"/><path d="M0 62 q8 -3 16 0 t16 0 t16 0 t16 0 t16 0 t16 0 t16 0 t16 0" stroke="#bfe3f7" stroke-width="1" fill="none"/>
    <path d="M44 74 V52 M80 74 V52 M54 74 V52 M70 74 V52" stroke="#c8483c" stroke-width="2.5"/><path d="M44 66 L54 58 M54 66 L44 58 M70 66 L80 58 M80 66 L70 58" stroke="#c8483c" stroke-width="1"/>
    <rect x="38" y="46" width="48" height="7" fill="#5b6270"/><rect x="42" y="38" width="16" height="8" fill="#e8e8ec"/><path d="M76 46 L80 18 L84 46" fill="none" stroke="#e0b13a" stroke-width="1.6"/><path d="M77 36 H83 M78 28 H82" stroke="#e0b13a" stroke-width="1"/>
    <path d="M88 46 L100 34" stroke="#8a8f99" stroke-width="2"/><path d="M100 34 q4 -6 1 -10 q-4 5 -1 10Z" fill="#ff8a3d"/><circle cx="50" cy="42" r="3" fill="none" stroke="#3a3f4a" stroke-width="1"/><g>`,
];

// ---- 광물
function mountain(x, y, w, h, c = '#8d8a99', snow = true) {
  return `<path d="M${x} ${y} L${x + w / 2} ${y - h} L${x + w} ${y}Z" fill="${c}"/>${snow ? `<path d="M${x + w / 2 - h * .18} ${y - h * .78} L${x + w / 2} ${y - h} L${x + w / 2 + h * .18} ${y - h * .78} L${x + w / 2 + 2} ${y - h * .72} L${x + w / 2 - 2} ${y - h * .74}Z" fill="#fff"/>` : ''}`;
}
function cart(x, y) {
  return `<g><path d="M${x} ${y - 9} H${x + 14} L${x + 12} ${y - 2} H${x + 2}Z" fill="#6b5a4a"/><g fill="#c9673c"><circle cx="${x + 4}" cy="${y - 10}" r="2.5"/><circle cx="${x + 8}" cy="${y - 11}" r="3"/><circle cx="${x + 11}" cy="${y - 10}" r="2.2"/></g>
    <circle cx="${x + 4}" cy="${y - 1}" r="1.8" fill="#333"/><circle cx="${x + 10}" cy="${y - 1}" r="1.8" fill="#333"/></g>`;
}
const ore = [
  () => `${bg('ore', '#8e9a6c', '#b7bfa0')}${sun()}${mountain(4, 66, 70, 46)}${mountain(50, 66, 66, 36, '#a09cab')}
    <path d="M28 66 V54 Q36 46 44 54 V66Z" fill="#2b2b33"/><path d="M26 54 Q36 44 46 54" stroke="#8a6239" stroke-width="2.5" fill="none"/><path d="M44 72 H110" stroke="#6b5a4a" stroke-width="1.4"/><path d="M48 74 V70 M56 74 V70 M64 74 V70 M72 74 V70 M80 74 V70" stroke="#6b5a4a"/>${cart(60, 71)}`,
  () => `${bg('ore', '#7e8676', '#a8ad9c')}${mountain(70, 64, 54, 30, '#a09cab', false)}
    <rect x="18" y="36" width="46" height="30" fill="#7a5a48"/><path d="M18 36 L28 28 L38 36 L48 28 L58 36 L64 36" fill="#5a4034"/><rect x="50" y="12" width="7" height="26" fill="#5a4034"/>${smoke(52, 10)}
    <path d="M26 66 V52 Q34 44 42 52 V66Z" fill="#ff7b2f"/><path d="M30 66 V56 Q34 51 38 56 V66Z" fill="#ffd34d"/><path d="M64 60 L84 70" stroke="#8a8f99" stroke-width="3"/>
    <g fill="#ffb347"><rect x="80" y="66" width="10" height="4" rx="1"/><rect x="92" y="66" width="10" height="4" rx="1"/><rect x="86" y="62" width="10" height="4" rx="1"/></g>`,
  () => `${bg('ore', '#8e9a6c', '#b7bfa0')}${sun(14, 12, 6)}${mountain(46, 64, 74, 44, '#8d8a99', false)}<path d="M60 64 L72 54 H92 L102 64Z" fill="#7a7586"/>
    <g transform="translate(18 66)"><rect x="0" y="-12" width="28" height="9" rx="2" fill="#f2b632"/><rect x="18" y="-20" width="9" height="9" fill="#f2b632"/><rect x="20" y="-18" width="5" height="4" fill="#bfe3f7"/>
    <rect x="-2" y="-4" width="32" height="5" rx="2.5" fill="#3a3f4a"/><path d="M2 -12 L-10 -28 L-22 -20" stroke="#f2b632" stroke-width="3" fill="none"/><path d="M-26 -22 h8 l-2 7 h-6z" fill="#3a3f4a"/></g>
    <path d="M60 50 L98 34" stroke="#5b6270" stroke-width="3"/><g fill="#c9673c"><circle cx="70" cy="45" r="2"/><circle cx="80" cy="41" r="2"/><circle cx="90" cy="37" r="2"/></g><rect x="96" y="22" width="14" height="14" fill="#dfe7f2" stroke="#7a8aa0"/><rect x="99" y="25" width="8" height="4" fill="#5fb3e6"/>`,
];

// ---- 기계
function factory(x, y, w = 50, c = '#9aa8b8') {
  const n = Math.floor(w / 12);
  let roof = `M${x} ${y - 16}`;
  for (let i = 0; i < n; i++) roof += ` L${x + i * 12 + 12} ${y - 26} V${y - 16}`;
  return `<g><path d="${roof} V${y} H${x}Z" fill="${c}"/><path d="${roof}" fill="none" stroke="#5f6b7a" stroke-width="1"/>
    ${Array.from({ length: n }, (_, i) => `<rect x="${x + i * 12 + 3}" y="${y - 12}" width="6" height="5" fill="#ffe28a"/>`).join('')}<rect x="${x}" y="${y - 3}" width="${n * 12}" height="3" fill="#5f6b7a"/></g>`;
}
function gear(x, y, r, c = '#4b6fa8') {
  const teeth = Array.from({ length: 8 }, (_, i) => `<rect x="${-r * .22}" y="${-r * 1.25}" width="${r * .44}" height="${r * .5}" transform="rotate(${i * 45})"/>`).join('');
  return `<g transform="translate(${x} ${y})" fill="${c}">${teeth}<circle r="${r}"/><circle r="${r * .4}" fill="#e8f2fc"/></g>`;
}
function car(x, y, c = '#e5533d') {
  return `<g><path d="M${x} ${y - 4} q0 -5 6 -5 l4 -5 h10 l5 5 q6 0 6 5 v3 h-31z" fill="${c}"/><path d="M${x + 11} ${y - 9} l3 -4 h5 v4z M${x + 21} ${y - 9} v-4 h2 l4 4z" fill="#bfe3f7"/>
    <circle cx="${x + 7}" cy="${y - 1}" r="3" fill="#333"/><circle cx="${x + 24}" cy="${y - 1}" r="3" fill="#333"/></g>`;
}
const machine = [
  () => `${bg('machine', '#8fa3b4', '#b3c3cf')}${sun()}${factory(14, 66, 60)}<rect x="62" y="22" width="6" height="22" fill="#5f6b7a"/>${smoke(64, 18)}${gear(96, 52, 9)}${gear(106, 66, 6, '#e0b13a')}`,
  () => `${bg('machine', '#8fa3b4', '#b3c3cf')}${sun(14, 12)}${factory(40, 58, 72, '#b0bccb')}<rect x="98" y="16" width="6" height="22" fill="#5f6b7a"/>${smoke(100, 12)}
    <rect x="0" y="66" width="${W}" height="10" fill="#5b6270"/><path d="M6 71 H18 M30 71 H42 M54 71 H66 M78 71 H90 M102 71 H114" stroke="#fff" stroke-width="1.2"/>${car(10, 66)}${car(64, 66, '#3d7fd9')}`,
  () => `${bg('machine', '#8fa3b4', '#b3c3cf')}<rect x="0" y="62" width="${W}" height="22" fill="#a8b4c2"/><rect x="0" y="62" width="${W}" height="3" fill="#7d8a99"/>
    <g><rect x="22" y="56" width="18" height="8" rx="1" fill="#3a3f4a"/><path d="M31 56 L38 36" stroke="#f2b632" stroke-width="6" stroke-linecap="round"/><path d="M38 36 L58 30" stroke="#f2b632" stroke-width="5" stroke-linecap="round"/>
    <circle cx="31" cy="56" r="4" fill="#5f6b7a"/><circle cx="38" cy="36" r="3.5" fill="#5f6b7a"/><path d="M58 30 l6 -4 M58 30 l6 4" stroke="#5f6b7a" stroke-width="2.5"/></g>
    <g transform="translate(76 60)"><rect x="-10" y="-30" width="20" height="18" rx="4" fill="#e8f2fc" stroke="#5f6b7a" stroke-width="1"/><circle cx="-4" cy="-22" r="2.5" fill="#3d7fd9"/><circle cx="4" cy="-22" r="2.5" fill="#3d7fd9"/>
    <path d="M-4 -16 h8" stroke="#5f6b7a"/><line x1="0" y1="-30" x2="0" y2="-36" stroke="#5f6b7a"/><circle cy="-37" r="2" fill="#e5533d"/><rect x="-8" y="-12" width="16" height="12" rx="2" fill="#9aa8b8"/></g>
    ${gear(104, 26, 7)}${gear(14, 24, 5, '#e0b13a')}`,
];

// ---- 전자제품
function bldg(x, y, w, h, c = '#7a8aa8') {
  let win = '';
  for (let r = 0; r < Math.floor((h - 6) / 7); r++) for (let k = 0; k < Math.floor((w - 4) / 6); k++) win += `<rect x="${x + 3 + k * 6}" y="${y - h + 4 + r * 7}" width="3.5" height="4" fill="#ffe9a0" opacity="${(r + k) % 3 ? 1 : .45}"/>`;
  return `<rect x="${x}" y="${y - h}" width="${w}" height="${h}" fill="${c}"/>${win}`;
}
function chip(x, y, s = 1) {
  const pins = Array.from({ length: 4 }, (_, i) => `<rect x="${-7 + i * 4}" y="-12" width="2" height="4"/><rect x="${-7 + i * 4}" y="8" width="2" height="4"/><rect x="-12" y="${-7 + i * 4}" width="4" height="2"/><rect x="8" y="${-7 + i * 4}" width="4" height="2"/>`).join('');
  return `<g transform="translate(${x} ${y}) scale(${s})"><g fill="#c9a24a">${pins}</g><rect x="-9" y="-9" width="18" height="18" rx="2" fill="#2f3a4f"/><rect x="-5" y="-5" width="10" height="10" fill="#7d6cf0"/><path d="M-3 0 h6 M0 -3 v6" stroke="#d6c8f4"/></g>`;
}
const electronics = [
  () => `${bg('electronics', '#8d93b0', '#b1b6cf')}${sun()}${bldg(18, 66, 44, 30)}
    <g transform="translate(76 40)"><rect x="0" y="0" width="30" height="20" rx="2" fill="#2f3a4f"/><rect x="2.5" y="2.5" width="25" height="15" fill="#5fd1e6"/><path d="M6 14 q5 -8 9 -2 t9 -6" stroke="#fff" stroke-width="1.2" fill="none"/><rect x="12" y="20" width="6" height="4" fill="#2f3a4f"/><rect x="7" y="24" width="16" height="2" fill="#2f3a4f"/></g>`,
  () => `${bg('electronics', '#8d93b0', '#b1b6cf')}${sun(14, 12)}${bldg(6, 66, 30, 40, '#6d7ca0')}${bldg(38, 66, 36, 28)}
    <g transform="translate(80 42)"><rect x="0" y="0" width="32" height="20" rx="2" fill="#2f3a4f"/><rect x="2.5" y="2.5" width="27" height="15" fill="#7ab8ff"/><rect x="5" y="5" width="9" height="4" fill="#fff" opacity=".8"/><rect x="5" y="11" width="18" height="2" fill="#fff" opacity=".6"/>
    <path d="M-4 22 H36 L32 26 H0Z" fill="#9aa0aa"/></g><path d="M0 66 H120" stroke="#5f6b7a" stroke-width="1.5"/>`,
  () => `${bg('electronics', '#9aa0c0', '#c1c5db')}${sun(104, 12, 6)}
    <rect x="12" y="34" width="62" height="32" fill="#eef2fb" stroke="#8a93b0" stroke-width="1"/><path d="M12 34 L22 26 H64 L74 34" fill="#d9dff0" stroke="#8a93b0" stroke-width="1"/>
    ${[0, 1, 2, 3].map((i) => `<rect x="${17 + i * 14}" y="40" width="10" height="16" fill="#bfe3f7"/>`).join('')}<rect x="38" y="58" width="10" height="8" fill="#8a93b0"/>
    ${chip(96, 48, 1.4)}<path d="M74 48 H80" stroke="#7d6cf0" stroke-width="1.5"/><circle cx="20" cy="18" r="2" fill="#7d6cf0"/><circle cx="34" cy="14" r="1.5" fill="#7d6cf0"/><path d="M20 18 L34 14" stroke="#7d6cf0" stroke-width=".8"/>`,
];

// ---- 정책
const POLICY = {
  pact: () => `${bg('pact', '#5fa7d4', '#9fd0ea')}${sun()}<rect y="58" width="${W}" height="26" fill="#4f9fd4"/>
    <g transform="translate(60 44)"><rect x="-22" y="-20" width="44" height="30" rx="2" fill="#fffaf0" stroke="#c9b48a"/><path d="M-16 -12 H16 M-16 -6 H16 M-16 0 H8" stroke="#b9a988" stroke-width="1.2"/>
    <circle cx="12" cy="4" r="5" fill="#e5533d"/><path d="M9 8 l-2 6 l5 -3 l5 3 l-2 -6" fill="#e5533d"/></g>
    <g transform="translate(14 64)"><path d="M0 0 h22 l-4 6 h-15z" fill="#e5533d"/><rect x="8" y="-10" width="2" height="10" fill="#555"/><path d="M10 -10 l8 4 l-8 3z" fill="#fff"/></g>
    <g transform="translate(84 64)"><path d="M0 0 h22 l-4 6 h-15z" fill="#3d7fd9"/><rect x="12" y="-10" width="2" height="10" fill="#555"/><path d="M12 -10 l-8 4 l8 3z" fill="#fff"/></g>`,
  farmlab: () => `${bg('farmlab', '#6fbf5a', '#a5dc8a')}${sun(16, 14)}${bldg(58, 64, 44, 26, '#e8eef5')}<path d="M56 38 H104 L100 32 H60Z" fill="#7ab36a"/>
    <g transform="translate(30 60)"><path d="M-6 -30 h12 v4 h-2 v10 l10 16 h-28 l10 -16 v-10 h-2z" fill="#e8f7ff" stroke="#6fa7c0" stroke-width="1"/><path d="M-11 -6 l5 -8 h12 l5 8 l2 6 h-28z" fill="#7dd36a"/></g>
    <g transform="translate(80 64)"><path d="M0 0 V-12" stroke="#3f9e4a" stroke-width="2"/><path d="M0 -8 q-8 -2 -9 -8 q7 0 9 6z M0 -10 q7 -3 9 -9 q-8 1 -9 7z" fill="#5cc25a"/></g>`,
  park: () => `${bg('park', '#6fbf5a', '#a5dc8a')}${sun()}${cloud(10, 14)}
    <g><rect x="62" y="30" width="40" height="34" fill="#fbfbfd" stroke="#b8c2cf"/><rect x="76" y="34" width="12" height="12" fill="#e5533d"/><rect x="80" y="36" width="4" height="8" fill="#fff"/><rect x="78" y="38" width="8" height="4" fill="#fff"/>
    ${[0, 1, 2].map((i) => `<rect x="${66 + i * 12}" y="50" width="8" height="6" fill="#bfe3f7"/>`).join('')}<rect x="78" y="56" width="8" height="8" fill="#9aa8b8"/></g>
    <g transform="translate(26 66)"><rect x="-2" y="-14" width="4" height="14" fill="#8a6239"/><circle cy="-22" r="12" fill="#4fae55"/><circle cx="-6" cy="-18" r="7" fill="#5cc25a"/><circle cx="7" cy="-26" r="6" fill="#5cc25a"/></g>
    <g transform="translate(46 68)"><rect x="-8" y="-5" width="16" height="2.5" fill="#a0703f"/><rect x="-7" y="-2.5" width="2" height="4" fill="#6b4a2a"/><rect x="5" y="-2.5" width="2" height="4" fill="#6b4a2a"/></g>`,
  green: () => `${bg('green', '#6fbf5a', '#a5dc8a')}${sun(18, 14)}
    ${[[56, 66, 1], [86, 62, .8], [106, 64, .65]].map(([x, y, s]) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-1.5 0 L-.8 -38 H.8 L1.5 0Z" fill="#f4f6f8" stroke="#a8b2bc" stroke-width=".6"/>
    <g transform="translate(0 -38)" fill="#fff" stroke="#a8b2bc" stroke-width=".6"><path d="M0 0 L-2 -20 L1 -20Z"/><path d="M0 0 L-2 -20 L1 -20Z" transform="rotate(120)"/><path d="M0 0 L-2 -20 L1 -20Z" transform="rotate(240)"/><circle r="2" fill="#a8b2bc"/></g></g>`).join('')}
    <g transform="translate(8 60)">${[0, 1].map((i) => `<g transform="translate(${i * 16} 0)"><path d="M0 8 L4 0 H18 L14 8Z" fill="#2f4f86"/><path d="M4 4 H16 M8 0 L6 8 M12 0 L10 8" stroke="#9ec1f0" stroke-width=".7"/><rect x="8" y="8" width="2" height="6" fill="#555"/></g>`).join('')}</g>`,
  fair: () => `${bg('fair', '#b6a05c', '#d5c58a')}${sun(100, 14)}${palm(20, 72, .8, true)}
    <g transform="translate(62 42)"><circle r="22" fill="#2f8f6a"/><circle r="18" fill="#3aa57a" stroke="#fff" stroke-width="1.2"/><path d="M-9 0 l6 7 l12 -13" stroke="#fff" stroke-width="3.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M-22 6 l-6 18 l8 -4 l4 8 l4 -18 M22 6 l6 18 l-8 -4 l-4 8 l-4 -18" fill="#e0b13a"/></g>
    <g transform="translate(100 72)"><rect x="-8" y="-10" width="16" height="10" fill="#8a6239"/><path d="M-8 -10 q8 -6 16 0" fill="#6b4a2a"/><circle cx="-3" cy="-12" r="2.5" fill="#7a4a2a"/><circle cx="3" cy="-12" r="2.5" fill="#7a4a2a"/></g>`,
  aidhub: () => `${bg('aidhub', '#7cbf5a', '#a9d98a')}
    <g transform="translate(60 40)"><circle r="24" fill="#4f9fd4"/><path d="M-12 -16 q8 2 6 10 q-6 4 -2 10 q-6 2 -10 -4 q-4 -10 6 -16z M8 -18 q10 4 12 14 q-6 0 -8 6 q-6 -4 -4 -10 q-4 -6 0 -10z M2 8 q8 0 8 8 q-4 6 -10 4 q2 -6 2 -12z" fill="#6cc35a"/>
    <path d="M0 24 c-14 -10 -20 -18 -14 -24 c5 -5 11 -2 14 3 c3 -5 9 -8 14 -3 c6 6 0 14 -14 24z" fill="#e5533d" stroke="#fff" stroke-width="1.5" transform="translate(16 0) scale(.55)"/></g>
    <g transform="translate(16 72)"><rect x="-8" y="-12" width="16" height="12" fill="#c08a4a" stroke="#7d5428"/><path d="M-8 -6 h16" stroke="#7d5428"/><rect x="-2" y="-12" width="4" height="12" fill="#fff" opacity=".5"/></g>
    <g transform="translate(104 72)"><rect x="-8" y="-12" width="16" height="12" fill="#c08a4a" stroke="#7d5428"/><path d="M-8 -6 h16" stroke="#7d5428"/><path d="M-2 -9 h4 M0 -11 v4" stroke="#e5533d" stroke-width="1.5"/></g>`,
};

const ART = { wheat, banana, fuel, ore, machine, electronics };

// 그림 위에 빛(왼쪽 위)·가장자리 그늘·종이결을 얹어 손으로 칠한 느낌을 낸다
const FINISH = `</g><defs><radialGradient id="ca-light" cx=".2" cy=".1" r=".9"><stop offset="0" stop-color="#fff8dc" stop-opacity=".55"/><stop offset=".55" stop-color="#fff8dc" stop-opacity="0"/></radialGradient>
  <radialGradient id="ca-vig" cx=".5" cy=".45" r=".75"><stop offset=".6" stop-color="#2a1a0a" stop-opacity="0"/><stop offset="1" stop-color="#2a1a0a" stop-opacity=".42"/></radialGradient>
  <filter id="ca-grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 .23  0 0 0 0 .16  0 0 0 0 .08  0 0 0 .5 0"/></filter></defs>
  <rect width="${W}" height="${H}" fill="url(#ca-light)"/><rect width="${W}" height="${H}" fill="url(#ca-vig)"/><rect width="${W}" height="${H}" filter="url(#ca-grain)" opacity=".35"/>`;

function scene(card) {
  if (card.kind === 'policy') return (POLICY[card.key] || POLICY.pact)();
  return (ART[card.prod] || wheat)[Math.max(0, Math.min(2, (card.tier || 1) - 1))]();
}

export function cardArt(card) {
  return `<svg class="vc-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">${scene(card)}${FINISH}</svg>`;
}

// ---------------------------------------------------------------- 카드 앞면 전체(보드게임 카드, 250×350)
const FRAME = { wheat: ['#e0a63a', '#8a5a12'], banana: ['#9cc43c', '#4f7a14'], fuel: ['#6b6e7c', '#24262e'], ore: ['#c07a52', '#6a3a22'],
  machine: ['#4f8fd6', '#1f4a80'], electronics: ['#9a78e0', '#4a2f8a'], policy: ['#3fb08f', '#145a48'] };
const TOKEN = { wheat: '#f0c24a', banana: '#ffe066', fuel: '#55596a', ore: '#c9714a', machine: '#4f86c6', electronics: '#8a6ad6' };
const ROMAN = ['', 'I', 'II', 'III'];
const FONT = `font-family="Jua, 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif"`;
const RES_SRC = (r) => new URL(`../assets/resources/${r}.png`, import.meta.url);
const escX = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

function token(x, y, r, q, miss, label) {
  const ring = miss ? '#d64545' : '#fff6dc';
  const icon = r === 'coin'
    ? `<circle r="11" fill="#f2c94c" stroke="#8a6a1f" stroke-width="1.5"/><circle r="7.5" fill="none" stroke="#8a6a1f" stroke-width="1.2"/><text y="4.5" text-anchor="middle" font-size="12" fill="#8a6a1f" ${FONT}>G</text>`
    : `<image href="${RES_SRC(r)}" x="-12" y="-12" width="24" height="24"/>`;
  const fill = r === 'coin' ? '#fff3cf' : TOKEN[r];
  return `<g transform="translate(${x} ${y})"><title>${escX(label)}</title>
    <circle r="20" fill="#2a1a0a" opacity=".35" cy="2"/><circle r="19" fill="${ring}"/><circle r="16.5" fill="${fill}"/><circle r="16.5" fill="url(#cf-gloss)"/>${icon}
    <g transform="translate(14 13)"><circle r="9.5" fill="${miss ? '#d64545' : '#fffdf6'}" stroke="${miss ? '#fff' : '#3b2a1c'}" stroke-width="1.4"/>
    <text y="4.6" text-anchor="middle" font-size="13" fill="${miss ? '#fff' : '#3b2a1c'}" ${FONT}>${q}</text></g></g>`;
}

// c: 화면용 카드 보기(trade2_session._card_view). opt.labels: 자원 이름표(label(r))
export function cardFace(c, opt = {}) {
  const key = c.kind === 'policy' ? 'policy' : c.prod;
  const [f1, f2] = FRAME[key] || FRAME.policy;
  const price = c.price || c.cost || {};
  const lab = opt.label || ((r) => r);
  const toks = Object.entries(price).filter(([, q]) => q).map(([r, q]) => [r, q, c.missing?.[r] || 0, `${lab(r)} ${q}개${c.missing?.[r] ? ` · ${c.missing[r]}개 모자람` : ''}`]);
  if (c.coins) toks.push(['coin', c.coins, c.coins_short || 0, `금화 ${c.coins}개${c.coins_short ? ` · ${c.coins_short}개 모자람` : ''}`]);
  const gap = 46, x0 = 125 - (toks.length - 1) * gap / 2;
  const tokens = toks.length ? toks.map(([r, q, m, t], i) => token(x0 + i * gap, 246, r, q, m, t)).join('')
    : `<text x="125" y="252" text-anchor="middle" font-size="15" fill="#6b5636" ${FONT}>무료</text>`;
  const name = escX(c.name);
  const nameSize = name.length > 6 ? 17 : 20;
  const lower = c.kind === 'policy'
    ? `<foreignObject x="24" y="274" width="202" height="62"><div xmlns="http://www.w3.org/1999/xhtml" class="cf-text">${escX(c.text || '')}</div></foreignObject>`
    : `<g><rect x="34" y="294" width="182" height="34" rx="17" fill="#3b2a1c" opacity=".1"/><rect x="34" y="292" width="182" height="34" rx="17" fill="#fffaf0" stroke="${f2}" stroke-opacity=".5" stroke-width="1.5"/>
       <text x="58" y="315" font-size="14" fill="#5a4630" ${FONT}>라운드마다</text><image href="${RES_SRC(c.prod)}" x="142" y="294" width="30" height="30"/>
       <text x="176" y="317" font-size="19" fill="#2f8f3a" ${FONT}>+1</text></g>`;
  const plaque = c.kind === 'policy' ? '정책' : ROMAN[c.tier] || '';
  const prodGem = c.kind === 'industry'
    ? `<g transform="translate(212 40)"><circle r="23" fill="#2a1a0a" opacity=".35" cy="2"/><circle r="22" fill="url(#cf-gold)"/><circle r="18.5" fill="#fffaf0"/><image href="${RES_SRC(c.prod)}" x="-15" y="-15" width="30" height="30"/>
       <g transform="translate(0 22)"><rect x="-15" y="-9" width="30" height="17" rx="8.5" fill="#2f8f3a" stroke="#fff" stroke-width="1.5"/><text y="4.5" text-anchor="middle" font-size="13" fill="#fff" ${FONT}>+1</text></g></g>`
    : '';
  return `<svg class="cf" viewBox="0 0 250 350" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="cf-frame-${key}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${f1}"/><stop offset="1" stop-color="${f2}"/></linearGradient>
    <linearGradient id="cf-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0b0"/><stop offset=".45" stop-color="#e9c46a"/><stop offset="1" stop-color="#a87a1e"/></linearGradient>
    <radialGradient id="cf-gloss" cx=".35" cy=".25" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".18"/></radialGradient>
    <linearGradient id="cf-paper" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbf3df"/><stop offset="1" stop-color="#ead9b4"/></linearGradient>
    <linearGradient id="cf-ribbon-${key}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${f1}"/><stop offset="1" stop-color="${f2}"/></linearGradient>
    <filter id="cf-grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="2" seed="7"/><feColorMatrix values="0 0 0 0 .3  0 0 0 0 .2  0 0 0 0 .1  0 0 0 .35 0"/></filter>
    <clipPath id="cf-win"><rect x="14" y="14" width="222" height="156" rx="9"/></clipPath>
  </defs>
  <rect x="1" y="1" width="248" height="348" rx="16" fill="url(#cf-frame-${key})"/>
  <rect x="1" y="1" width="248" height="348" rx="16" fill="none" stroke="#2a1a0a" stroke-opacity=".6" stroke-width="2"/>
  <rect x="7" y="7" width="236" height="336" rx="12" fill="url(#cf-paper)" stroke="url(#cf-gold)" stroke-width="2.5"/>
  <rect x="7" y="7" width="236" height="336" rx="12" filter="url(#cf-grain)" opacity=".6"/>
  <g clip-path="url(#cf-win)"><svg x="14" y="14" width="222" height="156" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">${scene(c)}${FINISH}</svg></g>
  <rect x="14" y="14" width="222" height="156" rx="9" fill="none" stroke="#3b2a1c" stroke-width="2"/><rect x="16.5" y="16.5" width="217" height="151" rx="7" fill="none" stroke="#fff6dc" stroke-opacity=".6" stroke-width="1"/>
  <g transform="translate(36 40)"><circle r="24" fill="#2a1a0a" opacity=".35" cy="2"/><circle r="23" fill="url(#cf-gold)" stroke="#6b4a10" stroke-width="1.5"/><circle r="18" fill="none" stroke="#fff6d0" stroke-opacity=".8" stroke-width="1.5"/>
    <text y="9" text-anchor="middle" font-size="27" fill="#3b2a08" ${FONT}>${c.points}</text></g>
  ${prodGem}
  <g transform="translate(125 14)"><path d="M-22 -9 H22 L27 0 L22 9 H-22 L-27 0Z" fill="url(#cf-gold)" stroke="#6b4a10" stroke-width="1.2"/><text y="5" text-anchor="middle" font-size="${plaque.length > 2 ? 12 : 13}" fill="#3b2a08" ${FONT}>${plaque}</text></g>
  <g>
    <path d="M2 168 L22 168 L22 196 L2 196 L10 182Z" fill="${f2}" stroke="#2a1a0a" stroke-opacity=".5"/><path d="M248 168 L228 168 L228 196 L248 196 L240 182Z" fill="${f2}" stroke="#2a1a0a" stroke-opacity=".5"/>
    <path d="M22 196 L30 202 L30 196Z M228 196 L220 202 L220 196Z" fill="#2a1a0a" opacity=".55"/>
    <rect x="18" y="162" width="214" height="34" rx="3" fill="url(#cf-ribbon-${key})" stroke="#2a1a0a" stroke-opacity=".55"/>
    <rect x="18" y="165" width="214" height="2" fill="#fff" opacity=".35"/>
    <text x="125" y="186" text-anchor="middle" font-size="${nameSize}" fill="#fffaf0" stroke="#2a1a0a" stroke-opacity=".55" stroke-width="3" paint-order="stroke" ${FONT}>${name}</text>
  </g>
  <text x="125" y="216" text-anchor="middle" font-size="12" fill="#8a7350" letter-spacing="1" ${FONT}>필요한 자원</text>
  ${tokens}
  ${lower}
  </svg>`;
}

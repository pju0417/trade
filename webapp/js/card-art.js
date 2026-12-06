// v2 시설·정책 카드. 그림은 로컬 WebP, 글자와 비용은 현재 게임 상태로 그린다.
const INK = {
  wheat: '#765021', banana: '#365740', fuel: '#78472e', ore: '#694a4c',
  machine: '#36536b', electronics: '#554767', policy: '#285853',
};
const POLICY_ART = ['pact', 'farmlab', 'park', 'green', 'fair', 'aidhub'];
const TIER = ['', 'I', 'II', 'III'];
const resourceImage = (key) => new URL(`../assets/resources/${key}.png`, import.meta.url).href;
const escape = (value) => String(value).replace(/[&<>"]/g, (ch) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

function painting(card) {
  let file;
  if (card.kind === 'policy') {
    file = POLICY_ART.includes(card.key) ? card.key : 'pact';
  } else {
    const good = Object.hasOwn(INK, card.prod) && card.prod !== 'policy' ? card.prod : 'wheat';
    const tier = TIER[card.tier] ? card.tier : 1;
    file = `${good}-${tier}`;
  }
  return new URL(`../assets/cards/${file}.webp`, import.meta.url).href;
}

export function cardArt(card) {
  return `<svg class="vc-svg" viewBox="0 0 120 84" aria-hidden="true" focusable="false">
    <image href="${painting(card)}" width="120" height="84" preserveAspectRatio="xMidYMid slice"/>
  </svg>`;
}

function costToken(resource, amount, missing, x, label) {
  const gold = resource === 'coin';
  const icon = gold
    ? '<circle r="12" fill="#e6b657" stroke="#785328" stroke-width="1.8"/><circle r="8.3" fill="none" stroke="#fff0b0" stroke-width="1.6"/><text y="5" font-size="14" fill="#67431c">G</text>'
    : `<image href="${resourceImage(resource)}" x="-14" y="-14" width="28" height="28"/>`;
  return `<g transform="translate(${x} 261)">
    <title>${escape(label)} ${amount}개${missing ? ` · ${missing}개 모자람` : ''}</title>
    <circle r="19" fill="${missing ? '#f6e2d3' : '#efe3c7'}" stroke="${missing ? '#983c33' : '#bcab89'}" stroke-width="${missing ? 2.2 : 1}"/>
    ${icon}
    <g transform="translate(13 12)">
      <circle r="10" fill="${missing ? '#9b372e' : '#343e37'}" stroke="#fff6e5" stroke-width="1.4"/>
      <text y="5" font-size="15" fill="white">${amount}</text>
    </g></g>`;
}

function costRow(card, label) {
  const cost = Object.entries(card.price || card.cost || {}).filter(([, amount]) => amount > 0);
  if (card.coins) cost.push(['coin', card.coins]);
  if (!cost.length) return '<text x="125" y="266" font-size="17" fill="#675940">무료</text>';
  const gap = Math.min(45, 192 / Math.max(1, cost.length - 1));
  return cost.map(([resource, amount], i) => {
    const x = 125 + (i - (cost.length - 1) / 2) * gap;
    const missing = resource === 'coin' ? card.coins_short : card.missing?.[resource];
    return costToken(resource, amount, missing, x, resource === 'coin' ? '금화' : label(resource));
  }).join('');
}

export function cardFace(card, { label = (resource) => resource } = {}) {
  const policy = card.kind === 'policy';
  const ink = INK[policy ? 'policy' : card.prod] || INK.wheat;
  const type = policy ? '정책' : `시설 ${TIER[card.tier] || 'I'}`;
  const effect = policy
    ? `<foreignObject x="17" y="293" width="216" height="48"><div xmlns="http://www.w3.org/1999/xhtml" class="cf-text">${escape(card.text || '')}</div></foreignObject>`
    : `<text x="91" y="323" font-size="17" fill="#fff7e7">라운드마다</text>
       <circle cx="151" cy="317" r="16" fill="#fff1d5"/>
       <image href="${resourceImage(card.prod)}" x="138" y="304" width="26" height="26"/>
       <text x="184" y="324" font-size="22" fill="#fff7e7">+1</text>`;
  return `<svg class="cf" viewBox="0 0 250 350" aria-hidden="true" focusable="false" text-anchor="middle" font-family="Jua, 'Malgun Gothic', sans-serif">
    <rect x="1" y="1" width="248" height="348" rx="13" fill="#f8f1e2" stroke="#72624d" stroke-width="1.5"/>
    <rect x="5.5" y="5.5" width="239" height="339" rx="9" fill="none" stroke="#c4af8a"/>
    <image href="${painting(card)}" x="10" y="10" width="230" height="166" preserveAspectRatio="xMidYMid slice" style="clip-path:inset(0 round 5px) fill-box"/>
    <rect x="10" y="10" width="230" height="166" rx="5" fill="none" stroke="#bca783"/>
    <g transform="translate(34 33)">
      <circle r="20" fill="#f6e9c8" stroke="#816c46" stroke-width="1.4"/>
      <circle r="16.8" fill="none" stroke="#c4a974"/>
      <text x="-3" y="7" font-size="22" fill="#392f24">${escape(card.points)}</text>
      <text x="8" y="6" font-size="10" fill="#56432c">점</text>
    </g>
    <rect x="167" y="16" width="66" height="21" rx="6" fill="${ink}" stroke="#e4d2ac"/>
    <text x="200" y="32" font-size="15" fill="#fff9e9">${type}</text>
    <text x="125" y="207" font-size="${String(card.name).length > 8 ? 21 : 25}" fill="#302f28">${escape(card.name)}</text>
    <path d="M24 230h45m112 0h45" fill="none" stroke="#c4af8a" stroke-linecap="round"/>
    <text x="125" y="235" font-size="14" fill="#68573e">필요한 자원</text>
    ${costRow(card, label)}
    <rect x="10" y="289" width="230" height="51" rx="6" fill="${ink}"/>
    <path d="M17 293h216" stroke="#f6e7cb" stroke-opacity=".4" stroke-width=".8"/>
    ${effect}
  </svg>`;
}

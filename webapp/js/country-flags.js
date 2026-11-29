import { esc } from './dom.js';

// The map colors carry over to selected country buttons.
const colors = {
  Tropia: '#b9e08c', Grainia: '#f0d27a', Oilia: '#f4a978',
  Mechania: '#9fc7e0', Mineria: '#e8a3a0', Technia: '#a9d8b8',
  Novia: '#f5b6c4', Agrea: '#9fd6cf', Ferria: '#c3b6d9',
};

export const countryColor = (country) => Object.hasOwn(colors, country) ? colors[country] : '#ccc';

// Every flag is paired with a visible country name.
export function countryFlag(country) {
  if (!Object.hasOwn(colors, country)) return '';
  const src = new URL(`../assets/flags/${country.toLowerCase()}.png`, import.meta.url);
  return `<img class="country-flag" src="${esc(src)}" alt="" width="27" height="18">`;
}

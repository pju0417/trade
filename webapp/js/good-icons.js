const resourceGoods = new Set(['wheat', 'banana', 'fuel', 'ore', 'machine', 'electronics']);
const genericGood = '<path d="m3 7 9-5 9 5v11l-9 4-9-4Zm0 0 9 5 9-5m-9 5v10"/>';

export function goodIcon(good, className = '') {
  let art = genericGood;
  if (resourceGoods.has(good)) {
    const src = new URL(`../assets/resources/${good}.png`, import.meta.url);
    art = `<image href="${src}" width="24" height="24"/>`;
  }
  // The map's SVG trade packets also use the artwork inside this SVG.
  return `<svg class="resource-icon ${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${art}</svg>`;
}

// Port symbols inherit the same color and size as the surrounding UI glyphs.
const symbols = {
  ship: 'ship', control: 'control', compass: 'compass', market: 'market',
  trade: 'exchange', invest: 'invest', goals: 'goals', log: 'log',
  result: 'result', finished: 'result', news: 'news', listing: 'listing', trading: 'trading',
};
const ui = {
  coin: '<circle cx="12" cy="12" r="9" fill="#e9c46a" stroke="#8a6a1f"/><circle cx="12" cy="12" r="6" stroke="#8a6a1f"/><path d="M12 8v8M10 10h3.5a1.5 1.5 0 0 1 0 3H10" stroke="#8a6a1f"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4m8-4v4M8 14h2m4 0h2m-8 3h2"/>',
  warn: '<path d="M12 3 2 20h20Z"/><path d="M12 10v4m0 3v.5"/>',
  mail: '<rect x="3" y="6" width="18" height="13" rx="1.5"/><path d="m3 7 9 6 9-6"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
  cross: '<path d="M6 6l12 12M18 6 6 18"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  ai: '<rect x="5" y="8" width="14" height="11" rx="2"/><path d="M12 8V4m-3 9h.01M15 13h.01M9 16h6"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4Zm4 3a2 2 0 0 0 4 0"/>',
  sound: '<path d="M4 9h4l5-4v14l-5-4H4Z"/><path d="M16 9a4 4 0 0 1 0 6m2.5-8.5a7.5 7.5 0 0 1 0 11"/>',
  mute: '<path d="M4 9h4l5-4v14l-5-4H4Z"/><path d="m16 9 5 6m0-6-5 6"/>',
  badge: '<circle cx="12" cy="9" r="6"/><path d="m8.5 14-2 7 5.5-3 5.5 3-2-7M12 6l1 2h2l-1.5 1.5.5 2-2-1-2 1 .5-2L9 8h2Z"/>',
  replay: '<path d="M4 12a8 8 0 1 0 2.5-5.8M4 4v5h5"/><path d="m10 9 5 3-5 3Z"/>',
  happy: '<circle cx="12" cy="12" r="9"/><path d="M8 14c1 2 2.5 3 4 3s3-1 4-3M9 9.5v.5m6-.5v.5"/>',
  neutral: '<circle cx="12" cy="12" r="9"/><path d="M8.5 15h7M9 9.5v.5m6-.5v.5"/>',
  sad: '<circle cx="12" cy="12" r="9"/><path d="M8 17c1-2 2.5-3 4-3s3 1 4 3M9 9.5v.5m6-.5v.5"/>',
};
export function uiIcon(name, className = '') {
  if (Object.hasOwn(symbols, name)) {
    const src = new URL(`../assets/marks/${symbols[name]}.png`, import.meta.url);
    return `<span class="ui-icon game-symbol ${className}" style="--symbol:url('${src}')" aria-hidden="true"></span>`;
  }
  return `<svg class="ui-icon ${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${ui[name] || ui.bell}</svg>`;
}

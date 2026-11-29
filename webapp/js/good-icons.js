// Original inline vector symbols, shared by the atlas and action panels.
const paths = {
  wheat: '<path d="M12 22V4m0 5C5 9 5 3 5 3s7 0 7 6Zm0 6c-7 0-7-6-7-6s7 0 7 6Zm0-3c7 0 7-6 7-6s-7 0-7 6Zm0 7c7 0 7-6 7-6s-7 0-7 6Z"/>',
  banana: '<path d="M4 4c2 10 8 14 16 8-1 8-13 12-17 2C1 10 2 7 4 4Zm0 0 2-2m12 10 3-2"/>',
  fuel: '<path d="M7 5h9v16H5V7a2 2 0 0 1 2-2Zm1 0V2h6v3M8 9h5m3 0 3 3v6c0 3 3 3 3 0v-7l-3-4"/>',
  ore: '<path d="m3 16 5-11 9-2 5 11-7 8-10-2Zm5-11 4 8 5-10M3 16l9-3 10 1m-10-1 3 9"/>',
  machine: '<path d="m9 3 6 0 1 4 4 1 2 5-3 3-1 5-6 1-3-4-4-1-3-5 3-4 4-1Z"/><circle cx="12" cy="12" r="4"/>',
  electronics: '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M9 6h6M9 9h6m-6 3h6m-6 3h6m-4 4h2"/>',
};
export function goodIcon(good, className = '') {
  return `<svg class="resource-icon ${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${paths[good] || '<path d="m3 7 9-5 9 5v11l-9 4-9-4Zm0 0 9 5 9-5m-9 5v10"/>'}</svg>`;
}

// Port symbols inherit the same color and size as the surrounding UI glyphs.
const symbols = {
  ship: 'ship', control: 'control', compass: 'compass', market: 'market',
  trade: 'exchange', invest: 'invest', goals: 'goals', log: 'log',
  result: 'result', finished: 'result', news: 'news', listing: 'listing', trading: 'trading',
};
const ui = {
  coin: '<circle cx="12" cy="12" r="9" fill="#e9c46a" stroke="#8a6a1f"/><circle cx="12" cy="12" r="6" stroke="#8a6a1f"/><path d="M12 8v8M10 10h3.5a1.5 1.5 0 0 1 0 3H10" stroke="#8a6a1f"/>',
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

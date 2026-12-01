// Run: node webapp/tests/ui_layout.cjs OUTDIR
// 버튼·패널 겹침 검사(2026-12-02): 화면 크기 6가지 × (보통 게임·연습 항해) × (지도만·시장 창·선장 말풍선)에서
// HUD(재고 막대·메뉴·지구·다이얼·미션·알림·선장)와 지도 조작(확대·나라 막대·거래 표)이 서로 3px 넘게 겹치면 실패.
// 일부러 덮는 것은 뺀다: 창이 지도 조작을 덮는 것, 선장 말풍선, 휴대폰 시장 창(아래 메뉴만 남기고 덮음), 바깥 진행 막대(좌표계가 다름).
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const ROOT = require('path').resolve(__dirname, '../..'); const OUT = process.argv[2]; const fails = [];
const T = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.zip': 'application/zip', '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const SIZES = [[1920, 1080], [1366, 768], [1280, 720], [1024, 768], [768, 1024], [390, 844]];
const COLLECT = () => {
  const out = [];
  const vis = (e) => { if (!e) return false; const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.05) return false; const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2; };
  const add = (name, e) => { if (vis(e) && !e.closest('[hidden]')) { const r = e.getBoundingClientRect(); out.push({ name, r: [r.left, r.top, r.right, r.bottom].map(Math.round) }); } };
  const q = (s) => [...document.querySelectorAll(s)];
  add('top', document.querySelector('#hud-top'));
  add('menu', document.querySelector('#hud-menu'));
  add('globe', document.querySelector('#hud-globe .globe-btn'));
  add('dial', document.querySelector('#hud-turn .turn-dial'));
  add('turnNote', document.querySelector('#hud-turn .turn-note'));
  add('mission', document.querySelector('#hud-mission'));
  q('#toasts .toast').forEach((e, i) => add('toast' + i, e));
  q('#advisor > *').forEach((e, i) => add('adv:' + (e.className || e.tagName).toString().split(' ')[0], e));
  add('window', document.querySelector('#window'));
  add('needBubble', document.querySelector('#need-bubble'));
  const w = document.querySelector('#world');
  for (const d of w.querySelectorAll('div')) {
    const st = d.getAttribute('style') || '';
    if (/right:\s*12px;\s*top:\s*12px/.test(st) && /flex-direction:\s*column/.test(st)) add('zoom', d);
    else if (/^이번 라운드 거래/.test(d.textContent) && /top:\s*172px/.test(st)) add('legend', d);
    else if (/bottom:\s*12px/.test(st) && /overflow-x/.test(st)) add('natBar', d);
    else if (/bottom:\s*72px/.test(st) || (/bottom:\s*78px/.test(st) && /right:\s*12px/.test(st))) add('help', d);
    else if (/left:\s*12px;\s*bottom:\s*78px/.test(st)) add('card', d);
  }
  return out;
};
(async () => {
  const b = await chromium.launch();
  for (const MODE of ['normal', 'tutorial']) {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
  await ctx.route(/^https?:\/\/(?!test\.local)/, (r) => r.abort());
  await ctx.route('http://test.local/**', (route) => { const f = path.join(ROOT, decodeURIComponent(new URL(route.request().url()).pathname)); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return route.fulfill({ status: 404, body: 'nf' }); route.fulfill({ status: 200, body: fs.readFileSync(f), contentType: T[path.extname(f)] || 'application/octet-stream' }); });
  const p = await ctx.newPage();
  if (MODE === 'tutorial') await p.goto('http://test.local/webapp/play.html?local=1&tutorial=1');
  else {
    await p.goto('http://test.local/webapp/play.html?local=1');
    await p.waitForSelector('button[data-act=new]:not([disabled])', { timeout: 120000 });
    await p.fill('input[data-k=seed]', '7'); await p.selectOption('select[data-k=unlock]', 'all'); await p.click('button[data-act=new]');
  }
  const fr = p.frameLocator('iframe[data-country=Tropia]');
  await fr.locator('#intro-screen .intro-start:not([disabled])').click({ timeout: 180000 });
  const skip = fr.locator('[data-adv=tour-skip]'); await skip.waitFor({ timeout: 20000 }).catch(() => {}); if (await skip.count()) await skip.click({ force: true });
  await p.waitForTimeout(800);
  const frame = p.frames().find((f) => f.url().includes('student'));
  const outer = async () => p.evaluate(() => { const o = []; for (const s of ['#bar', '#bar-handle']) { const e = document.querySelector(s); if (e && !e.hidden && getComputedStyle(e).display !== 'none') { const r = e.getBoundingClientRect(); if (r.width > 2 && r.height > 2) o.push({ name: 'outer' + s, r: [r.left, r.top, r.right, r.bottom].map(Math.round) }); } } return o; });
  const report = async (tag) => {
    const els = [...await frame.evaluate(COLLECT), ...await outer()];
    const hits = [];
    for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
      const a = els[i].r, c = els[j].r; const w = Math.min(a[2], c[2]) - Math.max(a[0], c[0]), h = Math.min(a[3], c[3]) - Math.max(a[1], c[1]);
      if (w > 3 && h > 3) hits.push(`${els[i].name}×${els[j].name} ${w}x${h}`);
    }
    const W = +tag.split(' ')[1].split('x')[0];
    const bad = hits.filter((h) => !/outer#|advisor-bubble|^window×(zoom|legend|natBar|help) /.test(h) && !(W <= 700 && /^(top×window|adv:advisor-face×window|globe×window) /.test(h)));
    console.log(`${bad.length ? 'FAIL' : 'PASS'} ${tag} ${bad.join(' | ')}`); if (bad.length) fails.push(tag);
  };
  for (const [W, H] of SIZES) {
    await p.setViewportSize({ width: W, height: H }); await p.waitForTimeout(700);
    if (await fr.locator('[data-adv=close]').count()) await fr.locator('[data-adv=close]').click({ force: true }).catch(() => {});
    if (await fr.locator('#window:not([hidden]) [data-act=close]').count()) await fr.locator('#window [data-act=close]').first().click({ force: true }).catch(() => {});
    await p.waitForTimeout(300);
    await report(`${MODE} ${W}x${H} map`);
    await p.screenshot({ path: `${OUT}/ov-${MODE}-${W}-map.png` });
    await fr.locator('#hud-menu button[data-win=market]').click({ force: true }); await p.waitForTimeout(400);
    await report(`${MODE} ${W}x${H} market`);
    await p.screenshot({ path: `${OUT}/ov-${MODE}-${W}-market.png` });
    // captain bubble open
    const face = fr.locator('#advisor .advisor-face, #advisor button').first();
    if (await face.count()) { await face.click({ force: true }).catch(() => {}); await p.waitForTimeout(400); await report(`${MODE} ${W}x${H} market+captain`); await p.screenshot({ path: `${OUT}/ov-${MODE}-${W}-captain.png` }); }
  }
  await ctx.close();
  }
  await b.close();
  console.log(fails.length ? `FAILED: ${fails.length}` : 'all checks passed');
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error('FAIL', e.message.split(String.fromCharCode(10))[0]); process.exit(1); });

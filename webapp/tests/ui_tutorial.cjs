// Run: node webapp/tests/ui_tutorial.cjs OUTDIR
// 연습 항해(play.html?tutorial=1)와 기능 차례로 열기(js/unlock.js)를 확인한다(2026-12-02).
// T1 1라운드 판매 등록 메뉴 = 시장·목표·기록(협상·계약·지구촌·경영 없음), 지구 숨김
// T2 1라운드 투자 단계에 경영이 열리고 선장이 '새 기능' 소개를 저절로 연다
// T2b 협상만 하는 수업은 1라운드 거래 단계에 협상이 열린다(2026-12-04)
// T3 2라운드에 협상·계약이 열리고 '새' 표시, 3라운드에 지구촌·지구가 열린다
// T4 미션 체크(내놓기·사기·투자·계약·지구 보기·구호·은행)가 실제 행동으로 켜진다
// T5 4라운드가 되면 '연습 항해 끝' 화면이 뜬다. T6 페이지 오류 없음
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '../..');
const OUT = process.argv[2];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.wasm': 'application/wasm', '.zip': 'application/zip', '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const fails = [];
let page = null;
const check = (name, ok, info = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${info}`); if (!ok) fails.push(name); };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 } });
  await ctx.route(/^https?:\/\/(?!test\.local)/, (r) => r.abort());
  await ctx.route('http://test.local/**', (route) => {
    const f = path.join(ROOT, decodeURIComponent(new URL(route.request().url()).pathname));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return route.fulfill({ status: 404, body: 'nf' });
    route.fulfill({ status: 200, body: fs.readFileSync(f), contentType: TYPES[path.extname(f)] || 'application/octet-stream' });
  });
  const p = await ctx.newPage(); page = p;
  const errs = [];
  p.on('pageerror', (e) => errs.push('page:' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push('console:' + m.text()); });
  await p.goto('http://test.local/webapp/play.html?local=1&tutorial=1');
  const fr = p.frameLocator('iframe[data-country=Tropia]');
  await fr.locator('#intro-screen .intro-start:not([disabled])').click({ timeout: 180000 });
  // T8 선장 첫 안내: 설명하는 창이 실제로 열린다(정산 달력 → 시장 → 목표), 끝나면 시장으로 돌아간다
  await fr.locator('[data-adv=tour-next]').waitFor({ timeout: 20000 });
  const seenWins = [];
  for (let i = 0; i < 10 && await fr.locator('[data-adv=tour-next]').count(); i++) {
    const w = await fr.locator('#window').evaluate((e) => (e.hidden ? '' : (e.className.match(/win-(\w+)/) || [])[1] || '?'));
    seenWins.push(w || '-');
    if (i === 2) await p.screenshot({ path: `${OUT}/t8-tour-calendar.png` });
    await fr.locator('[data-adv=tour-next]').click({ force: true });
    await p.waitForTimeout(250);
  }
  const afterTour = await fr.locator('#window').evaluate((e) => (e.hidden ? '' : (e.className.match(/win-(\w+)/) || [])[1]));
  check('T8 tour opens each window', seenWins.join(',') === '-,-,calendar,market,goals,-,-' && afterTour === 'market', `${seenWins.join(',')} → ${afterTour}`);
  const closeCards = async () => { await p.waitForTimeout(500); while (await fr.locator('.fun-card [data-fun=close]').count()) { await fr.locator('.fun-card [data-fun=close]').first().click(); await p.waitForTimeout(200); } };
  const menu = async () => (await fr.locator('#hud-menu button[data-win]').evaluateAll((bs) => bs.map((x) => x.dataset.win))).join(',');
  const done = async () => (await fr.locator('.tut-list li.done').count());
  const closeAdvisor = async () => { if (await fr.locator('[data-adv=close]').count()) await fr.locator('[data-adv=close]').click({ force: true }); };
  const ready = async (phaseText) => {
    await closeAdvisor();
    await fr.locator('.turn-dial').click({ force: true });
    await fr.locator('#hud-top', { hasText: phaseText }).waitFor({ timeout: 30000 });
    await closeCards();
  };
  await closeAdvisor();
  // R1 판매 등록
  const m1 = await menu();
  check('T1 r1 menu', m1 === 'market,goals,log', m1);
  check('T1 globe hidden', await fr.locator('#hud-globe').isHidden());
  check('T4 mission panel', await fr.locator('.tut-panel').isVisible());
  // 위쪽 라운드 표시를 누르면 정산 달력 창(9라운드 표 + 바로 다음 정산 하나만)
  await fr.locator('#hud-top button.res.turn').click({ force: true });
  await p.waitForTimeout(400);
  const cal = (await fr.locator('#window').innerText()).replace(/\s+/g, ' ');
  const rounds = await fr.locator('#window .deadlines .dl-text').evaluateAll((xs) => [...new Set(xs.map((x) => x.closest('li').dataset.round))]);
  check('T7 round label opens calendar', cal.includes('정산 달력') && (await fr.locator('#window .settle-cal').count()) === 1, cal.slice(0, 60));
  check('T7 only the next settlement', rounds.length === 1, JSON.stringify(rounds));
  await p.screenshot({ path: `${OUT}/t7-calendar.png` });
  if (await fr.locator('#hud-top .settle-chip').count()) {
    await fr.locator('#hud-menu button[data-win=market]').click();
    await fr.locator('#hud-top .settle-chip').click({ force: true });
    await p.waitForTimeout(300);
    check('T7 settle chip opens calendar', (await fr.locator('#window .settle-cal').count()) === 1);
  }
  await p.screenshot({ path: `${OUT}/t1-r1-listing.png` });
  await ready('거래');
  check('T2b r1 trading opens trade (nego)', (await menu()).includes('trade'), await menu());
  // R1 거래: 시세판에서 연료를 내놓은 값으로 부르면 바로 산다(협상만 하는 거래)
  if (!(await fr.locator('#window.win-market:not([hidden])').count())) await fr.locator('#hud-menu button[data-win=market]').click();
  await fr.locator('[data-act=mgood][data-good=fuel]').click();
  await fr.locator('#window button[data-act=bid]').first().click();
  await p.waitForTimeout(800);
  check('T4 buy done', (await done()) === 1);
  await ready('투자');
  // R1 투자: 경영 열림 + 선장 소개
  const m2 = await menu();
  check('T2 invest opens', m2.includes('invest') && m2.includes('trade'), m2);
  await p.waitForTimeout(800);
  const intro = (await fr.locator('.advisor-bubble').count()) ? await fr.locator('.advisor-bubble').innerText() : '';
  check('T2 captain intro', intro.includes('새 기능'), intro.replace(/\s+/g, ' ').slice(0, 80));
  await p.screenshot({ path: `${OUT}/t2-r1-invest.png` });
  await closeAdvisor();
  await fr.locator('#window button[data-act=invest]').first().click();
  await p.waitForTimeout(800);
  check('T4 invest done', (await done()) === 2);
  await ready('2라운드');
  // R2 판매 등록: 협상·계약 열림
  const m3 = await menu();
  check('T3 r2 trade+deals', m3.includes('trade') && m3.includes('deals') && !m3.includes('globe'), m3);
  check('T3 fresh mark', (await fr.locator('#hud-menu button[data-win=deals] .badge').count()) === 1); // 새로 열린 계약: '새' 또는 계약 장수(숫자가 '새'보다 먼저)
  await p.screenshot({ path: `${OUT}/t3-r2-listing.png` });
  await closeAdvisor();
  await fr.locator('#hud-menu button[data-win=deals]').click();
  await fr.locator('#window button[data-act=take]').first().click();
  await p.waitForTimeout(800);
  check('T4 contract done', (await done()) === 1);
  await ready('거래');
  await ready('투자');
  await ready('3라운드');
  const r3sell = async () => { // R3 거래: AI가 보낸 사기 제안에 판다
    if (!(await fr.locator('#window.win-market:not([hidden])').count())) await fr.locator('#hud-menu button[data-win=market]').click();
    for (const g of ['banana', 'wheat']) {
      await fr.locator(`[data-act=mgood][data-good=${g}]`).click(); await p.waitForTimeout(300);
      const btn = fr.locator('.ai-offer button[data-act=respond][data-acc="1"]').first();
      if (await btn.count()) { await btn.click(); await p.waitForTimeout(800); return true; }
    }
    return false;
  };
  // R3: 지구촌
  const m4 = await menu();
  check('T3 r3 globe', m4.includes('globe'), m4);
  check('T3 globe shown', await fr.locator('#hud-globe').isVisible());
  await closeAdvisor();
  await fr.locator('#hud-globe .globe-btn').click({ force: true });
  await p.waitForTimeout(500);
  await fr.locator('#window button[data-act=donate-cash]').first().click();
  await p.waitForTimeout(800);
  check('T4 globe+aid done', (await done()) === 1, String(await done()));
  await p.screenshot({ path: `${OUT}/t4-r3-globe.png` });
  await ready('거래');
  check('T4 sold to an AI offer', (await r3sell()) && (await done()) === 2, String(await done()));
  await ready('투자');
  await p.waitForTimeout(500);
  check('T3 bank shown', (await fr.locator('#window').innerText()).includes('은행 대출'));
  check('T4 bank done', (await done()) === 3, String(await done()));
  await closeAdvisor();
  await fr.locator('.turn-dial').click({ force: true });
  await fr.locator('#tut-end:not([hidden]) .tut-card').waitFor({ timeout: 30000 });
  const endText = (await fr.locator('#tut-end').innerText()).replace(/\s+/g, ' ');
  check('T5 end screen', endText.includes('연습 항해 끝') && endText.includes('6/7') && endText.includes('제안서'), endText.slice(0, 80));
  await p.screenshot({ path: `${OUT}/t5-end.png` });
  check('T6 no errors', errs.length === 0, JSON.stringify(errs.slice(0, 3)));
  await b.close();
  console.log(fails.length ? `FAILED: ${fails.join(', ')}` : 'all checks passed');
  process.exit(fails.length ? 1 : 0);
})().catch(async (e) => { console.error('FAIL', e.message.split('\n')[0]); if (page) await page.screenshot({ path: `${OUT}/fail.png` }).catch(() => {}); process.exit(1); });

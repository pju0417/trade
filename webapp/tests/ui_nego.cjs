// Run: node webapp/tests/ui_nego.cjs OUTDIR [W H]
// Student screen staging (play.html, seed 7, Tropia, trading phase of round 1):
//   market rows: one row per (seller, good, generation, price) — the engine keeps every listing as its own order
//   citizens' request card + bubble over our capital when something is short at settlement
//   round 2: a merged row buys 2 across its orders
//   round 3 listing: request board (AI countries' wants) in the sell tab
//   negotiation table: partner chips, method buttons, an offer to an AI country gets the envoy's answer on the table
// Prints PASS/FAIL per check, exits 1 on any failure.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '../..');
const [OUT, W, H] = [process.argv[2] || '.', Number(process.argv[3] || 1280), Number(process.argv[4] || 860)];
const T = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.zip': 'application/zip', '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`); if (!ok) failed++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: W, height: H } });
  await ctx.route(/^https?:\/\/(?!test\.local)/, (r) => r.abort());
  await ctx.route('http://test.local/**', (route) => { const f = path.join(ROOT, decodeURIComponent(new URL(route.request().url()).pathname)); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return route.fulfill({ status: 404, body: 'nf' }); route.fulfill({ status: 200, body: fs.readFileSync(f), contentType: T[path.extname(f)] || 'application/octet-stream' }); });
  const p = await ctx.newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://test.local/webapp/play.html?local=1');
  await p.waitForSelector('button[data-act=new]:not([disabled])', { timeout: 120000 });
  await p.fill('input[data-k=seed]', '7'); await p.selectOption('select[data-k=unlock]', 'all'); await p.click('button[data-act=new]'); // 기능을 모두 연 채로 본다(차례로 열기는 ui_tutorial.cjs)
  await p.waitForSelector('#bar-handle:not([hidden])', { timeout: 60000 }); await p.click('#bar-handle');
  const fr = p.frameLocator('iframe[data-country=Tropia]');
  await fr.locator('#intro-screen .intro-start:not([disabled])').click({ timeout: 90000 }); // 처음 들어올 때 전체 화면 나라 소개(지도 준비되면 켜짐)
  await fr.locator('[data-adv=tour-skip]').click({ timeout: 60000 });
  const closeCards = async () => { while (await fr.locator('.fun-card [data-fun=close]').count()) { await fr.locator('.fun-card [data-fun=close]').first().click(); await p.waitForTimeout(200); } };
  // listing → trading
  const t = await p.textContent('#bar b'); await p.click('#bar button[data-act=adv]');
  await p.waitForFunction((t) => document.querySelector('#bar b').textContent !== t, t, { timeout: 30000 });
  await p.waitForTimeout(1500); await closeCards();
  if (await fr.locator('[data-adv=close]').count()) await fr.locator('[data-adv=close]').click().catch(() => {});
  // market: no two rows with the same seller and price under one good
  const dup = await fr.locator('#window').evaluate((w) => {
    let d = 0;
    for (const ul of w.querySelectorAll('ul.rows')) {
      const seen = new Set();
      for (const li of ul.querySelectorAll('li.row')) { const k = (li.querySelector('.name b')?.textContent || '') + '|' + (li.querySelector('.name small')?.textContent.replace(/\d+개 판매 중/, '') || '') + '|' + (li.querySelector('.price')?.firstChild?.textContent || ''); if (seen.has(k)) d++; seen.add(k); }
    }
    return d;
  });
  // full-screen market with a goods shelf; a tile shows only that good
  const box = await fr.locator('#window.win-market').boundingBox(), vw = W;
  check('market fills the screen', box && box.width > vw * 0.75, box ? `${Math.round(box.width)} of ${vw}px` : 'no window');
  check('goods shelf has 6 tiles', (await fr.locator('.mk-shelf [data-act=mgood]').count()) === 6);
  await fr.locator('[data-act=mgood][data-good=machine]').click(); await p.waitForTimeout(300);
  const onlyMachine = await fr.locator('.mk-main .mk-col.buy .row:not(.empty) .price').count() === 0 || (await fr.locator('.mk-head h3').innerText()) === '기계';
  check('clicking 기계 shows the machine page', (await fr.locator('.mk-head h3').innerText()) === '기계' && onlyMachine);
  await fr.locator('[data-act=mgood][data-good=banana]').click(); await p.waitForTimeout(300);
  // pollution globe in the top right (clean at round 1)
  const globe = await fr.locator('#hud-globe .globe-btn').getAttribute('aria-label').catch(() => '');
  check('pollution globe in the top right', /지구 오염/.test(globe || ''), globe);
  check('market: one row per seller, generation and price', dup === 0, `${dup} duplicate row(s)`);
  await p.screenshot({ path: `${OUT}/nego-market.png` });
  // negotiation table
  await fr.locator('#hud-menu button[data-win=trade]').click(); await p.waitForTimeout(400);
  check('negotiation table with seats and trays', (await fr.locator('.nego-table .tray').count()) >= 3 && (await fr.locator('.nego-seats .seat').count()) === 2);
  await fr.locator('.nego-pick button[data-to=Grainia]').click(); await p.waitForTimeout(200);
  await fr.locator('.nego-kind button[data-kind=buy]').click(); await p.waitForTimeout(200);
  const hidden = await fr.locator('.tray.offer-give').evaluate((e) => e.hidden);
  check('method "사기" hides the give tray', hidden);
  await fr.locator('select[data-k="of-get-good"]').selectOption('wheat');
  await fr.locator('input[data-k="of-cash"]').fill('2');
  await fr.locator('button[data-act=offer]').click(); await p.waitForTimeout(800);
  const reply = (await fr.locator('.nego-reply').count()) ? await fr.locator('.nego-reply').innerText() : '';
  check('AI envoy answers on the table', /그레니아/.test(reply), reply.replace(/\s+/g, ' '));
  await p.screenshot({ path: `${OUT}/nego-table.png` });
  // round 2 trading (seed 7): Agrea, Grainia list bananas at 7G in several orders
  for (let k = 0; k < 3; k++) { const t = await p.textContent('#bar b'); await p.click('#bar button[data-act=adv]'); await p.waitForFunction((t) => document.querySelector('#bar b').textContent !== t, t, { timeout: 30000 }); await p.waitForTimeout(600); await closeCards(); }
  await p.waitForTimeout(800); await closeCards();
  if (await fr.locator('[data-adv=close]').count()) await fr.locator('[data-adv=close]').click().catch(() => {});
  if (!(await fr.locator('#window.win-market:not([hidden])').count())) await fr.locator('#hud-menu button[data-win=market]').click();
  // 시세판 흥정(협상만 하는 거래): 합쳐진 줄에 1G를 부르면 AI가 반대 가격, 그 값에 2개 사기
  await fr.locator('[data-act=mgood][data-good=banana]').click(); await p.waitForTimeout(300);
  const merged = fr.locator('button[data-act=bid][data-oids*=","]').first();
  if (await merged.count()) {
    const oid = await merged.getAttribute('data-oid'), cash0 = await fr.locator('#hud-top .money b').innerText();
    await fr.locator(`input[data-k="bq-${oid}"]`).fill('2'); await fr.locator(`input[data-k="bp-${oid}"]`).fill('1'); await merged.click(); await p.waitForTimeout(800);
    const rep = (await fr.locator('.bid-reply').first().innerText().catch(() => '')).replace(/\s+/g, ' ');
    check('bid below the price gets a counter offer', /팔게요|못 깎아요/.test(rep), rep);
    await p.screenshot({ path: `${OUT}/nego-bid.png` });
    await fr.locator('.bid-reply button').first().click(); await p.waitForTimeout(800);
    const toast = await fr.locator('#toasts').innerText();
    check('buying at the counter price buys 2 across the merged orders', (await fr.locator('#hud-top .money b').innerText()) !== cash0 && !/안 됐어요/.test(toast), toast.replace(/\s+/g, ' ').slice(0, 100));
  } else check('round 2 market has a merged row (seed 7: Agrea bananas at 7G)', false);
  // round 3 listing (seed 7): AI countries ask for bananas and wheat → request board in the sell tab
  for (let k = 0; k < 2; k++) { const t = await p.textContent('#bar b'); await p.click('#bar button[data-act=adv]'); await p.waitForFunction((t) => document.querySelector('#bar b').textContent !== t, t, { timeout: 30000 }); await p.waitForTimeout(600); await closeCards(); }
  await p.waitForTimeout(800); await closeCards();
  if (await fr.locator('[data-adv=close]').count()) await fr.locator('[data-adv=close]').click().catch(() => {});
  if (!(await fr.locator('#window.win-market:not([hidden])').count())) await fr.locator('#hud-menu button[data-win=market]').click();
  await fr.locator('[data-act=mgood][data-good=banana]').click(); await p.waitForTimeout(300);
  const notes = await fr.locator('.board-note').count();
  check('request board lists AI requests in round 3 listing', notes >= 1, `${notes} request(s)`);
  await p.screenshot({ path: `${OUT}/nego-board.png` });
  // round 3 trading: electronics (students: from round 3) and fuel are due → citizens' request card and capital bubble
  { const t = await p.textContent('#bar b'); await p.click('#bar button[data-act=adv]'); await p.waitForFunction((t) => document.querySelector('#bar b').textContent !== t, t, { timeout: 30000 }); await p.waitForTimeout(800); await closeCards(); }
  if (await fr.locator('[data-adv=close]').count()) await fr.locator('[data-adv=close]').click().catch(() => {});
  const need = (await fr.locator('.toast.need').count()) ? await fr.locator('.toast.need').innerText() : '';
  check('shortage shows the citizens\' request card', /주민들이 기다려요/.test(need) && /개 더/.test(need), need.replace(/\s+/g, ' ').slice(0, 120));
  await p.waitForTimeout(800);
  const bubble = await fr.locator('#need-bubble').evaluate((e) => !e.hidden && !!e.querySelector('.nb-item')).catch(() => false);
  check('bubble over our capital on the map', bubble);
  check('no page errors', !errs.length, errs.join('; '));
  await ctx.close(); await b.close();
  console.log(failed ? `${failed} check(s) failed` : 'all checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('FAIL', e.message.split('\n')[0]); process.exit(1); });

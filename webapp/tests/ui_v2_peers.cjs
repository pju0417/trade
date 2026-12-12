// Run: node webapp/tests/ui_v2_peers.cjs OUTDIR [W H]
// 규칙 v2 학생끼리 게시판(사용자 2026-12-12): 학생 2명(트로피아·그레니아). 그레니아가 게시판에 바나나를 찾는 글을 올리면
// 트로피아 게시판 탭에 그 글이 보이고 '제안 만들기'로 직접 무역 칸이 채워진다 → 제안 → 그레니아가 받은 제안에서 수락.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '../..');
const OUT = process.argv[2];
const W = Number(process.argv[3] || 1280), H = Number(process.argv[4] || 860);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.wasm': 'application/wasm', '.zip': 'application/zip', '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const fail = [];
const check = (ok, what) => { if (!ok) fail.push(what); };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: W, height: H } });
  await ctx.route(/^https?:\/\/(?!test\.local)/, (r) => r.abort());
  await ctx.route('http://test.local/**', (route) => {
    const u = new URL(route.request().url());
    const f = path.join(ROOT, decodeURIComponent(u.pathname));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return route.fulfill({ status: 404, body: 'nf' });
    route.fulfill({ status: 200, body: fs.readFileSync(f), contentType: TYPES[path.extname(f)] || 'application/octet-stream' });
  });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push('page:' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push('console:' + m.text()); });
  await p.goto('http://test.local/webapp/play.html?local=1&rules=v2');
  await p.waitForSelector('button[data-act=new]:not([disabled])', { timeout: 120000 });
  await p.fill('input[data-k=seed]', '7');
  await p.check('input.stu[value=Grainia]');
  await p.click('button[data-act=new]');
  await p.waitForSelector('iframe[data-country]', { timeout: 90000, state: 'attached' }).catch(async (e) => { await p.screenshot({ path: `${OUT}/peers-0-stuck-${W}.png` }); throw e; });
  const show = async (n) => { const t = p.locator(`.play-tabs button[data-country=${n}]`); if (await t.count()) await t.click(); await p.waitForTimeout(800); };
  const enter = async (fr) => {
    await fr.locator('#game:not([hidden]) .turn-dial').waitFor({ timeout: 60000 });
    await fr.locator('#intro-screen .intro-start:not([disabled])').click({ timeout: 90000 });
    await fr.locator('#fun:not([hidden]) .v2-banner').waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});
    await fr.locator('[data-adv=tour-skip]').click({ force: true, timeout: 15000 }).catch(() => {});
    await p.waitForTimeout(800);
    if (await fr.locator('#advisor [data-adv=close]').count()) await fr.locator('#advisor [data-adv=close]').click({ force: true });
    await p.waitForTimeout(500);
  };
  const openSwap = async (fr) => {
    if (!(await fr.locator('#window .v2-tabs').count())) await fr.locator('#hud-menu button[data-win=swap]').click();
    await p.waitForTimeout(500);
  };
  // 그레니아: 바나나 2개를 찾고 밀 2개를 준다는 글
  await show('Grainia');
  const gr = p.frameLocator('iframe[data-country=Grainia]');
  await enter(gr); await openSwap(gr);
  await gr.locator('#window [data-act=v2-tab][data-tab=board]').click(); await p.waitForTimeout(300);
  for (const k of await gr.locator('#window input[data-k^=bd-need-]').evaluateAll((a) => a.filter((i) => Number(i.value) > 0).map((i) => i.dataset.k)))
    for (let i = 0; i < 9; i++) await gr.locator(`#window [data-act=step][data-k=${k}][data-d="-1"]`).click();
  for (let i = 0; i < 2; i++) await gr.locator('#window [data-act=step][data-k=bd-need-banana][data-d="1"]').click();
  for (let i = 0; i < 2; i++) await gr.locator('#window [data-act=step][data-k=bd-give-wheat][data-d="1"]').click();
  await gr.locator('#window [data-act=v2-post]').click(); await p.waitForTimeout(900);
  await gr.locator('#window [data-act=v2-tab][data-tab=board]').click(); await p.waitForTimeout(300);
  check(await gr.locator('#window .v2-post').count() === 1, 'Grainia post shown');
  // 트로피아: 게시판 탭에 그레니아 글 → 제안 만들기
  await show('Tropia');
  const tr = p.frameLocator('iframe[data-country=Tropia]');
  await enter(tr); await openSwap(tr);
  await tr.locator('#window [data-act=v2-tab][data-tab=board]').click(); await p.waitForTimeout(300);
  const peer = tr.locator('#window .v2-peer.help:has([data-to=Grainia])');
  check(await peer.count() === 1, 'Tropia sees Grainia post (can help)');
  check((await peer.innerText()).includes('가치 4까지'), 'peer post shows value cap');
  check((await tr.locator('#window [data-act=v2-tab][data-tab=board]').innerText()).includes('1'), 'board tab badge');
  await p.screenshot({ path: `${OUT}/peers-1-board-${W}.png` });
  await peer.locator('[data-act=v2-peer]').click(); await p.waitForTimeout(400);
  const filled = { give: await tr.locator('#window input[data-k=sw-give-banana]').inputValue().catch(() => ''), get: await tr.locator('#window input[data-k=sw-get-wheat]').inputValue().catch(() => '') };
  console.log('filled', JSON.stringify(filled));
  check(filled.give === '2' && filled.get === '2', 'peer prefill banana 2 ↔ wheat 2');
  await p.screenshot({ path: `${OUT}/peers-2-form-${W}.png` });
  await tr.locator('#window [data-act=v2-offer]').click(); await p.waitForTimeout(800);
  // 나라 목록에 '게시판 글' 표시
  await tr.locator('#window [data-act=v2-back]').click(); await p.waitForTimeout(300);
  check(await tr.locator('#window .v2-nations button[data-to=Grainia] .v2-has.post').count() === 1, 'nation list marks post');
  // 그레니아: 받은 제안에서 수락
  await show('Grainia');
  await gr.locator('#window [data-act=v2-tab][data-tab=got]').click(); await p.waitForTimeout(400);
  const inc = gr.locator('#window .v2-offers li.incoming:has-text("트로피아")');
  check(await inc.count() === 1, 'Grainia got Tropia offer');
  await inc.locator('[data-act=v2-respond][data-acc="1"]').click(); await p.waitForTimeout(800);
  const st = await gr.locator('#hud-top .v2-res[data-r=banana]').innerText().catch(() => '');
  console.log('Grainia banana after:', st.replace(/\s+/g, ' '));
  check(/^\s*3/.test(st), 'Grainia banana 1 → 3');
  await p.screenshot({ path: `${OUT}/peers-3-accepted-${W}.png` });
  check(!errs.length, 'no page errors ' + errs.slice(0, 3));
  await b.close();
  if (fail.length) { console.log('FAIL', fail); process.exit(1); }
  console.log('all checks passed');
})().catch((e) => { console.log('FAIL', e.message.split('\n')[0], fail); process.exit(1); });

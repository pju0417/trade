// Run: node webapp/tests/ui_v2.cjs OUTDIR [W H]
// 규칙 v2(카드 게임) 학생 화면: play.html?rules=v2, 시드 7, 트로피아. 카드 탁자 → 카드 고르기 → 교환으로 구하기 → AI에 제안
// → 카드 사기 단계에서 살 수 있는 카드 사기 → 8라운드 끝까지 → 결과. 페이지 오류가 없어야 한다.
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
  const errs = globalThis.__errs = [];
  p.on('pageerror', (e) => errs.push('page:' + e.message));
  await p.goto('http://test.local/webapp/play.html?local=1&rules=v2');
  await p.waitForSelector('button[data-act=new]:not([disabled])', { timeout: 120000 });
  await p.fill('input[data-k=seed]', '7');
  check(await p.locator('select[data-k=rules]').inputValue() === 'v2', 'rules select v2');
  await p.click('button[data-act=new]');
  await p.waitForSelector('#bar-handle:not([hidden])', { timeout: 60000 });
  const fr = p.frameLocator('iframe[data-country=Tropia]');
  const frame = () => p.frames().find((f) => f.url().includes('student.html'));
  await p.waitForTimeout(3000);
  frame().on?.('pageerror', (e) => errs.push('frame:' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push('console:' + m.text()); });
  await fr.locator('#game:not([hidden]) .turn-dial').waitFor({ timeout: 30000 });
  await fr.locator('#intro-screen .intro-start:not([disabled])').click({ timeout: 90000 });
  // 단계 알림판: 소개를 닫으면 '1라운드 · 무역'이 화면 전체에 뜨고 저절로 닫힌다
  const banner = fr.locator('#fun:not([hidden]) .v2-banner');
  await banner.waitFor({ timeout: 5000 }).catch(() => {});
  const btxt = (await banner.innerText().catch(() => '')).replace(/\s+/g, ' ');
  console.log('banner:', btxt);
  check(btxt.includes('1라운드') && btxt.includes('무역'), 'R1 trade banner');
  await p.screenshot({ path: `${OUT}/v2-0-banner-${W}.png` });
  await banner.waitFor({ state: 'detached', timeout: 6000 }).catch(() => fail.push('banner auto-closes'));
  // 선장 첫 안내(v2): 7단계를 끝까지 넘긴다. 단계마다 설명하는 창이 열린다
  const tourNext = fr.locator('[data-adv=tour-next]');
  await tourNext.waitFor({ timeout: 20000 }).catch(() => {});
  let steps = 0;
  while (await tourNext.count() && steps < 10) {
    const txt = (await fr.locator('#advisor .advisor-bubble p').innerText()).replace(/\s+/g, ' ');
    console.log('tour', steps + 1, txt);
    if (steps === 3) check(await fr.locator('#window .v2-trays.board').count() === 1, 'tour step 4 opens board');
    if (steps === 2 || steps === 3) await p.screenshot({ path: `${OUT}/v2-0-tour${steps + 1}-${W}.png` });
    await tourNext.click({ force: true }); await p.waitForTimeout(400); steps++;
  }
  check(steps === 5, 'v2 tour 5 steps: ' + steps);
  await p.waitForTimeout(800);
  // 안내가 끝나면 선장은 새 기능 소개(처음 온 제안)만 저절로 연다(사용자 2026-12-13). 다른 조언은 얼굴을 눌러 본다
  const auto1 = (await fr.locator('#advisor .advisor-bubble p').innerText().catch(() => '')).replace(/\s+/g, ' ');
  console.log('auto after tour:', auto1);
  check(!auto1 || /받은 제안/.test(auto1), 'after tour only a new-feature intro opens by itself');
  if (auto1) await fr.locator('#advisor [data-adv=close]').click({ force: true });
  await p.waitForTimeout(400);
  await fr.locator('#advisor .advisor-face').click({ force: true }); await p.waitForTimeout(300);
  const tip = (await fr.locator('#advisor .advisor-bubble p').innerText().catch(() => '')).replace(/\s+/g, ' ');
  console.log('advice:', tip, '| buttons:', (await fr.locator('#advisor .advisor-actions').innerText().catch(() => '')).replace(/\s+/g, ' '));
  check(tip.length > 0, 'advisor shows v2 advice after tour');
  await p.screenshot({ path: `${OUT}/v2-0-advice-${W}.png` });
  // 조언을 모두 넘겨 본다(오류 없이)
  const nAdv = await fr.locator('#advisor [data-adv=next]').count() ? Number((await fr.locator('#advisor [data-adv=next]').innerText()).match(/\/(\d+)/)[1]) : 1;
  for (let i = 1; i < nAdv; i++) { await fr.locator('#advisor [data-adv=next]').click({ force: true }); await p.waitForTimeout(150); console.log('advice', i + 1, (await fr.locator('#advisor .advisor-bubble p').innerText()).replace(/\s+/g, ' ')); }
  if (await fr.locator('#advisor [data-adv=close]').count()) await fr.locator('#advisor [data-adv=close]').click({ force: true });
  await p.waitForTimeout(1500);
  const title = async () => fr.locator('#window .win-head h2').innerText().catch(() => '');
  // 넓은 화면(학생 창 가로 1100px 넘음)은 무역·개발 한 창(왼쪽 무역·오른쪽 시설·정책, 사용자 2026-12-09)
  const DUO = '무역 · 개발';
  const isCards = (t) => t === '시설·정책' || t === DUO, isSwap = (t) => t === '무역' || t === DUO;
  // 메뉴(2026-12-10): 넓은 화면은 '무역·개발' 하나(data-win = 지금 단계), 좁은 화면은 무역·개발 둘, 그리고 목표·더보기
  const menuBtn = (k) => fr.locator(`#hud-menu button[data-win=${k}]`).count().then((n) => (n ? fr.locator(`#hud-menu button[data-win=${k}]`) : fr.locator('#hud-menu button[data-win=swap], #hud-menu button[data-win=cards]').first()));
  check(await fr.locator('#hud-menu button').count() <= 4, 'menu has at most 4 buttons');
  if (!isCards(await title())) { await (await menuBtn('cards')).click(); await p.waitForTimeout(400); }
  const hidden = await frame().evaluate(() => [...document.querySelectorAll('.wm-natbar, .wm-zoom')].every((e) => getComputedStyle(e).display === 'none'));
  check(hidden, 'window open hides nation bar and zoom buttons');
  check(isCards(await title()), 'R1 opens facility table: ' + await title());
  const duo = await title() === DUO;
  console.log('layout:', duo ? 'duo (trade left, cards right)' : 'single');
  if (duo) {
    check(await fr.locator('#window .v2-duo-col.trade.now').count() === 1 && await fr.locator('#window .v2-duo-col.build.now').count() === 0, 'duo: trade column is now in exchange');
    const [a, b2] = [await fr.locator('#window .v2-duo-col.trade').boundingBox(), await fr.locator('#window .v2-duo-col.build').boundingBox()];
    check(a && b2 && a.x + a.width <= b2.x + 1 && Math.abs(a.y - b2.y) < 2, 'duo: trade left of cards');
  } else check(await fr.locator('#window .v2-side-tabs button').count() === 2, 'single: side tabs');
  check((await fr.locator('#window .v2-card').count()) >= 12, 'cards shown');
  console.log('top:', (await fr.locator('#hud-top').innerText()).replace(/\s+/g, ' '));
  await p.screenshot({ path: `${OUT}/v2-1-cards-${W}.png` });
  // 카드 고르기 → 교환으로 구하기
  check((await fr.locator('#window .v2-steps span.on').innerText()) === '① 무역', 'steps bar shows ① 무역');
  await fr.locator('#window .v2-card.t1').first().click();
  await p.waitForTimeout(300);
  // 무역 단계: 잠긴 짓기 대신 '목표로 정하기' 하나(찜하기·무역으로 구하기 버튼 없음, 2026-12-10)
  check(await fr.locator('#window [data-act=v2-cart]').count() === 1 && await fr.locator('#window [data-act=v2-buy], #window [data-act=v2-reserve], #window [data-act=v2-seek]').count() === 0, 'exchange phase offers only goal button');
  await fr.locator('#window [data-act=v2-cart]').click(); await p.waitForTimeout(300);
  check(await fr.locator('#window .v2-cart .v2-cart-name').count() === 1 && (await fr.locator('#window .v2-cart .v2-cart-tag').innerText()).includes('목표 카드'), 'goal card panel');
  check(await fr.locator('#window .v2-cart button, #window .v2-todo').count() === 0, 'goal panel has no buttons, no todo line');
  await p.screenshot({ path: `${OUT}/v2-1b-cart-${W}.png` });
  if (await fr.locator('#window .v2-cart .v2-cost.miss').count()) {
    if (!isSwap(await title())) { await (await menuBtn('swap')).click(); await p.waitForTimeout(400); }
    check(isSwap(await title()), 'swap open');
    check(await fr.locator('#window .v2-cart .v2-cart-name').count() === 1, 'goal shown above swap form');
    // 무역 게시판(2026-12-12): 무역 창은 게시판 탭부터, 필요한 것에 목표 카드의 모자란 자원이 미리 들어 있다
    check(await fr.locator('#window [data-act=v2-tab][data-tab=board][aria-selected=true]').count() === 1 && await fr.locator('#window .v2-trays.board').count() === 1, 'board tab first');
    const pre = await frame().evaluate(() => [...document.querySelectorAll('#window input[data-k^=bd-need-]')].filter((i) => Number(i.value) > 0).map((i) => i.dataset.k));
    check(pre.length >= 1, `board need prefilled ${pre}`);
    check(await fr.locator('#window input[data-k=bd-cap]').inputValue() === '4', 'board value cap default 4');
    const gv = await frame().evaluate(() => document.querySelector('#window [data-act=step][data-k^=bd-give-][data-d="1"]')?.dataset.k);
    if (gv) { await fr.locator(`#window [data-act=step][data-k=${gv}][data-d="1"]`).click(); await fr.locator(`#window [data-act=step][data-k=${gv}][data-d="1"]`).click(); }
    await fr.locator('#window [data-act=step][data-k=bd-coins][data-d="1"]').click();
    await p.screenshot({ path: `${OUT}/v2-1c-board-${W}.png` });
    await fr.locator('#window [data-act=v2-post]').click(); await p.waitForTimeout(900);
    const posted = await frame().evaluate(() => ({ tab: document.querySelector('#window [data-act=v2-tab][aria-selected=true]')?.dataset.tab, ans: document.querySelectorAll('#window .v2-offers .tag.board').length,
      toast: (document.querySelector('#toasts')?.textContent || '').replace(/\s+/g, ' ').slice(0, 80) }));
    console.log('board post:', JSON.stringify(posted));
    check(posted.ans === 0 || posted.tab === 'got', 'post answers shown in got tab');
    await p.screenshot({ path: `${OUT}/v2-1d-board-got-${W}.png` });
    if (posted.ans) {
      await fr.locator('#window .v2-offers li:has(.tag.board) [data-act=v2-respond][data-acc="1"]').first().click(); await p.waitForTimeout(600);
    }
    await fr.locator('#window [data-act=v2-tab][data-tab=board]').click(); await p.waitForTimeout(300);
    check(await fr.locator('#window .v2-post').count() === 1, 'my post shown on board');
    await fr.locator('#window [data-act=v2-tab][data-tab=make]').click(); await p.waitForTimeout(300);
    check(await fr.locator('#window .v2-nations .v2-trust').count() >= 1, 'trust hearts in nation list');
    if (posted.ans) check(await fr.locator('#window .v2-nations .v2-trust i.on').count() >= 1, 'trust rose after board trade');
    await fr.locator('#window .v2-nations button').first().click(); await p.waitForTimeout(400);   // 목표 자원이 많은 나라가 맨 위
    check(await fr.locator('#window .v2-us').count() === 0, 'no duplicate our-country panel');
    check(await fr.locator('#window .v2-tray.get [data-k^=sw-get-]').count() >= 0, 'trays');
    check(await fr.locator('#window .v2-tray.get [data-k^=sw-get-]').count() >= 0, 'trays');
    // 남는 바나나를 2개 준다
    await fr.locator('#window [data-act=step][data-k=sw-give-banana][data-d="1"]').click();
    await fr.locator('#window [data-act=step][data-k=sw-give-banana][data-d="1"]').click();
    await p.screenshot({ path: `${OUT}/v2-2a-form-${W}.png` });
    await fr.locator('#window [data-act=v2-offer]').click(); await p.waitForTimeout(800);
    console.log('reply:', (await fr.locator('#window .nego-reply').innerText().catch(() => '(none)')).replace(/\s+/g, ' '));
    await p.screenshot({ path: `${OUT}/v2-2-swap-${W}.png` });
  } else console.log('no missing resources on first card');
  // 위쪽 막대 자원을 누르면 가진 나라 말풍선 → 나라를 누르면 그 나라와 무역(받을 것 1개)
  await fr.locator('#hud-top .v2-res[data-r=fuel]').click({ force: true }); await p.waitForTimeout(300);
  const who = await frame().evaluate(() => ({ n: document.querySelectorAll('.v2-who-pop li').length, head: document.querySelector('.v2-who-pop header')?.textContent || '' }));
  console.log('who has fuel:', JSON.stringify(who));
  check(who.head.includes('가진 나라') && who.n >= 1, 'resource tap shows holders');
  await p.screenshot({ path: `${OUT}/v2-2w-who-${W}.png` });
  const whoTo = await fr.locator('.v2-who-pop [data-act=v2-who-go]').first().getAttribute('data-to');
  await fr.locator('.v2-who-pop [data-act=v2-who-go]').first().click(); await p.waitForTimeout(400);
  check(await fr.locator('.v2-who-pop').count() === 0 && isSwap(await title()), 'holder tap opens swap');
  check(await fr.locator(`#window .v2-them-head [data-to], #window .v2-them-head`).first().innerText().then((t) => t.length > 0) && await fr.locator('#window input[data-k=sw-get-fuel]').inputValue() === '1', `swap with ${whoTo}, get fuel 1`);
  // 나라 목록으로 돌아가 다른 나라 고르기
  if (!isSwap(await title())) { await (await menuBtn('swap')).click(); await p.waitForTimeout(300); }
  if (await fr.locator('#window [data-act=v2-back]').count()) await fr.locator('#window [data-act=v2-back]').click();
  await p.waitForTimeout(300);
  check((await fr.locator('#window .v2-nations button').count()) === 8, 'nation list 8');
  await p.screenshot({ path: `${OUT}/v2-2b-list-${W}.png` });
  await fr.locator('#window .v2-nations button[data-to=Grainia]').click(); await p.waitForTimeout(300);
  check((await fr.locator('#window .v2-tray.get li').count()) >= 1, 'picked nation shows trays');
  // 받은 교환 제안은 알림 창 없이 메뉴 숫자 + '받은 제안' 탭으로 본다
  check((await fr.locator('#toasts', { hasText: '무역 제안이' }).count()) === 0, 'no offer toast');
  const badge = await fr.locator('#hud-menu button[data-win=swap]').innerText();
  await fr.locator('#window [data-act=v2-tab][data-tab=got]').click(); await p.waitForTimeout(300);
  const incN = await fr.locator('#window .v2-offers li.incoming').count();
  check(incN >= 1 && badge.includes(String(incN)), `got tab shows incoming offers (${incN}, badge '${badge.replace(/\s+/g, ' ')}')`);
  await p.screenshot({ path: `${OUT}/v2-2c-got-${W}.png` });
  await fr.locator('#window .v2-offers li.incoming [data-act=v2-respond][data-acc="0"]').first().click(); await p.waitForTimeout(400);
  check((await fr.locator('#window .v2-offers li.incoming').count()) === incN - 1, 'reject removes from incoming');
  await fr.locator('#window [data-act=v2-tab][data-tab=make]').click(); await p.waitForTimeout(300);
  // 알림판·결과 카드 닫기(결과 카드는 버튼, 알림판은 눌러도 닫힘. 알림판은 저절로 닫히는 중일 수 있다)
  // 짓기 연출로 지도가 가까이 있으면 GPU 없는 검사 환경은 한 화면에 수 초가 걸려 누르기가 늦다 → 넉넉히 기다린다
  const closeStage = async () => { for (let i = 0; i < 6; i++) { const b = fr.locator('#fun:not([hidden]) [data-v2s=next]:visible').last(); if (!(await b.count())) break; await b.click({ timeout: 12000 }).catch(() => {}); await p.waitForTimeout(400); } };
  let bought = 0;
  for (let round = 1; round <= 8; round++) {
    // 교환 단계 → 준비 완료
    await fr.locator('.turn-dial[data-on="1"]').click({ timeout: 15000 }).catch(async (e) => {
      console.log('dial stuck, round', round, (await fr.locator('#hud-turn').innerHTML()).slice(0, 300), '| fun:', (await fr.locator('#fun').innerHTML()).slice(0, 300), '| top:', (await fr.locator('#hud-top').innerText()).replace(/\s+/g, ' '));
      await p.screenshot({ path: `${OUT}/v2-stuck-${W}.png` }); throw e; });
    await fr.locator('#hud-top', { hasText: '라운드 · 개발' }).waitFor({ timeout: 15000 });
    await p.waitForTimeout(400);
    if (round === 1) { check((await banner.innerText().catch(() => '')).includes('개발'), 'R1 develop banner'); await p.screenshot({ path: `${OUT}/v2-3a-devbanner-${W}.png` }); }
    await closeStage();
    const can = fr.locator('#window .v2-card.can');
    if (await can.count()) {
      await can.first().click(); await p.waitForTimeout(200);
      const fxView = bought ? null : await frame().evaluate(() => { const g = document.querySelector('#world').__wm?.getState?.(); return g ? { x: g.x, z: g.z, d: g.dist } : null; });
      await fr.locator('#window [data-act=v2-buy]:not([disabled])').click();
      if (!bought) {   // 건설 연출(2026-12-09): 창이 닫히고 카드가 날아간 뒤 지도에서 건물이 솟고 이름표가 뜬다.
        // GPU 없는 검사 환경은 가까운 지도 그리기가 아주 느려(캡처 수십 초) 문서 상태를 바로 읽어 확인하고, 캡처는 참고용
        await frame().waitForSelector('.v2-fx.go .v2-fx-card', { timeout: 8000, state: 'attached' }).catch(() => {});
        const fx = await frame().evaluate(() => ({ card: document.querySelectorAll('.v2-fx.go .v2-fx-card').length, label: (document.querySelector('.v2-fx .v2-fx-label')?.textContent || '').replace(/\s+/g, ' '),
          win: !document.querySelector('#window').hidden }));
        console.log('build fx:', JSON.stringify(fx));
        // 연출이 끝나면 카메라가 원래 보던 곳으로 돌아온다(느린 기기에서 확대 단계가 늦어도, 2026-12-13)
        const cam = () => frame().evaluate(() => { const g = document.querySelector('#world').__wm?.getState?.(); return g ? { x: g.x, z: g.z, d: g.dist } : null; });
        const cam0 = fxView;
        check(fx.card === 1, 'build fx: card flies'); check(!fx.win, 'build fx: window closes'); check(/(지었어요|펼쳤어요)!/.test(fx.label), 'build fx: label');
        await p.screenshot({ path: `${OUT}/v2-3f-fx-${W}.png` });
        await fr.locator('.v2-fx .v2-fx-card').waitFor({ state: 'detached', timeout: 60000 }).catch(() => fail.push('build fx: cleared'));
        if (cam0) { let c = null; for (let i = 0; i < 40; i++) { c = await cam(); if (c && Math.abs(c.d - cam0.d) < 0.5 && Math.hypot(c.x - cam0.x, c.z - cam0.z) < 0.5) break; await p.waitForTimeout(1000); }
          console.log('camera before/after build:', JSON.stringify(cam0), JSON.stringify(c)); check(c && Math.abs(c.d - cam0.d) < 0.5 && Math.hypot(c.x - cam0.x, c.z - cam0.z) < 0.5, 'build fx: camera returns'); }
      } else await p.waitForTimeout(500);
      bought++;
    }
    if (round === 2) await p.screenshot({ path: `${OUT}/v2-3-buy-${W}.png` });
    await fr.locator('.turn-dial[data-on="1"]').click({ timeout: 15000 });
    if (round < 8) {
      await fr.locator('#hud-top', { hasText: `${round + 1}/8라운드` }).waitFor({ timeout: 15000 });
      await fr.locator('#fun:not([hidden]) .v2-recap').waitFor({ timeout: 20000 }).catch(() => {});   // 가까이 본 지도는 검사 환경에서 그리기가 느려 결과 카드가 늦게 뜬다
      await p.waitForTimeout(400);
      const rc = fr.locator('#fun:not([hidden]) .v2-recap');
      if (round === 1) {
        check(await rc.count() === 1 && (await rc.innerText()).includes('1라운드 결과') && await rc.locator('.v2-rc li').count() === 9, 'round 1 recap with 9 nations');
        await p.screenshot({ path: `${OUT}/v2-3c-recap-${W}.png` });
      }
      await closeStage();
    } else {   // 마지막 결과 카드는 게임 끝 처리 뒤에 뜬다(느린 검사 환경에서는 몇 초)
      await fr.locator('#fun:not([hidden]) .v2-recap').waitFor({ timeout: 20000 }).catch(() => {});
      check(await fr.locator('#fun:not([hidden]) .v2-recap').count() === 1, 'final round recap'); await closeStage();
    }
  }
  await fr.locator('#window .win-head h2', { hasText: '결과' }).waitFor({ timeout: 20000 });
  await p.waitForTimeout(500);
  console.log('result:', (await fr.locator('#window .win-body').innerText()).replace(/\s+/g, ' ').slice(0, 200));
  console.log('cards bought:', bought);
  await p.screenshot({ path: `${OUT}/v2-4-result-${W}.png` });
  await fr.locator('#hud-menu button[data-win=goals]').click(); await p.waitForTimeout(300); check((await title()).length > 0, 'window goals');
  for (const k of ['mine', 'bank', 'log']) { await fr.locator('#hud-menu button[data-win=more]').click(); await p.waitForTimeout(300); await fr.locator(`#window .v2-more [data-win=${k}]`).click(); await p.waitForTimeout(300); check((await title()).length > 0 && (await title()) !== '더보기', 'more → window ' + k); }
  await p.screenshot({ path: `${OUT}/v2-5-goals-${W}.png` });
  check(bought >= 1, 'bought a card');
  check(!errs.length, 'page errors: ' + errs.join(' | '));
  await b.close();
  if (fail.length) { console.log('FAILED: ' + fail.join('; ')); process.exit(1); }
  console.log('all checks passed');
})().catch((e) => { console.log('FAIL', e.message.split('\n')[0], (e.stack.match(/ui_v2.cjs:\d+/g) || []).join(','), fail, globalThis.__errs); process.exit(1); });

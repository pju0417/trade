// Run: node webapp/tests/ui_class_v2.cjs OUTDIR [ROUNDS]
// 수업 그대로 해 보기(규칙 v2, 2026-12-13): 교사 화면(host.html, 로컬 서버) + 학생 3명(트로피아·그레니아 넓은 화면, 메카니아 휴대폰 390×844)이
// 한 방에서 8라운드를 끝까지 한다. 진행 방식 '모두 준비하면 넘어감'.
// 학생 행동: 무역 단계에 게시판 글 올리기 → 게시판 답·다른 학생 제안 중 하나 수락 → 준비 완료, 개발 단계에 지을 수 있는 카드 1장 → 준비 완료.
// 단계마다 화면을 찍고 글자 넘침·화면 밖 버튼·가려진 버튼을 자동으로 센다(vis). 결과는 OUTDIR/class.json.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '../..');
const OUT = process.argv[2]; const ROUNDS = Number(process.argv[3] || 8);
fs.mkdirSync(OUT, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.wasm': 'application/wasm', '.zip': 'application/zip', '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };
const STU = { Tropia: [1280, 800], Grainia: [1600, 900], Mechania: [390, 844] };
const log = { issues: [], rounds: [], errors: [] };
const note = (who, what) => { log.issues.push(`${who}: ${what}`); console.log('  !', who, what); };

// 화면 점검: 넘친 글자(잘림 표시 없이 밖으로 나간 것), 화면 밖으로 나간 버튼, 다른 것에 가려진 창 안 버튼, 겹친 HUD 묶음
async function vis(page, who, tag) {
  const r = await page.evaluate(() => {
    const W = innerWidth, H = innerHeight, out = { overflow: [], offscreen: [], covered: [], hudOverlap: [] };
    const shown = (e) => { const s = getComputedStyle(e); if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) === 0) return false; const b = e.getBoundingClientRect(); return b.width > 2 && b.height > 2; };
    const name = (e) => (e.id ? '#' + e.id : '') + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : '') + ' "' + (e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 24) + '"';
    for (const e of document.querySelectorAll('#game *')) {
      if (!shown(e) || e.closest('.world-map canvas, svg')) continue;
      const s = getComputedStyle(e);
      if (e.children.length === 0 && (e.textContent || '').trim() && e.scrollWidth > e.clientWidth + 2 && e.clientWidth > 0 && s.textOverflow !== 'ellipsis' && /hidden|clip/.test(s.overflowX)) out.overflow.push(name(e) + ` ${e.scrollWidth}>${e.clientWidth}`);
      if (e.matches('button, [data-act]') && !e.closest('[hidden]')) {
        const b = e.getBoundingClientRect();
        if (b.right > W + 1 || b.bottom > H + 1 || b.left < -1 || b.top < -1) { const sc = e.closest('.win-body, .scroll, [style*=overflow], .v2-duo-col, .v2-nations, .v2-offers'); if (!sc) out.offscreen.push(name(e) + ` [${Math.round(b.left)},${Math.round(b.top)},${Math.round(b.right)},${Math.round(b.bottom)}]`); }
        else if (e.closest('#window') && b.width > 8) {
          const x = b.left + b.width / 2, y = b.top + b.height / 2;
          let clip = false; for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) { const o = getComputedStyle(a); if (/auto|scroll|hidden/.test(o.overflowY + o.overflowX)) { const r = a.getBoundingClientRect(); if (y < r.top || y > r.bottom || x < r.left || x > r.right) { clip = true; break; } } }
          if (clip) continue;   // 스크롤 칸 밖(스크롤하면 보임)
          const hit = document.elementFromPoint(x, y);
          if (hit && hit !== e && !e.contains(hit) && !hit.contains(e) && !hit.closest('.advisor-dim')) out.covered.push(name(e) + ' ← ' + name(hit));
        }
      }
    }
    const groups = ['#hud-top', '#hud-menu', '#hud-turn', '#advisor .advisor-face, #advisor .advisor-btn', '#hud-globe', '.wm-natbar'].map((q) => [q, document.querySelector(q)]).filter(([, e]) => e && shown(e));
    for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) {
      const a = groups[i][1].getBoundingClientRect(), b = groups[j][1].getBoundingClientRect();
      const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left), oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (ox > 6 && oy > 6) out.hudOverlap.push(`${groups[i][0]} × ${groups[j][0]} (${Math.round(ox)}×${Math.round(oy)})`);
    }
    if (document.documentElement.scrollWidth > W + 1) out.offscreen.push(`page scrolls sideways ${document.documentElement.scrollWidth}>${W}`);
    return out;
  }).catch((e) => ({ err: e.message }));
  for (const k of Object.keys(r)) for (const x of [].concat(r[k]).slice(0, 4)) note(who, `${tag} ${k}: ${x}`);
  return r;
}

const shot = (p, o) => p.screenshot({ ...o, timeout: 120000 }).catch((e) => log.issues.push('screenshot timeout ' + o.path.split('/').pop()));
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1366, height: 900 } });
  await ctx.route(/^https?:\/\/(?!test\.local)/, (r) => r.abort());
  await ctx.route('http://test.local/**', (route) => {
    const f = path.join(ROOT, decodeURIComponent(new URL(route.request().url()).pathname));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return route.fulfill({ status: 404, body: 'nf' });
    route.fulfill({ status: 200, body: fs.readFileSync(f), contentType: TYPES[path.extname(f)] || 'application/octet-stream' });
  });
  const hook = (p, who) => { p.on('pageerror', (e) => log.errors.push(`${who} page: ${e.message}`)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED/.test(m.text())) log.errors.push(`${who} console: ${m.text().slice(0, 200)}`); }); p.on('dialog', (d) => d.accept()); };
  // ── 교사: 수업 만들기
  const host = await ctx.newPage(); hook(host, 'teacher');
  await host.goto('http://test.local/webapp/host.html?local=1');
  await host.waitForSelector('button[data-act=new]:not([disabled])', { timeout: 180000 });
  await host.selectOption('[data-k=rules]', 'v2'); await host.waitForTimeout(300);
  await host.fill('[data-k=rooms]', '1'); await host.selectOption('[data-k=mode]', 'ready');
  for (const box of await host.locator('input.stu').all()) { const v = await box.getAttribute('value'); if ((v in STU) !== await box.isChecked()) await box.click(); }
  await shot(host, {path: `${OUT}/t0-setup.png`, fullPage: true });
  await host.click('button[data-act=new]');
  await host.waitForSelector('.room-card', { timeout: 90000 }); await host.waitForTimeout(800);
  await host.click('button[data-act=sel] >> nth=0'); await host.waitForTimeout(3000);
  const links = await host.evaluate(() => Object.fromEntries([...document.querySelectorAll('a[href*="student.html"]')].map((a) => { const u = new URL(a.href); u.searchParams.set('pin', a.closest('tr').querySelector('.pin').textContent.trim()); return [u.searchParams.get('country'), u.href]; })));
  console.log('links', Object.keys(links));
  await shot(host, {path: `${OUT}/t1-room.png`, fullPage: true });
  // 방 단계는 교사 화면 방 카드에서 읽는다('3R 무역'). 단계가 바뀔 때마다 기록
  const hostKey = async () => (await host.locator('.room-card .room-phase').first().innerText().catch(() => '')).trim();
  const phaseLog = []; let lastKey = '';
  const pollPhase = async () => { const k = await hostKey(); if (k && k !== lastKey) { const why = await host.locator('.room-card .room-phase').first().getAttribute('data-last').catch(() => ''); phaseLog.push(`${new Date().toISOString().slice(11, 19)} ${k} (by ${why})`); lastKey = k; log.phaseLog = phaseLog; } };
  // 이 PC(GPU 없음)에서 3D 지도 3개가 동시에 돌면 화면이 수십 초씩 밀린다 → 지금 조작하는 학생 탭만 깨우고 나머지는 얼려 둔다
  // (얼린 탭은 수업 중 화면을 안 보는 학생과 같다. 깨우면 밀린 메시지를 받아 지금 단계로 따라온다)
  const cdp = {};
  const focus = async (n) => {
    for (const [k, c] of Object.entries(cdp)) if (k !== n) await c.send('Page.setWebLifecycleState', { state: 'frozen' }).catch(() => {});
    await cdp[n].send('Page.setWebLifecycleState', { state: 'active' }).catch(() => {});
    const want = await hostKey(); const m = want.match(/(\d+)R (\S+)/);
    if (m) await S[n].locator('#hud-top', { hasText: `${m[1]}/8라운드 · ${m[2]}` }).waitFor({ timeout: 60000 }).catch(() => note(n, `screen did not catch up to '${want}'`));
    await S[n].waitForTimeout(400);
  };
  // ── 학생 3명 접속
  const S = {};
  for (const [n, [w, h]] of Object.entries(STU)) {
    const p = await ctx.newPage(); hook(p, n); await p.setViewportSize({ width: w, height: h });
    await p.goto(links[n].replace(/^https?:\/\/[^/]+/, 'http://test.local'));
    S[n] = p; cdp[n] = await ctx.newCDPSession(p);
  }
  for (const [n, p] of Object.entries(S)) {
    await p.locator('#game:not([hidden]) .turn-dial').waitFor({ timeout: 120000 }).catch(async (e) => { await shot(p, {path: `${OUT}/stuck-join-${n}.png` }); console.log('join stuck', n, p.url(), (await p.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 300), log.errors.slice(0, 5)); throw e; });
    await shot(p, {path: `${OUT}/s0-intro-${n}.png` });
    await p.locator('#intro-screen .intro-start:not([disabled])').click({ timeout: 120000 });
    await p.waitForTimeout(1500);
    const banner = await p.locator('#fun:not([hidden]) .v2-banner').count();
    if (!banner) note(n, 'no round banner after start');
    await p.locator('#fun:not([hidden]) .v2-banner').waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});
    // 첫 안내를 끝까지 읽는다(첫 학생만 단계마다 찍기)
    for (let i = 0; i < 8; i++) {
      const nx = p.locator('#advisor [data-adv=tour-next]'); if (!(await nx.count())) break;
      if (n === 'Tropia' || n === 'Mechania') { await shot(p, {path: `${OUT}/s1-tour${i + 1}-${n}.png` }); await vis(p, n, `tour${i + 1}`); }
      await nx.click({ force: true }); await p.waitForTimeout(500);
    }
    await p.locator('[data-adv=tour-skip]').click({ force: true, timeout: 2000 }).catch(() => {});
    await p.waitForTimeout(600);
  }
  const closeFun = async (p) => { for (let i = 0; i < 6; i++) { const x = p.locator('#fun:not([hidden]) [data-v2s=next]:visible').last(); if (!(await x.count())) break; await x.click({ timeout: 12000 }).catch(() => {}); await p.waitForTimeout(400); } };
  const closeAdv = async (p, n, tag) => {
    const sk = p.locator('#advisor [data-adv=tour-skip]:visible'); if (await sk.count()) { log.rounds.push({ who: n, tag, tourStillOpen: true }); await sk.click({ force: true }).catch(() => {}); await p.waitForTimeout(400); }
    const open = p.locator('#advisor .advisor-bubble:visible, #advisor [data-adv=close]:visible');
    if (await open.count()) { const txt = (await p.locator('#advisor').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 120); log.rounds.push({ who: n, tag, advisorAutoOpen: txt }); await p.locator('#advisor [data-adv=close]').click({ force: true }).catch(() => {}); await p.waitForTimeout(300); }
  };
  const menu = async (p, win) => { const m = p.locator(`#hud-menu button[data-win=${win}]`); if (await m.count()) { await m.click({ force: true }); await p.waitForTimeout(500); return true; } return false; };
  const openSwap = async (p) => { if (await p.locator('#window .v2-tabs').count()) return true; if (await menu(p, 'swap')) return true; return menu(p, 'cards'); };
  const top = async (p) => (await p.locator('#hud-top').innerText().catch(() => '')).replace(/\s+/g, ' ');

  // 1라운드는 선생님이 넘김(설정 '첫 라운드는 선생님이'): 모두 준비했는데 단계가 그대로면 교사가 '모두 넘기기'
  const teacherNext = async (want) => { await host.waitForTimeout(2500); let k = ''; for (let i = 0; i < 10 && !k; i++) { k = await hostKey(); if (!k) await host.waitForTimeout(300); } if (!k || k.includes(want)) return; const bt = host.locator('button[data-act=advall]'); if (await bt.count()) { await bt.first().click().catch(() => {}); log.rounds.push({ teacherAdvanced: want }); phaseLog.push(`${new Date().toISOString().slice(11, 19)} TEACHER CLICK`); } };
  const poller = setInterval(() => { pollPhase().catch(() => {}); }, 400);
  for (let round = 1; round <= ROUNDS; round++) {
    console.log('round', round);
    // ── 무역 단계
    for (const [n, p] of Object.entries(S)) {
      await focus(n);
      await closeFun(p); await closeAdv(p, n, `R${round} trade`);
      const t0 = await top(p); if (!t0.includes(`${round}/8라운드`) || !t0.includes('무역')) note(n, `R${round} trade: top bar '${t0.slice(0, 60)}'`);
      await openSwap(p);
      await p.locator('#window [data-act=v2-tab][data-tab=board]:visible').first().click({ timeout: 5000, force: true }).catch(async () => { note(n, `R${round} no board tab: window '${(await p.locator('#window').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 100)}'`); await shot(p, { path: `${OUT}/noboard-r${round}-${n}.png` }); });
      await p.waitForTimeout(300);
      if (round === 1 || round === 5) { await shot(p, {path: `${OUT}/r${round}a-board-${n}.png` }); await vis(p, n, `R${round} board`); }
      // 줄 것: 가장 많은 자원 1개(+필요하면)
      const give = await p.evaluate(() => { const a = [...document.querySelectorAll('#window [data-act=step][data-k^=bd-give-][data-d="1"]:not([disabled])')]; return a.map((x) => x.dataset.k); });
      if (give.length) for (let i = 0; i < 2; i++) await p.locator(`#window [data-act=step][data-k=${give[(round + i) % give.length]}][data-d="1"]`).click({ force: true }).catch(() => {});
      const need = await p.evaluate(() => [...document.querySelectorAll('#window input[data-k^=bd-need-]')].some((i) => Number(i.value) > 0));
      if (!need) { const nk = await p.evaluate(() => document.querySelector('#window [data-act=step][data-k^=bd-need-][data-d="1"]')?.dataset.k); if (nk) await p.locator(`#window [data-act=step][data-k=${nk}][data-d="1"]`).click({ force: true }); }
      const post = p.locator('#window [data-act=v2-post]:not([disabled])');
      if (await post.count()) { await post.click({ force: true }); await p.waitForTimeout(900); }
      else note(n, `R${round} post button disabled`);
      if (round === 1) { await shot(p, {path: `${OUT}/r1b-answers-${n}.png` }); await vis(p, n, 'R1 answers'); }
    }
    // 받은 제안 하나 수락(학생 제안 먼저), 그 뒤 준비 완료
    const accepted = {};
    for (const [n, p] of Object.entries(S)) {
      await focus(n);
      await closeFun(p); await closeAdv(p, n, `R${round} offers`);
      await openSwap(p);
      await p.locator('#window [data-act=v2-tab][data-tab=got]:visible').first().click({ timeout: 5000, force: true }).catch(() => {});
      await p.waitForTimeout(400);
      const inc = p.locator('#window .v2-offers li.incoming');
      const k = await inc.count();
      let li = inc.filter({ hasNotText: '게시판 답' }).first(); if (!(await li.count())) li = inc.first();
      if (k) { const txt = (await li.innerText()).replace(/\s+/g, ' ').slice(0, 80); const acc = li.locator('[data-act=v2-respond][data-acc="1"]:not([disabled])'); if (await acc.count()) { await acc.click({ force: true }); await p.waitForTimeout(700); accepted[n] = txt; } }
      if (round === 1) { await shot(p, {path: `${OUT}/r1c-got-${n}.png` }); await vis(p, n, 'R1 got'); }
      // 다른 학생 글에 제안 만들기(1라운드·4라운드)
      if (round === 1 || round === 4) {
        await p.locator('#window [data-act=v2-tab][data-tab=board]:visible').first().click({ force: true }).catch(() => {}); await p.waitForTimeout(300);
        const peer = p.locator('#window .v2-peer.help [data-act=v2-peer]').first();
        if (await peer.count()) { await peer.click({ force: true }); await p.waitForTimeout(400); const of = p.locator('#window [data-act=v2-offer]:not([disabled])'); if (await of.count()) { await of.click({ force: true }); await p.waitForTimeout(700); accepted[n + '→peer'] = 'offer sent'; } }
      }
    }
    // 다른 학생이 보낸 제안 수락 기회 한 번 더
    for (const [n, p] of Object.entries(S)) {
      await focus(n);
      await openSwap(p); await p.locator('#window [data-act=v2-tab][data-tab=got]:visible').first().click({ force: true }).catch(() => {}); await p.waitForTimeout(300);
      const li = p.locator('#window .v2-offers li.incoming').filter({ hasNotText: '게시판 답' }).first();
      if (await li.count()) { const acc = li.locator('[data-act=v2-respond][data-acc="1"]:not([disabled])'); if (await acc.count()) { await acc.click({ force: true }); await p.waitForTimeout(600); accepted[n + ' peer-accept'] = 'yes'; } }
      await p.keyboard.press('Escape').catch(() => {});
      const close = p.locator('#window [data-act=close], #window .win-close'); if (await close.count()) await close.first().click().catch(() => {});
      await p.waitForTimeout(300);
      await p.locator('.turn-dial[data-on="1"]').click({ timeout: 15000 }).catch(async () => { note(n, `R${round} trade: ready dial not clickable`); await shot(p, {path: `${OUT}/stuck-r${round}-${n}.png` }); });
      await p.waitForTimeout(300);
    }
    if (round === 1) { await host.waitForTimeout(800); await shot(host, {path: `${OUT}/t2-r1-trade.png`, fullPage: true }); }
    await teacherNext(`${round}R 개발`);
    // ── 개발 단계
    const built = {};
    for (const [n, p] of Object.entries(S)) {
      await focus(n);
      await p.locator('#hud-top', { hasText: '개발' }).waitFor({ timeout: 30000 }).catch(async () => { note(n, `R${round} develop phase did not start: '${(await top(p)).slice(40, 110)}' host: ${(await host.locator('.room-card').first().innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 120)}`); await shot(p, { path: `${OUT}/nodev-r${round}-${n}.png` }); });
      await p.waitForTimeout(600);
      if (round === 1) { await shot(p, {path: `${OUT}/r1d-devbanner-${n}.png` }); }
      await closeFun(p); await closeAdv(p, n, `R${round} develop`);
      if (!(await p.locator('#window .v2-card').count())) await menu(p, 'cards');
      await p.waitForTimeout(300);
      if (round === 1 || round === 6) { await shot(p, {path: `${OUT}/r${round}e-dev-${n}.png` }); await vis(p, n, `R${round} develop`); }
      const can = p.locator('#window .v2-card.can');
      if (await can.count()) {
        await can.first().click({ force: true }); await p.waitForTimeout(200);
        const buy = p.locator('#window [data-act=v2-buy]:not([disabled])');
        if (await buy.count()) {
          await buy.click({ force: true }); built[n] = true;
          await p.waitForTimeout(1200);
          if (round === 1) await shot(p, {path: `${OUT}/r${round}f-buildfx-${n}.png` });
          await p.locator('.v2-fx .v2-fx-card').waitFor({ state: 'detached', timeout: 20000 }).catch(() => {});
        }
      }
      const close = p.locator('#window [data-act=close], #window .win-close'); if (await close.count()) await close.first().click().catch(() => {});
      await p.locator('.turn-dial[data-on="1"]').click({ timeout: 20000 }).catch(async () => { note(n, `R${round} develop: ready dial not clickable`); await shot(p, {path: `${OUT}/stuck-dev-r${round}-${n}.png` }); });
      await p.waitForTimeout(300);
    }
    await teacherNext(round < 8 ? `${round + 1}R` : '끝');
    // 다음 라운드 결과 카드
    for (const [n, p] of Object.entries(S)) {
      await focus(n);
      await p.locator('#fun:not([hidden]) .v2-recap').waitFor({ timeout: 40000 }).catch(() => note(n, `R${round} no recap card`));
      if (round === 1 || round === ROUNDS) { await shot(p, {path: `${OUT}/r${round}g-recap-${n}.png` }); await vis(p, n, `R${round} recap`); }
      await closeFun(p);
    }
    const rinfo = { round, accepted, built: Object.keys(built) };
    for (const [n, p] of Object.entries(S)) rinfo[n] = (await top(p)).slice(0, 90);
    log.rounds.push(rinfo); console.log(JSON.stringify(rinfo)); fs.writeFileSync(`${OUT}/class.json`, JSON.stringify(log, null, 1));
    if (round === 4) await shot(host, {path: `${OUT}/t3-r4.png`, fullPage: true });
  }
  // ── 결과
  for (const [n, p] of Object.entries(S)) {
    await focus(n);
    await p.locator('#window .win-head h2', { hasText: '결과' }).waitFor({ timeout: 30000 }).catch(() => note(n, 'result window not shown'));
    await p.waitForTimeout(800);
    log[n + '_result'] = (await p.locator('#window .win-body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300);
    await shot(p, {path: `${OUT}/z-result-${n}.png` }); await vis(p, n, 'result');
  }
  await host.waitForTimeout(1500);
  await shot(host, {path: `${OUT}/t4-result.png`, fullPage: true });
  log.teacher_result = (await host.locator('.host-results').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 600);
  clearInterval(poller); log.phaseLog = phaseLog; console.log('phases', phaseLog.join(' | '));
  fs.writeFileSync(`${OUT}/class.json`, JSON.stringify(log, null, 1));
  console.log('issues', log.issues.length, 'errors', log.errors.length);
  await b.close();
})().catch((e) => { console.log('FAIL', e.message.split('\n')[0], (e.stack.match(/ui_class_v2.cjs:\d+/g) || []).join(',')); fs.writeFileSync(`${OUT}/class.json`, JSON.stringify(log, null, 1)); process.exit(1); });

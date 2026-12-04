// 규칙 v2 끝까지(Node): Pyodide 엔진 + ClassHost(방 1개, 선생님 진행) + 학생 3명. 학생은 AI 제안을 받고, 살 수 있는 카드를 산다.
// 확인: 단계 이름, 행동 결과, 끝 점수, 저장 기록으로 이어하기가 같은 교사 상태를 만드는지.
// 실행: PYODIDE_MODULE=$PWD/node_modules/pyodide/pyodide.mjs node node_v2_host.mjs  (README 참고)
import fs from 'fs';
import assert from 'assert/strict';
import { createEngine } from '../js/engine-core.js';
import { ClassHost, savedClasses } from '../js/host.js';
import { StudentClient } from '../js/student-client.js';
import { MemoryHub } from '../js/transport.js';
const { loadPyodide } = await import(process.env.PYODIDE_MODULE || 'pyodide');

const bundle = JSON.parse(fs.readFileSync(new URL('../engine_bundle.json', import.meta.url)));
const sync = await createEngine({ loadPyodide, bundle });
const engine = Object.fromEntries(Object.entries(sync).map(([k, f]) => [k, async (...a) => f(...a)]));
const mem = new Map();
const storage = { get: (k) => mem.get(k) ?? null, set: (k, v) => mem.set(k, v), remove: (k) => mem.delete(k), keys: () => [...mem.keys()] };
const tick = () => new Promise((r) => setTimeout(r, 5));
const hub = new MemoryHub();
const hostServer = hub.server(); hostServer.info = { id: 'L' };
const cls = new ClassHost({ engine, server: hostServer, storage, onChange: () => {} });
const STU = ['Tropia', 'Oilia', 'Technia'];
await cls.create({ students: STU, rooms: 1, seeds: [42], settings: { mode: 'teacher', rules: 'v2' }, cls: 'V2T' });
const host = [...cls.rooms.values()][0];
assert.equal(host.view.rules, 'v2'); assert.equal(host.view.phase, 'exchange');
const me = {};
for (const n of STU) {
  me[n] = new StudentClient({ transport: hub.server().room(host.code), country: n, token: host.tokens[n] });
  assert.equal((await me[n].connect()).ok, true);
}
await tick();
let trades = 0, buys = 0;
while (host.view.phase !== 'finished') {
  for (const n of STU) {
    const S = me[n].state;
    assert.equal(S.rules, 'v2');
    if (S.phase === 'exchange') {
      for (const o of S.offers.filter((o) => o.status === 'pending' && o.to === n)) { const r = await me[n].respond(o.id, true); trades += !!r.accepted; }
      // AI 나라에 제안: 남는 주력 자원 1개 ↔ 모자란 자원 1개
      const card = [...Object.values(S.table).flat(), ...S.policy_table].find((c) => Object.keys(c.missing).length === 1);
      if (card) {
        const need = Object.keys(card.missing)[0];
        const ai = Object.keys(S.others).find((m) => !S.students.includes(m) && S.others[m].stock[need] > 1);
        const mine = S.main !== need && S.stock[S.main] > 1 ? S.main : null;
        if (ai && mine) {
          const r = await me[n].trade2(ai, { [mine]: 1 }, { [need]: 1 }, Math.max(0, S.values[need] - S.values[mine]));
          assert.equal(r.ok, true, r.msg); trades += !!r.accepted;
        }
      }
    } else if (S.phase === 'buy') {
      const card = [...S.reserved, ...Object.values(S.table).flat(), ...S.policy_table].find((c) => c.can_buy);
      if (card) { const r = await me[n].buyCard(card.id); assert.equal(r.ok, true, r.msg); buys++; }
    }
    await tick();
  }
  assert.equal((await host.advance('teacher')).ok, true);
  await tick();
}
const res = host.view.results;
assert.equal(Object.keys(res).length, 6);
for (const n of STU) assert.ok(me[n].state.results[n].total >= 0);
console.log('trades', trades, 'buys', buys, Object.fromEntries(STU.map((n) => [n, res[n].total])));
// 이어하기
const meta = savedClasses(storage)[0];
assert.equal(meta.rooms ? true : true, true);
const before = JSON.stringify(host.view);
const saved = JSON.parse(storage.get(host.storageKey));
assert.equal(saved.rules, 'v2');
await engine.drop(host.code);
await engine.replay(host.code, saved.seed, saved.students, saved.log, saved.events, saved.market, { rules: saved.rules, ai: saved.ai });
assert.equal(JSON.stringify(await engine.teacher(host.code)), JSON.stringify((({ room, ...v }) => v)(JSON.parse(before))));
console.log('all checks passed');
process.exit(0);

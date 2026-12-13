// Teacher-side timing without Pyodide (a tiny fake engine that only walks the phases):
//   T1 timer running out and a teacher click at the same moment advance only once (trading is not skipped)
//   T2 while paused, students cannot act (ready marks still work)
//   T3 after a reload (restore), the remaining time and ready marks of the same phase come back
//   T5 a teacher click made on a stale screen (the room already moved on by itself) is dropped
//   T6 the teacher clicks during the ready countdown: the countdown must not advance a second time
//   T7 a 'ready' click from a screen that still shows the previous phase is not counted for the new phase
//   T4 defaults fit the lesson plan (round time at most 5 minutes)
import assert from 'assert/strict';
import { ClassHost, DEFAULT_SETTINGS } from '../js/host.js';
import { MemoryHub } from '../js/transport.js';

const PH = ['listing', 'trading', 'invest'];
let viewDelay = 0;   // T6: a slow engine (Pyodide) leaves time between an advance and the new phase being published
function fakeEngine() {
  const S = new Map();
  const view = (s) => ({ round: s.r, phase: s.r > 9 ? 'finished' : PH[s.p], students: s.students });
  const api = {
    newSession: async (room, seed, students) => { S.set(room, { r: 1, p: 0, students, log: [] }); return { ok: true }; },
    replay: async (room, seed, students, log) => { await api.newSession(room, seed, students); for (const a of log) await api.apply(room, a); return { ok: true }; },
    apply: async (room, a) => {
      const s = S.get(room); s.log.push(a);
      if (a.type === 'advance') { s.p += 1; if (s.p > 2) { s.p = 0; s.r += 1; } return { ok: true }; }
      return { ok: true, msg: 'done' };
    },
    views: async (room, countries) => (viewDelay && await new Promise((r) => setTimeout(r, viewDelay)), { teacher: view(S.get(room)), students: Object.fromEntries(countries.map((n) => [n, view(S.get(room))])) }),
    view: async (room) => view(S.get(room)),
    log: async (room) => S.get(room).log.slice(),
    drop: async (room) => { S.delete(room); return { ok: true }; },
  };
  return api;
}

const mem = new Map();
const storage = { get: (k) => mem.get(k) ?? null, set: (k, v) => mem.set(k, v), remove: (k) => mem.delete(k), keys: () => [...mem.keys()] };
let T = 1_000_000;
const now = () => T;
const hub = new MemoryHub();
const server = () => { const s = hub.server(); s.info = { id: 'L' }; return s; };
const STU = ['Tropia', 'Oilia'];

const cls = new ClassHost({ engine: fakeEngine(), server: server(), storage, now });
await cls.create({ students: STU, rooms: 1, settings: { mode: 'ready_timer', firstRoundTeacher: false, timer: { listing: 90, trading: 150, invest: 60 } }, cls: 'TIME1' });
const room = [...cls.rooms.values()][0];
const phase = () => `${room.view.round}:${room.view.phase}`;
assert.equal(phase(), '1:listing');

// T1: time runs out, the ticker and the teacher both ask to advance in the same moment
T += 90_000;
const [a, b] = await Promise.all([cls.tick(), cls.advance(room.code)]);
assert.equal(phase(), '1:trading', 'only one advance: trading must not be skipped');
assert.equal(b.ok, false); assert.match(b.msg, /이미/);
// a later, separate teacher click still works
await cls.advance(room.code); assert.equal(phase(), '1:invest');
await cls.advance(room.code); assert.equal(phase(), '2:listing');
console.log('T1 ok: timer + teacher click advance once');

// T2: paused room rejects game actions but keeps ready marks
await cls.pause();
const tok = room.tokens.Tropia;
const r1 = await room.studentAction({ id: 'x1', country: 'Tropia', token: tok, action: { type: 'buy', oid: 1, qty: 1 } });
assert.equal(r1.ok, false); assert.match(r1.msg, /멈췄/);
const r2 = await room.studentAction({ id: 'x2', country: 'Tropia', token: tok, action: { type: 'ready', ready: true } });
assert.equal(r2.ok, true);
await cls.resume();
const r3 = await room.studentAction({ id: 'x3', country: 'Tropia', token: tok, action: { type: 'buy', oid: 1, qty: 1 } });
assert.equal(r3.ok, true);
console.log('T2 ok: actions blocked while paused');

// T3: 21 s left of listing with Tropia ready, teacher reloads (paused), then resumes the class
T += 69_000;  // 90 - 69 = 21 s left
await cls.pause();
const left0 = room.info().deadline_ms;
assert.equal(left0, 21_000);
const meta = JSON.parse(storage.get('trade-class-TIME1'));
const cls2 = new ClassHost({ engine: fakeEngine(), server: server(), storage, now });
await cls2.restore(meta);
const room2 = [...cls2.rooms.values()][0];
assert.equal(`${room2.view.round}:${room2.view.phase}`, '2:listing');
const info = room2.info();
assert.equal(info.paused, true);
assert.equal(info.deadline_ms, 21_000, 'remaining time restored, not reset to the full 90 s');
assert.deepEqual(info.ready, ['Tropia'], 'ready marks restored');
await cls2.resume(); T += 21_000; await cls2.tick();
assert.equal(`${room2.view.round}:${room2.view.phase}`, '2:trading');
console.log('T3 ok: remaining time and ready marks survive a reload');

// T5: the teacher screen showed stage s; the room advanced by itself before the click arrived → the click is dropped
const seen = room2.info().stage; const before = `${room2.view.round}:${room2.view.phase}`;
await cls2.advance(room2.code);                      // e.g. the ready countdown advanced the room
const late = await cls2.advance(room2.code, seen);    // the teacher's click from the old screen
assert.equal(late.ok, false); assert.notEqual(`${room2.view.round}:${room2.view.phase}`, before);
const all = await cls2.advanceAll({ [room2.code]: seen }); assert.equal(all[room2.code].ok, false, 'advanceAll with a stale stage is dropped too');
const now2 = `${room2.view.round}:${room2.view.phase}`; await cls2.advanceAll({ [room2.code]: room2.info().stage }); assert.notEqual(`${room2.view.round}:${room2.view.phase}`, now2);
console.log('T5 ok: stale teacher click does not skip a phase');

// T6: everyone is ready (mode 'ready', countdown running), the teacher clicks first; the countdown ending later must not advance again
await cls2.setSettings({ mode: 'ready', firstRoundTeacher: false });
for (const n of room2.required()) await room2._setReady(n, true);
assert.notEqual(room2.info().countdown_ms, null, 'countdown started');
const p0 = `${room2.view.round}:${room2.view.phase}`;
viewDelay = 50;
const st0 = room2.stage, adv = cls2.advance(room2.code, st0);
while (room2.stage === st0) await new Promise((r) => setImmediate(r));   // the teacher's advance is done, the new phase is not published yet
T += 5_000; await cls2.tick(); await adv;
const p1 = `${room2.view.round}:${room2.view.phase}`; assert.notEqual(p1, p0);
T += 5_000; await cls2.tick();
assert.equal(room2.stage, st0 + 1, 'countdown after a teacher click does not skip the next phase');
assert.equal(`${room2.view.round}:${room2.view.phase}`, p1);
viewDelay = 0;
console.log('T6 ok: teacher click during the ready countdown advances once');

// T7: the student screen still shows the old phase when 'ready' is pressed; the room has moved on → not counted
await cls2.setSettings({ mode: 'teacher' });
const tok2 = room2.tokens.Tropia, oldKey = `${room2.view.round}:${room2.view.phase}`;
await cls2.advance(room2.code);
const stale = await room2.studentAction({ id: 'r7a', country: 'Tropia', token: tok2, action: { type: 'ready', ready: true, at: oldKey } });
assert.equal(stale.ok, false); assert.deepEqual(room2.info().ready, [], 'stale ready not counted');
const fresh = await room2.studentAction({ id: 'r7b', country: 'Tropia', token: tok2, action: { type: 'ready', ready: true, at: `${room2.view.round}:${room2.view.phase}` } });
assert.equal(fresh.ok, true); assert.deepEqual(room2.info().ready, ['Tropia']);
console.log('T7 ok: stale ready click is not counted for the next phase');

// T4: default timer fits the plan (≤ 5 min per round)
const t = DEFAULT_SETTINGS.timer;
assert.ok(t.listing + t.trading + t.invest <= 300);
console.log('T4 ok: default round time', (t.listing + t.trading + t.invest) / 60, 'min');
await cls.finish({ clearServer: false }); await cls2.finish({ clearServer: false });
console.log('all ok');

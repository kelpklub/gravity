import test from 'node:test';
import assert from 'node:assert/strict';
import { mission, missions } from '../web/src/flight/missions.ts';
import { arm, plan, budget, createFlight, tick, primary, craftOf, orbit } from '../web/src/flight/model.ts';
import { forecast } from '../web/src/flight/forecast.ts';
import { score } from '../web/src/flight/scoring.ts';
import { zoneError } from '../web/src/flight/entry.ts';
function predict(f) {
  const job = forecast(f);
  let result;
  do result = job.next();
  while (!result.done);
  return result.value;
}
function fly(id, nodes = []) {
  const f = createFlight(mission(id));
  f.phase = 'flight';
  f.running = true;
  for (const [time, prograde, radial = 0] of nodes) arm(f, plan(f, { time, prograde, radial }));
  return f;
}
function gold(f) {
  const result = score(f, mission(f.mission));
  assert.equal(f.phase, 'success');
  assert.ok(result.total >= 950, JSON.stringify(result));
}
test('07 branches from 01 and lands with shared forecast and live forces', () => {
  const f = fly('07', [[120, -275]]);
  assert.equal(mission('07').requires, '01');
  assert.equal(craftOf(f.world).pos.x, 1.15 * primary(f.world).radius);
  assert.ok(orbit(f.world).e < 0.001);
  const chuteAt = predict(f).chuteAt;
  arm(f, plan(f, { time: chuteAt, kind: 'chute' }));
  assert.equal(budget(f).planned, 275);
  const path = predict(f);
  tick(f, 5000);
  assert.equal(f.world.time, path.terminal.time);
  assert.equal(f.progress.optional, true);
  gold(f);
  assert.equal(zoneError(359, 1), 2);
});
test('07 recovery zone is optional', () => {
  const f = fly('07', [[120, -315]]);
  arm(f, plan(f, { time: predict(f).chuteAt, kind: 'chute' }));
  tick(f, 5000);
  assert.equal(f.phase, 'success');
  assert.equal(f.progress.optional, false);
});
import { touchdown } from '../web/src/flight/entry.ts';
test('07 chute occupies one of three slots and records live envelope, no impulse', () => {
  const f = fly('07', [[120, -275]]);
  const time = predict(f).chuteAt;
  arm(f, plan(f, { kind: 'chute', time }));
  arm(f, plan(f, { time: time + 1000 }));
  assert.throws(() => plan(f, { time: time + 1100 }), /Three nodes/);
  tick(f, 5000);
  assert.ok(f.entry.deployment.height <= 5 && f.entry.deployment.speed <= 180);
  assert.equal(f.used, 275);
});
test('07 fails without a canopy, distinguishes hard contact from a crash', () => {
  const f = fly('07', [[120, -275]]);
  tick(f, 5000);
  assert.equal(f.phase, 'impact');
  assert.equal(score(f, mission('07')).medal, undefined);
  assert.deepEqual([10, 10.1, 20, 20.1].map(touchdown), [
    'SAFE LANDING',
    'HARD LANDING',
    'HARD LANDING',
    'CRASH',
  ]);
});
test('02 scores only a real minimum, using relative speed and lunar radii', () => {
  const f = fly('02', [[60, -160]]);
  const ca = predict(f).ca;
  f.target = 'earth';
  tick(f, Math.floor(ca.time));
  assert.equal(f.phase, 'flight');
  tick(f, 2);
  gold(f);
  assert.ok(Math.abs(f.progress.closest * primary(f.world).radius - ca.distance) < 0.001);
  assert.ok(Math.abs(f.progress.speed - ca.speed) < 0.01);
  for (const attempt of [fly('02'), fly('02', [[60, -160]])]) {
    attempt.objective.speed = 100;
    tick(attempt, 6000);
    assert.equal(attempt.phase, 'failed');
  }
});
test('03 holds bound orbit for at least a period and cannot win by coasting', () => {
  const f = fly('03', [[1200, -724]]);
  tick(f, 1201);
  assert.ok(f.progress.requiredHold >= orbit(f.world).period);
  tick(f, f.progress.requiredHold - 2);
  assert.equal(f.phase, 'flight');
  tick(f, 1);
  gold(f);
  const miss = fly('03');
  tick(miss, 40001);
  assert.equal(miss.phase, 'failed');
  assert.equal(miss.hold, 0);
});
test('04 requires 60 continuous seconds at low speed and close range, independent of UI target', () => {
  const f = fly('04', [[900, 202.2]]);
  const path = predict(f);
  assert.ok(path.afterBurn.speed < 0.1 && path.afterBurn.km < 0.5);
  f.target = '';
  tick(f, 959);
  assert.equal(f.hold, 59);
  assert.equal(f.phase, 'flight');
  tick(f, 1);
  assert.equal(f.progress.captured, 'beacon');
  gold(f);
  const miss = fly('04');
  tick(miss, 910);
  assert.equal(miss.hold, 0);
  assert.equal(miss.phase, 'flight');
});
test('04 leaving the envelope resets the hold', () => {
  const f = fly('04', [
    [900, 202.2],
    [945, 5],
  ]);
  tick(f, 944);
  assert.equal(f.hold, 44);
  tick(f, 2);
  assert.equal(f.hold, 0);
});
import { relative } from '../web/src/flight/encounters.ts';
import { evaluate } from '../web/src/flight/model.ts';
test('05 outward heliocentric C3 matches predictor across the escape boundary', () => {
  const f = fly('05', [[600, 725]]);
  const c3 = predict(f).c3;
  tick(f, 1000000);
  assert.equal(f.hold, 0);
  tick(f, 3000000);
  gold(f);
  const nav = relative(craftOf(f.world), primary(f.world));
  assert.ok(Math.abs(nav.energy * 2 - c3) < 1e-5 && nav.radial > 0 && nav.km >= 1.2 * f.objective.home);
  assert.equal(f.hold, 3600);
});
test('05 no escape when bound or inbound even beyond the radius threshold', () => {
  const f = fly('05');
  const ship = craftOf(f.world);
  ship.pos.x = 1.3 * f.objective.home;
  ship.vel.x = -1;
  evaluate(f, 4000);
  assert.equal(f.hold, 0);
  ship.vel = { x: 1, y: 5 };
  evaluate(f, 4000);
  assert.equal(f.hold, 0);
  assert.equal(f.phase, 'flight');
});
test('06 derives the assist from same-radius inbound and outbound energies', () => {
  const f = fly('06', [[600, -1000]]);
  const baseline = structuredClone(f);
  const path = predict(f);
  assert.deepEqual(f, baseline);
  tick(f, 610000);
  assert.equal(f.phase, 'flight');
  assert.ok(f.progress.inbound < 0);
  assert.equal(f.progress.gain, undefined);
  const coast = predict(f);
  tick(f, 600000);
  gold(f);
  assert.equal(f.progress.gain, f.progress.outbound - f.progress.inbound);
  assert.equal(path.assist.gain, f.progress.gain);
  assert.equal(coast.assist.gain, f.progress.gain);
  assert.ok(f.progress.gain > 170 && f.progress.gain < 175);
  assert.ok(Math.abs(f.progress.closest - 14) < 0.02);
});
test('06 rejects a wide pass and does not award powered energy as gravity gain', () => {
  const miss = fly('06');
  tick(miss, 1200000);
  assert.equal(miss.phase, 'failed');
  const powered = fly('06', [
    [600, -1000],
    [510000, 100],
  ]);
  assert.match(predict(powered).assist.reason, /Powered/);
  tick(powered, 1200000);
  assert.equal(powered.phase, 'failed');
  assert.equal(powered.progress.gain, undefined);
});
test('all seven deterministic references earn gold via ordinary armed controls', () => {
  assert.deepEqual(
    missions.map((m) => m.requires),
    [undefined, '01', '02', '03', '04', '05', '01'],
  );
  for (const m of missions) {
    const f = fly(m.id);
    const burn = plan(f, m.reference);
    arm(f, burn);
    if (m.objective.type === 'land') arm(f, plan(f, { time: predict(f).chuteAt, kind: 'chute' }));
    const p = predict(f);
    assert.equal(p.marks.length, f.nodes.length);
    f.auto = true;
    for (let i = 0; i < 5000 && f.phase === 'flight'; i++) {
      if (!f.auto) f.rate = f.world.dt > 1 ? 100000 : 1000;
      tick(f, 0.25, { stopAtBurn: true });
    }
    gold(f);
    assert.equal(f.assists, 0);
    assert.equal(f.used, m.reference.prograde === 0 ? 0 : Math.abs(m.reference.prograde));
  }
});
test('warp limits report countdown and atmospheric reasons', () => {
  const f = fly('07', [[120, -275]]);
  f.rate = 1000;
  tick(f, 0.15);
  assert.equal(f.warpReason, 'Burn countdown');
  tick(f, 12);
  f.rate = 1000;
  tick(f, 2.5);
  assert.equal(f.rate, 100);
  assert.equal(f.warpReason, 'Atmosphere');
});
test('only Rendezvous includes Relay and target selectors derive from scenario bodies',()=>{
 for(const id of ['01','02','03','05','06','07']) assert.ok(!mission(id).world.bodies.some(b=>b.id==='beacon'),id);
 const rendezvous=mission('04');
 assert.ok(rendezvous.world.bodies.some(b=>b.id==='beacon'));
 assert.equal(rendezvous.world.bodies.find(b=>b.id==='beacon').name,'Relay');
 for(const m of missions){
  const f=fly(m.id);
  assert.deepEqual(f.world.bodies.filter(b=>b.id!=='craft').map(b=>b.id),m.world.bodies.filter(b=>b.id!=='craft').map(b=>b.id));
 }
});
